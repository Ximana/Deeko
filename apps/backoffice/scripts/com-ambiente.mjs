#!/usr/bin/env node
/**
 * Corre um comando com as variáveis de `.env.<ambiente>` (dev | staging | prod | emuladores).
 * É assim que UM código aponta a TRÊS projectos Firebase: o ambiente é escolhido no build/deploy
 * (npm run build:staging, deploy:prod...), nunca em runtime nem pelo utilizador.
 *
 *   node scripts/com-ambiente.mjs staging next build
 */
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const AMBIENTES = ['dev', 'staging', 'prod', 'emuladores'];
const [ambiente, comando, ...args] = process.argv.slice(2);

if (!AMBIENTES.includes(ambiente) || !comando) {
  console.error(`Uso: com-ambiente.mjs <${AMBIENTES.join('|')}> <comando> [args]`);
  process.exit(1);
}

const ficheiro = resolve(process.cwd(), `.env.${ambiente}`);
if (!existsSync(ficheiro)) {
  console.error(`Falta ${ficheiro}. Copia .env.example (ou .env.emuladores.example) e preenche-o.`);
  process.exit(1);
}

const env = { ...process.env };
for (const linha of readFileSync(ficheiro, 'utf8').split(/\r?\n/)) {
  const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (!m || linha.trim().startsWith('#')) continue;
  env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

// Salvaguarda: o ficheiro de um ambiente não pode declarar outro (evita "deploy:prod" a apontar a staging).
const declarado = env.NEXT_PUBLIC_DEEKO_AMBIENTE;
const esperado = ambiente === 'emuladores' ? 'dev' : ambiente;
if (declarado !== esperado) {
  console.error(`.env.${ambiente} declara NEXT_PUBLIC_DEEKO_AMBIENTE=${declarado}, esperava ${esperado}.`);
  process.exit(1);
}
const obrigatorias = ['NEXT_PUBLIC_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'NEXT_PUBLIC_FIREBASE_APP_ID'];
const em_falta = obrigatorias.filter(k => !env[k]);
if (em_falta.length) {
  console.error(`Em falta em .env.${ambiente}: ${em_falta.join(', ')}`);
  process.exit(1);
}
if (ambiente !== 'emuladores' && (env.NEXT_PUBLIC_USAR_EMULADORES === 'true' || env.NEXT_PUBLIC_BACKEND_MODO === 'emuladores')) {
  console.error('Os emuladores (NEXT_PUBLIC_USAR_EMULADORES=true / NEXT_PUBLIC_BACKEND_MODO=emuladores) só são permitidos em .env.emuladores.');
  console.error(`Sem cartão, em .env.${ambiente} usa NEXT_PUBLIC_BACKEND_MODO=spark (Firebase real, sem Functions).`);
  process.exit(1);
}
if (!['emuladores', 'spark', 'completo', undefined].includes(env.NEXT_PUBLIC_BACKEND_MODO)) {
  console.error(`NEXT_PUBLIC_BACKEND_MODO inválido: "${env.NEXT_PUBLIC_BACKEND_MODO}" (usa emuladores | spark | completo).`);
  process.exit(1);
}

console.log(`> ambiente: ${ambiente} (projecto ${env.NEXT_PUBLIC_FIREBASE_PROJECT_ID})`);
const r = spawnSync(comando, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
