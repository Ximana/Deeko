/** Fase 9 - ecrãs reais de Matanga e eventos com o servidor simulado: renderizam, mostram o que vem do servidor e agem. */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';
import { ProvedorTema } from '../src/context/ContextoTema';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-native-clipboard/clipboard', () => ({ setString: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useFocusEffect: cb => require('react').useEffect(cb, [cb]) }));
jest.mock('../src/utils/posicaoActual', () => ({ obterPosicaoActual: jest.fn() }));

const mockCom = new Proxy({}, { get: (alvo, nome) => (nome in alvo ? alvo[nome] : (alvo[nome] = jest.fn())) });
jest.mock('../src/services/firebase', () => mockCom);
let mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: {} }, eDemo: false };
jest.mock('../src/context/ContextoAutenticacao', () => ({ useAutenticacao: () => mockAuth }));

const { converterMatanga, converterEvento } = require('../src/utils/comunidade');
const { obterPosicaoActual } = require('../src/utils/posicaoActual');
const EcraListaClubesReal = require('../src/screens/Explorar/EcraListaClubesReal').default;
const EcraDetalheClubeReal = require('../src/screens/Explorar/EcraDetalheClubeReal').default;
const EcraDetalheEventoReal = require('../src/screens/Explorar/EcraDetalheEventoReal').default;
const EcraListaInscritosReal = require('../src/screens/Explorar/EcraListaInscritosReal').default;
const EcraCheckinEvento = require('../src/screens/Explorar/EcraCheckinEvento').default;
const EcraListaClubes = require('../src/screens/Explorar/EcraListaClubes').default;

const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), addListener: () => () => {} });
const folhas = no => (no == null ? [] : typeof no === 'string' ? [no] : Array.isArray(no) ? no.flatMap(folhas) : folhas(no.children));
const textos = r => folhas(r.toJSON()).join('|');
const montar = async (Ecra, { navigation = nav(), params = {} } = {}) => {
  let r;
  await act(async () => { r = renderer.create(<ProvedorTema><Ecra navigation={navigation} route={{ params }} /></ProvedorTema>); });
  await act(async () => { await Promise.resolve(); });
  return r;
};
const premir = async (r, texto) => {
  const todos = r.root.findAll(n => typeof n.props.onPress === 'function' && folhas(n).join('').includes(texto));
  const alvo = todos[todos.length - 1];
  if (!alvo) throw new Error(`Sem botão com "${texto}" em: ${textos(r)}`);
  await act(async () => { await alvo.props.onPress(); });
};
const premirRotulo = async (r, rotulo) => {
  const alvo = r.root.findAll(n => n.props.accessibilityLabel === rotulo && typeof n.props.onPress === 'function')[0];
  if (!alvo) throw new Error(`Sem controlo "${rotulo}"`);
  await act(async () => { await alvo.props.onPress(); });
};

const AGORA = Date.now();
const HORA = 3600e3;
const dMatanga = (extra = {}) => ({ nome: 'Kero Runners', tipo: 'CORRIDA', descricao: 'Treinos', local: 'Marginal', privada: false, numKamones: 3, numPedidos: 0, donoId: 'ana', donoNome: 'Ana', estado: 'ACTIVA', ...extra });
const matanga = (extra = {}, rel = {}) => converterMatanga('m1', dMatanga(extra), rel);
const dEvento = (extra = {}) => ({ titulo: 'Corrida da Marginal', tipo: 'CORRIDA', data: new Date(AGORA + 48 * HORA), local: 'Marginal', capacidade: 10, numInscritos: 4, organizadorId: 'org', organizadorNome: 'Org', estado: 'ACTIVO', ...extra });
const evento = (extra = {}, ctx = {}) => converterEvento('u-e1abcdef', dEvento(extra), { uid: 'eu', ...ctx });

beforeEach(() => {
  Object.values(mockCom).forEach(f => f.mockReset());
  mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: {} }, eDemo: false };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockCom.listarMinhasMatangas.mockResolvedValue([]);
  mockCom.listarMeusConvites.mockResolvedValue([]);
  mockCom.listarMatangas.mockResolvedValue({ itens: [], cursor: null, fim: true });
  mockCom.listarEventosDaMatanga.mockResolvedValue([]);
  mockCom.listarKamones.mockResolvedValue({ itens: [], cursor: null, fim: true });
  mockCom.listarPedidosDaMatanga.mockResolvedValue([]);
  mockCom.obterCodigoDaMatanga.mockResolvedValue(null);
});

