'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Matanga (clubes) - Fase 9. TUDO o que muda a pertença (entrar, sair, convidar, remover, transferir posse) passa por
 * aqui, em transacções: o cliente nunca escreve nestas colecções (firestore.rules nega-o).
 *
 *   matangas/{id}                    dados públicos + contadores (`numKamones`, `numPedidos`)
 *   matangas/{id}/kamones/{uid}      quem é Kamone e com que papel (DONO | ADMIN | MEMBRO)
 *   matangas/{id}/pedidos/{uid}      PEDIDO (quer entrar) ou CONVITE (foi convidado) - um por pessoa
 *   matangas/{id}/segredos/codigo    código de convite (só os Kamones o leem)
 *   codigosMatanga/{codigo}          { matangaId }: índice do código (único; só o servidor lê/escreve)
 *
 * REGRAS DE NEGÓCIO
 *  - Aberta: qualquer pessoa entra. Só por convite (`privada`): entra-se com convite aceite, com o código, ou com
 *    pedido aprovado por um administrador. A Matanga privada continua a aparecer na lista (nome, tipo, local).
 *  - O DONO não sai: transfere a posse (ou elimina a Matanga). Só o dono nomeia/retira administradores,
 *    remove administradores e transfere a posse. Um administrador remove membros e decide pedidos.
 *  - Bloqueios (Fase 7) impedem convidar e responder entre as duas pessoas.
 *  - Os contadores mudam na MESMA transacção que o documento de pertença: nunca divergem.
 *  - Sair/ser removido dispara a limpeza do acesso (ver limpeza.js): as inscrições em eventos só para Kamones
 *    dessa Matanga são canceladas. Essa limpeza é idempotente e corre também por trigger.
 *
 * Dependências injectadas: db, agora, haBloqueio (Fase 7), bucket ({ deleteFiles }), aleatorio, permitirHttp, log.
 */
const NAO_POSSIVEL = 'Não é possível realizar esta operação com este utilizador.';
const refMatanga = (db, id) => db.doc(`matangas/${id}`);
const refKamone = (db, id, uid) => db.doc(`matangas/${id}/kamones/${uid}`);
const refPedido = (db, id, uid) => db.doc(`matangas/${id}/pedidos/${uid}`);
const refCodigoSecreto = (db, id) => db.doc(`matangas/${id}/segredos/codigo`);
const refIndiceCodigo = (db, codigo) => db.doc(`codigosMatanga/${codigo}`);
const refPerfil = (db, uid) => db.doc(`perfisPublicos/${uid}`);
const n = v => (Number.isFinite(v) ? v : 0);

