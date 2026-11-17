import { collection, doc, limit, onSnapshot, orderBy, query, where } from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { putFile, ref } from '@react-native-firebase/storage';
import { armazenamento, bd, funcoes } from './inicializacao';
import { codigoDoErro, criarErro } from './erros';
import { comLimite } from './limite';
import { normalizarPagamento, normalizarSubscricao } from '../../utils/subscricao';

/**
 * Pagamentos Multicaixa (Fase 11). A app LÊ os seus pagamentos EM TEMPO REAL e PEDE ao servidor para criar, cancelar,
 * verificar e pedir reembolso. O PREÇO NUNCA SAI DA APP: `criarPagamento` só envia a origem (o plano), o método e o telefone
 * (Express); o servidor decide o valor e ignora qualquer outro campo. As regras do Firestore negam escritas do cliente.
 *
 *   pagamentos/{uid}-{pedidoId}                       estado (PENDENTE|PAGO|RECUSADO|EXPIRADO|CANCELADO), valor, método, referência/transferência...
 *   utilizadores/{uid}/subscricao/actual              plano, estado (ACTIVA|EXPIRADA|CANCELADA) e fim (só o servidor escreve: motor de pagamentos, job de expiração, equipa)
 *   Storage: comprovativos/{pagamentoId}/comprovativo_<ts>.jpg   comprovativo de transferência (o dono cria; só a equipa lê)
 *
 * NUNCA se guardam dados bancários do cliente: só o telemóvel Express, que o servidor apaga com a conta.
 */
export const ORIGEM_PAGAMENTO = { SUBSCRICAO: 'SUBSCRICAO', EVENTO: 'EVENTO' };
const LIMITE_PAGAMENTOS = 50;
const LIMITE_ENVIO_MS = 60000;
const TIPO_COMPROVATIVO = 'image/jpeg';

const paraIso = v => {
  if (v == null) return null;
  const ms = typeof v.toMillis === 'function' ? v.toMillis() : typeof v.toDate === 'function' ? v.toDate().getTime() : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : null;
  return ms == null ? null : new Date(ms).toISOString();
};
const texto = (v, o = null) => (typeof v === 'string' && v.trim() ? v : o);

/** Documento do Firestore -> o que os ecrãs usam (ver `normalizarPagamento`). Devolve null se não for um pagamento válido. */
export function converterPagamento(id, d) {
  if (!d || typeof d.valor !== 'number' || !d.metodo || !d.estado) return null;
  const c = d.comprovativo;
  const r = d.reembolso;
  return normalizarPagamento({
    id,
    origem: d.origem?.tipo ?? null,
    origemId: d.origem?.id ?? null,
    origemAplicada: typeof d.origemAplicada === 'boolean' ? d.origemAplicada : null,
    eventoInicioMs: typeof d.origem?.meta?.eventoInicioMs === 'number' ? d.origem.meta.eventoInicioMs : null,
    planoId: d.origem?.tipo === ORIGEM_PAGAMENTO.SUBSCRICAO ? d.origem.id : null,
    planoNome: texto(d.origem?.meta?.planoNome, texto(d.titulo, 'Pagamento')),
    titulo: texto(d.titulo),
    valor: d.valor,
    moeda: d.moeda ?? 'AOA',
    metodo: d.metodo,
    estado: d.estado,
    motivo: texto(d.motivo),
    criadoEm: paraIso(d.criadoEm),
    expiraEm: paraIso(d.expiraEm),
    pagoEm: paraIso(d.pagoEm),
    tardio: d.tardio === true,
    telefone: texto(d.telefone),
    referencia: d.referencia ? { entidade: String(d.referencia.entidade ?? ''), numero: String(d.referencia.numero ?? ''), valor: d.referencia.valor ?? d.valor, validoAte: paraIso(d.referencia.validoAte) } : null,
    transferencia: d.transferencia ? { banco: d.transferencia.banco, titular: d.transferencia.titular, iban: d.transferencia.iban, descricao: d.transferencia.descricao, valor: d.transferencia.valor ?? d.valor } : null,
    comprovativo: c ? { estado: c.estado, motivo: texto(c.motivo), tentativas: c.tentativas ?? 0, enviadoEm: paraIso(c.enviadoEm), numeroOperacao: texto(c.numeroOperacao) } : null,
    reembolso: r ? { estado: r.estado, motivo: texto(r.motivo), motivoDecisao: texto(r.motivoDecisao), pedidoEm: paraIso(r.pedidoEm), pedidoPor: r.pedidoPor === 'SISTEMA' ? 'SISTEMA' : null, decididoEm: paraIso(r.decididoEm) } : null,
  });
}

