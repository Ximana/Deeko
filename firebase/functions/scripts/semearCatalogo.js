'use strict';
/**
 * Cria os 3 planos de subscrição de arranque (os de src/config/subscricao.js) em
 * `planosSubscricao`, com auditoria. Só cria os que não existem.
 *
 *   cd functions
 *   GOOGLE_CLOUD_PROJECT=<id> GOOGLE_APPLICATION_CREDENTIALS=chave.json node scripts/semearCatalogo.js
 *
 * Os PREÇOS reais confirmam-se no back-office (Planos). Parceiros, recompensas e desafios criam-se lá.
 */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const PLANOS = [
  { id: 'mensal', nome: 'Mensal', duracaoDias: 30, preco: 1500, ordem: 1, destaque: false },
  { id: 'trimestral', nome: 'Trimestral', duracaoDias: 90, preco: 4000, ordem: 2, destaque: false },
  { id: 'anual', nome: 'Anual', duracaoDias: 365, preco: 14000, ordem: 3, destaque: true },
];

(async () => {
  initializeApp();
  const db = getFirestore();
  for (const p of PLANOS) {
    const ref = db.doc(`planosSubscricao/${p.id}`);
    if ((await ref.get()).exists) {
      console.log(`= ${p.id}: já existe`);
      continue;
    }
    const agora = new Date();
    const { id, ...dados } = p;
    const doc = { ...dados, moeda: 'AOA', estado: 'ACTIVO', versao: 1, criadoEm: agora, actualizadoEm: agora, actualizadoPor: 'back-office' };
    const batch = db.batch();
    batch.create(ref, doc);
    batch.create(db.doc(`auditoria/${String(agora.getTime()).padStart(13, '0')}-seed-${id}`), {
      accao: 'PLANO_CRIAR', entidadeTipo: 'plano', entidadeId: id, atorUid: 'script:semearCatalogo', atorEmail: null, atorPapeis: [],
      quando: agora, ambiente: process.env.GOOGLE_CLOUD_PROJECT ?? null, antes: null, depois: doc, alterados: null,
      motivo: 'Planos de arranque', resultado: 'CONCLUIDO',
    });
    await batch.commit();
    console.log(`+ ${p.id}: criado`);
  }
})().catch(e => { console.error(e); process.exit(1); });
