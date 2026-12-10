/**
 * Modo do backend (plano gratuito): emuladores | spark | completo. Ver docs/MODO_SPARK.md.
 */
const fb = require('../test-utils/firebaseFalso');
const { MODOS_BACKEND, normalizarModoBackend, hostEmuladores, EMULADORES } = require('../src/config/firebase');
const { AMBIENTES } = require('../src/config/ambientes');
const { descreverErro } = require('../src/services/firebase/erros');

// O ambiente fica em cache dentro de inicializacao.js: carrega-se uma cópia nova para cada projecto.
function carregarCom(projectId) {
  let mod;
  jest.isolateModules(() => {
    // dentro do isolamento os mocks são recriados: o projectId define-se NESSA cópia do firebase falso
    require('../test-utils/firebaseFalso').estado.projectId = projectId;
    mod = require('../src/services/firebase/inicializacao');
  });
  return mod;
}

const PROJECTO_STAGING = AMBIENTES.staging.projectId;

beforeEach(() => fb.repor());

describe('normalizarModoBackend', () => {
  test('valores válidos mantêm-se', () => {
    expect(normalizarModoBackend('spark', true)).toBe('spark');
    expect(normalizarModoBackend('completo', false)).toBe('completo');
    expect(normalizarModoBackend('emuladores', true)).toBe('emuladores');
  });
  test('emuladores fora de desenvolvimento (release) caem em spark', () => {
    expect(normalizarModoBackend('emuladores', false)).toBe(MODOS_BACKEND.SPARK);
  });
  test('valores desconhecidos caem no mais seguro (spark)', () => {
    expect(normalizarModoBackend(undefined, true)).toBe('spark');
    expect(normalizarModoBackend('nuvem', true)).toBe('spark');
  });
});

describe('modo por ambiente', () => {
  test('todos os ambientes declaram um modo válido', () => {
    Object.values(AMBIENTES).forEach(a => expect(Object.values(MODOS_BACKEND)).toContain(a.backend));
  });
  test('dev usa os emuladores (Functions incluídas, sem cartão); staging e prod usam o Firebase real sem Functions', () => {
    expect(AMBIENTES.dev.backend).toBe('emuladores');
    expect(AMBIENTES.staging.backend).toBe('spark');
    expect(AMBIENTES.prod.backend).toBe('spark');
  });
  test('dev: emuladores activos e Functions disponíveis', () => {
    const { modoBackend, emuladoresActivos, funcoesActivas } = carregarCom(AMBIENTES.dev.projectId);
    expect(modoBackend()).toBe('emuladores');
    expect(emuladoresActivos()).toBe(true);
    expect(funcoesActivas()).toBe(true);
  });
  test('staging: sem emuladores e sem Functions', () => {
    const { modoBackend, emuladoresActivos, funcoesActivas } = carregarCom(PROJECTO_STAGING);
    expect(modoBackend()).toBe('spark');
    expect(emuladoresActivos()).toBe(false);
    expect(funcoesActivas()).toBe(false);
  });
});

describe('chamavel()', () => {
  test('em spark falha logo com o erro "funções desligadas" e uma mensagem em português', async () => {
    const { chamavel } = carregarCom(PROJECTO_STAGING);
    const erro = await chamavel('pagamentosCriar')({ x: 1 }).then(() => null, e => e);
    expect(erro.code).toBe('app/funcoes-desligadas');
    expect(erro.funcao).toBe('pagamentosCriar');
    expect(descreverErro(erro).mensagem).toMatch(/servidor da Deeko/);
  });
  test('com Functions (dev/emuladores) devolve o callable real, sem o erro de "desligadas"', async () => {
    const { chamavel } = carregarCom(AMBIENTES.dev.projectId);
    const f = chamavel('qualquerCoisa');
    expect(typeof f).toBe('function');
    const erro = await Promise.resolve(f({})).then(() => null, e => e);
    expect(erro?.code).not.toBe('app/funcoes-desligadas');
  });
});

describe('host dos emuladores', () => {
  test('HOST_PERSONALIZADO tem prioridade (telemóvel físico)', () => {
    expect(hostEmuladores()).toBe(EMULADORES.HOST);
    EMULADORES.HOST_PERSONALIZADO = '192.168.1.20';
    expect(hostEmuladores()).toBe('192.168.1.20');
    EMULADORES.HOST_PERSONALIZADO = null;
  });
});
