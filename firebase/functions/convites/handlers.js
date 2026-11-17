'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const V = require('../admin/validacao');

/**
 * Ligação entre o Firebase e o serviço dos convites (Fase 14). Só depende do `HttpsError`.
 *
 * CHAMADAS DO UTILIZADOR (com App Check):
 *   obterConvite           o meu código, link, regras da recompensa, indicações e se ainda posso usar um código
 *   aplicarCodigoConvite   { codigo } depois do registo (a app chama-o sozinha; também há «Tenho um código»)
 * BACK-OFFICE (papéis ao vivo; sem App Check; tudo auditado):
 *   adminListarConvites · adminResumoConvites (papel `convites`: administrador ou moderador)
 *   adminDecidirIndicacao                       (papel `convites`) aprovar paga os dois; recusar fecha
 *   adminDefinirConfigConvites                  (papel `convitesConfig`: só administrador) pontos e limites
 * TRIGGERS/AGENDADAS: aoActualizarActividade (1.ª actividade válida do convidado) · varrer · aoEliminarUtilizador
 */
function criarHandlersConvites({ servico, autorizar, auditar = (_b, efeito) => efeito(), log = console }) {
  const sessao = request => {
    const uid = request?.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    return uid;
  };
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});
  const texto = v => (typeof v === 'string' ? v : null);

  const chamadas = {
    obterConvite: async r => servico.estado(sessao(r)),
    aplicarCodigoConvite: async r => servico.aplicarCodigo(sessao(r), dados(r).codigo),
  };

  const admin = {
    adminListarConvites: async r => {
      await autorizar(r, 'convites');
      const d = dados(r);
      return servico.listar({ estado: texto(d.estado), limite: d.limite });
    },
    adminResumoConvites: async r => {
      await autorizar(r, 'convites');
      return servico.resumoAdmin();
    },
    adminDecidirIndicacao: async r => {
      const ator = await autorizar(r, 'convites');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: true });
      return auditar({
        ator, accao: 'CONVITE_DECIDIR', entidadeTipo: 'indicacao', entidadeId: texto(d.convidadoId), motivo, extra: { decisao: texto(d.decisao) },
      }, () => servico.decidir(ator, { convidadoId: d.convidadoId, decisao: d.decisao, motivo }));
    },
    adminDefinirConfigConvites: async r => {
      const ator = await autorizar(r, 'convitesConfig');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: true });
      const { motivo: _m, ...config } = d;
      return auditar({
        ator, accao: 'CONVITES_CONFIGURAR', entidadeTipo: 'configuracao', entidadeId: 'convites', motivo,
        extra: { pontosConvidante: config.pontosConvidante ?? null, pontosConvidado: config.pontosConvidado ?? null, activo: config.activo ?? null },
      }, () => servico.definirConfig(ator, config));
    },
  };

  const seguro = async (nome, fn) => {
    try {
      return await fn();
    } catch (erro) {
      log.error?.(`[convites] ${nome} falhou`, erro);
      throw erro; // o trigger repete (tudo é idempotente)
    }
  };

  /** actividades/{id}: passou a VALIDA (validada pelo servidor ou aprovada pela equipa). */
  const aoActualizarActividade = event => seguro('aoActualizarActividade', async () => {
    const antes = event.data?.before?.data?.();
    const depois = event.data?.after?.data?.();
    if (!depois || depois.estadoValidacao !== 'VALIDA' || antes?.estadoValidacao === 'VALIDA' || !depois.utilizadorId) return null;
    return servico.processarActividade(depois.utilizadorId, event.params.id);
  });

  const varrer = () => seguro('varrer', () => servico.varrer());
  const aoEliminarUtilizador = event => seguro('aoEliminarUtilizador', () => servico.apagarDadosDoUtilizador(event.params.uid));

  return { ...chamadas, ...admin, aoActualizarActividade, varrer, aoEliminarUtilizador };
}

module.exports = { criarHandlersConvites };
