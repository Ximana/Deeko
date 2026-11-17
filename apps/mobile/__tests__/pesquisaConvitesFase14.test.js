/** Fase 14 - pesquisa global e convites: utilitários, paridade com o servidor, deep links, hook, ecrãs e registo. */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert, Linking, Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Clipboard from '@react-native-clipboard/clipboard';
import { ProvedorTema } from '../src/context/ContextoTema';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useFocusEffect: cb => require('react').useEffect(cb, [cb]) }));
jest.mock('../src/components/MapaPercurso', () => () => null);
jest.mock('../src/components/MidiaPublicacao', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const mockAbrir = jest.fn();
jest.mock('../src/utils/notificacoesLigacao', () => ({ ...jest.requireActual('../src/utils/notificacoesLigacao'), abrirDestino: (...a) => mockAbrir(...a) }));
const mockPesquisa = { pesquisarGlobal: jest.fn() };
jest.mock('../src/services/firebase/pesquisa', () => mockPesquisa);
const mockConvites = { obterConvite: jest.fn(), aplicarCodigoConvite: jest.fn() };
jest.mock('../src/services/firebase/convites', () => mockConvites);
let mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: {} }, eDemo: false };
jest.mock('../src/context/ContextoAutenticacao', () => ({ useAutenticacao: () => mockAuth }));
let mockFeed = [];
let mockMinhas = [];
jest.mock('../src/utils/useListaActividades', () => ({ __esModule: true, default: () => ({ itens: mockMinhas }) }));
jest.mock('../src/context/ContextoPublicacoes', () => ({ usePublicacoes: () => ({ publicacoes: mockFeed, bloqueados: new Set() }) }));

const P = require('../src/utils/pesquisa');
const C = require('../src/utils/convites');
const L = require('../src/utils/ligacoes');
const { iniciarLigacoes } = require('../src/services/ligacoes');
const { usePesquisaGlobal, ATRASO_PESQUISA_MS } = require('../src/utils/usePesquisaGlobal');
const EcraPesquisa = require('../src/screens/Pesquisa/EcraPesquisa').default;
const EcraConvidarAmigos = require('../src/screens/Explorar/EcraConvidarAmigos').default;
const srvPesquisa = require('../../../firebase/functions/pesquisa/modelo');
const srvConvites = require('../../../firebase/functions/convites/modelo');
const srvPartilha = require('../../../firebase/functions/partilha/modelo');

const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), addListener: () => () => {} });
const folhas = no => (no == null ? [] : typeof no === 'string' ? [no] : Array.isArray(no) ? no.flatMap(folhas) : folhas(no.children));
const textos = r => folhas(r.toJSON()).join('|');
const montar = async (Ecra, props = {}) => {
  let r;
  await act(async () => { r = renderer.create(<ProvedorTema><Ecra navigation={props.navigation ?? nav()} route={{ params: {} }} /></ProvedorTema>); });
  await act(async () => { await Promise.resolve(); });
  return r;
};
const premir = async (r, texto) => {
  const todos = r.root.findAll(n => typeof n.props.onPress === 'function' && folhas(n).join('').includes(texto));
  const alvo = todos[todos.length - 1];
  if (!alvo) throw new Error(`Sem botão com "${texto}" em: ${textos(r)}`);
  await act(async () => { await alvo.props.onPress(); });
};
const escrever = async (r, texto) => {
  const campo = r.root.findAll(n => typeof n.props.onChangeText === 'function' && n.props.placeholder !== undefined)[0];
  await act(async () => { campo.props.onChangeText(texto); });
};
const avancar = async ms => { await act(async () => { jest.advanceTimersByTime(ms); }); await act(async () => { await Promise.resolve(); }); };

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: {} }, eDemo: false };
  mockFeed = [];
  mockMinhas = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => { jest.useRealTimers(); });

