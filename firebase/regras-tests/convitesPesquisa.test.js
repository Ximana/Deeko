/**
 * Fase 14 - regras da pesquisa global e dos convites (firestore.rules), contra o EMULADOR:   npm run test:regras
 *   - `indicePesquisa` e `limitesPesquisa`: NINGUÉM lê nem escreve (nem a equipa): a pesquisa passa pela Function `pesquisar`, que aplica
 *     bloqueios e privacidade (o índice tem perfis só para amigos).
 *   - `convites/{codigo}`: lê (get) o dono e a equipa; não se lista; ninguém escreve.
 *   - `indicacoes/{convidado}`: lêem quem convidou, quem entrou e a equipa; ninguém escreve (a recompensa é das Functions).
 *   - `configuracao/convites`: só a equipa lê; ninguém escreve.
 *   - A app não consegue forjar a indicação no próprio perfil (`indicadoPor`) nem o código (`codigoConvite`).
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, limit } = require('firebase/firestore');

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
    await setDoc(doc(db, 'utilizadores', 'ana'), { nome: 'Ana', codigoConvite: '8F3K2A' });
    await setDoc(doc(db, 'utilizadores', 'rui'), { nome: 'Rui', indicadoPor: 'ana' });
    await setDoc(doc(db, 'utilizadores', 'eva'), { nome: 'Eva' });
    await setDoc(doc(db, 'convites', '8F3K2A'), { codigo: '8F3K2A', donoId: 'ana', activo: true, numRegistos: 1, numRecompensas: 0 });
    await setDoc(doc(db, 'indicacoes', 'rui'), { codigo: '8F3K2A', convidanteId: 'ana', convidadoId: 'rui', estado: 'PENDENTE' });
    await setDoc(doc(db, 'indicePesquisa', 'PESSOA.ana'), { tipo: 'PESSOA', refId: 'ana', titulo: 'Ana', visibilidade: 'AMIGOS' });
    await setDoc(doc(db, 'limitesPesquisa', 'ana'), { janelaInicio: 1, n: 3 });
    await setDoc(doc(db, 'configuracao', 'convites'), { pontosConvidante: 100, versao: 1 });
  });
});

const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

describe('indicePesquisa e limitesPesquisa', () => {
  it('ninguém lê nem escreve, nem a equipa nem o próprio', async () => {
    for (const db of [como('ana'), como('rui'), como('staff', { admin: true }), como('mod', { moderador: true }), anonimo()]) {
      await assertFails(getDoc(doc(db, 'indicePesquisa/PESSOA.ana')));
      await assertFails(getDocs(query(collection(db, 'indicePesquisa'), where('tipo', '==', 'PESSOA'), limit(5))));
      await assertFails(setDoc(doc(db, 'indicePesquisa/PESSOA.novo'), { tipo: 'PESSOA', refId: 'novo', titulo: 'Novo' }));
      await assertFails(updateDoc(doc(db, 'indicePesquisa/PESSOA.ana'), { titulo: 'Outra' }));
      await assertFails(deleteDoc(doc(db, 'indicePesquisa/PESSOA.ana')));
      await assertFails(getDoc(doc(db, 'limitesPesquisa/ana')));
      await assertFails(setDoc(doc(db, 'limitesPesquisa/ana'), { janelaInicio: 0, n: 0 }));
    }
  });
});

describe('convites/{codigo}', () => {
  it('o dono e a equipa leem o código; outra pessoa e o anónimo não; não se lista', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'convites/8F3K2A')));
    await assertSucceeds(getDoc(doc(como('staff', { admin: true }), 'convites/8F3K2A')));
    await assertFails(getDoc(doc(como('rui'), 'convites/8F3K2A')));
    await assertFails(getDoc(doc(anonimo(), 'convites/8F3K2A')));
    await assertFails(getDocs(query(collection(como('ana'), 'convites'), where('donoId', '==', 'ana'))));
  });

  it('ninguém escreve (nem o dono: o código e os contadores são das Functions)', async () => {
    await assertFails(setDoc(doc(como('rui'), 'convites/ZZZZZZ'), { codigo: 'ZZZZZZ', donoId: 'rui', activo: true }));
    await assertFails(updateDoc(doc(como('ana'), 'convites/8F3K2A'), { numRecompensas: 99 }));
    await assertFails(deleteDoc(doc(como('ana'), 'convites/8F3K2A')));
    await assertFails(updateDoc(doc(como('staff', { admin: true }), 'convites/8F3K2A'), { activo: false }));
  });
});

describe('indicacoes/{convidado}', () => {
  it('lêem quem convidou, quem entrou e a equipa; mais ninguém', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'indicacoes/rui')));
    await assertSucceeds(getDoc(doc(como('rui'), 'indicacoes/rui')));
    await assertSucceeds(getDoc(doc(como('staff', { admin: true }), 'indicacoes/rui')));
    await assertFails(getDoc(doc(como('eva'), 'indicacoes/rui')));
    await assertFails(getDoc(doc(anonimo(), 'indicacoes/rui')));
  });

  it('quem convidou lista as suas; não lista as dos outros', async () => {
    await assertSucceeds(getDocs(query(collection(como('ana'), 'indicacoes'), where('convidanteId', '==', 'ana'))));
    await assertFails(getDocs(query(collection(como('eva'), 'indicacoes'), where('convidanteId', '==', 'ana'))));
    await assertFails(getDocs(collection(como('eva'), 'indicacoes')));
  });

  it('ninguém escreve: a recompensa não sai do cliente', async () => {
    await assertFails(updateDoc(doc(como('ana'), 'indicacoes/rui'), { estado: 'RECOMPENSADA' }));
    await assertFails(updateDoc(doc(como('rui'), 'indicacoes/rui'), { estado: 'RECOMPENSADA', pontosConvidado: 9999 }));
    await assertFails(setDoc(doc(como('eva'), 'indicacoes/eva'), { codigo: '8F3K2A', convidanteId: 'ana', convidadoId: 'eva', estado: 'PENDENTE' }));
    await assertFails(deleteDoc(doc(como('rui'), 'indicacoes/rui')));
    await assertFails(updateDoc(doc(como('staff', { admin: true }), 'indicacoes/rui'), { estado: 'RECOMPENSADA' }));
  });
});

describe('configuracao/convites', () => {
  it('só a equipa lê; ninguém escreve', async () => {
    await assertSucceeds(getDoc(doc(como('staff', { admin: true }), 'configuracao/convites')));
    await assertFails(getDoc(doc(como('ana'), 'configuracao/convites')));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'configuracao/convites')));
    await assertFails(getDoc(doc(anonimo(), 'configuracao/convites')));
    await assertFails(setDoc(doc(como('staff', { admin: true }), 'configuracao/convites'), { pontosConvidante: 5000 }));
  });
});

describe('o perfil não aceita indicação nem código forjados', () => {
  it('`indicadoPor` e `codigoConvite` não se escrevem do cliente', async () => {
    await assertFails(updateDoc(doc(como('eva'), 'utilizadores/eva'), { indicadoPor: 'ana' }));
    await assertFails(updateDoc(doc(como('rui'), 'utilizadores/rui'), { indicadoPor: 'outra' }));
    await assertFails(updateDoc(doc(como('ana'), 'utilizadores/ana'), { codigoConvite: 'AAAAAA' }));
  });
});
