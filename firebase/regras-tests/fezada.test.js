/**
 * Fase 10 - regras da Fezada (firestore.rules), contra o EMULADOR:   npm run test:regras
 * Resgates: o dono lê só os seus; a equipa dos parceiros lê todos; NINGUÉM escreve a partir do cliente
 * (resgatar, cancelar, validar e expirar são Functions). Os índices/contadores/operadores são só do servidor.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, Timestamp } = require('firebase/firestore');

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
    const base = { titulo: '10% desconto', recompensaId: 'r1', parceiroId: 'p1', pontos: 100, estado: 'ACTIVO', criadoEm: Timestamp.now(), validoAte: Timestamp.fromMillis(Date.now() + 86400000) };
    await setDoc(doc(db, 'resgates', 'ana-pedido0001'), { ...base, utilizadorId: 'ana', codigo: 'DEEKO-ABCDE-23456' });
    await setDoc(doc(db, 'resgates', 'bia-pedido0001'), { ...base, utilizadorId: 'bia', codigo: 'DEEKO-FGHJK-23456' });
    await setDoc(doc(db, 'codigosResgate', 'DEEKO-ABCDE-23456'), { resgateId: 'ana-pedido0001', parceiroId: 'p1', uid: 'ana' });
    await setDoc(doc(db, 'parceiros', 'p1', 'operadores', 'op1'), { uid: 'op1', activo: true });
    await setDoc(doc(db, 'utilizadores', 'ana', 'resgatesDia', '2026-11-05'), { dia: '2026-11-05', resgates: 1, cancelamentos: 0 });
    await setDoc(doc(db, 'limitesBalcao', 'op1'), { falhas: 3, desdeMs: 1 });
  });
});

const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

describe('resgates/{id}', () => {
  it('o dono lê o seu resgate e a lista filtrada por si (a que a app usa)', async () => {
    const db = como('ana');
    await assertSucceeds(getDoc(doc(db, 'resgates', 'ana-pedido0001')));
    const snap = await assertSucceeds(getDocs(query(collection(db, 'resgates'), where('utilizadorId', '==', 'ana'), orderBy('criadoEm', 'desc'), limit(100))));
    expect(snap.docs.map(d => d.id)).toEqual(['ana-pedido0001']);
  });

  it('NEGA ler resgates (e códigos) de outra pessoa, listar tudo, ou sem sessão', async () => {
    await assertFails(getDoc(doc(como('bruno'), 'resgates', 'ana-pedido0001')));
    await assertFails(getDoc(doc(como('ana'), 'resgates', 'bia-pedido0001')));
    await assertFails(getDocs(collection(como('ana'), 'resgates')));
    await assertFails(getDocs(query(collection(como('ana'), 'resgates'), where('utilizadorId', '==', 'bia'))));
    await assertFails(getDoc(doc(anonimo(), 'resgates', 'ana-pedido0001')));
  });

  it('a equipa dos parceiros (admin/parceiros) lê todos; moderador e operador de balcão não lêem do cliente', async () => {
    await assertSucceeds(getDocs(collection(como('chefe', { admin: true }), 'resgates')));
    await assertSucceeds(getDoc(doc(como('gestor', { parceiros: true }), 'resgates', 'bia-pedido0001')));
    await assertFails(getDocs(collection(como('mod', { moderador: true }), 'resgates')));
    await assertFails(getDoc(doc(como('op1', { balcao: true }), 'resgates', 'ana-pedido0001'))); // o balcão usa só as Functions
  });

  it('NEGA a TODOS escrever: criar de borla, marcar usado, mudar pontos/estado/código ou apagar (nem admin)', async () => {
    const novo = { utilizadorId: 'ana', titulo: 'Grátis', pontos: 0, estado: 'ACTIVO', codigo: 'DEEKO-AAAAA-AAAAA' };
    for (const db of [como('ana'), como('chefe', { admin: true }), como('gestor', { parceiros: true }), como('op1', { balcao: true })]) {
      await assertFails(setDoc(doc(db, 'resgates', 'ana-novo00001'), novo));
      await assertFails(updateDoc(doc(db, 'resgates', 'ana-pedido0001'), { estado: 'UTILIZADO' }));
      await assertFails(updateDoc(doc(db, 'resgates', 'ana-pedido0001'), { pontos: 0 }));
      await assertFails(deleteDoc(doc(db, 'resgates', 'ana-pedido0001')));
    }
  });
});

describe('estruturas só do servidor', () => {
  it('índice de códigos, contadores do dia e limites do balcão: nem o dono nem a equipa lêem ou escrevem', async () => {
    for (const db of [como('ana'), como('chefe', { admin: true }), anonimo()]) {
      await assertFails(getDoc(doc(db, 'codigosResgate', 'DEEKO-ABCDE-23456')));
      await assertFails(setDoc(doc(db, 'codigosResgate', 'DEEKO-ZZZZZ-ZZZZZ'), { resgateId: 'x' }));
      await assertFails(getDoc(doc(db, 'utilizadores', 'ana', 'resgatesDia', '2026-11-05')));
      await assertFails(setDoc(doc(db, 'utilizadores', 'ana', 'resgatesDia', '2026-11-05'), { dia: '2026-11-05', resgates: 0, cancelamentos: 0 }));
      await assertFails(getDoc(doc(db, 'limitesBalcao', 'op1')));
      await assertFails(deleteDoc(doc(db, 'limitesBalcao', 'op1')));
    }
  });

  it('operadores de parceiro: a equipa lê; ninguém escreve (a claim `balcao` dá acesso, por isso só a Function atribui)', async () => {
    await assertSucceeds(getDocs(collection(como('gestor', { parceiros: true }), 'parceiros', 'p1', 'operadores')));
    await assertFails(getDocs(collection(como('ana'), 'parceiros', 'p1', 'operadores')));
    await assertFails(setDoc(doc(como('ana'), 'parceiros', 'p1', 'operadores', 'ana'), { uid: 'ana', activo: true }));
    await assertFails(setDoc(doc(como('gestor', { parceiros: true }), 'parceiros', 'p1', 'operadores', 'x'), { uid: 'x', activo: true }));
    await assertFails(setDoc(doc(como('chefe', { admin: true }), 'parceiros', 'p1', 'operadores', 'x'), { uid: 'x', activo: true }));
  });

  it('o cliente não liga um parceiro a um patrocínio nem mexe no stock da recompensa', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'parceiros', 'p1'), { nome: 'FitStore', estado: 'ACTIVO' });
      await setDoc(doc(ctx.firestore(), 'recompensas', 'r1'), { titulo: 'x', estado: 'ACTIVO', stock: 1, pontosNecessarios: 100, parceiroId: 'p1' });
    });
    await assertFails(updateDoc(doc(como('ana'), 'parceiros', 'p1'), { patrocinioActivo: true }));
    await assertFails(updateDoc(doc(como('ana'), 'recompensas', 'r1'), { stock: 999 }));
    await assertFails(updateDoc(doc(como('gestor', { parceiros: true }), 'recompensas', 'r1'), { stock: 999 })); // só pela Function auditada
  });
});