// ------------------------------------------------------------------------------------- paridade
describe('paridade com o servidor', () => {
  it('categorias, tipos e limites da pesquisa coincidem', () => {
    expect(Object.keys(P.GRUPO_DO_TIPO).sort()).toEqual([...srvPesquisa.TIPOS].sort());
    P.CATEGORIAS_PESQUISA.filter(c => c.servidor).forEach(c => expect(Object.keys(srvPesquisa.CATEGORIA)).toContain(c.servidor));
    expect(P.LIMITE_TUDO).toBe(srvPesquisa.LIMITES.RESULTADOS_TUDO);
    expect(P.MIN_LETRAS).toBe(srvPesquisa.LIMITES.CONSULTA_MIN);
    expect(P.MAX_CONSULTA).toBe(srvPesquisa.LIMITES.CONSULTA_MAX);
  });

  it('normalizar código de convite: mesmo resultado em muitos casos', () => {
    const casos = ['deeko-8f3k2a', 'DEEKO 8F3K2A', '8f3k2a', 'DEEKAB', 'DEEKO-DEEKAB', '', '12345', '1234567', '8F3K20', 'ABCDEI', '  8F3K2A  ', 'DEEKO-8F3K2', null, 42, 'A'.repeat(50)];
    casos.forEach(c => expect(C.normalizarCodigoConvite(c)).toBe(srvConvites.normalizarCodigo(c)));
  });

  it('estados de uma indicação e as palavras do alfabeto', () => {
    expect(Object.keys(C.ROTULO_ESTADO_INDICACAO).sort()).toEqual(Object.values(srvConvites.ESTADO).sort());
  });

  it('os tipos de notificação novos existem na app', () => {
    const { TIPO } = require('../../../firebase/functions/notificacoes/catalogo');
    const { apresentacaoDe } = require('../src/utils/notificacoesApresentacao');
    const comum = apresentacaoDe('TIPO_QUE_NAO_EXISTE');
    expect(apresentacaoDe(TIPO.CONVITE_RECOMPENSADO)).not.toBe(comum);
    expect(apresentacaoDe(TIPO.CONVITE_BONUS)).not.toBe(comum);
  });
});

// --------------------------------------------------------------------------- utilitários de pesquisa
describe('utils/pesquisa', () => {
  it('normalizar e consultaValida', () => {
    expect(P.normalizar('  Inês Conceição ')).toBe('ines conceicao');
    expect(P.consultaValida('a')).toBe(false);
    expect(P.consultaValida('a b')).toBe(false);
    expect(P.consultaValida('ab')).toBe(true);
    expect(P.consultaValida('x'.repeat(61))).toBe(false);
    expect(P.limparConsulta('  kero    run ')).toBe('kero run');
  });

  it('agrupa os resultados do servidor por secção e ignora o que não conhece', () => {
    const g = P.agruparResultadosServidor([
      { tipo: 'PESSOA', id: 'a', titulo: 'Ana', dados: { nome: 'Ana Silva', cidade: 'Luanda', kmTotais: 12 } },
      { tipo: 'PUBLICACAO', id: 'p1', titulo: 'x', dados: { texto: 'Boa corrida', autorNome: 'Ana', distanciaKm: 5 } },
      { tipo: 'MATANGA', id: 'm', titulo: 'Clube', dados: { privada: true, numKamones: 4 } },
      { tipo: 'EVENTO', id: 'e', titulo: 'Corrida', dados: { dataMs: 1 } },
      { tipo: 'DESCONHECIDO', id: 'z' }, { tipo: 'PESSOA' }, null,
    ]);
    expect(g.pessoas).toEqual([expect.objectContaining({ id: 'a', nome: 'Ana Silva', cidade: 'Luanda' })]);
    expect(g.publicacoes[0]).toEqual(expect.objectContaining({ id: 'p1', descricao: 'Boa corrida', utilizador: expect.objectContaining({ nome: 'Ana' }) }));
    expect(g.clubes[0]).toEqual(expect.objectContaining({ privada: true, membros: 4 }));
    expect(g.eventos[0].dataMs).toBe(1);
    expect(P.agruparResultadosServidor(undefined).pessoas).toEqual([]);
  });

  it('pesquisa local: feed e actividades, sem acentos, todas as palavras', () => {
    const r = P.pesquisarLocal({
      consulta: 'ines corrida',
      publicacoes: [{ id: '1', utilizador: { nome: 'Inês' }, descricao: 'Corrida de domingo' }, { id: '2', utilizador: { nome: 'Rui' }, descricao: 'Corrida' }],
      actividades: [{ id: 'a', titulo: 'Corrida matinal', tipo: 'CORRIDA' }],
    });
    expect(r.publicacoes.map(p => p.id)).toEqual(['1']);
    expect(r.actividades).toEqual([]); // "ines" não existe nas actividades
    expect(P.pesquisarLocal({ consulta: 'caminhar', actividades: [{ id: 'b', titulo: 'Passeio', tipo: 'CAMINHADA' }] }).actividades).toHaveLength(1);
    expect(P.pesquisarLocal({ consulta: '', publicacoes: [{ id: '1', utilizador: { nome: 'A' } }] }).publicacoes).toEqual([]);
  });

  it('fundir: as publicações do feed primeiro e sem repetir as do servidor', () => {
    const g = P.fundirGrupos(
      { ...P.gruposVazios(), publicacoes: [{ id: '1' }, { id: '9' }], pessoas: [{ id: 'a' }] },
      { publicacoes: [{ id: '1' }, { id: '2' }], actividades: [{ id: 'x' }] },
    );
    expect(g.publicacoes.map(p => p.id)).toEqual(['1', '2', '9']);
    expect(g.pessoas).toHaveLength(1);
    expect(g.actividades).toHaveLength(1);
  });

  it('números dos separadores: só os que se sabem com certeza', () => {
    const local = { publicacoes: [{ id: '1' }], actividades: [{ id: 'a' }, { id: 'b' }] };
    const so = P.contagensConhecidas({ porCategoria: {}, local });
    expect(so.ACTIVIDADES).toBe(2);
    expect(so.PESSOAS).toBeNull();
    const tudo = { ...P.gruposVazios(), pessoas: [{ id: '1' }, { id: '2' }], desafios: [{}, {}, {}, {}], publicacoes: [{ id: '9' }] };
    const c = P.contagensConhecidas({ porCategoria: { TUDO: tudo }, local });
    expect(c.PESSOAS).toBe(2); // abaixo do limite por secção: exacto
    expect(c.BABULO).toBeNull(); // atingiu o limite: pode haver mais
    expect(c.PUBLICACOES).toBe(2); // feed + servidor
    const cat = P.contagensConhecidas({ porCategoria: { TUDO: tudo, DESAFIOS: { ...P.gruposVazios(), desafios: new Array(7).fill({}) } }, local });
    expect(cat.BABULO).toBe(7);
  });
});

