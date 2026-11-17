/**
 * Fase 12 - regras da subscrição e dos anúncios (firestore.rules), contra o EMULADOR:   npm run test:regras
 * O dono lê a sua subscrição; o admin lista as de todos (consulta de grupo); NINGUÉM escreve a partir do cliente.
 * Anúncios: autenticados só lêem os ACTIVOS; o admin lê todos; ninguém escreve.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, collectionGroup, query, where, orderBy, limit, Timestamp } = require('firebase/firestore');

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-deeko', firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') } });
});
afterAll(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const fim = Timestamp.fromMillis(Date.now() + 86400000);
    await setDoc(doc(db, 'utilizadores', 'ana', 'subscricao', 'actual'), { planoId: 'mensal', planoNome: 'Mensal', estado: 'ACTIVA', fim });
    await setDoc(doc(db, 'utilizadores', 'bia', 'subscricao', 'actual'), { planoId: 'anual', planoNome: 'Anual', estado: 'EXPIRADA', fim: Timestamp.fromMillis(Date.now() - 86400000) });
    await setDoc(doc(db, 'anuncios', 'a1'), { anunciante: 'FitStore', texto: 'Promo', link: null, estado: 'ACTIVO', ordem: 0 });
    await setDoc(doc(db, 'anuncios', 'a2'), { anunciante: 'Velho', texto: 'Antigo', link: null, estado: 'INACTIVO', ordem: 1 });
  });
});
const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

describe('utilizadores/{uid}/subscricao/actual', () => {
  it('o dono lê a sua (em qualquer estado); os outros não', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'utilizadores', 'ana', 'subscricao', 'actual')));
    await assertSucceeds(getDoc(doc(como('bia'), 'utilizadores', 'bia', 'subscricao', 'actual')));
    await assertFails(getDoc(doc(como('bia'), 'utilizadores', 'ana', 'subscricao', 'actual')));
    await assertFails(getDoc(doc(anonimo(), 'utilizadores', 'ana', 'subscricao', 'actual')));
  });

  it('NEGA escrever: criar, prolongar, marcar activa, apagar — nem o dono, nem o admin', async () => {
    const longe = Timestamp.fromMillis(Date.now() + 9e11);
    for (const db of [como('bia'), como('staff', { admin: true })]) {
      await assertFails(setDoc(doc(db, 'utilizadores', 'bia', 'subscricao', 'actual'), { planoId: 'anual', estado: 'ACTIVA', fim: longe }));
      await assertFails(updateDoc(doc(db, 'utilizadores', 'bia', 'subscricao', 'actual'), { estado: 'ACTIVA', fim: longe }));
      await assertFails(deleteDoc(doc(db, 'utilizadores', 'bia', 'subscricao', 'actual')));
    }
  });
});

describe('consulta de grupo `subscricao` (back-office)', () => {
  it('o admin lista as de todos', async () => {
    const snap = await assertSucceeds(getDocs(query(collectionGroup(como('staff', { admin: true }), 'subscricao'), orderBy('fim', 'desc'), limit(500))));
    expect(snap.docs.map(d => d.ref.parent.parent.id).sort()).toEqual(['ana', 'bia']);
  });
  it('moderador, parceiros, utilizador normal e anónimo não listam', async () => {
    for (const db of [como('mod', { moderador: true }), como('par', { parceiros: true }), como('ana'), anonimo()]) {
      await assertFails(getDocs(query(collectionGroup(db, 'subscricao'), limit(10))));
      await assertFails(getDocs(query(collectionGroup(db, 'subscricao'), where('estado', '==', 'ACTIVA'))));
    }
  });
});

describe('anuncios/{id}', () => {
  it('a app (autenticada) lê só os ACTIVOS; o admin lê todos', async () => {
    const snap = await assertSucceeds(getDocs(query(collection(como('ana'), 'anuncios'), where('estado', '==', 'ACTIVO'))));
    expect(snap.docs.map(d => d.id)).toEqual(['a1']);
    await assertSucceeds(getDoc(doc(como('ana'), 'anuncios', 'a1')));
    await assertFails(getDoc(doc(como('ana'), 'anuncios', 'a2')));
    await assertFails(getDocs(collection(como('ana'), 'anuncios')));
    await assertSucceeds(getDocs(collection(como('staff', { admin: true }), 'anuncios')));
    await assertFails(getDoc(doc(anonimo(), 'anuncios', 'a1')));
  });
  it('NEGA escrever (o back-office passa pela Function auditada)', async () => {
    for (const db of [como('ana'), como('staff', { admin: true })]) {
      await assertFails(setDoc(doc(db, 'anuncios', 'novo'), { anunciante: 'X', texto: 'Compra já', estado: 'ACTIVO' }));
      await assertFails(updateDoc(doc(db, 'anuncios', 'a1'), { texto: 'Outro' }));
      await assertFails(deleteDoc(doc(db, 'anuncios', 'a1')));
    }
  });
});