describe('Matanga: lista', () => {
  it('conta real mostra as Matangas do servidor (descobrir) com Kamones e se é aberta', async () => {
    mockCom.listarMatangas.mockResolvedValue({ itens: [matanga(), matanga({ nome: 'Só amigos', privada: true })], cursor: null, fim: true });
    const r = await montar(EcraListaClubes);
    const t = textos(r);
    expect(t).toContain('Kero Runners');
    expect(t).toContain('3 kamones');
    expect(t).toContain('Aberta');
    expect(t).toContain('Só por convite');
    expect(mockCom.listarMatangas).toHaveBeenCalledWith('eu', expect.objectContaining({ termo: '' }));
    r.unmount();
  });

  it('mostra os convites pendentes e aceita um', async () => {
    mockCom.listarMeusConvites.mockResolvedValue([converterMatanga('m9', dMatanga({ nome: 'Convidada' }), { convite: { porNome: 'Rui' } })]);
    mockCom.aceitarConvite.mockResolvedValue({ resultado: 'ENTROU' });
    const navigation = nav();
    const r = await montar(EcraListaClubes, { navigation });
    expect(textos(r)).toContain('Rui convidou-te');
    await premir(r, 'Aceitar');
    expect(mockCom.aceitarConvite).toHaveBeenCalledWith('m9');
    expect(navigation.navigate).toHaveBeenCalledWith('DetalheClube', { id: 'm9' });
    r.unmount();
  });

  it('entrar com código normaliza-o e abre a Matanga', async () => {
    mockCom.entrarNaMatangaPorCodigo.mockResolvedValue({ resultado: 'ENTROU', matangaId: 'm7' });
    const navigation = nav();
    const r = await montar(EcraListaClubes, { navigation });
    const campo = r.root.findAll(n => n.props.placeholder === 'MAT-7QK2XD')[0];
    await act(async () => { campo.props.onChangeText('mat-7qk2xd'); });
    await premir(r, 'Entrar');
    expect(mockCom.entrarNaMatangaPorCodigo).toHaveBeenCalledWith('mat-7qk2xd');
    expect(navigation.navigate).toHaveBeenCalledWith('DetalheClube', { id: 'm7' });
    r.unmount();
  });

  it('o convidado (demo) continua a ver a demonstração local, sem chamar o servidor', async () => {
    mockAuth = { utilizador: { id: 'demo-1', nome: 'Demo' }, eDemo: true };
    const r = await montar(EcraListaClubes);
    expect(mockCom.listarMatangas).not.toHaveBeenCalled();
    r.unmount();
  });
});