export function converterSubscricao(d) {
  if (!d?.fim) return null;
  return normalizarSubscricao({ id: 'actual', planoId: d.planoId ?? null, planoNome: d.planoNome ?? 'Subscrição', estado: d.estado ?? 'ACTIVA', inicio: paraIso(d.inicio), fim: paraIso(d.fim), motivoFim: texto(d.motivoFim) });
}

// ------------------------------------------------------------------------------------ tempo real
/** Um pagamento em TEMPO REAL: o ecrã «Estado do pagamento» muda sozinho quando o webhook o confirma. `aoReceber(pagamento|null)`. */
export function observarPagamento(id, aoReceber, aoErro) {
  return onSnapshot(
    doc(bd(), 'pagamentos', id),
    snap => aoReceber(snap.exists() ? converterPagamento(snap.id, snap.data()) : null),
    aoErro,
  );
}

/** Os pagamentos do utilizador, mais recentes primeiro. */
export function observarPagamentos(uid, aoReceber, aoErro) {
  return onSnapshot(
    query(collection(bd(), 'pagamentos'), where('utilizadorId', '==', uid), orderBy('criadoEm', 'desc'), limit(LIMITE_PAGAMENTOS)),
    snap => aoReceber(snap.docs.map(s => converterPagamento(s.id, s.data())).filter(Boolean)),
    aoErro,
  );
}

/** A subscrição actual do utilizador (ou null). */
export function observarSubscricao(uid, aoReceber, aoErro) {
  return onSnapshot(
    doc(bd(), 'utilizadores', uid, 'subscricao', 'actual'),
    snap => aoReceber(snap.exists() ? converterSubscricao(snap.data()) : null),
    aoErro,
  );
}

// ------------------------------------------------------------------------------------ chamadas ao servidor
// O servidor explica em português (plano indisponível, limites, prazo de reembolso): mostra-se tal e qual.
const CODIGOS_DO_SERVIDOR = [
  'functions/failed-precondition', 'functions/not-found', 'functions/permission-denied',
  'functions/invalid-argument', 'functions/resource-exhausted', 'functions/unavailable',
];

async function chamar(nome, dados) {
  try {
    const r = await httpsCallable(funcoes(), nome)(dados);
    return r.data;
  } catch (erro) {
    if (CODIGOS_DO_SERVIDOR.includes(codigoDoErro(erro)) && erro.message && !/^(UNAVAILABLE|unavailable)/.test(erro.message)) {
      throw criarErro('app/servidor', erro.message);
    }
    throw erro;
  }
}

const LETRAS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
/** Um por tentativa de pagar (8 a 40 letras/números). Repetir o mesmo devolve o mesmo pagamento (rede instável). */
export function novoPedidoPagamento(agora = Date.now(), aleatorio = Math.random) {
  let s = '';
  for (let i = 0; i < 16; i += 1) s += LETRAS[Math.floor(aleatorio() * LETRAS.length)];
  return `p${agora.toString(36)}${s}`.slice(0, 40);
}

/** @returns {{resultado:'CRIADO'|'EXISTENTE', pagamentoId:string, estado:string}} — NÃO se envia valor: o servidor decide o preço. */
export const criarPagamentoServidor = ({ origem, origemId, metodo, telefone, pedidoId }) => chamar('criarPagamento', { origem, origemId, metodo, ...(telefone ? { telefone } : {}), pedidoId });
export const cancelarPagamentoServidor = pagamentoId => chamar('cancelarPagamento', { pagamentoId });
/** «Já paguei»: o servidor pergunta ao fornecedor (com limite de frequência). */
export const verificarPagamentoServidor = pagamentoId => chamar('verificarPagamento', { pagamentoId });
export const enviarComprovativoServidor = ({ pagamentoId, numeroOperacao, ordenante, ficheiro }) => chamar('enviarComprovativoPagamento', { pagamentoId, numeroOperacao, ...(ordenante ? { ordenante } : {}), ficheiro });
export const pedirReembolsoServidor = ({ pagamentoId, motivo }) => chamar('pedirReembolsoPagamento', { pagamentoId, motivo });

export const nomeNovoComprovativo = (agora = Date.now()) => `comprovativo_${agora}.jpg`;

/**
 * Envia a foto do comprovativo para `comprovativos/{pagamentoId}/` e devolve o nome do ficheiro (que se passa a
 * `enviarComprovativoServidor`). As regras só deixam o dono criar, enquanto a transferência está por pagar.
 */
export async function enviarFicheiroComprovativo(pagamentoId, uriLocal) {
  const nome = nomeNovoComprovativo();
  const destino = ref(armazenamento(), `comprovativos/${pagamentoId}/${nome}`);
  const tarefa = putFile(destino, uriLocal, { contentType: TIPO_COMPROVATIVO });
  await comLimite(tarefa, LIMITE_ENVIO_MS, () => tarefa.cancel?.());
  return nome;
}
