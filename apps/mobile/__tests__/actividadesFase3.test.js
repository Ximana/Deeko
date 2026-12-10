/**
 * Fase 3 - Actividades: percurso em segmentos (D2), fila offline-first idempotente,
 * migração do histórico antigo, paginação, eliminar, e persistência da gravação em curso.
 * Corre com o Firebase simulado (test-utils/firebaseFalso.js); as regras a sério estão em
 * regras-tests/actividades.test.js (emulador).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  construirActividade, camposDoDocumento, converterActividade, gerarIdActividade, LIMITES,
} from '../src/utils/actividadeModelo';
import {
  codificarPonto, descodificarPontos, dividirEmSegmentos, limitarPontos, MAX_PONTOS_ACTIVIDADE, MAX_SEGMENTOS,
  PONTOS_POR_SEGMENTO, pontosDeSegmentos, resumirPercurso, simplificarPercurso,
} from '../src/utils/percurso';
import {
  ACCAO, lerActividadeLocal, lerCache, lerIndice,
} from '../src/services/actividades/armazenamentoLocal';
import {
  eliminarActividade, esperaApos, estadoDaFila, processarFila, registarConcluida, tentarNovamente,
} from '../src/services/actividades/sincronizacao';
import { migrarHistoricoLegado } from '../src/services/actividades/migracao';
import { lerLocais, lerPendentes, obterActividadeCompleta } from '../src/services/actividades/consultas';
import {
  enviarActividade, listarActividades, obterPercursoRemoto, TAMANHO_PAGINA,
} from '../src/services/firebase/actividades';
import { criarPersistidor, CHAVE_EM_CURSO } from '../src/services/actividades/emCursoArmazenamento';
import { mesclarActividades } from '../src/utils/mesclarActividades';

const fb = require('../test-utils/firebaseFalso');

const UID = 'utilizador1';
const T0 = Date.UTC(2026, 9, 1, 8, 0, 0);

/** Percurso sintético: 1 ponto por `passoSeg` segundos, a ~3 m/s, para norte. */
function percursoSintetico(n, passoSeg = 1, inicio = T0) {
  return Array.from({ length: n }, (_, i) => ({
    latitude: -8.8383 + i * passoSeg * 0.000027,
    longitude: 13.2344 + Math.sin(i / 50) * 0.0004,
    timestamp: inicio + i * passoSeg * 1000,
    precisao: 4.5,
    altitude: 60 + Math.sin(i / 80) * 10,
  }));
}

function nova({ id = gerarIdActividade(UID, T0 + 1), pontos = percursoSintetico(120, 3), inicioMs = T0, tipo = 'CORRIDA', ...resto } = {}) {
  const duracaoSeg = Math.round(((pontos[pontos.length - 1]?.timestamp ?? inicioMs) - inicioMs) / 1000) || 60;
  return construirActividade({
    id, utilizadorId: UID, tipo, inicioMs, fimMs: inicioMs + duracaoSeg * 1000, duracaoSeg,
    distanciaKm: 1.5, pontos, pontosEstimados: 12, versaoApp: '1.0.0', plataforma: 'android', ...resto,
  });
}

const docsDe = prefixo => [...fb.estado.docs.keys()].filter(k => k.startsWith(prefixo));
const entrarComo = uid => { fb.estado.utilizador = { uid, providerData: [] }; };

beforeEach(async () => {
  fb.repor();
  await AsyncStorage.clear();
  entrarComo(UID);
});

