'use strict';
/**
 * Fase 7 - prepara os perfis públicos que JÁ existiam (criados nas Fases 1-6) para o módulo social:
 *   - campos de pesquisa (nomeBusca, ultimoNomeBusca);
 *   - espelho de estatísticas, local, privacidade e suspensão a partir de `utilizadores/{uid}`;
 *   - contadores a zero (numAmigos, numSeguidores, numASeguir, numPublicacoes) se ainda não existirem;
 *   - tempo activo e melhores marcas, a partir das actividades validadas;
 *   - (opcional) o 1.º cálculo dos rankings.
 *
 * Idempotente: pode correr-se mais de uma vez. Sem `--aplicar` só mostra o que faria.
 *
 *   cd functions
 *   GOOGLE_CLOUD_PROJECT=<id> GOOGLE_APPLICATION_CREDENTIALS=chave.json node scripts/migrarSocial.js            # ensaio
 *   GOOGLE_CLOUD_PROJECT=<id> GOOGLE_APPLICATION_CREDENTIALS=chave.json node scripts/migrarSocial.js --aplicar --ranking
 */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { criarServicoPerfil } = require('../social/perfil');
const { criarServicoRanking } = require('../social/ranking');

const aplicar = process.argv.includes('--aplicar');
const comRanking = process.argv.includes('--ranking');

(async () => {
  initializeApp();
  const db = getFirestore();
  const perfil = criarServicoPerfil({ db });
  console.log(aplicar ? 'A APLICAR alterações.' : 'ENSAIO (nada é escrito). Usa --aplicar para escrever.');

  let ultimo = null;
  let total = 0;
  let semPerfil = 0;
  for (;;) {
    let q = db.collection('utilizadores').orderBy('__name__').limit(200);
    if (ultimo) q = q.startAfter(ultimo);
    const pagina = await q.get();
    if (!pagina.docs.length) break;
    for (const u of pagina.docs) {
      total += 1;
      const ref = db.doc(`perfisPublicos/${u.id}`);
      const p = await ref.get();
      if (!p.exists) { semPerfil += 1; console.log(`- ${u.id}: sem perfisPublicos (ignorado)`); continue; }
      const d = p.data();
      const contadores = {};
      ['numAmigos', 'numSeguidores', 'numASeguir', 'numPublicacoes'].forEach(c => { if (!Number.isFinite(d[c])) contadores[c] = 0; });
      console.log(`${aplicar ? '*' : '~'} ${u.id}: ${Object.keys(contadores).length ? `contadores ${Object.keys(contadores).join(',')} · ` : ''}busca, estatísticas, marcas`);
      if (!aplicar) continue;
      if (Object.keys(contadores).length) await ref.update(contadores);
      await perfil.sincronizarBusca(u.id, (await ref.get()).data());
      await perfil.espelharUtilizador(u.id, null, u.data());
      await perfil.recalcularActividades(u.id);
    }
    ultimo = pagina.docs[pagina.docs.length - 1];
    if (pagina.docs.length < 200) break;
  }
  console.log(`${total} utilizadores vistos, ${semPerfil} sem perfil público.`);

  if (aplicar && comRanking) {
    const r = await criarServicoRanking({ db }).calcularTodos();
    console.log('Rankings:', JSON.stringify(r));
  }
})().catch(e => { console.error(e); process.exit(1); });
