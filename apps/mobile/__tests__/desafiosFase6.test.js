/**
 * Fase 6 - lado da app: desafios com participação e progresso REAIS (vindos do servidor),
 * conquistas reais, resumo semanal com dados reais e Início com os desafios activos.
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: effect => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockDemo = false;
jest.mock('../src/context/ContextoAutenticacao', () => ({
  useAutenticacao: () => ({ eDemo: mockDemo, utilizador: { id: 'ana', saldoPontos: 500, totalActividades: 4, distanciaTotalKm: 37.5, diasConsistentesSeguidos: 3, desafiosConcluidos: 1 } }),
}));

const fb = require('../test-utils/firebaseFalso');
const { ProvedorTema } = require('../src/context/ContextoTema');
const { reporCatalogo } = require('../src/utils/useCatalogo');
const D = require('../src/utils/desafios');
const C = require('../src/utils/conquistas');
const R = require('../src/utils/resumoSemanal');
const EcraListaDesafios = require('../src/screens/Desafios/EcraListaDesafios').default;
const EcraDetalheDesafio = require('../src/screens/Desafios/EcraDetalheDesafio').default;
const EcraConquistas = require('../src/screens/Desafios/EcraConquistas').default;

const AGORA = Date.now();
const dia = n => new Date(AGORA + n * 86400000);
const ts = d => ({ toMillis: () => d.getTime(), toDate: () => d });
const tick = () => act(async () => { for (let i = 0; i < 12; i += 1) await fb.tick(); });
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), addListener: () => () => {} });

const desafio = (extra = {}) => ({
  titulo: 'Corre 30 km', tipo: 'DISTANCIA', unidade: 'km', ambito: 'INDIVIDUAL', meta: 30, tiposActividade: ['CORRIDA'],
  inicio: ts(dia(-1)), fim: ts(dia(9)), pontosBonus: 120, estado: 'ACTIVO', numParticipantes: 7, ...extra,
});
const participacao = (extra = {}) => ({ uid: 'ana', desafioId: 'a', estado: 'EM_CURSO', progresso: 12.34, numActividades: 3, entrouEm: ts(dia(-1)), ...extra });

const textos = arvore => {
  const sai = [];
  const visita = n => {
    if (n == null) return;
    if (typeof n === 'string') sai.push(n);
    else if (Array.isArray(n)) n.forEach(visita);
    else visita(n.children);
  };
  visita(arvore.toJSON());
  return sai.join('');
};
async function montar(Ecra, { route = { params: {} } } = {}) {
  let r;
  await act(async () => { r = renderer.create(<ProvedorTema><Ecra navigation={nav()} route={route} /></ProvedorTema>); });
  await tick();
  return r;
}
const carregarBotao = (r, titulo) => r.root.findAll(n => n.props?.title === titulo || n.props?.accessibilityLabel === titulo)[0];

beforeEach(() => { fb.repor(); reporCatalogo(); mockDemo = false; });

describe('lógica pura', () => {
  it('juntarParticipacao: individual mostra o MEU progresso; equipa mostra o da equipa e a minha contribuição', () => {
    const base = { id: 'a', meta: 30, unidade: 'km', ambito: 'INDIVIDUAL', progressoEquipa: 20 };
    expect(D.juntarParticipacao(base, { progresso: 12, estado: 'EM_CURSO' })).toMatchObject({ aInscrito: true, progresso: 12, contribuicao: 12, concluido: false });
    expect(D.juntarParticipacao({ ...base, ambito: 'EQUIPA' }, { progresso: 12 })).toMatchObject({ progresso: 20, contribuicao: 12 });
    expect(D.juntarParticipacao(base, undefined)).toMatchObject({ aInscrito: false, progresso: 0, concluido: false });
    expect(D.juntarParticipacao(base, { progresso: 30, estado: 'CONCLUIDO', pontosCreditados: 50 })).toMatchObject({ concluido: true, pontosCreditados: 50 });
  });

  it('formatação, fracção, prazo e pontos', () => {
    expect(D.formatarValor(12.34, 'km')).toBe('12,3');
    expect(D.formatarValor(95.4, 'min')).toBe('95');
    expect(D.fraccao({ progresso: 45, meta: 30 })).toBe(1);
    expect(D.fraccao({ progresso: 15, meta: 30 })).toBe(0.5);
    expect(D.rotuloPrazo({ fimMs: AGORA + 86400000 * 0.5 }, AGORA)).toBe('Falta 1 dia');
    expect(D.rotuloPrazo({ fimMs: AGORA + 86400000 * 3 }, AGORA)).toBe('Faltam 3 dias');
    expect(D.pontosDoDesafio({ pontosBonus: 80 }, { pontosPorDesafio: 50 })).toBe(80);
    expect(D.pontosDoDesafio({ pontosBonus: null }, { pontosPorDesafio: 50 })).toBe(50);
    expect(D.regrasDoDesafio({ tipo: 'NUMERO_ACTIVIDADES', ambito: 'EQUIPA', tiposActividade: ['CORRIDA', 'CICLISMO'] }).join(' ')).toMatch(/corridas, pedaladas.*5 minutos.*equipa/s);
  });

  it('conquistas: obtidas primeiro, progresso das por obter, e a obtida sobrevive a definição desactivada', () => {
    const definicoes = [
      { id: 'km100', titulo: '100 km', icone: 'map', tipo: 'DISTANCIA_TOTAL', limiar: 100, unidade: 'km', ordem: 2 },
      { id: 'primeira', titulo: 'Primeira', icone: 'flag', tipo: 'TOTAL_ACTIVIDADES', limiar: 1, unidade: 'actividades', ordem: 1 },
      { id: 'uma', titulo: 'Numa só', icone: 'zap', tipo: 'DISTANCIA_ACTIVIDADE', limiar: 10, unidade: 'km', ordem: 3 },
    ];
    const obtidas = [
      { id: 'primeira', obtidaEmMs: AGORA - 3600000 },
      { id: 'velha', titulo: 'Antiga', icone: 'star', obtidaEmMs: AGORA - 90 * 86400000, limiar: 5, unidade: 'km' },
    ];
    const lista = C.montarConquistas({ definicoes, obtidas, utilizador: { distanciaTotalKm: 37.5 }, agora: AGORA });
    expect(lista.map(c => c.id)).toEqual(['primeira', 'velha', 'km100', 'uma']);
    expect(lista[0]).toMatchObject({ obtida: true, nova: true });
    expect(lista[1]).toMatchObject({ obtida: true, nova: false, titulo: 'Antiga' });
    expect(lista[2]).toMatchObject({ obtida: false, progresso: 0.375 });
    expect(C.textoProgresso(lista[2])).toBe('37,5/100 km');
    expect(lista[3].progresso).toBeNull(); // sem contador não se inventa progresso
  });

  it('semana de Angola começa na segunda 00:00 (UTC+1) e as estatísticas só somam o que o servidor validou', () => {
    const quartaTarde = Date.UTC(2026, 9, 28, 15, 0); // quarta 28-10-2026
    const inicio = R.inicioDaSemana(quartaTarde);
    expect(new Date(inicio).toISOString()).toBe('2026-10-25T23:00:00.000Z'); // segunda 26/10 00:00 em Angola
    expect(new Date(R.inicioDaSemana(Date.UTC(2026, 9, 25, 23, 30))).toISOString()).toBe('2026-10-25T23:00:00.000Z'); // segunda 00:30 locais
    expect(new Date(R.inicioDaSemana(Date.UTC(2026, 9, 25, 22, 30))).toISOString()).toBe('2026-10-18T23:00:00.000Z'); // domingo 23:30 locais
    const e = R.estatisticasDaSemana({
      actividades: [
        { estadoValidacao: 'VALIDA', distanciaValidadaKm: 5.004, duracaoValidadaSeg: 1800 },
        { estadoValidacao: 'VALIDA', distanciaValidadaKm: 3, duracaoValidadaSeg: 900, origem: 'MIGRADA' },
        { estadoValidacao: 'SINALIZADA', distanciaValidadaKm: 40, duracaoValidadaSeg: 3600 },
        { estadoValidacao: 'PENDENTE' },
        { estadoValidacao: 'VALIDA', eliminada: true, distanciaValidadaKm: 9, duracaoValidadaSeg: 600 },
      ],
      movimentos: [
        { tipo: 'GANHO_ACTIVIDADE', pontos: 40 }, { tipo: 'BONUS_META_DESAFIO', pontos: 50 }, { tipo: 'ESTORNO', pontos: -10 },
        { tipo: 'GASTO_RECOMPENSA', pontos: -300 }, { tipo: 'AJUSTE_ADMIN', pontos: 999 },
      ],
    });
    expect(e).toEqual({ distanciaKm: 5, tempoActivoMin: 30, actividades: 1, pontosGanhos: 80 });
  });
});

describe('ecrãs com dados reais', () => {
  it('Lista: o progresso vem do servidor (e actualiza em tempo real); concluído e por participar distinguem-se', async () => {
    fb.estado.docs.set('desafios/a', desafio({ titulo: 'Desafio A' }));
    fb.estado.docs.set('desafios/b', desafio({ titulo: 'Desafio B' }));
    fb.estado.docs.set('desafios/c', desafio({ titulo: 'Desafio C', meta: 5 }));
    fb.estado.docs.set('desafios/a/participantes/ana', participacao());
    fb.estado.docs.set('desafios/c/participantes/ana', participacao({ desafioId: 'c', estado: 'CONCLUIDO', progresso: 5, pontosCreditados: 120 }));
    fb.estado.docs.set('desafios/b/participantes/outra', participacao({ uid: 'outra', desafioId: 'b', progresso: 29 })); // não é minha
    const r = await montar(EcraListaDesafios);
    const t = textos(r);
    expect(t).toContain('12,3/30 km');
    expect(t).toContain('Concluído · +120 pontos');
    expect(t).toContain('Por participar'); // o B (a participação da "outra" não conta)
    expect(t).not.toContain('29');

    // O servidor valida mais uma actividade -> a app muda sozinha.
    await act(async () => { fb.escreverDoServidor('desafios/a/participantes/ana', participacao({ progresso: 20 })); });
    await tick();
    expect(textos(r)).toContain('20/30 km');
  });

  it('Detalhe: participar chama o servidor (não escreve no Firestore) e mostra o motivo se recusar', async () => {
    fb.estado.docs.set('desafios/a', desafio());
    const chamadas = [];
    fb.estado.funcoes.participarDesafio = async d => { chamadas.push(d); return { resultado: 'PARTICIPA' }; };
    const r = await montar(EcraDetalheDesafio, { route: { params: { id: 'a' } } });
    expect(textos(r)).toContain('Participar no desafio');
    expect(textos(r)).toContain('Ao completares a meta ganhas 120 pontos');
    expect(textos(r)).toContain('7 participantes');
    const botao = r.root.findAll(n => n.props?.onPress && n.props?.accessibilityLabel === 'Participar no desafio')[0] ?? r.root.findAll(n => n.props?.title === 'Participar no desafio')[0];
    await act(async () => { await botao.props.onPress(); });
    await tick();
    expect(chamadas).toEqual([{ desafioId: 'a' }]);
    expect(fb.estado.docs.has('desafios/a/participantes/ana')).toBe(false); // quem escreve é o servidor

    const alertas = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(() => {});
    fb.estado.funcoes.participarDesafio = async () => { throw Object.assign(new Error('Este desafio já terminou.'), { code: 'functions/failed-precondition' }); };
    await act(async () => { await botao.props.onPress(); });
    await tick();
    expect(alertas).toHaveBeenCalledWith('Não foi possível participar', 'Este desafio já terminou.');
    alertas.mockRestore();
  });

  it('Detalhe: participante em curso, concluído com pontos, e equipa com a minha contribuição', async () => {
    fb.estado.docs.set('desafios/a', desafio());
    fb.estado.docs.set('desafios/a/participantes/ana', participacao());
    let t = textos(await montar(EcraDetalheDesafio, { route: { params: { id: 'a' } } }));
    expect(t).toContain('12,3 / 30 km');
    expect(t).toContain('Já estás a participar');
    expect(t).toContain('3 actividades contaram');

    fb.repor(); reporCatalogo();
    fb.estado.docs.set('desafios/a', desafio());
    fb.estado.docs.set('desafios/a/participantes/ana', participacao({ estado: 'CONCLUIDO', progresso: 31, pontosCreditados: 120 }));
    t = textos(await montar(EcraDetalheDesafio, { route: { params: { id: 'a' } } }));
    expect(t).toContain('Desafio concluído! Ganhaste 120 pontos.');
    expect(t).toContain('100%');

    fb.repor(); reporCatalogo();
    fb.estado.docs.set('desafios/a', desafio({ ambito: 'EQUIPA', progressoEquipa: 21 }));
    fb.estado.docs.set('desafios/a/participantes/ana', participacao({ progresso: 4 }));
    t = textos(await montar(EcraDetalheDesafio, { route: { params: { id: 'a' } } }));
    expect(t).toContain('21 / 30 km');
    expect(t).toContain('A tua contribuição: 4 km');
  });

  it('Conquistas: reais (obtidas, por obter com progresso, sem exemplos da demo)', async () => {
    fb.estado.docs.set('conquistas/primeira', { titulo: 'Primeira actividade', descricao: 'Faz a primeira', icone: 'flag', tipo: 'TOTAL_ACTIVIDADES', limiar: 1, unidade: 'actividades', estado: 'ACTIVO', ordem: 1 });
    fb.estado.docs.set('conquistas/km100', { titulo: '100 km percorridos', icone: 'map', tipo: 'DISTANCIA_TOTAL', limiar: 100, unidade: 'km', estado: 'ACTIVO', ordem: 2 });
    fb.estado.docs.set('conquistas/rasc', { titulo: 'Rascunho secreto', icone: 'map', tipo: 'DISTANCIA_TOTAL', limiar: 1, unidade: 'km', estado: 'RASCUNHO' });
    fb.estado.docs.set('utilizadores/ana/conquistas/primeira', { conquistaId: 'primeira', titulo: 'Primeira actividade', icone: 'flag', tipo: 'TOTAL_ACTIVIDADES', limiar: 1, obtidaEm: ts(new Date(AGORA - 1000)) });
    const t = textos(await montar(EcraConquistas));
    expect(t).toContain('1/2');
    expect(t).toContain('Primeira actividade');
    expect(t).toContain('Nova!');
    expect(t).toContain('37,5/100 km');
    expect(t).toContain('1 desafio concluído');
    expect(t).not.toContain('Rascunho secreto');
    expect(t).not.toContain('Madrugador'); // exemplo da demo
  });

  it('sessão demo: desafios e conquistas de exemplo, sem tocar no Firestore', async () => {
    mockDemo = true;
    const espiao = jest.spyOn(fb.firestore, 'getDocs');
    const t = textos(await montar(EcraListaDesafios));
    expect(t).toContain('Corre 30km este mês');
    expect(textos(await montar(EcraConquistas))).toContain('Madrugador');
    expect(espiao).not.toHaveBeenCalled();
  });
});