// ======================================================================= D2: percurso
describe('percurso em segmentos (D2)', () => {
  it('ida e volta de um ponto mantém a posição (±1e-6°), o instante, a precisão e a altitude', () => {
    const p = { latitude: -8.838312345, longitude: 13.234498765, timestamp: T0, precisao: 4.5, altitude: -12.3 };
    const [volta] = descodificarPontos(codificarPonto(p));
    expect(volta.latitude).toBeCloseTo(p.latitude, 6);
    expect(volta.longitude).toBeCloseTo(p.longitude, 6);
    expect(volta.timestamp).toBe(T0);
    expect(volta.precisao).toBe(4.5);
    expect(volta.altitude).toBe(-12.3);
  });

  it('precisão/altitude em falta ficam null e voltam a ficar em falta', () => {
    const cod = codificarPonto({ latitude: 1, longitude: 2, timestamp: T0 });
    expect(cod.slice(3)).toEqual([null, null]);
    const [volta] = descodificarPontos(cod);
    expect(volta.precisao).toBeUndefined();
    expect(volta.altitude).toBeUndefined();
  });

  it('divide em segmentos de 500, todos com listas PLANAS de 5 números por ponto (sem arrays aninhados)', () => {
    const segs = dividirEmSegmentos(percursoSintetico(1200));
    expect(segs.map(s => s.qtd)).toEqual([500, 500, 200]);
    segs.forEach((s, i) => {
      expect(s.n).toBe(i);
      expect(s.pts).toHaveLength(s.qtd * 5);
      expect(s.pts.some(Array.isArray)).toBe(false);
    });
    expect(segs[1].de).toBe(T0 + 500 * 1000);
  });

  it('juntar os segmentos devolve o percurso original, mesmo fora de ordem', () => {
    const pontos = percursoSintetico(1234);
    const volta = pontosDeSegmentos([...dividirEmSegmentos(pontos)].reverse());
    expect(volta).toHaveLength(1234);
    expect(volta[1233].timestamp).toBe(pontos[1233].timestamp);
    expect(volta[777].latitude).toBeCloseTo(pontos[777].latitude, 6);
  });

  it('limita uniformemente acima do teto, mantendo o primeiro e o último ponto', () => {
    const pontos = percursoSintetico(MAX_PONTOS_ACTIVIDADE + 5000);
    const { pontos: p, reduzido } = limitarPontos(pontos);
    expect(reduzido).toBe(true);
    expect(p).toHaveLength(MAX_PONTOS_ACTIVIDADE);
    expect(p[0]).toBe(pontos[0]);
    expect(p[p.length - 1]).toBe(pontos[pontos.length - 1]);
    expect(limitarPontos(pontos.slice(0, 10)).reduzido).toBe(false);
  });

  it('a polilinha de resumo fica abaixo de 200 pontos e preserva o início e o fim', () => {
    const pontos = percursoSintetico(5000);
    const simples = simplificarPercurso(pontos);
    expect(simples.length).toBeLessThanOrEqual(200);
    expect(simples.length).toBeGreaterThan(10);
    expect(simples[0]).toBe(pontos[0]);
    expect(simples[simples.length - 1]).toBe(pontos[pontos.length - 1]);
    const r = resumirPercurso(pontos, 10);
    expect(r.numPontos).toBe(5000);
    expect(r.polilinha.length).toBeLessThanOrEqual(400);
    expect(r.limites.norte).toBeGreaterThan(r.limites.sul);
  });
});

// ======================================================================= modelo
describe('modelo da actividade', () => {
  it('o id começa pelo uid (é o que as regras usam) e é único', () => {
    const a = gerarIdActividade('abc123', T0);
    const b = gerarIdActividade('abc123', T0);
    expect(a.startsWith('abc123-')).toBe(true);
    expect(a).not.toBe(b);
  });

  it('o documento só tem campos do cliente e nasce PENDENTE, sem pontos oficiais', () => {
    const { actividade } = nova();
    const campos = camposDoDocumento(actividade);
    expect(campos.estadoValidacao).toBe('PENDENTE');
    expect(campos.eliminada).toBe(false);
    ['pontosGanhos', 'motivosValidacao', 'validadaEm', 'eliminadaEm'].forEach(k => expect(campos).not.toHaveProperty(k));
    expect(campos.titulo.length).toBeLessThanOrEqual(LIMITES.TITULO_MAX);
  });

  it('o título escrito ao terminar substitui o automático; em branco ou ausente usa o automático', () => {
    expect(nova({ titulo: '  Treino na Marginal  ' }).actividade.titulo).toBe('Treino na Marginal');
    const automatico = nova().actividade.titulo;
    expect(automatico.length).toBeGreaterThan(0);
    expect(nova({ titulo: '' }).actividade.titulo).toBe(automatico);
    expect(nova({ titulo: '   ' }).actividade.titulo).toBe(automatico);
    expect(nova({ titulo: 'x'.repeat(200) }).actividade.titulo).toHaveLength(LIMITES.TITULO_MAX);
  });

  it('a validação mostrada: PENDENTE usa a verificação local, o servidor manda quando decidiu', () => {
    const base = { tipo: 'CORRIDA', inicioMs: T0, fimMs: T0 + 60000, verificacaoLocal: { valida: false, motivos: ['x'] }, pontosEstimados: 7 };
    expect(converterActividade('a', base)).toMatchObject({ valida: false, motivosFraude: ['x'], pontosGanhos: 7, pontosConfirmados: false });
    expect(converterActividade('a', { ...base, estadoValidacao: 'VALIDA', pontosGanhos: 9 })).toMatchObject({ valida: true, pontosGanhos: 9, pontosConfirmados: true });
    expect(converterActividade('a', { ...base, estadoValidacao: 'SINALIZADA', motivosValidacao: ['y'] })).toMatchObject({ valida: false, motivosFraude: ['y'] });
  });
});