// ---------------------------------------------------------------------- utilitários de convites
describe('utils/convites', () => {
  it('formatar o que se escreve e reconhecer um código colado', () => {
    expect(C.formatarEntradaCodigo('deeko 8f3-k2a!!')).toBe('DEEKO8F3-K2A');
    expect(C.pareceCodigoConvite('DEEKO-8F3K2A')).toBe(true);
    expect(C.pareceCodigoConvite('olá, tudo bem?')).toBe(false);
    expect(C.pareceCodigoConvite(`${'DEEKO-8F3K2A'} e mais um texto longo`)).toBe(false);
    expect(C.codigoVisivel('8F3K2A')).toBe('DEEKO-8F3K2A');
  });

  it('mensagem de partilha leva o código, os pontos e o link', () => {
    const m = C.mensagemConvite({ codigoVisivel: 'DEEKO-8F3K2A', ligacao: 'https://deeko.com/convite/8F3K2A', pontosConvidado: 50 });
    expect(m).toContain('DEEKO-8F3K2A');
    expect(m).toContain('50 pontos');
    expect(m.endsWith('https://deeko.com/convite/8F3K2A')).toBe(true);
    expect(C.mensagemConvite({ codigoVisivel: 'DEEKO-8F3K2A', ligacao: 'l', pontosConvidado: 0 })).not.toContain('pontos');
    expect(C.ligacaoPublicacao('deeko.com', 'uid-1')).toBe('https://deeko.com/p/uid-1');
  });
});

