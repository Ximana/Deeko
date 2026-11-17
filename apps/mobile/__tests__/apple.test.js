import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Platform } from 'react-native';
import { ProvedorTema } from '../src/context/ContextoTema';
import { ProvedorAutenticacao, useAutenticacao } from '../src/context/ContextoAutenticacao';
import EcraLogin from '../src/screens/Autenticacao/EcraLogin';
import EcraRegisto from '../src/screens/Autenticacao/EcraRegisto';
import { descreverErro, foiCancelado, nomeDaApple, loginAppleDisponivel } from '../src/services/firebase';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: effect => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const fb = require('../test-utils/firebaseFalso');

let ctx;
let historico = [];
const arvores = [];
const Sonda = () => {
  ctx = useAutenticacao();
  historico.push({ autenticado: ctx.autenticado, pendente: !!ctx.contaPendente });
  return null;
};
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await fb.tick(); });
const agir = fn => act(async () => { await fn(); });
async function montar(filhos = null) {
  let r;
  await act(async () => {
    r = renderer.create(<ProvedorTema><ProvedorAutenticacao><Sonda />{filhos}</ProvedorAutenticacao></ProvedorTema>);
  });
  await esperar();
  arvores.push(r);
  return r;
}
const eventos = () => fb.telemetria.filter(t => t[0] === 'evento').map(t => ({ nome: t[1], params: t[2] }));
const perfilDe = uid => fb.estado.docs.get(`utilizadores/${uid}`);
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), setParams: jest.fn(), addListener: () => () => {} });

const dadosApple = { // sem email nem senha: vêm da conta Apple
  nome: 'Maria Silva', nif: '000999888LA041', contacto: '+244923456789', genero: 'FEMININO',
  pais: 'AO', cidade: 'Luanda', actividadePrincipal: 'CORRIDA', actividadesPrincipais: ['CORRIDA'], objectivo: 'MANTER_ACTIVO',
};

beforeEach(() => {
  fb.repor();
  require('@react-native-async-storage/async-storage').clear();
  ctx = undefined;
  historico = [];
});
afterEach(() => { while (arvores.length) arvores.pop().unmount(); });

describe('login com a Apple', () => {
  it('conta nova -> pendente com o NOME da Apple já preenchido -> completar -> perfil "apple"', async () => {
    await montar();
    await agir(() => ctx.loginApple());
    expect(ctx.autenticado).toBe(false);
    expect(ctx.contaPendente).toMatchObject({ nome: 'Maria Silva', email: 'x7k2@privaterelay.appleid.com' });
    expect(ctx.contaPendente.provedores).toEqual(['apple.com']);

    await agir(() => ctx.registar(dadosApple));
    await esperar();
    expect(ctx.autenticado).toBe(true);
    expect(perfilDe(ctx.utilizador.id)).toMatchObject({
      metodoRegisto: 'apple', email: 'x7k2@privaterelay.appleid.com', emailVerificado: true, contactoVerificado: false, saldoPontos: 0,
    });
    expect(fb.estado.docs.get(`nifs/${dadosApple.nif}`).uid).toBe(ctx.utilizador.id);
  });

  it('a Apple só envia o nome UMA vez: guardado no Firebase, volta a aparecer ao reentrar', async () => {
    await montar();
    await agir(() => ctx.loginApple()); // 1.ª vez: traz o nome
    await agir(() => ctx.cancelarRegisto()); // abandona o registo
    await esperar();
    expect(fb.estado.utilizador).toBeNull();

    await agir(() => ctx.loginApple()); // 2.ª vez: a Apple já NÃO envia o nome
    expect(fb.estado.appleJaAutorizou).toBe(true);
    expect(ctx.contaPendente.nome).toBe('Maria Silva'); // veio do displayName guardado
  });

  it('conta já registada -> entra directamente e não mexe no nome do perfil', async () => {
    fb.criarContaRegistada({ email: fb.estado.appleConta.email });
    const conta = fb.estado.contas[0];
    conta.appleSub = fb.estado.appleConta.sub;
    conta.providerData = [{ providerId: 'apple.com', uid: conta.appleSub }];
    await montar();
    await agir(() => ctx.loginApple());
    expect(ctx.autenticado).toBe(true);
    expect(ctx.contaPendente).toBeNull();
    expect(ctx.utilizador.nome).toBe('Ana Costa');
  });

  it('fechar a folha da Apple não é erro nem inicia sessão', async () => {
    fb.estado.appleCancelar = true;
    await montar();
    let r;
    await agir(async () => { r = await ctx.loginApple(); });
    expect(r).toEqual({ cancelado: true });
    expect(fb.estado.utilizador).toBeNull();
    expect(historico.some(h => h.autenticado || h.pendente)).toBe(false);
  });

  it('sem identityToken -> erro claro, sem sessão', async () => {
    fb.estado.appleSemToken = true;
    await montar();
    let erro;
    await agir(async () => { try { await ctx.loginApple(); } catch (e) { erro = e; } });
    expect(erro.code).toBe('app/apple-sem-token');
    expect(fb.estado.utilizador).toBeNull();
  });

  it('o Firebase recebe o identityToken e o nonce em bruto (o que valida o token)', async () => {
    const auth = require('@react-native-firebase/auth');
    const espia = jest.spyOn(auth, 'signInWithCredential');
    await montar();
    await agir(() => ctx.loginApple());
    expect(espia).toHaveBeenCalledWith(expect.anything(), { providerId: 'apple.com', token: 'identity-token', secret: 'nonce-em-bruto' });
    espia.mockRestore();
  });

  it('telemetria: login e registo com metodo=apple, sem email (nem o de reencaminhamento) nem nome', async () => {
    await montar();
    await agir(() => ctx.loginApple());
    await agir(() => ctx.registar(dadosApple));
    expect(eventos()).toContainEqual({ nome: 'login', params: { metodo: 'apple' } });
    expect(eventos().find(e => e.nome === 'registo_concluido').params).toEqual({ metodo: 'apple' });
    expect(JSON.stringify(eventos())).not.toMatch(/privaterelay|@|Maria|Silva/);
  });
});

