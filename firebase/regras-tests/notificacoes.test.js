/**
 * Fase 8 - regras das notificações, contra o EMULADOR:   npm run test:regras
 *
 * Critérios: a lista é só do dono; ninguém cria notificações do cliente (nem o próprio, nem um administrador);
 * o dono só pode marcar como lida (false -> true, com `lidaEm` do servidor) e apagar; o texto e o destino são
 * imutáveis; as novas preferências por tipo são aceites e só como booleanos; os comunicados só os administradores lêem.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, Timestamp, serverTimestamp, writeBatch,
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

const notificacao = (extra = {}) => ({
  tipo: 'KULE', titulo: 'Novo kule', mensagem: 'Rui deu kule à tua publicação.', ecra: 'PUBLICACAO', params: { publicacaoId: 'p1' },
  canal: 'interaccoes', lida: false, lidaEm: null, origemUid: 'rui', origemAvatarUrl: null,
  criadoEm: Timestamp.now(), expiraEm: Timestamp.fromMillis(Date.now() + 90 * 86400e3), ...extra,
});

beforeEach(async () => {
  await env.clearFirestore();
  await semRegras(async db => {
    await setDoc(doc(db, 'utilizadores/ana/notificacoes/n1'), notificacao());
    await setDoc(doc(db, 'utilizadores/ana/notificacoes/n2'), notificacao({ tipo: 'DICA' }));
    await setDoc(doc(db, 'utilizadores/ana/notificacoes/n3'), notificacao({ lida: true, lidaEm: Timestamp.now() }));
    await setDoc(doc(db, 'utilizadores/rui/notificacoes/n1'), notificacao());
    await setDoc(doc(db, 'comunicados/c1'), { tipo: 'COMUNICADO', titulo: 'Novidades', estado: 'CONCLUIDO' });
  });
});

describe('ler', () => {
  it('o dono lê a lista e o contador de não lidas; os outros e anónimos não', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'utilizadores/ana/notificacoes/n1')));
    const naoLidas = await assertSucceeds(getDocs(query(
      collection(como('ana'), 'utilizadores/ana/notificacoes'), where('lida', '==', false), orderBy('criadoEm', 'desc'), limit(100),
    )));
    expect(naoLidas.size).toBe(2);
    await assertFails(getDoc(doc(como('rui'), 'utilizadores/ana/notificacoes/n1')));
    await assertFails(getDocs(collection(como('rui'), 'utilizadores/ana/notificacoes')));
    await assertFails(getDoc(doc(anonimo(), 'utilizadores/ana/notificacoes/n1')));
  });

  it('nem administradores nem moderadores lêem a lista de outro utilizador', async () => {
    await assertFails(getDoc(doc(como('adm', { admin: true }), 'utilizadores/ana/notificacoes/n1')));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'utilizadores/ana/notificacoes/n1')));
  });
});

describe('criar', () => {
  it('ninguém cria notificações do cliente - nem o próprio, nem um administrador', async () => {
    await assertFails(setDoc(doc(como('ana'), 'utilizadores/ana/notificacoes/nova'), notificacao()));
    await assertFails(setDoc(doc(como('adm', { admin: true }), 'utilizadores/ana/notificacoes/nova'), notificacao()));
    await assertFails(setDoc(doc(como('rui'), 'utilizadores/ana/notificacoes/nova'), notificacao()));
  });
});

describe('marcar como lida', () => {
  it('o dono marca uma como lida (lida=true, lidaEm do servidor)', async () => {
    await assertSucceeds(updateDoc(doc(como('ana'), 'utilizadores/ana/notificacoes/n1'), { lida: true, lidaEm: serverTimestamp() }));
  });

  it('marcar todas: um lote de actualizações válidas passa', async () => {
    const db = como('ana');
    const lote = writeBatch(db);
    ['n1', 'n2'].forEach(id => lote.update(doc(db, `utilizadores/ana/notificacoes/${id}`), { lida: true, lidaEm: serverTimestamp() }));
    await assertSucceeds(lote.commit());
  });

  it('não se marca como lida a de outro, nem se volta a "não lida", nem com data inventada', async () => {
    await assertFails(updateDoc(doc(como('rui'), 'utilizadores/ana/notificacoes/n1'), { lida: true, lidaEm: serverTimestamp() }));
    await assertFails(updateDoc(doc(como('ana'), 'utilizadores/ana/notificacoes/n3'), { lida: false, lidaEm: null }));
    await assertFails(updateDoc(doc(como('ana'), 'utilizadores/ana/notificacoes/n1'), { lida: true, lidaEm: Timestamp.fromMillis(0) }));
    await assertFails(updateDoc(doc(como('ana'), 'utilizadores/ana/notificacoes/n1'), { lida: true }));
  });

  it('o texto, o destino e o resto são imutáveis', async () => {
    const ref = () => doc(como('ana'), 'utilizadores/ana/notificacoes/n1');
    await assertFails(updateDoc(ref(), { titulo: 'Premiado!' }));
    await assertFails(updateDoc(ref(), { ecra: 'FEZADA' }));
    await assertFails(updateDoc(ref(), { params: { publicacaoId: 'outra' } }));
    await assertFails(updateDoc(ref(), { expiraEm: Timestamp.fromMillis(Date.now() + 9e12) }));
    await assertFails(updateDoc(ref(), { lida: true, lidaEm: serverTimestamp(), titulo: 'x' }));
    await assertFails(updateDoc(ref(), { tipo: 'COMUNICADO' }));
  });
});

describe('apagar', () => {
  it('o dono apaga as suas; os outros não', async () => {
    await assertSucceeds(deleteDoc(doc(como('ana'), 'utilizadores/ana/notificacoes/n1')));
    await assertFails(deleteDoc(doc(como('rui'), 'utilizadores/ana/notificacoes/n2')));
    await assertFails(deleteDoc(doc(como('adm', { admin: true }), 'utilizadores/ana/notificacoes/n2')));
  });
});

describe('preferências por tipo', () => {
  const perfil = (preferencias = {}) => ({
    uid: 'ana', nome: 'Ana Costa', email: 'ana@ex.com', nif: '123456789', contacto: '+244900000000', genero: 'FEMININO', pais: 'AO', cidade: 'Luanda',
    metodoRegisto: 'email', emailVerificado: false, contactoVerificado: false, totalActividades: 0, diasConsistentesSeguidos: 0,
    desafiosConcluidos: 0, saldoPontos: 0, preferencias, criadoEm: Timestamp.now(), actualizadoEm: Timestamp.now(),
  });
  beforeEach(async () => {
    await semRegras(async db => {
      await setDoc(doc(db, 'utilizadores/ana'), perfil());
      await setDoc(doc(db, 'perfisPublicos/ana'), { uid: 'ana', nome: 'Ana Costa', avatarUrl: null, criadoEm: Timestamp.now() });
    });
  });

  it('aceita as chaves novas (booleanos) e recusa outras chaves ou tipos', async () => {
    const guardar = preferencias => updateDoc(doc(como('ana'), 'utilizadores/ana'), { preferencias, actualizadoEm: serverTimestamp() });
    await assertSucceeds(guardar({ notificacoesInteraccoes: false, notificacoesDesafios: false, notificacoesAmigos: true, notificarBeneficios: false, notificacoesPush: true }));
    await assertFails(guardar({ notificacoesInteraccoes: 'nao' }));
    await assertFails(guardar({ notificacoesDesafios: 0 }));
    await assertFails(guardar({ notificacoesInventadas: true }));
  });
});

describe('dispositivos (token FCM)', () => {
  it('o dono continua a poder actualizar o token e o servidor pode pô-lo a null (só o token) sem partir as regras', async () => {
    const d = id => doc(como('ana'), `utilizadores/ana/dispositivos/${id}`);
    await assertSucceeds(setDoc(d('instalacao-0001'), {
      instalacaoId: 'instalacao-0001', plataforma: 'android', fcmToken: 'tok', pushActivo: true, criadoEm: serverTimestamp(), ultimoAcesso: serverTimestamp(),
    }));
    // O servidor limpa o token (Admin SDK: ignora as regras) e a app volta a registá-lo ao abrir.
    await semRegras(db => updateDoc(doc(db, 'utilizadores/ana/dispositivos/instalacao-0001'), { fcmToken: null }));
    await assertSucceeds(updateDoc(d('instalacao-0001'), { plataforma: 'android', fcmToken: 'tok-novo', pushActivo: true, ultimoAcesso: serverTimestamp() }));
  });
});

describe('comunicados', () => {
  it('só os administradores leem o registo; ninguém escreve', async () => {
    await assertSucceeds(getDoc(doc(como('adm', { admin: true }), 'comunicados/c1')));
    await assertFails(getDoc(doc(como('mod', { moderador: true }), 'comunicados/c1')));
    await assertFails(getDoc(doc(como('ana'), 'comunicados/c1')));
    await assertFails(setDoc(doc(como('adm', { admin: true }), 'comunicados/c2'), { tipo: 'COMUNICADO' }));
    await assertFails(deleteDoc(doc(como('adm', { admin: true }), 'comunicados/c1')));
  });
});
