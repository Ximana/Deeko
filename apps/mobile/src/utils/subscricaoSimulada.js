import AsyncStorage from '@react-native-async-storage/async-storage';
import { DADOS_DEMO, PLANOS_PADRAO } from '../config/subscricao';
import { adicionarDias, emAnalise, estadoFinal, podePedirReembolso } from './subscricao';

/**
 * "Servidor" de subscrição para a SESSÃO DEMO (convidado), para se poder
 * testar o fluxo todo sem backend. Tem a mesma interface que
 * `services/api/subscricao.api.js` e devolve `{ data: { dados } }`.
 * Nunca é usado por utilizadores reais.
 *
 * O estado dos pagamentos muda com o tempo (e fica guardado no dispositivo):
 *  - Multicaixa Express: confirmado ~6 s depois. Número a acabar em "00"
 *    simula pagamento recusado e em "99" nunca é aprovado (acaba por expirar).
 *  - Referência: dada como paga ~20 s depois de criada.
 *  - Transferência: fica "em validação" ao enviar os dados; confirmada ~10 s depois.
 *
 * Os documentos têm a MESMA forma que os pagamentos reais (functions/pagamentos): cinco estados (PENDENTE, PAGO, RECUSADO,
 * EXPIRADO, CANCELADO) e, na transferência, `comprovativo.estado === 'EM_ANALISE'` em vez de um estado próprio.
 * Os números de teste são os mesmos do fornecedor simulado das Functions (functions/pagamentos/fornecedores/simulado.js).
 */

const CHAVE = '@deeko/subscricaoSimulada';
const EXPRESS_CONFIRMA_MS = 6000;
const REFERENCIA_CONFIRMA_MS = 20000;
const TRANSFERENCIA_VALIDA_MS = 10000;
const EXPRESS_VALIDADE_MS = 10 * 60 * 1000;
const REFERENCIA_VALIDADE_MS = 3 * 24 * 60 * 60 * 1000;

const resposta = dados => ({ data: { dados } });

function erro(status, mensagem) {
  return Object.assign(new Error(mensagem), { response: { status, data: { mensagem } } });
}

async function ler() {
  try {
    const texto = await AsyncStorage.getItem(CHAVE);
    if (texto) return JSON.parse(texto);
  } catch {
    // Sem armazenamento: começa vazio.
  }
  return { pagamentos: [], subscricao: null };
}

const gravar = db => AsyncStorage.setItem(CHAVE, JSON.stringify(db)).catch(() => {});

function aplicarPagamento(db, pagamento, agora) {
  const fimActual = db.subscricao?.fim ? new Date(db.subscricao.fim).getTime() : 0;
  const inicio = new Date(Math.max(agora, fimActual)).toISOString();
  const plano = PLANOS_PADRAO.find(p => p.id === pagamento.planoId);
  db.subscricao = {
    id: db.subscricao?.id ?? `sim-sub-${agora}`,
    planoId: pagamento.planoId,
    planoNome: pagamento.planoNome,
    estado: 'ACTIVA',
    inicio: db.subscricao?.inicio ?? inicio,
    fim: adicionarDias(inicio, plano?.duracaoDias ?? 30),
  };
}

/** Faz avançar os pagamentos conforme o tempo passado. Devolve se mudou algo. */
function avancar(db, agora = Date.now()) {
  let mudou = false;
  for (const p of db.pagamentos) {
    if (estadoFinal(p.estado)) continue;
    const decorrido = agora - new Date(p.criadoEm).getTime();
    let novo = null;

    if (emAnalise(p)) {
      if (agora - new Date(p.comprovativo.enviadoEm).getTime() >= TRANSFERENCIA_VALIDA_MS) {
        novo = 'PAGO';
        p.comprovativo = { ...p.comprovativo, estado: 'APROVADO' };
      }
    } else if (p.metodo === 'MULTICAIXA_EXPRESS' && decorrido >= EXPRESS_CONFIRMA_MS && !p.telefone?.endsWith('99')) {
      novo = p.telefone?.endsWith('00') ? 'RECUSADO' : 'PAGO';
    } else if (p.metodo === 'REFERENCIA' && decorrido >= REFERENCIA_CONFIRMA_MS) {
      novo = 'PAGO';
    } else if (agora > new Date(p.expiraEm).getTime()) {
      novo = 'EXPIRADO';
    }

    if (novo) {
      p.estado = novo;
      if (novo === 'RECUSADO') p.motivo = 'Pagamento recusado no Multicaixa Express (simulação).';
      if (novo === 'PAGO') {
        p.pagoEm = new Date(agora).toISOString();
        aplicarPagamento(db, p, agora);
      }
      mudou = true;
    }
  }
  if (db.subscricao?.estado === 'ACTIVA' && new Date(db.subscricao.fim).getTime() <= agora) {
    db.subscricao.estado = 'EXPIRADA';
    mudou = true;
  }
  return mudou;
}

async function lerActualizado() {
  const db = await ler();
  if (avancar(db)) await gravar(db);
  return db;
}

