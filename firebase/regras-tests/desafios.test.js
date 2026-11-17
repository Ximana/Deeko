/**
 * Fase 6 - regras de desafios, participações e conquistas, contra o EMULADOR:   npm run test:regras
 *
 * Critérios: ninguém escreve (participar e o progresso são do servidor); cada um lê SÓ a sua
 * participação (por documento e pela consulta de grupo); conquistas só as do próprio.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, collectionGroup, query, where, Timestamp,
} = require('firebase/firestore');

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-deeko',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'desafios', 'd1'), { estado: 'ACTIVO', titulo: 'D1' });
    await setDoc(doc(db, 'desafios/d1/participantes/ana'), { uid: 'ana', desafioId: 'd1', progresso: 3, estado: 'EM_CURSO' });
    await setDoc(doc(db, 'desafios/d1/participantes/bia'), { uid: 'bia', desafioId: 'd1', progresso: 9, estado: 'EM_CURSO' });
    await setDoc(doc(db, 'desafios/d1/participantes/ana/contribuicoes/x'), { valor: 3 });
    await setDoc(doc(db, 'conquistas', 'on'), { estado: 'ACTIVO', titulo: 'Visível' });
    await setDoc(doc(db, 'conquistas', 'rasc'), { estado: 'RASCUNHO', titulo: 'Escondida' });
    await setDoc(doc(db, 'utilizadores/ana/conquistas/on'), { conquistaId: 'on', obtidaEm: Timestamp.now() });
  });
});

const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

describe('participações', () => {
  it('o dono lê a sua; não lê a dos outros nem anónimo', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'desafios/d1/participantes/ana')));
    await assertFails(getDoc(doc(como('ana'), 'desafios/d1/participantes/bia')));
    await assertFails(getDoc(doc(anonimo(), 'desafios/d1/participantes/ana')));
  });

  it('a consulta de grupo só funciona filtrada pelo próprio uid', async () => {
    const ana = como('ana');
    const minhas = await assertSucceeds(getDocs(query(collectionGroup(ana, 'participantes'), where('uid', '==', 'ana'))));
    expect(minhas.docs.map(d => d.id)).toEqual(['ana']);
    await assertFails(getDocs(query(collectionGroup(ana, 'participantes'), where('uid', '==', 'bia'))));
    await assertFails(getDocs(collectionGroup(ana, 'participantes')));
    await assertFails(getDocs(collection(ana, 'desafios/d1/participantes')));
  });

  it('o administrador lê todas (para acompanhar o desafio)', async () => {
    await assertSucceeds(getDocs(collection(como('chefe', { admin: true }), 'desafios/d1/participantes')));
    await assertFails(getDocs(collection(como('mod', { moderador: true }), 'desafios/d1/participantes')));
  });

  it('NINGUÉM escreve: nem participar, nem alterar o progresso, nem apagar - nem o administrador', async () => {
    for (const db of [como('ana'), como('bia'), como('chefe', { admin: true }), anonimo()]) {
      await assertFails(setDoc(doc(db, 'desafios/d1/participantes/novo'), { uid: 'novo', progresso: 0 }));
      await assertFails(setDoc(doc(db, 'desafios/d1/participantes/ana'), { uid: 'ana', progresso: 999 }));
      await assertFails(updateDoc(doc(db, 'desafios/d1/participantes/ana'), { progresso: 999, estado: 'CONCLUIDO' }));
      await assertFails(deleteDoc(doc(db, 'desafios/d1/participantes/ana')));
    }
  });

  it('as contribuições (prova do progresso) são fechadas', async () => {
    await assertFails(getDoc(doc(como('ana'), 'desafios/d1/participantes/ana/contribuicoes/x')));
    await assertFails(setDoc(doc(como('ana'), 'desafios/d1/participantes/ana/contribuicoes/y'), { valor: 1000 }));
  });
});

describe('conquistas', () => {
  it('a app lê só as definições ACTIVAS', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'conquistas/on')));
    await assertSucceeds(getDocs(query(collection(como('ana'), 'conquistas'), where('estado', '==', 'ACTIVO'))));
    await assertFails(getDoc(doc(como('ana'), 'conquistas/rasc')));
    await assertFails(getDocs(collection(como('ana'), 'conquistas')));
    await assertSucceeds(getDoc(doc(como('chefe', { admin: true }), 'conquistas/rasc')));
  });

  it('cada um lê só as suas conquistas obtidas; ninguém as escreve', async () => {
    await assertSucceeds(getDocs(collection(como('ana'), 'utilizadores/ana/conquistas')));
    await assertFails(getDocs(collection(como('bia'), 'utilizadores/ana/conquistas')));
    for (const db of [como('ana'), como('chefe', { admin: true })]) {
      await assertFails(setDoc(doc(db, 'utilizadores/ana/conquistas/falsa'), { conquistaId: 'falsa' }));
      await assertFails(deleteDoc(doc(db, 'utilizadores/ana/conquistas/on')));
      await assertFails(setDoc(doc(db, 'conquistas/nova'), { estado: 'ACTIVO', titulo: 'x' }));
    }
  });
});
