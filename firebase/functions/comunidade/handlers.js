'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Ligação entre os eventos do Firebase e os serviços da comunidade (Fase 9). Só depende do `HttpsError`.
 *
 * CHAMADAS DO UTILIZADOR (com App Check, como as restantes):
 *   Matanga  criarMatanga, editarMatanga, entrarMatanga, entrarMatangaPorCodigo, sairMatanga, cancelarPedidoMatanga,
 *            convidarKamone, responderConviteMatanga, responderPedidoMatanga, removerKamone, definirPapelKamone,
 *            transferirPosseMatanga, renovarCodigoMatanga, eliminarMatanga
 *   Eventos  criarEvento, editarEvento, cancelarEvento, inscreverEvento, cancelarInscricaoEvento, decidirInscricaoEvento,
 *            confirmarPresencaEvento, marcarPresencaEvento, renovarCodigoPresencaEvento
 * ADMINISTRAÇÃO (papel confirmado ao vivo + auditoria): adminModerarMatanga, adminCancelarEvento
 * TRIGGERS: aoRemoverKamone, aoEliminarUtilizador (ver index.js)
 */
function criarHandlersComunidade({ matangas, eventos, limpeza, autorizar, auditar = (_b, efeito) => efeito(), log = console }) {
  const sessao = request => {
    const uid = request?.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    return uid;
  };
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});

  const chamadas = {
    criarMatanga: async r => matangas.criar(sessao(r), dados(r)),
    editarMatanga: async r => { const { matangaId, ...resto } = dados(r); return matangas.editar(sessao(r), matangaId, resto); },
    entrarMatanga: async r => matangas.entrar(sessao(r), dados(r).matangaId),
    entrarMatangaPorCodigo: async r => matangas.entrarPorCodigo(sessao(r), dados(r).codigo),
    sairMatanga: async r => matangas.sair(sessao(r), dados(r).matangaId),
    cancelarPedidoMatanga: async r => matangas.cancelarPedido(sessao(r), dados(r).matangaId),
    convidarKamone: async r => matangas.convidar(sessao(r), dados(r).matangaId, dados(r).uid),
    responderConviteMatanga: async r => matangas.responderConvite(sessao(r), dados(r).matangaId, dados(r).aceitar === true),
    responderPedidoMatanga: async r => matangas.responderPedido(sessao(r), dados(r).matangaId, dados(r).uid, dados(r).aceitar === true),
    removerKamone: async r => matangas.remover(sessao(r), dados(r).matangaId, dados(r).uid),
    definirPapelKamone: async r => matangas.definirPapel(sessao(r), dados(r).matangaId, dados(r).uid, dados(r).papel),
    transferirPosseMatanga: async r => matangas.transferirPosse(sessao(r), dados(r).matangaId, dados(r).uid),
    renovarCodigoMatanga: async r => matangas.renovarCodigo(sessao(r), dados(r).matangaId),
    eliminarMatanga: async r => {
      const uid = sessao(r);
      return matangas.eliminar(uid, dados(r).matangaId, { aoApagar: id => eventos.tratarEventosDaMatanga(id) });
    },

    criarEvento: async r => eventos.criar(sessao(r), dados(r)),
    editarEvento: async r => { const { eventoId, ...resto } = dados(r); return eventos.editar(sessao(r), eventoId, resto); },
    cancelarEvento: async r => eventos.cancelar(sessao(r), dados(r).eventoId, { motivo: dados(r).motivo ?? null }),
    inscreverEvento: async r => eventos.inscrever(sessao(r), dados(r).eventoId),
    cancelarInscricaoEvento: async r => eventos.cancelarInscricao(sessao(r), dados(r).eventoId),
    decidirInscricaoEvento: async r => eventos.decidirInscricao(sessao(r), dados(r).eventoId, dados(r).uid, dados(r).aceitar === true),
    confirmarPresencaEvento: async r => {
      const { eventoId, metodo, codigo, latitude, longitude, precisao, timestampMs } = dados(r);
      return eventos.confirmarPresenca(sessao(r), eventoId, { metodo, codigo, latitude, longitude, precisao, timestampMs });
    },
    marcarPresencaEvento: async r => eventos.marcarPresenca(sessao(r), dados(r).eventoId, dados(r).uid),
    renovarCodigoPresencaEvento: async r => eventos.renovarCodigoPresenca(sessao(r), dados(r).eventoId),
  };

  // ----------------------------------------------------------- administração
  async function adminModerarMatanga(request) {
    const ator = await autorizar(request, 'moderacao');
    const { matangaId, estado, motivo } = dados(request);
    const nota = M.textoLimpo(motivo, { max: 300, nome: 'motivo', obrigatorio: true });
    if (nota.length < 5) throw new HttpsError('invalid-argument', 'O motivo tem de ter pelo menos 5 caracteres.');
    return auditar({
      ator, accao: 'MATANGA_MODERAR', entidadeTipo: 'matanga', entidadeId: typeof matangaId === 'string' ? matangaId : null, motivo: nota, extra: { estado: estado ?? null },
    }, () => matangas.moderar(matangaId, estado));
  }

  async function adminCancelarEvento(request) {
    const ator = await autorizar(request, 'moderacao');
    const { eventoId, motivo } = dados(request);
    const nota = M.textoLimpo(motivo, { max: 200, nome: 'motivo', obrigatorio: true });
    if (nota.length < 5) throw new HttpsError('invalid-argument', 'O motivo tem de ter pelo menos 5 caracteres.');
    return auditar({
      ator, accao: 'EVENTO_CANCELAR', entidadeTipo: 'evento', entidadeId: typeof eventoId === 'string' ? eventoId : null, motivo: nota,
    }, () => eventos.cancelar(null, eventoId, { motivo: nota, autorizadoPor: ator.uid }));
  }

  // ----------------------------------------------------------------- triggers
  const seguro = async (nome, fn) => {
    try {
      return await fn();
    } catch (erro) {
      log.error?.(`[comunidade] ${nome} falhou`, erro);
      throw erro; // o trigger repete (tudo é idempotente)
    }
  };

  const triggers = {
    aoRemoverKamone: event => seguro('aoRemoverKamone', () => limpeza.aoRemoverKamone(event.params.id, event.params.uid)),
    aoEliminarUtilizador: event => seguro('aoEliminarUtilizador', () => limpeza.apagarDadosDoUtilizador(event.params.uid)),
  };

  return { ...chamadas, adminModerarMatanga, adminCancelarEvento, ...triggers };
}

module.exports = { criarHandlersComunidade };
