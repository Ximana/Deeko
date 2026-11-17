/**
 * Fase 13 - eventos pagos (app): regras puras, paridade com o servidor, e os ecrãs (detalhe, pagamento da inscrição, inscritos).
 * O servidor é que decide: aqui garante-se que a app mostra o que ele diz e não promete nada que ele recuse.
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';
import { ProvedorTema } from '../src/context/ContextoTema';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-native-clipboard/clipboard', () => ({ setString: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useFocusEffect: cb => require('react').useEffect(cb, [cb]) }));

const mockCom = new Proxy({}, { get: (alvo, nome) => (nome in alvo ? alvo[nome] : (alvo[nome] = jest.fn())) });
jest.mock('../src/services/firebase', () => mockCom);
let mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: {} }, eDemo: false };
jest.mock('../src/context/ContextoAutenticacao', () => ({ useAutenticacao: () => mockAuth }));
let mockSubs = {};
jest.mock('../src/context/ContextoSubscricao', () => ({ useSubscricao: () => mockSubs }));

const U = require('../src/utils/comunidade');
const P = require('../src/utils/eventosPagos');
const { normalizarPagamento, podePedirReembolso } = require('../src/utils/subscricao');
const { destinoDe } = require('../src/utils/notificacoesLigacao');
const { ROTAS } = require('../src/navigation/rotas');
const { METODOS_PAGAMENTO } = require('../src/config/subscricao');
const servidorC = require('../../../firebase/functions/comunidade/modelo');
const servidorE = require('../../../firebase/functions/eventospagos/modelo');
const catalogo = require('../../../firebase/functions/notificacoes/catalogo');
const EcraDetalheEventoReal = require('../src/screens/Explorar/EcraDetalheEventoReal').default;
const EcraPagamentoEvento = require('../src/screens/Explorar/EcraPagamentoEvento').default;
const EcraListaInscritosReal = require('../src/screens/Explorar/EcraListaInscritosReal').default;

const AGORA = Date.now();
const HORA = 3600e3;
const dEvento = (extra = {}) => ({
  titulo: 'Corrida da Marginal', tipo: 'CORRIDA', data: new Date(AGORA + 48 * HORA), local: 'Marginal', capacidade: 10, numInscritos: 4, numPendentes: 1,
  organizadorId: 'org', organizadorNome: 'Org', estado: 'ACTIVO', preco: 2500, ...extra,
});
const evento = (extra = {}, ctx = {}) => U.converterEvento('org-e1abcdef', dEvento(extra), { uid: 'eu', ...ctx });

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

beforeEach(() => {
  Object.values(mockCom).forEach(f => f.mockReset());
  mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: {} }, eDemo: false };
  mockSubs = { iniciarPagamento: jest.fn(), pagamentoEventoPendente: jest.fn(() => null) };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  Alert.alert.mockClear();
  mockCom.obterFinanceiroDoEvento.mockResolvedValue({ financeiro: null, repasse: null });
});

// ================================================================================ paridade
describe('paridade com o servidor', () => {
  it('limites de preço, prazos de reserva, fecho das inscrições e janela de reembolso são iguais', () => {
    expect(U.LIMITES_COMUNIDADE.PRECO_MIN).toBe(servidorC.LIMITES.PRECO_MIN);
    expect(U.LIMITES_COMUNIDADE.PRECO_MAX).toBe(servidorC.LIMITES.PRECO_MAX);
    expect(U.LIMITES_COMUNIDADE.FECHO_INSCRICAO_PAGA_MS).toBe(servidorE.LIMITES.FECHO_ANTES_MS);
    expect(U.LIMITES_COMUNIDADE.REEMBOLSO_ANTES_MS).toBe(servidorE.LIMITES.REEMBOLSO_ANTES_MS);
    expect(P.RESERVA_POR_METODO_MS).toEqual(servidorE.LIMITES.RESERVA_MS);
    expect(P.MINIMO_RESTANTE_POR_METODO_MS).toEqual(servidorE.LIMITES.MIN_RESTANTE_MS);
  });

  it('o prazo de reserva da app (texto) coincide com o do servidor, método a método', () => {
    const e = { dataMs: AGORA + 10 * HORA };
    // A app só oferece Multicaixa Express e referência; a transferência bancária já não se oferece.
    expect(METODOS_PAGAMENTO.map(m => m.id)).toEqual(['MULTICAIXA_EXPRESS', 'REFERENCIA']);
    for (const m of ['MULTICAIXA_EXPRESS', 'REFERENCIA']) {
      const s = servidorE.prazoDaReserva(m, { data: new Date(e.dataMs) }, AGORA);
      const aparece = P.metodosDisponiveis(e, METODOS_PAGAMENTO, AGORA).some(x => x.id === m);
      expect(aparece).toBe(s.ok);
    }
    expect(P.textoReserva('REFERENCIA', { dataMs: AGORA + 5 * 24 * HORA }, AGORA)).toBe('24 horas');
    expect(P.textoReserva('MULTICAIXA_EXPRESS', { dataMs: AGORA + 5 * 24 * HORA }, AGORA)).toBe('10 minutos');
    expect(P.textoReserva('REFERENCIA', { dataMs: AGORA + 10 * HORA }, AGORA)).toBe('9 horas'); // nunca para além do fecho
  });

  it('validar o preço dá a mesma resposta que o servidor', () => {
    for (const v of ['', '0', '100', '2500', '500000', '99', '500001', '12,5', '-5', 'abc']) {
      let servidorOk = true;
      try { servidorC.lerPreco(v.replace(',', '.')); } catch { servidorOk = false; }
      expect(U.validarPreco(v, { podePagos: true }) === null).toBe(servidorOk);
    }
  });

  it('as notificações novas existem no catálogo e abrem o evento', () => {
    expect(catalogo.definicaoDe(catalogo.TIPO.REPASSE_LIQUIDADO).ecra).toBe('DETALHE_EVENTO');
    expect(destinoDe({ ecra: 'DETALHE_EVENTO', params: { eventoId: 'e1' } })).toMatchObject({ ecra: ROTAS.DETALHE_EVENTO, params: { id: 'e1' } });
  });
});

// ================================================================================ regras puras
describe('eventos pagos: conversão e botão principal', () => {
  it('lê o preço e a inscrição «a aguardar pagamento»', () => {
    expect(evento().preco).toBe(2500);
    expect(evento({ preco: undefined }).preco).toBe(0);
    const pendente = evento({}, { inscricao: { estado: 'PENDENTE', aguarda: 'PAGAMENTO', pagamentoId: 'eu-p1', pagarAte: new Date(AGORA + HORA) } });
    expect(pendente).toMatchObject({ aguardaPagamento: true, pagamentoId: 'eu-p1', pago: false });
    expect(pendente.pagarAteMs).toBe(AGORA + HORA);
    expect(evento({}, { inscricao: { estado: 'CONFIRMADA', pago: true } })).toMatchObject({ pago: true, aguardaPagamento: false });
    expect(U.formatarPreco(2500)).toContain('2');
    expect(U.formatarPreco(0)).toBe('Gratuito');
  });

  it('inscrever, continuar a pagar, pago (reembolso) e inscrições fechadas', () => {
    expect(U.accaoPrincipalEvento(evento(), AGORA)).toBe('INSCREVER_PAGO');
    expect(U.accaoPrincipalEvento(evento({ preco: 0 }), AGORA)).toBe('INSCREVER');
    expect(U.accaoPrincipalEvento(evento({ data: new Date(AGORA + 30 * 60e3) }), AGORA)).toBe('INSCRICOES_FECHADAS');
    expect(U.accaoPrincipalEvento(evento({ numInscritos: 10 }), AGORA)).toBe('LISTA_CHEIA');
    const pendente = evento({}, { inscricao: { estado: 'PENDENTE', aguarda: 'PAGAMENTO', pagamentoId: 'p' } });
    expect(U.accaoPrincipalEvento(pendente, AGORA)).toBe('PAGAR');
    expect(U.textoEstadoInscricao(pendente)).toBe('A aguardar pagamento');
    const pago = evento({}, { inscricao: { estado: 'CONFIRMADA', pago: true, pagamentoId: 'p' } });
    expect(U.accaoPrincipalEvento(pago, AGORA)).toBe('INSCRITO_PAGO');
    expect(U.textoEstadoInscricao(pago)).toBe('Inscrição paga');
    // gratuito inscrito continua a poder cancelar; com aprovação pendente continua «aguardar aprovação»
    expect(U.accaoPrincipalEvento(evento({ preco: 0 }, { inscricao: { estado: 'CONFIRMADA' } }), AGORA)).toBe('CANCELAR_INSCRICAO');
    expect(U.accaoPrincipalEvento(evento({ preco: 0 }, { inscricao: { estado: 'PENDENTE' } }), AGORA)).toBe('AGUARDAR_APROVACAO');
  });

  it('reembolso: só até 24 h antes do início (evento e pagamento)', () => {
    const e = evento();
    expect(U.podePedirReembolsoEvento(e, AGORA)).toBe(true);
    expect(U.podePedirReembolsoEvento(e, AGORA + 24 * HORA)).toBe(true); // faltam exactamente 24 h
    expect(U.podePedirReembolsoEvento(e, AGORA + 24 * HORA + 1)).toBe(false); // faltam menos de 24 h
    const p = normalizarPagamento({ id: 'p', origem: 'EVENTO', origemId: 'e', valor: 2500, metodo: 'REFERENCIA', estado: 'PAGO', pagoEm: new Date(AGORA).toISOString(), eventoInicioMs: AGORA + 48 * HORA });
    expect(podePedirReembolso(p, AGORA + HORA)).toBe(true);
    expect(podePedirReembolso(p, AGORA + 25 * HORA)).toBe(false);
    expect(podePedirReembolso({ ...p, origem: 'SUBSCRICAO' }, AGORA + 25 * HORA)).toBe(true); // a subscrição não tem esta regra
  });

  it('formulário: preço só para organizador aprovado, sem aprovação, dentro dos limites', () => {
    const base = { titulo: 'Corrida', dataTexto: '2099-01-01', horaTexto: '07:00', local: 'Marginal', capacidade: '10' };
    expect(U.validarFormularioEvento({ ...base, preco: '' })).toEqual({});
    expect(U.validarFormularioEvento({ ...base, preco: '2500', podePagos: true })).toEqual({});
    expect(U.validarFormularioEvento({ ...base, preco: '2500' }).preco).toMatch(/organizador aprovado/);
    expect(U.validarFormularioEvento({ ...base, preco: '50', podePagos: true }).preco).toMatch(/entre 100 e 500000/);
    expect(U.validarFormularioEvento({ ...base, preco: '2500', podePagos: true, aprovacao: true }).preco).toMatch(/não tem aprovação/);
  });
});

describe('eventos pagos: dinheiro do organizador e lista de inscritos', () => {
  it('resumo da receita e do repasse', () => {
    expect(P.resumoFinanceiro(null, null)).toBeNull();
    const r = P.resumoFinanceiro(P.converterFinanceiro({ numPagos: 2, bruto: 5000, comissao: 500, liquido: 4500, reembolsado: 0 }), null, { fimMs: AGORA + HORA, agoraMs: AGORA });
    expect(r.linhas.map(l => l.rotulo)).toEqual(['Inscrições pagas', 'Arrecadado', 'Comissão da plataforma', 'A receber']);
    expect(r.linhas[0].valor).toBe('2');
    expect(r.repasseTexto).toMatch(/3 dias depois do fim/);
    const rep = P.converterRepasse({ estado: 'POR_LIQUIDAR', bruto: 5000, comissao: 500, liquido: 4500, numPagamentos: 2 });
    expect(P.resumoFinanceiro(null, rep).repasseTexto).toMatch(/a caminho/);
    expect(P.resumoFinanceiro(null, { ...rep, requerRevisao: true }).repasseTexto).toMatch(/revisão/);
    const l = P.resumoFinanceiro(P.converterFinanceiro({ numPagos: 1, bruto: 2500, comissao: 250, liquido: 2250, reembolsado: 2500 }), { ...rep, estado: 'LIQUIDADO', referenciaBancaria: 'TRF-1' });
    expect(l.repasseTexto).toMatch(/efectuado.*TRF-1/);
    expect(l.linhas.map(x => x.rotulo)).toContain('Reembolsado');
    expect(P.converterRepasse({})).toBeNull();
  });

  it('contagens reais e quem vê o quê', () => {
    const e = evento({ numInscritos: 6, numPendentes: 2, numPresentes: 1 });
    expect(P.contagemInscritos(e)).toEqual({ total: 6, confirmados: 4, pendentes: 2, aguardaPagamento: 2, aguardaAprovacao: 0, presentes: 1 });
    expect(P.contagemInscritos(evento({ preco: 0, numInscritos: 6, numPendentes: 2 }))).toMatchObject({ aguardaPagamento: 0, aguardaAprovacao: 2 });
    const aPagar = { estado: 'PENDENTE', aguardaPagamento: true };
    const aAprovar = { estado: 'PENDENTE', aguardaPagamento: false };
    expect(P.inscritoVisivel(aPagar, 'TODOS', { organizador: false })).toBe(false); // a vaga reservada de outra pessoa não se mostra
    expect(P.inscritoVisivel(aPagar, 'TODOS', { organizador: true })).toBe(true);
    expect(P.inscritoVisivel(aPagar, 'CONFIRMADA', { organizador: true })).toBe(false);
    expect(P.inscritoVisivel(aAprovar, 'PENDENTE', { organizador: false })).toBe(true);
    expect(P.subtituloInscrito(aPagar)).toBe('A aguardar pagamento');
    expect(P.subtituloInscrito(aAprovar)).toBe('A aguardar aprovação');
    expect(P.subtituloInscrito({ estado: 'CONFIRMADA', pago: true })).toBe('Inscrição paga');
    expect(P.subtituloInscrito({ estado: 'CONFIRMADA', presente: true })).toBe('Presente');
  });
});

// ================================================================================ ecrãs
describe('detalhe do evento pago', () => {
  it('mostra o preço e leva à escolha da forma de pagamento (nunca inscreve sem pagar)', async () => {
    mockCom.obterEvento.mockResolvedValue(evento());
    const navigation = nav();
    const r = await montar(EcraDetalheEventoReal, { navigation, params: { id: 'org-e1abcdef' } });
    expect(textos(r)).toContain('Inscrever-me ·');
    expect(textos(r)).toContain('só ficas inscrito depois de o pagamento ser confirmado'.slice(0, 0) + 'Só ficas inscrito depois');
    await premir(r, 'Inscrever-me ·');
    expect(navigation.navigate).toHaveBeenCalledWith(ROTAS.PAGAMENTO_EVENTO, { eventoId: 'org-e1abcdef' });
    expect(mockCom.inscreverNoEvento).not.toHaveBeenCalled();
    r.unmount();
  });

  it('vaga reservada: continua o pagamento ou cancela (liberta a vaga)', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({}, { inscricao: { estado: 'PENDENTE', aguarda: 'PAGAMENTO', pagamentoId: 'eu-p1', pagarAte: new Date(AGORA + 5 * HORA) } }));
    mockCom.cancelarInscricaoNoEvento.mockResolvedValue({ resultado: 'CANCELADA' });
    const navigation = nav();
    const r = await montar(EcraDetalheEventoReal, { navigation, params: { id: 'org-e1abcdef' } });
    expect(textos(r)).toContain('A aguardar pagamento');
    expect(textos(r)).toContain('A tua vaga está reservada');
    await premir(r, 'Continuar pagamento');
    expect(navigation.navigate).toHaveBeenCalledWith(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId: 'eu-p1' });
    await premir(r, 'Cancelar inscrição');
    const botoes = Alert.alert.mock.calls[0][2];
    expect(Alert.alert.mock.calls[0][1]).toContain('libertada');
    await act(async () => { await botoes[botoes.length - 1].onPress(); });
    expect(mockCom.cancelarInscricaoNoEvento).toHaveBeenCalledWith('org-e1abcdef');
    r.unmount();
  });

  it('inscrição paga: «Cancelar e pedir reembolso» leva ao pagamento; a menos de 24 h só aparece o aviso', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({}, { inscricao: { estado: 'CONFIRMADA', pago: true, pagamentoId: 'eu-p1' } }));
    const navigation = nav();
    let r = await montar(EcraDetalheEventoReal, { navigation, params: { id: 'org-e1abcdef' } });
    expect(textos(r)).toContain('Inscrição paga');
    await premir(r, 'Cancelar e pedir reembolso');
    expect(navigation.navigate).toHaveBeenCalledWith(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId: 'eu-p1' });
    expect(mockCom.cancelarInscricaoNoEvento).not.toHaveBeenCalled();
    r.unmount();
    mockCom.obterEvento.mockResolvedValue(evento({ data: new Date(Date.now() + 10 * HORA) }, { inscricao: { estado: 'CONFIRMADA', pago: true, pagamentoId: 'eu-p1' } }));
    r = await montar(EcraDetalheEventoReal, { params: { id: 'org-e1abcdef' } });
    expect(textos(r)).not.toContain('Cancelar e pedir reembolso');
    expect(textos(r)).toContain('Já não é possível pedir reembolso');
    r.unmount();
  });

  it('o organizador vê a receita e o estado do repasse; cancelar avisa dos reembolsos', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({ organizadorId: 'eu' }, { inscricao: { estado: 'CONFIRMADA', organizador: true } }));
    mockCom.obterFinanceiroDoEvento.mockResolvedValue({
      financeiro: P.converterFinanceiro({ numPagos: 2, bruto: 5000, comissao: 500, liquido: 4500, reembolsado: 0 }), repasse: null,
    });
    const r = await montar(EcraDetalheEventoReal, { params: { id: 'org-e1abcdef' } });
    const t = textos(r);
    expect(t).toContain('Receita do evento');
    expect(t).toContain('Comissão da plataforma');
    expect(t).toContain('vaga(s) reservada(s) a aguardar pagamento');
    expect(mockCom.obterFinanceiroDoEvento).toHaveBeenCalledWith('org-e1abcdef');
    r.unmount();
  });

  it('um evento gratuito não pede o dinheiro nem mostra receita', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({ preco: 0, organizadorId: 'eu' }, { inscricao: { estado: 'CONFIRMADA', organizador: true } }));
    const r = await montar(EcraDetalheEventoReal, { params: { id: 'org-e1abcdef' } });
    expect(textos(r)).not.toContain('Receita do evento');
    expect(mockCom.obterFinanceiroDoEvento).not.toHaveBeenCalled();
    r.unmount();
  });
});

describe('pagamento da inscrição (conta real)', () => {
  it('cria o pagamento com origem EVENTO (sem enviar preço) e abre o estado do pagamento', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({ data: new Date(AGORA + 5 * 24 * HORA) }));
    mockSubs.iniciarPagamento.mockResolvedValue({ id: 'eu-p1', estado: 'PENDENTE' });
    const navigation = nav();
    const r = await montar(EcraPagamentoEvento, { navigation, params: { eventoId: 'org-e1abcdef' } });
    expect(textos(r)).toContain('Corrida da Marginal');
    expect(textos(r)).toContain('A vaga fica reservada durante');
    await premir(r, 'Pagamento por referência');
    await premir(r, 'Reservar vaga e pagar');
    expect(mockSubs.iniciarPagamento).toHaveBeenCalledTimes(1);
    const enviado = mockSubs.iniciarPagamento.mock.calls[0][0];
    expect(enviado).toMatchObject({ origem: 'EVENTO', origemId: 'org-e1abcdef', metodo: 'REFERENCIA' });
    expect(enviado).not.toHaveProperty('valor');
    expect(enviado).not.toHaveProperty('preco');
    expect(navigation.replace).toHaveBeenCalledWith(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId: 'eu-p1' });
    r.unmount();
  });

  it('Express exige o número; a recusa do servidor (ex.: cheio) aparece e recarrega o evento', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({ data: new Date(AGORA + 5 * 24 * HORA) }));
    mockSubs.iniciarPagamento.mockRejectedValue({ code: 'functions/resource-exhausted', message: 'Este evento já não tem vagas.' });
    const r = await montar(EcraPagamentoEvento, { params: { eventoId: 'org-e1abcdef' } });
    await premir(r, 'Multicaixa Express');
    await premir(r, 'Reservar vaga e pagar');
    expect(mockSubs.iniciarPagamento).not.toHaveBeenCalled(); // sem número, nada é enviado
    r.unmount();

    const r2 = await montar(EcraPagamentoEvento, { params: { eventoId: 'org-e1abcdef' } });
    await premir(r2, 'Pagamento por referência');
    await premir(r2, 'Reservar vaga e pagar');
    expect(Alert.alert).toHaveBeenCalledWith('Não foi possível reservar a vaga', expect.any(String));
    expect(mockCom.obterEvento).toHaveBeenCalledTimes(3); // 1.ª abertura + 2.ª abertura + recarregar depois da recusa
    r2.unmount();
  });

  it('perto do início só oferece o Multicaixa Express; fechado, não oferece nada', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({ data: new Date(Date.now() + 90 * 60e3) }));
    let r = await montar(EcraPagamentoEvento, { params: { eventoId: 'org-e1abcdef' } });
    expect(textos(r)).toContain('Multicaixa Express');
    expect(textos(r)).not.toContain('Transferência');
    r.unmount();
    mockCom.obterEvento.mockResolvedValue(evento({ data: new Date(Date.now() + 30 * 60e3) }));
    r = await montar(EcraPagamentoEvento, { params: { eventoId: 'org-e1abcdef' } });
    expect(textos(r)).toContain('já fecharam');
    expect(textos(r)).not.toContain('Reservar vaga e pagar');
    r.unmount();
  });

  it('já tens a vaga reservada: continua esse pagamento (nunca dois); gratuito/cancelado/inscrito não paga', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({}, { inscricao: { estado: 'PENDENTE', aguarda: 'PAGAMENTO', pagamentoId: 'eu-p1' } }));
    const navigation = nav();
    let r = await montar(EcraPagamentoEvento, { navigation, params: { eventoId: 'org-e1abcdef' } });
    await premir(r, 'Continuar pagamento');
    expect(navigation.replace).toHaveBeenCalledWith(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId: 'eu-p1' });
    r.unmount();
    for (const [extra, ctx, texto] of [[{ preco: 0 }, {}, 'Evento indisponível'], [{ estado: 'CANCELADO' }, {}, 'Evento cancelado'], [{}, { inscricao: { estado: 'CONFIRMADA' } }, 'Já estás inscrito']]) {
      mockCom.obterEvento.mockResolvedValue(evento(extra, ctx));
      r = await montar(EcraPagamentoEvento, { params: { eventoId: 'org-e1abcdef' } });
      expect(textos(r)).toContain(texto);
      expect(textos(r)).not.toContain('Reservar vaga e pagar');
      r.unmount();
    }
  });
});

describe('lista de inscritos de um evento pago', () => {
  const inscrito = (extra = {}) => U.converterInscrito('u1', { nome: 'Rui', estado: 'CONFIRMADA', uid: 'u1', inscritoEm: new Date(AGORA), ...extra });

  it('o organizador vê confirmados e a aguardar pagamento (reais); sem botões de aprovar', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({ organizadorId: 'eu', numInscritos: 3, numPendentes: 1 }, { inscricao: { estado: 'CONFIRMADA', organizador: true } }));
    mockCom.obterCodigoDePresenca.mockResolvedValue('123456');
    mockCom.listarInscritos.mockResolvedValue({
      itens: [
        U.converterInscrito('org', { nome: 'Org', estado: 'CONFIRMADA', organizador: true }),
        U.converterInscrito('a', { nome: 'Ana', estado: 'CONFIRMADA', pago: true }),
        U.converterInscrito('b', { nome: 'Beto', estado: 'PENDENTE', aguarda: 'PAGAMENTO' }),
      ], cursor: null, fim: true,
    });
    const r = await montar(EcraListaInscritosReal, { params: { id: 'org-e1abcdef' } });
    const t = textos(r);
    expect(t).toContain('2 confirmados');
    expect(t).toContain('1 a aguardar pagamento');
    expect(t).toContain('Inscrição paga');
    expect(t).toContain('A aguardar pagamento');
    expect(t).toContain('A pagar'); // o filtro
    expect(r.root.findAll(n => n.props.accessibilityLabel === 'Aprovar Beto')).toHaveLength(0);
    r.unmount();
  });

  it('quem está inscrito não vê as vagas reservadas dos outros nem o número de pendentes', async () => {
    mockCom.obterEvento.mockResolvedValue(evento({ numInscritos: 3, numPendentes: 1 }, { inscricao: { estado: 'CONFIRMADA', pago: true } }));
    mockCom.listarInscritos.mockResolvedValue({
      itens: [inscrito({ nome: 'Ana' }), U.converterInscrito('b', { nome: 'Beto', estado: 'PENDENTE', aguarda: 'PAGAMENTO' })], cursor: null, fim: true,
    });
    const r = await montar(EcraListaInscritosReal, { params: { id: 'org-e1abcdef' } });
    const t = textos(r);
    expect(t).toContain('Ana');
    expect(t).not.toContain('Beto');
    expect(t).not.toContain('a aguardar pagamento');
    r.unmount();
  });
});
