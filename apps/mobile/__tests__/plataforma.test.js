import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

const fb = require('../test-utils/firebaseFalso');

const eventos = () => fb.telemetria.filter(t => t[0] === 'evento').map(t => ({ nome: t[1], params: t[2] }));
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await fb.tick(); });

// Carrega os módulos com o cache limpo (o ambiente é guardado em cache) e o
// projectId do Firebase simulado apontado para o ambiente pedido.
// (Não se usa jest.doMock aqui: dentro do isolateModules o Jest reutiliza os
// mocks já carregados, por isso o fake lê o projectId de `fb.estado`.)
function carregar(ambiente, { dev = true } = {}) {
  let modulos;
  fb.estado.projectId = `id-${ambiente}`;
  const anterior = global.__DEV__;
  global.__DEV__ = dev;
  jest.isolateModules(() => {
    const amb = require('../src/config/ambientes');
    Object.keys(amb.AMBIENTES).forEach(k => { amb.AMBIENTES[k].projectId = `id-${k}`; });
    modulos = {
      amb,
      fire: require('../src/services/firebase'),
    };
  });
  global.__DEV__ = anterior;
  return modulos;
}

beforeEach(() => {
  fb.repor();
  require('@react-native-async-storage/async-storage').clear();
});

describe('ambientes', () => {
  const { resolverAmbiente, AMBIENTES } = require('../src/config/ambientes');

  it('encontra o ambiente pelo projectId', () => {
    const lista = { dev: { projectId: 'a' }, staging: { projectId: 'b' }, prod: { projectId: 'c' } };
    expect(resolverAmbiente('b', lista)).toMatchObject({ nome: 'staging', reconhecido: true });
    expect(resolverAmbiente('c', lista).nome).toBe('prod');
  });

  it('projectId desconhecido -> dev, marcado como não reconhecido (nunca fica sem config)', () => {
    expect(resolverAmbiente('xpto', AMBIENTES)).toMatchObject({ nome: 'dev', reconhecido: false });
  });

  it('cada ambiente tem os campos obrigatórios', () => {
    Object.values(AMBIENTES).forEach(a => {
      expect(a).toEqual(expect.objectContaining({
        projectId: expect.any(String), googleWebClientId: expect.any(String),
        appCheck: expect.any(Object), telemetria: expect.any(Object),
      }));
    });
    // Em produção a recolha começa activa e o App Check está activo; em dev não.
    expect(AMBIENTES.prod.appCheck.activo).toBe(true);
    expect(AMBIENTES.dev.appCheck.activo).toBe(false);
  });

  it('o Google Sign-In é configurado com o Web client ID do ambiente actual', () => {
    const { fire } = carregar('staging');
    const { GoogleSignin } = require('@react-native-google-signin/google-signin');
    const configurar = jest.spyOn(GoogleSignin, 'configure');
    fire.iniciarFirebase();
    expect(configurar).toHaveBeenCalledWith(expect.objectContaining({
      webClientId: expect.stringContaining('STAGING'),
    }));
  });
});

describe('App Check', () => {
  it('dev: não inicializa', async () => {
    const { fire } = carregar('dev');
    expect(await fire.iniciarAppCheck()).toBe(false);
    expect(fb.telemetria.some(t => t[0] === 'appcheck')).toBe(false);
  });

  it('staging/prod em build de release: Play Integrity (Android) e App Attest (iOS)', async () => {
    for (const amb of ['staging', 'prod']) {
      fb.telemetria.length = 0;
      const { fire } = carregar(amb, { dev: false });
      const anterior = global.__DEV__;
      global.__DEV__ = false;
      expect(await fire.iniciarAppCheck()).toBe(true);
      global.__DEV__ = anterior;
      const opcoes = fb.telemetria.find(t => t[0] === 'appcheck')[1];
      expect(opcoes.android.provider).toBe('playIntegrity');
      expect(opcoes.apple.provider).toBe('appAttestWithDeviceCheckFallback');
    }
  });

  it('em desenvolvimento usa SEMPRE o provider de debug', async () => {
    const { fire } = carregar('staging', { dev: true });
    await fire.iniciarAppCheck();
    const opcoes = fb.telemetria.find(t => t[0] === 'appcheck')[1];
    expect(opcoes.android.provider).toBe('debug');
    expect(opcoes.apple.provider).toBe('debug');
  });

  it('aguardarAppCheck não bloqueia mesmo que nunca inicialize', async () => {
    const { fire } = carregar('prod');
    const inicio = Date.now();
    expect(await fire.aguardarAppCheck(50)).toBe(false);
    expect(Date.now() - inicio).toBeLessThan(500);
  });
});

