'use client';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { CONFIG_FIREBASE, REGIAO_FUNCTIONS, USAR_EMULADORES } from './ambientes';

let servicos = null;

/** Inicializa o Firebase uma só vez (e liga aos emuladores só em `emuladores`). */
export function firebase() {
  if (servicos) return servicos;
  const app = getApps().length ? getApp() : initializeApp(CONFIG_FIREBASE);
  const auth = getAuth(app);
  const bd = getFirestore(app);
  const funcoes = getFunctions(app, REGIAO_FUNCTIONS);
  if (USAR_EMULADORES) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(bd, '127.0.0.1', 8080);
    connectFunctionsEmulator(funcoes, '127.0.0.1', 5001);
  }
  servicos = { app, auth, bd, funcoes };
  return servicos;
}
