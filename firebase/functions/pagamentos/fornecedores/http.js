'use strict';
const M = require('../modelo');
const { ErroFornecedor, verificarHmac, lerJson, eventoGenerico } = require('./comum');

/**
 * Adaptador HTTP para o fornecedor REAL (D4 / trilho T1). O contrato com o fornecedor ainda não está assinado, por isso isto é um
 * ADAPTADOR GENÉRICO, pronto a mapear: tudo o que depende do desenho da API dele está em UM sítio — as funções `corpo*`, `ler*`,
 * `ESTADOS_DO_FORNECEDOR` e `lerEventoDoFornecedor` abaixo. Quando houver a documentação (e o ambiente de testes), ajustam-se
 * esses pontos; o resto do motor (estados, idempotência, expiração, reconciliação) não muda.
 *
 * Configuração (por ambiente; os segredos no Secret Manager):
 *   PAGAMENTOS_URL_BASE          https://api.fornecedor.ao/v1
 *   PAGAMENTOS_API_KEY           (segredo) chave enviada como `Authorization: Bearer …`
 *   PAGAMENTOS_WEBHOOK_SEGREDO   (segredo) HMAC-SHA256 do corpo do webhook, cabeçalho `x-assinatura`
 *   PAGAMENTOS_ENTIDADE          entidade Multicaixa, se o fornecedor não a devolver em cada referência
 *
 * Idempotência no fornecedor: enviamos o nosso `pagamentoId` como referência do comerciante e como `Idempotency-Key`; se o pedido
 * for repetido (timeout a meio), o fornecedor devolve o mesmo pedido em vez de criar outro.
 */
const TIMEOUT_MS = 15000;

/** Estados do fornecedor -> estados do motor. Ajustar aos valores reais. */
const ESTADOS_DO_FORNECEDOR = {
  PAID: M.ESTADO.PAGO, APPROVED: M.ESTADO.PAGO, SUCCESS: M.ESTADO.PAGO, COMPLETED: M.ESTADO.PAGO, PAGO: M.ESTADO.PAGO,
  REJECTED: M.ESTADO.RECUSADO, DECLINED: M.ESTADO.RECUSADO, FAILED: M.ESTADO.RECUSADO, DENIED: M.ESTADO.RECUSADO, RECUSADO: M.ESTADO.RECUSADO,
  EXPIRED: M.ESTADO.EXPIRADO, TIMEOUT: M.ESTADO.EXPIRADO, EXPIRADO: M.ESTADO.EXPIRADO,
  CANCELLED: M.ESTADO.CANCELADO, CANCELED: M.ESTADO.CANCELADO, CANCELADO: M.ESTADO.CANCELADO,
};
const estadoDoFornecedor = s => ESTADOS_DO_FORNECEDOR[String(s ?? '').toUpperCase()] ?? M.ESTADO.PENDENTE;

// --- corpos dos pedidos (ajustar ao contrato) --------------------------------------------------------------------------------
const corpoExpress = ({ pagamentoId, valor, moeda, telefone, expiraEmMs, descricao }) => ({
  merchantReference: pagamentoId, amount: valor, currency: moeda, phone: `244${telefone}`, description: descricao, expiresAt: new Date(expiraEmMs).toISOString(),
});
const corpoReferencia = ({ pagamentoId, valor, moeda, expiraEmMs, descricao }) => ({
  merchantReference: pagamentoId, amount: valor, currency: moeda, description: descricao, expiresAt: new Date(expiraEmMs).toISOString(),
});

// --- leitura das respostas (ajustar ao contrato) -----------------------------------------------------------------------------
const lerIdDoPedido = r => {
  const id = r?.id ?? r?.paymentId ?? r?.reference;
  if (id == null) throw new ErroFornecedor('Resposta do fornecedor sem identificador do pedido.');
  return String(id);
};
const lerReferencia = (r, entidadePadrao) => {
  const entidade = String(r?.entity ?? r?.entidade ?? entidadePadrao ?? '');
  const numero = String(r?.referenceNumber ?? r?.referencia ?? r?.number ?? '').replace(/\D/g, '');
  if (!entidade || !numero) throw new ErroFornecedor('Resposta do fornecedor sem entidade/referência.');
  return { entidade, numero };
};
const lerEstado = r => ({
  estado: estadoDoFornecedor(r?.status ?? r?.estado),
  valor: Number.isFinite(Number(r?.amount ?? r?.valor)) ? Number(r?.amount ?? r?.valor) : null,
  moeda: String(r?.currency ?? r?.moeda ?? 'AOA').toUpperCase(),
  motivo: typeof (r?.reason ?? r?.motivo) === 'string' ? String(r?.reason ?? r?.motivo).slice(0, M.LIMITES.MOTIVO_MAX) : null,
});

