'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const V = require('../admin/validacao');

/**
 * Ligação entre os eventos do Firebase e o motor de pagamentos (Fase 11). Só depende do `HttpsError`.
 *
 * CHAMADAS DO UTILIZADOR (com App Check, como as restantes):
 *   criarPagamento({ origem, origemId, metodo, telefone?, pedidoId })   o preço NÃO se envia: o servidor decide (ignora `valor`/`preco`)
 *   cancelarPagamento({ pagamentoId })
 *   verificarPagamento({ pagamentoId })                                 «já paguei»: consulta o fornecedor (com limite de frequência)
 *   enviarComprovativoPagamento({ pagamentoId, numeroOperacao, ordenante?, ficheiro })   depois de carregar o ficheiro para o Storage
 *   pedirReembolsoPagamento({ pagamentoId, motivo })
 * BACK-OFFICE (papel `pagamentos` confirmado ao vivo; sem App Check; tudo auditado):
 *   adminRevisarComprovativo · adminComprovativoUrl · adminDecidirReembolso · adminMarcarPagamentoRevisto · adminReconciliarPagamento
 * HTTP: webhookPagamentos (o fornecedor chama; assinatura verificada)
 * AGENDADAS: expirarPagamentos · reconciliarPagamentos · TRIGGER: aoEliminarUtilizador
 */
function criarHandlersPagamentos({ servico, autorizar, auditar = (_b, efeito) => efeito(), log = console }) {
  const sessao = request => {
    const uid = request?.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    return uid;
  };
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});
  const idDe = r => (typeof dados(r).pagamentoId === 'string' ? dados(r).pagamentoId : null);

  const chamadas = {
    // Só se passam os campos conhecidos: um `valor` que a app mande nunca chega ao motor.
    criarPagamento: async r => {
      const d = dados(r);
      return servico.criar(sessao(r), { origem: d.origem, origemId: d.origemId, metodo: d.metodo, telefone: d.telefone, pedidoId: d.pedidoId });
    },
    cancelarPagamento: async r => servico.cancelar(sessao(r), dados(r).pagamentoId),
    verificarPagamento: async r => servico.verificar(sessao(r), dados(r).pagamentoId),
    enviarComprovativoPagamento: async r => {
      const d = dados(r);
      return servico.enviarComprovativo(sessao(r), { pagamentoId: d.pagamentoId, numeroOperacao: d.numeroOperacao, ordenante: d.ordenante, ficheiro: d.ficheiro });
    },
    pedirReembolsoPagamento: async r => servico.pedirReembolso(sessao(r), { pagamentoId: dados(r).pagamentoId, motivo: dados(r).motivo }),
  };

  const gestao = {
    adminRevisarComprovativo: async r => {
      const ator = await autorizar(r, 'pagamentos');
      const d = dados(r);
      return auditar({
        ator, accao: d.decisao === 'REJEITAR' ? 'PAGAMENTO_REJEITAR_COMPROVATIVO' : 'PAGAMENTO_APROVAR_COMPROVATIVO', entidadeTipo: 'pagamento', entidadeId: idDe(r),
        motivo: typeof d.motivo === 'string' ? d.motivo : null,
      }, () => servico.revisarComprovativo(ator, { pagamentoId: d.pagamentoId, decisao: d.decisao, motivo: d.motivo, valorRecebido: d.valorRecebido }));
    },
    // Ver um comprovativo é consultar um dado financeiro de um cliente: fica na auditoria.
    adminComprovativoUrl: async r => {
      const ator = await autorizar(r, 'pagamentos');
      return auditar({ ator, accao: 'PAGAMENTO_VER_COMPROVATIVO', entidadeTipo: 'pagamento', entidadeId: idDe(r), motivo: null }, () => servico.urlComprovativo(dados(r).pagamentoId));
    },
    adminDecidirReembolso: async r => {
      const ator = await autorizar(r, 'pagamentos');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: true });
      return auditar({
        ator, accao: d.decisao === 'REJEITAR' ? 'REEMBOLSO_REJEITAR' : 'REEMBOLSO_CONCLUIR', entidadeTipo: 'pagamento', entidadeId: idDe(r), motivo,
        extra: { referenciaBancaria: typeof d.referenciaBancaria === 'string' ? d.referenciaBancaria.slice(0, 60) : null },
      }, () => servico.decidirReembolso(ator, { pagamentoId: d.pagamentoId, decisao: d.decisao, motivo, referenciaBancaria: d.referenciaBancaria }));
    },
    adminMarcarPagamentoRevisto: async r => {
      const ator = await autorizar(r, 'pagamentos');
      return auditar({ ator, accao: 'PAGAMENTO_REVISTO', entidadeTipo: 'pagamento', entidadeId: idDe(r), motivo: typeof dados(r).nota === 'string' ? dados(r).nota : null },
        () => servico.marcarRevisto(ator, { pagamentoId: dados(r).pagamentoId, nota: dados(r).nota }));
    },
    adminReconciliarPagamento: async r => {
      const ator = await autorizar(r, 'pagamentos');
      return auditar({ ator, accao: 'PAGAMENTO_RECONCILIAR', entidadeTipo: 'pagamento', entidadeId: idDe(r), motivo: null }, () => servico.reconciliarPagamento(dados(r).pagamentoId));
    },
  };

  /**
   * Webhook do fornecedor. O corpo CRU (`rawBody`) é o que se assina: nunca o JSON já interpretado.
   * Só POST. Responde 200 também a duplicados e a pagamentos desconhecidos (para o fornecedor não insistir); 401 se a assinatura falha.
   */
  async function webhookPagamentos(req, res) {
    if (req.method !== 'POST') {
      res.status(405).json({ erro: 'Método não permitido.' });
      return;
    }
    try {
      const corpoCru = req.rawBody ?? Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));
      const r = await servico.processarWebhook({ corpoCru: Buffer.isBuffer(corpoCru) ? corpoCru.toString('utf8') : String(corpoCru), cabecalhos: req.headers ?? {} });
      res.status(r.http).json({ ok: r.http === 200, resultado: r.resultado });
    } catch (erro) {
      // Erro nosso: 500 faz o fornecedor repetir mais tarde (e tudo é idempotente).
      log.error?.('[pagamentos] webhook falhou', erro);
      res.status(500).json({ ok: false });
    }
  }

  const agendadas = {
    expirarPagamentos: async () => {
      const r = await servico.expirar();
      if (r.encontrados) log.info?.(`[pagamentos] expiração: ${r.encontrados} vencido(s), ${r.alterados} alterado(s), ${r.falhas} falha(s)`);
      return r;
    },
    reconciliarPagamentos: async () => {
      const r = await servico.reconciliar();
      if (r.encontrados) log.info?.(`[pagamentos] reconciliação: ${r.encontrados} pendente(s), ${r.alterados} resolvido(s), ${r.falhas} falha(s)`);
      return r;
    },
  };

  const triggers = {
    aoEliminarUtilizador: async event => {
      try {
        const r = await servico.anonimizarDoUtilizador(event.params.uid);
        log.info?.(`[pagamentos] conta ${event.params.uid} eliminada: ${r.anonimizados} pagamento(s) anonimizado(s)`);
        return r;
      } catch (erro) {
        log.error?.('[pagamentos] aoEliminarUtilizador falhou', erro);
        throw erro;
      }
    },
  };

  return { ...chamadas, ...gestao, webhookPagamentos, ...agendadas, ...triggers };
}

module.exports = { criarHandlersPagamentos };