describe('disponibilidade (só iOS 13+)', () => {
  it('iOS < 13 (isSupported = false): indisponível e o login recusa com mensagem útil', async () => {
    fb.estado.appleSuportada = false;
    expect(loginAppleDisponivel()).toBe(false);
    await montar();
    let erro;
    await agir(async () => { try { await ctx.loginApple(); } catch (e) { erro = e; } });
    expect(descreverErro(erro).mensagem).toMatch(/iOS 13/);
  });

  it('Android: indisponível mesmo que a biblioteca diga o contrário', () => {
    const anterior = Platform.OS;
    Platform.OS = 'android';
    try {
      expect(loginAppleDisponivel()).toBe(false);
    } finally {
      Platform.OS = anterior;
    }
  });

  it('nomeDaApple junta nome, nomes do meio e apelido, ignorando vazios', () => {
    expect(nomeDaApple({ givenName: 'João', middleName: 'Pedro', familyName: 'Silva' })).toBe('João Pedro Silva');
    expect(nomeDaApple({ givenName: ' Ana ', middleName: null, familyName: '' })).toBe('Ana');
    expect(nomeDaApple(null)).toBe('');
  });

  it('erros da Apple: 1001 é cancelamento; 1000 explica o Apple ID', () => {
    expect(foiCancelado({ code: '1001' })).toBe(true);
    expect(foiCancelado({ code: '1000' })).toBe(false);
    expect(descreverErro({ code: '1000' }).mensagem).toMatch(/Apple ID/);
  });
});

describe('revogação pelo utilizador (Definições › Apple ID)', () => {
  const contaAppleRegistada = () => {
    fb.criarContaRegistada({ email: fb.estado.appleConta.email });
    const conta = fb.estado.contas[0];
    conta.appleSub = fb.estado.appleConta.sub;
    conta.providerData = [{ providerId: 'apple.com', uid: conta.appleSub }];
  };

  it('ao abrir a app com a credencial já revogada, termina a sessão', async () => {
    contaAppleRegistada();
    await montar();
    fb.estado.appleEstado = 0; // REVOKED
    await agir(() => ctx.loginApple());
    await esperar();
    expect(ctx.autenticado).toBe(false);
    expect(fb.estado.utilizador).toBeNull();
  });

  it('se a revogação acontece com a app aberta, termina a sessão', async () => {
    contaAppleRegistada();
    await montar();
    await agir(() => ctx.loginApple());
    expect(ctx.autenticado).toBe(true);
    await agir(async () => { fb.estado.ouvintesRevogacao.forEach(f => f()); });
    await esperar();
    expect(ctx.autenticado).toBe(false);
  });

  it('credencial em bom estado: a sessão mantém-se (sem falsos positivos)', async () => {
    contaAppleRegistada();
    await montar();
    await agir(() => ctx.loginApple());
    await esperar();
    expect(ctx.autenticado).toBe(true);
  });

  it('o ouvinte é libertado ao terminar a sessão (sem fugas)', async () => {
    contaAppleRegistada();
    await montar();
    await agir(() => ctx.loginApple());
    expect(fb.estado.ouvintesRevogacao.size).toBe(1);
    await agir(() => ctx.logout());
    await esperar();
    expect(fb.estado.ouvintesRevogacao.size).toBe(0);
  });
});

