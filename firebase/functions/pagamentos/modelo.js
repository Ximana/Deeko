'use strict';
const crypto = require('node:crypto');
const { HttpsError } = require('firebase-functions/v2/https');
const { CODIGO_PREFIXO } = require('../marca.gerada');

/**
 * Modelo e regras puras do motor de pagamentos (Fase 11). Sem Firebase: testa-se à parte.
 *
 *   pagamentos/{uid}-{pedidoId}         o pagamento. O id é determinístico: repetir o pedido devolve o mesmo pagamento.
 *   pagamentosEventos/{sha256(evento)}  registo dos eventos do fornecedor já processados (idempotência do webhook). Só o servidor.
 *   utilizadores/{uid}/pagamentosDia/{AAAA-MM-DD}  contador anti-abuso do dia. Só o servidor.
 *   Storage: comprovativos/{pagamentoId}/{ficheiro}   comprovativos de transferência (o dono cria; só o servidor lê).
 *
 * ESTADOS (exactamente os do roadmap):
 *   PENDENTE   criado e por pagar (Express: aprovar na app do banco · Referência: pagar no ATM/Express · Transferência: transferir e
 *              enviar o comprovativo, que fica `comprovativo.estado = EM_ANALISE` até a equipa decidir)
 *   PAGO       o dinheiro chegou (confirmado pelo fornecedor ou, na transferência, pela equipa) e a origem foi aplicada
 *   RECUSADO   o fornecedor recusou (Express) ou a equipa rejeitou a transferência de vez
 *   EXPIRADO   passou `expiraEm` sem pagamento
 *   CANCELADO  o utilizador cancelou antes de pagar
 * O que a UI antiga chamava «EM_ANALISE» é `PENDENTE` + `comprovativo.estado === 'EM_ANALISE'` (ver `emAnalise`).
 *
 * PREÇO: o servidor decide SEMPRE (ver origens.js). Nenhum campo de valor enviado pelo telemóvel é lido.
 */
const ESTADO = { PENDENTE: 'PENDENTE', PAGO: 'PAGO', RECUSADO: 'RECUSADO', EXPIRADO: 'EXPIRADO', CANCELADO: 'CANCELADO' };
const ESTADOS = Object.values(ESTADO);
const ESTADOS_FINAIS = [ESTADO.PAGO, ESTADO.RECUSADO, ESTADO.EXPIRADO, ESTADO.CANCELADO];

const METODO = { EXPRESS: 'MULTICAIXA_EXPRESS', REFERENCIA: 'REFERENCIA', TRANSFERENCIA: 'TRANSFERENCIA' };
const METODOS = Object.values(METODO);

const ORIGEM = { SUBSCRICAO: 'SUBSCRICAO', EVENTO: 'EVENTO' };

const COMPROVATIVO = { EM_ANALISE: 'EM_ANALISE', APROVADO: 'APROVADO', REJEITADO: 'REJEITADO' };
const REEMBOLSO = { SOLICITADO: 'SOLICITADO', CONCLUIDO: 'CONCLUIDO', REJEITADO: 'REJEITADO' };

const MIN_MS = 60 * 1000;
const HORA_MS = 60 * MIN_MS;
const DIA_MS = 24 * HORA_MS;

