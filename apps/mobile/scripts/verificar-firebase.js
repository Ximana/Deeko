#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Verifica a configuração do Firebase de cada ambiente ANTES de compilar:
 *
 *   npm run firebase:verificar            # (em apps/mobile) todos os ambientes
 *   npm run firebase:verificar -- staging # só um
 *   (ou, da raiz do monorepo: npm run mobile -- firebase:verificar)
 *
 * Confere, para dev / staging / prod:
 *   - src/config/ambientes.js preenchido (projectId e Web client ID);
 *   - firebase/.firebaserc com os mesmos projectId;
 *   - Android: android/app/src/<amb>/google-services.json (pacote, projecto, cliente Web, SHA-1);
 *   - iOS: ios/Firebase/<amb>/GoogleService-Info.plist (bundle ID, projecto, URL scheme).
 *
 * Termina com código 1 se houver ERROS (serve de passo de CI). Avisos não falham.
 */
const fs = require('fs');
const path = require('path');

const PACOTE_BASE = 'com.deeko';
const SUFIXOS = { dev: '.dev', staging: '.staging', prod: '' };
const AMBIENTES_VALIDOS = Object.keys(SUFIXOS);

function lerAmbientes(raiz) {
  const origem = fs.readFileSync(path.join(raiz, 'src/config/ambientes.js'), 'utf8');
  // O ficheiro é ESM simples: tira os "export" e avalia só a constante AMBIENTES.
  const corpo = origem.replace(/export default [^;]+;/g, '').replace(/export (const|function)/g, '$1');
  // eslint-disable-next-line no-new-func
  return new Function(`${corpo}; return AMBIENTES;`)();
}

const lerJson = ficheiro => JSON.parse(fs.readFileSync(ficheiro, 'utf8'));

function chavePlist(texto, chave) {
  const m = texto.match(new RegExp(`<key>${chave}</key>\\s*<string>([^<]*)</string>`));
  return m ? m[1] : null;
}

function verificarAndroid(raiz, amb, esperado, resultado) {
  const ficheiro = path.join(raiz, `android/app/src/${amb}/google-services.json`);
  const rel = path.relative(raiz, ficheiro);
  if (!fs.existsSync(ficheiro)) {
    resultado.erro(`Falta ${rel} (descarrega-o da consola Firebase: app Android "${PACOTE_BASE}${SUFIXOS[amb]}").`);
    return;
  }
  let json;
  try {
    json = lerJson(ficheiro);
  } catch {
    resultado.erro(`${rel} não é um JSON válido.`);
    return;
  }
  const clientes = json.client ?? [];
  if (clientes.length === 0) {
    resultado.erro(`${rel} não tem nenhuma app registada ("client" vazio) - parece o ficheiro de exemplo.`);
    return;
  }
  const pacoteEsperado = PACOTE_BASE + SUFIXOS[amb];
  const cliente = clientes.find(c => c.client_info?.android_client_info?.package_name === pacoteEsperado);
  if (!cliente) {
    const existentes = clientes.map(c => c.client_info?.android_client_info?.package_name).join(', ');
    resultado.erro(`${rel}: não há app com o pacote "${pacoteEsperado}" (só: ${existentes}). Regista essa app no Firebase.`);
    return;
  }
  if (json.project_info?.project_id !== esperado.projectId) {
    resultado.erro(`${rel}: project_id é "${json.project_info?.project_id}", mas ambientes.js espera "${esperado.projectId}".`);
  }
  const oauth = cliente.oauth_client ?? [];
  const web = oauth.find(o => o.client_type === 3);
  if (!web) {
    resultado.erro(`${rel}: sem cliente OAuth Web (tipo 3). Activa o provedor Google em Authentication e volta a descarregar o ficheiro.`);
  } else if (web.client_id !== esperado.googleWebClientId) {
    resultado.erro(
      `${rel}: o cliente Web é "${web.client_id}", mas ambientes.js tem googleWebClientId "${esperado.googleWebClientId}". ` +
        'O Google Sign-In vai falhar.',
    );
  }
  if (!oauth.some(o => o.client_type === 1)) {
    resultado.aviso(`${rel}: nenhum SHA-1 registado (sem cliente Android). Google Sign-In e SMS falham até acrescentares o SHA-1/SHA-256 na consola e voltares a descarregar o ficheiro.`);
  }
}