describe('eliminar conta Apple (exigência da App Store: revogar o token)', () => {
  async function entrarComContaApple() {
    fb.criarContaRegistada({ email: fb.estado.appleConta.email });
    const conta = fb.estado.contas[0];
    conta.appleSub = fb.estado.appleConta.sub;
    conta.providerData = [{ providerId: 'apple.com', uid: conta.appleSub }];
    await montar();
    await agir(() => ctx.loginApple());
    return conta;
  }

  it('volta a pedir a Apple, REVOGA o token com o código recebido e apaga tudo', async () => {
    const conta = await entrarComContaApple();
    const { metodoReautenticacao } = require('../src/services/firebase');
    expect(metodoReautenticacao()).toBe('apple');

    await agir(() => ctx.eliminarConta());
    await esperar();
    expect(fb.estado.chamadas).toContainEqual(['revokeToken', 'codigo-apple']);
    expect(perfilDe(conta.uid)).toBeUndefined();
    expect(fb.estado.contas.find(c => c.uid === conta.uid)).toBeUndefined();
    expect(fb.estado.docs.has('nifs/000111222LA041')).toBe(false);
    expect(ctx.autenticado).toBe(false);
    expect(eventos().map(e => e.nome)).toContain('conta_eliminada');
  });

  it('o código de revogação é pedido na confirmação, ANTES de apagar os dados', async () => {
    const conta = await entrarComContaApple();
    let perfilAoRevogar = 'não correu';
    const auth = require('@react-native-firebase/auth');
    const original = auth.default;
    auth.default = () => ({
      revokeToken: async codigo => {
        perfilAoRevogar = perfilDe(conta.uid) ? 'ainda existia' : 'já apagado';
        fb.estado.chamadas.push(['revokeToken', codigo]);
      },
    });
    await agir(() => ctx.eliminarConta());
    auth.default = original;
    expect(perfilAoRevogar).toBe('ainda existia'); // o código da Apple é de uso único e expira depressa
  });

  it('se a revogação falhar (chave .p8 por configurar) a conta é apagada na mesma e o erro é registado', async () => {
    const conta = await entrarComContaApple();
    fb.estado.revogacaoFalha = true;
    await agir(() => ctx.eliminarConta());
    await esperar();
    expect(perfilDe(conta.uid)).toBeUndefined();
    expect(fb.estado.contas.find(c => c.uid === conta.uid)).toBeUndefined();
    expect(fb.telemetria.some(t => t[0] === 'crash-erro')).toBe(true);
  });

  it('se o utilizador fechar a folha da Apple ao confirmar, nada é apagado', async () => {
    const conta = await entrarComContaApple();
    fb.estado.appleCancelar = true;
    let r;
    await agir(async () => { r = await ctx.eliminarConta(); });
    expect(r).toBe(false);
    expect(perfilDe(conta.uid)).toBeDefined();
    expect(fb.estado.chamadas.some(c => c[0] === 'revokeToken')).toBe(false);
    expect(ctx.autenticado).toBe(true);
  });
});

describe('ecrãs', () => {
  const botaoApple = r => r.root.findAll(n => n.type === 'AppleButton');

  it('Login (iOS 13+): mostra o botão nativo da Apple (preto no tema claro) e entrar chama o login', async () => {
    const r = await montar(<EcraLogin navigation={nav()} route={{ params: {} }} />);
    const botoes = botaoApple(r);
    expect(botoes).toHaveLength(1);
    expect(botoes[0].props).toMatchObject({ buttonStyle: 'Black', buttonType: 'Continue', cornerRadius: 14 });
    await agir(async () => { botoes[0].props.onPress(); });
    await esperar();
    expect(ctx.contaPendente).toMatchObject({ nome: 'Maria Silva' }); // fluxo completo disparado pelo botão
  });

  it('Login sem suporte (iOS < 13 / Android): NÃO mostra o botão da Apple', async () => {
    fb.estado.appleSuportada = false;
    const r = await montar(<EcraLogin navigation={nav()} route={{ params: {} }} />);
    expect(botaoApple(r)).toHaveLength(0);
  });

  it('Registo (1.º passo): também oferece a Apple, e em modo "completar" não', async () => {
    const r = await montar(<EcraRegisto navigation={nav()} route={{ params: {} }} />);
    expect(botaoApple(r)).toHaveLength(1);
    await agir(() => ctx.loginApple());
    await esperar();
    const r2 = await montar(<EcraRegisto navigation={nav()} route={{ params: {} }} />);
    expect(botaoApple(r2)).toHaveLength(0); // já há conta: só faltam dados
  });

  it('o aviso "Em breve" da Apple desapareceu', async () => {
    const r = await montar(<EcraLogin navigation={nav()} route={{ params: {} }} />);
    expect(JSON.stringify(r.toJSON())).not.toMatch(/Em breve/);
  });
});
