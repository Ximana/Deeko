/**
 * Testes de segurança de storage.rules, contra o emulador do Storage.
 *
 *   npm run test:regras
 *
 * Quando mudares storage.rules, muda/acrescenta aqui o caso correspondente.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc: docFs, setDoc: setDocFs } = require('firebase/firestore');
const { ref, uploadBytes, getBytes, getDownloadURL, deleteObject, listAll } = require('firebase/storage');

let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-deeko',
    storage: { rules: fs.readFileSync(path.join(__dirname, '..', 'storage.rules'), 'utf8') },
    // As regras dos comprovativos (Fase 11) consultam o documento do pagamento.
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => { await env.clearStorage(); await env.clearFirestore(); });

const como = uid => env.authenticatedContext(uid).storage();
const anonimo = () => env.unauthenticatedContext().storage();

const JPEG = { contentType: 'image/jpeg' };
const bytes = n => new Uint8Array(n).fill(1);
const FICHEIRO = 'avatares/ana/avatar_1730000000000.jpg';

/** Põe uma foto sem passar pelas regras. */
const existe = (caminho = FICHEIRO) =>
  env.withSecurityRulesDisabled(ctx => uploadBytes(ref(ctx.storage(), caminho), bytes(10), JPEG));

describe('enviar a foto de perfil', () => {
  it('PERMITE ao dono enviar um JPEG, PNG ou WebP pequeno', async () => {
    const s = como('ana');
    await assertSucceeds(uploadBytes(ref(s, 'avatares/ana/avatar_1730000000001.jpg'), bytes(100 * 1024), JPEG));
    await assertSucceeds(uploadBytes(ref(s, 'avatares/ana/avatar_1730000000002.jpg'), bytes(100), { contentType: 'image/png' }));
    await assertSucceeds(uploadBytes(ref(s, 'avatares/ana/avatar_1730000000003.jpg'), bytes(100), { contentType: 'image/webp' }));
  });

  it('PERMITE o tamanho máximo exacto (2 MB) e NEGA 1 byte a mais', async () => {
    const s = como('ana');
    await assertSucceeds(uploadBytes(ref(s, 'avatares/ana/avatar_1730000000001.jpg'), bytes(2 * 1024 * 1024), JPEG));
    await assertFails(uploadBytes(ref(s, 'avatares/ana/avatar_1730000000002.jpg'), bytes(2 * 1024 * 1024 + 1), JPEG));
  });

  it('NEGA ficheiros que não são imagens raster (PDF, HTML, SVG, executáveis, sem tipo)', async () => {
    const s = como('ana');
    for (const contentType of ['application/pdf', 'text/html', 'image/svg+xml', 'application/octet-stream', 'image/gif']) {
      await assertFails(uploadBytes(ref(s, 'avatares/ana/avatar_1730000000001.jpg'), bytes(100), { contentType }));
    }
    await assertFails(uploadBytes(ref(s, 'avatares/ana/avatar_1730000000001.jpg'), bytes(100)));
  });

  it('NEGA ficheiros vazios', async () => {
    await assertFails(uploadBytes(ref(como('ana'), 'avatares/ana/avatar_1730000000001.jpg'), bytes(0), JPEG));
  });

  it('NEGA nomes de ficheiro fora do padrão avatar_<timestamp>.jpg', async () => {
    const s = como('ana');
    for (const nome of ['foto.jpg', 'avatar_abc.jpg', 'avatar_1730000000000.html', 'avatar_1730000000000.jpg.exe', 'AVATAR_1730000000000.jpg']) {
      await assertFails(uploadBytes(ref(s, `avatares/ana/${nome}`), bytes(100), JPEG));
    }
  });

  it('NEGA enviar para a pasta de OUTRO utilizador', async () => {
    await assertFails(uploadBytes(ref(como('mau'), FICHEIRO), bytes(100), JPEG));
  });

  it('NEGA sem sessão', async () => {
    await assertFails(uploadBytes(ref(anonimo(), FICHEIRO), bytes(100), JPEG));
  });

  it('NEGA substituir a foto de outro utilizador (ficheiro já existente)', async () => {
    await existe();
    await assertFails(uploadBytes(ref(como('mau'), FICHEIRO), bytes(100), JPEG));
  });

  it('NEGA escrever noutros sítios do Storage (negar por omissão)', async () => {
    const s = como('ana');
    await assertFails(uploadBytes(ref(s, 'fotos/ana/x.jpg'), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(s, 'avatares/x.jpg'), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(s, 'avatares/ana/sub/avatar_1730000000000.jpg'), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(s, 'x.jpg'), bytes(100), JPEG));
  });
});