describe('Matanga: detalhe', () => {
  it('visitante de uma Matanga aberta: "Juntar-me" entra pelo servidor; não vê Kamones nem código', async () => {
    mockCom.obterMatanga.mockResolvedValue(matanga());
    mockCom.entrarNaMatanga.mockResolvedValue({ resultado: 'ENTROU' });
    const r = await montar(EcraDetalheClubeReal, { params: { id: 'm1' } });
    expect(textos(r)).toContain('Juntar-me à Matanga');
    expect(textos(r)).not.toContain('CÓDIGO DA MATANGA');
    expect(mockCom.listarKamones).not.toHaveBeenCalled();
    await premir(r, 'Juntar-me à Matanga');
    expect(mockCom.entrarNaMatanga).toHaveBeenCalledWith('m1');
    r.unmount();
  });

  it('Matanga só por convite: pede para entrar; com pedido enviado pode cancelar', async () => {
    mockCom.obterMatanga.mockResolvedValue(matanga({ privada: true }));
    mockCom.entrarNaMatanga.mockResolvedValue({ resultado: 'PEDIDO_ENVIADO' });
    let r = await montar(EcraDetalheClubeReal, { params: { id: 'm1' } });
    await premir(r, 'Pedir para entrar');
    expect(mockCom.entrarNaMatanga).toHaveBeenCalledWith('m1');
    r.unmount();
    mockCom.obterMatanga.mockResolvedValue(matanga({ privada: true }, { pedido: true }));
    mockCom.cancelarPedidoDeEntrada.mockResolvedValue({ resultado: 'CANCELADO' });
    r = await montar(EcraDetalheClubeReal, { params: { id: 'm1' } });
    expect(textos(r)).toContain('Pedido enviado');
    await premir(r, 'Cancelar pedido');
    expect(mockCom.cancelarPedidoDeEntrada).toHaveBeenCalledWith('m1');
    r.unmount();
  });

  it('Kamone vê Kamones, código e eventos; sair pede confirmação e só então chama o servidor', async () => {
    mockCom.obterMatanga.mockResolvedValue(matanga({}, { papel: 'MEMBRO' }));
    mockCom.listarKamones.mockResolvedValue({ itens: [{ id: 'ana', nome: 'Ana', avatarUrl: null, papel: 'DONO' }, { id: 'eu', nome: 'Eu', avatarUrl: null, papel: 'MEMBRO' }], cursor: null, fim: true });
    mockCom.obterCodigoDaMatanga.mockResolvedValue('MAT-7QK2XD');
    mockCom.listarEventosDaMatanga.mockResolvedValue([evento({ titulo: 'Treino de sábado', visibilidade: 'KAMONES', matangaId: 'm1' })]);
    mockCom.sairDaMatanga.mockResolvedValue({ resultado: 'SAIU' });
    const navigation = nav();
    const r = await montar(EcraDetalheClubeReal, { navigation, params: { id: 'm1' } });
    const t = textos(r);
    expect(t).toContain('MAT-7QK2XD');
    expect(t).toContain('Ana');
    expect(t).toContain('Treino de sábado');
    expect(t).toContain('Só Kamones');
    await premir(r, 'Sair da Matanga');
    expect(mockCom.sairDaMatanga).not.toHaveBeenCalled(); // confirmação primeiro
    const botoes = Alert.alert.mock.calls[0][2];
    await act(async () => { await botoes.find(b => b.text === 'Sair').onPress(); });
    expect(mockCom.sairDaMatanga).toHaveBeenCalledWith('m1');
    expect(navigation.goBack).toHaveBeenCalled();
    r.unmount();
  });

  it('dono: sem "Sair"; vê pedidos de entrada e decide-os', async () => {
    mockCom.obterMatanga.mockResolvedValue(matanga({ privada: true, donoId: 'eu' }, { papel: 'DONO' }));
    mockCom.listarKamones.mockResolvedValue({ itens: [{ id: 'eu', nome: 'Eu', avatarUrl: null, papel: 'DONO' }], cursor: null, fim: true });
    mockCom.listarPedidosDaMatanga.mockResolvedValue([{ id: 'bia', nome: 'Bia', avatarUrl: null }]);
    mockCom.aceitarPedidoDeEntrada.mockResolvedValue({ resultado: 'ACEITE' });
    const r = await montar(EcraDetalheClubeReal, { params: { id: 'm1' } });
    expect(textos(r)).not.toContain('Sair da Matanga');
    expect(textos(r)).toContain('Pedidos de entrada (1)');
    expect(textos(r)).toContain('Bia');
    await premirRotulo(r, 'Aceitar Bia');
    expect(mockCom.aceitarPedidoDeEntrada).toHaveBeenCalledWith('m1', 'bia');
    r.unmount();
  });

  it('um erro do servidor aparece em português', async () => {
    mockCom.obterMatanga.mockResolvedValue(matanga());
    mockCom.entrarNaMatanga.mockRejectedValue(Object.assign(new Error('Esta Matanga já atingiu o número máximo de Kamones.'), { code: 'app/servidor' }));
    const r = await montar(EcraDetalheClubeReal, { params: { id: 'm1' } });
    await premir(r, 'Juntar-me à Matanga');
    expect(Alert.alert).toHaveBeenCalledWith('Não foi possível entrar', expect.stringContaining('máximo de Kamones'));
    r.unmount();
  });

  it('Matanga que já não está disponível mostra aviso (sem crash)', async () => {
    mockCom.obterMatanga.mockResolvedValue(null);
    const r = await montar(EcraDetalheClubeReal, { params: { id: 'm1' } });
    expect(textos(r)).toContain('Matanga indisponível');
    r.unmount();
  });
});