// ----------------------------------------------------------------------------------- deep links
describe('deep links', () => {
  const dom = ['deeko.com'];
  it('reconhece convites e publicações, por https e pelo esquema próprio', () => {
    expect(L.interpretarLigacao('https://deeko.com/convite/DEEKO-8F3K2A', dom)).toEqual({ tipo: 'convite', codigo: '8F3K2A' });
    expect(L.interpretarLigacao('https://DEEKO.com/convite/8f3k2a?utm=x', dom)).toEqual({ tipo: 'convite', codigo: '8F3K2A' });
    expect(L.interpretarLigacao('deeko://convite/8F3K2A', dom)).toEqual({ tipo: 'convite', codigo: '8F3K2A' });
    expect(L.interpretarLigacao('https://deeko.com/p/uid1-abc-123', dom)).toEqual({ tipo: 'publicacao', id: 'uid1-abc-123' });
    expect(L.interpretarLigacao('deeko://p/uid1-abc-123', dom)).toEqual({ tipo: 'publicacao', id: 'uid1-abc-123' });
  });

  it('recusa domínios alheios, http, caminhos desconhecidos e códigos inválidos', () => {
    ['https://outro.com/convite/8F3K2A', 'http://deeko.com/convite/8F3K2A', 'https://deeko.com/', 'https://deeko.com/convite/ZZZ', 'https://deeko.com/convite/8F3K20',
      'https://deeko.com/p/a', 'https://deeko.com/x/abcdefg', 'https://deeko.com/p/a/b', 'deeko://', 'deeko://p/<script>', 'ftp://deeko.com/p/abcdefg', '', null, 'https://deeko.com.mau.com/p/abcdefg']
      .forEach(u => expect(L.interpretarLigacao(u, dom)).toBeNull());
  });

  it('as mesmas ligações que a página de partilha do servidor', () => {
    ['/convite/DEEKO-8F3K2A', '/p/uid1-abc-123', '/p/abc', '/x/abcdefg', '/convite/<x>'].forEach(caminho => {
      const s = srvPartilha.interpretarCaminho(caminho);
      const a = L.interpretarLigacao(`https://deeko.com${caminho}`, dom);
      expect(!!a).toBe(!!s);
    });
  });

  it('convite pendente: guarda, lê, expira ao fim de 14 dias e limpa', async () => {
    const t0 = 1_700_000_000_000;
    expect(await L.guardarConvitePendente('lixo', t0)).toBe(false);
    expect(await L.guardarConvitePendente('deeko-8f3k2a', t0)).toBe(true);
    expect(await L.lerConvitePendente(t0 + 1000)).toBe('8F3K2A');
    expect(await L.lerConvitePendente(t0 + 15 * 24 * 3600e3)).toBeNull();
    expect(await AsyncStorage.getItem('@deeko/convitePendente')).toBeNull(); // expirado => apagado
    await L.guardarConvitePendente('8F3K2A', t0);
    await L.limparConvitePendente();
    expect(await L.lerConvitePendente(t0)).toBeNull();
  });

  it('serviço: um convite guarda o código; uma publicação abre o destino; link inválido é ignorado', async () => {
    const abrir = mockAbrir;
    let ouvinte;
    const remover = jest.fn();
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('https://deeko.com/p/uid1-abc-123');
    jest.spyOn(Linking, 'addEventListener').mockImplementation((_e, fn) => { ouvinte = fn; return { remove: remover }; });
    const L2 = L;
    const aoReceber = jest.fn();
    const parar = iniciarLigacoes({ dominios: ['deeko.com'], estaAutenticado: () => false, aoReceberConvite: aoReceber });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(abrir).toHaveBeenCalledWith({ ecra: 'PUBLICACAO', params: { publicacaoId: 'uid1-abc-123' } });

    await act(async () => { await ouvinte({ url: 'https://deeko.com/convite/DEEKO-8F3K2A' }); });
    expect(await L2.lerConvitePendente()).toBe('8F3K2A');
    expect(aoReceber).toHaveBeenCalledWith('8F3K2A');
    expect(abrir).toHaveBeenCalledTimes(1); // sem sessão não abre o ecrã de convites

    await act(async () => { await ouvinte({ url: 'https://deeko.com/qualquer' }); });
    expect(abrir).toHaveBeenCalledTimes(1);
    parar();
    expect(remover).toHaveBeenCalled();
  });

  it('serviço: com sessão, um convite abre «Convidar amigos»', async () => {
    const abrir = mockAbrir;
    let ouvinte;
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
    jest.spyOn(Linking, 'addEventListener').mockImplementation((_e, fn) => { ouvinte = fn; return { remove: jest.fn() }; });
    iniciarLigacoes({ dominios: ['deeko.com'], estaAutenticado: () => true });
    await act(async () => { await ouvinte({ url: 'deeko://convite/8F3K2A' }); });
    expect(abrir).toHaveBeenCalledWith({ ecra: 'CONVIDAR_AMIGOS' });
  });

  it('o destino das notificações «CONVIDAR_AMIGOS» leva ao ecrã certo', () => {
    const { destinoDe } = require('../src/utils/notificacoesLigacao');
    const { ROTAS } = require('../src/navigation/rotas');
    expect(destinoDe({ ecra: 'CONVIDAR_AMIGOS' })).toEqual({ tab: ROTAS.TAB_ACTIVIDADES, ecra: ROTAS.CONVIDAR_AMIGOS, params: undefined });
  });
});