const LIMITES = {
  /** Prazo de cada método, desde a criação. A transferência só conta até o comprovativo ser enviado. */
  VALIDADE_MS: { [METODO.EXPRESS]: 10 * MIN_MS, [METODO.REFERENCIA]: 3 * DIA_MS, [METODO.TRANSFERENCIA]: 3 * DIA_MS },
  /** Depois de a equipa rejeitar um comprovativo, o utilizador tem pelo menos este tempo para enviar outro. */
  GRACA_REJEICAO_MS: 24 * HORA_MS,
  MAX_COMPROVATIVOS: 3,
  /** Anti-abuso, por utilizador. */
  MAX_CRIADOS_POR_DIA: 10,
  MAX_PENDENTES: 3,
  /** `verificar` (botão «já paguei»): no mínimo este intervalo entre consultas ao fornecedor por pagamento. */
  INTERVALO_VERIFICACAO_MS: 3 * 1000,
  /** Reconciliação: só consulta pendentes com mais de X (o webhook costuma chegar primeiro). */
  RECONCILIAR_APOS_MS: 2 * MIN_MS,
  /** Um pagamento sem referência do fornecedor há mais de X nunca chegou a ser criado lá: cancela-se. */
  SEM_FORNECEDOR_APOS_MS: 5 * MIN_MS,
  LOTE: 200,
  /** Webhook: tolerância do carimbo de tempo, quando o fornecedor o envia. */
  TOLERANCIA_WEBHOOK_MS: 10 * MIN_MS,
  TENTATIVAS_ID: 6,
  /** Reembolso pedido pelo utilizador: dentro de N dias do pagamento (a equipa pode reembolsar a qualquer altura). */
  REEMBOLSO_JANELA_DIAS: 7,
  COMPROVATIVO_MAX_BYTES: 5 * 1024 * 1024,
  MOTIVO_MAX: 300,
};

const TIPOS_COMPROVATIVO = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

// ------------------------------------------------------------------------------- ids e validação
const PEDIDO_VALIDO = /^[A-Za-z0-9_-]{8,40}$/;
const pedidoValido = v => typeof v === 'string' && PEDIDO_VALIDO.test(v);
/** Começa por `{uid}-` (como actividades e resgates): sabe-se de quem é sem ler mais nada (regras do Storage). */
const idPagamento = (uid, pedidoId) => `${uid}-${pedidoId}`;
const idSimples = v => typeof v === 'string' && v.length >= 1 && v.length <= 160 && !/[/\s]/.test(v);

function exigirId(v, nome) {
  if (!idSimples(v)) throw new HttpsError('invalid-argument', `${nome}: inválido.`);
  return v;
}

/** Id do documento de um evento do fornecedor: hash (os ids do fornecedor podem ter `/` ou ser enormes). */
const idEvento = eventoId => crypto.createHash('sha256').update(String(eventoId)).digest('hex');

// ------------------------------------------------------------------------------- tempo
const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
};
/** Dia civil em Angola (UTC+1, sem horário de Verão). */
const diaDeAngola = ms => new Date(ms + HORA_MS).toISOString().slice(0, 10);

// ------------------------------------------------------------------------------- telefone
/** Só os 9 dígitos nacionais (aceita +244 / 00244 / espaços). Espelha src/utils/subscricao.js. */
function normalizarTelefone(texto) {
  let d = String(texto ?? '').replace(/\D/g, '');
  if (d.startsWith('00244')) d = d.slice(5);
  else if (d.startsWith('244') && d.length > 9) d = d.slice(3);
  return d;
}
const telefoneValido = texto => /^9\d{8}$/.test(normalizarTelefone(texto));

// ------------------------------------------------------------------------------- estados
const estadoFinal = estado => ESTADOS_FINAIS.includes(estado);
const emAnalise = p => p?.estado === ESTADO.PENDENTE && p?.comprovativo?.estado === COMPROVATIVO.EM_ANALISE;

/** Pagamento por pagar e fora de prazo (o job ainda não o marcou). Uma transferência em análise não expira: depende de nós. */
const expiradoPorPrazo = (p, agoraMs) => p?.estado === ESTADO.PENDENTE && !emAnalise(p) && emMs(p.expiraEm) != null && emMs(p.expiraEm) <= agoraMs;

/**
 * Pode o pagamento passar de `de` para `para`?
 * - PENDENTE -> qualquer estado final.
 * - EXPIRADO/CANCELADO/RECUSADO -> PAGO só com confirmação do fornecedor (o dinheiro entrou mesmo: «pagamento tardio»).
 * - PAGO é definitivo (reembolsa-se à parte, sem mudar o estado).
 */
