/** @jest-environment node */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { verificar } = require('../scripts/verificar-firebase');

const IDS = { dev: 'deeko-dev', staging: 'deeko-staging', prod: 'deeko-prod' };
const SUFIXO = { dev: '.dev', staging: '.staging', prod: '' };
const webId = amb => `111-${amb}.apps.googleusercontent.com`;

let raiz;
const escrever = (rel, conteudo) => {
  const f = path.join(raiz, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo, null, 2));
};

const androidJson = (amb, { pacote = `com.deeko${SUFIXO[amb]}`, projectId = IDS[amb], web = webId(amb), sha = true } = {}) => ({
  project_info: { project_id: projectId },
  client: [{
    client_info: { android_client_info: { package_name: pacote } },
    oauth_client: [
      ...(sha ? [{ client_id: `a-${amb}`, client_type: 1 }] : []),
      ...(web ? [{ client_id: web, client_type: 3 }] : []),
    ],
  }],
});
const plist = (amb, { projectId = IDS[amb], bundle = 'com.deeko', revertido = true } = {}) => `<?xml version="1.0"?><plist><dict>
<key>PROJECT_ID</key><string>${projectId}</string><key>BUNDLE_ID</key><string>${bundle}</string>
${revertido ? '<key>REVERSED_CLIENT_ID</key><string>com.googleusercontent.apps.111</string>' : ''}</dict></plist>`;

function criarProjecto() {
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'deeko-'));
  escrever('.firebaserc', { projects: { default: IDS.dev, ...IDS } });
  const corpo = Object.keys(IDS).map(a => `${a}: { projectId: '${IDS[a]}', googleWebClientId: '${webId(a)}' }`).join(',\n');
  escrever('src/config/ambientes.js', `export const AMBIENTES = {\n${corpo}\n};\nexport default AMBIENTES;\n`);
  Object.keys(IDS).forEach(a => {
    escrever(`android/app/src/${a}/google-services.json`, androidJson(a));
    escrever(`ios/Firebase/${a}/GoogleService-Info.plist`, plist(a));
  });
}

beforeEach(criarProjecto);
afterEach(() => fs.rmSync(raiz, { recursive: true, force: true }));

const erros = (opcoes = {}) => verificar({ raiz, ...opcoes }).erros;

it('configuração coerente nos 3 ambientes -> sem erros nem avisos', () => {
  const r = verificar({ raiz });
  expect(r.erros).toEqual([]);
  expect(r.avisos).toEqual([]);
  expect(r.ok).toEqual(['dev', 'staging', 'prod']);
});

it('o repositório real: lê ambientes.js verdadeiro e acusa os marcadores por preencher', () => {
  const r = verificar({ raiz: path.join(__dirname, '..'), ambientes: ['dev'] });
  expect(r.erros.join('\n')).toMatch(/projectId por preencher/);
});

it('falta o google-services.json de um ambiente', () => {
  fs.rmSync(path.join(raiz, 'android/app/src/staging/google-services.json'));
  expect(erros({ ambientes: ['staging'] }).join()).toMatch(/Falta android\/app\/src\/staging\/google-services\.json/);
});

it('ficheiro de exemplo (sem apps) não conta como configuração', () => {
  escrever('android/app/src/dev/google-services.json', { project_info: { project_id: 'x' }, client: [] });
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/parece o ficheiro de exemplo/);
});

it('pacote Android errado (ex.: usar o ficheiro de prod no flavor dev)', () => {
  escrever('android/app/src/dev/google-services.json', androidJson('dev', { pacote: 'com.deeko' }));
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/com\.deeko\.dev/);
});

it('ficheiro de OUTRO projecto Firebase', () => {
  escrever('android/app/src/dev/google-services.json', androidJson('dev', { projectId: 'deeko-prod' }));
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/project_id é "deeko-prod"/);
});

it('Web client ID do ambiente.js diferente do do ficheiro (o Google Sign-In falharia)', () => {
  escrever('android/app/src/prod/google-services.json', androidJson('prod', { web: '999-outro.apps.googleusercontent.com' }));
  expect(erros({ ambientes: ['prod'] }).join()).toMatch(/googleWebClientId/);
});

it('sem cliente Web (Google não activado) é erro; sem SHA-1 é só aviso', () => {
  escrever('android/app/src/dev/google-services.json', androidJson('dev', { web: null }));
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/cliente OAuth Web/);
  escrever('android/app/src/dev/google-services.json', androidJson('dev', { sha: false }));
  const r = verificar({ raiz, ambientes: ['dev'] });
  expect(r.erros).toEqual([]);
  expect(r.avisos.join()).toMatch(/SHA-1/);
});

it('iOS: bundle errado, projecto errado, sem REVERSED_CLIENT_ID, ficheiro em falta', () => {
  escrever('ios/Firebase/dev/GoogleService-Info.plist', plist('dev', { bundle: 'org.outro' }));
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/BUNDLE_ID é "org\.outro"/);
  escrever('ios/Firebase/dev/GoogleService-Info.plist', plist('dev', { projectId: 'deeko-prod' }));
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/PROJECT_ID é "deeko-prod"/);
  escrever('ios/Firebase/dev/GoogleService-Info.plist', plist('dev', { revertido: false }));
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/REVERSED_CLIENT_ID/);
  fs.rmSync(path.join(raiz, 'ios/Firebase/dev/GoogleService-Info.plist'));
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/Falta ios\/Firebase\/dev/);
});

it('.firebaserc desalinhado de ambientes.js', () => {
  escrever('.firebaserc', { projects: { dev: 'outro-id', staging: IDS.staging, prod: IDS.prod } });
  expect(erros({ ambientes: ['dev'] }).join()).toMatch(/\.firebaserc tem "outro-id"/);
});
