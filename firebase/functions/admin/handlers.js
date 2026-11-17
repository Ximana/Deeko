'use strict';
const { obterPapeis } = require('./papeis');
const { serializar } = require('./servico');

/**
 * Funções chamáveis do back-office (Fase 5). Cada uma:
 *   1. confirma os papéis AO VIVO no Firebase Auth (não só o token);
 *   2. delega no serviço (que valida, escreve e audita);
 *   3. devolve JSON (datas em ISO).
 *
 * Nomes (região europe-west1, ver index.js):
 *   adminEu, adminReconstruirParticipacao, adminGuardarEntidade, adminEliminarEntidade, adminGuardarRegras, adminDefinirPapeis,
 *   adminListarEquipa, adminConsultarUtilizadores, adminDetalheUtilizador,
 *   adminDefinirUtilizadorActivo, adminAjustarPontos
 * (+ reavaliarActividade e auditarSaldoUtilizador, da Fase 4, que agora aceitam moderadores e auditam)
 */
function criarHandlersAdmin({ auth, servico, ambiente = process.env.GCLOUD_PROJECT ?? null }) {
  const com = fn => async request => {
    const ator = await obterPapeis(auth, request);
    return serializar(await fn(ator, request.data ?? {}));
  };

  return {
    adminEu: com(async ator => ({ uid: ator.uid, email: ator.email, papeis: ator.papeis, ambiente })),

    adminGuardarEntidade: com((ator, d) => servico.guardarEntidade({ ator, tipo: d.tipo, id: d.id ?? null, dados: d.dados, motivo: d.motivo })),
    adminEliminarEntidade: com((ator, d) => servico.eliminarEntidade({ ator, tipo: d.tipo, id: d.id, motivo: d.motivo })),
    adminReconstruirParticipacao: com((ator, d) => servico.reconstruirParticipacao({ ator, desafioId: d.desafioId, uid: d.uid, motivo: d.motivo })),
    adminGuardarRegras: com((ator, d) => servico.guardarRegrasPontuacao({ ator, regras: d.regras, motivo: d.motivo })),

    adminDefinirPapeis: com((ator, d) => servico.definirPapeis({ ator, uid: d.uid, email: d.email, papeis: d.papeis, motivo: d.motivo })),
    adminListarEquipa: com(ator => servico.listarEquipa({ ator })),

    adminConsultarUtilizadores: com((ator, d) => servico.consultarUtilizadores({ ator, termo: d.termo, limite: d.limite })),
    adminDetalheUtilizador: com((ator, d) => servico.detalheUtilizador({ ator, uid: d.uid })),
    adminDefinirUtilizadorActivo: com((ator, d) => servico.definirUtilizadorActivo({ ator, uid: d.uid, activo: d.activo, motivo: d.motivo })),
    adminAjustarPontos: com((ator, d) => servico.ajustarPontos({ ator, uid: d.uid, pontos: d.pontos, motivo: d.motivo })),
  };
}

module.exports = { criarHandlersAdmin };
