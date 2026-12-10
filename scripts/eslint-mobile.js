#!/usr/bin/env node
/* Corre o ESLint da app (apps/mobile) só nos ficheiros indicados. Usado pelo lint-staged. Só os ERROS bloqueiam o commit: o código tem um historial de avisos (curly, inline-styles...) a limpar à parte. */
const { spawnSync } = require('child_process');
const path = require('path');
const mobile = path.join(__dirname, '..', 'apps', 'mobile');
const ficheiros = process.argv.slice(2).map(f => path.relative(mobile, path.resolve(f)));
if (!ficheiros.length) process.exit(0);
const eslint = path.join(mobile, 'node_modules', '.bin', 'eslint');
const r = spawnSync(eslint, [...ficheiros], { cwd: mobile, stdio: 'inherit' });
if (r.error) { console.error('ESLint da app não encontrado: corre `npm run instalar` (ou npm install em apps/mobile).'); process.exit(1); }
process.exit(r.status ?? 1);
