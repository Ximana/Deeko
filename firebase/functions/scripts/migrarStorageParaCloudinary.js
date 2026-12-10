'use strict';
/**
 * Migra os ficheiros que JÁ estão no Firebase Storage para o Cloudinary e actualiza o Firestore:
 *   utilizadores/{uid}.avatarUrl · perfisPublicos/{uid}.avatarUrl (as cópias desnormalizadas acompanham pelo trigger do perfil)
 *   publicacoes/{id}.midia[]   · matangas/{id}.capaUrl   · eventos/{id}.bannerUrl
 *   pagamentos/{id}.comprovativo.caminho (comprovativos: ficam PRIVADOS no Cloudinary)
 *
 * Só toca em URLs do Firebase Storage (as fotos do Google/Apple e os URLs que já são do Cloudinary ficam como estão).
 * Idempotente: pode correr-se mais de uma vez (`overwrite: false`; o que já foi migrado já não aponta para o Firebase).
 * Sem `--aplicar` só mostra o que faria. Os ficheiros do Storage NÃO são apagados (apaga-os à mão depois de confirmares).
 *
 *   cd functions
 *   export GOOGLE_CLOUD_PROJECT=<id> GOOGLE_APPLICATION_CREDENTIALS=chave.json
 *   export CLOUDINARY_CLOUD_NAME=... CLOUDINARY_API_KEY=... CLOUDINARY_API_SECRET=...
 *   export FIREBASE_STORAGE_BUCKET=<id>.firebasestorage.app      # (ou <id>.appspot.com)
 *   node scripts/migrarStorageParaCloudinary.js              # ensaio
 *   node scripts/migrarStorageParaCloudinary.js --aplicar
 */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const C = require('../cloudinary/modelo');

const aplicar = process.argv.includes('--aplicar');

/** `https://firebasestorage.googleapis.com/v0/b/<bucket>/o/avatares%2Fx%2Fa.jpg?alt=media&token=..` -> `avatares/x/a.jpg` */
function caminhoDoUrlFirebase(url) {
  const m = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?]+)/.exec(String(url ?? ''));
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

async function enviar(cloudinary, bucket, caminho, { privado = false } = {}) {
  const recurso = C.recursoDoCaminho(caminho);
  const publicId = C.publicIdDe(caminho);
  const [buffer] = await bucket.file(caminho).download();
  if (!aplicar) return { caminho, url: null };
  const r = await new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream(
      { public_id: publicId, resource_type: recurso, type: privado ? 'authenticated' : 'upload', overwrite: false },
      (erro, res) => (erro ? reject(erro) : resolve(res)),
    ).end(buffer);
  });
  return { caminho: C.caminhoDePublicId(r.public_id, r.format), url: privado ? null : r.secure_url };
}

(async () => {
  const { v2: cloudinary } = require('cloudinary');
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET, secure: true,
  });
  initializeApp({ storageBucket: process.env.FIREBASE_STORAGE_BUCKET });
  const db = getFirestore();
  const bucket = getStorage().bucket();
  console.log(aplicar ? 'A APLICAR alterações.' : 'ENSAIO (nada é enviado nem escrito). Usa --aplicar para migrar.');

  const resumo = { migrados: 0, falhas: 0 };
  const tentar = async (descricao, fn) => {
    try {
      const r = await fn();
      resumo.migrados += 1;
      console.log(`✔ ${descricao}`);
      return r;
    } catch (erro) {
      resumo.falhas += 1;
      console.log(`✘ ${descricao}: ${erro?.message ?? JSON.stringify(erro)}`);
      return null;
    }
  };

  async function porColecao(colecao, tratar) {
    let ultimo = null;
    for (;;) {
      let q = db.collection(colecao).orderBy('__name__').limit(200);
      if (ultimo) q = q.startAfter(ultimo);
      const pagina = await q.get();
      if (!pagina.docs.length) break;
      for (const d of pagina.docs) await tratar(d); // eslint-disable-line no-await-in-loop
      ultimo = pagina.docs[pagina.docs.length - 1];
    }
  }

  // Fotos de perfil (as cópias em comentários/Kamones/publicações acompanham o perfil público pelo trigger).
  for (const colecao of ['utilizadores', 'perfisPublicos']) {
    await porColecao(colecao, async d => { // eslint-disable-line no-await-in-loop
      const caminho = caminhoDoUrlFirebase(d.data().avatarUrl);
      if (!caminho) return;
      const r = await tentar(`${colecao}/${d.id} avatar`, () => enviar(cloudinary, bucket, caminho));
      if (r && aplicar) await d.ref.update({ avatarUrl: r.url });
    });
  }

  await porColecao('publicacoes', async d => {
    const midia = Array.isArray(d.data().midia) ? d.data().midia : [];
    if (!midia.some(m => caminhoDoUrlFirebase(m?.url))) return;
    const nova = [];
    let ok = true;
    for (const m of midia) {
      const caminho = caminhoDoUrlFirebase(m?.url);
      if (!caminho) { nova.push(m); continue; }
      const r = await tentar(`publicacoes/${d.id} ${caminho}`, () => enviar(cloudinary, bucket, caminho)); // eslint-disable-line no-await-in-loop
      if (!r) { ok = false; nova.push(m); continue; }
      nova.push({ ...m, caminho: r.caminho ?? caminho, url: r.url ?? m.url });
    }
    if (ok && aplicar) await d.ref.update({ midia: nova });
  });

  for (const [colecao, campo] of [['matangas', 'capaUrl'], ['eventos', 'bannerUrl']]) {
    await porColecao(colecao, async d => { // eslint-disable-line no-await-in-loop
      const caminho = caminhoDoUrlFirebase(d.data()[campo]);
      if (!caminho) return;
      const r = await tentar(`${colecao}/${d.id} ${campo}`, () => enviar(cloudinary, bucket, caminho));
      if (r && aplicar) await d.ref.update({ [campo]: r.url });
    });
  }

  await porColecao('pagamentos', async d => {
    const caminho = d.data().comprovativo?.caminho;
    if (typeof caminho !== 'string' || !caminho.startsWith('comprovativos/')) return;
    const [existe] = await bucket.file(caminho).exists();
    if (!existe) return; // já migrado (ou apagado)
    const r = await tentar(`pagamentos/${d.id} comprovativo`, () => enviar(cloudinary, bucket, caminho, { privado: true }));
    if (r && aplicar) await d.ref.update({ 'comprovativo.caminho': r.caminho });
  });

  console.log(`Fim: ${resumo.migrados} migrados, ${resumo.falhas} falhas.`);
  process.exit(resumo.falhas ? 1 : 0);
})().catch(erro => { console.error(erro); process.exit(1); });

