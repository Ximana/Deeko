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

// Região das Cloud Functions: tem de coincidir com REGIAO em firebase/functions/index.js. (`eur3` NÃO é uma região de Functions.)
export const REGIAO_FUNCTIONS = process.env.NEXT_PUBLIC_FIREBASE_REGIAO || 'europe-west1';

/**
 * Modo do backend (NEXT_PUBLIC_BACKEND_MODO), o mesmo conceito da app mobile (docs/MODO_SPARK.md):
 *   'emuladores'  tudo local (npm run dev:emuladores): grátis, sem cartão, com todas as Functions
 *   'spark'       Firebase real no plano gratuito, SEM Functions: as operações de administração (que passam todas por
 *                 Functions) mostram "servidor não activo" em vez de falhar às cegas
 *   'completo'    Firebase real com Functions publicadas (plano Blaze)
 * Sem o valor, mantém-se o comportamento antigo: NEXT_PUBLIC_USAR_EMULADORES=true -> emuladores; senão -> completo.
 */
export function resolverModoBackend(modo, usarEmuladores) {
  if (modo === 'emuladores' || modo === 'spark' || modo === 'completo') return modo;
  return usarEmuladores === 'true' ? 'emuladores' : 'completo';
}
export const MODO_BACKEND = resolverModoBackend(process.env.NEXT_PUBLIC_BACKEND_MODO, process.env.NEXT_PUBLIC_USAR_EMULADORES);
export const USAR_EMULADORES = MODO_BACKEND === 'emuladores';
export const FUNCOES_ACTIVAS = MODO_BACKEND !== 'spark';
export const CONFIGURADO = Boolean(CONFIG_FIREBASE.apiKey && CONFIG_FIREBASE.projectId);