describe('ver a foto de perfil', () => {
  beforeEach(async () => { await existe(); });

  it('qualquer utilizador autenticado vê a foto de outro (aparece no perfil público)', async () => {
    await assertSucceeds(getBytes(ref(como('maria'), FICHEIRO)));
    await assertSucceeds(getDownloadURL(ref(como('maria'), FICHEIRO)));
  });

  it('NEGA ver sem sessão', async () => {
    await assertFails(getBytes(ref(anonimo(), FICHEIRO)));
  });

  it('só o dono lista a sua pasta (a app lista-a para apagar as fotos antigas)', async () => {
    await assertSucceeds(listAll(ref(como('ana'), 'avatares/ana')));
    await assertFails(listAll(ref(como('maria'), 'avatares/ana')));
    await assertFails(listAll(ref(anonimo(), 'avatares/ana')));
    await assertFails(listAll(ref(como('ana'), 'avatares')));
  });
});

describe('apagar a foto de perfil', () => {
  beforeEach(async () => { await existe(); });

  it('PERMITE ao dono apagar a sua foto', async () => {
    await assertSucceeds(deleteObject(ref(como('ana'), FICHEIRO)));
  });

  it('NEGA a outro utilizador e a anónimos', async () => {
    await assertFails(deleteObject(ref(como('maria'), FICHEIRO)));
    await assertFails(deleteObject(ref(anonimo(), FICHEIRO)));
  });
});

// ---------------------------------------------------------------------------
// Fase 7 - fotos e vídeos das publicações: publicacoes/{publicacaoId}/{ficheiro}
// ---------------------------------------------------------------------------
describe('média das publicações', () => {
  const PUB = 'ana-1730000000000-ab12';
  const MP4 = { contentType: 'video/mp4' };

  it('PERMITE ao autor (id da publicação começa pelo seu uid) enviar fotos até 5 MB e vídeos até 50 MB', async () => {
    const s = como('ana');
    await assertSucceeds(uploadBytes(ref(s, `publicacoes/${PUB}/foto_1abcde.jpg`), bytes(100), JPEG));
    await assertSucceeds(uploadBytes(ref(s, `publicacoes/${PUB}/foto_2abcde.png`), bytes(5 * 1024 * 1024), { contentType: 'image/png' }));
    await assertSucceeds(uploadBytes(ref(s, `publicacoes/${PUB}/video_1abc.mp4`), bytes(1024), MP4));
    await assertSucceeds(uploadBytes(ref(s, `publicacoes/${PUB}/video_2abc.mov`), bytes(1024), { contentType: 'video/quicktime' }));
  });

  it('NEGA: de outra pessoa, tamanhos a mais, tipos estranhos, nomes fora do padrão, substituir', async () => {
    await assertFails(uploadBytes(ref(como('rui'), `publicacoes/${PUB}/foto_1abcde.jpg`), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(anonimo(), `publicacoes/${PUB}/foto_1abcde.jpg`), bytes(100), JPEG));
    const s = como('ana');
    await assertFails(uploadBytes(ref(s, `publicacoes/${PUB}/foto_3abcde.jpg`), bytes(5 * 1024 * 1024 + 1), JPEG));
    await assertFails(uploadBytes(ref(s, `publicacoes/${PUB}/video_3abc.mp4`), bytes(50 * 1024 * 1024 + 1), MP4));
    await assertFails(uploadBytes(ref(s, `publicacoes/${PUB}/doc_1abcde.jpg`.replace('doc_1abcde.jpg', 'a.jpg')), bytes(10), JPEG)); // nome curto
    await assertFails(uploadBytes(ref(s, `publicacoes/${PUB}/ficheiro_1.svg`), bytes(10), { contentType: 'image/svg+xml' }));
    await assertFails(uploadBytes(ref(s, `publicacoes/${PUB}/ficheiro_1.mp4`), bytes(10), JPEG)); // tipo não corresponde
    await assertFails(uploadBytes(ref(s, `publicacoes/${PUB}/ficheiro_1.jpg`), bytes(10), { contentType: 'text/html' }));
    await assertSucceeds(uploadBytes(ref(s, `publicacoes/${PUB}/foto_9abcde.jpg`), bytes(10), JPEG));
    await assertFails(uploadBytes(ref(s, `publicacoes/${PUB}/foto_9abcde.jpg`), bytes(11), JPEG)); // substituir
  });

  it('LER: qualquer autenticado com o caminho; listar a pasta: ninguém; apagar: só o autor', async () => {
    await existe(`publicacoes/${PUB}/foto_1abcde.jpg`);
    await assertSucceeds(getBytes(ref(como('rui'), `publicacoes/${PUB}/foto_1abcde.jpg`)));
    await assertFails(getBytes(ref(anonimo(), `publicacoes/${PUB}/foto_1abcde.jpg`)));
    await assertFails(listAll(ref(como('ana'), `publicacoes/${PUB}`)));
    await assertFails(deleteObject(ref(como('rui'), `publicacoes/${PUB}/foto_1abcde.jpg`)));
    await assertSucceeds(deleteObject(ref(como('ana'), `publicacoes/${PUB}/foto_1abcde.jpg`)));
  });
});

