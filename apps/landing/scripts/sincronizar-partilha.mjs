#!/usr/bin/env node
/**
 * O site público serve também os links de partilha/convites (ADR 0004). Os ficheiros que o iOS/Android
 * exigem em /.well-known têm UMA fonte: firebase/hosting-partilha/.well-known. Antes de cada build (e do dev)
 * copiam-se para public/.well-known (ignorado pelo git), para saírem em out/ sem duplicar nada à mão.
 * O og-padrao.png (imagem por omissão das pré-visualizações) também tem a fonte lá; confirma que é igual.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const app = resolve(aqui, '..');
const fonte = resolve(app, '../../firebase/hosting-partilha');

if (!existsSync(resolve(fonte, '.well-known'))) {
  console.error(`Não encontro ${fonte}/.well-known. Corre isto dentro do monorepo.`);
  process.exit(1);
}
const destino = resolve(app, 'public/.well-known');
rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
cpSync(resolve(fonte, '.well-known'), destino, { recursive: true });

const og = resolve(fonte, 'og-padrao.png');
if (existsSync(og)) {
  mkdirSync(resolve(app, 'public'), { recursive: true });
  cpSync(og, resolve(app, 'public/og-padrao.png'));
}
console.log('> .well-known e og-padrao.png sincronizados de firebase/hosting-partilha');
