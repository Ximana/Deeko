'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Amizades, seguidores e bloqueios (Fase 7, passos 1 e 3). Tudo passa por aqui, em transacções:
 * o cliente nunca escreve nestas colecções (as regras do Firestore negam-no).
 *
 *  - Amizade SIMÉTRICA: dois documentos (A_B e B_A) criados/apagados juntos. A regra "só vê quem é
 *    amigo" avalia-se com um único `exists()`.
 *  - Contadores (`numAmigos`, `numSeguidores`, `numASeguir` em perfisPublicos) mudam na MESMA
 *    transacção que o documento da relação: nunca divergem (e, como só este serviço os escreve, não
 *    há "hot documents" - cada utilizador só sofre as escritas das suas próprias relações).
 *  - Mensagens de erro de bloqueio são GENÉRICAS: quem foi bloqueado não deve conseguir distinguir
 *    "bloqueou-me" de "não existe".
 *
 * Dependências injectadas: db, agora, feed ({ removerItensDoAutor, preencherDeAutor }), log.
 */
const refPerfil = (db, uid) => db.doc(`perfisPublicos/${uid}`);
const NAO_POSSIVEL = 'Não é possível realizar esta operação com este utilizador.';

const n = v => (Number.isFinite(v) ? v : 0);

function criarServicoAmizades({ db, agora = Date.now, feed = null, log = console }) {
  const doc = caminho => db.doc(caminho);
  const refAmizade = (a, b) => doc(`amizades/${M.idAmizade(a, b)}`);
  const refPedido = (de, para) => doc(`pedidosAmizade/${M.idPedido(de, para)}`);
  const refSeguidor = (a, b) => doc(`seguidores/${M.idSeguidor(a, b)}`);
  const refBloqueio = (a, b) => doc(`bloqueios/${M.idBloqueio(a, b)}`);

  const verificarPar = (me, alvo) => {
    M.exigirUid(me, 'uid');
    M.exigirUid(alvo, 'uid');
    if (me === alvo) throw new HttpsError('invalid-argument', 'Não podes fazer isto contigo próprio.');
  };

  /** Há bloqueio em qualquer dos sentidos? (leitura dentro de uma transacção) */
  async function bloqueadoNaTransaccao(t, a, b) {
    const [x, y] = [await t.get(refBloqueio(a, b)), await t.get(refBloqueio(b, a))];
    return x.exists || y.exists;
  }

  /** Fora de transacção (pesquisa, publicação). */
  async function haBloqueio(a, b) {
    const [x, y] = await Promise.all([refBloqueio(a, b).get(), refBloqueio(b, a).get()]);
    return x.exists || y.exists;
  }

  const ajustar = (snap, campo, delta) => Math.max(0, n(snap.data()?.[campo]) + delta);

  // ----------------------------------------------------------------------- pedidos
  async function enviarPedido(me, alvo) {
    verificarPar(me, alvo);

    // Pedido inverso pendente (o outro já me enviou um): enviar = aceitar.
    const inverso = await refPedido(alvo, me).get();
    if (inverso.exists && inverso.data().estado === 'PENDENTE') {
      const r = await responderPedido(me, alvo, true);
      return { resultado: r.resultado === 'ACEITE' ? 'ACEITE_AUTOMATICAMENTE' : r.resultado };
    }

    const pendentes = await db.collection('pedidosAmizade').where('de', '==', me).where('estado', '==', 'PENDENTE').count().get();
    if (pendentes.data().count >= M.LIMITES.MAX_PEDIDOS_PENDENTES_ENVIADOS) {
      throw new HttpsError('resource-exhausted', 'Tens demasiados pedidos por responder. Aguarda que respondam ou cancela alguns.');
    }

    return db.runTransaction(async t => {
      const [pMe, pAlvo, amizade, pedido] = [
        await t.get(refPerfil(db, me)), await t.get(refPerfil(db, alvo)),
        await t.get(refAmizade(me, alvo)), await t.get(refPedido(me, alvo)),
      ];
      const bloqueado = await bloqueadoNaTransaccao(t, me, alvo);
      if (!pMe.exists) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
      if (!pAlvo.exists || bloqueado) throw new HttpsError('not-found', NAO_POSSIVEL);
      if (amizade.exists) return { resultado: 'JA_AMIGOS' };
      if (n(pMe.data().numAmigos) >= M.LIMITES.MAX_AMIGOS) throw new HttpsError('failed-precondition', `Já tens o máximo de ${M.LIMITES.MAX_AMIGOS} amigos.`);
      if (n(pAlvo.data().numAmigos) >= M.LIMITES.MAX_AMIGOS) throw new HttpsError('failed-precondition', 'Este utilizador já atingiu o limite de amigos.');

      if (pedido.exists) {
        const p = pedido.data();
        if (p.estado === 'PENDENTE') return { resultado: 'JA_ENVIADO' };
        // Recusado: espera antes de insistir (anti-assédio).
        if (M.emMs(p.respondidoEm) != null && agora() - M.emMs(p.respondidoEm) < M.LIMITES.ESPERA_DEPOIS_DE_RECUSA_MS) {
          throw new HttpsError('failed-precondition', NAO_POSSIVEL);
        }
      }
      t.set(refPedido(me, alvo), {
        de: me,
        para: alvo,
        estado: 'PENDENTE',
        deNome: pMe.data().nome ?? null,
        deAvatarUrl: pMe.data().avatarUrl ?? null,
        criadoEm: new Date(agora()),
        respondidoEm: null,
      });
      return { resultado: 'ENVIADO' };
    });
  }

  /** `me` é quem RECEBEU o pedido de `de`. */
  async function responderPedido(me, de, aceitar) {
    verificarPar(me, de);
    const r = await db.runTransaction(async t => {
      const [pedido, inverso, pMe, pDe, amizade] = [
        await t.get(refPedido(de, me)), await t.get(refPedido(me, de)),
        await t.get(refPerfil(db, me)), await t.get(refPerfil(db, de)), await t.get(refAmizade(me, de)),
      ];
      const bloqueado = await bloqueadoNaTransaccao(t, me, de);
      if (!pedido.exists || pedido.data().estado !== 'PENDENTE' || bloqueado) throw new HttpsError('not-found', 'Este pedido já não existe.');

      const instante = new Date(agora());
      if (!aceitar) {
        t.update(refPedido(de, me), { estado: 'RECUSADO', respondidoEm: instante });
        return { resultado: 'RECUSADO' };
      }
      if (!pMe.exists || !pDe.exists) throw new HttpsError('not-found', 'Este utilizador já não existe.');
      if (amizade.exists) {
        t.delete(refPedido(de, me));
        return { resultado: 'JA_AMIGOS' };
      }
      if (n(pMe.data().numAmigos) >= M.LIMITES.MAX_AMIGOS) throw new HttpsError('failed-precondition', `Já tens o máximo de ${M.LIMITES.MAX_AMIGOS} amigos.`);
      if (n(pDe.data().numAmigos) >= M.LIMITES.MAX_AMIGOS) throw new HttpsError('failed-precondition', 'Este utilizador já atingiu o limite de amigos.');

      // `pedidoDe` = quem enviou o pedido (Fase 8: é a ele que se avisa que foi aceite).
      t.create(refAmizade(me, de), { uid: me, amigoId: de, desde: instante, pedidoDe: de });
      t.create(refAmizade(de, me), { uid: de, amigoId: me, desde: instante, pedidoDe: de });
      t.delete(refPedido(de, me));
      if (inverso.exists) t.delete(refPedido(me, de));
      t.update(refPerfil(db, me), { numAmigos: ajustar(pMe, 'numAmigos', 1) });
      t.update(refPerfil(db, de), { numAmigos: ajustar(pDe, 'numAmigos', 1) });
      return { resultado: 'ACEITE' };
    });

    if (r.resultado === 'ACEITE' && feed) {
      // As publicações recentes de cada um passam a aparecer no feed do outro. Melhor esforço: a
      // amizade já está feita e é isso que importa.
      await Promise.all([feed.preencherDeAutor(me, de, 'AMIGO'), feed.preencherDeAutor(de, me, 'AMIGO')]).catch(e => log.warn?.('[social] preencher feed', e?.message));
    }
    return r;
  }

  async function cancelarPedido(me, para) {
    verificarPar(me, para);
    return db.runTransaction(async t => {
      const p = await t.get(refPedido(me, para));
      // Só se cancela o PENDENTE (cancelar um RECUSADO limpava a espera e permitia insistir).
      if (!p.exists || p.data().estado !== 'PENDENTE') return { resultado: 'SEM_PEDIDO' };
      t.delete(refPedido(me, para));
      return { resultado: 'CANCELADO' };
    });
  }

  async function removerAmigo(me, alvo) {
    verificarPar(me, alvo);
    const r = await db.runTransaction(async t => {
      const [a, b, pMe, pAlvo] = [
        await t.get(refAmizade(me, alvo)), await t.get(refAmizade(alvo, me)),
        await t.get(refPerfil(db, me)), await t.get(refPerfil(db, alvo)),
      ];
      if (!a.exists && !b.exists) return { resultado: 'SEM_AMIZADE' };
      if (a.exists) t.delete(refAmizade(me, alvo));
      if (b.exists) t.delete(refAmizade(alvo, me));
      if (a.exists && pMe.exists) t.update(refPerfil(db, me), { numAmigos: ajustar(pMe, 'numAmigos', -1) });
      if (b.exists && pAlvo.exists) t.update(refPerfil(db, alvo), { numAmigos: ajustar(pAlvo, 'numAmigos', -1) });
      return { resultado: 'REMOVIDO' };
    });
    if (r.resultado === 'REMOVIDO' && feed) await limparFeedsDoPar(me, alvo);
    return r;
  }

  async function limparFeedsDoPar(a, b) {
    await Promise.all([feed.removerItensDoAutor(a, b), feed.removerItensDoAutor(b, a)]).catch(e => log.warn?.('[social] limpar feeds', e?.message));
  }

  // ---------------------------------------------------------------------- seguir
  async function seguir(me, alvo) {
    verificarPar(me, alvo);
    const r = await db.runTransaction(async t => {
      const [pMe, pAlvo, seg] = [await t.get(refPerfil(db, me)), await t.get(refPerfil(db, alvo)), await t.get(refSeguidor(me, alvo))];
      const bloqueado = await bloqueadoNaTransaccao(t, me, alvo);
      if (!pMe.exists) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
      if (!pAlvo.exists || bloqueado) throw new HttpsError('not-found', NAO_POSSIVEL);
      if (pAlvo.data().perfilPublico === false) throw new HttpsError('failed-precondition', 'Este perfil é privado: envia um pedido de amizade.');
      if (seg.exists) return { resultado: 'JA_SEGUE' };
      t.create(refSeguidor(me, alvo), { seguidorId: me, seguidoId: alvo, criadoEm: new Date(agora()) });
      t.update(refPerfil(db, me), { numASeguir: ajustar(pMe, 'numASeguir', 1) });
      t.update(refPerfil(db, alvo), { numSeguidores: ajustar(pAlvo, 'numSeguidores', 1) });
      return { resultado: 'A_SEGUIR' };
    });
    if (r.resultado === 'A_SEGUIR' && feed) await feed.preencherDeAutor(me, alvo, 'SEGUIDO').catch(e => log.warn?.('[social] preencher feed', e?.message));
    return r;
  }

  async function deixarDeSeguir(me, alvo) {
    verificarPar(me, alvo);
    const r = await db.runTransaction(async t => {
      const [pMe, pAlvo, seg] = [await t.get(refPerfil(db, me)), await t.get(refPerfil(db, alvo)), await t.get(refSeguidor(me, alvo))];
      if (!seg.exists) return { resultado: 'NAO_SEGUIA' };
      t.delete(refSeguidor(me, alvo));
      if (pMe.exists) t.update(refPerfil(db, me), { numASeguir: ajustar(pMe, 'numASeguir', -1) });
      if (pAlvo.exists) t.update(refPerfil(db, alvo), { numSeguidores: ajustar(pAlvo, 'numSeguidores', -1) });
      return { resultado: 'DEIXOU_DE_SEGUIR' };
    });
    // Os amigos continuam a ver-se no feed; só os "apenas seguidos" saem.
    if (r.resultado === 'DEIXOU_DE_SEGUIR' && feed && !(await refAmizade(me, alvo).get()).exists) {
      await feed.removerItensDoAutor(me, alvo).catch(e => log.warn?.('[social] limpar feed', e?.message));
    }
    return r;
  }

  /** Retira todos os seguidores de `uid` (o perfil passou a privado). */
  async function removerSeguidores(uid) {
    let removidos = 0;
    for (;;) {
      const pagina = await db.collection('seguidores').where('seguidoId', '==', uid).limit(M.LIMITES.LOTE_ESCRITAS).get();
      if (!pagina.docs.length) break;
      for (const s of pagina.docs) {
        const seguidor = s.data().seguidorId;
        await db.runTransaction(async t => {
          const [seg, pSeguidor] = [await t.get(s.ref), await t.get(refPerfil(db, seguidor))];
          if (!seg.exists) return;
          t.delete(s.ref);
          if (pSeguidor.exists) t.update(refPerfil(db, seguidor), { numASeguir: ajustar(pSeguidor, 'numASeguir', -1) });
        });
        if (feed) await feed.removerItensDoAutor(seguidor, uid).catch(() => {});
        removidos += 1;
      }
      if (pagina.docs.length < M.LIMITES.LOTE_ESCRITAS) break;
    }
    await refPerfil(db, uid).update({ numSeguidores: 0 }).catch(() => {});
    return { removidos };
  }

  // -------------------------------------------------------------------- bloqueios
  async function bloquear(me, alvo) {
    verificarPar(me, alvo);
    const r = await db.runTransaction(async t => {
      const [bloqueio, pAlvo, pMe] = [await t.get(refBloqueio(me, alvo)), await t.get(refPerfil(db, alvo)), await t.get(refPerfil(db, me))];
      const [aMe, aAlvo] = [await t.get(refAmizade(me, alvo)), await t.get(refAmizade(alvo, me))];
      const [pedA, pedB] = [await t.get(refPedido(me, alvo)), await t.get(refPedido(alvo, me))];
      const [sMe, sAlvo] = [await t.get(refSeguidor(me, alvo)), await t.get(refSeguidor(alvo, me))];
      if (!pAlvo.exists) throw new HttpsError('not-found', 'Utilizador não encontrado.');

      const instante = new Date(agora());
      if (!bloqueio.exists) {
        t.create(refBloqueio(me, alvo), {
          bloqueadorId: me,
          bloqueadoId: alvo,
          nome: pAlvo.data().nome ?? null,
          avatarUrl: pAlvo.data().avatarUrl ?? null,
          criadoEm: instante,
        });
      }
      // Bloquear desfaz tudo o que ligava os dois (nos dois sentidos), com os contadores certos.
      if (aMe.exists) t.delete(refAmizade(me, alvo));
      if (aAlvo.exists) t.delete(refAmizade(alvo, me));
      if (pedA.exists) t.delete(refPedido(me, alvo));
      if (pedB.exists) t.delete(refPedido(alvo, me));
      if (sMe.exists) t.delete(refSeguidor(me, alvo));
      if (sAlvo.exists) t.delete(refSeguidor(alvo, me));
      const contadores = (perfil, deltas) => {
        const alteracoes = {};
        Object.entries(deltas).forEach(([campo, existe]) => {
          if (existe) alteracoes[campo] = ajustar(perfil, campo, -1);
        });
        return alteracoes;
      };
      const alteracoesMe = contadores(pMe, { numAmigos: aMe.exists, numASeguir: sMe.exists, numSeguidores: sAlvo.exists });
      const alteracoesAlvo = contadores(pAlvo, { numAmigos: aAlvo.exists, numSeguidores: sMe.exists, numASeguir: sAlvo.exists });
      if (pMe.exists && Object.keys(alteracoesMe).length) t.update(refPerfil(db, me), alteracoesMe);
      if (Object.keys(alteracoesAlvo).length) t.update(refPerfil(db, alvo), alteracoesAlvo);
      return { resultado: bloqueio.exists ? 'JA_BLOQUEADO' : 'BLOQUEADO' };
    });
    // Nenhum dos dois volta a ver publicações do outro no feed.
    if (feed) await limparFeedsDoPar(me, alvo);
    return r;
  }

  async function desbloquear(me, alvo) {
    verificarPar(me, alvo);
    return db.runTransaction(async t => {
      const b = await t.get(refBloqueio(me, alvo));
      if (!b.exists) return { resultado: 'NAO_BLOQUEADO' };
      t.delete(refBloqueio(me, alvo));
      return { resultado: 'DESBLOQUEADO' };
    });
  }

  // --------------------------------------------------------------------- pesquisa
  async function relacaoCom(me, outro) {
    const [amizade, enviado, recebido] = await Promise.all([refAmizade(me, outro).get(), refPedido(me, outro).get(), refPedido(outro, me).get()]);
    if (amizade.exists) return M.RELACAO.AMIGO;
    if (enviado.exists && enviado.data().estado === 'PENDENTE') return M.RELACAO.PEDIDO_ENVIADO;
    if (recebido.exists && recebido.data().estado === 'PENDENTE') return M.RELACAO.PEDIDO_RECEBIDO;
    return M.RELACAO.NENHUMA;
  }

  /**
   * Procura pessoas pelo NOME (prefixo do nome completo ou do apelido). Corre no servidor para poder
   * esconder os bloqueados nos DOIS sentidos e para não deixar o cliente listar `perfisPublicos`.
   * (A pesquisa global com um motor de texto a sério é a Fase 14; esta é a base para pedir amizades.)
   */
  async function procurarPessoas(me, termo) {
    M.exigirUid(me);
    const t = M.normalizarNome(termo);
    if (t.length < 3) throw new HttpsError('invalid-argument', 'Escreve pelo menos 3 letras.');
    if (t.length > 40) throw new HttpsError('invalid-argument', 'Pesquisa demasiado longa.');
    const fim = `${t}\uf8ff`;
    const porNome = db.collection('perfisPublicos').where('nomeBusca', '>=', t).where('nomeBusca', '<=', fim).limit(20).get();
    const porApelido = db.collection('perfisPublicos').where('ultimoNomeBusca', '>=', t).where('ultimoNomeBusca', '<=', fim).limit(20).get();
    const encontrados = new Map();
    [...(await porNome).docs, ...(await porApelido).docs].forEach(s => encontrados.set(s.id, s.data()));
    encontrados.delete(me);

    const resultados = [];
    for (const [uid, p] of encontrados) {
      if (resultados.length >= 20) break;
      if (p.suspenso === true || (await haBloqueio(me, uid))) continue;
      resultados.push({
        uid,
        nome: p.nome ?? null,
        avatarUrl: p.avatarUrl ?? null,
        cidade: p.cidade ?? null,
        kmTotais: p.estatisticas?.kmTotais ?? 0,
        relacao: await relacaoCom(me, uid),
      });
    }
    return { resultados: resultados.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt')) };
  }

  return {
    enviarPedido, responderPedido, cancelarPedido, removerAmigo,
    seguir, deixarDeSeguir, removerSeguidores,
    bloquear, desbloquear, haBloqueio, relacaoCom, procurarPessoas,
  };
}

module.exports = { criarServicoAmizades, NAO_POSSIVEL };