describe('telemetria: privacidade', () => {
  const { sanear, EVENTOS } = require('../src/services/firebase/telemetria');

  it('rejeita eventos que não estão na lista', () => {
    expect(sanear('evento_inventado', { a: 1 })).toBeNull();
  });

  it('só deixa passar os parâmetros permitidos', () => {
    const r = sanear(EVENTOS.LOGIN, { metodo: 'google', nome: 'Ana', email: 'a@b.com', uid: 'x' });
    expect(r.params).toEqual({ metodo: 'google' });
  });

  it('descarta dados pessoais mesmo em parâmetros permitidos', () => {
    expect(sanear(EVENTOS.LOGIN, { metodo: 'ana@exemplo.com' }).params).toEqual({});
    expect(sanear(EVENTOS.LOGIN, { metodo: '000999888LA041' }).params).toEqual({});
    expect(sanear(EVENTOS.LOGIN, { metodo: '+244 923 456 789' }).params).toEqual({});
    expect(sanear(EVENTOS.LOGIN, { metodo: 'google' }).params).toEqual({ metodo: 'google' });
  });

  it('normaliza tipos: números arredondados, booleanos a 0/1, texto cortado, inválidos fora', () => {
    const r = sanear(EVENTOS.ACTIVIDADE_CONCLUIDA, {
      tipo: 'CORRIDA'.repeat(20), distancia_km: 5.12345, duracao_min: NaN, valida: true,
    });
    expect(r.params.tipo).toHaveLength(40);
    expect(r.params).toMatchObject({ distancia_km: 5.12, valida: 1 });
    expect(r.params).not.toHaveProperty('duracao_min');
  });
});

describe('telemetria: consentimento', () => {
  it('sem escolha do utilizador, segue o ambiente (staging liga, dev desliga)', async () => {
    let { fire, amb } = carregar('staging');
    expect(await fire.iniciarTelemetria(amb.resolverAmbiente('id-staging'))).toEqual({ analytics: true, crashlytics: true });
    ({ fire, amb } = carregar('dev'));
    expect(await fire.iniciarTelemetria(amb.resolverAmbiente('id-dev'))).toEqual({ analytics: false, crashlytics: false });
  });

  it('a escolha do utilizador manda sobre o ambiente e fica guardada', async () => {
    const { fire, amb } = carregar('prod');
    await fire.definirTelemetriaActiva(false);
    expect(fb.telemetria).toContainEqual(['analytics-recolha', false]);
    expect(fb.telemetria).toContainEqual(['crash-recolha', false]);
    expect(await fire.telemetriaActiva()).toBe(false);
    // "reabrir a app": o arranque respeita a escolha, mesmo em prod (que liga por omissão)
    expect(await fire.iniciarTelemetria(amb.resolverAmbiente('id-prod'))).toEqual({ analytics: false, crashlytics: false });
  });

  it('nunca lança erro, mesmo que o Firebase falhe', () => {
    const { fire } = carregar('prod');
    const analytics = require('@react-native-firebase/analytics');
    jest.spyOn(analytics, 'logEvent').mockImplementation(() => { throw new Error('boom'); });
    expect(() => fire.registarEvento('login', { metodo: 'email' })).not.toThrow();
    expect(() => fire.registarErro(new Error('x'), 'teste')).not.toThrow();
    analytics.logEvent.mockRestore();
  });
});

describe('ErroBoundary', () => {
  const { ErroBoundary } = require('../src/components');
  const { ProvedorTema } = require('../src/context/ContextoTema');

  it('mostra o ecrã de erro, regista no Crashlytics e recupera ao tentar de novo', async () => {
    let rebentar = true;
    const Bomba = () => {
      if (rebentar) throw new Error('falhou a renderizar');
      return <Text>tudo bem</Text>;
    };
    jest.spyOn(console, 'error').mockImplementation(() => {});
    let r;
    await act(async () => {
      r = renderer.create(<ProvedorTema><ErroBoundary><Bomba /></ErroBoundary></ProvedorTema>);
    });
    const texto = () => JSON.stringify(r.toJSON());
    expect(texto()).toContain('Algo correu mal');
    expect(fb.telemetria).toContainEqual(['crash-erro', 'falhou a renderizar']);

    rebentar = false;
    const botao = r.root.findAll(n => n.props.title === 'Tentar de novo')[0];
    await act(async () => { botao.props.onPress(); });
    expect(texto()).toContain('tudo bem');
    console.error.mockRestore();
    r.unmount();
  });
});

