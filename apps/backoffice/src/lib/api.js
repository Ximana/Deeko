'use client';
import { httpsCallable } from 'firebase/functions';
import { firebase } from './firebase';
import { traduzirErro } from './erros';
import { FUNCOES_ACTIVAS } from './ambientes';

/**
 * Chamadas às Cloud Functions de administração (functions/admin/). É por aqui que TODA a escrita
 * passa: o servidor valida, escreve e audita. O painel nunca escreve no Firestore.
 */
async function chamar(nome, dados = {}, opcoes = undefined) {
  // Plano gratuito (NEXT_PUBLIC_BACKEND_MODO=spark): não há Functions publicadas. Falha logo com uma mensagem clara.
  if (!FUNCOES_ACTIVAS) throw traduzirErro({ code: 'functions/funcoes-desligadas' });
  try {
    const r = await httpsCallable(firebase().funcoes, nome, opcoes)(dados);
    return r.data;
  } catch (e) {
    throw traduzirErro(e);
  }
}

export const api = {
  eu: () => chamar('adminEu'),
  guardarEntidade: ({ tipo, id = null, dados, motivo = null }) => chamar('adminGuardarEntidade', { tipo, id, dados, motivo }),
  eliminarEntidade: ({ tipo, id, motivo }) => chamar('adminEliminarEntidade', { tipo, id, motivo }),
  reconstruirParticipacao: ({ desafioId, uid, motivo }) => chamar('adminReconstruirParticipacao', { desafioId, uid, motivo }),
  guardarRegras: ({ regras, motivo }) => chamar('adminGuardarRegras', { regras, motivo }),
  definirPapeis: ({ email, uid, papeis, motivo }) => chamar('adminDefinirPapeis', { email, uid, papeis, motivo }),
  listarEquipa: () => chamar('adminListarEquipa'),
  consultarUtilizadores: ({ termo = '', limite = 20 } = {}) => chamar('adminConsultarUtilizadores', { termo, limite }),
  detalheUtilizador: uid => chamar('adminDetalheUtilizador', { uid }),
  definirUtilizadorActivo: ({ uid, activo, motivo }) => chamar('adminDefinirUtilizadorActivo', { uid, activo, motivo }),
  ajustarPontos: ({ uid, pontos, motivo }) => chamar('adminAjustarPontos', { uid, pontos, motivo }),
  reavaliarActividade: ({ actividadeId, decisao, nota }) => chamar('reavaliarActividade', { actividadeId, decisao, nota }),
  moderarDenuncia: ({ denunciaId, decisao, nota }) => chamar('adminModerarDenuncia', { denunciaId, decisao, nota }),
  recalcularRanking: ({ periodo = null, motivo }) => chamar('adminRecalcularRanking', { periodo, motivo }),
  conferirRanking: ({ periodo, uid }) => chamar('adminConferirRanking', { periodo, uid }),
  // Fase 8: demora (até 9 minutos num envio a todos): a chamada tem timeout próprio.
  enviarComunicado: ({ motivo, ...pedido }) => chamar('adminEnviarComunicado', { ...pedido, motivo }, { timeout: 540000 }),
  // Fase 9: Matanga e eventos
  moderarMatanga: ({ matangaId, estado, motivo }) => chamar('adminModerarMatanga', { matangaId, estado, motivo }),
  cancelarEvento: ({ eventoId, motivo }) => chamar('adminCancelarEvento', { eventoId, motivo }),
  // Fase 10: Fezada - balcão do parceiro e gestão de resgates
  consultarResgate: ({ codigo }) => chamar('adminConsultarResgate', { codigo }),
  validarResgate: ({ codigo, metodo = 'CODIGO' }) => chamar('adminValidarResgate', { codigo, metodo }),
  balcaoRecentes: () => chamar('adminBalcaoRecentes'),
  cancelarResgate: ({ resgateId, motivo }) => chamar('adminCancelarResgate', { resgateId, motivo }),
  listarOperadores: ({ parceiroId }) => chamar('adminListarOperadores', { parceiroId }),
  definirOperador: ({ parceiroId, email, activo, motivo }) => chamar('adminDefinirOperador', { parceiroId, email, activo, motivo }),
  // Fase 11: pagamentos - comprovativos de transferência, reembolsos manuais e pagamentos a rever
  revisarComprovativo: ({ pagamentoId, decisao, motivo, valorRecebido = null }) => chamar('adminRevisarComprovativo', { pagamentoId, decisao, motivo, valorRecebido }),
  comprovativoUrl: ({ pagamentoId }) => chamar('adminComprovativoUrl', { pagamentoId }),
  decidirReembolso: ({ pagamentoId, decisao, motivo, referenciaBancaria = null }) => chamar('adminDecidirReembolso', { pagamentoId, decisao, motivo, referenciaBancaria }),
  marcarPagamentoRevisto: ({ pagamentoId, nota }) => chamar('adminMarcarPagamentoRevisto', { pagamentoId, nota }),
  reconciliarPagamento: ({ pagamentoId }) => chamar('adminReconciliarPagamento', { pagamentoId }),
  // Fase 13: eventos pagos - organizadores aprovados, comissão, repasses e reembolsos em lote (só administradores)
  definirOrganizador: ({ uid, activo, comissaoPct = null, banco, titular, iban, motivo }) => chamar('adminDefinirOrganizador', { uid, activo, comissaoPct, banco, titular, iban, motivo }),
  definirComissao: ({ comissaoPct, motivo }) => chamar('adminDefinirConfigEventosPagos', { comissaoPct, motivo }),
  liquidarRepasse: ({ eventoId, referenciaBancaria, motivo = null }) => chamar('adminLiquidarRepasse', { eventoId, referenciaBancaria, motivo }),
  recalcularRepasse: ({ eventoId, motivo }) => chamar('adminRecalcularRepasse', { eventoId, motivo }),
  concluirReembolsosEvento: ({ eventoId, referenciaBancaria, motivo }) => chamar('adminConcluirReembolsosEvento', { eventoId, referenciaBancaria, motivo }, { timeout: 540000 }),
  reprocessarCancelamentoEvento: ({ eventoId }) => chamar('adminReprocessarCancelamentoEvento', { eventoId }, { timeout: 540000 }),
  // Fase 12: subscrições - a equipa termina uma subscrição activa (não devolve dinheiro: reembolsos são em Pagamentos)
  cancelarSubscricao: ({ uid, motivo }) => chamar('adminCancelarSubscricao', { uid, motivo }),
  // Fase 14: convites (rever indicações suspeitas, pontos e limites) e índice de pesquisa (estado e reconstrução, só administradores)
  listarConvites: ({ estado = null, limite = 50 } = {}) => chamar('adminListarConvites', { estado, limite }),
  resumoConvites: () => chamar('adminResumoConvites'),
  decidirIndicacao: ({ convidadoId, decisao, motivo }) => chamar('adminDecidirIndicacao', { convidadoId, decisao, motivo }),
  definirConfigConvites: ({ config, motivo }) => chamar('adminDefinirConfigConvites', { ...config, motivo }),
  estadoPesquisa: () => chamar('adminEstadoPesquisa'),
  inspeccionarPesquisa: ({ tipo, id }) => chamar('adminInspeccionarPesquisa', { tipo, id }),
  reconstruirPesquisa: ({ tipo, fase, depoisDe = null, motivo = null }) => chamar('adminReconstruirPesquisa', { tipo, fase, depoisDe, motivo }, { timeout: 300000 }),
  auditarSaldo: ({ uid, corrigir = false }) => chamar('auditarSaldoUtilizador', { uid, corrigir }),
};
