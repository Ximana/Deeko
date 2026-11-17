'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Ligação entre os eventos do Firebase e os serviços sociais (Fase 7). Sem dependências do Firebase
 * além do `HttpsError`: testa-se com serviços reais sobre o Firestore em memória.
 *
 * CHAMADAS DO UTILIZADOR (com App Check, como as restantes):
 *   enviarPedidoAmizade, responderPedidoAmizade, cancelarPedidoAmizade, removerAmigo,
 *   seguirUtilizador, deixarDeSeguirUtilizador, bloquearUtilizador, desbloquearUtilizador, procurarPessoas,
 *   publicarActividade, publicarDica, partilharPublicacao, denunciar
 * ADMINISTRAÇÃO (papéis confirmados ao vivo + auditoria): adminModerarDenuncia, adminRecalcularRanking
 * TRIGGERS: ver index.js.
 */
function criarHandlersSocial({ amizades, publicacoes, denuncias, ranking, perfil, limpeza, autorizar, auditar = (_b, efeito) => efeito(), log = console }) {
  const sessao = request => {
    const uid = request?.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    return uid;
  };
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});

  // ----------------------------------------------------------------- chamadas
  const chamadas = {
    enviarPedidoAmizade: async r => amizades.enviarPedido(sessao(r), dados(r).uid),
    responderPedidoAmizade: async r => amizades.responderPedido(sessao(r), dados(r).uid, dados(r).aceitar === true),
    cancelarPedidoAmizade: async r => amizades.cancelarPedido(sessao(r), dados(r).uid),
    removerAmigo: async r => amizades.removerAmigo(sessao(r), dados(r).uid),
    seguirUtilizador: async r => amizades.seguir(sessao(r), dados(r).uid),
    deixarDeSeguirUtilizador: async r => amizades.deixarDeSeguir(sessao(r), dados(r).uid),
    bloquearUtilizador: async r => amizades.bloquear(sessao(r), dados(r).uid),
    desbloquearUtilizador: async r => amizades.desbloquear(sessao(r), dados(r).uid),
    procurarPessoas: async r => amizades.procurarPessoas(sessao(r), dados(r).termo),
    publicarActividade: async r => publicacoes.publicarActividade(sessao(r), dados(r)),
    publicarDica: async r => publicacoes.publicarDica(sessao(r), dados(r)),
    partilharPublicacao: async r => publicacoes.partilhar(sessao(r), dados(r)),
    denunciar: async r => denuncias.denunciar(sessao(r), dados(r)),
  };

  // ----------------------------------------------------------- administração
  async function adminModerarDenuncia(request) {
    const ator = await autorizar(request, 'moderacao');
    const { denunciaId, decisao, nota } = dados(request);
    return auditar({
      ator, accao: 'DENUNCIA_RESOLVER', entidadeTipo: 'denuncia', entidadeId: typeof denunciaId === 'string' ? denunciaId : null,
      motivo: typeof nota === 'string' ? nota.trim() : null, extra: { decisao: decisao ?? null },
    }, () => denuncias.moderar({ denunciaId, decisao, nota, porUid: ator.uid }));
  }

  async function adminRecalcularRanking(request) {
    const ator = await autorizar(request, 'ranking');
    const { periodo = null, motivo = 'Recalculado à mão' } = dados(request);
    if (periodo != null && !M.PERIODOS.includes(periodo)) throw new HttpsError('invalid-argument', `periodo tem de ser um de: ${M.PERIODOS.join(', ')}.`);
    return auditar({
      ator, accao: 'RANKING_RECALCULAR', entidadeTipo: 'ranking', entidadeId: periodo ?? 'todos', motivo: String(motivo).slice(0, 200),
    }, async () => ({ resumo: await ranking.calcularTodos(periodo ? [periodo] : M.PERIODOS) }));
  }

  async function adminConferirRanking(request) {
    const ator = await autorizar(request, 'ranking');
    const { periodo, uid } = dados(request);
    if (!M.PERIODOS.includes(periodo)) throw new HttpsError('invalid-argument', `periodo tem de ser um de: ${M.PERIODOS.join(', ')}.`);
    return auditar({
      ator, accao: 'RANKING_CONFERIR', entidadeTipo: 'ranking', entidadeId: `${periodo}/${typeof uid === 'string' ? uid : ''}`, motivo: 'Conferência do ranking com o livro de pontos',
    }, () => ranking.conferirUtilizador(periodo, M.exigirUid(uid)));
  }

  // ----------------------------------------------------------------- triggers
  const seguro = async (nome, fn) => {
    try {
      return await fn();
    } catch (erro) {
      log.error?.(`[social] ${nome} falhou`, erro);
      throw erro; // o trigger repete (tudo é idempotente)
    }
  };

  const triggers = {
    aoCriarPublicacao: event => seguro('aoCriarPublicacao', async () => {
      const r = await publicacoes.distribuir(event.params.id);
      const d = event.data?.data?.();
      if (d?.autorId) await publicacoes.recalcularNumPublicacoes(d.autorId);
      return r;
    }),

    aoAlterarPublicacao: event => seguro('aoAlterarPublicacao', async () => {
      const antes = event.data?.before?.data();
      const depois = event.data?.after?.data();
      if (!antes || !depois || antes.estado === depois.estado) return { resultado: 'IGNORADO' };
      const id = event.params.id;
      let r;
      if (antes.estado === M.ESTADO_PUBLICACAO.ACTIVA) r = await publicacoes.removerDosFeeds(id); // ocultada/removida
      else if (depois.estado === M.ESTADO_PUBLICACAO.ACTIVA) r = await publicacoes.distribuir(id); // moderador manteve
      await publicacoes.recalcularNumPublicacoes(depois.autorId);
      return r ?? { resultado: 'IGNORADO' };
    }),

    aoApagarPublicacao: event => seguro('aoApagarPublicacao', () => publicacoes.limparPublicacaoApagada(event.params.id, event.data?.data?.() ?? null)),

    aoAlterarInteraccao: event => seguro('aoAlterarInteraccao', () => publicacoes.recalcularContadores(event.params.id)),

    /** perfisPublicos: pesquisa, nome/foto nas publicações. */
    aoAlterarPerfilPublico: event => seguro('aoAlterarPerfilPublico', async () => {
      const antes = event.data?.before?.data();
      const depois = event.data?.after?.data();
      if (!depois) return { resultado: 'APAGADO' };
      const busca = await perfil.sincronizarBusca(event.params.uid, depois);
      if (antes && (antes.nome !== depois.nome || antes.avatarUrl !== depois.avatarUrl)) {
        await publicacoes.propagarPerfil(event.params.uid, depois);
      }
      return busca;
    }),

    /** utilizadores: espelha estatísticas, local, privacidade e suspensão no perfil público. */
    aoAlterarUtilizador: event => seguro('aoAlterarUtilizador', async () => {
      const antes = event.data?.before?.data();
      const depois = event.data?.after?.data();
      if (!depois) return { resultado: 'APAGADO' };
      const r = await perfil.espelharUtilizador(event.params.uid, antes, depois);
      if (r.ficouPrivado) {
        await publicacoes.restringirPublicacoes(event.params.uid);
        await amizades.removerSeguidores(event.params.uid);
      }
      return r;
    }),

    /** actividade validada, rejeitada ou eliminada: marcas, tempo activo e a publicação dela. */
    aoAlterarActividadeSocial: event => seguro('aoAlterarActividadeSocial', async () => {
      const antes = event.data?.before?.data();
      const depois = event.data?.after?.data();
      if (!antes || !depois) return { resultado: 'IGNORADO' };
      const eliminou = antes.eliminada !== true && depois.eliminada === true;
      const mudouValidacao = antes.estadoValidacao !== depois.estadoValidacao;
      if (!eliminou && !mudouValidacao) return { resultado: 'IGNORADO' };
      const uid = depois.utilizadorId;
      if (eliminou || (mudouValidacao && depois.estadoValidacao === 'SINALIZADA')) {
        // A publicação da actividade acompanha: eliminada ou considerada suspeita, sai do ar.
        await publicacoes.apagarDaActividade(event.params.id);
      }
      return perfil.recalcularActividades(uid);
    }),

    aoEliminarUtilizador: event => seguro('aoEliminarUtilizador', () => limpeza.apagarDadosSociais(event.params.uid)),

    actualizarRankings: () => seguro('actualizarRankings', () => ranking.calcularTodos(['semanal', 'mensal'])),
    actualizarRankingGeral: () => seguro('actualizarRankingGeral', () => ranking.calcularTodos(['geral'])),
  };

  return { ...chamadas, adminModerarDenuncia, adminRecalcularRanking, adminConferirRanking, ...triggers };
}

module.exports = { criarHandlersSocial };
