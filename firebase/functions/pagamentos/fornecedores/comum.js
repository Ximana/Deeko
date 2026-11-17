'use strict';
const M = require('../modelo');

/**
 * Contrato que todo o fornecedor de pagamentos cumpre (ver simulado.js e http.js). O resto do motor só conhece isto:
 *
 *   nome                                               identificador (guardado no pagamento)
 *   async criarExpress({ pagamentoId, valor, moeda, telefone, expiraEmMs, descricao })
 *        -> { referenciaFornecedor }                   pede a aprovação na app Multicaixa Express do cliente
 *   async criarReferencia({ pagamentoId, valor, moeda, expiraEmMs, descricao })
 *        -> { referenciaFornecedor, entidade, numero } referência Multicaixa (entidade + número); o prazo é o `expiraEm` nosso
 *   async consultar({ referenciaFornecedor, pagamento })
 *        -> { estado: PENDENTE|PAGO|RECUSADO|EXPIRADO, valor, moeda, motivo }
 *   async cancelar({ referenciaFornecedor })           melhor esforço (não lança)
 *   assinaturaValida(corpoCru, cabecalhos)  -> boolean  verifica a assinatura do webhook sobre os bytes recebidos
 *   lerEvento(corpoCru)
 *        -> { eventoId, pagamentoId?, referenciaFornecedor?, estado, valor, moeda, motivo, ocorridoEmMs? } | null (ilegível)
 *
 * Erros: `ErroFornecedor` com `definitivo = true` quando o fornecedor RECUSOU o pedido (dados inválidos: não adianta repetir)
 * e `false` quando não foi possível falar com ele (rede, 5xx, timeout: pode repetir-se).
 */
class ErroFornecedor extends Error {
  constructor(mensagem, { definitivo = false, causa = null } = {}) {
    super(mensagem);
    this.name = 'ErroFornecedor';
    this.definitivo = definitivo;
    if (causa) this.causa = causa;
  }
}

const ESTADOS_DO_FORNECEDOR = new Set(M.ESTADOS);
const estadoValido = e => ESTADOS_DO_FORNECEDOR.has(e);

/** Cabeçalho sem distinguir maiúsculas (o Express/Cloud Functions normalizam para minúsculas, mas nos testes não). */
function cabecalho(cabecalhos, nome) {
  if (!cabecalhos) return undefined;
  if (typeof cabecalhos.get === 'function') return cabecalhos.get(nome) ?? undefined;
  const chave = Object.keys(cabecalhos).find(k => k.toLowerCase() === nome.toLowerCase());
  const v = chave ? cabecalhos[chave] : undefined;
  return Array.isArray(v) ? v[0] : v;
}

/**
 * Verificação comum de webhooks assinados com HMAC-SHA256 (cabeçalho `x-assinatura`, opcionalmente `x-timestamp` em ms ou segundos).
 * Quando o carimbo existe entra na assinatura (`{timestamp}.{corpo}`) e tem de estar dentro da tolerância (repetição de capturas antigas).
 */
function verificarHmac(corpoCru, cabecalhos, segredo, agoraMs = Date.now()) {
  const assinatura = cabecalho(cabecalhos, 'x-assinatura');
  const ts = cabecalho(cabecalhos, 'x-timestamp');
  if (ts == null || ts === '') return M.assinaturaValida(corpoCru, assinatura, segredo);
  let ms = Number(ts);
  if (!Number.isFinite(ms)) return false;
  if (ms < 1e11) ms *= 1000; // segundos -> ms
  if (Math.abs(agoraMs - ms) > M.LIMITES.TOLERANCIA_WEBHOOK_MS) return false;
  return M.assinaturaValida(`${ts}.${corpoCru}`, assinatura, segredo);
}

/** Corpo cru (Buffer/string) -> objecto, ou null. */
function lerJson(corpoCru) {
  try {
    const v = JSON.parse(Buffer.isBuffer(corpoCru) ? corpoCru.toString('utf8') : String(corpoCru));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** Evento no formato do motor (usado pelo simulado e como ponto de partida do http). */
function eventoGenerico(b) {
  if (!b || typeof b !== 'object') return null;
  const estado = typeof b.estado === 'string' ? b.estado.toUpperCase() : null;
  const valor = Number(b.valor);
  if (typeof b.eventoId !== 'string' || !b.eventoId || !estadoValido(estado)) return null;
  if (typeof b.pagamentoId !== 'string' && typeof b.referenciaFornecedor !== 'string') return null;
  return {
    eventoId: b.eventoId,
    pagamentoId: typeof b.pagamentoId === 'string' ? b.pagamentoId : null,
    referenciaFornecedor: typeof b.referenciaFornecedor === 'string' ? b.referenciaFornecedor : null,
    estado,
    valor: Number.isFinite(valor) ? valor : null,
    moeda: typeof b.moeda === 'string' ? b.moeda.toUpperCase() : 'AOA',
    motivo: typeof b.motivo === 'string' ? b.motivo.slice(0, M.LIMITES.MOTIVO_MAX) : null,
    ocorridoEmMs: Number.isFinite(Number(b.ocorridoEmMs)) ? Number(b.ocorridoEmMs) : null,
  };
}

module.exports = { ErroFornecedor, estadoValido, cabecalho, verificarHmac, lerJson, eventoGenerico };
