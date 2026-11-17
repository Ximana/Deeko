/**
 * Fase 11 - regras dos pagamentos (firestore.rules), contra o EMULADOR:   npm run test:regras
 * O dono lê os seus pagamentos e a sua subscrição; admin lê todos; NINGUÉM escreve a partir do cliente (preço, estado, subscrição
 * e reembolsos são das Functions). Eventos do webhook e contadores do dia: fechados.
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
    const base = { titulo: 'Subscrição Mensal', valor: 1500, moeda: 'AOA', metodo: 'REFERENCIA', estado: 'PENDENTE', criadoEm: Timestamp.now(), expiraEm: Timestamp.fromMillis(Date.now() + 86400000) };
    await setDoc(doc(db, 'pagamentos', 'ana-pedido0001'), { ...base, utilizadorId: 'ana' });
    await setDoc(doc(db, 'pagamentos', 'bia-pedido0001'), { ...base, utilizadorId: 'bia' });
    await setDoc(doc(db, 'pagamentosEventos', 'abc'), { pagamentoId: 'ana-pedido0001' });
    await setDoc(doc(db, 'utilizadores', 'ana', 'pagamentosDia', '2026-11-07'), { criados: 1 });
    await setDoc(doc(db, 'utilizadores', 'ana', 'subscricao', 'actual'), { planoId: 'mensal', estado: 'ACTIVA', fim: Timestamp.now() });
    await setDoc(doc(db, 'planosSubscricao', 'mensal'), { nome: 'Mensal', preco: 1500, duracaoDias: 30, estado: 'ACTIVO' });
  });
});

const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

describe('pagamentos/{id}', () => {
  it('o dono lê o seu pagamento (o que o ecrã de estado ouve) e a lista filtrada por si', async () => {
    const db = como('ana');
    await assertSucceeds(getDoc(doc(db, 'pagamentos', 'ana-pedido0001')));
    const snap = await assertSucceeds(getDocs(query(collection(db, 'pagamentos'), where('utilizadorId', '==', 'ana'), orderBy('criadoEm', 'desc'), limit(50))));
    expect(snap.docs.map(d => d.id)).toEqual(['ana-pedido0001']);
  });

  it('o admin lê qualquer pagamento (back-office); moderador e parceiros não', async () => {
    await assertSucceeds(getDoc(doc(como('staff', { admin: true }), 'pagamentos', 'ana-pedido0001')));
    await assertSucceeds(getDocs(query(collection(como('staff', { admin: true }), 'pagamentos'), limit(10))));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'pagamentos', 'ana-pedido0001')));
    await assertFails(getDoc(doc(como('par', { parceiros: true }), 'pagamentos', 'ana-pedido0001')));
  });

  it('NEGA ler pagamentos de outra pessoa, listar tudo, ou sem sessão', async () => {
    await assertFails(getDoc(doc(como('bruno'), 'pagamentos', 'ana-pedido0001')));
    await assertFails(getDoc(doc(como('ana'), 'pagamentos', 'bia-pedido0001')));
    await assertFails(getDocs(collection(como('ana'), 'pagamentos')));
    await assertFails(getDocs(query(collection(como('ana'), 'pagamentos'), where('utilizadorId', '==', 'bia'))));
    await assertFails(getDoc(doc(anonimo(), 'pagamentos', 'ana-pedido0001')));
  });

  it('NEGA qualquer escrita do cliente: criar, mudar o valor, marcar como pago, apagar — nem o dono, nem o admin', async () => {
    const novo = { utilizadorId: 'ana', valor: 1, moeda: 'AOA', estado: 'PAGO', metodo: 'TRANSFERENCIA', criadoEm: Timestamp.now() };
    for (const db of [como('ana'), como('staff', { admin: true })]) {
      await assertFails(setDoc(doc(db, 'pagamentos', 'ana-pedido0002'), novo));
      await assertFails(updateDoc(doc(db, 'pagamentos', 'ana-pedido0001'), { valor: 1 }));
      await assertFails(updateDoc(doc(db, 'pagamentos', 'ana-pedido0001'), { estado: 'PAGO' }));
      await assertFails(updateDoc(doc(db, 'pagamentos', 'ana-pedido0001'), { 'reembolso.estado': 'CONCLUIDO' }));
      await assertFails(deleteDoc(doc(db, 'pagamentos', 'ana-pedido0001')));
    }
  });
});

describe('auxiliares do servidor e subscrição', () => {
  it('eventos do webhook e contadores do dia: fechados (nem o dono lê ou escreve)', async () => {
    await assertFails(getDoc(doc(como('ana'), 'pagamentosEventos', 'abc')));
    await assertFails(setDoc(doc(como('ana'), 'pagamentosEventos', 'novo'), { pagamentoId: 'x' }));
    await assertFails(getDoc(doc(como('staff', { admin: true }), 'pagamentosEventos', 'abc')));
    await assertFails(setDoc(doc(como('ana'), 'utilizadores', 'ana', 'pagamentosDia', '2026-11-07'), { criados: 0 }));
  });

  it('a subscrição: o dono lê a sua; ninguém a escreve (nem o dono: só se ganha pagando)', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'utilizadores', 'ana', 'subscricao', 'actual')));
    await assertFails(getDoc(doc(como('bia'), 'utilizadores', 'ana', 'subscricao', 'actual')));
    await assertFails(setDoc(doc(como('ana'), 'utilizadores', 'ana', 'subscricao', 'actual'), { planoId: 'anual', estado: 'ACTIVA', fim: Timestamp.fromMillis(Date.now() + 9e11) }));
    await assertFails(updateDoc(doc(como('ana'), 'utilizadores', 'ana', 'subscricao', 'actual'), { fim: Timestamp.fromMillis(Date.now() + 9e11) }));
    await assertFails(deleteDoc(doc(como('ana'), 'utilizadores', 'ana', 'subscricao', 'actual')));
  });

  it('planos: a app só vê os activos; não os escreve (o preço é do servidor)', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'planosSubscricao', 'mensal')));
    await assertFails(updateDoc(doc(como('ana'), 'planosSubscricao', 'mensal'), { preco: 1 }));
  });
});