// ======================================================================= 3 horas
describe('actividade de 3 h cabe nos limites do Firestore', () => {
  // Estimativa do tamanho de um documento segundo a documentação do Firestore.
  const tamanho = v => {
    if (v === null || v === undefined || typeof v === 'boolean') return 1;
    if (typeof v === 'number') return 8;
    if (typeof v === 'string') return Buffer.byteLength(v) + 1;
    if (Array.isArray(v)) return v.reduce((s, x) => s + tamanho(x), 0);
    if (typeof v.toMillis === 'function') return 16;
    return Object.entries(v).reduce((s, [k, x]) => s + Buffer.byteLength(k) + 1 + tamanho(x), 32);
  };

  it.each([[1, 'a 1 ponto/s'], [3, 'a 1 ponto/3 s']])('10 800 s %s', (passo) => {
    const n = Math.round(10800 / passo);
    const { actividade, segmentos } = nova({ pontos: percursoSintetico(n, passo), duracaoSeg: 10800 });
    const doc = camposDoDocumento(actividade);

    expect(tamanho(doc)).toBeLessThan(64 * 1024); // limite: 1 MiB
    expect(segmentos.length).toBeLessThanOrEqual(MAX_SEGMENTOS);
    segmentos.forEach(s => {
      expect(s.pts).toHaveLength(s.qtd * 5); // a regra do servidor
      expect(s.pts.length).toBeLessThanOrEqual(PONTOS_POR_SEGMENTO * 5);
      expect(tamanho(s)).toBeLessThan(64 * 1024);
    });
    const operacoes = 1 + segmentos.length; // limite: 500 por lote
    expect(operacoes).toBeLessThan(500);
    const pedido = tamanho(doc) + segmentos.reduce((s, x) => s + tamanho(x), 0);
    expect(pedido).toBeLessThan(10 * 1024 * 1024); // limite do pedido: 10 MiB
    expect(actividade.resumoPercurso.numPontos).toBe(n);
    expect(actividade.resumoPercurso.polilinha.length).toBeLessThanOrEqual(400);
  });

  it('um percurso acima do teto é reduzido e marcado, sem ultrapassar 40 segmentos', () => {
    const { actividade, segmentos } = nova({ pontos: percursoSintetico(30000), duracaoSeg: 30000 });
    expect(segmentos.length).toBeLessThanOrEqual(40);
    expect(actividade.percursoReduzido).toBe(true);
    expect(actividade.resumoPercurso.numPontos).toBe(MAX_PONTOS_ACTIVIDADE);
  });

  it('grava e sincroniza uma actividade de 3 h num único lote atómico, e o percurso volta inteiro', async () => {
    const pontos = percursoSintetico(3600, 3);
    const { actividade, segmentos } = nova({ pontos, duracaoSeg: 10800 });
    await registarConcluida(UID, actividade, segmentos);
    const r = await processarFila(UID);
    expect(r).toMatchObject({ processadas: 1, falhadas: 0 });
    expect(fb.estado.commits).toEqual([1 + segmentos.length]); // UM lote: tudo ou nada
    const volta = await obterPercursoRemoto(actividade.id);
    expect(volta).toHaveLength(3600);
    expect(volta[3599].timestamp).toBe(pontos[3599].timestamp);
  });
});

