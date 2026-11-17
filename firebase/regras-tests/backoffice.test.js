/**
 * Fase 5 - regras do back-office (firestore.rules), contra o EMULADOR:   npm run test:regras
 *
 * Critérios: a app só vê o ACTIVO; a equipa vê o que o seu papel permite; NINGUÉM (nem admin)
 * escreve o catálogo, as regras ou a auditoria a partir do cliente - só as Functions (que auditam).
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, orderBy, limit, Timestamp,
} = require('firebase/firestore');

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-deeko',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => env.clearFirestore());

const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();
const admin = () => como('chefe', { admin: true });
const moderador = () => como('mod', { moderador: true });
const parceiros = () => como('parc', { parceiros: true });
const utilizador = () => como('ana');
const semRegras = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));

const CATALOGO = ['desafios', 'parceiros', 'recompensas', 'planosSubscricao'];

async function semear() {
  await semRegras(async db => {
    for (const c of CATALOGO) {
      await setDoc(doc(db, c, 'on'), { estado: 'ACTIVO', titulo: 'Visível' });
      await setDoc(doc(db, c, 'rascunho'), { estado: c === 'desafios' || c === 'recompensas' ? 'RASCUNHO' : 'INACTIVO', titulo: 'Escondido' });
    }
    await setDoc(doc(db, 'auditoria', 'a1'), { accao: 'X', quando: Timestamp.now(), entidadeTipo: 'plano' });
    await setDoc(doc(db, 'actividades', 'bia-1'), {
      utilizadorId: 'bia', estadoValidacao: 'SINALIZADA', criadoEm: Timestamp.now(), eliminada: false, inicio: Timestamp.now(),
    });
  });
}

describe.each(CATALOGO)('%s (catálogo)', colecao => {
  beforeEach(semear);

  it('a app lê o ACTIVO (por documento e em lista filtrada); anónimo não', async () => {
    await assertSucceeds(getDoc(doc(utilizador(), colecao, 'on')));
    await assertSucceeds(getDocs(query(collection(utilizador(), colecao), where('estado', '==', 'ACTIVO'))));
    await assertFails(getDoc(doc(anonimo(), colecao, 'on')));
  });

  it('a app NÃO vê rascunhos nem inactivos (nem a listar sem filtro)', async () => {
    await assertFails(getDoc(doc(utilizador(), colecao, 'rascunho')));
    await assertFails(getDocs(collection(utilizador(), colecao)));
  });

  it('NINGUÉM escreve do cliente - nem o administrador', async () => {
    for (const db of [utilizador(), admin(), moderador(), parceiros(), anonimo()]) {
      await assertFails(setDoc(doc(db, colecao, 'novo'), { estado: 'ACTIVO', titulo: 'x' }));
      await assertFails(updateDoc(doc(db, colecao, 'on'), { titulo: 'mudado' }));
      await assertFails(deleteDoc(doc(db, colecao, 'on')));
    }
  });
});

describe('quem vê tudo (rascunhos e inactivos)', () => {
  beforeEach(semear);

  it('admin vê tudo em todo o catálogo', async () => {
    for (const c of CATALOGO) {
      await assertSucceeds(getDoc(doc(admin(), c, 'rascunho')));
      await assertSucceeds(getDocs(collection(admin(), c)));
    }
  });

  it('`parceiros` vê parceiros e recompensas completos, mas não desafios nem planos', async () => {
    await assertSucceeds(getDocs(collection(parceiros(), 'parceiros')));
    await assertSucceeds(getDocs(collection(parceiros(), 'recompensas')));
    await assertFails(getDocs(collection(parceiros(), 'desafios')));
    await assertFails(getDocs(collection(parceiros(), 'planosSubscricao')));
  });

  it('`moderador` não vê rascunhos de nenhum catálogo', async () => {
    for (const c of CATALOGO) await assertFails(getDocs(collection(moderador(), c)));
  });

  it('uma claim com valor diferente de true não conta', async () => {
    const db = como('x', { admin: 'true', parceiros: 1, moderador: false });
    await assertFails(getDocs(collection(db, 'desafios')));
    await assertFails(getDocs(collection(db, 'recompensas')));
    await assertFails(getDocs(collection(db, 'auditoria')));
  });
});

describe('auditoria', () => {
  beforeEach(semear);

  it('só administradores lêem (documento, lista e filtros do painel)', async () => {
    await assertSucceeds(getDoc(doc(admin(), 'auditoria', 'a1')));
    await assertSucceeds(getDocs(query(collection(admin(), 'auditoria'), orderBy('quando', 'desc'), limit(50))));
    await assertSucceeds(getDocs(query(collection(admin(), 'auditoria'), where('entidadeTipo', '==', 'plano'), orderBy('quando', 'desc'))));
    for (const db of [utilizador(), moderador(), parceiros(), anonimo()]) {
      await assertFails(getDoc(doc(db, 'auditoria', 'a1')));
      await assertFails(getDocs(collection(db, 'auditoria')));
    }
  });

  it('ninguém escreve, altera ou apaga - nem o administrador', async () => {
    for (const db of [admin(), moderador(), utilizador(), anonimo()]) {
      await assertFails(addDoc(collection(db, 'auditoria'), { accao: 'FORJADA', quando: Timestamp.now() }));
      await assertFails(setDoc(doc(db, 'auditoria', 'a1'), { accao: 'ADULTERADA' }));
      await assertFails(updateDoc(doc(db, 'auditoria', 'a1'), { accao: 'ADULTERADA' }));
      await assertFails(deleteDoc(doc(db, 'auditoria', 'a1')));
    }
  });
});

describe('actividades sinalizadas (moderação)', () => {
  beforeEach(semear);

  it('moderador e admin listam por estado e lêem qualquer actividade', async () => {
    for (const db of [moderador(), admin()]) {
      await assertSucceeds(getDocs(query(collection(db, 'actividades'), where('estadoValidacao', '==', 'SINALIZADA'), orderBy('criadoEm', 'desc'), limit(50))));
      await assertSucceeds(getDoc(doc(db, 'actividades', 'bia-1')));
    }
  });

  it('um utilizador normal e `parceiros` não vêem as dos outros', async () => {
    for (const db of [utilizador(), parceiros()]) {
      await assertFails(getDocs(query(collection(db, 'actividades'), where('estadoValidacao', '==', 'SINALIZADA'))));
      await assertFails(getDoc(doc(db, 'actividades', 'bia-1')));
    }
  });

  it('o moderador só LÊ: não altera estado, pontos nem elimina', async () => {
    const db = moderador();
    await assertFails(updateDoc(doc(db, 'actividades', 'bia-1'), { estadoValidacao: 'VALIDA' }));
    await assertFails(updateDoc(doc(db, 'actividades', 'bia-1'), { pontosGanhos: 9999 }));
    await assertFails(deleteDoc(doc(db, 'actividades', 'bia-1')));
  });

  it('moderador NÃO lê perfis privados, livro de pontos nem NIFs (só pela Function, mascarado)', async () => {
    await semRegras(async db => {
      await setDoc(doc(db, 'utilizadores', 'bia'), { nome: 'Bia', nif: '123456789' });
      await setDoc(doc(db, 'utilizadores', 'bia', 'transaccoes', 't1'), { pontos: 1 });
    });
    await assertFails(getDoc(doc(moderador(), 'utilizadores', 'bia')));
    await assertFails(getDoc(doc(admin(), 'utilizadores', 'bia')));
    await assertFails(getDoc(doc(admin(), 'utilizadores', 'bia', 'transaccoes', 't1')));
  });
});

describe('o utilizador não se promove a si próprio', () => {
  it('não consegue pôr claims/papéis no próprio perfil', async () => {
    await semRegras(db => setDoc(doc(db, 'utilizadores', 'ana'), { uid: 'ana', nome: 'Ana Costa', admin: false }));
    await assertFails(updateDoc(doc(utilizador(), 'utilizadores', 'ana'), { admin: true }));
    await assertFails(updateDoc(doc(utilizador(), 'utilizadores', 'ana'), { desactivada: false }));
  });
});