// ---------------------------------------------------------------------------------- Fase 9
describe('capas das Matangas e banners dos eventos (Fase 9)', () => {
  const { setDoc, doc } = require('firebase/firestore');
  const CAPA = 'matangas/ana-m1-abcdef/capa_1730000000000.jpg';
  const poeKamone = (matangaId, uid, papel) => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), `matangas/${matangaId}/kamones/${uid}`), { uid, matangaId, papel }));
  const poeMatanga = matangaId => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), `matangas/${matangaId}`), { nome: 'M', estado: 'ACTIVA' }));

  it('antes de a Matanga existir, só quem a cria (id começa pelo uid) envia a capa', async () => {
    await assertSucceeds(uploadBytes(ref(como('ana'), CAPA), bytes(100 * 1024), JPEG));
    await assertFails(uploadBytes(ref(como('rui'), CAPA), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(anonimo(), CAPA), bytes(100), JPEG));
  });

  it('só imagens até 3 MB e com o nome controlado', async () => {
    await assertFails(uploadBytes(ref(como('ana'), 'matangas/ana-m1-abcdef/capa_1730000000000.jpg'), bytes(4 * 1024 * 1024), JPEG));
    await assertFails(uploadBytes(ref(como('ana'), 'matangas/ana-m1-abcdef/capa_1730000000000.jpg'), bytes(10), { contentType: 'video/mp4' }));
    await assertFails(uploadBytes(ref(como('ana'), 'matangas/ana-m1-abcdef/qualquer.jpg'), bytes(10), JPEG));
  });

  it('depois de existir: o dono e os administradores mudam a capa; o criador que já saiu e os membros não', async () => {
    await poeMatanga('ana-m1-abcdef');
    await poeKamone('ana-m1-abcdef', 'bia', 'DONO');
    await poeKamone('ana-m1-abcdef', 'rui', 'MEMBRO');
    await poeKamone('ana-m1-abcdef', 'sol', 'ADMIN');
    await assertSucceeds(uploadBytes(ref(como('bia'), CAPA), bytes(100), JPEG));
    await assertSucceeds(uploadBytes(ref(como('sol'), 'matangas/ana-m1-abcdef/capa_1730000000001.jpg'), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(como('rui'), 'matangas/ana-m1-abcdef/capa_1730000000002.jpg'), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(como('ana'), 'matangas/ana-m1-abcdef/capa_1730000000003.jpg'), bytes(100), JPEG)); // criador já não é Kamone
    await assertSucceeds(deleteObject(ref(como('bia'), CAPA)));
  });

  it('qualquer autenticado vê a capa; ninguém lista a pasta', async () => {
    await env.withSecurityRulesDisabled(ctx => uploadBytes(ref(ctx.storage(), CAPA), bytes(10), JPEG));
    await assertSucceeds(getBytes(ref(como('eva'), CAPA)));
    await assertFails(getBytes(ref(anonimo(), CAPA)));
    await assertFails(listAll(ref(como('ana'), 'matangas/ana-m1-abcdef')));
  });

  it('banner do evento: só o organizador (id com o uid), nome controlado', async () => {
    const B = 'eventos/ana-e1-abcdef/banner_1730000000000.jpg';
    await assertSucceeds(uploadBytes(ref(como('ana'), B), bytes(100 * 1024), JPEG));
    await assertFails(uploadBytes(ref(como('rui'), B), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(como('ana'), 'eventos/ana-e1-abcdef/x.jpg'), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(como('ana'), 'eventos/ana-e1-abcdef/banner_1730000000001.jpg'), bytes(4 * 1024 * 1024), JPEG));
    await assertSucceeds(deleteObject(ref(como('ana'), B)));
    await assertFails(deleteObject(ref(como('rui'), B)));
  });
});

