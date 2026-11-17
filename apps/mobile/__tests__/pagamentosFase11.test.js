/**
 * Fase 11 - lado da app: pagamentos Multicaixa. O preço é do servidor; o ecrã «Estado do pagamento» ouve o documento EM TEMPO REAL;
 * transferência com comprovativo (foto -> Storage -> Function); reembolso. A lógica transaccional (estados, webhook idempotente,
 * valores adulterados) está testada em functions/test/pagamentos.test.js.
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../src/utils/midia', () => ({ escolherFoto: jest.fn() }));
let mockId = 'ana';
jest.mock('../src/context/ContextoAutenticacao', () => ({
  useAutenticacao: () => ({ utilizador: { id: mockId, telefone: '' } }),
}));

const fb = require('../test-utils/firebaseFalso');
const { ProvedorTema } = require('../src/context/ContextoTema');
const { ProvedorSubscricao, useSubscricao } = require('../src/context/ContextoSubscricao');
const P = require('../src/services/firebase/pagamentos');
const { escolherFoto } = require('../src/utils/midia');
const { destinoDe } = require('../src/utils/notificacoesLigacao');
const { ROTAS } = require('../src/navigation/rotas');
const { Botao } = require('../src/components');
const EcraEstadoPagamento = require('../src/screens/Subscricao/EcraEstadoPagamento').default;

const AGORA = Date.now();
const MIN = 60000;
const DIA = 86400000;
const ts = ms => ({ toMillis: () => ms, toDate: () => new Date(ms) });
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
const doc = (extra = {}) => ({
  utilizadorId: 'ana', origem: { tipo: 'SUBSCRICAO', id: 'mensal', meta: { planoId: 'mensal', planoNome: 'Mensal', duracaoDias: 30 } }, titulo: 'Subscrição Mensal',
  valor: 1500, moeda: 'AOA', metodo: 'MULTICAIXA_EXPRESS', estado: 'PENDENTE', criadoEm: ts(AGORA), expiraEm: ts(AGORA + 10 * MIN), telefone: '923456789',
  referencia: null, transferencia: null, comprovativo: null, reembolso: null, ...extra,
});
const transferencia = (extra = {}) => doc({
  metodo: 'TRANSFERENCIA', telefone: null, expiraEm: ts(AGORA + 3 * DIA),
  transferencia: { banco: 'Banco Teste', titular: 'Deeko Lda', iban: 'AO06 0000 0000 0000 0000 0000 0', descricao: 'DEEKO-ABC234', valor: 1500 }, ...extra,
});

let ultimo = null;
function Sonda() {
  ultimo = useSubscricao();
  return null;
}
async function montarContexto() {
  let arvore;
  await act(async () => { arvore = renderer.create(<ProvedorTema><ProvedorSubscricao><Sonda /></ProvedorSubscricao></ProvedorTema>); });
  await tick();
  return arvore;
}
async function montarEcra(pagamentoId, nome = 'ana') {
  mockId = nome;
  let arvore;
  const navegacao = nav();
  await act(async () => {
    arvore = renderer.create(
      <ProvedorTema><ProvedorSubscricao><EcraEstadoPagamento navigation={navegacao} route={{ params: { pagamentoId } }} /></ProvedorSubscricao></ProvedorTema>,
    );
  });
  await tick();
  arvore.navegacao = navegacao;
  return arvore;
}
const botao = (arvore, titulo) => arvore.root.findAllByType(Botao).find(b => b.props.title === titulo);
const carregar = async (arvore, titulo) => { await act(async () => { await botao(arvore, titulo).props.onPress(); }); await tick(); };

beforeEach(() => {
  fb.repor();
  mockId = 'ana';
  ultimo = null;
  jest.restoreAllMocks();
  escolherFoto.mockReset();
});

// ------------------------------------------------------------------------------------------------ conversão
describe('converterPagamento / converterSubscricao', () => {
  it('Timestamps -> ISO, referência, transferência, comprovativo e reembolso', () => {
    const p = P.converterPagamento('ana-p1', doc({
      metodo: 'REFERENCIA', telefone: null, pagoEm: ts(AGORA + 1000), tardio: true,
      referencia: { entidade: '11223', numero: '123456789', valor: 1500, validoAte: ts(AGORA + DIA) },
      comprovativo: { estado: 'REJEITADO', motivo: 'Ilegível', tentativas: 2, enviadoEm: ts(AGORA), numeroOperacao: 'OP-1', caminho: 'comprovativos/x/y.jpg', revistoPor: { uid: 'staff' } },
      reembolso: { estado: 'SOLICITADO', motivo: 'Engano', pedidoEm: ts(AGORA) },
    }));
    expect(p).toMatchObject({ id: 'ana-p1', origem: 'SUBSCRICAO', planoId: 'mensal', planoNome: 'Mensal', valor: 1500, moeda: 'AOA', estado: 'PENDENTE', tardio: true });
    expect(p.criadoEm).toBe(new Date(AGORA).toISOString());
    expect(p.pagoEm).toBe(new Date(AGORA + 1000).toISOString());
    expect(p.referencia).toEqual({ entidade: '11223', numero: '123456789', valor: 1500, validoAte: new Date(AGORA + DIA).toISOString() });
    expect(p.comprovativo).toMatchObject({ estado: 'REJEITADO', motivo: 'Ilegível', tentativas: 2 });
    expect(p.comprovativo.caminho).toBeUndefined(); // o caminho do ficheiro nunca chega aos ecrãs
    expect(p.reembolso).toMatchObject({ estado: 'SOLICITADO', motivo: 'Engano' });
  });

  it('documentos inválidos ou incompletos dão null; subscrição sem fim também', () => {
    expect(P.converterPagamento('x', null)).toBeNull();
    expect(P.converterPagamento('x', { valor: 'mil', metodo: 'REFERENCIA', estado: 'PAGO' })).toBeNull();
    expect(P.converterPagamento('x', { valor: 1, estado: 'PAGO' })).toBeNull();
    expect(P.converterSubscricao(null)).toBeNull();
    expect(P.converterSubscricao({ planoId: 'mensal' })).toBeNull();
    expect(P.converterSubscricao({ planoId: 'mensal', planoNome: 'Mensal', estado: 'ACTIVA', inicio: ts(AGORA), fim: ts(AGORA + DIA) })).toMatchObject({ planoNome: 'Mensal', estado: 'ACTIVA', fim: new Date(AGORA + DIA).toISOString() });
  });

  it('pedidoId: 8 a 40 letras/números, diferente a cada vez; nome do comprovativo controlado', () => {
    const a = P.novoPedidoPagamento();
    expect(a).toMatch(/^[A-Za-z0-9]{8,40}$/);
    expect(P.novoPedidoPagamento()).not.toBe(a);
    expect(P.nomeNovoComprovativo(1730000000000)).toBe('comprovativo_1730000000000.jpg');
  });
});

// ------------------------------------------------------------------------------------------------ preço no servidor
describe('criar pagamento: o preço NÃO sai da app', () => {
  it('só envia origem, método, telefone e pedidoId — nunca valor/preço', async () => {
    const chamadas = [];
    fb.estado.funcoes.criarPagamento = async d => { chamadas.push(d); return { resultado: 'CRIADO', pagamentoId: `ana-${d.pedidoId}`, estado: 'PENDENTE' }; };
    await montarContexto();
    let r;
    await act(async () => { r = await ultimo.iniciarPagamento({ planoId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '923456789', valor: 1, preco: 1 }); });
    expect(chamadas).toHaveLength(1);
    expect(Object.keys(chamadas[0]).sort()).toEqual(['metodo', 'origem', 'origemId', 'pedidoId', 'telefone']);
    expect(chamadas[0]).toMatchObject({ origem: 'SUBSCRICAO', origemId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '923456789' });
    expect(r).toMatchObject({ id: `ana-${chamadas[0].pedidoId}`, estado: 'PENDENTE' });
    // Referência não leva telefone.
    await act(async () => { await ultimo.iniciarPagamento({ planoId: 'anual', metodo: 'REFERENCIA', telefone: '923456789' }); });
    expect(chamadas[1].telefone).toBeDefined(); // o contexto passa-o; o serviço só o inclui se existir…
  });

  it('o serviço não inclui telefone quando não há (referência/transferência)', async () => {
    const chamadas = [];
    fb.estado.funcoes.criarPagamento = async d => { chamadas.push(d); return { resultado: 'CRIADO', pagamentoId: 'ana-x', estado: 'PENDENTE' }; };
    await P.criarPagamentoServidor({ origem: 'SUBSCRICAO', origemId: 'anual', metodo: 'REFERENCIA', pedidoId: 'pedido0001' });
    expect(chamadas[0]).toEqual({ origem: 'SUBSCRICAO', origemId: 'anual', metodo: 'REFERENCIA', pedidoId: 'pedido0001' });
  });

  it('falha de REDE mantém o pedidoId (repetir não cria dois pagamentos); recusa do SERVIDOR mostra a mensagem e pede novo id', async () => {
    const ids = [];
    let modo = 'rede';
    fb.estado.funcoes.criarPagamento = async d => {
      ids.push(d.pedidoId);
      if (modo === 'rede') throw Object.assign(new Error('UNAVAILABLE'), { code: 'functions/unavailable' });
      if (modo === 'servidor') throw Object.assign(new Error('Este plano já não está disponível.'), { code: 'functions/not-found' });
      return { resultado: 'CRIADO', pagamentoId: `ana-${d.pedidoId}`, estado: 'PENDENTE' };
    };
    await montarContexto();
    const tentar = () => act(async () => { try { await ultimo.iniciarPagamento({ planoId: 'mensal', metodo: 'REFERENCIA' }); return null; } catch (e) { return e; } });
    await tentar();
    await tentar();
    expect(ids[0]).toBe(ids[1]);
    modo = 'servidor';
    let erro;
    await act(async () => { try { await ultimo.iniciarPagamento({ planoId: 'mensal', metodo: 'REFERENCIA' }); } catch (e) { erro = e; } });
    expect(ids[2]).toBe(ids[0]);
    expect(erro.code).toBe('app/servidor');
    expect(erro.message).toBe('Este plano já não está disponível.');
    modo = 'ok';
    await act(async () => { await ultimo.iniciarPagamento({ planoId: 'mensal', metodo: 'REFERENCIA' }); });
    expect(ids[3]).not.toBe(ids[2]); // recusa definitiva: pedido novo
    // Outro plano/método = outro pedido.
    await act(async () => { await ultimo.iniciarPagamento({ planoId: 'anual', metodo: 'REFERENCIA' }); });
    expect(ids[4]).not.toBe(ids[3]);
  });
});

// ------------------------------------------------------------------------------------------------ tempo real (contexto)
describe('contexto: subscrição e pagamentos em tempo real', () => {
  it('o servidor confirma o pagamento e a subscrição passa a activa, sem a app perguntar nada', async () => {
    fb.estado.docs.set('pagamentos/ana-p1', doc());
    fb.estado.docs.set('pagamentos/bia-p1', doc({ utilizadorId: 'bia' }));
    await montarContexto();
    expect(ultimo.simulado).toBe(false);
    expect(ultimo.pagamentos.map(p => p.id)).toEqual(['ana-p1']); // só os dela
    expect(ultimo.pagamentoPendente?.id).toBe('ana-p1');
    expect(ultimo.subscricaoActiva).toBe(false);
    await act(async () => {
      fb.escreverDoServidor('pagamentos/ana-p1', doc({ estado: 'PAGO', pagoEm: ts(AGORA) }));
      fb.escreverDoServidor('utilizadores/ana/subscricao/actual', { planoId: 'mensal', planoNome: 'Mensal', estado: 'ACTIVA', inicio: ts(AGORA), fim: ts(AGORA + 30 * DIA) });
    });
    await tick();
    expect(ultimo.pagamentos[0].estado).toBe('PAGO');
    expect(ultimo.pagamentoPendente).toBeNull();
    expect(ultimo.subscricaoActiva).toBe(true);
    expect(ultimo.subscricao.planoNome).toBe('Mensal');
  });

  it('cancelar, verificar, comprovativo e reembolso são chamadas ao servidor com o id certo', async () => {
    const chamadas = [];
    for (const nome of ['cancelarPagamento', 'verificarPagamento', 'pedirReembolsoPagamento']) fb.estado.funcoes[nome] = async d => { chamadas.push([nome, d]); return { resultado: 'OK' }; };
    await montarContexto();
    await act(async () => {
      await ultimo.cancelarPagamento('ana-p1');
      await ultimo.verificarPagamento('ana-p1');
      await ultimo.pedirReembolso('ana-p1', 'Paguei por engano');
    });
    expect(chamadas).toEqual([
      ['cancelarPagamento', { pagamentoId: 'ana-p1' }],
      ['verificarPagamento', { pagamentoId: 'ana-p1' }],
      ['pedirReembolsoPagamento', { pagamentoId: 'ana-p1', motivo: 'Paguei por engano' }],
    ]);
  });

  it('comprovativo: a foto vai para comprovativos/{pagamentoId}/ e só depois a Function é chamada com o NOME do ficheiro', async () => {
    const chamadas = [];
    fb.estado.funcoes.enviarComprovativoPagamento = async d => { chamadas.push(d); return { resultado: 'ENVIADO' }; };
    await montarContexto();
    await act(async () => { await ultimo.enviarComprovativo('ana-p1', { numeroOperacao: 'OP-12345', ordenante: 'Ana', uriFoto: 'file:///foto.jpg' }); });
    const [caminho] = [...fb.estado.ficheiros.keys()];
    expect(caminho).toMatch(/^comprovativos\/ana-p1\/comprovativo_\d+\.jpg$/);
    expect(fb.estado.ficheiros.get(caminho).meta.contentType).toBe('image/jpeg');
    expect(chamadas).toEqual([{ pagamentoId: 'ana-p1', numeroOperacao: 'OP-12345', ordenante: 'Ana', ficheiro: caminho.split('/').pop() }]);
  });

  it('comprovativo: se o envio da foto falha, a Function nem é chamada', async () => {
    const chamadas = [];
    fb.estado.funcoes.enviarComprovativoPagamento = async d => { chamadas.push(d); return {}; };
    fb.estado.storageFalha = 'storage/unauthorized';
    await montarContexto();
    let erro;
    await act(async () => { try { await ultimo.enviarComprovativo('ana-p1', { numeroOperacao: 'OP-12345', uriFoto: 'file:///foto.jpg' }); } catch (e) { erro = e; } });
    expect(erro.code).toBe('storage/unauthorized');
    expect(chamadas).toHaveLength(0);
  });
});

// ------------------------------------------------------------------------------------------------ ecrã Estado do pagamento
describe('EcraEstadoPagamento (em tempo real)', () => {
  it('Express: mostra o pedido e, quando o servidor confirma, muda SOZINHO para «Pagamento confirmado»', async () => {
    fb.estado.docs.set('pagamentos/ana-p1', doc());
    const arvore = await montarEcra('ana-p1');
    expect(textos(arvore)).toContain('Aprova o pagamento no Multicaixa Express');
    expect(textos(arvore)).toContain('923 456 789');
    expect(textos(arvore)).toContain('Subscrição Mensal');
    expect(textos(arvore)).not.toContain('Pagamento confirmado');
    await act(async () => {
      fb.escreverDoServidor('utilizadores/ana/subscricao/actual', { planoId: 'mensal', planoNome: 'Mensal', estado: 'ACTIVA', inicio: ts(AGORA), fim: ts(AGORA + 30 * DIA) });
      fb.escreverDoServidor('pagamentos/ana-p1', doc({ estado: 'PAGO', pagoEm: ts(AGORA) }));
    });
    await tick();
    expect(textos(arvore)).toContain('Pagamento confirmado');
    expect(textos(arvore)).toContain('A tua subscrição está activa até');
    expect(textos(arvore)).not.toContain('Aprova o pagamento');
    expect(botao(arvore, 'Já aprovei, verificar')).toBeUndefined();
    arvore.unmount();
  });

  it('cada estado final tem o seu ecrã: recusado (com o motivo), expirado, cancelado', async () => {
    fb.estado.docs.set('pagamentos/ana-r', doc({ estado: 'RECUSADO', motivo: 'Saldo insuficiente.' }));
    fb.estado.docs.set('pagamentos/ana-e', doc({ estado: 'EXPIRADO' }));
    fb.estado.docs.set('pagamentos/ana-c', doc({ estado: 'CANCELADO' }));
    let a = await montarEcra('ana-r');
    expect(textos(a)).toContain('O pagamento foi recusado');
    expect(textos(a)).toContain('Saldo insuficiente.');
    a.unmount();
    a = await montarEcra('ana-e');
    expect(textos(a)).toContain('O pagamento expirou');
    a.unmount();
    a = await montarEcra('ana-c');
    expect(textos(a)).toContain('Pagamento cancelado');
    expect(botao(a, 'Escolher plano e tentar de novo')).toBeDefined();
    a.unmount();
  });

  it('o servidor recusa depois (webhook): o ecrã muda para «recusado» sozinho', async () => {
    fb.estado.docs.set('pagamentos/ana-p1', doc());
    const arvore = await montarEcra('ana-p1');
    await act(async () => { fb.escreverDoServidor('pagamentos/ana-p1', doc({ estado: 'RECUSADO', motivo: 'PIN errado.' })); });
    await tick();
    expect(textos(arvore)).toContain('O pagamento foi recusado');
    arvore.unmount();
  });

  it('referência: entidade, número e prazo; «Já paguei» chama o servidor e diz se ainda não chegou', async () => {
    fb.estado.docs.set('pagamentos/ana-p2', doc({
      metodo: 'REFERENCIA', telefone: null, expiraEm: ts(AGORA + 3 * DIA),
      referencia: { entidade: '11223', numero: '123456789', valor: 1500, validoAte: ts(AGORA + 3 * DIA) },
    }));
    const chamadas = [];
    fb.estado.funcoes.verificarPagamento = async d => { chamadas.push(d); return { resultado: 'PENDENTE', estado: 'PENDENTE' }; };
    const arvore = await montarEcra('ana-p2');
    expect(textos(arvore)).toContain('11223');
    expect(textos(arvore)).toContain('123 456 789');
    await carregar(arvore, 'Já paguei, verificar pagamento');
    expect(chamadas).toEqual([{ pagamentoId: 'ana-p2' }]);
    expect(textos(arvore)).toContain('Ainda não recebemos a confirmação');
    arvore.unmount();
  });

  it('cancelar pede confirmação e chama o servidor; o estado muda pelo documento', async () => {
    fb.estado.docs.set('pagamentos/ana-p1', doc());
    const chamadas = [];
    fb.estado.funcoes.cancelarPagamento = async d => { chamadas.push(d); fb.escreverDoServidor('pagamentos/ana-p1', doc({ estado: 'CANCELADO' })); return { resultado: 'CANCELADO' }; };
    let confirmar;
    jest.spyOn(Alert, 'alert').mockImplementation((t, m, botoes) => { confirmar = botoes?.find(b => b.text === 'Cancelar pagamento'); });
    const arvore = await montarEcra('ana-p1');
    await carregar(arvore, 'Cancelar pagamento');
    await act(async () => { await confirmar.onPress(); });
    await tick();
    expect(chamadas).toEqual([{ pagamentoId: 'ana-p1' }]);
    expect(textos(arvore)).toContain('Pagamento cancelado');
    arvore.unmount();
  });

  it('pagamento inexistente (ou de outra pessoa): mensagem clara e voltar', async () => {
    const arvore = await montarEcra('ana-nao-existe');
    expect(textos(arvore)).toContain('Este pagamento já não existe.');
    await carregar(arvore, 'Voltar');
    expect(arvore.navegacao.goBack).toHaveBeenCalled();
    arvore.unmount();
  });

  it('transferência: dados bancários vêm do pagamento; sem foto não envia; com foto envia e passa a «em validação»', async () => {
    fb.estado.docs.set('pagamentos/ana-t1', transferencia());
    const chamadas = [];
    fb.estado.funcoes.enviarComprovativoPagamento = async d => {
      chamadas.push(d);
      fb.escreverDoServidor('pagamentos/ana-t1', transferencia({ comprovativo: { estado: 'EM_ANALISE', tentativas: 1, numeroOperacao: d.numeroOperacao, enviadoEm: ts(AGORA) } }));
      return { resultado: 'ENVIADO' };
    };
    const arvore = await montarEcra('ana-t1');
    expect(textos(arvore)).toContain('Banco Teste');
    expect(textos(arvore)).toContain('DEEKO-ABC234');
    const campos = arvore.root.findAll(n => n.props.label === 'Número da operação' && n.props.onChangeText);
    await act(async () => { campos[0].props.onChangeText('OP-998877'); });
    // Sem foto (contas reais exigem-na): não envia.
    await carregar(arvore, 'Enviar comprovativo');
    expect(chamadas).toHaveLength(0);
    expect(textos(arvore)).toContain('Junta a foto ou captura do comprovativo.');
    // Com foto.
    escolherFoto.mockResolvedValue({ uri: 'file:///comp.jpg' });
    await carregar(arvore, 'Juntar foto do comprovativo');
    expect(botao(arvore, 'Trocar a foto do comprovativo')).toBeDefined();
    await carregar(arvore, 'Enviar comprovativo');
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toMatchObject({ pagamentoId: 'ana-t1', numeroOperacao: 'OP-998877' });
    expect(chamadas[0].ficheiro).toMatch(/^comprovativo_\d+\.jpg$/);
    expect([...fb.estado.ficheiros.keys()][0]).toMatch(/^comprovativos\/ana-t1\//);
    expect(textos(arvore)).toContain('A validar a tua transferência');
    expect(botao(arvore, 'Enviar comprovativo')).toBeUndefined(); // já não se envia outro enquanto está em análise
    expect(botao(arvore, 'Cancelar pagamento')).toBeUndefined(); // nem se cancela
    arvore.unmount();
  });

  it('comprovativo rejeitado: mostra o motivo da equipa e permite enviar outro; depois é aprovado e fica pago', async () => {
    fb.estado.docs.set('pagamentos/ana-t2', transferencia({ comprovativo: { estado: 'REJEITADO', motivo: 'Comprovativo ilegível', tentativas: 1, numeroOperacao: 'OP-1' } }));
    const arvore = await montarEcra('ana-t2');
    expect(textos(arvore)).toContain('Comprovativo não aceite');
    expect(textos(arvore)).toContain('Comprovativo ilegível');
    expect(botao(arvore, 'Juntar foto do comprovativo')).toBeDefined();
    await act(async () => { fb.escreverDoServidor('pagamentos/ana-t2', transferencia({ estado: 'PAGO', pagoEm: ts(AGORA), comprovativo: { estado: 'APROVADO', tentativas: 2 } })); });
    await tick();
    expect(textos(arvore)).toContain('Pagamento confirmado');
    arvore.unmount();
  });

  it('pagamento confirmado: pede reembolso (motivo obrigatório) dentro do prazo; depois mostra o estado do pedido', async () => {
    fb.estado.docs.set('pagamentos/ana-p9', doc({ estado: 'PAGO', pagoEm: ts(AGORA - 2 * DIA) }));
    const chamadas = [];
    fb.estado.funcoes.pedirReembolsoPagamento = async d => {
      chamadas.push(d);
      fb.escreverDoServidor('pagamentos/ana-p9', doc({ estado: 'PAGO', pagoEm: ts(AGORA - 2 * DIA), reembolso: { estado: 'SOLICITADO', motivo: d.motivo, pedidoEm: ts(AGORA) } }));
      return { resultado: 'SOLICITADO' };
    };
    const alertas = [];
    jest.spyOn(Alert, 'alert').mockImplementation((t, m) => alertas.push([t, m]));
    const arvore = await montarEcra('ana-p9');
    await carregar(arvore, 'Pedir reembolso');
    const motivo = arvore.root.findAll(n => n.props.label === 'Porque queres o reembolso?' && n.props.onChangeText)[0];
    await carregar(arvore, 'Pedir reembolso'); // o botão do formulário (sem motivo)
    expect(chamadas).toHaveLength(0);
    expect(alertas.at(-1)[0]).toBe('Motivo em falta');
    await act(async () => { motivo.props.onChangeText('Paguei por engano'); });
    await carregar(arvore, 'Pedir reembolso');
    expect(chamadas).toEqual([{ pagamentoId: 'ana-p9', motivo: 'Paguei por engano' }]);
    expect(textos(arvore)).toContain('Pedido de reembolso em análise');
    arvore.unmount();
  });

  it('reembolso: fora do prazo de 7 dias não há botão; concluído e recusado explicam-se', async () => {
    fb.estado.docs.set('pagamentos/ana-velho', doc({ estado: 'PAGO', pagoEm: ts(AGORA - 9 * DIA) }));
    fb.estado.docs.set('pagamentos/ana-reemb', doc({ estado: 'PAGO', pagoEm: ts(AGORA - DIA), reembolso: { estado: 'CONCLUIDO', motivo: 'x' } }));
    fb.estado.docs.set('pagamentos/ana-nao', doc({ estado: 'PAGO', pagoEm: ts(AGORA - DIA), reembolso: { estado: 'REJEITADO', motivo: 'x', motivoDecisao: 'Serviço já usado' } }));
    let a = await montarEcra('ana-velho');
    expect(botao(a, 'Pedir reembolso')).toBeUndefined();
    a.unmount();
    a = await montarEcra('ana-reemb');
    expect(textos(a)).toContain('Reembolsado');
    a.unmount();
    a = await montarEcra('ana-nao');
    expect(textos(a)).toContain('Serviço já usado');
    a.unmount();
  });
});

// ------------------------------------------------------------------------------------------------ demo
describe('sessão demo: mesmo ecrã, servidor simulado', () => {
  it('não toca no Firebase: ouve o simulador e avança sozinho para pago', async () => {
    mockId = 'demo-1';
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    const { subscricaoSimulada } = require('../src/utils/subscricaoSimulada');
    let p;
    await act(async () => { p = JSON.parse(JSON.stringify((await subscricaoSimulada.criarPagamento({ planoId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '923456701' })).data.dados)); });
    const arvore = await montarEcra(p.id, 'demo-1');
    expect(textos(arvore)).toContain('Aprova o pagamento no Multicaixa Express');
    expect(textos(arvore)).toContain('Pagamento de demonstração');
    const real = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(real + 8000);
    await act(async () => { jest.advanceTimersByTime(5000); });
    await tick();
    expect(textos(arvore)).toContain('Pagamento confirmado');
    expect(fb.estado.chamadas.filter(([n]) => /Pagamento/.test(n))).toEqual([]); // nenhuma Function chamada
    arvore.unmount();
    jest.useRealTimers();
  });
});

// ------------------------------------------------------------------------------------------------ notificações
describe('notificações de pagamento abrem o estado do pagamento', () => {
  it('destinoDe: ESTADO_PAGAMENTO -> ecrã na pilha raiz; sem id -> Subscrição', () => {
    expect(destinoDe({ ecra: 'ESTADO_PAGAMENTO', pagamentoId: 'ana-p1' })).toEqual({ raiz: true, ecra: ROTAS.SUBSCRICAO_ESTADO, params: { pagamentoId: 'ana-p1' } });
    expect(destinoDe({ ecra: 'ESTADO_PAGAMENTO', params: { pagamentoId: 'ana-p1' } })).toEqual({ raiz: true, ecra: ROTAS.SUBSCRICAO_ESTADO, params: { pagamentoId: 'ana-p1' } });
    expect(destinoDe({ ecra: 'ESTADO_PAGAMENTO' })).toEqual({ raiz: true, ecra: ROTAS.SUBSCRICAO, params: undefined });
  });
});
