/**
 * Fase 8 - notificações na app: deep link, lista em Firestore (tempo real), contador, marcar lida, push com a app
 * aberta/fechada, permissão e PARIDADE com o servidor (catálogo das Functions).
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert, AppState } from 'react-native';
import { ProvedorTema } from '../src/context/ContextoTema';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockNotifee = {
  displayNotification: jest.fn(async () => {}), setBadgeCount: jest.fn(async () => {}),
  cancelAllNotifications: jest.fn(async () => {}), createChannel: jest.fn(async () => {}),
};
jest.mock('@notifee/react-native', () => ({ __esModule: true, default: mockNotifee }));
let mockAuth;
jest.mock('../src/context/ContextoAutenticacao', () => ({ useAutenticacao: () => mockAuth }));

const fake = require('../test-utils/firebaseFalso');
const { ROTAS } = require('../src/navigation/rotas');
const Ligacao = require('../src/utils/notificacoesLigacao');
const Servico = require('../src/services/firebase/notificacoes');
const Push = require('../src/services/notificacoesPush');
const Canais = require('../src/services/notificacoesCanais');
const { ProvedorNotificacoes, useNotificacoes, rotuloNaoLidas } = require('../src/context/ContextoNotificacoes');
const EcraNotificacoes = require('../src/screens/Notificacoes/EcraNotificacoes').default;
const EcraDefinicoes = require('../src/screens/Perfil/EcraDefinicoes').default;
const { PREFERENCIAS_OMISSAO } = require('../src/services/firebase/perfil');
const { apresentacaoDe } = require('../src/utils/notificacoesApresentacao');
const servidor = require('../../../firebase/functions/notificacoes/catalogo');

const ts = ms => ({ toDate: () => new Date(ms) });
const AGORA = Date.UTC(2026, 10, 4, 12, 0, 0);
const guardar = (uid, id, extra = {}) => fake.estado.docs.set(`utilizadores/${uid}/notificacoes/${id}`, {
  tipo: 'KULE', titulo: 'Novo kule', mensagem: 'Rui deu kule à tua publicação.', ecra: 'PUBLICACAO', params: { publicacaoId: 'p1' },
  lida: false, lidaEm: null, criadoEm: ts(AGORA), ...extra,
});
const doc = (uid, id) => fake.estado.docs.get(`utilizadores/${uid}/notificacoes/${id}`);
const AsyncStorage = require('@react-native-async-storage/async-storage');
const esperar = async (n = 3) => { for (let i = 0; i < n; i += 1) await act(async () => { await fake.tick(); }); };

const folhas = no => (no == null ? [] : typeof no === 'string' ? [no] : Array.isArray(no) ? no.flatMap(folhas) : folhas(no.children));
const textos = r => folhas(r.toJSON()).join('|');

let navegador;
const novoNavegador = ({ pronto = true, comAbas = true } = {}) => {
  navegador = {
    pronto, comAbas, navigate: jest.fn(),
    isReady: () => navegador.pronto,
    getRootState: () => ({ routes: navegador.comAbas ? [{ name: ROTAS.ABAS_PRINCIPAIS }] : [{ name: 'Autenticacao' }] }),
  };
  Ligacao.registarNavegador(navegador);
  return navegador;
};

beforeEach(async () => {
  await (AsyncStorage.default ?? AsyncStorage).clear();
  fake.repor();
  jest.clearAllMocks();
  Ligacao.descartarLigacaoPendente();
  mockAuth = { utilizador: { id: 'eu' }, eDemo: false, preferencias: { ...PREFERENCIAS_OMISSAO, notificacoesPush: false } };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  novoNavegador();
});

// ------------------------------------------------------------------------------ deep link
describe('deep link: destinoDe', () => {
  const d = (ecra, params) => Ligacao.destinoDe({ ecra, params });
  it('cada destino lógico abre o ecrã certo, com os parâmetros', () => {
    expect(d('PEDIDOS_AMIZADE')).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.PEDIDOS_AMIZADE, params: undefined });
    expect(d('PERFIL_UTILIZADOR', { utilizadorId: 'rui' })).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.PERFIL_UTILIZADOR, params: { id: 'rui' } });
    expect(d('PUBLICACAO', { publicacaoId: 'p1' })).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.PUBLICACAO, params: { id: 'p1' } });
    expect(d('DETALHE_DESAFIO', { desafioId: 'd1' })).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_DESAFIO, params: { id: 'd1' } });
    expect(d('DETALHE_ACTIVIDADE', { actividadeId: 'a1' })).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_ACTIVIDADE, params: { id: 'a1' } });
    expect(d('CONQUISTAS').tab).toBe(ROTAS.TAB_PERFIL);
    expect(d('CONQUISTAS').ecra).toBe(ROTAS.CONQUISTAS);
    expect(d('FEZADA')).toEqual({ tab: ROTAS.TAB_FEZADA, ecra: ROTAS.FEZADA, params: undefined });
    expect(d('INICIO').ecra).toBe(ROTAS.INICIO);
  });

  it('o que vem do push (tudo texto, campos soltos) e o que vem da lista (params) dão o mesmo destino', () => {
    const doPush = { notificacaoId: 'KULE.p1.rui', tipo: 'KULE', ecra: 'PUBLICACAO', publicacaoId: 'p1' };
    const daLista = { ecra: 'PUBLICACAO', params: { publicacaoId: 'p1' } };
    expect(Ligacao.destinoDe(doPush)).toEqual(Ligacao.destinoDe(daLista));
  });

  it('destino desconhecido, em falta ou sem o parâmetro necessário abre a lista de notificações', () => {
    const lista = { tab: ROTAS.TAB_INICIO, ecra: ROTAS.NOTIFICACOES, params: undefined };
    [undefined, null, {}, { ecra: 'INVENTADO' }, { ecra: 'PUBLICACAO' }, { ecra: 'PUBLICACAO', params: { publicacaoId: '  ' } },
      { ecra: 'DETALHE_DESAFIO', params: {} }, { ecra: 'PERFIL_UTILIZADOR', params: { utilizadorId: 5 } }, 'lixo']
      .forEach(dados => expect(Ligacao.destinoDe(dados)).toEqual(lista));
  });
});

describe('deep link: abrirDestino', () => {
  it('com as abas montadas navega já, mantendo o Início por baixo (initial: false)', () => {
    expect(Ligacao.abrirDestino({ ecra: 'PUBLICACAO', publicacaoId: 'p1' })).toBe(true);
    expect(navegador.navigate).toHaveBeenCalledWith(ROTAS.ABAS_PRINCIPAIS, {
      screen: ROTAS.TAB_INICIO, params: { screen: ROTAS.PUBLICACAO, params: { id: 'p1' }, initial: false },
    });
  });

  it('arranque a frio: sem navegador ou sem sessão fica pendente e abre quando houver abas', () => {
    novoNavegador({ pronto: false });
    expect(Ligacao.abrirDestino({ ecra: 'DETALHE_DESAFIO', desafioId: 'd1' })).toBe(false);
    expect(Ligacao.temLigacaoPendente()).toBe(true);
    expect(Ligacao.executarLigacaoPendente()).toBe(false);

    navegador.pronto = true; // o navegador montou, mas ainda mostra o login
    navegador.comAbas = false;
    expect(Ligacao.executarLigacaoPendente()).toBe(false);
    expect(navegador.navigate).not.toHaveBeenCalled();

    navegador.comAbas = true; // sessão restaurada
    expect(Ligacao.executarLigacaoPendente()).toBe(true);
    expect(navegador.navigate).toHaveBeenCalledTimes(1);
    expect(navegador.navigate.mock.calls[0][1].params.params).toEqual({ id: 'd1' });
    expect(Ligacao.executarLigacaoPendente()).toBe(false); // só abre uma vez
  });

  it('o último toque ganha; terminar sessão descarta o destino pendente (era da conta anterior)', () => {
    novoNavegador({ pronto: false });
    Ligacao.abrirDestino({ ecra: 'FEZADA' });
    Ligacao.abrirDestino({ ecra: 'CONQUISTAS' });
    navegador.pronto = true;
    Ligacao.executarLigacaoPendente();
    expect(navegador.navigate.mock.calls[0][1].screen).toBe(ROTAS.TAB_PERFIL);

    Ligacao.abrirDestino({ ecra: 'x' });
    novoNavegador({ pronto: false });
    Ligacao.abrirDestino({ ecra: 'FEZADA' });
    Ligacao.descartarLigacaoPendente();
    expect(Ligacao.temLigacaoPendente()).toBe(false);
  });
});

// ------------------------------------------------------------------------------ serviço Firestore
describe('serviço de notificações (Firestore)', () => {
  it('converte o documento (e tolera campos em falta)', () => {
    guardar('eu', 'n1', { origemUid: 'rui', origemAvatarUrl: 'https://f/x.jpg' });
    fake.estado.docs.set('utilizadores/eu/notificacoes/n2', { tipo: 'COMUNICADO', titulo: 'T' });
    const c = Servico.converterNotificacao({ id: 'n1', data: () => doc('eu', 'n1') });
    expect(c).toMatchObject({ id: 'n1', tipo: 'KULE', lida: false, ecra: 'PUBLICACAO', params: { publicacaoId: 'p1' }, origemUid: 'rui', data: new Date(AGORA).toISOString() });
    const vazio = Servico.converterNotificacao({ id: 'n2', data: () => doc('eu', 'n2') });
    expect(vazio).toMatchObject({ lida: false, mensagem: '', params: {}, ecra: null });
  });

  it('observarNotificacoes: mais recentes primeiro, e diz se há mais por carregar', async () => {
    for (let i = 0; i < 5; i += 1) guardar('eu', `n${i}`, { criadoEm: ts(AGORA + i * 1000), titulo: `T${i}` });
    const recebido = [];
    const parar = Servico.observarNotificacoes('eu', 3, (itens, info) => recebido.push([itens.map(n => n.titulo), info.temMais]), jest.fn());
    await esperar();
    expect(recebido.at(-1)).toEqual([['T4', 'T3', 'T2'], true]);
    parar();
    const todas = [];
    const parar2 = Servico.observarNotificacoes('eu', 10, (itens, info) => todas.push([itens.length, info.temMais]), jest.fn());
    await esperar();
    expect(todas.at(-1)).toEqual([5, false]);
    parar2();
  });

  it('observarNaoLidas conta só as não lidas e actualiza em tempo real', async () => {
    guardar('eu', 'a'); guardar('eu', 'b'); guardar('eu', 'c', { lida: true });
    const contagens = [];
    const parar = Servico.observarNaoLidas('eu', n => contagens.push(n), jest.fn());
    await esperar();
    expect(contagens.at(-1)).toBe(2);
    await Servico.marcarNotificacaoLida('eu', 'a');
    await esperar();
    expect(contagens.at(-1)).toBe(1);
    parar();
  });

  it('marcar como lida escreve só `lida` e `lidaEm` (é o que as regras permitem)', async () => {
    guardar('eu', 'a');
    fake.estado.relogio = AGORA;
    await Servico.marcarNotificacaoLida('eu', 'a');
    const d = doc('eu', 'a');
    expect(d.lida).toBe(true);
    expect(d.lidaEm.toDate().getTime()).toBe(AGORA);
    expect(d.titulo).toBe('Novo kule');
  });

  it('marcar todas: marca todas as não lidas (mais de um lote) e devolve quantas', async () => {
    for (let i = 0; i < 450; i += 1) guardar('eu', `n${i}`, { criadoEm: ts(AGORA + i) });
    guardar('eu', 'ja', { lida: true });
    guardar('outro', 'x');
    const total = await Servico.marcarTodasNotificacoesLidas('eu');
    expect(total).toBe(450);
    expect(fake.estado.commits).toEqual([400, 50]);
    expect([...fake.estado.docs].filter(([k, v]) => k.startsWith('utilizadores/eu/notificacoes/') && !v.lida)).toHaveLength(0);
    expect(doc('outro', 'x').lida).toBe(false);
    expect(await Servico.marcarTodasNotificacoesLidas('eu')).toBe(0);
  });

  it('apagar remove só essa', async () => {
    guardar('eu', 'a'); guardar('eu', 'b');
    await Servico.apagarNotificacao('eu', 'a');
    expect(doc('eu', 'a')).toBeUndefined();
    expect(doc('eu', 'b')).toBeDefined();
  });
});

// ------------------------------------------------------------------------------ contexto
function Sonda({ aoRender }) {
  aoRender(useNotificacoes());
  return null;
}
async function montarContexto() {
  const ref = { ctx: null };
  let r;
  await act(async () => { r = renderer.create(<ProvedorNotificacoes><Sonda aoRender={c => { ref.ctx = c; }} /></ProvedorNotificacoes>); });
  await esperar();
  return { r, ref };
}

describe('ContextoNotificacoes', () => {
  it('lê a lista e o contador do Firestore e actualiza quando o servidor cria uma notificação (app aberta)', async () => {
    guardar('eu', 'a', { criadoEm: ts(AGORA) });
    guardar('eu', 'b', { criadoEm: ts(AGORA + 1000), lida: true });
    const { r, ref } = await montarContexto();
    expect(ref.ctx.notificacoes.map(n => n.id)).toEqual(['b', 'a']);
    expect(ref.ctx.naoLidas).toBe(1);

    await act(async () => { fake.escreverDoServidor('utilizadores/eu/notificacoes/c', { tipo: 'DESAFIO_CONCLUIDO', titulo: 'Desafio concluído!', mensagem: 'x', lida: false, criadoEm: ts(AGORA + 5000), ecra: 'DETALHE_DESAFIO', params: { desafioId: 'd1' } }); });
    await esperar();
    expect(ref.ctx.notificacoes[0].id).toBe('c');
    expect(ref.ctx.naoLidas).toBe(2);
    r.unmount();
  });

  it('marcar lida e marcar todas baixam o contador; apagar tira da lista', async () => {
    guardar('eu', 'a'); guardar('eu', 'b', { criadoEm: ts(AGORA + 1) }); guardar('eu', 'c', { criadoEm: ts(AGORA + 2) });
    const { r, ref } = await montarContexto();
    expect(ref.ctx.naoLidas).toBe(3);
    await act(async () => { await ref.ctx.marcarLida('a'); }); await esperar();
    expect(ref.ctx.naoLidas).toBe(2);
    await act(async () => { await ref.ctx.apagar('b'); }); await esperar();
    expect(ref.ctx.notificacoes.map(n => n.id)).toEqual(['c', 'a']);
    await act(async () => { await ref.ctx.marcarTodasLidas(); }); await esperar();
    expect(ref.ctx.naoLidas).toBe(0);
    r.unmount();
  });

  it('abrir marca como lida e leva ao destino; uma já lida só navega', async () => {
    guardar('eu', 'a'); guardar('eu', 'b', { lida: true, ecra: 'FEZADA', params: {} });
    const { r, ref } = await montarContexto();
    const a = ref.ctx.notificacoes.find(n => n.id === 'a');
    await act(async () => { ref.ctx.abrir(a); }); await esperar();
    expect(doc('eu', 'a').lida).toBe(true);
    expect(navegador.navigate.mock.calls.at(-1)[1].params).toEqual({ screen: ROTAS.PUBLICACAO, params: { id: 'p1' }, initial: false });
    const b = ref.ctx.notificacoes.find(n => n.id === 'b');
    fake.estado.chamadas.length = 0;
    await act(async () => { ref.ctx.abrir(b); });
    expect(navegador.navigate.mock.calls.at(-1)[1].screen).toBe(ROTAS.TAB_FEZADA);
    r.unmount();
  });

  it('paginação: pede mais (30 -> 60) quando há mais', async () => {
    for (let i = 0; i < 40; i += 1) guardar('eu', `n${String(i).padStart(2, '0')}`, { criadoEm: ts(AGORA + i) });
    const { r, ref } = await montarContexto();
    expect(ref.ctx.notificacoes).toHaveLength(30);
    expect(ref.ctx.temMais).toBe(true);
    await act(async () => { ref.ctx.carregarMais(); }); await esperar();
    expect(ref.ctx.notificacoes).toHaveLength(40);
    expect(ref.ctx.temMais).toBe(false);
    r.unmount();
  });

  it('mudar de conta não mistura listas; sem sessão a lista fica vazia e limpa o que o sistema mostrava', async () => {
    guardar('eu', 'a'); guardar('outra', 'z', { titulo: 'da outra' });
    const ref = { ctx: null };
    let r;
    await act(async () => { r = renderer.create(<ProvedorNotificacoes><Sonda aoRender={c => { ref.ctx = c; }} /></ProvedorNotificacoes>); });
    await esperar();
    expect(ref.ctx.notificacoes.map(n => n.id)).toEqual(['a']);

    mockAuth = { ...mockAuth, utilizador: { id: 'outra' } };
    await act(async () => { r.update(<ProvedorNotificacoes><Sonda aoRender={c => { ref.ctx = c; }} /></ProvedorNotificacoes>); });
    await esperar();
    expect(ref.ctx.notificacoes.map(n => n.titulo)).toEqual(['da outra']);

    mockAuth = { ...mockAuth, utilizador: null };
    await act(async () => { r.update(<ProvedorNotificacoes><Sonda aoRender={c => { ref.ctx = c; }} /></ProvedorNotificacoes>); });
    await esperar();
    expect(ref.ctx.naoLidas).toBe(0);
    expect(mockNotifee.cancelAllNotifications).toHaveBeenCalled();
    r.unmount();
  });

  it('a conta de demonstração usa a lista de exemplo (sem Firestore) e marca como lida em memória', async () => {
    mockAuth = { utilizador: { id: 'demo' }, eDemo: true, preferencias: PREFERENCIAS_OMISSAO };
    guardar('demo', 'nao-deve-aparecer');
    const { r, ref } = await montarContexto();
    expect(ref.ctx.notificacoes.length).toBeGreaterThan(0);
    expect(ref.ctx.notificacoes.some(n => n.id === 'nao-deve-aparecer')).toBe(false);
    const antes = ref.ctx.naoLidas;
    expect(antes).toBeGreaterThan(0);
    await act(async () => { await ref.ctx.marcarTodasLidas(); });
    expect(ref.ctx.naoLidas).toBe(0);
    expect(Alert.alert).not.toHaveBeenCalled(); // a demo não pede permissão
    r.unmount();
  });

  it('número no ícone da app acompanha o contador', async () => {
    guardar('eu', 'a'); guardar('eu', 'b');
    const { r } = await montarContexto();
    expect(mockNotifee.setBadgeCount).toHaveBeenLastCalledWith(2);
    r.unmount();
  });

  it('rotuloNaoLidas: 99+ acima do limite', () => {
    expect([rotuloNaoLidas(3), rotuloNaoLidas(99), rotuloNaoLidas(100)]).toEqual(['3', '99', '99+']);
  });
});

describe('permissão de notificações', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    mockAuth = { utilizador: { id: 'eu' }, eDemo: false, preferencias: { ...PREFERENCIAS_OMISSAO } };
    fake.estado.docs.set('utilizadores/eu', { uid: 'eu' });
  });
  afterEach(() => jest.useRealTimers());

  const esperarPedido = async () => { await esperar(); await act(async () => { jest.advanceTimersByTime(2000); await fake.tick(); }); };

  it('pergunta UMA vez, explicando antes do pedido do sistema; "Activar" pede a permissão e regista o dispositivo com push activo', async () => {
    const { r } = await montarContexto();
    await esperarPedido();
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    const [titulo, , botoes] = Alert.alert.mock.calls[0];
    expect(titulo).toBe('Receber notificações?');
    fake.estado.respostaPedidoPush = 1;
    await act(async () => { await botoes.find(b => b.text === 'Activar').onPress(); await fake.tick(); });
    await esperar();
    expect(fake.estado.permissaoPush).toBe(1);
    const dispositivo = fake.estado.docs.get('utilizadores/eu/dispositivos/instalacao-aaaa1111bbbb');
    expect(dispositivo).toMatchObject({ pushActivo: true, fcmToken: 'fcm-token-1' });
    r.unmount();

    // Voltar a abrir a app: já perguntou, não insiste.
    Alert.alert.mockClear();
    fake.estado.permissaoPush = -1;
    const segunda = await montarContexto();
    await esperarPedido();
    expect(Alert.alert).not.toHaveBeenCalled();
    segunda.r.unmount();
  });

  it('"Agora não" não pede nada ao sistema e não volta a perguntar', async () => {
    const { r } = await montarContexto();
    await esperarPedido();
    const botoes = Alert.alert.mock.calls[0][2];
    await act(async () => { botoes.find(b => b.text === 'Agora não').onPress?.(); });
    expect(fake.estado.permissaoPush).toBe(-1);
    r.unmount();
    Alert.alert.mockClear();
    const segunda = await montarContexto();
    await esperarPedido();
    expect(Alert.alert).not.toHaveBeenCalled();
    segunda.r.unmount();
  });

  it('não pergunta se o push está desligado nas preferências, nem se a permissão já foi decidida', async () => {
    mockAuth = { ...mockAuth, preferencias: { ...PREFERENCIAS_OMISSAO, notificacoesPush: false } };
    let m = await montarContexto();
    await esperarPedido();
    m.r.unmount();
    mockAuth = { ...mockAuth, utilizador: { id: 'eu2' }, preferencias: { ...PREFERENCIAS_OMISSAO } };
    fake.estado.permissaoPush = 1;
    m = await montarContexto();
    await esperarPedido();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(m.ref.ctx.estadoPermissao).toBe('concedida');
    m.r.unmount();
  });

  it('se a permissão for dada nas definições do telemóvel, ao voltar à app o dispositivo passa a receber push', async () => {
    fake.estado.permissaoPush = 0; // negada
    let ouvinte;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, fn) => { ouvinte = fn; return { remove: jest.fn() }; });
    const { r, ref } = await montarContexto();
    await esperarPedido();
    expect(ref.ctx.estadoPermissao).toBe('negada');
    fake.estado.permissaoPush = 1; // o utilizador activou-as nas definições do sistema
    await act(async () => { ouvinte('active'); await fake.tick(); });
    await esperar();
    expect(ref.ctx.estadoPermissao).toBe('concedida');
    expect(fake.estado.docs.get('utilizadores/eu/dispositivos/instalacao-aaaa1111bbbb')?.pushActivo).toBe(true);
    r.unmount();
  });
});

// ------------------------------------------------------------------------------ ecrã
describe('EcraNotificacoes', () => {
  const nav = () => ({ navigate: jest.fn(), goBack: jest.fn() });
  const montarEcra = async () => {
    let r;
    await act(async () => { r = renderer.create(<ProvedorTema><ProvedorNotificacoes><EcraNotificacoes navigation={nav()} /></ProvedorNotificacoes></ProvedorTema>); });
    await esperar();
    return r;
  };
  const premir = async (r, texto) => {
    const alvos = r.root.findAll(n => typeof n.props.onPress === 'function' && folhas(n).join('').includes(texto));
    await act(async () => { await alvos[alvos.length - 1].props.onPress(); });
    await esperar();
  };

  it('mostra as notificações do servidor com o contador "por ler"', async () => {
    guardar('eu', 'a', { titulo: 'Rui aceitou o teu pedido', mensagem: 'Já são amigos', tipo: 'AMIZADE_ACEITE' });
    guardar('eu', 'b', { lida: true, titulo: 'Nova conquista!', mensagem: 'Primeiro passo', tipo: 'CONQUISTA_NOVA', criadoEm: ts(AGORA - 1000) });
    const r = await montarEcra();
    const t = textos(r);
    expect(t).toContain('Rui aceitou o teu pedido');
    expect(t).toContain('Nova conquista!');
    expect(t).toContain('1 por ler');
    r.unmount();
  });

  it('tocar abre o destino e marca como lida; sem notificações mostra o estado vazio', async () => {
    guardar('eu', 'a', { titulo: 'Desafio concluído!', ecra: 'DETALHE_DESAFIO', params: { desafioId: 'd1' }, tipo: 'DESAFIO_CONCLUIDO' });
    const r = await montarEcra();
    await premir(r, 'Desafio concluído!');
    expect(doc('eu', 'a').lida).toBe(true);
    expect(navegador.navigate.mock.calls.at(-1)[1].params.params).toEqual({ id: 'd1' });
    r.unmount();

    fake.estado.docs.clear();
    const vazio = await montarEcra();
    expect(textos(vazio)).toContain('Sem notificações');
    vazio.unmount();
  });

  it('"marcar todas como lidas" limpa o contador; manter premido pede confirmação para apagar', async () => {
    guardar('eu', 'a', { titulo: 'Primeira' }); guardar('eu', 'b', { titulo: 'Segunda', criadoEm: ts(AGORA + 1) });
    const r = await montarEcra();
    const marcar = r.root.findAll(n => n.props.accessibilityLabel === 'Marcar todas como lidas' && typeof n.props.onPress === 'function')[0];
    await act(async () => { await marcar.props.onPress(); });
    await esperar();
    expect(textos(r)).not.toContain('por ler');

    const linha = r.root.findAll(n => typeof n.props.onLongPress === 'function' && folhas(n).join('').includes('Primeira'))[0];
    await act(async () => { linha.props.onLongPress(); });
    const botoes = Alert.alert.mock.calls.at(-1)[2];
    await act(async () => { botoes.find(b => b.text === 'Apagar').onPress(); await fake.tick(); });
    await esperar();
    expect(doc('eu', 'a')).toBeUndefined();
    r.unmount();
  });

  it('com as notificações desactivadas no telemóvel avisa e leva às definições', async () => {
    fake.estado.permissaoPush = 0;
    mockAuth = { ...mockAuth, preferencias: { ...PREFERENCIAS_OMISSAO, notificacoesPush: false } };
    const r = await montarEcra();
    expect(textos(r)).toContain('desactivadas no telemóvel');
    r.unmount();
  });
});

describe('Definições: preferências por tipo', () => {
  it('mostra os interruptores por tipo e cada um guarda a sua preferência', async () => {
    const definirPreferencia = jest.fn(async () => {});
    mockAuth = {
      utilizador: { id: 'eu' }, eDemo: false, preferencias: { ...PREFERENCIAS_OMISSAO }, definirPreferencia, definirNotificacoesPush: jest.fn(async () => true),
      eliminarConta: jest.fn(), temSenha: false,
    };
    let r;
    await act(async () => { r = renderer.create(<ProvedorTema><EcraDefinicoes navigation={{ navigate: jest.fn(), goBack: jest.fn() }} /></ProvedorTema>); });
    await esperar();
    const t = textos(r);
    ['Notificações push', 'Amigos', 'Kules e dicas', 'Desafios e conquistas', 'Novos benefícios'].forEach(rotulo => expect(t).toContain(rotulo));

    const comutador = titulo => {
      const linha = r.root.findAll(n => n.props.title === titulo && n.props.right)[0];
      return linha.props.right.props.onValueChange;
    };
    await act(async () => { comutador('Kules e dicas')(false); comutador('Desafios e conquistas')(false); comutador('Amigos')(false); comutador('Novos benefícios')(false); });
    expect(definirPreferencia.mock.calls).toEqual([
      ['notificacoesInteraccoes', false], ['notificacoesDesafios', false], ['notificacoesAmigos', false], ['notificarBeneficios', false],
    ]);
    r.unmount();
  });
});

// ------------------------------------------------------------------------------ push em execução
describe('push: app aberta, em segundo plano e fechada', () => {
  const mensagem = (extra = {}) => ({
    notification: { title: 'Pedido aceite', body: 'Rui aceitou o teu pedido de amizade.', android: { channelId: 'amigos' } },
    data: { notificacaoId: 'AMIZADE_ACEITE.rui.e1', tipo: 'AMIZADE_ACEITE', ecra: 'PERFIL_UTILIZADOR', utilizadorId: 'rui' },
    ...extra,
  });

  it('app aberta: o FCM não mostra nada, por isso mostra-se com o Notifee no canal certo e com o destino nos dados', async () => {
    const parar = Push.iniciarPush({ estaAutenticado: () => true });
    await fake.receberPush(mensagem());
    expect(mockNotifee.displayNotification).toHaveBeenCalledTimes(1);
    const n = mockNotifee.displayNotification.mock.calls[0][0];
    expect(n).toMatchObject({ id: 'AMIZADE_ACEITE.rui.e1', title: 'Pedido aceite', body: 'Rui aceitou o teu pedido de amizade.' });
    expect(n.android.channelId).toBe('amigos');
    expect(n.android.smallIcon).toBe('ic_notification');
    expect(n.data).toMatchObject({ ecra: 'PERFIL_UTILIZADOR', utilizadorId: 'rui' });
    expect(Push.eNotificacaoDoServidor(n)).toBe(true);
    parar();
  });

  it('sem sessão, ou sem texto, não mostra nada; depois de parar, deixa de escutar', async () => {
    const parar = Push.iniciarPush({ estaAutenticado: () => false });
    await fake.receberPush(mensagem());
    expect(mockNotifee.displayNotification).not.toHaveBeenCalled();
    parar();
    const parar2 = Push.iniciarPush({ estaAutenticado: () => true });
    await fake.receberPush({ data: { ecra: 'FEZADA' } });
    expect(mockNotifee.displayNotification).not.toHaveBeenCalled();
    parar2();
    await fake.receberPush(mensagem());
    expect(mockNotifee.displayNotification).not.toHaveBeenCalled();
  });

  it('app em segundo plano: tocar na notificação abre o ecrã certo (perfil de quem aceitou)', () => {
    const parar = Push.iniciarPush();
    fake.tocarPush(mensagem());
    expect(navegador.navigate).toHaveBeenCalledWith(ROTAS.ABAS_PRINCIPAIS, {
      screen: ROTAS.TAB_INICIO, params: { screen: ROTAS.PERFIL_UTILIZADOR, params: { id: 'rui' }, initial: false },
    });
    parar();
  });

  it('app fechada: o toque que a abriu fica pendente até haver sessão e depois abre o ecrã (desafio concluído)', async () => {
    novoNavegador({ pronto: false });
    fake.estado.notificacaoInicial = { data: { notificacaoId: 'DESAFIO_CONCLUIDO.d1', tipo: 'DESAFIO_CONCLUIDO', ecra: 'DETALHE_DESAFIO', desafioId: 'd1' } };
    const parar = Push.iniciarPush();
    await act(async () => { await fake.tick(); });
    expect(Ligacao.temLigacaoPendente()).toBe(true);
    expect(navegador.navigate).not.toHaveBeenCalled();

    navegador.pronto = true; // sessão restaurada e abas montadas
    Ligacao.executarLigacaoPendente();
    expect(navegador.navigate.mock.calls[0][1].params).toEqual({ screen: ROTAS.DETALHE_DESAFIO, params: { id: 'd1' }, initial: false });
    parar();
  });

  it('tratarToque ignora toques sem dados', () => {
    expect(Push.tratarToque(null)).toBe(false);
    expect(Push.eNotificacaoDoServidor({ data: {} })).toBe(false); // a da actividade em curso não leva `ecra`
  });
});

describe('canais Android', () => {
  it('criam-se todos no arranque (só no Android) com ids únicos', async () => {
    const { Platform } = require('react-native');
    const ids = Canais.CANAIS_NOTIFICACAO.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);

    const original = Platform.OS;
    try {
      Platform.OS = 'ios'; // o iOS não tem canais
      await Canais.criarCanaisNotificacao();
      expect(mockNotifee.createChannel).not.toHaveBeenCalled();
      Platform.OS = 'android';
      await Canais.criarCanaisNotificacao();
    } finally {
      Platform.OS = original;
    }
    expect(mockNotifee.createChannel).toHaveBeenCalledTimes(ids.length);
    expect(mockNotifee.createChannel.mock.calls.map(c => c[0].id).sort()).toEqual([...ids].sort());
  });

  it('o canal do push vem da mensagem; um canal desconhecido cai no canal por omissão', () => {
    expect(Canais.canalDe({ notification: { android: { channelId: 'desafios' } } })).toBe('desafios');
    expect(Canais.canalDe({ data: { canal: 'conta' } })).toBe('conta');
    expect(Canais.canalDe({ notification: { android: { channelId: 'inventado' } } })).toBe(Canais.CANAL_OMISSAO);
    expect(Canais.canalDe(null)).toBe(Canais.CANAL_OMISSAO);
  });
});

describe('dispositivos: terminar sessão', () => {
  it('apaga o dispositivo e o token FCM (a próxima conta neste telemóvel recebe um novo)', async () => {
    const { registarDispositivo, removerDispositivoActual } = require('../src/services/firebase/dispositivos');
    fake.criarContaRegistada();
    fake.estado.permissaoPush = 1;
    await registarDispositivo('eu');
    expect(fake.estado.docs.has('utilizadores/eu/dispositivos/instalacao-aaaa1111bbbb')).toBe(true);
    await removerDispositivoActual('eu');
    expect(fake.estado.docs.has('utilizadores/eu/dispositivos/instalacao-aaaa1111bbbb')).toBe(false);
    expect(fake.estado.chamadas.some(c => c[0] === 'deleteToken')).toBe(true);
  });
});

// ------------------------------------------------------------------------------ paridade com o servidor
describe('paridade app <-> servidor (functions/notificacoes/catalogo.js)', () => {
  it('todos os destinos que o servidor pode enviar abrem um ecrã (nenhum cai no fallback por engano)', () => {
    const params = { utilizadorId: 'u', publicacaoId: 'p', desafioId: 'd', actividadeId: 'a', matangaId: 'm', eventoId: 'e' };
    Object.values(servidor.ECRA).filter(e => e !== servidor.ECRA.NOTIFICACOES).forEach(ecra => {
      const destino = Ligacao.destinoDe({ ecra, params });
      expect(destino.ecra).not.toBe(ROTAS.NOTIFICACOES);
    });
    expect(Ligacao.destinoDe({ ecra: 'NOTIFICACOES' }).ecra).toBe(ROTAS.NOTIFICACOES);
  });

  it('o destino de cada tipo usa os parâmetros que o servidor envia', () => {
    servidor.TIPOS.forEach(tipo => {
      const def = servidor.definicaoDe(tipo);
      const params = Object.fromEntries((def.parametros ?? []).map(p => [p, 'x1']));
      const destino = Ligacao.destinoDe({ ecra: def.ecra, params });
      if (def.ecra !== 'NOTIFICACOES') expect({ tipo, ecra: destino.ecra }).not.toEqual({ tipo, ecra: ROTAS.NOTIFICACOES });
    });
  });

  it('os ecrãs de destino existem na pilha que a ligação usa', () => {
    // Início tem as pilhas de: pedidos, perfil, publicação, desafio, actividade, notificações; Perfil: conquistas; Fezada: fezada.
    const fs = require('fs');
    const pilha = nome => fs.readFileSync(`${__dirname}/../src/navigation/${nome}.js`, 'utf8');
    const inicio = pilha('NavegadorPilhaInicio');
    ['PEDIDOS_AMIZADE', 'PERFIL_UTILIZADOR', 'PUBLICACAO', 'DETALHE_DESAFIO', 'DETALHE_ACTIVIDADE', 'NOTIFICACOES', 'INICIO'].forEach(r => expect(inicio).toContain(`ROTAS.${r}`));
    expect(pilha('NavegadorPilhaPerfil')).toContain('ROTAS.CONQUISTAS');
    expect(pilha('NavegadorPilhaFezada')).toContain('ROTAS.FEZADA');
  });

  it('os canais do servidor são exactamente os criados na app (e o canal por omissão do manifesto existe)', () => {
    expect(Canais.CANAIS_NOTIFICACAO.map(c => c.id).sort()).toEqual(Object.values(servidor.CANAL).sort());
    const fs = require('fs');
    const manifesto = fs.readFileSync(`${__dirname}/../android/app/src/main/AndroidManifest.xml`, 'utf8');
    expect(manifesto).toContain(`android:value="${Canais.CANAL_OMISSAO}"`);
    expect(manifesto).toContain('default_notification_icon');
    expect(manifesto).toContain('default_notification_color');
  });

  it('todos os tipos têm apresentação (ícone) e todas as preferências do servidor existem na app e nas regras', () => {
    // Cada tipo tem o seu desenho (só o comunicado usa o genérico, que também serve de reserva).
    servidor.TIPOS.filter(t => t !== 'COMUNICADO').forEach(tipo => expect({ tipo, generico: apresentacaoDe(tipo) === apresentacaoDe('__x__') }).toEqual({ tipo, generico: false }));
    servidor.TIPOS.forEach(tipo => {
      const pref = servidor.definicaoDe(tipo).preferencia;
      if (pref) expect(Object.keys(PREFERENCIAS_OMISSAO)).toContain(pref);
    });
    Object.values(servidor.PREFERENCIA).forEach(p => expect(Object.keys(PREFERENCIAS_OMISSAO)).toContain(p));
    const regras = require('fs').readFileSync(`${__dirname}/../../../firebase/firestore.rules`, 'utf8');
    Object.keys(PREFERENCIAS_OMISSAO).forEach(p => expect(regras).toContain(`'${p}'`));
  });

  it('as preferências por omissão da app ligam tudo (como o servidor assume quando faltam)', () => {
    Object.values(servidor.PREFERENCIA).forEach(p => expect(PREFERENCIAS_OMISSAO[p]).toBe(true));
  });
});
