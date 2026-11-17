/**
 * Fase 9 - regras de Matanga e eventos, contra o EMULADOR:   npm run test:regras
 *
 * Critérios: o cliente nunca escreve; a lista de Kamones, o código e os eventos só-Kamones são só de Kamones
 * (sair corta o acesso); a Matanga em revisão só aparece à moderação e aos Kamones; só o organizador lê o
 * código de presença; só quem está inscrito vê quem mais vai.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, collection, collectionGroup, query, where, orderBy, limit, Timestamp,
} = require('firebase/firestore');

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-deeko',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});
afterAll(async () => env.cleanup());

const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();
const semRegras = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));
const agora = () => Timestamp.now();

beforeEach(async () => {
  await env.clearFirestore();
  await semRegras(async db => {
    await setDoc(doc(db, 'matangas/aberta'), { nome: 'Aberta', estado: 'ACTIVA', privada: false, donoId: 'ana', numKamones: 2, nomeNormalizado: 'aberta' });
    await setDoc(doc(db, 'matangas/privada'), { nome: 'Privada', estado: 'ACTIVA', privada: true, donoId: 'ana', numKamones: 1, nomeNormalizado: 'privada' });
    await setDoc(doc(db, 'matangas/revisao'), { nome: 'Revisão', estado: 'EM_REVISAO', privada: false, donoId: 'ana', numKamones: 1, nomeNormalizado: 'revisao' });
    await setDoc(doc(db, 'matangas/aberta/kamones/ana'), { uid: 'ana', matangaId: 'aberta', papel: 'DONO' });
    await setDoc(doc(db, 'matangas/aberta/kamones/rui'), { uid: 'rui', matangaId: 'aberta', papel: 'MEMBRO' });
    await setDoc(doc(db, 'matangas/privada/kamones/ana'), { uid: 'ana', matangaId: 'privada', papel: 'DONO' });
    await setDoc(doc(db, 'matangas/revisao/kamones/ana'), { uid: 'ana', matangaId: 'revisao', papel: 'DONO' });
    await setDoc(doc(db, 'matangas/aberta/segredos/codigo'), { codigo: 'MAT-ABC234' });
    await setDoc(doc(db, 'matangas/privada/pedidos/eva'), { uid: 'eva', matangaId: 'privada', tipo: 'PEDIDO' });
    await setDoc(doc(db, 'matangas/privada/pedidos/sol'), { uid: 'sol', matangaId: 'privada', tipo: 'CONVITE' });
    await setDoc(doc(db, 'eventos/pub'), { titulo: 'Público', visibilidade: 'PUBLICO', estado: 'ACTIVO', organizadorId: 'ana', matangaId: null, numInscritos: 2, data: agora() });
    await setDoc(doc(db, 'eventos/kam'), { titulo: 'Kamones', visibilidade: 'KAMONES', estado: 'ACTIVO', organizadorId: 'ana', matangaId: 'aberta', numInscritos: 2, data: agora() });
    await setDoc(doc(db, 'eventos/pub/inscritos/rui'), { uid: 'rui', eventoId: 'pub', estado: 'CONFIRMADA' });
    await setDoc(doc(db, 'eventos/pub/inscritos/ana'), { uid: 'ana', eventoId: 'pub', estado: 'CONFIRMADA', organizador: true });
    await setDoc(doc(db, 'eventos/pub/segredos/presenca'), { codigo: '123456' });
  });
});

describe('Matanga', () => {
  it('lê-se (get) a Matanga ACTIVA, aberta ou privada; anónimo não; em revisão só Kamones e moderação', async () => {
    await assertSucceeds(getDoc(doc(como('eva'), 'matangas/aberta')));
    await assertSucceeds(getDoc(doc(como('eva'), 'matangas/privada')));
    await assertFails(getDoc(doc(anonimo(), 'matangas/aberta')));
    await assertFails(getDoc(doc(como('eva'), 'matangas/revisao')));
    await assertSucceeds(getDoc(doc(como('ana'), 'matangas/revisao')));
    await assertSucceeds(getDoc(doc(como('mod', { moderador: true }), 'matangas/revisao')));
  });

  it('a lista só devolve ACTIVAS (consulta filtrada) e em páginas até 50', async () => {
    const col = collection(como('eva'), 'matangas');
    await assertSucceeds(getDocs(query(col, where('estado', '==', 'ACTIVA'), orderBy('numKamones', 'desc'), limit(20))));
    await assertFails(getDocs(query(col, limit(20)))); // sem filtrar por estado
    await assertFails(getDocs(query(col, where('estado', '==', 'EM_REVISAO'), limit(20))));
    await assertFails(getDocs(query(col, where('estado', '==', 'ACTIVA'), limit(200))));
    await assertSucceeds(getDocs(query(collection(como('mod', { moderador: true }), 'matangas'), where('estado', '==', 'EM_REVISAO'), limit(20))));
  });

  it('o cliente nunca escreve (nem o dono): criar, editar, apagar, entrar', async () => {
    await assertFails(setDoc(doc(como('eva'), 'matangas/nova'), { nome: 'Nova', estado: 'ACTIVA', donoId: 'eva' }));
    await assertFails(updateDoc(doc(como('ana'), 'matangas/aberta'), { nome: 'Outro' }));
    await assertFails(updateDoc(doc(como('ana'), 'matangas/aberta'), { numKamones: 999 }));
    await assertFails(deleteDoc(doc(como('ana'), 'matangas/aberta')));
    await assertFails(setDoc(doc(como('eva'), 'matangas/aberta/kamones/eva'), { uid: 'eva', matangaId: 'aberta', papel: 'DONO' }));
    await assertFails(updateDoc(doc(como('rui'), 'matangas/aberta/kamones/rui'), { papel: 'DONO' }));
    await assertFails(deleteDoc(doc(como('rui'), 'matangas/aberta/kamones/rui')));
    await assertFails(setDoc(doc(como('eva'), 'codigosMatanga/MAT-ABC234'), { matangaId: 'aberta' }));
  });

  it('a lista de Kamones é só de Kamones: quem sai (ou nunca entrou) não a lê', async () => {
    await assertSucceeds(getDocs(collection(como('rui'), 'matangas/aberta/kamones')));
    await assertSucceeds(getDoc(doc(como('ana'), 'matangas/aberta/kamones/rui')));
    await assertFails(getDocs(collection(como('eva'), 'matangas/aberta/kamones')));
    await assertFails(getDoc(doc(como('eva'), 'matangas/aberta/kamones/rui')));
    // rui sai (feito pela Function): perde o acesso na hora
    await semRegras(db => deleteDoc(doc(db, 'matangas/aberta/kamones/rui')));
    await assertFails(getDocs(collection(como('rui'), 'matangas/aberta/kamones')));
    await assertFails(getDoc(doc(como('rui'), 'matangas/aberta/segredos/codigo')));
  });

  it('o código de convite: só Kamones', async () => {
    await assertSucceeds(getDoc(doc(como('rui'), 'matangas/aberta/segredos/codigo')));
    await assertFails(getDoc(doc(como('eva'), 'matangas/aberta/segredos/codigo')));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'matangas/aberta/segredos/codigo')));
    await assertFails(getDoc(doc(como('ana'), 'codigosMatanga/MAT-ABC234')));
  });

  it('"as minhas Matangas": collectionGroup por uid devolve só os meus; sem filtro falha', async () => {
    await assertSucceeds(getDocs(query(collectionGroup(como('rui'), 'kamones'), where('uid', '==', 'rui'))));
    await assertFails(getDocs(query(collectionGroup(como('rui'), 'kamones'), where('uid', '==', 'ana'))));
    await assertFails(getDocs(collectionGroup(como('rui'), 'kamones')));
  });

  it('pedidos e convites: o próprio, os administradores da Matanga e a moderação; outros não', async () => {
    await assertSucceeds(getDoc(doc(como('eva'), 'matangas/privada/pedidos/eva')));
    await assertSucceeds(getDoc(doc(como('sol'), 'matangas/privada/pedidos/sol')));
    await assertFails(getDoc(doc(como('eva'), 'matangas/privada/pedidos/sol')));
    await assertSucceeds(getDocs(collection(como('ana'), 'matangas/privada/pedidos'))); // dono
    await assertFails(getDocs(collection(como('rui'), 'matangas/privada/pedidos'))); // não é Kamone da privada
    await semRegras(db => setDoc(doc(db, 'matangas/privada/kamones/membro'), { uid: 'membro', matangaId: 'privada', papel: 'MEMBRO' }));
    await assertFails(getDocs(collection(como('membro'), 'matangas/privada/pedidos'))); // membro simples não decide pedidos
    await assertSucceeds(getDocs(query(collectionGroup(como('sol'), 'pedidos'), where('uid', '==', 'sol'))));
    await assertFails(getDocs(collectionGroup(como('sol'), 'pedidos')));
    await assertFails(setDoc(doc(como('eva'), 'matangas/privada/pedidos/eva'), { uid: 'eva', tipo: 'CONVITE' }));
    await assertFails(deleteDoc(doc(como('eva'), 'matangas/privada/pedidos/eva')));
  });
});

describe('Eventos', () => {
  it('evento público: qualquer utilizador autenticado; só-Kamones: Kamones, organizador e moderação', async () => {
    await assertSucceeds(getDoc(doc(como('eva'), 'eventos/pub')));
    await assertFails(getDoc(doc(anonimo(), 'eventos/pub')));
    await assertSucceeds(getDoc(doc(como('rui'), 'eventos/kam')));
    await assertSucceeds(getDoc(doc(como('ana'), 'eventos/kam')));
    await assertSucceeds(getDoc(doc(como('mod', { moderador: true }), 'eventos/kam')));
    await assertFails(getDoc(doc(como('eva'), 'eventos/kam')));
  });

  it('sair da Matanga corta o acesso aos eventos só-Kamones dela', async () => {
    await assertSucceeds(getDoc(doc(como('rui'), 'eventos/kam')));
    await semRegras(db => deleteDoc(doc(db, 'matangas/aberta/kamones/rui')));
    await assertFails(getDoc(doc(como('rui'), 'eventos/kam')));
    await assertSucceeds(getDoc(doc(como('rui'), 'eventos/pub'))); // o público continua
  });

  it('listas: público filtrado por visibilidade; da Matanga só para Kamones; limite 50', async () => {
    const col = c => collection(c, 'eventos');
    await assertSucceeds(getDocs(query(col(como('eva')), where('visibilidade', '==', 'PUBLICO'), orderBy('data', 'asc'), limit(20))));
    await assertFails(getDocs(query(col(como('eva')), limit(20))));
    await assertFails(getDocs(query(col(como('eva')), where('matangaId', '==', 'aberta'), limit(20))));
    await assertSucceeds(getDocs(query(col(como('rui')), where('matangaId', '==', 'aberta'), orderBy('data', 'asc'), limit(20))));
    await assertSucceeds(getDocs(query(col(como('eva')), where('matangaId', '==', 'aberta'), where('visibilidade', '==', 'PUBLICO'), limit(20))));
    await assertFails(getDocs(query(col(como('eva')), where('visibilidade', '==', 'PUBLICO'), limit(500))));
  });

  it('o cliente nunca escreve eventos nem inscrições (vagas e pontos são do servidor)', async () => {
    await assertFails(setDoc(doc(como('eva'), 'eventos/novo'), { titulo: 'Novo', visibilidade: 'PUBLICO', organizadorId: 'eva', capacidade: 1 }));
    await assertFails(updateDoc(doc(como('ana'), 'eventos/pub'), { numInscritos: 0 }));
    await assertFails(updateDoc(doc(como('ana'), 'eventos/pub'), { capacidade: 1000 }));
    await assertFails(deleteDoc(doc(como('ana'), 'eventos/pub')));
    await assertFails(setDoc(doc(como('eva'), 'eventos/pub/inscritos/eva'), { uid: 'eva', eventoId: 'pub', estado: 'CONFIRMADA' }));
    await assertFails(updateDoc(doc(como('rui'), 'eventos/pub/inscritos/rui'), { presente: true, pontosCreditados: 30 }));
    await assertFails(deleteDoc(doc(como('rui'), 'eventos/pub/inscritos/rui')));
    await assertFails(setDoc(doc(como('ana'), 'eventos/pub/segredos/presenca'), { codigo: '000000' }));
  });

  it('inscritos: o próprio, o organizador, outros inscritos e a moderação; quem não está inscrito não vê', async () => {
    await assertSucceeds(getDoc(doc(como('rui'), 'eventos/pub/inscritos/rui')));
    await assertSucceeds(getDocs(collection(como('ana'), 'eventos/pub/inscritos'))); // organizador
    await assertSucceeds(getDocs(collection(como('rui'), 'eventos/pub/inscritos'))); // inscrito vê quem vai
    await assertSucceeds(getDocs(collection(como('mod', { moderador: true }), 'eventos/pub/inscritos')));
    await assertFails(getDocs(collection(como('eva'), 'eventos/pub/inscritos')));
    await assertFails(getDoc(doc(como('eva'), 'eventos/pub/inscritos/rui')));
    await semRegras(db => deleteDoc(doc(db, 'eventos/pub/inscritos/rui')));
    await assertFails(getDocs(collection(como('rui'), 'eventos/pub/inscritos'))); // cancelou: deixa de ver
  });

  it('"os meus eventos": collectionGroup por uid; sem filtro falha', async () => {
    await assertSucceeds(getDocs(query(collectionGroup(como('rui'), 'inscritos'), where('uid', '==', 'rui'))));
    await assertFails(getDocs(query(collectionGroup(como('rui'), 'inscritos'), where('uid', '==', 'ana'))));
    await assertFails(getDocs(collectionGroup(como('rui'), 'inscritos')));
  });

  it('o código de presença: só o organizador', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'eventos/pub/segredos/presenca')));
    await assertFails(getDoc(doc(como('rui'), 'eventos/pub/segredos/presenca')));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'eventos/pub/segredos/presenca')));
    await assertFails(getDoc(doc(como('eva'), 'eventos/pub/segredos/presenca')));
  });
});

describe('preferência notificacoesComunidade', () => {
  it('é aceite como booleano e recusada com outro tipo', async () => {
    await semRegras(db => setDoc(doc(db, 'utilizadores/ana'), { uid: 'ana', nome: 'Ana Silva', preferencias: { notificacoesComunidade: true } }));
    await assertSucceeds(updateDoc(doc(como('ana'), 'utilizadores/ana'), { 'preferencias.notificacoesComunidade': false }));
    await assertFails(updateDoc(doc(como('ana'), 'utilizadores/ana'), { 'preferencias.notificacoesComunidade': 'sim' }));
  });
});