// ======================================================================= fila offline-first
describe('sincronização offline-first', () => {
  it('em modo avião fica na fila; quando a rede volta chega ao servidor UMA só vez', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);

    // modo avião
    fb.estado.servidorOffline = true;
    const offline = await processarFila(UID);
    expect(offline).toMatchObject({ semRede: true, falhadas: 1 });
    expect(docsDe('actividades/')).toHaveLength(0);
    expect(fb.estado.commits).toHaveLength(0); // nem sequer tentou escrever (sonda falhou)
    expect(await lerActividadeLocal(actividade.id)).not.toBeNull(); // continua guardada no telemóvel
    const [entrada] = await lerIndice(UID);
    expect(entrada).toMatchObject({ estado: 'PENDENTE', tentativas: 1, erro: 'firestore/unavailable' });
    expect(entrada.proximaTentativaMs).toBeGreaterThan(Date.now());

    // ainda dentro do tempo de espera: não insiste
    fb.estado.servidorOffline = false;
    expect((await processarFila(UID)).processadas).toBe(0);

    // a rede voltou
    const online = await processarFila(UID, { forcar: true });
    expect(online.processadas).toBe(1);
    expect(fb.estado.docs.has(`actividades/${actividade.id}`)).toBe(true);
    expect(docsDe(`actividades/${actividade.id}/segmentos/`)).toHaveLength(segmentos.length);
    expect(await lerIndice(UID)).toEqual([]);
    expect(await lerActividadeLocal(actividade.id)).toBeNull(); // payload local libertado
    expect((await lerCache(UID)).map(i => i.id)).toContain(actividade.id);

    // outra ronda (ex.: AppState 'active'): nada duplica
    await processarFila(UID, { forcar: true });
    expect(fb.estado.commits).toEqual([1 + segmentos.length]);
    expect(docsDe('actividades/').filter(k => !k.includes('/segmentos/'))).toHaveLength(1);
  });

  it('o documento enviado traz os campos do cliente e NENHUM campo do servidor', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    await processarFila(UID);
    const d = fb.estado.docs.get(`actividades/${actividade.id}`);
    expect(d).toMatchObject({ utilizadorId: UID, estadoValidacao: 'PENDENTE', eliminada: false, tipo: 'CORRIDA', origem: 'APP' });
    expect(d.inicio.toMillis()).toBe(actividade.inicioMs);
    expect(d.fim.toMillis()).toBe(actividade.fimMs);
    ['pontosGanhos', 'motivosValidacao'].forEach(k => expect(d).not.toHaveProperty(k));
  });

  it('envio que chegou ao servidor mas a app morreu antes de o saber: não duplica nem falha', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    await enviarActividade(actividade, segmentos); // o lote passou...
    fb.estado.commits.length = 0; // ...mas a entrada ficou na fila (app morta)
    const r = await processarFila(UID);
    expect(r).toMatchObject({ processadas: 1, falhadas: 0 });
    expect(fb.estado.commits).toHaveLength(0); // não reescreveu nada
    expect(await lerIndice(UID)).toEqual([]);
    expect((await lerCache(UID)).map(i => i.id)).toContain(actividade.id);
  });

  it('chamadas simultâneas partilham a mesma ronda (um só lote)', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    const [a, b, c] = await Promise.all([processarFila(UID), processarFila(UID), processarFila(UID)]);
    expect(a).toBe(b);
    expect(b).toBe(c);
    expect(fb.estado.commits).toHaveLength(1);
  });

  it('erro definitivo (regras recusam) fica REJEITADA, mantém os dados e pode repetir-se', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    fb.estado.falhaEscrita = 'firestore/permission-denied';
    const r = await processarFila(UID);
    expect(r.falhadas).toBe(1);
    expect(await estadoDaFila(UID)).toMatchObject({ pendentes: 0, rejeitadas: 1 });
    expect(await lerActividadeLocal(actividade.id)).not.toBeNull();
    expect((await lerPendentes(UID))[0]).toMatchObject({ estadoSync: 'REJEITADA', sincronizada: false });
    expect((await processarFila(UID, { forcar: true })).processadas).toBe(0); // rejeitada não se reenvia sozinha

    await tentarNovamente(UID);
    expect((await processarFila(UID)).processadas).toBe(1);
    expect(fb.estado.docs.has(`actividades/${actividade.id}`)).toBe(true);
  });

  it('erro transitório no lote (servidor ocupado) volta a tentar com espera crescente', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    fb.estado.falhaEscrita = 'firestore/unavailable';
    await processarFila(UID);
    const [e] = await lerIndice(UID);
    expect(e).toMatchObject({ estado: 'PENDENTE', tentativas: 1 });
    expect(esperaApos(1)).toBe(15000);
    expect(esperaApos(2)).toBe(30000);
    expect(esperaApos(20)).toBe(10 * 60 * 1000); // teto
    expect((await processarFila(UID, { forcar: true })).processadas).toBe(1);
  });

  it('não escreve em nome de outro utilizador (mudou de conta a meio)', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    entrarComo('outro');
    await processarFila(UID);
    expect(docsDe('actividades/')).toHaveLength(0);
    expect(await lerIndice(UID)).toHaveLength(1);
  });

  it('dados locais incompletos não se enviam: ficam REJEITADA (nunca um percurso truncado)', async () => {
    const { actividade, segmentos } = nova({ pontos: percursoSintetico(900) });
    await registarConcluida(UID, actividade, segmentos);
    await AsyncStorage.removeItem(`@deeko/act/${actividade.id}/s/1`);
    await processarFila(UID);
    expect(docsDe('actividades/')).toHaveLength(0);
    expect((await lerIndice(UID))[0]).toMatchObject({ estado: 'REJEITADA', erro: 'app/dados-locais-incompletos' });
  });
});