const digitosAleatorios = n => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');

export const subscricaoSimulada = {
  listarPlanos: async () => resposta(PLANOS_PADRAO),

  obterMinha: async () => resposta((await lerActualizado()).subscricao),

  listarPagamentos: async () => {
    const { pagamentos } = await lerActualizado();
    return resposta([...pagamentos].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)));
  },

  obterPagamento: async id => {
    const pagamento = (await lerActualizado()).pagamentos.find(p => p.id === id);
    if (!pagamento) throw erro(404, 'Pagamento não encontrado.');
    return resposta(pagamento);
  },

  criarPagamento: async ({ planoId, metodo, telefone }) => {
    const db = await lerActualizado();
    const plano = PLANOS_PADRAO.find(p => p.id === planoId);
    if (!plano) throw erro(404, 'Plano não encontrado.');
    if (db.pagamentos.some(p => !estadoFinal(p.estado))) throw erro(409, 'Já tens um pagamento por concluir.');
    if (metodo === 'MULTICAIXA_EXPRESS' && !/^9\d{8}$/.test(telefone ?? '')) {
      throw erro(422, 'Número de telefone inválido.');
    }

    const agora = Date.now();
    const id = `sim-${agora}`;
    const pagamento = {
      id,
      origem: 'SUBSCRICAO',
      origemId: plano.id,
      planoId: plano.id,
      planoNome: plano.nome,
      valor: plano.preco,
      moeda: 'AOA',
      metodo,
      estado: 'PENDENTE',
      criadoEm: new Date(agora).toISOString(),
      expiraEm: new Date(agora + (metodo === 'MULTICAIXA_EXPRESS' ? EXPRESS_VALIDADE_MS : REFERENCIA_VALIDADE_MS)).toISOString(),
      simulado: true,
    };
    if (metodo === 'MULTICAIXA_EXPRESS') pagamento.telefone = telefone;
    if (metodo === 'REFERENCIA') {
      pagamento.referencia = {
        entidade: DADOS_DEMO.entidade,
        numero: digitosAleatorios(9),
        valor: plano.preco,
        validoAte: pagamento.expiraEm,
      };
    }
    if (metodo === 'TRANSFERENCIA') {
      pagamento.transferencia = {
        banco: DADOS_DEMO.banco,
        titular: DADOS_DEMO.titular,
        iban: DADOS_DEMO.iban,
        descricao: `DEEKO-${digitosAleatorios(6)}`,
        valor: plano.preco,
      };
    }
    db.pagamentos.push(pagamento);
    await gravar(db);
    return resposta(pagamento);
  },

  cancelarPagamento: async id => {
    const db = await lerActualizado();
    const pagamento = db.pagamentos.find(p => p.id === id);
    if (!pagamento) throw erro(404, 'Pagamento não encontrado.');
    if (pagamento.estado !== 'PENDENTE' || emAnalise(pagamento)) throw erro(409, 'Este pagamento já não pode ser cancelado.');
    pagamento.estado = 'CANCELADO';
    await gravar(db);
    return resposta(pagamento);
  },

  enviarComprovativo: async (id, { numeroOperacao }) => {
    const db = await lerActualizado();
    const pagamento = db.pagamentos.find(p => p.id === id);
    if (!pagamento) throw erro(404, 'Pagamento não encontrado.');
    if (pagamento.metodo !== 'TRANSFERENCIA' || pagamento.estado !== 'PENDENTE') {
      throw erro(409, 'Não é possível enviar dados para este pagamento.');
    }
    if (!numeroOperacao || String(numeroOperacao).trim().length < 4) throw erro(422, 'Indica o número da operação.');
    if (emAnalise(pagamento)) return resposta(pagamento);
    pagamento.comprovativo = {
      estado: 'EM_ANALISE', numeroOperacao: String(numeroOperacao).trim(), tentativas: 1, enviadoEm: new Date(Date.now()).toISOString(),
    };
    await gravar(db);
    return resposta(pagamento);
  },

  /** No servidor real é «Já paguei»: consulta o fornecedor. Aqui o estado avança com o tempo ao ler, por isso basta ler. */
  verificarPagamento: async id => {
    const pagamento = (await lerActualizado()).pagamentos.find(p => p.id === id);
    if (!pagamento) throw erro(404, 'Pagamento não encontrado.');
    return resposta(pagamento);
  },

  pedirReembolso: async (id, { motivo }) => {
    const db = await lerActualizado();
    const pagamento = db.pagamentos.find(p => p.id === id);
    if (!pagamento) throw erro(404, 'Pagamento não encontrado.');
    if (!podePedirReembolso(pagamento)) throw erro(409, 'Este pagamento já não pode ser reembolsado.');
    if (!motivo || String(motivo).trim().length < 5) throw erro(422, 'Explica o motivo (mínimo 5 caracteres).');
    pagamento.reembolso = { estado: 'SOLICITADO', motivo: String(motivo).trim(), pedidoEm: new Date().toISOString() };
    await gravar(db);
    return resposta(pagamento);
  },
};

export default subscricaoSimulada;
