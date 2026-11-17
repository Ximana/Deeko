'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const V = require('../admin/validacao');
const { PAPEL } = require('../admin/papeis');
const M = require('./modelo');

/**
 * Operadores do balcão (Fase 10): as pessoas, do lado do parceiro, que validam os códigos dos resgates.
 *
 *   parceiros/{id}/operadores/{uid}   { uid, email, nome, activo, desdeEm, adicionadoPor, actualizadoEm }
 *   claim `balcao` no Firebase Auth   dá acesso ao ecrã «Balcão» do back-office (e só a esse)
 *
 * Fluxo combinado com o parceiro (ver docs/12. VALIDACAO_FASE10.md §2):
 *   1. o parceiro indica quem atende no balcão (conta com email verificado: basta registar-se na app);
 *   2. a equipa Deeko (papel admin ou parceiros) acrescenta-a aqui como operador DESSE parceiro;
 *   3. a pessoa entra no back-office com a sua conta, abre «Balcão», lê o QR (câmara) ou digita o código do cliente,
 *      confere os dados (recompensa, nome abreviado, validade) e confirma. O resgate passa a UTILIZADO.
 * Um operador só trata códigos DO SEU parceiro (o servidor confere em `resgates/{id}.parceiroId`). A claim sincroniza-se:
 * ao retirar o último parceiro de um operador, perde a claim e as sessões abertas.
 *
 * Dependências: db, auth (Firebase Admin Auth), agora.
 */
function criarServicoOperadores({ db, auth, agora = Date.now }) {
  const ref = (parceiroId, uid) => db.doc(`parceiros/${parceiroId}/operadores/${uid}`);

  async function conta(email) {
    if (typeof email !== 'string' || !email.includes('@')) throw V.invalido('Indica o email da conta do operador.');
    try {
      return await auth.getUserByEmail(email.trim().toLowerCase());
    } catch {
      throw new HttpsError('not-found', 'Não existe nenhuma conta com este email. A pessoa tem de se registar na app primeiro.');
    }
  }

  /** Acrescenta (activo = true) ou desactiva um operador do parceiro. */
  async function definir({ parceiroId, email, activo }) {
    M.exigirId(parceiroId, 'parceiroId');
    const activar = V.booleano(activo, 'activo');
    const parceiro = await db.doc(`parceiros/${parceiroId}`).get();
    if (!parceiro.exists) throw new HttpsError('not-found', 'O parceiro não existe.');
    const c = await conta(email);
    if (c.disabled) throw new HttpsError('failed-precondition', 'A conta está desactivada.');
    if (activar && !c.emailVerified) throw new HttpsError('failed-precondition', 'O email da conta tem de estar verificado.');

    const antes = await ref(parceiroId, c.uid).get();
    const instante = new Date(agora());
    await ref(parceiroId, c.uid).set({
      uid: c.uid,
      email: c.email ?? null,
      nome: c.displayName ?? antes.data()?.nome ?? null,
      activo: activar,
      desdeEm: antes.data()?.desdeEm ?? instante,
      actualizadoEm: instante,
    });
    const claims = await sincronizarClaim(c);
    return { resultado: activar ? 'ACTIVADO' : 'DESACTIVADO', uid: c.uid, email: c.email ?? null, balcao: claims.balcao === true };
  }

  /** Garante que a claim `balcao` existe se (e só se) a conta é operador activo de algum parceiro. */
  async function sincronizarClaim(c) {
    const activos = await db.collectionGroup('operadores').where('uid', '==', c.uid).where('activo', '==', true).limit(1).get();
    const devia = activos.docs.length > 0;
    const actuais = c.customClaims ?? {};
    if ((actuais[PAPEL.BALCAO] === true) === devia) return actuais;
    const novas = { ...actuais };
    if (devia) novas[PAPEL.BALCAO] = true;
    else delete novas[PAPEL.BALCAO];
    await auth.setCustomUserClaims(c.uid, novas);
    // Retira o acesso já (se deixou de ser operador) ou faz a próxima renovação do token apanhar a claim.
    await auth.revokeRefreshTokens(c.uid);
    return novas;
  }

  async function listar({ parceiroId }) {
    M.exigirId(parceiroId, 'parceiroId');
    const snap = await db.collection(`parceiros/${parceiroId}/operadores`).get();
    const operadores = snap.docs.map(s => {
      const d = s.data();
      return { uid: s.id, email: d.email ?? null, nome: d.nome ?? null, activo: d.activo === true, desdeEmMs: M.emMs(d.desdeEm) };
    }).sort((a, b) => String(a.email).localeCompare(String(b.email)));
    return { operadores };
  }

  return { definir, listar, sincronizarClaim };
}

module.exports = { criarServicoOperadores };