// ======================================================================= eliminar
describe('eliminar actividade', () => {
  it('ainda por enviar: cancela tudo localmente e nunca chega ao servidor', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    expect(await eliminarActividade(UID, actividade.id)).toEqual({ sincronizada: false });
    expect(await lerIndice(UID)).toEqual([]);
    expect(await lerActividadeLocal(actividade.id)).toBeNull();
    await processarFila(UID, { forcar: true });
    expect(docsDe('actividades/')).toHaveLength(0);
  });

  it('já no servidor: sai logo da lista e marca `eliminada` quando há rede (sem rede fica na fila)', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    await processarFila(UID);

    fb.estado.servidorOffline = true;
    expect(await eliminarActividade(UID, actividade.id)).toEqual({ sincronizada: true });
    expect((await lerCache(UID)).map(i => i.id)).not.toContain(actividade.id);
    expect((await lerLocais(UID)).ocultos.has(actividade.id)).toBe(true);
    await processarFila(UID);
    expect(fb.estado.docs.get(`actividades/${actividade.id}`).eliminada).toBe(false);
    expect(await lerIndice(UID)).toMatchObject([{ accao: ACCAO.ELIMINAR, estado: 'PENDENTE' }]);

    fb.estado.servidorOffline = false;
    await processarFila(UID, { forcar: true });
    expect(fb.estado.docs.get(`actividades/${actividade.id}`).eliminada).toBe(true);
    expect(await lerIndice(UID)).toEqual([]);
    // o documento e os segmentos continuam (só o servidor os apaga - estorno de pontos na Fase 4)
    expect(docsDe(`actividades/${actividade.id}/segmentos/`).length).toBeGreaterThan(0);
    expect((await listarActividades({ uid: UID })).itens).toHaveLength(0);
  });

  it('eliminar uma actividade em espera de nova tentativa não a "ressuscita" mais tarde', async () => {
    const { actividade, segmentos } = nova();
    await registarConcluida(UID, actividade, segmentos);
    fb.estado.servidorOffline = true;
    await processarFila(UID); // fica em espera (backoff)
    fb.estado.servidorOffline = false;
    await eliminarActividade(UID, actividade.id);
    await processarFila(UID, { forcar: true });
    expect(docsDe('actividades/')).toHaveLength(0);
    expect(await lerIndice(UID)).toEqual([]);
  });
});