function transicaoPermitida(de, para, { confirmadoPeloFornecedor = false } = {}) {
  if (de === para) return false;
  if (de === ESTADO.PENDENTE) return estadoFinal(para);
  if (para === ESTADO.PAGO && confirmadoPeloFornecedor) return [ESTADO.EXPIRADO, ESTADO.CANCELADO, ESTADO.RECUSADO].includes(de);
  return false;
}

const validadeDoMetodo = (metodo, agoraMs) => agoraMs + (LIMITES.VALIDADE_MS[metodo] ?? LIMITES.VALIDADE_MS[METODO.REFERENCIA]);

/** Descrição que o cliente escreve na transferência: `DEEKO-XXXXXX`, derivada do id (a equipa reconhece o pagamento por ela). */
function descricaoTransferencia(id) {
  const h = crypto.createHash('sha256').update(`deeko-transferencia:${id}`).digest();
  const alfabeto = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i += 1) s += alfabeto[h[i] % alfabeto.length];
  return `${CODIGO_PREFIXO}-${s}`;
}

// ------------------------------------------------------------------------------- reembolso
/** O utilizador ainda pode pedir reembolso (política: pago há ≤ 7 dias e sem pedido anterior)? Devolve null se sim, ou o motivo. */
function motivoSemReembolso(p, agoraMs) {
  if (!p || p.estado !== ESTADO.PAGO) return 'Só se reembolsam pagamentos já confirmados.';
  if (p.reembolso) return p.reembolso.estado === REEMBOLSO.CONCLUIDO ? 'Este pagamento já foi reembolsado.' : 'Já existe um pedido de reembolso para este pagamento.';
  const pagoEm = emMs(p.pagoEm);
  if (pagoEm == null || agoraMs - pagoEm > LIMITES.REEMBOLSO_JANELA_DIAS * DIA_MS) {
    return `O prazo para pedir reembolso (${LIMITES.REEMBOLSO_JANELA_DIAS} dias) terminou. Fala com o suporte.`;
  }
  return null;
}

// ------------------------------------------------------------------------------- webhook
/** Compara em tempo constante (evita descobrir a assinatura pelo tempo de resposta). */
function igualSeguro(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** HMAC-SHA256 (hex) do corpo CRU. A assinatura calcula-se sobre os bytes recebidos, nunca sobre o JSON re-serializado. */
const assinar = (corpo, segredo) => crypto.createHmac('sha256', segredo).update(corpo).digest('hex');

function assinaturaValida(corpoCru, assinaturaRecebida, segredo) {
  if (!segredo || typeof assinaturaRecebida !== 'string' || !assinaturaRecebida) return false;
  const recebida = assinaturaRecebida.trim().replace(/^sha256=/i, '').toLowerCase();
  return igualSeguro(assinar(corpoCru, segredo), recebida);
}

// ------------------------------------------------------------------------------- apresentação
const mascararTelefone = t => {
  const d = normalizarTelefone(t);
  return d.length === 9 ? `${d.slice(0, 3)} ••• ${d.slice(6)}` : null;
};

module.exports = {
  ESTADO, ESTADOS, ESTADOS_FINAIS, METODO, METODOS, ORIGEM, COMPROVATIVO, REEMBOLSO, LIMITES, TIPOS_COMPROVATIVO,
  MIN_MS, HORA_MS, DIA_MS,
  pedidoValido, idPagamento, idSimples, exigirId, idEvento,
  emMs, diaDeAngola, normalizarTelefone, telefoneValido,
  estadoFinal, emAnalise, expiradoPorPrazo, transicaoPermitida, validadeDoMetodo, descricaoTransferencia,
  motivoSemReembolso, igualSeguro, assinar, assinaturaValida, mascararTelefone,
};