function criarServicoMatangas({ db, agora = Date.now, haBloqueio = async () => false, bucket = null, aleatorio = Math.random, permitirHttp = false, log = console }) {
  const instante = () => new Date(agora());

  /** O id da Matanga começa pelo uid de quem a cria: as regras do Storage dispensam ler o Firestore (como nas publicações). */
  const idDoCriador = (uid, id) => typeof id === 'string' && id.startsWith(`${uid}-`) && /^[A-Za-z0-9_-]{8,120}$/.test(id);

  /** A capa tem de ser um ficheiro DESTA Matanga no Storage do projecto (não um URL qualquer). */
  function capaValida(url, id) {
    const u = M.urlOuNulo(url, 'capaUrl');
    if (u == null) return null;
    const esperado = `/o/matangas%2F${encodeURIComponent(id)}%2F`;
    const origemOk = /^https:\/\/(firebasestorage\.googleapis\.com\/v0\/b\/[^/]+|storage\.googleapis\.com\/[^/]+)/.test(u) || (permitirHttp && /^https?:\/\/(127\.0\.0\.1|localhost|10\.0\.2\.2)/.test(u));
    if (!origemOk || !u.includes(esperado)) throw new HttpsError('invalid-argument', 'capaUrl: tem de ser uma imagem desta Matanga.');
    return u;
  }

  /** Perfil público e conta de quem actua (nome/foto para a lista de Kamones). Suspensos não participam. */
  async function pessoa(uid, leitor = null) {
    const [p, u] = await Promise.all([(leitor ?? refPerfil(db, uid)).get(), db.doc(`utilizadores/${uid}`).get()]);
    if (!p.exists || !u.exists) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
    if (u.data().desactivada === true || p.data().suspenso === true) throw new HttpsError('permission-denied', 'Conta desactivada.');
    return { nome: p.data().nome ?? 'Atleta', avatarUrl: p.data().avatarUrl ?? null };
  }

  const dadosKamone = (matangaId, uid, p, papel, entrouPor, quando) => ({
    uid, matangaId, nome: p.nome, avatarUrl: p.avatarUrl, papel, entrouPor, desde: quando,
  });

  const exigirActiva = m => {
    if (!m.exists || m.data().estado === M.ESTADO_MATANGA.REMOVIDA) throw new HttpsError('not-found', 'Esta Matanga não está disponível.');
  };

  async function exigirPapel(t, matangaId, uid, papeis) {
    const k = await t.get(refKamone(db, matangaId, uid));
    if (!k.exists || !papeis.includes(k.data().papel)) throw new HttpsError('permission-denied', 'Só os administradores da Matanga podem fazer isto.');
    return k.data();
  }

  async function contarMatangasDe(uid) {
    return (await db.collectionGroup('kamones').where('uid', '==', uid).count().get()).data().count;
  }

  // -------------------------------------------------------------------------------- criar
  /** Cria a Matanga; quem a cria fica como DONO e primeiro Kamone. `id` vem do telemóvel (a capa é enviada antes). */
  async function criar(uid, dados = {}) {
    M.exigirId(uid);
    const id = dados.id;
    if (!idDoCriador(uid, id)) throw new HttpsError('invalid-argument', 'id inválido (tem de começar pelo teu uid).');
    const campos = M.validarDadosMatanga(dados);
    campos.capaUrl = capaValida(dados.capaUrl, id);
    const p = await pessoa(uid);

    const donas = (await db.collection('matangas').where('donoId', '==', uid).count().get()).data().count;
    if (donas >= M.LIMITES.MAX_MATANGAS_POR_DONO) throw new HttpsError('resource-exhausted', `Já tens ${M.LIMITES.MAX_MATANGAS_POR_DONO} Matangas. Elimina uma para criares outra.`);
    if ((await contarMatangasDe(uid)) >= M.LIMITES.MAX_MATANGAS_POR_UTILIZADOR) throw new HttpsError('resource-exhausted', 'Estás em demasiadas Matangas.');

    // O código é único (índice `codigosMatanga`): tenta-se de novo se houver colisão.
    let codigo = null;
    const quando = instante();
    for (let i = 0; i < 8 && !codigo; i += 1) {
      const tentativa = M.gerarCodigo('MAT', 6, aleatorio);
      try {
        await db.runTransaction(async t => {
          if ((await t.get(refMatanga(db, id))).exists) throw new HttpsError('already-exists', 'Esta Matanga já existe.');
          if ((await t.get(refIndiceCodigo(db, tentativa))).exists) throw Object.assign(new Error('colisão'), { colisao: true });
          t.create(refMatanga(db, id), {
            ...campos, donoId: uid, donoNome: p.nome, numKamones: 1, numPedidos: 0, estado: M.ESTADO_MATANGA.ACTIVA, criadoEm: quando, actualizadoEm: quando,
          });
          t.create(refKamone(db, id, uid), dadosKamone(id, uid, p, M.PAPEL.DONO, 'CRIADOR', quando));
          t.create(refCodigoSecreto(db, id), { codigo: tentativa });
          t.create(refIndiceCodigo(db, tentativa), { matangaId: id });
        });
        codigo = tentativa;
      } catch (erro) {
        if (!erro?.colisao) throw erro;
      }
    }
    if (!codigo) throw new HttpsError('aborted', 'Não foi possível gerar o código. Tenta novamente.');
    return { resultado: 'CRIADA', id, codigo };
  }

  // -------------------------------------------------------------------------------- editar
  async function editar(uid, matangaId, dados = {}) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    const campos = M.validarDadosMatanga(dados, { parcial: true });
    if (Object.prototype.hasOwnProperty.call(dados, 'capaUrl')) campos.capaUrl = capaValida(dados.capaUrl, matangaId);
    if (!Object.keys(campos).length) throw new HttpsError('invalid-argument', 'Nada para alterar.');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      exigirActiva(m);
      await exigirPapel(t, matangaId, uid, [M.PAPEL.DONO, M.PAPEL.ADMIN]);
      t.update(refMatanga(db, matangaId), { ...campos, actualizadoEm: instante() });
      return { resultado: 'EDITADA', campos: Object.keys(campos) };
    });
  }

  // ------------------------------------------------------------------------------ pertença
  /**
   * Cria o Kamone dentro de uma transacção (as leituras já foram feitas pelo chamador).
   * `m`, `k`, `ped` são snapshots já lidos. Devolve true se entrou agora.
   */
  function juntarNaTransaccao(t, { matangaId, uid, m, k, ped, p, papel = M.PAPEL.MEMBRO, entrouPor }) {
    if (k.exists) return false;
    const total = n(m.data().numKamones);
    if (total >= M.LIMITES.MAX_KAMONES) throw new HttpsError('resource-exhausted', 'Esta Matanga já atingiu o número máximo de Kamones.');
    const quando = instante();
    t.create(refKamone(db, matangaId, uid), dadosKamone(matangaId, uid, p, papel, entrouPor, quando));
    const alteracoes = { numKamones: total + 1, actualizadoEm: quando };
    if (ped?.exists) {
      t.delete(refPedido(db, matangaId, uid));
      if (ped.data().tipo === M.TIPO_PEDIDO.PEDIDO) alteracoes.numPedidos = Math.max(0, n(m.data().numPedidos) - 1);
    }
    t.update(refMatanga(db, matangaId), alteracoes);
    return true;
  }

  /**
   * Entrar. Aberta: entra já. Só por convite: com CONVITE pendente entra; senão fica um PEDIDO por decidir.
   * Resultados: ENTROU | JA_E_KAMONE | PEDIDO_ENVIADO | PEDIDO_JA_ENVIADO
   */
  async function entrar(uid, matangaId) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    const p = await pessoa(uid);
    const donoId = (await refMatanga(db, matangaId).get()).data()?.donoId;
    if (donoId && donoId !== uid && (await haBloqueio(uid, donoId))) throw new HttpsError('not-found', 'Esta Matanga não está disponível.');
    if ((await contarMatangasDe(uid)) >= M.LIMITES.MAX_MATANGAS_POR_UTILIZADOR) throw new HttpsError('resource-exhausted', 'Estás em demasiadas Matangas.');

    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const k = await t.get(refKamone(db, matangaId, uid));
      const ped = await t.get(refPedido(db, matangaId, uid));
      if (m.exists && m.data().estado === M.ESTADO_MATANGA.EM_REVISAO && !k.exists) throw new HttpsError('not-found', 'Esta Matanga não está disponível.');
      exigirActiva(m);
      if (k.exists) return { resultado: 'JA_E_KAMONE' };
      const convite = ped.exists && ped.data().tipo === M.TIPO_PEDIDO.CONVITE;
      if (!m.data().privada || convite) {
        juntarNaTransaccao(t, { matangaId, uid, m, k, ped, p, entrouPor: convite ? 'CONVITE' : 'LIVRE' });
        return { resultado: 'ENTROU' };
      }
      if (ped.exists) return { resultado: 'PEDIDO_JA_ENVIADO' };
      t.create(refPedido(db, matangaId, uid), { uid, matangaId, tipo: M.TIPO_PEDIDO.PEDIDO, nome: p.nome, avatarUrl: p.avatarUrl, porUid: uid, criadoEm: instante() });
      t.update(refMatanga(db, matangaId), { numPedidos: n(m.data().numPedidos) + 1 });
      return { resultado: 'PEDIDO_ENVIADO' };
    });
  }

  /** Entrar com o código (mesmo numa Matanga privada). */
  async function entrarPorCodigo(uid, codigoTexto) {
    M.exigirId(uid);
    const codigo = M.codigoCanonico(codigoTexto);
    if (!codigo) throw new HttpsError('invalid-argument', 'Código inválido.');
    const ind = await refIndiceCodigo(db, codigo).get();
    if (!ind.exists) throw new HttpsError('not-found', 'Não encontrámos nenhuma Matanga com esse código.');
    const matangaId = ind.data().matangaId;
    const p = await pessoa(uid);
    const donoId = (await refMatanga(db, matangaId).get()).data()?.donoId;
    if (donoId && donoId !== uid && (await haBloqueio(uid, donoId))) throw new HttpsError('not-found', 'Não encontrámos nenhuma Matanga com esse código.');
    if ((await contarMatangasDe(uid)) >= M.LIMITES.MAX_MATANGAS_POR_UTILIZADOR) throw new HttpsError('resource-exhausted', 'Estás em demasiadas Matangas.');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const k = await t.get(refKamone(db, matangaId, uid));
      const ped = await t.get(refPedido(db, matangaId, uid));
      if (!m.exists || m.data().estado !== M.ESTADO_MATANGA.ACTIVA) throw new HttpsError('not-found', 'Não encontrámos nenhuma Matanga com esse código.');
      if (k.exists) return { resultado: 'JA_E_KAMONE', matangaId };
      juntarNaTransaccao(t, { matangaId, uid, m, k, ped, p, entrouPor: 'CODIGO' });
      return { resultado: 'ENTROU', matangaId };
    });
  }

  /** Sair. O dono não sai (transfere a posse ou elimina). */
  async function sair(uid, matangaId) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const k = await t.get(refKamone(db, matangaId, uid));
      if (!m.exists || !k.exists) return { resultado: 'NAO_E_KAMONE' };
      if (k.data().papel === M.PAPEL.DONO) throw new HttpsError('failed-precondition', 'O dono não pode sair: transfere a posse a outro Kamone ou elimina a Matanga.');
      t.delete(refKamone(db, matangaId, uid));
      t.update(refMatanga(db, matangaId), { numKamones: Math.max(0, n(m.data().numKamones) - 1), actualizadoEm: instante() });
      return { resultado: 'SAIU' };
    });
  }

  /** Cancela o pedido de entrada (ou recusa um convite) de quem actua. */
  async function cancelarPedido(uid, matangaId) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const ped = await t.get(refPedido(db, matangaId, uid));
      if (!ped.exists) return { resultado: 'SEM_PEDIDO' };
      t.delete(refPedido(db, matangaId, uid));
      if (ped.data().tipo === M.TIPO_PEDIDO.PEDIDO && m.exists) t.update(refMatanga(db, matangaId), { numPedidos: Math.max(0, n(m.data().numPedidos) - 1) });
      return { resultado: 'CANCELADO' };
    });
  }

  // ------------------------------------------------------------------------------ convites
  /**
   * Convidar. Qualquer Kamone convida para uma Matanga aberta; só administradores para uma privada.
   * Se a pessoa já tinha pedido para entrar, convidar equivale a aceitar o pedido.
   */
  async function convidar(uid, matangaId, alvoUid) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    M.exigirId(alvoUid, 'uid');
    if (uid === alvoUid) throw new HttpsError('invalid-argument', 'Não podes convidar-te a ti próprio.');
    if (await haBloqueio(uid, alvoUid)) throw new HttpsError('failed-precondition', NAO_POSSIVEL);
    const alvo = await pessoa(alvoUid).catch(erro => {
      if (erro?.code === 'permission-denied' || erro?.code === 'failed-precondition') throw new HttpsError('not-found', 'Utilizador não encontrado.');
      throw erro;
    });
    const eu = await pessoa(uid);

    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const kEu = await t.get(refKamone(db, matangaId, uid));
      const kAlvo = await t.get(refKamone(db, matangaId, alvoUid));
      const ped = await t.get(refPedido(db, matangaId, alvoUid));
      exigirActiva(m);
      if (m.data().estado !== M.ESTADO_MATANGA.ACTIVA) throw new HttpsError('failed-precondition', 'Esta Matanga está em revisão.');
      if (!kEu.exists) throw new HttpsError('permission-denied', 'Só os Kamones podem convidar.');
      if (m.data().privada && kEu.data().papel === M.PAPEL.MEMBRO) throw new HttpsError('permission-denied', 'Nesta Matanga só os administradores convidam.');
      if (kAlvo.exists) return { resultado: 'JA_E_KAMONE' };
      if (ped.exists && ped.data().tipo === M.TIPO_PEDIDO.CONVITE) return { resultado: 'JA_CONVIDADO' };
      if (ped.exists) {
        juntarNaTransaccao(t, { matangaId, uid: alvoUid, m, k: kAlvo, ped, p: alvo, entrouPor: 'PEDIDO_ACEITE' });
        return { resultado: 'ENTROU' };
      }
      t.create(refPedido(db, matangaId, alvoUid), {
        uid: alvoUid, matangaId, tipo: M.TIPO_PEDIDO.CONVITE, nome: alvo.nome, avatarUrl: alvo.avatarUrl,
        porUid: uid, porNome: eu.nome, criadoEm: instante(),
      });
      return { resultado: 'CONVIDADO' };
    });
  }

  /** O convidado aceita ou recusa. */
  async function responderConvite(uid, matangaId, aceitar) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    if (!aceitar) return cancelarPedido(uid, matangaId);
    const p = await pessoa(uid);
    if ((await contarMatangasDe(uid)) >= M.LIMITES.MAX_MATANGAS_POR_UTILIZADOR) throw new HttpsError('resource-exhausted', 'Estás em demasiadas Matangas.');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const k = await t.get(refKamone(db, matangaId, uid));
      const ped = await t.get(refPedido(db, matangaId, uid));
      exigirActiva(m);
      if (k.exists) return { resultado: 'JA_E_KAMONE' };
      if (!ped.exists || ped.data().tipo !== M.TIPO_PEDIDO.CONVITE) throw new HttpsError('not-found', 'Este convite já não está disponível.');
      if (m.data().estado !== M.ESTADO_MATANGA.ACTIVA) throw new HttpsError('failed-precondition', 'Esta Matanga está em revisão.');
      juntarNaTransaccao(t, { matangaId, uid, m, k, ped, p, entrouPor: 'CONVITE' });
      return { resultado: 'ENTROU' };
    });
  }

  /** Um administrador aceita ou recusa o pedido de entrada de `alvoUid`. */
  async function responderPedido(uid, matangaId, alvoUid, aceitar) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    M.exigirId(alvoUid, 'uid');
    const alvo = aceitar ? await pessoa(alvoUid).catch(() => null) : null;
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const k = await t.get(refKamone(db, matangaId, alvoUid));
      const ped = await t.get(refPedido(db, matangaId, alvoUid));
      exigirActiva(m);
      await exigirPapel(t, matangaId, uid, [M.PAPEL.DONO, M.PAPEL.ADMIN]);
      if (!ped.exists || ped.data().tipo !== M.TIPO_PEDIDO.PEDIDO) throw new HttpsError('not-found', 'Este pedido já não existe.');
      if (!aceitar) {
        t.delete(refPedido(db, matangaId, alvoUid));
        t.update(refMatanga(db, matangaId), { numPedidos: Math.max(0, n(m.data().numPedidos) - 1) });
        return { resultado: 'RECUSADO' };
      }
      if (!alvo) {
        t.delete(refPedido(db, matangaId, alvoUid));
        t.update(refMatanga(db, matangaId), { numPedidos: Math.max(0, n(m.data().numPedidos) - 1) });
        return { resultado: 'RECUSADO' }; // a conta já não existe ou está suspensa
      }
      juntarNaTransaccao(t, { matangaId, uid: alvoUid, m, k, ped, p: alvo, entrouPor: 'PEDIDO_ACEITE' });
      return { resultado: 'ACEITE' };
    });
  }

  // ---------------------------------------------------------------------------- gestão
  /** Remover um Kamone: o administrador remove membros; o dono também remove administradores. O dono nunca é removido. */
  async function remover(uid, matangaId, alvoUid) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    M.exigirId(alvoUid, 'uid');
    if (uid === alvoUid) throw new HttpsError('invalid-argument', 'Para saíres usa “Sair da Matanga”.');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const kAlvo = await t.get(refKamone(db, matangaId, alvoUid));
      exigirActiva(m);
      const eu = await exigirPapel(t, matangaId, uid, [M.PAPEL.DONO, M.PAPEL.ADMIN]);
      if (!kAlvo.exists) return { resultado: 'NAO_E_KAMONE' };
      const papelAlvo = kAlvo.data().papel;
      if (papelAlvo === M.PAPEL.DONO) throw new HttpsError('permission-denied', 'O dono não pode ser removido.');
      if (papelAlvo === M.PAPEL.ADMIN && eu.papel !== M.PAPEL.DONO) throw new HttpsError('permission-denied', 'Só o dono remove administradores.');
      t.delete(refKamone(db, matangaId, alvoUid));
      t.update(refMatanga(db, matangaId), { numKamones: Math.max(0, n(m.data().numKamones) - 1), actualizadoEm: instante() });
      return { resultado: 'REMOVIDO' };
    });
  }

  /** Só o dono promove a administrador ou retira o cargo. */
  async function definirPapel(uid, matangaId, alvoUid, papel) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    M.exigirId(alvoUid, 'uid');
    if (![M.PAPEL.ADMIN, M.PAPEL.MEMBRO].includes(papel)) throw new HttpsError('invalid-argument', 'papel tem de ser ADMIN ou MEMBRO.');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const kAlvo = await t.get(refKamone(db, matangaId, alvoUid));
      exigirActiva(m);
      await exigirPapel(t, matangaId, uid, [M.PAPEL.DONO]);
      if (!kAlvo.exists) throw new HttpsError('not-found', 'Essa pessoa não é Kamone desta Matanga.');
      if (kAlvo.data().papel === M.PAPEL.DONO) throw new HttpsError('failed-precondition', 'O dono já tem todos os poderes.');
      if (kAlvo.data().papel === papel) return { resultado: 'SEM_ALTERACAO' };
      t.update(refKamone(db, matangaId, alvoUid), { papel });
      return { resultado: 'ALTERADO', papel };
    });
  }

  /** Transferir a posse: o novo dono tem de ser Kamone; o antigo passa a administrador. Uma só transacção. */
  async function transferirPosse(uid, matangaId, novoDonoUid) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    M.exigirId(novoDonoUid, 'uid');
    if (uid === novoDonoUid) throw new HttpsError('invalid-argument', 'Já és o dono.');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      const kNovo = await t.get(refKamone(db, matangaId, novoDonoUid));
      exigirActiva(m);
      await exigirPapel(t, matangaId, uid, [M.PAPEL.DONO]);
      if (!kNovo.exists) throw new HttpsError('failed-precondition', 'O novo dono tem de ser Kamone desta Matanga.');
      t.update(refKamone(db, matangaId, uid), { papel: M.PAPEL.ADMIN });
      t.update(refKamone(db, matangaId, novoDonoUid), { papel: M.PAPEL.DONO });
      t.update(refMatanga(db, matangaId), { donoId: novoDonoUid, donoNome: kNovo.data().nome ?? null, actualizadoEm: instante() });
      return { resultado: 'TRANSFERIDA', novoDonoUid };
    });
  }

  /** Renova o código de convite (o antigo deixa de funcionar). Administradores. */
  async function renovarCodigo(uid, matangaId) {
    M.exigirId(uid);
    M.exigirId(matangaId, 'matangaId');
    for (let i = 0; i < 8; i += 1) {
      const novo = M.gerarCodigo('MAT', 6, aleatorio);
      try {
        return await db.runTransaction(async t => {
          const m = await t.get(refMatanga(db, matangaId));
          const antigo = await t.get(refCodigoSecreto(db, matangaId));
          const colide = await t.get(refIndiceCodigo(db, novo));
          exigirActiva(m);
          await exigirPapel(t, matangaId, uid, [M.PAPEL.DONO, M.PAPEL.ADMIN]);
          if (colide.exists) throw Object.assign(new Error('colisão'), { colisao: true });
          if (antigo.exists) t.delete(refIndiceCodigo(db, antigo.data().codigo));
          t.set(refCodigoSecreto(db, matangaId), { codigo: novo });
          t.create(refIndiceCodigo(db, novo), { matangaId });
          return { resultado: 'RENOVADO', codigo: novo };
        });
      } catch (erro) {
        if (!erro?.colisao) throw erro;
      }
    }
    throw new HttpsError('aborted', 'Não foi possível gerar o código. Tenta novamente.');
  }

  // ------------------------------------------------------------------------------ eliminar
  /**
   * Elimina a Matanga e tudo o que é dela (Kamones, pedidos, código, ficheiros). Os eventos ligados são tratados
   * pela `limpeza` (cancela os só-para-Kamones e solta os restantes) ANTES de se apagar - por isso recebe-a.
   */
  async function eliminar(uid, matangaId, { aoApagar = async () => {}, autorizadoPor = null } = {}) {
    M.exigirId(matangaId, 'matangaId');
    const m = await refMatanga(db, matangaId).get();
    if (!m.exists) return { resultado: 'JA_NAO_EXISTE' };
    if (!autorizadoPor) {
      M.exigirId(uid);
      const k = await refKamone(db, matangaId, uid).get();
      if (!k.exists || k.data().papel !== M.PAPEL.DONO) throw new HttpsError('permission-denied', 'Só o dono pode eliminar a Matanga.');
    }
    await aoApagar(matangaId);
    // Marca primeiro (a Matanga some das listas mesmo que a limpeza demore) e só depois apaga as sub-colecções.
    await refMatanga(db, matangaId).update({ estado: M.ESTADO_MATANGA.REMOVIDA, actualizadoEm: instante() });
    const apagados = await apagarSubcolecoes(matangaId);
    const cod = await refCodigoSecreto(db, matangaId).get();
    if (cod.exists) await refIndiceCodigo(db, cod.data().codigo).delete();
    await refCodigoSecreto(db, matangaId).delete().catch(() => {});
    if (bucket) await bucket.deleteFiles({ prefix: `matangas/${matangaId}/` }).catch(erro => log.warn?.(`[matangas] ficheiros de ${matangaId}: ${erro?.message ?? erro}`));
    await refMatanga(db, matangaId).delete();
    return { resultado: 'ELIMINADA', ...apagados };
  }

  async function apagarSubcolecoes(matangaId) {
    const total = { kamones: 0, pedidos: 0 };
    for (const nome of ['kamones', 'pedidos']) {
      for (;;) {
        const pagina = await db.collection(`matangas/${matangaId}/${nome}`).limit(M.LIMITES.LOTE).get();
        if (!pagina.docs.length) break;
        const lote = db.batch();
        pagina.docs.forEach(d => lote.delete(d.ref));
        await lote.commit();
        total[nome] += pagina.docs.length;
        if (pagina.docs.length < M.LIMITES.LOTE) break;
      }
    }
    return total;
  }

  /** Moderação (Fase 9): o back-office suspende / reactiva / remove uma Matanga (chamado pela Function admin, que audita). */
  async function moderar(matangaId, estado) {
    M.exigirId(matangaId, 'matangaId');
    if (![M.ESTADO_MATANGA.ACTIVA, M.ESTADO_MATANGA.EM_REVISAO, M.ESTADO_MATANGA.REMOVIDA].includes(estado)) throw new HttpsError('invalid-argument', 'estado inválido.');
    return db.runTransaction(async t => {
      const m = await t.get(refMatanga(db, matangaId));
      if (!m.exists) throw new HttpsError('not-found', 'Matanga inexistente.');
      if (m.data().estado === estado) return { resultado: 'SEM_ALTERACAO', estado };
      t.update(refMatanga(db, matangaId), { estado, moderadaEm: instante(), actualizadoEm: instante() });
      return { resultado: 'ALTERADA', antes: m.data().estado, estado };
    });
  }

  /** Recalcula os contadores a partir dos documentos (depois de uma conta eliminada, ou à mão no back-office). */
  async function recalcularContadores(matangaId) {
    const [k, p] = await Promise.all([
      db.collection(`matangas/${matangaId}/kamones`).count().get(),
      db.collection(`matangas/${matangaId}/pedidos`).where('tipo', '==', M.TIPO_PEDIDO.PEDIDO).count().get(),
    ]);
    const m = await refMatanga(db, matangaId).get();
    if (!m.exists) return { resultado: 'INEXISTENTE' };
    await refMatanga(db, matangaId).update({ numKamones: k.data().count, numPedidos: p.data().count });
    return { resultado: 'RECALCULADO', numKamones: k.data().count, numPedidos: p.data().count };
  }

  return {
    criar, editar, entrar, entrarPorCodigo, sair, cancelarPedido, convidar, responderConvite, responderPedido,
    remover, definirPapel, transferirPosse, renovarCodigo, eliminar, moderar, recalcularContadores, idDoCriador,
  };
}

module.exports = { criarServicoMatangas, NAO_POSSIVEL };
