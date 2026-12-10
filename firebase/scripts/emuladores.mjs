#!/usr/bin/env node
/**
 * Arranca o BACKEND COMPLETO EM LOCAL, de graça e sem cartão: Auth + Firestore + Functions + Pub/Sub (+ UI)
 * e o agendador local, que faz correr as funções agendadas (o Cloud Scheduler só existe no plano Blaze).
 *
 *   npm run emuladores                   (a partir de firebase/)   ou   npm run emuladores   (a partir da raiz)
 *   npm run emuladores -- --limpo        começa sem os dados guardados em firebase/dados-emulador
 *   npm run emuladores -- --completo     inclui também o emulador do Hosting (porta 5000; precisa de sessão no firebase-tools)
 *   npm run emuladores -- --sem-agendador
 *   npm run emuladores -- --projecto=deeko-dev
 *
 * Os dados (contas e Firestore) são importados no arranque e exportados ao sair com Ctrl+C: fica tudo guardado
 * em firebase/dados-emulador. Não precisa de plano Blaze, de cartão, nem de rede para as Functions.
 * Precisa de Java (JDK 21+) para o Firestore e o Pub/Sub, e de `npm ci` em firebase/ e firebase/functions/.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const pasta = resolve(aqui, '..'); // firebase/
const args = process.argv.slice(2);
const tem = nome => args.includes(nome);
const valor = (nome, omissao) => args.find(a => a.startsWith(`${nome}=`))?.slice(nome.length + 1) ?? omissao;

const projecto = valor('--projecto', 'deeko-dev');
// Caminhos RELATIVOS a firebase/ (cwd dos processos): evita problemas com espaços no caminho (ex.: no Windows).
const dados = 'dados-emulador';
const importar = !tem('--limpo') && existsSync(join(pasta, dados, 'firebase-export-metadata.json'));
const alvos = ['auth', 'firestore', 'functions', 'pubsub', ...(tem('--completo') ? ['hosting'] : [])];

const binLocal = join('node_modules', '.bin', process.platform === 'win32' ? 'firebase.cmd' : 'firebase');
const [comando, prefixo] = existsSync(join(pasta, binLocal)) ? [`.${process.platform === 'win32' ? '\\' : '/'}${binLocal}`, []] : ['npx', ['--yes', 'firebase-tools']];
const argsFirebase = [
  ...prefixo, 'emulators:start', '--only', alvos.join(','), '--project', projecto,
  ...(importar ? ['--import', dados] : []),
  '--export-on-exit', dados,
];

if (tem('--dry-run')) {
  console.log(JSON.stringify({ comando, argsFirebase, agendador: !tem('--sem-agendador'), importar }, null, 2));
  process.exit(0);
}

if (!existsSync(join(pasta, 'functions', 'node_modules'))) {
  console.error('Faltam as dependências das Functions. Corre:  npm --prefix firebase/functions ci   (ou, na raiz: npm run instalar)');
  process.exit(1);
}

console.log(`
┌─ Deeko · backend local (plano gratuito, sem cartão) ───────────────────────────────────────────┐
│ Projecto: ${projecto.padEnd(20)} Dados: ${importar ? 'a importar de firebase/dados-emulador' : 'novos (vazios)'.padEnd(38)} │
│ Auth 9099 · Firestore 8080 · Functions 5001 · Pub/Sub 8085 · UI http://127.0.0.1:4000              │
│ Na app: MODO_BACKEND = 'emuladores' (apps/mobile/src/config/firebase.js)                         │
│ Ctrl+C para parar: os dados ficam guardados em firebase/dados-emulador.                          │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
`);

const shell = process.platform === 'win32';
const filhos = [];
const lancar = (cmd, a, opcoes = {}) => {
  const f = spawn(cmd, a, { cwd: pasta, stdio: 'inherit', shell, ...opcoes });
  filhos.push(f);
  return f;
};

const firebase = lancar(comando, argsFirebase);
const agendador = tem('--sem-agendador')
  ? null
  : lancar(process.execPath, [join('functions', 'scripts', 'agendadorLocal.js'), `--projecto=${projecto}`]);

// Ctrl+C chega a todos os processos do terminal; o Firebase precisa de tempo para EXPORTAR os dados antes de sair.
// Por isso não saímos aqui: esperamos que ele termine e só então paramos o agendador.
let aSair = false;
const parar = () => {
  if (aSair) return;
  aSair = true;
  if (agendador && !agendador.killed) agendador.kill('SIGTERM');
};
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => {
  parar();
  if (!firebase.killed && firebase.exitCode === null) firebase.kill(sinal);
});
firebase.on('exit', codigo => {
  parar();
  process.exit(codigo ?? 0);
});
firebase.on('error', e => {
  console.error('Não consegui arrancar o Firebase CLI:', e.message);
  parar();
  process.exit(1);
});
