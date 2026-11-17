'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const V = require('../admin/validacao');

/**
 * Ligação entre o Firebase e o serviço dos eventos pagos (Fase 13). Só depende do `HttpsError`.
 *
 * Os participantes NÃO têm chamadas novas: inscrevem-se com `criarPagamento` (origem EVENTO) e cancelam/pedem reembolso com as
 * chamadas do motor de pagamentos; cancelar o evento é `cancelarEvento` (Fase 9).
 *
 * BACK-OFFICE (papel `eventosPagos` = administradores, confirmado ao vivo; sem App Check; tudo auditado):
 *   adminDefinirOrganizador · adminDefinirConfigEventosPagos · adminLiquidarRepasse · adminRecalcularRepasse
 *   adminConcluirReembolsosEvento · adminReprocessarCancelamentoEvento
 * TRIGGER: aoAlterarEvento (evento pago cancelado -> reembolsos)     AGENDADAS: varrerCancelamentos · gerarRepasses
 */
function criarHandlersEventosPagos({ servico, autorizar, auditar = (_b, efeito) => efeito(), log = console }) {
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});
  const texto = v => (typeof v === 'string' ? v : null);

  const admin = {
    adminDefinirOrganizador: async r => {
      const ator = await autorizar(r, 'eventosPagos');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: true });
      return auditar({
        ator, accao: 'ORGANIZADOR_DEFINIR', entidadeTipo: 'organizador', entidadeId: texto(d.uid), motivo, extra: { activo: d.activo === true },
      }, () => servico.definirOrganizador(ator, { uid: d.uid, activo: d.activo, comissaoPct: d.comissaoPct ?? null, banco: d.banco, titular: d.titular, iban: d.iban }));
    },
    adminDefinirConfigEventosPagos: async r => {
      const ator = await autorizar(r, 'eventosPagos');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: true });
      return auditar({ ator, accao: 'EVENTOS_PAGOS_CONFIGURAR', entidadeTipo: 'configuracao', entidadeId: 'eventosPagos', motivo }, () => servico.definirConfig(ator, { comissaoPct: d.comissaoPct }));
    },
    adminLiquidarRepasse: async r => {
      const ator = await autorizar(r, 'eventosPagos');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: false });
      return auditar({
        ator, accao: 'REPASSE_LIQUIDAR', entidadeTipo: 'repasse', entidadeId: texto(d.eventoId), motivo,
        extra: { referenciaBancaria: texto(d.referenciaBancaria)?.slice(0, 80) ?? null },
      }, () => servico.liquidarRepasse(ator, { eventoId: d.eventoId, referenciaBancaria: d.referenciaBancaria }));
    },
    adminRecalcularRepasse: async r => {
      const ator = await autorizar(r, 'eventosPagos');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: true });
      return auditar({ ator, accao: 'REPASSE_RECALCULAR', entidadeTipo: 'repasse', entidadeId: texto(d.eventoId), motivo }, () => servico.recalcularRepasse(d.eventoId));
    },
    adminConcluirReembolsosEvento: async r => {
      const ator = await autorizar(r, 'eventosPagos');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: true });
      const ref = texto(d.referenciaBancaria)?.trim() ?? '';
      if (ref.length < 4) throw new HttpsError('invalid-argument', 'Indica a referência da devolução (mínimo 4 caracteres).');
      return auditar({
        ator, accao: 'EVENTO_REEMBOLSOS_CONCLUIR', entidadeTipo: 'evento', entidadeId: texto(d.eventoId), motivo, extra: { referenciaBancaria: ref.slice(0, 60) },
      }, () => servico.concluirReembolsosDoEvento(ator, { eventoId: d.eventoId, referenciaBancaria: ref, motivo }));
    },
    adminReprocessarCancelamentoEvento: async r => {
      const ator = await autorizar(r, 'eventosPagos');
      const d = dados(r);
      return auditar({ ator, accao: 'EVENTO_REEMBOLSOS_REPROCESSAR', entidadeTipo: 'evento', entidadeId: texto(d.eventoId), motivo: null }, () => servico.tratarCancelamento(d.eventoId));
    },
  };

  const seguro = async (nome, fn) => {
    try {
      return await fn();
    } catch (erro) {
      log.error?.(`[eventospagos] ${nome} falhou`, erro);
      throw erro; // o trigger repete (tudo é idempotente)
    }
  };

  /** Só actua quando um evento PAGO passa a CANCELADO (a transacção do cancelamento já marcou `reembolsosPorTratar`). */
  const aoAlterarEvento = event => seguro('aoAlterarEvento', async () => {
    const antes = event.data?.before?.data?.();
    const depois = event.data?.after?.data?.();
    if (!depois || antes?.estado === 'CANCELADO' || depois.estado !== 'CANCELADO' || !(Number(depois.preco) > 0)) return null;
    return servico.tratarCancelamento(event.params.id);
  });

  return {
    ...admin,
    aoAlterarEvento,
    varrerCancelamentos: () => seguro('varrerCancelamentos', () => servico.varrerCancelamentos()),
    gerarRepasses: () => seguro('gerarRepasses', () => servico.gerarRepasses()),
  };
}

module.exports = { criarHandlersEventosPagos };
