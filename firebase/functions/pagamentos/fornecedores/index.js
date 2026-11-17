'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const { criarFornecedorSimulado } = require('./simulado');
const { criarFornecedorHttp } = require('./http');

/**
 * Escolhe o fornecedor a partir da configuração do ambiente.
 *   PAGAMENTOS_FORNECEDOR  simulado (omissão) | http
 *   PAGAMENTOS_AMBIENTE    teste (omissão) | producao
 * O simulado NUNCA serve em produção: lá, sem fornecedor real configurado, não se criam pagamentos (falha clara em vez de
 * «pagamentos» que ninguém cobra).
 */
function escolherFornecedor(cfg, { agora = Date.now, fetchImpl = globalThis.fetch } = {}) {
  const nome = (cfg.fornecedor || 'simulado').toLowerCase();
  const producao = (cfg.ambiente || 'teste').toLowerCase() === 'producao';
  if (nome === 'simulado') {
    if (producao) throw new HttpsError('failed-precondition', 'Os pagamentos ainda não estão disponíveis.');
    return criarFornecedorSimulado({ segredoWebhook: cfg.segredoWebhook, agora });
  }
  if (nome === 'http') {
    try {
      return criarFornecedorHttp({ urlBase: cfg.urlBase, apiKey: cfg.apiKey, segredoWebhook: cfg.segredoWebhook, entidade: cfg.entidade, fetchImpl, agora });
    } catch {
      throw new HttpsError('failed-precondition', 'Os pagamentos ainda não estão disponíveis.');
    }
  }
  throw new HttpsError('failed-precondition', 'Os pagamentos ainda não estão disponíveis.');
}

module.exports = { escolherFornecedor };
