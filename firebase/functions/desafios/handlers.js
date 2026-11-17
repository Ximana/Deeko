'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Ligação entre os eventos do Firebase e os serviços de desafios e conquistas (Fase 6).
 *
 *   participarDesafio      chamada do utilizador: entrar num desafio
 *   sincronizarDesafio     chamada do utilizador: recuperar o que faltar (e, nos desafios de equipa,
 *                          receber o bónus quando a meta da equipa foi atingida)
 *   aoActividadeAlterada   trigger: uma actividade foi validada / eliminada / reavaliada ->
 *                          actualiza desafios e conquistas
 *   aoEliminarUtilizador   trigger: conta apagada -> sai dos desafios e perde as conquistas
 */
function criarHandlersDesafios({ desafios, conquistas, log = console }) {
  function exigirSessao(request) {
    const uid = request?.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    return uid;
  }
  function exigirDesafioId(request) {
    const id = request?.data?.desafioId;
    if (typeof id !== 'string' || !id || id.length > 200 || id.includes('/')) throw new HttpsError('invalid-argument', 'desafioId inválido.');
    return id;
  }

  async function participarDesafio(request) {
    const uid = exigirSessao(request);
    return desafios.participar(uid, exigirDesafioId(request));
  }

  async function sincronizarDesafio(request) {
    const uid = exigirSessao(request);
    const desafioId = exigirDesafioId(request);
    const r = await desafios.sincronizar(uid, desafioId);
    // Concluir pode desbloquear conquistas (ex.: "1.º desafio").
    if (r.concluiuAgora) await conquistas.avaliar(uid);
    return { resultado: r.resultado, progresso: r.progresso ?? null, concluiuAgora: !!r.concluiuAgora, pontos: r.pontos ?? 0 };
  }

  async function aoActividadeAlterada(event) {
    const antes = event.data?.before?.data();
    const depois = event.data?.after?.data();
    if (!antes || !depois) return { resultado: 'IGNORADO' };
    if (!M.mudouParaDesafios(antes, depois)) return { resultado: 'IGNORADO' };
    const id = event.params.id;

    let erroDesafios = null;
    let resumo = { processados: [], concluidos: [] };
    try {
      resumo = await desafios.aoActividadeAlterada(id, depois);
    } catch (erro) {
      erroDesafios = erro;
    }
    // As conquistas avaliam-se SEMPRE (mesmo que um desafio tenha falhado): o que falhou repete-se.
    let medalhas = { novas: [] };
    if (depois.eliminada !== true) medalhas = await conquistas.avaliar(depois.utilizadorId, { actividade: { ...depois, id } });
    if (erroDesafios) throw erroDesafios; // o trigger repete; tudo é idempotente
    log.info?.(`[desafios] actividade ${id}: ${resumo.processados?.length ?? 0} desafio(s), ${resumo.concluidos?.length ?? 0} concluído(s), ${medalhas.novas.length} conquista(s)`);
    return { resultado: 'PROCESSADA', ...resumo, conquistas: medalhas.novas };
  }

  async function aoEliminarUtilizador(event) {
    const uid = event.params.uid;
    const [d, c] = [await desafios.apagarParticipacoesDoUtilizador(uid), await conquistas.apagarConquistasDoUtilizador(uid)];
    log.info?.(`[desafios] conta ${uid} eliminada: ${d.removidas} desafio(s), ${c.apagadas} conquista(s)`);
    return { ...d, ...c };
  }

  return { participarDesafio, sincronizarDesafio, aoActividadeAlterada, aoEliminarUtilizador };
}

module.exports = { criarHandlersDesafios };
