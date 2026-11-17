'use strict';
/**
 * Cria as conquistas de arranque (marcos: 1.ª actividade, 10 km, sequência de 7 dias...) em
 * `conquistas`, com auditoria. Só cria as que não existem (podes correr outra vez).
 *
 *   cd functions
 *   GOOGLE_CLOUD_PROJECT=<id> GOOGLE_APPLICATION_CREDENTIALS=chave.json node scripts/semearConquistas.js
 *
 * Depois ajusta tudo no back-office (Conquistas): títulos, limiares, estado.
 */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { TIPOS_CONQUISTA } = require('../desafios/modelo');

const CONQUISTAS = [
  { id: 'primeira-actividade', titulo: 'Primeira actividade', descricao: 'Completa a tua primeira actividade', icone: 'flag', tipo: 'TOTAL_ACTIVIDADES', limiar: 1, ordem: 1 },
  { id: 'dez-actividades', titulo: '10 actividades', descricao: 'Completa 10 actividades', icone: 'activity', tipo: 'TOTAL_ACTIVIDADES', limiar: 10, ordem: 2 },
  { id: 'dez-km', titulo: '10 km percorridos', descricao: 'Acumula 10 km em todas as actividades', icone: 'map-pin', tipo: 'DISTANCIA_TOTAL', limiar: 10, ordem: 3 },
  { id: 'cem-km', titulo: '100 km percorridos', descricao: 'Acumula 100 km em todas as actividades', icone: 'map', tipo: 'DISTANCIA_TOTAL', limiar: 100, ordem: 4 },
  { id: 'dez-km-numa-so', titulo: '10 km de uma vez', descricao: 'Completa 10 km numa só actividade', icone: 'trending-up', tipo: 'DISTANCIA_ACTIVIDADE', limiar: 10, ordem: 5 },
  { id: 'sete-dias', titulo: '7 dias seguidos', descricao: 'Treina 7 dias seguidos', icone: 'zap', tipo: 'SEQUENCIA_DIAS', limiar: 7, ordem: 6 },
  { id: 'primeiro-desafio', titulo: 'Primeiro desafio', descricao: 'Conclui o teu primeiro desafio', icone: 'target', tipo: 'DESAFIOS_CONCLUIDOS', limiar: 1, ordem: 7 },
  { id: 'cinco-desafios', titulo: '5 desafios', descricao: 'Conclui 5 desafios', icone: 'award', tipo: 'DESAFIOS_CONCLUIDOS', limiar: 5, ordem: 8 },
];

(async () => {
  initializeApp();
  const db = getFirestore();
  for (const c of CONQUISTAS) {
    const ref = db.doc(`conquistas/${c.id}`);
    if ((await ref.get()).exists) {
      console.log(`= ${c.id}: já existe`);
      continue;
    }
    const agora = new Date();
    const { id, ...dados } = c;
    const doc = { ...dados, unidade: TIPOS_CONQUISTA[c.tipo].unidade, estado: 'ACTIVO', versao: 1, criadoEm: agora, actualizadoEm: agora, actualizadoPor: 'back-office' };
    const batch = db.batch();
    batch.create(ref, doc);
    batch.create(db.doc(`auditoria/${String(agora.getTime()).padStart(13, '0')}-seed-conquista-${id}`), {
      accao: 'CONQUISTA_CRIAR', entidadeTipo: 'conquista', entidadeId: id, atorUid: 'script:semearConquistas', atorEmail: null, atorPapeis: [],
      quando: agora, ambiente: process.env.GOOGLE_CLOUD_PROJECT ?? null, antes: null, depois: doc, alterados: null,
      motivo: 'Conquistas de arranque', resultado: 'CONCLUIDO',
    });
    await batch.commit();
    console.log(`+ ${c.id}: criada`);
  }
})().catch(e => { console.error(e); process.exit(1); });
