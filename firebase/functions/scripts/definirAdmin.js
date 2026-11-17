'use strict';
/**
 * Atribui (ou retira) papéis de back-office a uma conta - o ARRANQUE do primeiro administrador.
 * Depois disto, os papéis geriam-se no próprio back-office (página Equipa).
 *
 *   cd functions
 *   GOOGLE_CLOUD_PROJECT=<id-do-projecto> GOOGLE_APPLICATION_CREDENTIALS=chave.json \
 *     node scripts/definirAdmin.js ana@exemplo.com                       -> admin
 *     node scripts/definirAdmin.js ana@exemplo.com --papeis=moderador,parceiros
 *     node scripts/definirAdmin.js ana@exemplo.com --remover             -> retira todos
 *
 * A conta tem de existir (regista-te na app, ou cria-a na consola do Firebase) e ter o email
 * VERIFICADO. A pessoa tem de terminar sessão e entrar de novo no painel.
 * Fica uma entrada na auditoria (ator: "script:definirAdmin").
 */
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { TODOS_OS_PAPEIS } = require('../admin/papeis');

(async () => {
  const [email] = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const opcao = nome => process.argv.find(a => a.startsWith(`--${nome}`));
  if (!email || !email.includes('@')) {
    console.error('Uso: node scripts/definirAdmin.js <email> [--papeis=admin,moderador,parceiros] [--remover]');
    process.exit(1);
  }
  const remover = !!opcao('remover');
  const lista = (opcao('papeis')?.split('=')[1] ?? 'admin').split(',').map(p => p.trim()).filter(Boolean);
  const invalidos = lista.filter(p => !TODOS_OS_PAPEIS.includes(p));
  if (invalidos.length) {
    console.error(`Papéis inválidos: ${invalidos.join(', ')}. Válidos: ${TODOS_OS_PAPEIS.join(', ')}`);
    process.exit(1);
  }

  initializeApp();
  const auth = getAuth();
  const conta = await auth.getUserByEmail(email.toLowerCase());
  if (!remover && !conta.emailVerified) {
    console.error('O email desta conta ainda não está verificado. Verifica-o antes de lhe dar acesso de administração.');
    process.exit(1);
  }
  const antes = Object.fromEntries(TODOS_OS_PAPEIS.filter(p => conta.customClaims?.[p] === true).map(p => [p, true]));
  const resto = Object.fromEntries(Object.entries(conta.customClaims ?? {}).filter(([k]) => !TODOS_OS_PAPEIS.includes(k)));
  const depois = remover ? {} : Object.fromEntries(lista.map(p => [p, true]));

  await auth.setCustomUserClaims(conta.uid, { ...resto, ...depois });
  await auth.revokeRefreshTokens(conta.uid);
  const agora = new Date();
  await getFirestore().doc(`auditoria/${String(agora.getTime()).padStart(13, '0')}-script`).create({
    accao: 'PAPEIS_DEFINIR', entidadeTipo: 'utilizador', entidadeId: conta.uid,
    atorUid: 'script:definirAdmin', atorEmail: null, atorPapeis: [], quando: agora,
    ambiente: process.env.GOOGLE_CLOUD_PROJECT ?? null, antes: { papeis: antes }, depois: { papeis: depois },
    alterados: ['papeis'], motivo: remover ? 'Retirado por script' : 'Arranque por script', resultado: 'CONCLUIDO',
    extra: { alvoEmail: conta.email ?? null },
  });
  console.log(remover ? `Papéis retirados a ${email}.` : `${email} -> ${Object.keys(depois).join(', ')}. Tem de sair e entrar de novo no painel.`);
})().catch(e => { console.error(e.message ?? e); process.exit(1); });