// ======================================================================= leitura
describe('histórico do servidor com paginação', () => {
  async function semear(n) {
    for (let i = 0; i < n; i += 1) {
      const inicioMs = T0 + i * 3600 * 1000;
      const { actividade, segmentos } = nova({
        id: gerarIdActividade(UID, inicioMs), inicioMs, pontos: percursoSintetico(30, 3, inicioMs),
        tipo: ['CORRIDA', 'CICLISMO', 'CAMINHADA'][i % 3],
      });
      await enviarActividade(actividade, segmentos);
    }
  }

  it('lê por páginas, da mais recente para a mais antiga, sem repetir nem falhar nenhuma', async () => {
    await semear(45);
    const vistos = [];
    let cursor = null;
    let paginas = 0;
    for (;;) {
      const p = await listarActividades({ uid: UID, depoisDe: cursor });
      paginas += 1;
      vistos.push(...p.itens.map(i => i.id));
      cursor = p.ultimo;
      if (p.fim) break;
    }
    expect(TAMANHO_PAGINA).toBe(20);
    expect(paginas).toBe(3);
    expect(vistos).toHaveLength(45);
    expect(new Set(vistos).size).toBe(45);
    const inicios = vistos.map(id => fb.estado.docs.get(`actividades/${id}`).inicio.toMillis());
    expect(inicios).toEqual([...inicios].sort((a, b) => b - a));
  });

  it('filtra por tipo e não mostra as de outros utilizadores nem as eliminadas', async () => {
    await semear(9);
    const { actividade, segmentos } = nova({ id: gerarIdActividade('outro', T0), pontos: percursoSintetico(10) });
    await enviarActividade({ ...actividade, utilizadorId: 'outro' }, segmentos);

    expect((await listarActividades({ uid: UID, tipo: 'CICLISMO' })).itens.every(i => i.tipo === 'CICLISMO')).toBe(true);
    expect((await listarActividades({ uid: UID })).itens).toHaveLength(9);

    const primeiro = (await listarActividades({ uid: UID })).itens[0];
    fb.estado.docs.set(`actividades/${primeiro.id}`, { ...fb.estado.docs.get(`actividades/${primeiro.id}`), eliminada: true });
    expect((await listarActividades({ uid: UID })).itens).toHaveLength(8);
  });

  it('reinstalar (armazenamento local vazio) e entrar recupera o histórico completo do servidor', async () => {
    await semear(25);
    await AsyncStorage.clear(); // reinstalação
    const l = await lerLocais(UID);
    expect(l.cache).toHaveLength(0);
    const todas = [];
    let cursor = null;
    for (;;) {
      const p = await listarActividades({ uid: UID, depoisDe: cursor });
      todas.push(...p.itens);
      cursor = p.ultimo;
      if (p.fim) break;
    }
    expect(todas).toHaveLength(25);
  });

  it('o Detalhe junta o que há: local (por enviar) → cache/polilinha → servidor com o percurso completo', async () => {
    const pontos = percursoSintetico(1500, 2);
    const { actividade, segmentos } = nova({ pontos, duracaoSeg: 3000 });
    await registarConcluida(UID, actividade, segmentos);

    // 1. ainda só no telemóvel
    const fases = [];
    const local = await obterActividadeCompleta(UID, actividade.id, f => fases.push(f));
    expect(local.completo).toBe(true);
    expect(local.percurso).toHaveLength(1500);
    expect(local.actividade).toMatchObject({ sincronizada: false, estadoSync: 'PENDENTE' });

    // 2/3. depois de sincronizada: mostra a polilinha da cache e completa com o servidor
    await processarFila(UID);
    const fases2 = [];
    const remoto = await obterActividadeCompleta(UID, actividade.id, f => fases2.push(f));
    expect(fases2[0].completo).toBe(false);
    expect(fases2[0].percurso.length).toBeLessThanOrEqual(200);
    expect(remoto.completo).toBe(true);
    expect(remoto.percurso).toHaveLength(1500);

    await expect(obterActividadeCompleta(UID, 'nao-existe')).rejects.toMatchObject({ code: 'app/actividade-nao-encontrada' });
  });

  it('a lista junta pendentes + servidor/cache sem duplicados e esconde os eliminados', () => {
    const a = { id: 'a', inicioMs: 3, tipo: 'CORRIDA' };
    const b = { id: 'b', inicioMs: 2, tipo: 'CICLISMO' };
    const c = { id: 'c', inicioMs: 1, tipo: 'CORRIDA' };
    expect(mesclarActividades({ servidor: [b, c], pendentes: [a, { ...b, pendente: true }] }).map(i => i.id)).toEqual(['a', 'b', 'c']);
    expect(mesclarActividades({ servidor: [b, c], pendentes: [a] }).find(i => i.id === 'b').pendente).toBeUndefined(); // servidor ganha
    expect(mesclarActividades({ servidor: null, cache: [b, c], pendentes: [a], ocultos: new Set(['c']) }).map(i => i.id)).toEqual(['a', 'b']);
    expect(mesclarActividades({ servidor: [a, b, c], tipo: 'CORRIDA' }).map(i => i.id)).toEqual(['a', 'c']);
  });
});