describe('comprovativos de transferência (Fase 11)', () => {
  const ID = 'ana-pedido0001';
  const COMP = `comprovativos/${ID}/comprovativo_1730000000000.jpg`;
  const poePagamento = (extra = {}) => env.withSecurityRulesDisabled(ctx => setDocFs(docFs(ctx.firestore(), 'pagamentos', ID), { utilizadorId: 'ana', metodo: 'TRANSFERENCIA', estado: 'PENDENTE', ...extra }));

  it('PERMITE ao dono enviar imagem ou PDF de uma transferência por pagar', async () => {
    await poePagamento();
    await assertSucceeds(uploadBytes(ref(como('ana'), COMP), bytes(200 * 1024), JPEG));
    await assertSucceeds(uploadBytes(ref(como('ana'), `comprovativos/${ID}/comprovativo_1730000000001.png`), bytes(100), { contentType: 'image/png' }));
    await assertSucceeds(uploadBytes(ref(como('ana'), `comprovativos/${ID}/comprovativo_1730000000002.pdf`), bytes(100), { contentType: 'application/pdf' }));
  });

  it('NEGA se o pagamento não existe, não é transferência, já não está por pagar ou é de outra pessoa', async () => {
    await assertFails(uploadBytes(ref(como('ana'), COMP), bytes(100), JPEG)); // não existe
    await poePagamento({ metodo: 'REFERENCIA' });
    await assertFails(uploadBytes(ref(como('ana'), COMP), bytes(100), JPEG));
    await poePagamento({ estado: 'PAGO' });
    await assertFails(uploadBytes(ref(como('ana'), COMP), bytes(100), JPEG));
    await poePagamento({ estado: 'CANCELADO' });
    await assertFails(uploadBytes(ref(como('ana'), COMP), bytes(100), JPEG));
    await poePagamento();
    await assertFails(uploadBytes(ref(como('rui'), COMP), bytes(100), JPEG)); // o id não começa pelo uid dele
    await assertFails(uploadBytes(ref(anonimo(), COMP), bytes(100), JPEG));
    await poePagamento({ utilizadorId: 'outro' }); // id de «ana» mas o documento é de outro
    await assertFails(uploadBytes(ref(como('ana'), COMP), bytes(100), JPEG));
  });

  it('NEGA tipos errados, nomes livres, tamanho a mais, extensão que não corresponde ao tipo', async () => {
    await poePagamento();
    const s = como('ana');
    await assertFails(uploadBytes(ref(s, COMP), bytes(100), { contentType: 'application/zip' }));
    await assertFails(uploadBytes(ref(s, COMP), bytes(100), { contentType: 'image/svg+xml' }));
    await assertFails(uploadBytes(ref(s, COMP), bytes(100), { contentType: 'application/pdf' })); // .jpg com tipo PDF
    await assertFails(uploadBytes(ref(s, `comprovativos/${ID}/comprovativo_1730000000003.pdf`), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(s, `comprovativos/${ID}/foto.jpg`), bytes(100), JPEG));
    await assertFails(uploadBytes(ref(s, COMP), bytes(0), JPEG));
    await assertFails(uploadBytes(ref(s, COMP), bytes(5 * 1024 * 1024 + 1), JPEG));
    await assertSucceeds(uploadBytes(ref(s, COMP), bytes(5 * 1024 * 1024), JPEG));
  });

  it('NEGA ler (nem o dono, nem ninguém na app), listar, substituir e apagar', async () => {
    await poePagamento();
    await assertSucceeds(uploadBytes(ref(como('ana'), COMP), bytes(100), JPEG));
    await assertFails(getBytes(ref(como('ana'), COMP)));
    await assertFails(getBytes(ref(como('rui'), COMP)));
    await assertFails(getDownloadURL(ref(como('ana'), COMP)));
    await assertFails(listAll(ref(como('ana'), `comprovativos/${ID}`)));
    await assertFails(uploadBytes(ref(como('ana'), COMP), bytes(100), JPEG)); // substituir
    await assertFails(deleteObject(ref(como('ana'), COMP)));
  });
});
