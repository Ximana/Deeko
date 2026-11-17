/**
 * Ambiente do back-office. É FIXADO NO BUILD (NEXT_PUBLIC_*, ver scripts/com-ambiente.mjs):
 * cada deploy aponta a um só projecto Firebase (dev, staging ou prod).
 */
const NOMES = { dev: 'Desenvolvimento', staging: 'Staging', prod: 'Produção' };

export const AMBIENTE = process.env.NEXT_PUBLIC_DEEKO_AMBIENTE in NOMES ? process.env.NEXT_PUBLIC_DEEKO_AMBIENTE : 'dev';
export const NOME_AMBIENTE = NOMES[AMBIENTE];
export const EM_PRODUCAO = AMBIENTE === 'prod';

export const CONFIG_FIREBASE = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const REGIAO_FUNCTIONS = process.env.NEXT_PUBLIC_FIREBASE_REGIAO || 'europe-west1';
export const USAR_EMULADORES = process.env.NEXT_PUBLIC_USAR_EMULADORES === 'true';
export const CONFIGURADO = Boolean(CONFIG_FIREBASE.apiKey && CONFIG_FIREBASE.projectId);