// ======================================================================= migração
describe('migração do histórico antigo (AsyncStorage → Firestore)', () => {
  const legado = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({
    id: `local-${1700000000000 + i}`, tipo: 'CORRIDA', titulo: `Kibidi ${i}`, data: new Date(T0 + i * 86400000).toISOString(),
    distanciaKm: 5 + i, duracaoMin: 30, duracaoSeg: 1800, pontosGanhos: 10, valida: true, motivosFraude: [],
    pontosPercurso: percursoSintetico(40, 5, T0 + i * 86400000), splits: [], ...extra,
  }));

  it('envia tudo pela fila, sem duplicar se a migração se repetir, e apaga a chave antiga no fim', async () => {
    await AsyncStorage.setItem('@deeko/historicoActividades', JSON.stringify(legado(4)));
    expect(await migrarHistoricoLegado(UID)).toEqual({ migradas: 4, ignoradas: 0 });
    expect(await AsyncStorage.getItem('@deeko/historicoActividades')).toBeNull();

    await processarFila(UID);
    const docs = docsDe('actividades/').filter(k => !k.includes('/segmentos/'));
    expect(docs).toHaveLength(4);
    expect(fb.estado.docs.get(docs[0])).toMatchObject({ origem: 'MIGRADA', percursoReduzido: true, estadoValidacao: 'PENDENTE' });
    expect(docs.every(k => k.startsWith(`actividades/${UID}-legado-`))).toBe(true);

    // repetir (ex.: outro arranque) não faz nada nem duplica
    expect(await migrarHistoricoLegado(UID)).toEqual({ migradas: 0, ignoradas: 0 });
    await AsyncStorage.setItem('@deeko/historicoActividades', JSON.stringify(legado(4)));
    await AsyncStorage.removeItem(`@deeko/actMigrado/${UID}`);
    await migrarHistoricoLegado(UID);
    await processarFila(UID);
    expect(docsDe('actividades/').filter(k => !k.includes('/segmentos/'))).toHaveLength(4);
  });

  it('a migração funciona sem rede (entra na fila) e ignora entradas inutilizáveis', async () => {
    await AsyncStorage.setItem('@deeko/historicoActividades', JSON.stringify([...legado(2), { id: 'x', tipo: 'VOO', data: 'lixo' }]));
    fb.estado.servidorOffline = true;
    expect(await migrarHistoricoLegado(UID)).toEqual({ migradas: 2, ignoradas: 1 });
    await processarFila(UID);
    expect(docsDe('actividades/')).toHaveLength(0);
    expect(await estadoDaFila(UID)).toMatchObject({ pendentes: 2 });
    fb.estado.servidorOffline = false;
    await processarFila(UID, { forcar: true });
    expect(docsDe('actividades/').filter(k => !k.includes('/segmentos/'))).toHaveLength(2);
  });

  it('só a primeira conta a entrar fica com o histórico antigo', async () => {
    await AsyncStorage.setItem('@deeko/historicoActividades', JSON.stringify(legado(2)));
    await migrarHistoricoLegado(UID);
    expect(await migrarHistoricoLegado('segunda')).toEqual({ migradas: 0, ignoradas: 0 });
  });
});

