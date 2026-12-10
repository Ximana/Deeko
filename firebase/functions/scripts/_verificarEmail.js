'use strict';
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
initializeApp();
(async () => {
  const u = await getAuth().getUserByEmail(process.argv[2].toLowerCase());
  await getAuth().updateUser(u.uid, { emailVerified: true });
  console.log('Email marcado como verificado.');
})().catch(e => { console.error(e.message); process.exit(1); });