// ------------------------------------------------------------------------------------------ hook
describe('usePesquisaGlobal', () => {
  function Sonda({ consulta, categoria = 'TUDO', activo = true, aoMudar }) {
    const r = usePesquisaGlobal({ consulta, categoria, activo });
    aoMudar(r);
    return null;
  }
  const resposta = tipo => ({ consulta: 'x', categoria: 'TUDO', resultados: [{ tipo: 'PESSOA', id: tipo, titulo: tipo, dados: { nome: tipo } }], contagens: {}, haMais: false });

  it('espera o atraso, pergunta uma vez e devolve os grupos; não pergunta com menos de 2 letras', async () => {
    jest.useFakeTimers();
    mockPesquisa.pesquisarGlobal.mockResolvedValue(resposta('ana'));
    let ultimo;
    let r;
    await act(async () => { r = renderer.create(<Sonda consulta="a" aoMudar={x => { ultimo = x; }} />); });
    await avancar(ATRASO_PESQUISA_MS + 10);
    expect(mockPesquisa.pesquisarGlobal).not.toHaveBeenCalled();
    expect(ultimo.estado).toBe('PARADO');

    await act(async () => { r.update(<Sonda consulta="ana" aoMudar={x => { ultimo = x; }} />); });
    expect(ultimo.estado).toBe('A_PROCURAR');
    await avancar(ATRASO_PESQUISA_MS - 50);
    expect(mockPesquisa.pesquisarGlobal).not.toHaveBeenCalled();
    await avancar(100);
    expect(mockPesquisa.pesquisarGlobal).toHaveBeenCalledTimes(1);
    expect(mockPesquisa.pesquisarGlobal).toHaveBeenCalledWith({ consulta: 'ana', categoria: 'TUDO' });
    expect(ultimo.estado).toBe('PRONTO');
    expect(ultimo.grupos.pessoas[0].nome).toBe('ana');
    r.unmount();
  });

  it('escrever depressa pergunta só pela última palavra; uma resposta atrasada é descartada', async () => {
    jest.useFakeTimers();
    let resolver;
    mockPesquisa.pesquisarGlobal.mockImplementationOnce(() => new Promise(res => { resolver = res; })).mockResolvedValue(resposta('novo'));
    let ultimo;
    let r;
    const ver = x => { ultimo = x; };
    await act(async () => { r = renderer.create(<Sonda consulta="an" aoMudar={ver} />); });
    await avancar(ATRASO_PESQUISA_MS + 1); // 1.ª pergunta fica pendente
    await act(async () => { r.update(<Sonda consulta="ana s" aoMudar={ver} />); });
    await avancar(ATRASO_PESQUISA_MS + 1);
    expect(ultimo.grupos.pessoas[0].nome).toBe('novo');
    await act(async () => { resolver(resposta('antiga')); });
    await avancar(10);
    expect(ultimo.grupos.pessoas[0].nome).toBe('novo'); // a antiga não sobrepõe
    r.unmount();
  });

  it('repete a mesma pesquisa a partir da memória e mostra o erro com «repetir»', async () => {
    jest.useFakeTimers();
    mockPesquisa.pesquisarGlobal.mockResolvedValue(resposta('ana'));
    let ultimo;
    let r;
    const ver = x => { ultimo = x; };
    await act(async () => { r = renderer.create(<Sonda consulta="ana" categoria="PESSOAS" aoMudar={ver} />); });
    await avancar(ATRASO_PESQUISA_MS + 1);
    await act(async () => { r.update(<Sonda consulta="ana" categoria="TUDO" aoMudar={ver} />); });
    await avancar(ATRASO_PESQUISA_MS + 1);
    await act(async () => { r.update(<Sonda consulta="ana" categoria="PESSOAS" aoMudar={ver} />); });
    await avancar(ATRASO_PESQUISA_MS + 1);
    expect(mockPesquisa.pesquisarGlobal).toHaveBeenCalledTimes(2); // PESSOAS e TUDO; a volta a PESSOAS vem da memória
    expect(Object.keys(ultimo.porCategoria).sort()).toEqual(['PESSOAS', 'TUDO']);

    mockPesquisa.pesquisarGlobal.mockRejectedValueOnce(Object.assign(new Error('Estás a pesquisar depressa de mais.'), { code: 'app/servidor' }));
    await act(async () => { r.update(<Sonda consulta="ana2" categoria="PESSOAS" aoMudar={ver} />); });
    await avancar(ATRASO_PESQUISA_MS + 1);
    expect(ultimo.estado).toBe('ERRO');
    expect(ultimo.mensagemErro).toBe('Estás a pesquisar depressa de mais.');
    mockPesquisa.pesquisarGlobal.mockRejectedValueOnce(new Error('rede'));
    await act(async () => { ultimo.repetir(); });
    await avancar(ATRASO_PESQUISA_MS + 1);
    expect(ultimo.estado).toBe('ERRO');
    expect(ultimo.mensagemErro).toMatch(/Não foi possível pesquisar/);
    r.unmount();
  });

  it('desactivado (demonstração) ou só local: nunca pergunta ao servidor', async () => {
    jest.useFakeTimers();
    let r;
    await act(async () => { r = renderer.create(<Sonda consulta="ana" activo={false} aoMudar={() => {}} />); });
    await avancar(ATRASO_PESQUISA_MS + 1);
    await act(async () => { r.update(<Sonda consulta="ana" categoria={null} aoMudar={() => {}} />); });
    await avancar(ATRASO_PESQUISA_MS + 1);
    expect(mockPesquisa.pesquisarGlobal).not.toHaveBeenCalled();
    r.unmount();
  });
});