// ======================================================================= gravação em curso
// (Não se usa jest.spyOn + mockRestore: o mock do AsyncStorage já é jest.fn e o restore apagava-lhe a implementação.)
function espiarMultiSet() {
  const original = AsyncStorage.multiSet;
  const chamadas = [];
  AsyncStorage.multiSet = async pares => {
    chamadas.push(pares);
    return original.call(AsyncStorage, pares);
  };
  return { chamadas, restaurar: () => { AsyncStorage.multiSet = original; } };
}

describe('persistência da gravação em curso', () => {
  const gravacao = (pontos = []) => ({
    id: gerarIdActividade(UID, T0), tipo: 'CICLISMO', inicioMs: T0, pausadaDesdeMs: null, totalPausadoMs: 0,
    pontos, totalPontosRecebidos: pontos.length, totalPontosFicticios: 0, ultimoPontoAceiteMs: pontos.at?.(-1)?.timestamp ?? null, pausaAutomatica: false,
  });

  it('3 h de GPS (10 800 pontos): nenhuma chave passa de ~40 KB e nada se perde ao reabrir', async () => {
    const espiao = espiarMultiSet();
    const pontos = percursoSintetico(10800);
    const p = criarPersistidor();
    for (let i = 1; i <= pontos.length; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      if (i % 20 === 0 || i === pontos.length) await p.guardar(gravacao(pontos.slice(0, i)));
    }
    const maior = Math.max(...espiao.chamadas.flatMap(pares => pares.map(([, v]) => v.length)));
    espiao.restaurar();
    expect(maior).toBeLessThan(40 * 1024); // antes: um único valor com TODOS os pontos (>1 MB, ilegível no Android)

    const lida = await criarPersistidor().carregar(); // "reabrir a app"
    expect(lida.actividade.pontos).toHaveLength(10800);
    expect(lida.actividade.pontos[10799]).toEqual(pontos[10799]);
    expect(lida.actividade).toMatchObject({ tipo: 'CICLISMO', inicioMs: T0 });
    expect(lida.guardadoMs).toBeGreaterThan(0);
  });

  it('só reescreve o bloco aberto: o custo por ponto não cresce com a duração', async () => {
    const espiao = espiarMultiSet();
    const p = criarPersistidor();
    const pontos = percursoSintetico(2000);
    await p.guardar(gravacao(pontos.slice(0, 1500)));
    espiao.chamadas.length = 0;
    await p.guardar(gravacao(pontos.slice(0, 1501)));
    expect(espiao.chamadas[0]).toHaveLength(2); // estado + 1 bloco
    espiao.restaurar();
  });

  it('abre gravações no formato antigo (tudo numa chave) e recupera o que existir se faltar um bloco', async () => {
    await AsyncStorage.setItem(CHAVE_EM_CURSO, JSON.stringify(gravacao(percursoSintetico(50))));
    expect((await criarPersistidor().carregar()).actividade.pontos).toHaveLength(50);

    await AsyncStorage.clear();
    await criarPersistidor().guardar(gravacao(percursoSintetico(350)));
    await AsyncStorage.removeItem(`${CHAVE_EM_CURSO}/pontos/2`);
    expect((await criarPersistidor().carregar()).actividade.pontos).toHaveLength(200); // blocos 0 e 1
  });

  it('limpar apaga o estado e todos os blocos; dados corrompidos não impedem a app de abrir', async () => {
    const p = criarPersistidor();
    await p.guardar(gravacao(percursoSintetico(450)));
    await p.limpar();
    expect((await AsyncStorage.getAllKeys()).filter(k => k.startsWith(CHAVE_EM_CURSO))).toEqual([]);
    await AsyncStorage.setItem(CHAVE_EM_CURSO, '{lixo');
    expect(await criarPersistidor().carregar()).toBeNull();
  });
});