describe('Evento: detalhe', () => {
  const abrir = async (ev, extra = {}) => {
    mockCom.obterEvento.mockResolvedValue(ev);
    return montar(EcraDetalheEventoReal, { params: { id: 'u-e1abcdef' }, ...extra });
  };

  it('mostra vagas, gratuito e inscreve; a recusa por falta de vagas aparece e recarrega o evento', async () => {
    mockCom.inscreverNoEvento.mockRejectedValue(Object.assign(new Error('Este evento já não tem vagas.'), { code: 'app/servidor' }));
    const r = await abrir(evento());
    expect(textos(r)).toContain('Gratuito');
    expect(textos(r)).toContain('4 de 10 vagas ocupadas');
    await premir(r, 'Inscrever-me (grátis)');
    expect(mockCom.inscreverNoEvento).toHaveBeenCalledWith('u-e1abcdef');
    expect(Alert.alert).toHaveBeenCalledWith('Não foi possível inscrever', 'Este evento já não tem vagas.');
    expect(mockCom.obterEvento.mock.calls.length).toBeGreaterThan(1); // recarregou: mostra o estado real
    r.unmount();
  });

  it('evento com aprovação: "Pedir inscrição"; pendente: aguarda e pode cancelar', async () => {
    let r = await abrir(evento({ aprovacao: true }));
    expect(textos(r)).toContain('Pedir inscrição');
    r.unmount();
    r = await abrir(evento({ aprovacao: true }, { inscricao: { estado: 'PENDENTE' } }));
    expect(textos(r)).toContain('Inscrição pendente de aprovação');
    expect(textos(r)).toContain('Cancelar inscrição');
    r.unmount();
  });

  it('cheio, cancelado e terminado não deixam inscrever', async () => {
    let r = await abrir(evento({ numInscritos: 10 }));
    expect(textos(r)).toContain('Evento cheio');
    r.unmount();
    r = await abrir(evento({ estado: 'CANCELADO', motivoCancelamento: 'Chuva forte' }));
    expect(textos(r)).toContain('Evento cancelado');
    expect(textos(r)).toContain('Chuva forte');
    expect(textos(r)).not.toContain('Inscrever-me');
    r.unmount();
    r = await abrir(evento({ data: new Date(AGORA - 10 * HORA) }));
    expect(textos(r)).toContain('já terminou');
    r.unmount();
  });

  it('na janela do check-in o inscrito vê "Confirmar presença" e abre o check-in', async () => {
    const navigation = nav();
    const r = await abrir(evento({ data: new Date(AGORA + 20 * 60e3) }, { inscricao: { estado: 'CONFIRMADA' } }), { navigation });
    await premir(r, 'Confirmar presença');
    expect(navigation.navigate).toHaveBeenCalledWith('CheckinEvento', { id: 'u-e1abcdef' });
    r.unmount();
  });

  it('presença confirmada mostra os pontos ganhos', async () => {
    const r = await abrir(evento({}, { inscricao: { estado: 'CONFIRMADA', presente: true, pontosCreditados: 30 } }));
    expect(textos(r)).toContain('Presença confirmada · +30 pontos');
    r.unmount();
  });

  it('organizador: gerir inscritos, sem botão de inscrição', async () => {
    const navigation = nav();
    const r = await abrir(evento({ organizadorId: 'eu', numPendentes: 2 }), { navigation });
    expect(textos(r)).not.toContain('Inscrever-me');
    expect(textos(r)).toContain('2 inscrição(ões) a aguardar');
    await premir(r, 'Inscritos e presenças');
    expect(navigation.navigate).toHaveBeenCalledWith('ListaInscritos', { id: 'u-e1abcdef' });
    r.unmount();
  });
});