describe('eventos do fluxo de autenticação', () => {
  const { ProvedorAutenticacao, useAutenticacao } = require('../src/context/ContextoAutenticacao');
  let ctx;
  const Sonda = () => { ctx = useAutenticacao(); return null; };
  const agir = fn => act(async () => { await fn(); });
  const arvores = [];
  async function montar() {
    let r;
    await act(async () => { r = renderer.create(<ProvedorAutenticacao><Sonda /></ProvedorAutenticacao>); });
    await esperar();
    arvores.push(r);
  }
  afterEach(() => { while (arvores.length) arvores.pop().unmount(); });

  const dados = {
    nome: 'João Pedro', nif: '000999888LA041', email: 'joao@ex.com', contacto: '+244923456789',
    genero: 'MASCULINO', pais: 'AO', cidade: 'Luanda', senha: 'Segredo123',
    actividadePrincipal: 'CORRIDA', actividadesPrincipais: ['CORRIDA'], objectivo: 'MANTER_ACTIVO',
  };

  it('login: regista o evento, associa o utilizador e desassocia no logout', async () => {
    const conta = fb.criarContaRegistada();
    await montar();
    await agir(() => ctx.login(conta.email, conta.senha));
    expect(eventos()).toContainEqual({ nome: 'login', params: { metodo: 'email' } });
    expect(fb.telemetria).toContainEqual(['crash-utilizador', conta.uid]);

    await agir(() => ctx.logout());
    await esperar();
    expect(eventos().map(e => e.nome)).toContain('logout');
    expect(fb.telemetria).toContainEqual(['analytics-utilizador', null]);
  });

  it('login falhado: regista só o CÓDIGO do erro, nunca o email', async () => {
    fb.criarContaRegistada();
    await montar();
    await agir(async () => { await ctx.login('ana@ex.com', 'errada').catch(() => {}); });
    expect(eventos()).toContainEqual({ nome: 'erro_autenticacao', params: { codigo: 'auth/invalid-credential', accao: 'login' } });
  });

  it('registo por SMS: verificação enviada/concluída e registo concluído com o canal', async () => {
    await montar();
    await agir(() => ctx.enviarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto }));
    await agir(() => ctx.confirmarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto, codigo: '654321' }));
    await agir(() => ctx.registar(dados));
    const nomes = eventos().map(e => e.nome);
    expect(nomes).toEqual(expect.arrayContaining(['verificacao_enviada', 'verificacao_concluida', 'registo_concluido']));
    expect(eventos().find(e => e.nome === 'registo_concluido').params).toEqual({ metodo: 'email', canal_verificacao: 'SMS' });
  });

  it('Google novo: registo concluído com metodo=google', async () => {
    await montar();
    await agir(() => ctx.loginGoogle());
    const { email, senha, ...semEmail } = dados; // eslint-disable-line no-unused-vars
    await agir(() => ctx.registar(semEmail));
    expect(eventos().find(e => e.nome === 'registo_concluido').params).toEqual({ metodo: 'google' });
  });

  it('eliminar conta regista o evento', async () => {
    const conta = fb.criarContaRegistada();
    await montar();
    await agir(() => ctx.login(conta.email, conta.senha));
    await agir(() => ctx.eliminarConta({ senha: conta.senha }));
    expect(eventos().map(e => e.nome)).toContain('conta_eliminada');
  });

  it('NENHUM evento enviado ao longo de todos estes fluxos contém dados pessoais', async () => {
    const conta = fb.criarContaRegistada();
    await montar();
    await agir(async () => { await ctx.login(conta.email, 'errada').catch(() => {}); });
    await agir(() => ctx.login(conta.email, conta.senha));
    const todos = JSON.stringify(fb.telemetria.filter(t => t[0] === 'evento'));
    expect(todos).not.toMatch(/@|000111222|Ana|\+244/);
  });
});
