#!/usr/bin/env node
/**
 * Corre um comando com as variáveis de `.env.<ambiente>` (dev | staging | prod), se o ficheiro existir.
 * Como no back-office, o ambiente é fixado NO BUILD (nunca em runtime). Diferença: aqui o ficheiro é opcional
 * (não há chaves Firebase), e em PRODUÇÃO o build recusa-se a correr se faltarem os dados legais (scripts/pendentes.mjs).
 *
 *   node scripts/com-ambiente.mjs prod next build
 */
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pendentesProd } from './pendentes.mjs';

const AMBIENTES = ['dev', 'staging', 'prod'];
const [ambiente, comando, ...args] = process.argv.slice(2);
if (!AMBIENTES.includes(ambiente) || !comando) {
  console.error(`Uso: com-ambiente.mjs <${AMBIENTES.join('|')}> <comando> [args]`);
  process.exit(1);
}

const env = { ...process.env };
const ficheiro = resolve(process.cwd(), `.env.${ambiente}`);
if (existsSync(ficheiro)) {
  for (const linha of readFileSync(ficheiro, 'utf8').split(/\r?\n/)) {
    if (linha.trim().startsWith('#')) continue;
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*([^#]*?)\s*(?:#.*)?$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} else {
  console.log(`> sem .env.${ambiente}: valores por omissão (ver .env.example)`);
}

const declarado = env.NEXT_PUBLIC_DEEKO_AMBIENTE;
if (declarado && declarado !== ambiente) {
  console.error(`.env.${ambiente} declara NEXT_PUBLIC_DEEKO_AMBIENTE=${declarado}, esperava ${ambiente}.`);
  process.exit(1);
}
env.NEXT_PUBLIC_DEEKO_AMBIENTE = ambiente;

if (ambiente === 'prod' && comando === 'next' && args[0] === 'build') {
  const falta = pendentesProd(env);
  if (falta.length) {
    console.error('Produção bloqueada: falta preencher\n  - ' + falta.join('\n  - '));
    console.error('(ver apps/landing/.env.example e README)');
    process.exit(1);
  }
}

console.log(`> ambiente: ${ambiente}`);
const r = spawnSync(comando, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
