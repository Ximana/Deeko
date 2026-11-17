'use strict';
const crypto = require('node:crypto');
const M = require('../modelo');
const { verificarHmac, lerJson, eventoGenerico } = require('./comum');

/**
 * Fornecedor SIMULADO: o «ambiente de testes» do motor enquanto o contrato T1 (D4) não está assinado, e o que os testes e os
 * emuladores usam. NUNCA se aceita em produção (ver index.js). Sem estado: o resultado deriva do tempo e do número de telefone,
 * que vão dentro da referência do fornecedor (`SIM.<E|R>.<criadoEmMs>.<últimos2>`).
 *
 * Números de teste (Multicaixa Express) — os mesmos de src/utils/subscricaoSimulada.js:
 *   termina em 00   recusado (saldo insuficiente / PIN errado)
 *   termina em 99   o cliente nunca aprova: o pagamento expira
 *   qualquer outro  aprovado ao fim de ~6 s
 * Referência: «paga» ~20 s depois de criada. Transferência: não passa pelo fornecedor (revisão manual no back-office).
 */
const ESPERA = { EXPRESS_MS: 6000, REFERENCIA_MS: 20000 };
const ENTIDADE_TESTE = '99999';

const numeroDeReferencia = pagamentoId => {
  const h = crypto.createHash('sha256').update(`sim-ref:${pagamentoId}`).digest();
  let n = '';
  for (let i = 0; i < 9; i += 1) n += String(h[i] % 10);
  return n;
};

function criarFornecedorSimulado({ segredoWebhook, agora = Date.now }) {
  const nome = 'simulado';

  async function criarExpress({ telefone }) {
    const final = M.normalizarTelefone(telefone).slice(-2);
    return { referenciaFornecedor: `SIM.E.${agora()}.${final}` };
  }

  async function criarReferencia({ pagamentoId }) {
    return { referenciaFornecedor: `SIM.R.${agora()}.${pagamentoId.length}`, entidade: ENTIDADE_TESTE, numero: numeroDeReferencia(pagamentoId) };
  }

  async function consultar({ referenciaFornecedor, pagamento }) {
    const [, tipo, criadoMs, sufixo] = String(referenciaFornecedor ?? '').split('.');
    const decorrido = agora() - Number(criadoMs);
    const base = { valor: pagamento?.valor ?? null, moeda: 'AOA', motivo: null };
    if (tipo === 'E') {
      if (sufixo === '99') return { ...base, estado: M.ESTADO.PENDENTE };
      if (decorrido < ESPERA.EXPRESS_MS) return { ...base, estado: M.ESTADO.PENDENTE };
      return sufixo === '00'
        ? { ...base, estado: M.ESTADO.RECUSADO, motivo: 'Pagamento recusado no Multicaixa Express (simulação).' }
        : { ...base, estado: M.ESTADO.PAGO };
    }
    if (tipo === 'R') return { ...base, estado: decorrido >= ESPERA.REFERENCIA_MS ? M.ESTADO.PAGO : M.ESTADO.PENDENTE };
    return { ...base, estado: M.ESTADO.PENDENTE };
  }

  return {
    nome,
    simulado: true,
    criarExpress,
    criarReferencia,
    consultar,
    cancelar: async () => {},
    assinaturaValida: (corpoCru, cabecalhos) => verificarHmac(corpoCru, cabecalhos, segredoWebhook, agora()),
    lerEvento: corpoCru => eventoGenerico(lerJson(corpoCru)),
  };
}

/**
 * Constrói um webhook válido (corpo + cabeçalhos) tal como o fornecedor o enviaria. Serve os testes e o script
 * `functions/scripts/enviarWebhookTeste.js` (para experimentar nos emuladores).
 */
function montarWebhook(evento, segredo, { agoraMs = Date.now(), comCarimbo = false } = {}) {
  const corpo = JSON.stringify(evento);
  if (!comCarimbo) return { corpo, cabecalhos: { 'content-type': 'application/json', 'x-assinatura': M.assinar(corpo, segredo) } };
  const ts = String(agoraMs);
  return { corpo, cabecalhos: { 'content-type': 'application/json', 'x-timestamp': ts, 'x-assinatura': M.assinar(`${ts}.${corpo}`, segredo) } };
}

module.exports = { criarFornecedorSimulado, montarWebhook, ESPERA, ENTIDADE_TESTE, numeroDeReferencia };
