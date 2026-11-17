'use strict';
const M = require('./modelo');

/**
 * Limpeza da comunidade (Fase 9). Tudo idempotente: corre por trigger e pode repetir.
 *
 *  - `aoRemoverKamone`: sair, ser removido ou conta eliminada => a pessoa PERDE O ACESSO aos dados da Matanga:
 *    o documento de Kamone já se foi (as regras só deixam ler a lista de Kamones e os eventos só-para-Kamones a
 *    quem é Kamone) e aqui cancelam-se as inscrições nesses eventos (libertam-se as vagas) e o pedido pendente.
 *  - `aoApagarMatanga`: eventos só-para-Kamones cancelam-se; os restantes ficam independentes.
 *  - `apagarDadosDoUtilizador`: conta eliminada. O dono cede a posse (ao administrador mais antigo, senão ao Kamone
 *    mais antigo); sem mais ninguém, a Matanga é eliminada.
 */
function criarLimpezaComunidade({ db, matangas, eventos, log = console }) {
  async function aoRemoverKamone(matangaId, uid) {
    const r = await eventos.retirarInscricoesDoKamone(matangaId, uid);
    // Um pedido/convite que ficou pendurado (a pessoa saiu depois de ter sido convidada de novo) não conta.
    await db.doc(`matangas/${matangaId}/pedidos/${uid}`).delete().catch(() => {});
    return { resultado: 'LIMPO', ...r };
  }

  async function sucessor(matangaId, excluirUid) {
    for (const papel of [M.PAPEL.ADMIN, M.PAPEL.MEMBRO]) {
      const q = await db.collection(`matangas/${matangaId}/kamones`).where('papel', '==', papel).orderBy('desde', 'asc').limit(5).get();
      const k = q.docs.find(d => d.id !== excluirUid);
      if (k) return k.id;
    }
    return null;
  }

  async function apagarMatanga(matangaId) {
    return matangas.eliminar(null, matangaId, { autorizadoPor: 'sistema', aoApagar: id => eventos.tratarEventosDaMatanga(id) });
  }

  async function apagarDadosDoUtilizador(uid) {
    const resumo = { matangasEliminadas: 0, posseTransferida: 0, saidas: 0, pedidos: 0 };
    const kamones = await db.collectionGroup('kamones').where('uid', '==', uid).get();
    for (const k of kamones.docs) {
      const matangaId = k.data().matangaId ?? k.ref.parent.parent?.id;
      if (!matangaId) continue;
      try {
        if (k.data().papel === M.PAPEL.DONO) {
          const novo = await sucessor(matangaId, uid);
          if (novo) {
            await matangas.transferirPosse(uid, matangaId, novo);
            resumo.posseTransferida += 1;
          } else {
            await apagarMatanga(matangaId);
            resumo.matangasEliminadas += 1;
            continue;
          }
        }
        await matangas.sair(uid, matangaId);
        resumo.saidas += 1;
      } catch (erro) {
        log.error?.(`[comunidade] conta ${uid}: Matanga ${matangaId}`, erro?.message ?? erro);
        throw erro; // o trigger repete
      }
    }
    const pedidos = await db.collectionGroup('pedidos').where('uid', '==', uid).get();
    for (const p of pedidos.docs) {
      const matangaId = p.data().matangaId ?? p.ref.parent.parent?.id;
      if (matangaId) {
        await matangas.cancelarPedido(uid, matangaId);
        resumo.pedidos += 1;
      }
    }
    const ev = await eventos.limparDoUtilizador(uid);
    return { resultado: 'LIMPO', ...resumo, ...ev };
  }

  return { aoRemoverKamone, apagarMatanga, apagarDadosDoUtilizador };
}

module.exports = { criarLimpezaComunidade };
