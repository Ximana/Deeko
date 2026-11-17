'use strict';
/**
 * Cria `configuracao/regrasPontuacao` com os valores por omissão (Fase 4).
 *
 *   cd functions
 *   GOOGLE_CLOUD_PROJECT=deeko-dev GOOGLE_APPLICATION_CREDENTIALS=chave.json node scripts/semearRegrasPontuacao.js
 *   (acrescenta --forcar para SOBRESCREVER um documento que já exista)
 *
 * NÃO é obrigatório: sem o documento, a Function e a app usam estes mesmos valores. Serve para
 * os teres visíveis na consola e para o administrador (Fase 5) os editar. Ao alterar valores,
 * SOBE `versao` - fica registada em cada actividade e em cada movimento do livro. Mudar as
 * regras não é retroactivo: o que já foi pago não se recalcula.
 */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { REGRAS_OMISSAO } = require('../pontuacao/regras');

(async () => {
  initializeApp();
  const ref = getFirestore().doc('configuracao/regrasPontuacao');
  const existente = await ref.get();
  if (existente.exists && !process.argv.includes('--forcar')) {
    console.log('Já existe configuracao/regrasPontuacao (versao %s). Usa --forcar para sobrescrever.', existente.data().versao);
    return;
  }
  await ref.set({ ...REGRAS_OMISSAO, actualizadoEm: new Date(), actualizadoPor: 'semear' });
  console.log('Criado configuracao/regrasPontuacao com os valores por omissão.');
})().catch(e => { console.error(e); process.exit(1); });
