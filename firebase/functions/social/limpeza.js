'use strict';
const M = require('./modelo');

/**
 * Conta eliminada: apaga TUDO o que o módulo social guarda dela (as sub-colecções e as relações não se
 * apagam sozinhas com o documento). Idempotente: pode repetir-se (o trigger tem `retry`).
 * Requisito de privacidade da Fase 15 (D11) antecipado aqui para o que a Fase 7 cria.
 */
function criarLimpeza({ db, amizades, publicacoes, bucket = null, log = console }) {
  async function apagarPaginas(consulta, aoApagar = null, tamanho = M.LIMITES.LOTE_ESCRITAS) {
    let total = 0;
    for (;;) {
      const pagina = await consulta.limit(tamanho).get();
      if (!pagina.docs.length) break;
      const lote = db.batch();
      pagina.docs.forEach(d => lote.delete(d.ref));
      await lote.commit();
      if (aoApagar) await aoApagar(pagina.docs);
      total += pagina.docs.length;
      if (pagina.docs.length < tamanho) break;
    }
    return total;
  }

  async function apagarDadosSociais(uid) {
    M.exigirUid(uid);
    const r = {};

    // 1. As publicações dele (e tudo o que pende delas: feeds, reacções, comentários, ficheiros).
    const ids = [];
    r.publicacoes = await apagarPaginas(db.collection('publicacoes').where('autorId', '==', uid), docs => {
      docs.forEach(d => ids.push([d.id, d.data()]));
    }, 100);
    for (const [id, dados] of ids) await publicacoes.limparPublicacaoApagada(id, dados);

    // 2. O que ele deixou nas publicações dos outros: comentários e kules (e os contadores deles).
    const afectadas = new Set();
    r.comentarios = await apagarPaginas(db.collectionGroup('comentarios').where('autorId', '==', uid), docs => docs.forEach(d => afectadas.add(d.ref.path.split('/')[1])));
    r.reaccoes = await apagarPaginas(db.collectionGroup('reaccoes').where('uid', '==', uid), docs => docs.forEach(d => afectadas.add(d.ref.path.split('/')[1])));
    for (const pubId of afectadas) await publicacoes.recalcularContadores(pubId);

    // 3. Relações (com os contadores dos outros em dia).
    const amigos = await db.collection('amizades').where('uid', '==', uid).get();
    for (const a of amigos.docs) await amizades.removerAmigo(uid, a.data().amigoId);
    const segue = await db.collection('seguidores').where('seguidorId', '==', uid).get();
    for (const s of segue.docs) await amizades.deixarDeSeguir(uid, s.data().seguidoId);
    const seguidores = await db.collection('seguidores').where('seguidoId', '==', uid).get();
    for (const s of seguidores.docs) await amizades.deixarDeSeguir(s.data().seguidorId, uid);
    r.pedidos = (await apagarPaginas(db.collection('pedidosAmizade').where('de', '==', uid))) + (await apagarPaginas(db.collection('pedidosAmizade').where('para', '==', uid)));
    r.bloqueios = (await apagarPaginas(db.collection('bloqueios').where('bloqueadorId', '==', uid))) + (await apagarPaginas(db.collection('bloqueios').where('bloqueadoId', '==', uid)));

    // 4. Dados só dele.
    r.feed = await apagarPaginas(db.collection(`feeds/${uid}/itens`));
    r.guardadas = await apagarPaginas(db.collection(`utilizadores/${uid}/guardadas`));
    r.ocultas = await apagarPaginas(db.collection(`utilizadores/${uid}/ocultas`));
    await Promise.all(M.PERIODOS.map(p => db.doc(`rankings/${p}/posicoes/${uid}`).delete()));
    await db.doc(`perfisPublicos/${uid}`).delete();
    // Fotos de perfil no Cloudinary (a app também as apaga; isto cobre contas eliminadas por outra via).
    if (bucket) await bucket.deleteFiles({ prefix: `avatares/${uid}/` }).catch(erro => log.warn?.(`[social] avatares de ${uid}: ${erro?.message ?? erro}`));

    log.info?.(`[social] conta ${uid} eliminada:`, JSON.stringify(r));
    return r;
  }

  return { apagarDadosSociais, apagarPaginas };
}

module.exports = { criarLimpeza };
