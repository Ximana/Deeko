#!/usr/bin/env node
/**
 * CONTRATOS entre as Cloud Functions (servidor) e os clientes (app mobile e back-office).
 *
 * As funções *callable* são a API do Deeko. Este script:
 *   1. carrega firebase/functions/index.js com os módulos do Firebase "falsos" (sem rede nem
 *      credenciais) para descobrir TODAS as callables exportadas (incluindo as geradas em ciclos);
 *   2. procura nos clientes (apps/mobile/src e apps/backoffice/src) cada chamada `chamar*('nome', ...)`
 *      e `httpsCallable(..., 'nome')`;
 *   3. escreve/compara  packages/contratos/callables.json  (o registo versionado do contrato).
 *
 * Falha (exit 1) quando:
 *   - um cliente chama uma callable que o servidor NÃO exporta (erro de contrato: renomeada/removida);
 *   - o registo callables.json difere do estado real (alguém mudou a API sem rever o contrato:
 *     corre `node packages/contratos/gerar.js` e inclui o ficheiro no PR - o CODEOWNERS pede revisão).
 *
 * Uso:  node packages/contratos/gerar.js              actualiza o registo
 *       node packages/contratos/gerar.js --verificar  só verifica (CI)
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const RAIZ = path.join(__dirname, '..', '..');
const REGISTO = path.join(__dirname, 'callables.json');
const soVerificar = process.argv.includes('--verificar');

// ---------- 1. servidor ----------
function descobrirCallables() {
  const stub = () => {
    const alvo = function stub() {};
    return new Proxy(alvo, {
      get: (_, p) => (p === Symbol.toPrimitive ? () => '' : p === 'then' ? undefined : stub()),
      apply: () => stub(),
      construct: () => stub(),
    });
  };
  const origem = Module._load;
  const nativos = new Set(Module.builtinModules);
  Module._load = function carregar(pedido, pai, eMain) {
    if (pedido.startsWith('.') || pedido.startsWith('/') || nativos.has(pedido) || pedido.startsWith('node:')) {
      return origem.call(this, pedido, pai, eMain);
    }
    if (pedido === 'firebase-functions/v2/https') {
      return { onCall: () => ({ __tipo: 'callable' }), onRequest: () => ({ __tipo: 'http' }), HttpsError: class HttpsError extends Error {} };
    }
    return stub(); // firebase-admin, firebase-functions/*, nodemailer, ... (só interessa a forma do index)
  };
  const antesEnv = { ...process.env };
  try {
    const indice = origem.call(Module, path.join(RAIZ, 'firebase/functions/index.js'), module, false);
    return Object.entries(indice).filter(([, v]) => v && v.__tipo === 'callable').map(([k]) => k).sort();
  } finally {
    Module._load = origem;
    process.env = antesEnv;
  }
}

// ---------- 2. clientes ----------
function ficheiros(dir) {
  const saida = [];
  const visitar = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.next', 'out', 'assets'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) visitar(p);
      else if (/\.(js|jsx|mjs|ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) saida.push(p);
    }
  };
  visitar(dir);
  return saida;
}

function usosNoCliente(dir) {
  const usos = new Set();
  const padroes = [/\bchamar[A-Za-z]*\(\s*['"`]([A-Za-z0-9_]+)['"`]/g, /httpsCallable\(.{0,60}?,\s*['"`]([A-Za-z0-9_]+)['"`]/g];
  for (const f of ficheiros(dir)) {
    const txt = fs.readFileSync(f, 'utf8');
    for (const re of padroes) for (const m of txt.matchAll(re)) usos.add(m[1]);
  }
  return usos;
}

const servidor = descobrirCallables();
const mobile = usosNoCliente(path.join(RAIZ, 'apps/mobile/src'));
const backoffice = usosNoCliente(path.join(RAIZ, 'apps/backoffice/src'));

const erros = [];
for (const [nome, usos] of [['app mobile', mobile], ['back-office', backoffice]]) {
  for (const n of [...usos].sort()) {
    if (!servidor.includes(n)) erros.push(`${nome} chama "${n}", mas as Functions não exportam essa callable.`);
  }
}

const registo = {
  $comentario: 'GERADO por packages/contratos/gerar.js - não editar à mão. Lista as callables das Cloud Functions e quem as chama (a API entre servidor e clientes).',
  total: servidor.length,
  callables: Object.fromEntries(servidor.map(n => [n, { mobile: mobile.has(n), backoffice: backoffice.has(n) }])),
};
const novo = `${JSON.stringify(registo, null, 2)}\n`;
const atual = fs.existsSync(REGISTO) ? fs.readFileSync(REGISTO, 'utf8') : '';

if (erros.length) {
  console.error('❌ Contrato quebrado:\n - ' + erros.join('\n - '));
  process.exit(1);
}
if (soVerificar) {
  if (atual !== novo) {
    console.error('❌ packages/contratos/callables.json está desactualizado: a API das Functions mudou.\n   Corre `node packages/contratos/gerar.js`, revê as diferenças e inclui o ficheiro no PR.');
    process.exit(1);
  }
  console.log(`✔ Contratos OK: ${servidor.length} callables; app usa ${[...mobile].length}, back-office usa ${[...backoffice].length}.`);
} else {
  fs.writeFileSync(REGISTO, novo);
  console.log(`Registo escrito: ${servidor.length} callables (app: ${mobile.size}, back-office: ${backoffice.size}).`);
}