/** Webhook do fornecedor -> evento do motor (ajustar). Por omissão aceita o formato genérico do motor e o formato `{id,status,amount,merchantReference}`. */
function lerEventoDoFornecedor(corpoCru) {
  const b = lerJson(corpoCru);
  if (!b) return null;
  if (typeof b.eventoId === 'string') return eventoGenerico(b);
  if (b.id == null || b.status == null) return null;
  const valor = Number(b.amount);
  return {
    eventoId: String(b.eventId ?? b.id),
    pagamentoId: typeof b.merchantReference === 'string' ? b.merchantReference : null,
    referenciaFornecedor: String(b.paymentId ?? b.id),
    estado: estadoDoFornecedor(b.status),
    valor: Number.isFinite(valor) ? valor : null,
    moeda: String(b.currency ?? 'AOA').toUpperCase(),
    motivo: typeof b.reason === 'string' ? b.reason.slice(0, M.LIMITES.MOTIVO_MAX) : null,
    ocorridoEmMs: Number.isFinite(Date.parse(b.occurredAt)) ? Date.parse(b.occurredAt) : null,
  };
}

function criarFornecedorHttp({ urlBase, apiKey, segredoWebhook, entidade = null, fetchImpl = globalThis.fetch, agora = Date.now, timeoutMs = TIMEOUT_MS }) {
  if (!urlBase || !apiKey) throw new ErroFornecedor('Fornecedor de pagamentos mal configurado (PAGAMENTOS_URL_BASE / PAGAMENTOS_API_KEY).');
  const base = urlBase.replace(/\/+$/, '');

  async function pedir(metodo, caminho, corpo = null, idempotencia = null) {
    const controlo = new AbortController();
    const temporizador = setTimeout(() => controlo.abort(), timeoutMs);
    let resposta;
    try {
      resposta = await fetchImpl(`${base}${caminho}`, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
          ...(corpo ? { 'Content-Type': 'application/json' } : {}),
          ...(idempotencia ? { 'Idempotency-Key': idempotencia } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: controlo.signal,
      });
    } catch (causa) {
      throw new ErroFornecedor('Não foi possível contactar o fornecedor de pagamentos.', { definitivo: false, causa });
    } finally {
      clearTimeout(temporizador);
    }
    let json = null;
    try {
      json = await resposta.json();
    } catch {
      json = null;
    }
    if (resposta.ok) return json ?? {};
    // 4xx (excepto 408/429): o pedido é que está mal -> definitivo. O resto (5xx, 408, 429): tentar mais tarde.
    const definitivo = resposta.status >= 400 && resposta.status < 500 && ![408, 429].includes(resposta.status);
    throw new ErroFornecedor(String(json?.message ?? json?.mensagem ?? `O fornecedor respondeu ${resposta.status}.`).slice(0, 200), { definitivo });
  }

  return {
    nome: 'http',
    simulado: false,
    async criarExpress(p) {
      const r = await pedir('POST', '/express/pedidos', corpoExpress(p), p.pagamentoId);
      return { referenciaFornecedor: lerIdDoPedido(r) };
    },
    async criarReferencia(p) {
      const r = await pedir('POST', '/referencias', corpoReferencia(p), p.pagamentoId);
      return { referenciaFornecedor: lerIdDoPedido(r), ...lerReferencia(r, entidade) };
    },
    async consultar({ referenciaFornecedor }) {
      return lerEstado(await pedir('GET', `/pagamentos/${encodeURIComponent(referenciaFornecedor)}`));
    },
    async cancelar({ referenciaFornecedor }) {
      try {
        await pedir('POST', `/pagamentos/${encodeURIComponent(referenciaFornecedor)}/cancelar`, {});
      } catch {
        // melhor esforço: se o cliente pagar na mesma, o webhook chega como pagamento tardio
      }
    },
    assinaturaValida: (corpoCru, cabecalhos) => verificarHmac(corpoCru, cabecalhos, segredoWebhook, agora()),
    lerEvento: lerEventoDoFornecedor,
  };
}

module.exports = { criarFornecedorHttp, estadoDoFornecedor, ESTADOS_DO_FORNECEDOR };