// ---------------------------------------------------------------------------------- ecrã de pesquisa
describe('EcraPesquisa', () => {
  const serv = (...resultados) => ({ consulta: 'ana', categoria: 'TUDO', resultados, contagens: {}, haMais: false });

  it('conta real: mostra o que vem do servidor, o feed local e abre o resultado; guarda a pesquisa recente', async () => {
    jest.useFakeTimers();
    mockFeed = [{ id: 'f1', utilizador: { nome: 'Ana Feed' }, descricao: 'Treino de amigos' }];
    mockPesquisa.pesquisarGlobal.mockResolvedValue(serv(
      { tipo: 'PESSOA', id: 'u1', titulo: 'Ana Silva', dados: { nome: 'Ana Silva', cidade: 'Luanda', kmTotais: 12.5 } },
      { tipo: 'MATANGA', id: 'm1', titulo: 'Clube Ana', dados: { tipo: 'CORRIDA', privada: true, numKamones: 3 } },
    ));
    const navigation = nav();
    const r = await montar(EcraPesquisa, { navigation });
    await escrever(r, 'ana');
    await avancar(ATRASO_PESQUISA_MS + 50);
    const t = textos(r);
    expect(t).toContain('Ana Silva');
    expect(t).toContain('Luanda');
    expect(t).toContain('Clube Ana');
    expect(t).toContain('Privada');
    expect(t).toContain('Ana Feed'); // publicações do feed (só locais) continuam a pesquisar-se
    expect(mockPesquisa.pesquisarGlobal).toHaveBeenCalledWith({ consulta: 'ana', categoria: 'TUDO' });

    await premir(r, 'Ana Silva');
    expect(navigation.navigate).toHaveBeenCalledWith(expect.any(String), { id: 'u1' });
    expect(JSON.parse(await AsyncStorage.getItem('@deeko/pesquisasRecentes') ?? '[]')).toEqual(expect.arrayContaining(['ana']));
    r.unmount();
  });

  it('as minhas actividades pesquisam-se no telemóvel (nunca vão ao servidor)', async () => {
    jest.useFakeTimers();
    mockMinhas = [{ id: 'a1', titulo: 'Corrida matinal na Marginal', tipo: 'CORRIDA', data: '2026-11-01T07:00:00Z', distanciaKm: 5 }];
    mockPesquisa.pesquisarGlobal.mockResolvedValue(serv());
    const r = await montar(EcraPesquisa);
    await escrever(r, 'marginal');
    await avancar(ATRASO_PESQUISA_MS + 50);
    expect(textos(r)).toContain('Corrida matinal na Marginal');
    expect(textos(r)).toContain('As minhas actividades');
    r.unmount();
  });

  it('sem resultados, com erro de rede (com «tentar de novo») e com 1 só letra', async () => {
    jest.useFakeTimers();
    mockPesquisa.pesquisarGlobal.mockResolvedValueOnce(serv());
    const r = await montar(EcraPesquisa);
    await escrever(r, 'zzz');
    await avancar(ATRASO_PESQUISA_MS + 50);
    expect(textos(r)).toContain('Sem resultados');

    mockPesquisa.pesquisarGlobal.mockRejectedValueOnce(new Error('rede'));
    await escrever(r, 'zzzz');
    await avancar(ATRASO_PESQUISA_MS + 50);
    expect(textos(r)).toContain('Não foi possível pesquisar');
    mockPesquisa.pesquisarGlobal.mockResolvedValueOnce(serv({ tipo: 'PESSOA', id: 'u2', titulo: 'Zeca', dados: { nome: 'Zeca' } }));
    await premir(r, 'Tentar de novo');
    await avancar(ATRASO_PESQUISA_MS + 50);
    expect(textos(r)).toContain('Zeca');

    await escrever(r, 'a');
    await avancar(ATRASO_PESQUISA_MS + 50);
    expect(textos(r)).toContain('pelo menos 2 letras');
    r.unmount();
  });

  it('campo vazio mostra as pesquisas recentes e tocar numa repete-a', async () => {
    jest.useFakeTimers();
    await AsyncStorage.setItem('@deeko/pesquisasRecentes', JSON.stringify(['kero runners', 'marginal']));
    mockPesquisa.pesquisarGlobal.mockResolvedValue(serv());
    const r = await montar(EcraPesquisa);
    expect(textos(r)).toContain('Pesquisas recentes');
    expect(textos(r)).toContain('kero runners');
    await premir(r, 'marginal');
    await avancar(ATRASO_PESQUISA_MS + 50);
    expect(mockPesquisa.pesquisarGlobal).toHaveBeenCalledWith({ consulta: 'marginal', categoria: 'TUDO' });
    r.unmount();
  });

  it('demonstração: usa o motor simulado e não chama o servidor', async () => {
    jest.useFakeTimers();
    mockAuth = { utilizador: { id: 'demo', nome: 'Demo', preferencias: {} }, eDemo: true };
    const r = await montar(EcraPesquisa);
    await escrever(r, 'corrida');
    await avancar(ATRASO_PESQUISA_MS + 50);
    expect(mockPesquisa.pesquisarGlobal).not.toHaveBeenCalled();
    expect(textos(r)).not.toContain('Sem resultados');
    r.unmount();
  });
});

