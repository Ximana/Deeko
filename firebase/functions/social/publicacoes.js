'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Publicações e feed (Fase 7, passos 4 a 6).
 *
 * DECISÃO DO FEED (roadmap: "fan-out on write OU consulta por amigos - decidir pelo volume"):
 *   FAN-OUT ON WRITE. Ao publicar, uma Function escreve uma referência em `feeds/{uid}/itens/{pubId}`
 *   para o autor, para os amigos (sempre) e para os seguidores (só publicações PUBLICAS). Ler o feed é
 *   uma única consulta paginada (`criadoEm desc`, `startAfter`), com custo constante por página
 *   (o contrário da alternativa - uma consulta por amigo, com `in` limitado a 30 e fusão no cliente).
 *   O custo está nas ESCRITAS: 1 por destinatário (máx. 500 amigos + 5 000 seguidores por
 *   publicação). Para o volume previsto (Angola, utilizadores com dezenas de amigos) é barato; se algum
 *   dia um perfil tiver dezenas de milhares de seguidores, passa-se esse perfil a "pull" (limite conhecido).
 *   O item guarda só a REFERÊNCIA; o cliente lê a publicação (que tem os contadores ao vivo e as regras
 *   de visibilidade a valer). Itens de publicações apagadas/ocultadas são removidos aqui e, por segurança,
 *   o cliente ignora os que já não consegue ler.
 *
 * REGRAS DE NEGÓCIO
 *   - Só se publica uma actividade VALIDADA pelo servidor (a distância, duração e pontos mostrados são os
 *     validados, nunca os que o telemóvel declara), recente (≤ 7 dias) e que não seja migrada.
 *   - 1 publicação por actividade (o id da publicação é o da actividade: reenviar não duplica).
 *   - Perfil privado (`perfilPublico === false`): tudo o que publica fica só para amigos.
 *   - Só se partilha (repostagem) uma publicação PUBLICA de outra pessoa, e uma só vez.
 *
 * Dependências injectadas: db, bucket (ficheiros no Cloudinary; `deleteFiles({ prefix })`), cloudName (valida os URLs da mídia), agora, haBloqueio, log.
 */
const C = require('../cloudinary/modelo');

const MAX_IDADE_PUBLICACAO_MS = 7 * 24 * 3600 * 1000;
const MAX_DICAS_POR_DIA = 30;

const n = v => (Number.isFinite(v) ? v : 0);