describe('Evento: inscritos e check-in', () => {
  it('organizador vê o código de presença, aprova pendentes e marca presenças', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({ organizadorId: 'eu', numInscritos: 3, numPendentes: 1 }));
    mockCom.obterCodigoDePresenca.mockResolvedValue('482915');
    mockCom.listarInscritos.mockResolvedValue({ itens: [
      { id: 'a', nome: 'Alice', estado: 'PENDENTE', presente: false, organizador: false },
      { id: 'b', nome: 'Bruno', estado: 'CONFIRMADA', presente: false, organizador: false },
      { id: 'eu', nome: 'Eu', estado: 'CONFIRMADA', presente: false, organizador: true },
    ], cursor: null, fim: true });
    mockCom.aprovarInscricao.mockResolvedValue({ resultado: 'CONFIRMADA' });
    mockCom.marcarPresencaDe.mockResolvedValue({ resultado: 'CONFIRMADA', pontos: 30 });
    const r = await montar(EcraListaInscritosReal, { params: { id: 'u-e1abcdef' } });
    expect(textos(r)).toContain('482915');
    expect(textos(r)).toContain('A aguardar aprovação');
    await premirRotulo(r, 'Aprovar Alice');
    expect(mockCom.aprovarInscricao).toHaveBeenCalledWith('u-e1abcdef', 'a');
    await premir(r, 'Presente');
    expect(mockCom.marcarPresencaDe).toHaveBeenCalledWith('u-e1abcdef', 'b');
    r.unmount();
  });

  it('um inscrito (não organizador) vê a lista mas não o código nem os controlos', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({}, { inscricao: { estado: 'CONFIRMADA' } }));
    mockCom.listarInscritos.mockResolvedValue({ itens: [{ id: 'b', nome: 'Bruno', estado: 'CONFIRMADA', presente: false, organizador: false }], cursor: null, fim: true });
    const r = await montar(EcraListaInscritosReal, { params: { id: 'u-e1abcdef' } });
    expect(textos(r)).toContain('Bruno');
    expect(textos(r)).not.toContain('CÓDIGO DE PRESENÇA');
    expect(mockCom.obterCodigoDePresenca).not.toHaveBeenCalled();
    expect(textos(r)).not.toContain('Presente');
    r.unmount();
  });

  it('check-in por localização envia a posição e mostra os pontos', async () => {
    obterPosicaoActual.mockResolvedValue({ latitude: -8.8, longitude: 13.2, precisao: 12, timestampMs: 1000 });
    mockCom.confirmarPresencaPorLocalizacao.mockResolvedValue({ resultado: 'CONFIRMADA', pontos: 30 });
    const r = await montar(EcraCheckinEvento, { params: { id: 'u-e1abcdef' } });
    await premir(r, 'Confirmar com a localização');
    expect(mockCom.confirmarPresencaPorLocalizacao).toHaveBeenCalledWith('u-e1abcdef', expect.objectContaining({ latitude: -8.8, precisao: 12 }));
    expect(textos(r)).toContain('Presença confirmada!');
    expect(textos(r)).toContain('Ganhaste 30 pontos');
    r.unmount();
  });

  it('check-in por código: só activa com 6 dígitos; erro do servidor aparece', async () => {
    mockCom.confirmarPresencaPorCodigo.mockRejectedValue(Object.assign(new Error('Código errado. Tens mais 4 tentativa(s).'), { code: 'app/servidor' }));
    const r = await montar(EcraCheckinEvento, { params: { id: 'u-e1abcdef' } });
    const campo = r.root.findAll(n => n.props.placeholder === '000000')[0];
    await act(async () => { campo.props.onChangeText('12ab34'); }); // só dígitos: "1234"
    const botao = r.root.findAll(n => typeof n.props.onPress === 'function' && folhas(n).join('') === 'Confirmar com o código').pop();
    expect(botao.props.disabled || botao.props.accessibilityState?.disabled).toBeTruthy();
    await act(async () => { campo.props.onChangeText('123456'); });
    await premir(r, 'Confirmar com o código');
    expect(mockCom.confirmarPresencaPorCodigo).toHaveBeenCalledWith('u-e1abcdef', '123456');
    expect(Alert.alert).toHaveBeenCalledWith('Não foi possível confirmar', expect.stringContaining('Código errado'));
    r.unmount();
  });

  it('sem permissão de localização mostra o motivo e não chama o servidor', async () => {
    obterPosicaoActual.mockRejectedValue(Object.assign(new Error('Precisamos da permissão de localização para confirmar a tua presença.'), { code: 'app/sem-permissao' }));
    const r = await montar(EcraCheckinEvento, { params: { id: 'u-e1abcdef' } });
    await premir(r, 'Confirmar com a localização');
    expect(mockCom.confirmarPresencaPorLocalizacao).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalled();
    r.unmount();
  });
});