// -------------------------------------------------------------------------------- Convidar amigos
describe('EcraConvidarAmigos', () => {
  const convite = (extra = {}) => ({
    activo: true, codigo: '8F3K2A', codigoVisivel: 'DEEKO-8F3K2A', ligacao: 'https://deeko.com/convite/8F3K2A', pontosConvidante: 100, pontosConvidado: 50,
    distanciaMinimaKm: 1, janelaRecompensaDias: 30, maxRecompensas: 20, podeUsarCodigo: false, indicadoPor: null,
    resumo: { registos: 2, recompensadas: 1, pendentes: 1, pontosGanhos: 100 },
    indicacoes: [
      { convidadoId: 'rui', nome: 'Rui', estado: 'RECOMPENSADA', pontos: 100, criadoEmMs: 1_700_000_000_000 },
      { convidadoId: 'eva', nome: 'Eva', estado: 'PENDENTE', pontos: 0, criadoEmMs: 1_700_000_100_000 },
    ], ...extra,
  });

  it('mostra o meu código, as regras e as indicações; partilha o link com o código', async () => {
    mockConvites.obterConvite.mockResolvedValue(convite());
    const spy = jest.spyOn(Share, 'share').mockResolvedValue({});
    const r = await montar(EcraConvidarAmigos);
    const t = textos(r);
    expect(t).toContain('DEEKO-8F3K2A');
    expect(t).toContain('Tu ganhas 100 pontos e o teu amigo ganha 50');
    expect(t).toContain('Rui');
    expect(t).toContain('+100 pts');
    expect(t).toContain('À espera da 1.ª actividade');
    await premir(r, 'Partilhar convite');
    expect(spy).toHaveBeenCalledWith({ message: expect.stringContaining('https://deeko.com/convite/8F3K2A') });
    expect(spy.mock.calls[0][0].message).toContain('DEEKO-8F3K2A');
    expect(textos(r)).not.toContain('Tens um código de convite?'); // já não se pode usar
    r.unmount();
  });

  it('copiar põe o código na área de transferência', async () => {
    mockConvites.obterConvite.mockResolvedValue(convite());
    const r = await montar(EcraConvidarAmigos);
    const botao = r.root.findAll(n => n.props.accessibilityLabel === 'Copiar código' && typeof n.props.onPress === 'function')[0];
    await act(async () => { botao.props.onPress(); });
    expect(Clipboard.setString).toHaveBeenCalledWith('DEEKO-8F3K2A');
    r.unmount();
  });

  it('erro de rede mostra «Tentar de novo» e recupera', async () => {
    mockConvites.obterConvite.mockRejectedValueOnce(new Error('rede')).mockResolvedValue(convite());
    const r = await montar(EcraConvidarAmigos);
    expect(textos(r)).toContain('Não foi possível carregar');
    await premir(r, 'Tentar de novo');
    expect(textos(r)).toContain('DEEKO-8F3K2A');
    r.unmount();
  });

  it('conta nova pode aplicar o código (preenchido do link guardado) e vê o resultado', async () => {
    await L.guardarConvitePendente('8F3K2B');
    mockConvites.obterConvite.mockResolvedValueOnce(convite({ podeUsarCodigo: true, indicacoes: [], resumo: { registos: 0, recompensadas: 0, pendentes: 0, pontosGanhos: 0 } }))
      .mockResolvedValue(convite({ podeUsarCodigo: false, indicadoPor: { nome: 'Ana', estado: 'PENDENTE' }, indicacoes: [] }));
    mockConvites.aplicarCodigoConvite.mockResolvedValue({ resultado: 'APLICADO', convidante: 'Ana', pontosConvidado: 50, distanciaMinimaKm: 1 });
    const r = await montar(EcraConvidarAmigos);
    expect(textos(r)).toContain('Tens um código de convite?');
    const campo = r.root.findAll(n => n.props.placeholder === 'DEEKO-XXXXXX')[0];
    expect(campo.props.value).toBe('8F3K2B');
    await premir(r, 'Aplicar código');
    expect(mockConvites.aplicarCodigoConvite).toHaveBeenCalledWith('8F3K2B');
    expect(Alert.alert).toHaveBeenCalledWith('Código aplicado', expect.stringContaining('Entraste com o convite de Ana'));
    expect(await L.lerConvitePendente()).toBeNull();
    expect(textos(r)).toContain('Entraste com um convite');
    r.unmount();
  });

  it('código recusado pelo servidor mostra o motivo; código mal escrito nem chega ao servidor', async () => {
    mockConvites.obterConvite.mockResolvedValue(convite({ podeUsarCodigo: true }));
    mockConvites.aplicarCodigoConvite.mockRejectedValue(Object.assign(new Error('Este código não existe.'), { code: 'app/servidor' }));
    const r = await montar(EcraConvidarAmigos);
    const campo = () => r.root.findAll(n => n.props.placeholder === 'DEEKO-XXXXXX')[0];
    await act(async () => { campo().props.onChangeText('abc'); });
    await premir(r, 'Aplicar código');
    expect(mockConvites.aplicarCodigoConvite).not.toHaveBeenCalled();
    expect(textos(r)).toContain('Código inválido');
    await act(async () => { campo().props.onChangeText('zzzzzz'); });
    await premir(r, 'Aplicar código');
    expect(textos(r)).toContain('Este código não existe.');
    r.unmount();
  });

  it('colar só aceita um código de convite', async () => {
    mockConvites.obterConvite.mockResolvedValue(convite({ podeUsarCodigo: true }));
    const r = await montar(EcraConvidarAmigos);
    Clipboard.getString.mockResolvedValueOnce('bom dia, tudo bem?');
    await premir(r, 'Colar');
    expect(textos(r)).toContain('Não encontrámos um código');
    Clipboard.getString.mockResolvedValueOnce('deeko-8f3k2a');
    await premir(r, 'Colar');
    expect(r.root.findAll(n => n.props.placeholder === 'DEEKO-XXXXXX')[0].props.value).toBe('8F3K2A');
    r.unmount();
  });

  it('programa desligado: avisa e não deixa partilhar; demonstração mostra um código de exemplo', async () => {
    mockConvites.obterConvite.mockResolvedValue(convite({ activo: false }));
    const r = await montar(EcraConvidarAmigos);
    expect(textos(r)).toContain('temporariamente indisponíveis');
    r.unmount();

    mockAuth = { utilizador: { id: 'demo', nome: 'Demo', preferencias: {} }, eDemo: true };
    mockConvites.obterConvite.mockClear();
    const d = await montar(EcraConvidarAmigos);
    expect(textos(d)).toContain('DEEKO-8F3K2A');
    expect(mockConvites.obterConvite).not.toHaveBeenCalled();
    d.unmount();
  });
});
