'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const V = require('../admin/validacao');
const M = require('./modelo');

/**
 * Ligação entre o Firebase e o serviço da pesquisa global (Fase 14). Só depende do `HttpsError`.
 *
 * CHAMADA DO UTILIZADOR (com App Check):
 *   pesquisar  { consulta, categoria }  -> só o que ESTA pessoa pode ver (bloqueios, privacidade); ver servico.js
 * BACK-OFFICE (papel `pesquisa` = administradores, ao vivo; sem App Check; auditado):
 *   adminEstadoPesquisa · adminInspeccionarPesquisa · adminReconstruirPesquisa (lote a lote)
 * TRIGGERS: `sincronizarDe(tipo)` por colecção de origem (ver index.js).
 */
function criarHandlersPesquisa({ servico, autorizar, auditar = (_b, efeito) => efeito(), log = console }) {
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});
  const texto = v => (typeof v === 'string' ? v : null);

  const chamadas = {
    pesquisar: async r => {
      const uid = r?.auth?.uid;
      if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
      return servico.pesquisar(uid, { consulta: dados(r).consulta, categoria: dados(r).categoria });
    },
  };

  const admin = {
    adminEstadoPesquisa: async r => {
      await autorizar(r, 'pesquisa');
      return servico.estado();
    },
    adminInspeccionarPesquisa: async r => {
      await autorizar(r, 'pesquisa');
      const d = dados(r);
      return servico.inspeccionar(texto(d.tipo), texto(d.id));
    },
    adminReconstruirPesquisa: async r => {
      const ator = await autorizar(r, 'pesquisa');
      const d = dados(r);
      const motivo = V.motivo(d.motivo, { obrigatorio: false });
      const tipo = texto(d.tipo);
      if (!M.TIPOS.includes(tipo)) throw new HttpsError('invalid-argument', 'Tipo inválido.');
      // Só o primeiro lote de cada fase fica na auditoria: os seguintes são a mesma operação (o back-office chama até `proximo` ser nulo).
      const primeiro = !texto(d.depoisDe);
      const efeito = () => servico.reconstruir(tipo, { fase: texto(d.fase) ?? 'ORIGEM', depoisDe: texto(d.depoisDe), limite: d.limite });
      if (!primeiro) return efeito();
      return auditar({ ator, accao: 'PESQUISA_RECONSTRUIR', entidadeTipo: 'indice', entidadeId: tipo, motivo, extra: { fase: texto(d.fase) ?? 'ORIGEM' } }, efeito);
    },
  };

  /** Fábrica de gatilhos: `perfisPublicos/{id}`, `publicacoes/{id}`... -> volta a ler a origem e põe o índice igual. */
  const sincronizarDe = tipo => async event => {
    try {
      return await servico.sincronizar(tipo, event.params.id);
    } catch (erro) {
      log.error?.(`[pesquisa] sincronizar ${tipo}/${event.params?.id} falhou`, erro);
      throw erro; // o gatilho repete (idempotente)
    }
  };

  return { ...chamadas, ...admin, sincronizarDe };
}

module.exports = { criarHandlersPesquisa };
