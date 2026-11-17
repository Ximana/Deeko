/**
 * Fase 13 - regras dos eventos pagos (firestore.rules), contra o EMULADOR:   npm run test:regras
 *   - `eventos/{id}/segredos/financeiro`: o organizador do evento e a equipa (admin) leem; mais ninguém. O código de presença continua só do organizador.
 *   - `organizadores/{uid}` (IBAN do repasse): só admin lê; ninguém escreve.
 *   - `repasses/{eventoId}`: o organizador lê o do SEU evento; admin lê; ninguém escreve.
 *   - `configuracao/eventosPagos`: só admin lê; ninguém escreve.
 *   - O cliente nunca escreve a inscrição paga, o pagamento, `organizadorEventos` nem os contadores: tudo é das Functions.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, limit, Timestamp } = require('firebase/firestore');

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
    await setDoc(doc(db, 'utilizadores', 'org'), { nome: 'Organizador', organizadorEventos: true });
    await setDoc(doc(db, 'utilizadores', 'rui'), { nome: 'Rui' });
    await setDoc(doc(db, 'eventos', 'pago'), { titulo: 'Corrida', organizadorId: 'org', visibilidade: 'PUBLICO', estado: 'ACTIVO', preco: 2500, capacidade: 10, numInscritos: 2, numPendentes: 1, data: Timestamp.now() });
    await setDoc(doc(db, 'eventos/pago/segredos/presenca'), { codigo: '123456' });
    await setDoc(doc(db, 'eventos/pago/segredos/financeiro'), { numPagos: 1, bruto: 2500, comissao: 250, liquido: 2250, reembolsado: 0 });
    await setDoc(doc(db, 'eventos/pago/inscritos/rui'), { uid: 'rui', eventoId: 'pago', estado: 'PENDENTE', aguarda: 'PAGAMENTO', pagamentoId: 'rui-pedido0001', organizador: false });
    await setDoc(doc(db, 'eventos/pago/inscritos/org'), { uid: 'org', eventoId: 'pago', estado: 'CONFIRMADA', organizador: true });
    await setDoc(doc(db, 'organizadores', 'org'), { uid: 'org', activo: true, banco: 'BAI', titular: 'Org', iban: 'AO06000000000000000000000' });
    await setDoc(doc(db, 'repasses', 'pago'), { eventoId: 'pago', organizadorId: 'org', bruto: 2500, comissao: 250, liquido: 2250, estado: 'POR_LIQUIDAR' });
    await setDoc(doc(db, 'repasses', 'outro'), { eventoId: 'outro', organizadorId: 'ana', bruto: 100, comissao: 10, liquido: 90, estado: 'POR_LIQUIDAR' });
    await setDoc(doc(db, 'configuracao', 'eventosPagos'), { comissaoPct: 10, versao: 1 });
  });
});

const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

describe('eventos/{id}/segredos/financeiro', () => {
  it('o organizador e a equipa (admin) leem; participante, moderador e anónimo não', async () => {
    await assertSucceeds(getDoc(doc(como('org'), 'eventos/pago/segredos/financeiro')));
    await assertSucceeds(getDoc(doc(como('staff', { admin: true }), 'eventos/pago/segredos/financeiro')));
    await assertFails(getDoc(doc(como('rui'), 'eventos/pago/segredos/financeiro')));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'eventos/pago/segredos/financeiro')));
    await assertFails(getDoc(doc(anonimo(), 'eventos/pago/segredos/financeiro')));
  });

  it('o código de presença continua só do organizador (o admin não o lê por esta regra)', async () => {
    await assertSucceeds(getDoc(doc(como('org'), 'eventos/pago/segredos/presenca')));
    await assertFails(getDoc(doc(como('staff', { admin: true }), 'eventos/pago/segredos/presenca')));
    await assertFails(getDoc(doc(como('rui'), 'eventos/pago/segredos/presenca')));
  });

  it('NEGA escrever o financeiro (nem o organizador, nem o admin): o dinheiro é das Functions', async () => {
    const novo = { numPagos: 99, bruto: 999999, comissao: 0, liquido: 999999, reembolsado: 0 };
    await assertFails(setDoc(doc(como('org'), 'eventos/pago/segredos/financeiro'), novo));
    await assertFails(updateDoc(doc(como('org'), 'eventos/pago/segredos/financeiro'), { liquido: 999999 }));
    await assertFails(setDoc(doc(como('staff', { admin: true }), 'eventos/pago/segredos/financeiro'), novo));
    await assertFails(deleteDoc(doc(como('org'), 'eventos/pago/segredos/financeiro')));
  });
});

describe('organizadores/{uid} (com o IBAN do repasse)', () => {
  it('só a equipa (admin) lê; o próprio organizador, outros e moderadores não', async () => {
    await assertSucceeds(getDoc(doc(como('staff', { admin: true }), 'organizadores', 'org')));
    await assertSucceeds(getDocs(query(collection(como('staff', { admin: true }), 'organizadores'), limit(10))));
    await assertFails(getDoc(doc(como('org'), 'organizadores', 'org')));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'organizadores', 'org')));
    await assertFails(getDocs(collection(como('rui'), 'organizadores')));
    await assertFails(getDoc(doc(anonimo(), 'organizadores', 'org')));
  });

  it('NEGA escrever: ninguém se aprova a si próprio nem muda o IBAN a partir do cliente', async () => {
    await assertFails(setDoc(doc(como('rui'), 'organizadores', 'rui'), { uid: 'rui', activo: true, iban: 'AO06000000000000000000000' }));
    await assertFails(updateDoc(doc(como('org'), 'organizadores', 'org'), { iban: 'AO06999999999999999999999' }));
    await assertFails(setDoc(doc(como('staff', { admin: true }), 'organizadores', 'rui'), { uid: 'rui', activo: true }));
    await assertFails(deleteDoc(doc(como('staff', { admin: true }), 'organizadores', 'org')));
  });

  it('o cliente não se faz «organizador de eventos pagos» no seu próprio perfil', async () => {
    await assertFails(updateDoc(doc(como('rui'), 'utilizadores', 'rui'), { organizadorEventos: true }));
    await assertFails(updateDoc(doc(como('org'), 'utilizadores', 'org'), { organizadorEventos: false })); // nem o retira: é decisão da equipa
    await assertSucceeds(getDoc(doc(como('org'), 'utilizadores', 'org'))); // lê o seu perfil (a app mostra o campo «Preço»)
  });
});

describe('repasses/{eventoId}', () => {
  it('o organizador lê o repasse do SEU evento (e a lista filtrada por si); não o dos outros', async () => {
    await assertSucceeds(getDoc(doc(como('org'), 'repasses', 'pago')));
    const lista = await assertSucceeds(getDocs(query(collection(como('org'), 'repasses'), where('organizadorId', '==', 'org'))));
    expect(lista.docs.map(d => d.id)).toEqual(['pago']);
    await assertFails(getDoc(doc(como('org'), 'repasses', 'outro')));
    await assertFails(getDocs(collection(como('org'), 'repasses')));
    await assertFails(getDoc(doc(como('rui'), 'repasses', 'pago')));
    await assertFails(getDoc(doc(anonimo(), 'repasses', 'pago')));
  });

  it('a equipa (admin) lê todos; moderador não', async () => {
    await assertSucceeds(getDoc(doc(como('staff', { admin: true }), 'repasses', 'pago')));
    await assertSucceeds(getDocs(query(collection(como('staff', { admin: true }), 'repasses'), limit(10))));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'repasses', 'pago')));
  });

  it('NEGA escrever: o organizador não se «liquida» nem muda o valor; nem o admin escreve do cliente', async () => {
    await assertFails(updateDoc(doc(como('org'), 'repasses', 'pago'), { estado: 'LIQUIDADO' }));
    await assertFails(updateDoc(doc(como('org'), 'repasses', 'pago'), { liquido: 999999 }));
    await assertFails(setDoc(doc(como('org'), 'repasses', 'novo'), { eventoId: 'novo', organizadorId: 'org', liquido: 1, estado: 'POR_LIQUIDAR' }));
    await assertFails(updateDoc(doc(como('staff', { admin: true }), 'repasses', 'pago'), { estado: 'LIQUIDADO' }));
    await assertFails(deleteDoc(doc(como('staff', { admin: true }), 'repasses', 'pago')));
  });
});

describe('listas do back-office (sem o tecto de 50 da app)', () => {
  it('a equipa lista eventos (Eventos e Eventos pagos) com limites grandes; a app continua limitada a 50', async () => {
    await assertSucceeds(getDocs(query(collection(como('staff', { admin: true }), 'eventos'), where('repassePendente', '==', true), limit(100))));
    await assertSucceeds(getDocs(query(collection(como('mod', { moderador: true }), 'eventos'), limit(300))));
    await assertSucceeds(getDocs(query(collection(como('rui'), 'eventos'), where('visibilidade', '==', 'PUBLICO'), limit(20))));
    await assertFails(getDocs(query(collection(como('rui'), 'eventos'), where('visibilidade', '==', 'PUBLICO'), limit(100))));
    await assertFails(getDocs(query(collection(como('rui'), 'eventos'), limit(20)))); // sem filtro: não se prova que só traz públicos
  });
});

describe('configuracao/eventosPagos (comissão)', () => {
  it('só a equipa (admin) lê; ninguém escreve', async () => {
    await assertSucceeds(getDoc(doc(como('staff', { admin: true }), 'configuracao', 'eventosPagos')));
    await assertFails(getDoc(doc(como('org'), 'configuracao', 'eventosPagos')));
    await assertFails(getDoc(doc(anonimo(), 'configuracao', 'eventosPagos')));
    await assertFails(updateDoc(doc(como('staff', { admin: true }), 'configuracao', 'eventosPagos'), { comissaoPct: 0 }));
    await assertFails(setDoc(doc(como('org'), 'configuracao', 'eventosPagos'), { comissaoPct: 0 }));
  });
});

describe('inscrição paga e contadores do evento: só as Functions escrevem', () => {
  it('o participante não se confirma a si próprio (pago) nem reserva vaga sem pagar', async () => {
    await assertFails(updateDoc(doc(como('rui'), 'eventos/pago/inscritos/rui'), { estado: 'CONFIRMADA', aguarda: null, pago: true }));
    await assertFails(setDoc(doc(como('eva'), 'eventos/pago/inscritos/eva'), { uid: 'eva', eventoId: 'pago', estado: 'CONFIRMADA', pago: true }));
    await assertFails(deleteDoc(doc(como('rui'), 'eventos/pago/inscritos/rui'))); // sair faz-se pela Function (cancela o pagamento)
  });

  it('o organizador não mexe no preço nem nos contadores a partir do cliente', async () => {
    await assertFails(updateDoc(doc(como('org'), 'eventos', 'pago'), { preco: 1, numInscritos: 0, numPendentes: 0 }));
    await assertFails(updateDoc(doc(como('org'), 'eventos', 'pago'), { reembolsosPorTratar: false, repassePendente: false }));
  });

  it('quem está inscrito lê a sua inscrição (o ecrã mostra «a aguardar pagamento» e o prazo)', async () => {
    const s = await assertSucceeds(getDoc(doc(como('rui'), 'eventos/pago/inscritos/rui')));
    expect(s.data()).toMatchObject({ aguarda: 'PAGAMENTO', pagamentoId: 'rui-pedido0001' });
  });
});
