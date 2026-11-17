import AsyncStorage from '@react-native-async-storage/async-storage';
import { CHAVES_LOCAIS_COMUNIDADE as C, migrarComunidadeLocal } from '../src/utils/migracaoComunidade';

const AGORA = Date.UTC(2026, 10, 4, 12, 0, 0);
const DIA = 24 * 3600e3;
const guardar = (chave, valor) => AsyncStorage.setItem(chave, JSON.stringify(valor));
const ler = async chave => JSON.parse((await AsyncStorage.getItem(chave)) ?? 'null');

const servicosOk = () => ({
  criarMatanga: jest.fn(async () => ({ resultado: 'CRIADA' })),
  criarEvento: jest.fn(async () => ({ resultado: 'CRIADO' })),
  enviarCapaDaMatanga: jest.fn(async (id) => ({ url: `https://x/o/matangas%2F${id}%2Fcapa_1.jpg` })),
  enviarBannerDoEvento: jest.fn(async (id) => ({ url: `https://x/o/eventos%2F${id}%2Fbanner_1.jpg` })),
  apagarImagemAntiga: jest.fn(),
});

const matanga = (n, extra = {}) => ({ id: `matanga-local-${n}`, nome: `Matanga ${n}`, tipo: 'CORRIDA', descricao: 'd', local: 'l', privada: false, capaUri: null, ...extra });
const evento = (n, extra = {}) => ({ id: `evento-local-${n}`, titulo: `Evento ${n}`, tipo: 'CAMINHADA', data: new Date(AGORA + 5 * DIA).toISOString(), local: 'Marginal', capacidade: 20, preco: 0, descricao: '', regulamento: [], ...extra });

beforeEach(async () => { await AsyncStorage.clear(); });

describe('migração das Matangas e eventos locais para o servidor', () => {
  it('cria no servidor o que estava no telemóvel (ids novos com o uid) e limpa o armazenamento', async () => {
    await guardar(C.matangasCriadas, [matanga(1, { privada: true }), matanga(2)]);
    await guardar(C.eventosCriados, [evento(1)]);
    await guardar(C.clubesMembro, { 'clube-1': true });
    await guardar(C.matangasKamones, { x: [] });
    await guardar(C.eventosInscricoes, { e1: true });
    const s = servicosOk();
    const r = await migrarComunidadeLocal('uid1', s, AGORA);
    expect(r).toEqual({ matangas: 2, eventos: 1, descartados: 0, completo: true });
    expect(s.criarMatanga).toHaveBeenCalledTimes(2);
    expect(s.criarMatanga.mock.calls[0][0]).toMatchObject({ nome: 'Matanga 1', privada: true, capaUrl: null });
    expect(s.criarMatanga.mock.calls[0][0].id.startsWith('uid1-')).toBe(true);
    expect(s.criarEvento.mock.calls[0][0]).toMatchObject({ titulo: 'Evento 1', capacidade: 20, matangaId: null, visibilidade: 'PUBLICO', dataMs: AGORA + 5 * DIA });
    for (const c of Object.values(C)) expect(await AsyncStorage.getItem(c)).toBeNull();
  });

  it('envia a capa/banner locais e, se a criação falhar de vez, apaga o que acabou de enviar', async () => {
    await guardar(C.matangasCriadas, [matanga(1, { capaUri: 'file:///c.jpg' })]);
    const s = servicosOk();
    s.criarMatanga.mockRejectedValueOnce(Object.assign(new Error('nome inválido'), { originalCode: 'functions/invalid-argument' }));
    const r = await migrarComunidadeLocal('uid1', s, AGORA);
    expect(s.enviarCapaDaMatanga).toHaveBeenCalledTimes(1);
    expect(s.apagarImagemAntiga).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ matangas: 0, descartados: 1, completo: true });
    expect(await AsyncStorage.getItem(C.matangasCriadas)).toBeNull(); // rejeitada pelo servidor: não bloqueia a fila
  });

  it('sem rede: pára, mantém o que falta e não apaga nada; na vez seguinte continua sem duplicar', async () => {
    await guardar(C.matangasCriadas, [matanga(1), matanga(2), matanga(3)]);
    await guardar(C.clubesMembro, { a: true });
    const s = servicosOk();
    s.criarMatanga.mockResolvedValueOnce({}).mockRejectedValueOnce(Object.assign(new Error('rede'), { code: 'functions/unavailable' }));
    const r1 = await migrarComunidadeLocal('uid1', s, AGORA);
    expect(r1).toMatchObject({ matangas: 1, completo: false });
    expect((await ler(C.matangasCriadas)).map(m => m.nome)).toEqual(['Matanga 2', 'Matanga 3']);
    expect(await ler(C.clubesMembro)).toEqual({ a: true });
    const r2 = await migrarComunidadeLocal('uid1', servicosOk(), AGORA);
    expect(r2).toMatchObject({ matangas: 2, completo: true });
    expect(await AsyncStorage.getItem(C.matangasCriadas)).toBeNull();
    expect(await AsyncStorage.getItem(C.clubesMembro)).toBeNull();
  });

  it('eventos pagos e já passados não migram (os pagos são da Fase 13)', async () => {
    await guardar(C.eventosCriados, [evento(1, { preco: 2500 }), evento(2, { data: new Date(AGORA - DIA).toISOString() }), evento(3)]);
    const s = servicosOk();
    const r = await migrarComunidadeLocal('uid1', s, AGORA);
    expect(r).toMatchObject({ eventos: 1, descartados: 2 });
    expect(s.criarEvento).toHaveBeenCalledTimes(1);
    expect(s.criarEvento.mock.calls[0][0].titulo).toBe('Evento 3');
  });

  it('sem nada guardado (ou sem uid) não faz nada', async () => {
    const s = servicosOk();
    expect(await migrarComunidadeLocal('uid1', s, AGORA)).toEqual({ matangas: 0, eventos: 0, descartados: 0, completo: true });
    expect(await migrarComunidadeLocal(null, s, AGORA)).toMatchObject({ completo: false });
    expect(s.criarMatanga).not.toHaveBeenCalled();
  });
});