function criarServicoPublicacoes({ db, bucket = null, cloudName = '', agora = Date.now, haBloqueio = async () => false, log = console }) {
  const refPub = id => db.doc(`publicacoes/${id}`);
  const refPerfil = uid => db.doc(`perfisPublicos/${uid}`);
  const refItem = (uid, pubId) => db.doc(`feeds/${uid}/itens/${pubId}`);

  // ------------------------------------------------------------------ validações
  function visibilidadeEscolhida(v, perfil) {
    const escolhida = v == null ? M.VISIBILIDADE.AMIGOS : v;
    if (!Object.values(M.VISIBILIDADE).includes(escolhida)) throw new HttpsError('invalid-argument', 'visibilidade inválida.');
    // Perfil privado: nunca público.
    return perfil?.perfilPublico === false ? M.VISIBILIDADE.AMIGOS : escolhida;
  }

  function validarMidia(pubId, midia) {
    if (midia == null) return [];
    if (!Array.isArray(midia) || midia.length > M.LIMITES.MAX_MIDIA) throw new HttpsError('invalid-argument', `midia: no máximo ${M.LIMITES.MAX_MIDIA} ficheiros.`);
    const prefixo = `publicacoes/${pubId}/`;
    return midia.map((m, i) => {
      if (!m || typeof m !== 'object') throw new HttpsError('invalid-argument', `midia[${i}] inválida.`);
      if (!['imagem', 'video'].includes(m.tipo)) throw new HttpsError('invalid-argument', `midia[${i}].tipo inválido.`);
      if (typeof m.caminho !== 'string' || !m.caminho.startsWith(prefixo) || m.caminho.slice(prefixo.length).includes('/') || m.caminho.length > 300) {
        throw new HttpsError('invalid-argument', `midia[${i}].caminho inválido.`);
      }
      // O ficheiro tem de ser desta publicação, do tipo certo (foto/vídeo) e o URL tem de ser o do Cloudinary DESTE projecto
      // (o que `confirmarUploadMidia` devolveu): nada de URLs de outros sítios.
      const extensao = C.formatoCanonico(C.extensao(m.caminho));
      const extensaoCerta = m.tipo === 'video' ? C.FORMATOS_VIDEO.includes(extensao) : C.FORMATOS_IMAGEM.includes(extensao);
      if (!extensaoCerta) throw new HttpsError('invalid-argument', `midia[${i}].caminho inválido.`);
      if (!C.urlDoCaminho(m.url, { cloudName, recurso: m.tipo === 'video' ? 'video' : 'image', caminho: m.caminho })) {
        throw new HttpsError('invalid-argument', `midia[${i}].url inválido.`);
      }
      const inteiroOuNulo = (v, max) => (v == null ? null : Number.isInteger(v) && v > 0 && v <= max ? v : (() => { throw new HttpsError('invalid-argument', `midia[${i}]: dimensões inválidas.`); })());
      return {
        tipo: m.tipo,
        caminho: m.caminho,
        url: m.url,
        largura: inteiroOuNulo(m.largura, 20000),
        altura: inteiroOuNulo(m.altura, 20000),
        duracaoSeg: m.tipo === 'video' ? inteiroOuNulo(m.duracaoSeg, 60 * 5) : null,
      };
    });
  }

  const autorDe = (uid, perfil) => ({ nome: perfil?.nome ?? null, avatarUrl: perfil?.avatarUrl ?? null });

  async function lerPerfil(uid) {
    const s = await refPerfil(uid).get();
    if (!s.exists) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
    return s.data();
  }

  async function criarSeLivre(id, dados) {
    try {
      await refPub(id).create(dados);
    } catch (erro) {
      if (erro?.code === 6 || /ALREADY_EXISTS/.test(String(erro?.message))) return false;
      throw erro;
    }
    return true;
  }

  // ------------------------------------------------------------------ publicar
  async function publicarActividade(uid, { actividadeId, texto = null, visibilidade = null, midia = null, detalhes = null } = {}) {
    M.exigirUid(uid);
    if (!M.idSimples(actividadeId) || !actividadeId.startsWith(`${uid}-`)) throw new HttpsError('invalid-argument', 'actividadeId inválido.');

    const [aSnap, perfil] = [await db.doc(`actividades/${actividadeId}`).get(), await lerPerfil(uid)];
    if (!aSnap.exists) throw new HttpsError('not-found', 'A actividade ainda não chegou ao servidor.');
    const a = aSnap.data();
    // Controlo de localização (Definições): sem partilha, a publicação não leva o percurso.
    const prefs = ((await db.doc(`utilizadores/${uid}`).get())?.data?.() ?? {}).preferencias ?? {};
    const partilharPercurso = prefs.partilharLocalizacao !== false;
    if (a.utilizadorId !== uid) throw new HttpsError('permission-denied', 'Esta actividade não é tua.');
    if (a.eliminada === true) throw new HttpsError('failed-precondition', 'Esta actividade foi eliminada.');
    if (a.estadoValidacao === 'PENDENTE') throw new HttpsError('failed-precondition', 'A actividade ainda está a ser validada.', { codigo: 'EM_VALIDACAO' });
    if (a.estadoValidacao !== 'VALIDA') throw new HttpsError('failed-precondition', 'Esta actividade não pode ser publicada.', { codigo: 'NAO_PUBLICAVEL' });
    if (a.origem === 'MIGRADA') throw new HttpsError('failed-precondition', 'As actividades antigas não se publicam.', { codigo: 'NAO_PUBLICAVEL' });
    const fimMs = M.emMs(a.fim) ?? M.emMs(a.inicio) ?? 0;
    if (agora() - fimMs > MAX_IDADE_PUBLICACAO_MS) throw new HttpsError('failed-precondition', 'Só se publicam actividades dos últimos 7 dias.', { codigo: 'NAO_PUBLICAVEL' });

    const distanciaKm = Math.round(n(a.distanciaValidadaKm ?? a.distanciaKm) * 100) / 100;
    const duracaoSeg = Math.round(n(a.duracaoValidadaSeg ?? a.duracaoSeg));
    const agoraDate = new Date(agora());
    const dados = {
      autorId: uid,
      autor: autorDe(uid, perfil),
      tipo: M.TIPO_PUBLICACAO.ACTIVIDADE,
      texto: M.textoLimpo(texto, { max: M.LIMITES.MAX_TEXTO_PUBLICACAO, nome: 'texto' }),
      visibilidade: visibilidadeEscolhida(visibilidade, perfil),
      estado: M.ESTADO_PUBLICACAO.ACTIVA,
      actividadeId,
      tipoActividade: a.tipo,
      titulo: typeof a.titulo === 'string' ? a.titulo.slice(0, 80) : null,
      distanciaKm,
      duracaoSeg,
      calorias: Number.isFinite(a.calorias) ? Math.round(a.calorias) : null,
      // Mais métricas para o "detalhe da actividade" (o cartão do feed só mostra distância, ritmo e tempo).
      elevacaoGanhoM: Number.isFinite(a.elevacaoGanhoM) ? Math.round(a.elevacaoGanhoM) : null,
      velocidadeMediaKmH: Number.isFinite(a.velocidadeMediaKmH) ? Math.round(a.velocidadeMediaKmH * 10) / 10 : null,
      velocidadeMaximaKmH: Number.isFinite(a.velocidadeMaximaKmH) ? Math.round(a.velocidadeMaximaKmH * 10) / 10 : null,
      // Facultativos, dados pela pessoa ao terminar: dificuldade e dispositivos.
      // Os da própria actividade servem de base se a app não os reenviar (ex.: publicada mais tarde).
      detalhes: M.detalhesLimpos(detalhes ?? (a.dificuldade || a.dispositivos?.length ? { dificuldade: a.dificuldade ?? null, dispositivos: a.dispositivos ?? [] } : null)),
      pontosGanhos: Math.round(n(a.pontosGanhos)),
      actividadeEm: a.inicio ?? null,
      polilinha: partilharPercurso && Array.isArray(a.resumoPercurso?.polilinha) ? a.resumoPercurso.polilinha.slice(0, M.LIMITES.MAX_POLILINHA) : [],
      midia: validarMidia(actividadeId, midia),
      originalId: null,
      numKule: 0,
      numDicas: 0,
      numDenuncias: 0,
      criadoEm: agoraDate,
      actualizadoEm: agoraDate,
    };
    const criada = await criarSeLivre(actividadeId, dados);
    return { resultado: criada ? 'PUBLICADA' : 'JA_PUBLICADA', id: actividadeId };
  }

  async function publicarDica(uid, { id, texto = null, visibilidade = null, midia = null } = {}) {
    M.exigirUid(uid);
    if (!M.idSimples(id) || !id.startsWith(`${uid}-`) || id.length > 100) throw new HttpsError('invalid-argument', 'id da publicação inválido.');
    const perfil = await lerPerfil(uid);
    const textoFinal = M.textoLimpo(texto, { max: M.LIMITES.MAX_TEXTO_PUBLICACAO, nome: 'texto' });
    const midiaFinal = validarMidia(id, midia);
    if (!textoFinal && !midiaFinal.length) throw new HttpsError('invalid-argument', 'Escreve algo ou junta uma foto/vídeo.');

    const ultimas = await db.collection('publicacoes').where('autorId', '==', uid).where('criadoEm', '>=', new Date(agora() - 24 * 3600 * 1000)).count().get();
    if (ultimas.data().count >= MAX_DICAS_POR_DIA) throw new HttpsError('resource-exhausted', 'Já publicaste muito hoje. Tenta amanhã.');

    const agoraDate = new Date(agora());
    const criada = await criarSeLivre(id, {
      autorId: uid,
      autor: autorDe(uid, perfil),
      tipo: M.TIPO_PUBLICACAO.DICA,
      texto: textoFinal,
      visibilidade: visibilidadeEscolhida(visibilidade, perfil),
      estado: M.ESTADO_PUBLICACAO.ACTIVA,
      actividadeId: null,
      midia: midiaFinal,
      originalId: null,
      numKule: 0,
      numDicas: 0,
      numDenuncias: 0,
      criadoEm: agoraDate,
      actualizadoEm: agoraDate,
    });
    return { resultado: criada ? 'PUBLICADA' : 'JA_PUBLICADA', id };
  }

  async function partilhar(uid, { originalId, texto = null } = {}) {
    M.exigirUid(uid);
    if (!M.idSimples(originalId)) throw new HttpsError('invalid-argument', 'originalId inválido.');
    const [oSnap, perfil] = [await refPub(originalId).get(), await lerPerfil(uid)];
    const o = oSnap.exists ? oSnap.data() : null;
    // Resposta única para "não existe", "oculta", "privada" e "bloqueada": não revela nada.
    if (!o || o.estado !== M.ESTADO_PUBLICACAO.ACTIVA || o.visibilidade !== M.VISIBILIDADE.PUBLICA || (await haBloqueio(uid, o.autorId))) {
      throw new HttpsError('not-found', 'Esta publicação não está disponível para partilhar.');
    }
    if (o.autorId === uid) throw new HttpsError('failed-precondition', 'Esta publicação já é tua.');
    if (o.tipo === M.TIPO_PUBLICACAO.PARTILHA) throw new HttpsError('failed-precondition', 'Não se partilha uma partilha: partilha a original.');

    const id = M.idPublicacaoPartilha(uid, originalId);
    if (id.length > 300) throw new HttpsError('invalid-argument', 'originalId demasiado longo.');
    const agoraDate = new Date(agora());
    const criada = await criarSeLivre(id, {
      autorId: uid,
      autor: autorDe(uid, perfil),
      tipo: M.TIPO_PUBLICACAO.PARTILHA,
      texto: M.textoLimpo(texto, { max: M.LIMITES.MAX_TEXTO_PUBLICACAO, nome: 'texto' }),
      visibilidade: visibilidadeEscolhida(M.VISIBILIDADE.PUBLICA, perfil),
      estado: M.ESTADO_PUBLICACAO.ACTIVA,
      actividadeId: null,
      midia: [],
      originalId,
      originalAutorId: o.autorId,
      numKule: 0,
      numDicas: 0,
      numDenuncias: 0,
      criadoEm: agoraDate,
      actualizadoEm: agoraDate,
    });
    return { resultado: criada ? 'PARTILHADA' : 'JA_PARTILHADA', id };
  }

  // --------------------------------------------------------------------- feed
  async function escreverItens(destinatarios, pub, pubId) {
    const entradas = [...destinatarios.entries()];
    for (let i = 0; i < entradas.length; i += M.LIMITES.LOTE_ESCRITAS) {
      const lote = db.batch();
      entradas.slice(i, i + M.LIMITES.LOTE_ESCRITAS).forEach(([uid, origem]) => {
        lote.set(refItem(uid, pubId), { publicacaoId: pubId, autorId: pub.autorId, origem, criadoEm: pub.criadoEm });
      });
      await lote.commit();
    }
    return entradas.length;
  }

  async function paginar(consulta, tamanho, aoLote) {
    let ultimo = null;
    for (;;) {
      const pagina = await (ultimo ? consulta.startAfter(ultimo) : consulta).limit(tamanho).get();
      if (!pagina.docs.length) return;
      await aoLote(pagina.docs);
      if (pagina.docs.length < tamanho) return;
      ultimo = pagina.docs[pagina.docs.length - 1];
    }
  }

  /** Escreve a publicação nos feeds dos destinatários. Idempotente (o id do item é o da publicação). */
  async function distribuir(pubId) {
    const s = await refPub(pubId).get();
    if (!s.exists) return { resultado: 'INEXISTENTE' };
    const pub = s.data();
    if (pub.estado !== M.ESTADO_PUBLICACAO.ACTIVA) return { resultado: 'NAO_ACTIVA' };

    const destinatarios = new Map([[pub.autorId, 'PROPRIO']]);
    await paginar(db.collection('amizades').where('uid', '==', pub.autorId), 500, docs => {
      docs.forEach(d => destinatarios.set(d.data().amigoId, 'AMIGO'));
    });
    let limitado = false;
    if (pub.visibilidade === M.VISIBILIDADE.PUBLICA) {
      let seguidores = 0;
      await paginar(db.collection('seguidores').where('seguidoId', '==', pub.autorId), 500, docs => {
        docs.forEach(d => {
          if (seguidores >= M.LIMITES.MAX_SEGUIDORES_FANOUT) { limitado = true; return; }
          seguidores += 1;
          if (!destinatarios.has(d.data().seguidorId)) destinatarios.set(d.data().seguidorId, 'SEGUIDO');
        });
      });
    }
    if (limitado) log.warn?.(`[social] publicação ${pubId}: seguidores acima do limite de fan-out (${M.LIMITES.MAX_SEGUIDORES_FANOUT})`);
    const escritos = await escreverItens(destinatarios, pub, pubId);
    return { resultado: 'DISTRIBUIDA', destinatarios: escritos, limitado };
  }

  /** Novos amigos/seguidos: as publicações recentes passam a aparecer no feed de `destino`. */
  async function preencherDeAutor(destino, autor, origem, { max = 10 } = {}) {
    const pagina = await db.collection('publicacoes')
      .where('autorId', '==', autor).where('estado', '==', M.ESTADO_PUBLICACAO.ACTIVA).orderBy('criadoEm', 'desc').limit(max).get();
    const lote = db.batch();
    let k = 0;
    pagina.docs.forEach(d => {
      const p = d.data();
      if (origem === 'SEGUIDO' && p.visibilidade !== M.VISIBILIDADE.PUBLICA) return;
      lote.set(refItem(destino, d.id), { publicacaoId: d.id, autorId: autor, origem, criadoEm: p.criadoEm });
      k += 1;
    });
    if (k) await lote.commit();
    return { itens: k };
  }

  async function removerItensDoAutor(destino, autor) {
    let removidos = 0;
    for (;;) {
      const pagina = await db.collection(`feeds/${destino}/itens`).where('autorId', '==', autor).limit(M.LIMITES.LOTE_ESCRITAS).get();
      if (!pagina.docs.length) break;
      const lote = db.batch();
      pagina.docs.forEach(d => lote.delete(d.ref));
      await lote.commit();
      removidos += pagina.docs.length;
      if (pagina.docs.length < M.LIMITES.LOTE_ESCRITAS) break;
    }
    return { removidos };
  }

  /** Tira uma publicação de todos os feeds (apagada ou ocultada pela moderação). */
  async function removerDosFeeds(pubId) {
    let removidos = 0;
    for (;;) {
      const pagina = await db.collectionGroup('itens').where('publicacaoId', '==', pubId).limit(M.LIMITES.LOTE_ESCRITAS).get();
      if (!pagina.docs.length) break;
      const lote = db.batch();
      pagina.docs.forEach(d => lote.delete(d.ref));
      await lote.commit();
      removidos += pagina.docs.length;
      if (pagina.docs.length < M.LIMITES.LOTE_ESCRITAS) break;
    }
    return { removidos };
  }

  // ----------------------------------------------------------- contadores (idempotentes)
  /**
   * Recalcula `numKule` e `numDicas` com agregações count(): o resultado só depende do estado actual,
   * por isso eventos repetidos, fora de ordem ou concorrentes convergem para o valor certo (somar +1/-1
   * duplicaria nas repetições do trigger). Corre numa transacção para o último a escrever ter lido o último estado.
   */
  async function recalcularContadores(pubId) {
    return db.runTransaction(async t => {
      const [pub, kule, dicas] = [
        await t.get(refPub(pubId)),
        await t.get(db.collection(`publicacoes/${pubId}/reaccoes`).count()),
        await t.get(db.collection(`publicacoes/${pubId}/comentarios`).where('estado', '==', M.ESTADO_COMENTARIO.ACTIVO).count()),
      ];
      if (!pub.exists) return { resultado: 'INEXISTENTE' };
      const numKule = kule.data().count;
      const numDicas = dicas.data().count;
      const p = pub.data();
      if (p.numKule === numKule && p.numDicas === numDicas) return { resultado: 'SEM_ALTERACOES', numKule, numDicas };
      t.update(refPub(pubId), { numKule, numDicas });
      return { resultado: 'ACTUALIZADO', numKule, numDicas };
    });
  }

  async function recalcularNumPublicacoes(uid) {
    const c = await db.collection('publicacoes').where('autorId', '==', uid).where('estado', '==', M.ESTADO_PUBLICACAO.ACTIVA).count().get();
    const perfil = await refPerfil(uid).get();
    if (perfil.exists && perfil.data().numPublicacoes !== c.data().count) await refPerfil(uid).update({ numPublicacoes: c.data().count });
    return c.data().count;
  }

  // ------------------------------------------------------------------ limpeza
  async function eliminarFicheiros(pubId) {
    if (!bucket) return;
    try {
      await bucket.deleteFiles({ prefix: `publicacoes/${pubId}/` });
    } catch (erro) {
      log.warn?.(`[social] ficheiros de ${pubId}: ${erro?.message}`);
    }
  }

  /** Depois de uma publicação ser apagada: sub-colecções, feeds, ficheiros, contadores do autor. */
  async function limparPublicacaoApagada(pubId, dados = null) {
    await removerDosFeeds(pubId);
    await db.recursiveDelete(refPub(pubId)); // reaccoes e comentarios (o documento já não existe)
    await eliminarFicheiros(pubId);
    if (dados?.autorId) await recalcularNumPublicacoes(dados.autorId);
    return { resultado: 'LIMPA' };
  }

  /** O autor mudou de nome/foto: as publicações dele (desnormalizadas) acompanham. */
  async function propagarPerfil(uid, { nome, avatarUrl }) {
    let actualizadas = 0;
    await paginar(db.collection('publicacoes').where('autorId', '==', uid), M.LIMITES.LOTE_ESCRITAS, async docs => {
      const lote = db.batch();
      docs.forEach(d => lote.update(d.ref, { autor: { nome: nome ?? null, avatarUrl: avatarUrl ?? null } }));
      await lote.commit();
      actualizadas += docs.length;
    });
    return { actualizadas };
  }

  /** A actividade foi eliminada/sinalizada: a publicação dela sai (o trigger de apagar faz o resto). */
  async function apagarDaActividade(actividadeId) {
    const s = await refPub(actividadeId).get();
    if (!s.exists || s.data().actividadeId !== actividadeId) return { resultado: 'SEM_PUBLICACAO' };
    await refPub(actividadeId).delete();
    return { resultado: 'APAGADA' };
  }

  /** O perfil passou a privado: o que era público só fica para amigos. */
  async function restringirPublicacoes(uid) {
    let actualizadas = 0;
    await paginar(db.collection('publicacoes').where('autorId', '==', uid).where('visibilidade', '==', M.VISIBILIDADE.PUBLICA), M.LIMITES.LOTE_ESCRITAS, async docs => {
      const lote = db.batch();
      docs.forEach(d => lote.update(d.ref, { visibilidade: M.VISIBILIDADE.AMIGOS }));
      await lote.commit();
      actualizadas += docs.length;
    });
    return { actualizadas };
  }

  return {
    publicarActividade, publicarDica, partilhar,
    distribuir, preencherDeAutor, removerItensDoAutor, removerDosFeeds,
    recalcularContadores, recalcularNumPublicacoes,
    limparPublicacaoApagada, propagarPerfil, restringirPublicacoes, apagarDaActividade,
    paginar,
  };
}

module.exports = { criarServicoPublicacoes, MAX_IDADE_PUBLICACAO_MS, MAX_DICAS_POR_DIA };
