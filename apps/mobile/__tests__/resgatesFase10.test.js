/**
 * Fase 10 - lado da app: resgatar (sempre no servidor), meus resgates, detalhe com QR, cancelar, demo e patrocínio.
 * A lógica transaccional (stock, estorno, balcão) está testada em functions/test/fezada.test.js.
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: effect => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
let mockDemo = false;
let mockSaldo = 500;
jest.mock('../src/context/ContextoAutenticacao', () => ({
  useAutenticacao: () => ({ eDemo: mockDemo, utilizador: { id: 'ana', saldoPontos: mockSaldo } }),
}));

const fb = require('../test-utils/firebaseFalso');
const { ProvedorTema } = require('../src/context/ContextoTema');
const F = require('../src/services/firebase/fezada');
const catalogo = require('../src/services/firebase/catalogo');
const { reporCatalogo } = require('../src/utils/useCatalogo');
const demo = require('../src/utils/resgatesDemo');
const { gerarQr, caminhoQr } = require('../src/utils/qr');
const { destinoDe } = require('../src/utils/notificacoesLigacao');
const { ROTAS } = require('../src/navigation/rotas');
const EcraDetalheRecompensa = require('../src/screens/Fezada/EcraDetalheRecompensa').default;
const EcraMeusResgates = require('../src/screens/Fezada/EcraMeusResgates').default;
const EcraDetalheResgate = require('../src/screens/Fezada/EcraDetalheResgate').default;

const AGORA = Date.now();
const DIA = 86400000;
const ts = d => ({ toMillis: () => d.getTime(), toDate: () => d });
const tick = () => act(async () => { for (let i = 0; i < 12; i += 1) await fb.tick(); });
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), addListener: () => () => {} });
const textos = arvore => {
  const sai = [];
  const visita = n => {
    if (n == null) return;
    if (typeof n === 'string') sai.push(n);
    else if (Array.isArray(n)) n.forEach(visita);
    else visita(n.children);
  };
  visita(arvore.toJSON());
  return sai.join(' | ');
};
const parceiro = (extra = {}) => ({ nome: 'FitStore', categoria: 'DESPORTO', descricao: 'Loja', logoUrl: null, logo: { cor: '#E63946', icone: 'dumbbell' }, estado: 'ACTIVO', ...extra });
const recompensa = (extra = {}) => ({ titulo: '10% desconto', pontosNecessarios: 300, categoria: 'DESCONTOS', parceiroId: 'p1', stock: null, validaAte: null, estado: 'ACTIVO', ...extra });
const resgateDoc = (extra = {}) => ({
  utilizadorId: 'ana', codigo: 'DEEKO-ABCDE-23456', titulo: '10% desconto', recompensaId: 'r1', parceiroId: 'p1', parceiro: { nome: 'FitStore', logo: { cor: '#E63946', icone: 'dumbbell' } },
  pontos: 300, estado: 'ACTIVO', criadoEm: ts(new Date(AGORA - DIA)), validoAte: ts(new Date(AGORA + 5 * DIA)), ...extra,
});
async function montar(Ecra, props = {}) {
  let arvore;
  const navegacao = nav();
  await act(async () => { arvore = renderer.create(<ProvedorTema><Ecra navigation={navegacao} route={{ params: {} }} {...props} /></ProvedorTema>); });
  await tick();
  arvore.navegacao = navegacao;
  return arvore;
}
beforeEach(() => {
  fb.repor();
  reporCatalogo();
  demo.reporResgatesDemo();
  mockDemo = false;
  mockSaldo = 500;
  jest.restoreAllMocks();
});

describe('conversores e regras puras', () => {
  it('converterResgate: estado efectivo (por usar fora do prazo = expirado) e campos congelados', () => {
    const r = F.converterResgate('ana-p1', resgateDoc(), AGORA);
    expect(r).toMatchObject({ id: 'ana-p1', codigo: 'DEEKO-ABCDE-23456', estado: 'ACTIVO', pontos: 300, parceiro: 'FitStore' });
    expect(F.converterResgate('x', resgateDoc({ validoAte: ts(new Date(AGORA - 1)) }), AGORA).estado).toBe('EXPIRADO');
    expect(F.converterResgate('x', resgateDoc({ estado: 'UTILIZADO', validoAte: ts(new Date(AGORA - DIA)) }), AGORA).estado).toBe('UTILIZADO');
    expect(F.converterResgate('x', { titulo: 'sem código' })).toBeNull();
    expect(F.podeCancelarResgate(r)).toBe(true);
    expect(F.podeCancelarResgate(F.converterResgate('x', resgateDoc({ estado: 'CANCELADO' }), AGORA))).toBe(false);
  });

  it('validade em texto e ordem (por usar primeiro, mais recentes antes)', () => {
    const a = F.converterResgate('a', resgateDoc({ validoAte: ts(new Date(AGORA + 5 * DIA)) }), AGORA);
    expect(F.textoValidade(a, AGORA)).toBe('Expira em 5 dias');
    expect(F.textoValidade(F.converterResgate('b', resgateDoc({ validoAte: ts(new Date(AGORA + 3 * 3600e3)) }), AGORA), AGORA)).toBe('Expira hoje');
    expect(F.textoValidade(F.converterResgate('c', resgateDoc({ estado: 'UTILIZADO' }), AGORA), AGORA)).toBeNull();
    const usado = F.converterResgate('u', resgateDoc({ estado: 'UTILIZADO', criadoEm: ts(new Date(AGORA)) }), AGORA);
    const velho = F.converterResgate('v', resgateDoc({ criadoEm: ts(new Date(AGORA - 9 * DIA)) }), AGORA);
    expect(F.ordenarResgates([usado, velho]).map(r => r.id)).toEqual(['v', 'u']);
  });

  it('pedidoId: formato aceite pelo servidor (8-40 letras/números/_/-) e diferente a cada toque', () => {
    const ids = new Set(Array.from({ length: 200 }, () => F.novoPedidoId()));
    expect(ids.size).toBe(200);
    ids.forEach(i => expect(i).toMatch(/^[A-Za-z0-9_-]{8,40}$/));
  });

  it('catálogo: parceiro com patrocínio e recompensa com limite/validade', () => {
    const p = catalogo.converterParceiro('p1', parceiro({ patrocinio: { activo: true, inicio: ts(new Date(AGORA - DIA)), fim: ts(new Date(AGORA + DIA)), tiposActividade: ['CORRIDA'] } }));
    expect(catalogo.patrocinioEmCurso(p, AGORA)).toBe(true);
    expect(catalogo.patrocinioEmCurso(p, AGORA + 2 * DIA)).toBe(false);
    expect(catalogo.patrocinioEmCurso(catalogo.converterParceiro('p2', parceiro()), AGORA)).toBe(false);
    expect(catalogo.patrocinioEmCurso(catalogo.converterParceiro('p3', parceiro({ patrocinio: { activo: false } })), AGORA)).toBe(false);
    const r = catalogo.converterRecompensa('r', recompensa({ limitePorUtilizador: 2, validadeResgateDias: 15 }));
    expect(r).toMatchObject({ limitePorUtilizador: 2, validadeResgateDias: 15 });
    expect(catalogo.converterRecompensa('r', recompensa()).validadeResgateDias).toBe(30);
  });
});

describe('QR do resgate', () => {
  it('gera uma matriz válida: tamanho de versão, 3 localizadores, determinístico, e cobre os códigos reais', () => {
    const qr = gerarQr('DEEKO-ABCDE-23456');
    expect(qr.tamanho).toBe(qr.versao * 4 + 17);
    const m = qr.modulos;
    for (const [x, y] of [[0, 0], [qr.tamanho - 7, 0], [0, qr.tamanho - 7]]) {
      expect(m[y][x] && m[y][x + 6] && m[y + 6][x] && m[y + 6][x + 6] && m[y + 3][x + 3]).toBe(true);
      expect(m[y + 1][x + 1]).toBe(false);
    }
    expect(gerarQr('DEEKO-ABCDE-23456').modulos).toEqual(m);
    expect(caminhoQr(qr).startsWith('M')).toBe(true);
    expect(() => gerarQr('')).toThrow();
    expect(() => gerarQr('x'.repeat(500))).toThrow(/longo/);
  });
});

describe('ecrã: recompensa -> resgatar', () => {
  const abrir = async () => {
    fb.estado.docs.set('parceiros/p1', parceiro());
    fb.estado.docs.set('recompensas/r1', recompensa({ titulo: 'Desconto Visível', pontosNecessarios: 100, stock: 3, validadeResgateDias: 10 }));
    return montar(EcraDetalheRecompensa, { route: { params: { id: 'r1' } } });
  };
  it('pede confirmação, chama o servidor (nunca debita no cliente) e abre o resgate criado', async () => {
    const arvore = await abrir();
    expect(textos(arvore)).toContain('Restam só 3 unidades!');
    const chamadas = [];
    fb.estado.funcoes.resgatarRecompensa = async d => { chamadas.push(d); return { resultado: 'CRIADO', resgate: { id: 'ana-pedidoXYZ' }, saldo: 400 }; };
    let confirmar;
    jest.spyOn(Alert, 'alert').mockImplementation((t, _m, botoes) => { if (t === 'Resgatar recompensa?') confirmar = botoes.find(b => b.text === 'Resgatar'); });
    const botao = arvore.root.findAllByType(require('../src/components').Botao).find(b => b.props.title === 'Resgatar agora');
    await act(async () => { botao.props.onPress(); });
    expect(chamadas).toHaveLength(0); // só depois de confirmar
    await act(async () => { await confirmar.onPress(); });
    await tick();
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].recompensaId).toBe('r1');
    expect(chamadas[0].pedidoId).toMatch(/^[A-Za-z0-9_-]{8,40}$/);
    expect(arvore.navegacao.replace).toHaveBeenCalledWith(ROTAS.DETALHE_RESGATE, { id: 'ana-pedidoXYZ' });
  });

  it('falha de REDE mantém o pedidoId (repetir não gasta duas vezes); erro do SERVIDOR mostra a mensagem e pede novo id', async () => {
    const arvore = await abrir();
    const ids = [];
    let modo = 'rede';
    fb.estado.funcoes.resgatarRecompensa = async d => {
      ids.push(d.pedidoId);
      if (modo === 'rede') throw Object.assign(new Error('rede'), { code: 'functions/unavailable' });
      if (modo === 'servidor') throw Object.assign(new Error('Esta recompensa esgotou.'), { code: 'functions/failed-precondition' });
      return { resultado: 'CRIADO', resgate: { id: 'ana-x' } };
    };
    const alertas = [];
    let confirmar;
    jest.spyOn(Alert, 'alert').mockImplementation((t, m, botoes) => { if (t === 'Resgatar recompensa?') confirmar = botoes.find(b => b.text === 'Resgatar'); else alertas.push([t, m]); });
    const botao = () => arvore.root.findAllByType(require('../src/components').Botao).find(b => b.props.title === 'Resgatar agora');
    const tentar = async () => { await act(async () => { botao().props.onPress(); }); await act(async () => { await confirmar.onPress(); }); await tick(); };
    await tentar();
    await tentar();
    expect(ids[0]).toBe(ids[1]);
    modo = 'servidor';
    await tentar();
    expect(ids[2]).toBe(ids[0]); // ainda o mesmo: o servidor só recusa na 3.ª
    expect(alertas.at(-1)).toEqual(['Não foi possível resgatar', 'Esta recompensa esgotou.']);
    await tentar();
    expect(ids[3]).not.toBe(ids[2]); // recusa definitiva: novo pedido
    expect(arvore.navegacao.replace).not.toHaveBeenCalled();
  });

  it('sem saldo: botão desligado e diz quantos pontos faltam', async () => {
    mockSaldo = 40;
    const arvore = await abrir();
    expect(textos(arvore)).toContain('Faltam 60 pontos para conseguires resgatar');
    const botao = arvore.root.findAllByType(require('../src/components').Botao).find(b => b.props.title === 'Pontos insuficientes');
    expect(botao.props.disabled).toBe(true);
  });
});

describe('ecrãs: meus resgates e detalhe do resgate (tempo real)', () => {
  it('lista só os MEUS resgates, separa por usar de histórico e abre o detalhe', async () => {
    fb.estado.docs.set('resgates/ana-1', resgateDoc({ titulo: 'Por Usar' }));
    fb.estado.docs.set('resgates/ana-2', resgateDoc({ titulo: 'Já Usado', estado: 'UTILIZADO', codigo: 'DEEKO-ZZZZZ-22222', utilizadoEm: ts(new Date(AGORA)) }));
    fb.estado.docs.set('resgates/bia-1', resgateDoc({ titulo: 'De Outra Pessoa', utilizadorId: 'bia', codigo: 'DEEKO-BBBBB-22222' }));
    const arvore = await montar(EcraMeusResgates);
    const t = textos(arvore);
    expect(t).toContain('Por Usar');
    expect(t).not.toContain('Já Usado');
    expect(t).not.toContain('De Outra Pessoa');
    const chips = arvore.root.findAll(n => n.props?.label === 'Histórico');
    await act(async () => { chips[0].props.onPress(); });
    expect(textos(arvore)).toContain('Já Usado');
    expect(textos(arvore)).toContain('Utilizado');
  });

  it('detalhe: mostra o código e o QR; quando o parceiro valida, passa a «Utilizado» sozinho', async () => {
    fb.estado.docs.set('resgates/ana-1', resgateDoc());
    const arvore = await montar(EcraDetalheResgate, { route: { params: { id: 'ana-1' } } });
    expect(textos(arvore)).toContain('DEEKO-ABCDE-23456');
    expect(textos(arvore)).toContain('Por usar');
    expect(arvore.root.findAllByType(require('../src/components').CodigoQr)).toHaveLength(1);
    expect(textos(arvore)).toContain('Cancelar e recuperar pontos');
    // o servidor (balcão) muda o estado
    await act(async () => { await fb.firestore.updateDoc({ path: 'resgates/ana-1' }, { estado: 'UTILIZADO', utilizadoEm: ts(new Date(AGORA)) }); });
    await tick();
    expect(textos(arvore)).toContain('Utilizado');
    expect(textos(arvore)).toContain('Validado pelo parceiro');
    expect(textos(arvore)).not.toContain('Cancelar e recuperar pontos');
  });

  it('cancelar: confirma, chama o servidor e informa; resgate usado/expirado não oferece cancelar', async () => {
    fb.estado.docs.set('resgates/ana-1', resgateDoc());
    const arvore = await montar(EcraDetalheResgate, { route: { params: { id: 'ana-1' } } });
    const chamadas = [];
    fb.estado.funcoes.cancelarResgate = async d => { chamadas.push(d); return { resultado: 'CANCELADO', pontosDevolvidos: 300 }; };
    let acao;
    const avisos = [];
    jest.spyOn(Alert, 'alert').mockImplementation((t, m, botoes) => { if (t === 'Cancelar resgate?') acao = botoes.find(b => b.text === 'Cancelar resgate'); else avisos.push(t); });
    const botao = arvore.root.findAllByType(require('../src/components').Botao).find(b => b.props.title === 'Cancelar e recuperar pontos');
    await act(async () => { botao.props.onPress(); });
    await act(async () => { await acao.onPress(); });
    await tick();
    expect(chamadas).toEqual([{ resgateId: 'ana-1' }]);
    expect(avisos).toContain('Resgate cancelado');

    fb.repor();
    fb.estado.docs.set('resgates/ana-9', resgateDoc({ validoAte: ts(new Date(AGORA - 1)) }));
    const exp = await montar(EcraDetalheResgate, { route: { params: { id: 'ana-9' } } });
    expect(textos(exp)).toContain('Expirado');
    expect(textos(exp)).toContain('Os pontos não são devolvidos');
    expect(textos(exp)).not.toContain('Cancelar e recuperar pontos');
  });

  it('resgate inexistente: mensagem clara', async () => {
    const arvore = await montar(EcraDetalheResgate, { route: { params: { id: 'nao-existe' } } });
    expect(textos(arvore)).toContain('Resgate não encontrado');
  });
});

describe('sessão demo: fluxo completo em memória, sem Firestore', () => {
  const rec = (extra = {}) => ({ id: 'r1', titulo: 'Barra grátis', pontosNecessarios: 150, parceiroId: 'p1', parceiro: 'FitStore', stock: null, validadeResgateDias: 10, ...extra });

  it('resgata, desconta o saldo mostrado, respeita stock e limite diário, e cancela devolvendo', () => {
    const r = demo.resgatarDemo(rec(), 500);
    expect(r.estado).toBe('ACTIVO');
    expect(r.codigo).toMatch(/^DEEKO-[A-Z0-9]{5}-[A-Z0-9]{5}$/);
    expect(demo.pontosGastosDemo()).toBe(150);
    expect(() => demo.resgatarDemo(rec({ pontosNecessarios: 400 }), 500)).toThrow(/faltam 50/);
    demo.cancelarDemo(r.id);
    expect(demo.pontosGastosDemo()).toBe(0);
    expect(() => demo.cancelarDemo(r.id)).toThrow(/já não se pode/);
    expect(() => demo.resgatarDemo(rec({ stock: 0 }), 500)).toThrow(/esgotou/);
    for (let i = 0; i < 2; i += 1) demo.resgatarDemo(rec({ pontosNecessarios: 10 }), 500); // o 1.º (cancelado) também conta no dia, como no servidor
    expect(() => demo.resgatarDemo(rec({ pontosNecessarios: 10 }), 500)).toThrow(/limite de 3/);
  });

  it('ecrã demo resgata sem chamar funções nem Firestore', async () => {
    mockDemo = true;
    const espiao = jest.spyOn(fb.firestore, 'getDocs');
    const arvore = await montar(EcraDetalheRecompensa, { route: { params: { id: 'r2' } } });
    expect(textos(arvore)).toContain('Resgatar agora');
    expect(espiao).not.toHaveBeenCalled();
  });
});

describe('notificações: ligações da Fase 10', () => {
  it('abrem a recompensa, o resgate ou a lista; sem parâmetros caem num sítio seguro', () => {
    expect(destinoDe({ ecra: 'DETALHE_RECOMPENSA', params: { recompensaId: 'r1' } })).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_RECOMPENSA, params: { id: 'r1' } });
    expect(destinoDe({ ecra: 'DETALHE_RESGATE', params: { resgateId: 'ana-1' } })).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_RESGATE, params: { id: 'ana-1' } });
    expect(destinoDe({ ecra: 'DETALHE_RESGATE', params: {} }).ecra).toBe(ROTAS.MEUS_RESGATES);
    expect(destinoDe({ ecra: 'DETALHE_RECOMPENSA', params: {} }).ecra).toBe(ROTAS.FEZADA);
    expect(destinoDe({ ecra: 'MEUS_RESGATES' }).ecra).toBe(ROTAS.MEUS_RESGATES);
  });
});