function verificarIos(raiz, amb, esperado, resultado) {
  const ficheiro = path.join(raiz, `ios/Firebase/${amb}/GoogleService-Info.plist`);
  const rel = path.relative(raiz, ficheiro);
  if (!fs.existsSync(ficheiro)) {
    resultado.erro(`Falta ${rel} (descarrega-o da consola Firebase: app iOS "${PACOTE_BASE}").`);
    return;
  }
  const texto = fs.readFileSync(ficheiro, 'utf8');
  const projectId = chavePlist(texto, 'PROJECT_ID');
  if (!projectId) {
    resultado.erro(`${rel} não tem PROJECT_ID - parece o ficheiro de exemplo.`);
    return;
  }
  if (projectId !== esperado.projectId) {
    resultado.erro(`${rel}: PROJECT_ID é "${projectId}", mas ambientes.js espera "${esperado.projectId}".`);
  }
  const bundle = chavePlist(texto, 'BUNDLE_ID');
  if (bundle !== PACOTE_BASE) {
    resultado.erro(`${rel}: BUNDLE_ID é "${bundle}", esperado "${PACOTE_BASE}".`);
  }
  if (!chavePlist(texto, 'REVERSED_CLIENT_ID')) {
    resultado.erro(`${rel}: sem REVERSED_CLIENT_ID. Activa o provedor Google em Authentication e volta a descarregar o ficheiro.`);
  }
}

/**
 * `raiz` = pasta da app mobile (apps/mobile). O `.firebaserc` vive em firebase/ (monorepo):
 * procura-se primeiro em `raiz` (útil em testes) e depois em ../../firebase.
 */
function localizarFirebaserc(raiz) {
  const local = path.join(raiz, '.firebaserc');
  return fs.existsSync(local) ? local : path.join(raiz, '..', '..', 'firebase', '.firebaserc');
}

function verificar({ raiz = process.cwd(), ambientes: escolhidos = AMBIENTES_VALIDOS } = {}) {
  const resultado = { erros: [], avisos: [], ok: [] };
  const alvo = { erro: m => resultado.erros.push(m), aviso: m => resultado.avisos.push(m) };
  const config = lerAmbientes(raiz);

  let firebaserc = {};
  try {
    firebaserc = lerJson(localizarFirebaserc(raiz)).projects ?? {};
  } catch {
    resultado.erros.push('firebase/.firebaserc em falta ou inválido.');
  }

  escolhidos.forEach(amb => {
    const esperado = config[amb];
    const antes = resultado.erros.length;
    const local = { erro: m => alvo.erro(`[${amb}] ${m}`), aviso: m => alvo.aviso(`[${amb}] ${m}`) };

    if (!esperado) {
      local.erro('não existe em src/config/ambientes.js.');
      return;
    }
    if (/COLOCA/i.test(esperado.projectId)) local.erro('projectId por preencher em src/config/ambientes.js.');
    if (/COLOCA/i.test(esperado.googleWebClientId)) local.erro('googleWebClientId por preencher em src/config/ambientes.js.');
    if (firebaserc[amb] !== esperado.projectId) {
      local.erro(`.firebaserc tem "${firebaserc[amb] ?? '(nada)'}" para "${amb}", mas ambientes.js tem "${esperado.projectId}".`);
    }
    if (!/COLOCA/i.test(esperado.projectId)) {
      verificarAndroid(raiz, amb, esperado, local);
      verificarIos(raiz, amb, esperado, local);
    }
    if (resultado.erros.length === antes) resultado.ok.push(amb);
  });
  return resultado;
}

function main() {
  const pedido = process.argv[2];
  if (pedido && !AMBIENTES_VALIDOS.includes(pedido)) {
    console.error(`Ambiente desconhecido "${pedido}". Usa: ${AMBIENTES_VALIDOS.join(' | ')}`);
    process.exit(2);
  }
  const r = verificar({ ambientes: pedido ? [pedido] : AMBIENTES_VALIDOS });
  r.ok.forEach(a => console.log(`✅ ${a}: configuração coerente`));
  r.avisos.forEach(m => console.log(`⚠️  ${m}`));
  r.erros.forEach(m => console.log(`❌ ${m}`));
  console.log(`\n${r.ok.length} ambiente(s) OK · ${r.avisos.length} aviso(s) · ${r.erros.length} erro(s)`);
  process.exit(r.erros.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { verificar, lerAmbientes };
