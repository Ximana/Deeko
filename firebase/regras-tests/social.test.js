/**
 * Fase 7 - regras do módulo social, contra o EMULADOR:   npm run test:regras
 *
 * Critérios: bloquear impede ver/ser visto; só amigos (ou toda a gente, se PUBLICA) vêem; o cliente nunca escreve
 * relações, feeds, denúncias nem rankings; kule e dicas só de quem pode ver a publicação e só com o nome real;
 * a moderação lê as denúncias e as publicações em revisão.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, Timestamp, serverTimestamp,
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

const pub = (id, autorId, extra = {}) => ({
  autorId, autor: { nome: `Nome ${autorId}`, avatarUrl: null }, tipo: 'DICA', texto: 'olá', visibilidade: 'AMIGOS', estado: 'ACTIVA',
  midia: [], numKule: 0, numDicas: 0, criadoEm: Timestamp.now(), ...extra,
});

beforeEach(async () => {
  await env.clearFirestore();
  await semRegras(async db => {
    for (const u of ['ana', 'rui', 'eva', 'mau']) await setDoc(doc(db, 'perfisPublicos', u), { uid: u, nome: `Nome ${u}`, avatarUrl: null, criadoEm: Timestamp.now() });
    // ana e rui são amigos (simétrico); eva é estranha; mau foi bloqueado pela ana
    await setDoc(doc(db, 'amizades/ana_rui'), { uid: 'ana', amigoId: 'rui' });
    await setDoc(doc(db, 'amizades/rui_ana'), { uid: 'rui', amigoId: 'ana' });
    await setDoc(doc(db, 'bloqueios/ana_mau'), { bloqueadorId: 'ana', bloqueadoId: 'mau' });
    await setDoc(doc(db, 'publicacoes/ana-amigos'), pub('ana-amigos', 'ana'));
    await setDoc(doc(db, 'publicacoes/ana-publica'), pub('ana-publica', 'ana', { visibilidade: 'PUBLICA' }));
    await setDoc(doc(db, 'publicacoes/ana-revisao'), pub('ana-revisao', 'ana', { visibilidade: 'PUBLICA', estado: 'EM_REVISAO' }));
    await setDoc(doc(db, 'publicacoes/ana-removida'), pub('ana-removida', 'ana', { visibilidade: 'PUBLICA', estado: 'REMOVIDA' }));
    await setDoc(doc(db, 'pedidosAmizade/eva_ana'), { de: 'eva', para: 'ana', estado: 'PENDENTE' });
    await setDoc(doc(db, 'seguidores/eva_ana'), { seguidorId: 'eva', seguidoId: 'ana' });
    await setDoc(doc(db, 'denuncias/eva_PUBLICACAO_ana-publica'), { denuncianteId: 'eva', estado: 'PENDENTE' });
    await setDoc(doc(db, 'rankings/semanal'), { top: [] });
    await setDoc(doc(db, 'rankings/semanal/posicoes/ana'), { uid: 'ana', posicao: 1 });
    await setDoc(doc(db, 'feeds/rui/itens/ana-amigos'), { publicacaoId: 'ana-amigos', autorId: 'ana' });
  });
});

describe('perfis públicos e bloqueios', () => {
  it('lê-se o perfil de quem não está bloqueado; anónimo não; ninguém lista perfis', async () => {
    await assertSucceeds(getDoc(doc(como('eva'), 'perfisPublicos/ana')));
    await assertFails(getDoc(doc(anonimo(), 'perfisPublicos/ana')));
    await assertFails(getDocs(collection(como('eva'), 'perfisPublicos')));
  });

  it('bloquear impede ver E ser visto (nos dois sentidos)', async () => {
    await assertFails(getDoc(doc(como('mau'), 'perfisPublicos/ana'))); // bloqueado não vê quem o bloqueou
    await assertFails(getDoc(doc(como('ana'), 'perfisPublicos/mau'))); // quem bloqueou também não vê
    await assertSucceeds(getDoc(doc(como('mau'), 'perfisPublicos/mau'))); // o próprio sempre
  });

  it('o bloqueado não lê o bloqueio; o bloqueador lê os seus; ninguém escreve', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'bloqueios/ana_mau')));
    await assertFails(getDoc(doc(como('mau'), 'bloqueios/ana_mau')));
    await assertFails(setDoc(doc(como('mau'), 'bloqueios/mau_eva'), { bloqueadorId: 'mau', bloqueadoId: 'eva' }));
    await assertFails(deleteDoc(doc(como('ana'), 'bloqueios/ana_mau')));
  });
});

describe('amizades, pedidos e seguidores', () => {
  it('cada um lê só o seu lado; nada se escreve do cliente', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'amizades/ana_rui')));
    await assertFails(getDoc(doc(como('ana'), 'amizades/rui_ana'))); // o outro lado é do outro
    await assertFails(getDoc(doc(como('eva'), 'amizades/ana_rui')));
    await assertSucceeds(getDocs(query(collection(como('ana'), 'amizades'), where('uid', '==', 'ana'))));
    await assertFails(getDocs(collection(como('ana'), 'amizades')));
    await assertFails(setDoc(doc(como('eva'), 'amizades/eva_ana'), { uid: 'eva', amigoId: 'ana' }));
    await assertFails(setDoc(doc(como('ana'), 'amizades/ana_eva'), { uid: 'ana', amigoId: 'eva' }));
    await assertFails(deleteDoc(doc(como('ana'), 'amizades/ana_rui')));
  });

  it('perguntar a relação com alguém (documento que pode não existir) funciona só nos ids próprios', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'amizades/ana_eva')));
    await assertSucceeds(getDoc(doc(como('ana'), 'bloqueios/ana_eva')));
    await assertSucceeds(getDoc(doc(como('ana'), 'pedidosAmizade/eva_ana')));
    await assertSucceeds(getDoc(doc(como('ana'), 'pedidosAmizade/ana_eva')));
    await assertSucceeds(getDoc(doc(como('ana'), 'seguidores/ana_eva')));
    await assertFails(getDoc(doc(como('ana'), 'amizades/eva_rui')));
    await assertFails(getDoc(doc(como('ana'), 'pedidosAmizade/eva_rui')));
  });

  it('pedidos: lêem-se os enviados e os recebidos; não se escrevem', async () => {
    await assertSucceeds(getDoc(doc(como('eva'), 'pedidosAmizade/eva_ana')));
    await assertSucceeds(getDoc(doc(como('ana'), 'pedidosAmizade/eva_ana')));
    await assertFails(getDoc(doc(como('rui'), 'pedidosAmizade/eva_ana')));
    await assertFails(updateDoc(doc(como('ana'), 'pedidosAmizade/eva_ana'), { estado: 'ACEITE' }));
    await assertFails(setDoc(doc(como('eva'), 'pedidosAmizade/eva_rui'), { de: 'eva', para: 'rui', estado: 'PENDENTE' }));
  });

  it('seguidores: leitura das partes; sem escrita', async () => {
    await assertSucceeds(getDoc(doc(como('eva'), 'seguidores/eva_ana')));
    await assertFails(getDoc(doc(como('rui'), 'seguidores/eva_ana')));
    await assertFails(setDoc(doc(como('rui'), 'seguidores/rui_ana'), { seguidorId: 'rui', seguidoId: 'ana' }));
  });
});

describe('ler publicações', () => {
  it('de amigos: só o autor e os amigos; públicas: qualquer autenticado', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'publicacoes/ana-amigos')));
    await assertSucceeds(getDoc(doc(como('rui'), 'publicacoes/ana-amigos')));
    await assertFails(getDoc(doc(como('eva'), 'publicacoes/ana-amigos')));
    await assertSucceeds(getDoc(doc(como('eva'), 'publicacoes/ana-publica')));
    await assertFails(getDoc(doc(anonimo(), 'publicacoes/ana-publica')));
  });

  it('bloqueado não vê nem as públicas de quem o bloqueou', async () => {
    await assertFails(getDoc(doc(como('mau'), 'publicacoes/ana-publica')));
  });

  it('em revisão: só o autor e a moderação; removida: só a moderação', async () => {
    await assertFails(getDoc(doc(como('eva'), 'publicacoes/ana-revisao')));
    await assertSucceeds(getDoc(doc(como('ana'), 'publicacoes/ana-revisao')));
    await assertSucceeds(getDoc(doc(como('mod', { moderador: true }), 'publicacoes/ana-revisao')));
    await assertFails(getDoc(doc(como('ana'), 'publicacoes/ana-removida')));
    await assertSucceeds(getDoc(doc(como('mod', { moderador: true }), 'publicacoes/ana-removida')));
  });

  it('listas: o perfil de alguém filtra por autor+estado (+ visibilidade para quem não é amigo), com limite', async () => {
    const recentes = (db, extra = []) => getDocs(query(collection(db, 'publicacoes'), where('autorId', '==', 'ana'), where('estado', '==', 'ACTIVA'), ...extra, orderBy('criadoEm', 'desc'), limit(10)));
    await assertSucceeds(recentes(como('rui')));
    await assertSucceeds(recentes(como('eva'), [where('visibilidade', '==', 'PUBLICA')]));
    await assertFails(recentes(como('eva'))); // sem filtrar por PUBLICA a consulta podia devolver as de amigos
    await assertFails(getDocs(query(collection(como('rui'), 'publicacoes'), where('autorId', '==', 'ana'), where('estado', '==', 'ACTIVA'), limit(500))));
  });

  it('o cliente não cria nem altera publicações; o autor pode apagar as suas, os outros não', async () => {
    await assertFails(setDoc(doc(como('ana'), 'publicacoes/ana-nova'), pub('ana-nova', 'ana')));
    await assertFails(updateDoc(doc(como('ana'), 'publicacoes/ana-amigos'), { numKule: 999 }));
    await assertFails(updateDoc(doc(como('ana'), 'publicacoes/ana-amigos'), { estado: 'ACTIVA' }));
    await assertFails(deleteDoc(doc(como('rui'), 'publicacoes/ana-amigos')));
    await assertSucceeds(deleteDoc(doc(como('ana'), 'publicacoes/ana-amigos')));
  });
});

describe('kule', () => {
  const kule = (uid, extra = {}) => ({ uid, nome: `Nome ${uid}`, avatarUrl: null, criadoEm: serverTimestamp(), ...extra });

  it('quem vê a publicação dá kule em seu nome; retira o seu', async () => {
    await assertSucceeds(setDoc(doc(como('rui'), 'publicacoes/ana-amigos/reaccoes/rui'), kule('rui')));
    await assertSucceeds(setDoc(doc(como('eva'), 'publicacoes/ana-publica/reaccoes/eva'), kule('eva')));
    await assertSucceeds(deleteDoc(doc(como('eva'), 'publicacoes/ana-publica/reaccoes/eva')));
  });

  it('NEGA: em nome de outro, sem ver a publicação, nome falso, publicação oculta, bloqueado', async () => {
    await assertFails(setDoc(doc(como('rui'), 'publicacoes/ana-amigos/reaccoes/eva'), kule('eva')));
    await assertFails(setDoc(doc(como('eva'), 'publicacoes/ana-amigos/reaccoes/eva'), kule('eva'))); // não é amiga
    await assertFails(setDoc(doc(como('eva'), 'publicacoes/ana-publica/reaccoes/eva'), kule('eva', { nome: 'Outro Nome' })));
    await assertFails(setDoc(doc(como('eva'), 'publicacoes/ana-revisao/reaccoes/eva'), kule('eva')));
    await assertFails(setDoc(doc(como('mau'), 'publicacoes/ana-publica/reaccoes/mau'), kule('mau')));
    await assertFails(setDoc(doc(como('eva'), 'publicacoes/ana-publica/reaccoes/eva'), kule('eva', { extra: 1 })));
  });

  it('não se apaga o kule de outro, e não se actualiza', async () => {
    await semRegras(db => setDoc(doc(db, 'publicacoes/ana-publica/reaccoes/eva'), kule('eva', { criadoEm: Timestamp.now() })));
    await assertFails(deleteDoc(doc(como('rui'), 'publicacoes/ana-publica/reaccoes/eva')));
    await assertFails(updateDoc(doc(como('eva'), 'publicacoes/ana-publica/reaccoes/eva'), { nome: 'X' }));
  });
});

describe('dicas (comentários)', () => {
  const dica = (uid, extra = {}) => ({ autorId: uid, autor: { nome: `Nome ${uid}`, avatarUrl: null }, texto: 'Boa!', estado: 'ACTIVO', criadoEm: serverTimestamp(), ...extra });

  it('escreve quem vê a publicação, com o seu nome', async () => {
    await assertSucceeds(setDoc(doc(como('rui'), 'publicacoes/ana-amigos/comentarios/c1'), dica('rui')));
    await assertSucceeds(setDoc(doc(como('eva'), 'publicacoes/ana-publica/comentarios/c2'), dica('eva')));
  });

  it('NEGA: outro autor, estado forçado, texto vazio/longo, nome falso, sem ver, bloqueado', async () => {
    const c = id => doc(como('eva'), `publicacoes/ana-publica/comentarios/${id}`);
    await assertFails(setDoc(c('x1'), dica('rui')));
    await assertFails(setDoc(c('x2'), dica('eva', { estado: 'REMOVIDO' })));
    await assertFails(setDoc(c('x3'), dica('eva', { texto: '' })));
    await assertFails(setDoc(c('x4'), dica('eva', { texto: 'a'.repeat(301) })));
    await assertFails(setDoc(c('x5'), dica('eva', { autor: { nome: 'Falso', avatarUrl: null } })));
    await assertFails(setDoc(doc(como('eva'), 'publicacoes/ana-amigos/comentarios/x6'), dica('eva')));
    await assertFails(setDoc(doc(como('mau'), 'publicacoes/ana-publica/comentarios/x7'), dica('mau')));
  });

  it('ler: só as ACTIVAS (a consulta tem de o dizer); apagar: o autor da dica ou o da publicação', async () => {
    await semRegras(async db => {
      await setDoc(doc(db, 'publicacoes/ana-publica/comentarios/ok'), dica('rui', { criadoEm: Timestamp.now() }));
      await setDoc(doc(db, 'publicacoes/ana-publica/comentarios/oculto'), dica('rui', { estado: 'EM_REVISAO', criadoEm: Timestamp.now() }));
    });
    await assertSucceeds(getDocs(query(collection(como('eva'), 'publicacoes/ana-publica/comentarios'), where('estado', '==', 'ACTIVO'), orderBy('criadoEm'), limit(30))));
    await assertFails(getDocs(collection(como('eva'), 'publicacoes/ana-publica/comentarios')));
    // a moderação lê as dicas de publicações já ocultas/removidas e as que estão em revisão
    await semRegras(db => setDoc(doc(db, 'publicacoes/ana-revisao/comentarios/x'), dica('rui', { criadoEm: Timestamp.now() })));
    await assertSucceeds(getDoc(doc(como('mod', { moderador: true }), 'publicacoes/ana-revisao/comentarios/x')));
    await assertSucceeds(getDoc(doc(como('mod', { moderador: true }), 'publicacoes/ana-publica/comentarios/oculto')));
    await assertFails(deleteDoc(doc(como('eva'), 'publicacoes/ana-publica/comentarios/ok')));
    await assertSucceeds(deleteDoc(doc(como('ana'), 'publicacoes/ana-publica/comentarios/ok'))); // autora da publicação
    await assertSucceeds(deleteDoc(doc(como('rui'), 'publicacoes/ana-publica/comentarios/oculto'))); // autor da dica
  });
});

describe('guardadas, ocultas e feed', () => {
  it('só o dono, só a sua referência', async () => {
    await assertSucceeds(setDoc(doc(como('eva'), 'utilizadores/eva/guardadas/ana-publica'), { publicacaoId: 'ana-publica', em: serverTimestamp() }));
    await assertFails(setDoc(doc(como('eva'), 'utilizadores/eva/guardadas/outra'), { publicacaoId: 'ana-publica', em: serverTimestamp() }));
    await assertFails(setDoc(doc(como('rui'), 'utilizadores/eva/ocultas/x'), { publicacaoId: 'x', em: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(como('eva'), 'utilizadores/eva/ocultas/x'), { publicacaoId: 'x', em: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(como('eva'), 'utilizadores/eva/ocultas/x')));
  });

  it('o feed: o dono lê e limpa; ninguém escreve; os outros não espreitam', async () => {
    await assertSucceeds(getDocs(query(collection(como('rui'), 'feeds/rui/itens'), orderBy('criadoEm', 'desc'), limit(15))));
    await assertFails(getDocs(collection(como('eva'), 'feeds/rui/itens')));
    await assertFails(setDoc(doc(como('rui'), 'feeds/rui/itens/falso'), { publicacaoId: 'falso', autorId: 'ana' }));
    await assertFails(setDoc(doc(como('ana'), 'feeds/rui/itens/falso'), { publicacaoId: 'falso', autorId: 'ana' }));
    await assertSucceeds(deleteDoc(doc(como('rui'), 'feeds/rui/itens/ana-amigos')));
  });
});

describe('denúncias, moderação e ranking', () => {
  it('só a moderação lê denúncias; ninguém as escreve do cliente', async () => {
    await assertSucceeds(getDoc(doc(como('mod', { moderador: true }), 'denuncias/eva_PUBLICACAO_ana-publica')));
    await assertSucceeds(getDocs(query(collection(como('chefe', { admin: true }), 'denuncias'), where('estado', '==', 'PENDENTE'), orderBy('criadoEm', 'desc'), limit(100))));
    await assertFails(getDoc(doc(como('eva'), 'denuncias/eva_PUBLICACAO_ana-publica'))); // nem o próprio denunciante
    await assertFails(setDoc(doc(como('eva'), 'denuncias/eva_UTILIZADOR_ana'), { denuncianteId: 'eva', estado: 'PENDENTE' }));
    await assertFails(updateDoc(doc(como('mod', { moderador: true }), 'denuncias/eva_PUBLICACAO_ana-publica'), { estado: 'RESOLVIDA' }));
  });

  it('ranking: o top é de todos; a posição só do dono; ninguém escreve', async () => {
    await assertSucceeds(getDoc(doc(como('eva'), 'rankings/semanal')));
    await assertFails(getDoc(doc(anonimo(), 'rankings/semanal')));
    await assertSucceeds(getDoc(doc(como('ana'), 'rankings/semanal/posicoes/ana')));
    await assertFails(getDoc(doc(como('eva'), 'rankings/semanal/posicoes/ana')));
    await assertFails(setDoc(doc(como('ana'), 'rankings/semanal/posicoes/ana'), { uid: 'ana', posicao: 1 }));
    await assertFails(updateDoc(doc(como('chefe', { admin: true }), 'rankings/semanal'), { top: [] }));
  });
});

describe('perfil público: só o nome e a foto são do dono', () => {
  it('o servidor guarda estatísticas e contadores que o dono não consegue forjar', async () => {
    await semRegras(db => setDoc(doc(db, 'utilizadores/ana'), { uid: 'ana', nome: 'Nome ana', avatarUrl: null }));
    await assertFails(updateDoc(doc(como('ana'), 'perfisPublicos/ana'), { numAmigos: 500 }));
    await assertFails(updateDoc(doc(como('ana'), 'perfisPublicos/ana'), { estatisticas: { kmTotais: 99999 } }));
    await assertFails(updateDoc(doc(como('ana'), 'perfisPublicos/ana'), { perfilPublico: true }));
  });
});
