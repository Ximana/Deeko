'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Denúncias e fila de moderação (Fase 7, passo 7 - D7, exigido pelas lojas; Fase 9: também Matangas).
 *
 *  - Uma pessoa denuncia o mesmo alvo UMA vez (o id é `{denunciante}_{tipo}_{alvo}`).
 *  - A denúncia guarda uma CÓPIA do conteúdo (texto, ficheiros): se o autor apagar a publicação, o
 *    moderador continua a ver o que foi denunciado.
 *  - Ocultação automática: com `LIMIAR_OCULTACAO_AUTOMATICA` denunciantes diferentes, o conteúdo sai do ar
 *    (EM_REVISAO) até um moderador decidir. Quem decide resolve TODAS as denúncias pendentes do mesmo alvo.
 *  - Só se denuncia o que se consegue ver (ou um utilizador). Não existe denunciar o próprio conteúdo.
 * Quem decide é a Function de back-office `adminModerarDenuncia` (papel moderador/admin, com auditoria).
 */
function criarServicoDenuncias({ db, agora = Date.now, log = console }) {
  const refPub = id => db.doc(`publicacoes/${id}`);
  const refCom = (pubId, cid) => db.doc(`publicacoes/${pubId}/comentarios/${cid}`);
  const refMatanga = id => db.doc(`matangas/${id}`);

  const pendentesDoAlvo = (alvoTipo, alvoId) =>
    db.collection('denuncias').where('alvoTipo', '==', alvoTipo).where('alvoId', '==', alvoId).where('estado', '==', M.ESTADO_DENUNCIA.PENDENTE);

  /** O denunciante pode ver esta publicação? (mesma regra da leitura) */
  async function podeVer(uid, pub) {
    if (pub.autorId === uid) return true;
    const [bloq1, bloq2] = await Promise.all([db.doc(`bloqueios/${M.idBloqueio(uid, pub.autorId)}`).get(), db.doc(`bloqueios/${M.idBloqueio(pub.autorId, uid)}`).get()]);
    if (bloq1.exists || bloq2.exists) return false;
    if (pub.visibilidade === M.VISIBILIDADE.PUBLICA) return true;
    return (await db.doc(`amizades/${M.idAmizade(uid, pub.autorId)}`).get()).exists;
  }

  async function denunciar(uid, { alvoTipo, alvoId, publicacaoId = null, comentarioId = null, motivo, detalhe = null } = {}) {
    M.exigirUid(uid);
    if (!Object.values(M.ALVO_DENUNCIA).includes(alvoTipo)) throw new HttpsError('invalid-argument', 'alvoTipo inválido.');
    if (!Object.keys(M.MOTIVOS_DENUNCIA).includes(motivo)) throw new HttpsError('invalid-argument', 'motivo inválido.');
    const detalheLimpo = M.textoLimpo(detalhe, { max: M.LIMITES.MAX_DETALHE_DENUNCIA, nome: 'detalhe' });
    if (motivo === 'OUTRO' && (detalheLimpo ?? '').length < 5) throw new HttpsError('invalid-argument', 'Descreve o motivo (mínimo 5 caracteres).');

    let alvoChave;
    let alvoUtilizadorId;
    let copia;
    if (alvoTipo === M.ALVO_DENUNCIA.PUBLICACAO) {
      M.exigirUid(alvoId, 'alvoId');
      const s = await refPub(alvoId).get();
      const p = s.exists ? s.data() : null;
      if (!p || p.estado === M.ESTADO_PUBLICACAO.REMOVIDA || !(await podeVer(uid, p))) throw new HttpsError('not-found', 'Esta publicação não está disponível.');
      if (p.autorId === uid) throw new HttpsError('failed-precondition', 'Não podes denunciar o teu próprio conteúdo.');
      alvoChave = alvoId;
      alvoUtilizadorId = p.autorId;
      copia = {
        texto: p.texto ?? null, tipoPublicacao: p.tipo, titulo: p.titulo ?? null, distanciaKm: p.distanciaKm ?? null,
        midia: (p.midia ?? []).map(m => ({ tipo: m.tipo, url: m.url })), autorNome: p.autor?.nome ?? null,
      };
    } else if (alvoTipo === M.ALVO_DENUNCIA.COMENTARIO) {
      M.exigirUid(publicacaoId, 'publicacaoId');
      M.exigirUid(comentarioId, 'comentarioId');
      const [ps, cs] = [await refPub(publicacaoId).get(), await refCom(publicacaoId, comentarioId).get()];
      const p = ps.exists ? ps.data() : null;
      const c = cs.exists ? cs.data() : null;
      if (!p || !c || c.estado === M.ESTADO_COMENTARIO.REMOVIDO || !(await podeVer(uid, p))) throw new HttpsError('not-found', 'Este comentário não está disponível.');
      if (c.autorId === uid) throw new HttpsError('failed-precondition', 'Não podes denunciar o teu próprio conteúdo.');
      alvoChave = `${publicacaoId}~${comentarioId}`;
      alvoUtilizadorId = c.autorId;
      copia = { texto: c.texto ?? null, autorNome: c.autor?.nome ?? null, publicacaoId, comentarioId };
    } else if (alvoTipo === M.ALVO_DENUNCIA.MATANGA) {
      // Fase 9: denunciar uma Matanga (nome, descrição ou capa). Não se denuncia a própria.
      M.exigirUid(alvoId, 'alvoId');
      const s = await refMatanga(alvoId).get();
      const m = s.exists ? s.data() : null;
      if (!m || m.estado === 'REMOVIDA') throw new HttpsError('not-found', 'Esta Matanga não está disponível.');
      if (m.donoId === uid) throw new HttpsError('failed-precondition', 'Não podes denunciar a tua própria Matanga.');
      alvoChave = alvoId;
      alvoUtilizadorId = m.donoId ?? null;
      copia = { texto: m.descricao ?? null, nome: m.nome ?? null, tipoMatanga: m.tipo ?? null, local: m.local ?? null, capaUrl: m.capaUrl ?? null, autorNome: m.donoNome ?? null, midia: m.capaUrl ? [{ tipo: 'foto', url: m.capaUrl }] : [] };
    } else {
      M.exigirUid(alvoId, 'alvoId');
      if (alvoId === uid) throw new HttpsError('failed-precondition', 'Não podes denunciar-te a ti próprio.');
      const s = await db.doc(`perfisPublicos/${alvoId}`).get();
      if (!s.exists) throw new HttpsError('not-found', 'Utilizador não encontrado.');
      alvoChave = alvoId;
      alvoUtilizadorId = alvoId;
      copia = { nome: s.data().nome ?? null, avatarUrl: s.data().avatarUrl ?? null };
    }

    const id = M.idDenuncia(uid, alvoTipo, alvoChave);
    try {
      await db.doc(`denuncias/${id}`).create({
        denuncianteId: uid, alvoTipo, alvoId: alvoChave, alvoUtilizadorId, publicacaoId: publicacaoId ?? null, comentarioId: comentarioId ?? null,
        motivo, detalhe: detalheLimpo, estado: M.ESTADO_DENUNCIA.PENDENTE, copia,
        criadoEm: new Date(agora()), decisao: null, resolvidaPor: null, resolvidaEm: null, notaModeracao: null,
      });
    } catch (erro) {
      if (erro?.code === 6 || /ALREADY_EXISTS/.test(String(erro?.message))) return { resultado: 'JA_DENUNCIADO', id };
      throw erro;
    }

    // Ocultação automática (só publicações e comentários): conta denunciantes DIFERENTES ainda pendentes.
    let ocultado = false;
    if (alvoTipo !== M.ALVO_DENUNCIA.UTILIZADOR) {
      const total = (await pendentesDoAlvo(alvoTipo, alvoChave).count().get()).data().count;
      if (total >= M.LIMITES.LIMIAR_OCULTACAO_AUTOMATICA) {
        const ref = alvoTipo === M.ALVO_DENUNCIA.PUBLICACAO ? refPub(alvoChave) : alvoTipo === M.ALVO_DENUNCIA.MATANGA ? refMatanga(alvoChave) : refCom(publicacaoId, comentarioId);
        // Matanga: as listas só mostram as ACTIVA; os Kamones continuam a ver a sua (EM_REVISAO) até decisão.
        const [activo, revisao] = alvoTipo === M.ALVO_DENUNCIA.PUBLICACAO ? [M.ESTADO_PUBLICACAO.ACTIVA, M.ESTADO_PUBLICACAO.EM_REVISAO]
          : alvoTipo === M.ALVO_DENUNCIA.MATANGA ? ['ACTIVA', 'EM_REVISAO'] : [M.ESTADO_COMENTARIO.ACTIVO, M.ESTADO_COMENTARIO.EM_REVISAO];
        ocultado = await db.runTransaction(async t => {
          const s = await t.get(ref);
          if (!s.exists || s.data().estado !== activo) return false;
          t.update(ref, { estado: revisao, numDenuncias: total });
          return true;
        });
        if (ocultado) log.info?.(`[social] ${alvoTipo} ${alvoChave} ocultado automaticamente (${total} denúncias)`);
      }
    }
    return { resultado: 'DENUNCIADO', id, ocultado };
  }

  /** Decisão do moderador sobre um alvo: resolve todas as denúncias pendentes dele. */
  async function moderar({ denunciaId, decisao, nota, porUid }) {
    if (!M.idSimples(denunciaId)) throw new HttpsError('invalid-argument', 'denunciaId inválido.');
    if (!Object.values(M.DECISAO_DENUNCIA).includes(decisao)) throw new HttpsError('invalid-argument', 'decisao inválida.');
    const notaLimpa = M.textoLimpo(nota, { max: 500, nome: 'nota', obrigatorio: true });
    if (notaLimpa.length < 5) throw new HttpsError('invalid-argument', 'A nota tem de ter pelo menos 5 caracteres.');

    const d = await db.doc(`denuncias/${denunciaId}`).get();
    if (!d.exists) throw new HttpsError('not-found', 'Denúncia inexistente.');
    const { alvoTipo, alvoId, publicacaoId, comentarioId } = d.data();
    if (decisao === M.DECISAO_DENUNCIA.REMOVER && alvoTipo === M.ALVO_DENUNCIA.UTILIZADOR) {
      throw new HttpsError('failed-precondition', 'Um utilizador não se remove aqui: usa "Manter" e, se for caso disso, desactiva a conta na ficha do utilizador.');
    }

    const efeito = await db.runTransaction(async t => {
      const alvoRef = alvoTipo === M.ALVO_DENUNCIA.PUBLICACAO ? refPub(alvoId) : alvoTipo === M.ALVO_DENUNCIA.COMENTARIO ? refCom(publicacaoId, comentarioId)
        : alvoTipo === M.ALVO_DENUNCIA.MATANGA ? refMatanga(alvoId) : null;
      const alvo = alvoRef ? await t.get(alvoRef) : null;
      const pendentes = await t.get(pendentesDoAlvo(alvoTipo, alvoId));
      const instante = new Date(agora());
      let accao = 'SEM_ALVO';
      if (alvo?.exists) {
        const remover = decisao === M.DECISAO_DENUNCIA.REMOVER;
        if (alvoTipo === M.ALVO_DENUNCIA.PUBLICACAO) {
          t.update(alvoRef, { estado: remover ? M.ESTADO_PUBLICACAO.REMOVIDA : M.ESTADO_PUBLICACAO.ACTIVA, moderadaEm: instante });
        } else if (alvoTipo === M.ALVO_DENUNCIA.MATANGA) {
          t.update(alvoRef, { estado: remover ? 'REMOVIDA' : 'ACTIVA', moderadaEm: instante });
        } else {
          t.update(alvoRef, { estado: remover ? M.ESTADO_COMENTARIO.REMOVIDO : M.ESTADO_COMENTARIO.ACTIVO, moderadaEm: instante });
        }
        accao = remover ? 'REMOVIDO' : 'MANTIDO';
      } else if (alvoTipo === M.ALVO_DENUNCIA.UTILIZADOR) accao = 'MANTIDO';
      const docs = pendentes.docs.some(x => x.id === denunciaId) ? pendentes.docs : [...pendentes.docs, d];
      docs.forEach(x => t.update(x.ref ?? db.doc(`denuncias/${x.id}`), {
        estado: M.ESTADO_DENUNCIA.RESOLVIDA, decisao, resolvidaPor: porUid ?? null, resolvidaEm: instante, notaModeracao: notaLimpa,
      }));
      return { accao, denuncias: docs.length };
    });
    return { resultado: 'RESOLVIDA', decisao, ...efeito, alvoTipo, alvoId };
  }

  return { denunciar, moderar };
}

module.exports = { criarServicoDenuncias };
