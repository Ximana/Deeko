import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ProvedorTema } from '../src/context/ContextoTema';
import { ProvedorAutenticacao, useAutenticacao } from '../src/context/ContextoAutenticacao';
import EcraLogin from '../src/screens/Autenticacao/EcraLogin';
import EcraRegisto from '../src/screens/Autenticacao/EcraRegisto';
import EcraRecuperarSenha from '../src/screens/Autenticacao/EcraRecuperarSenha';
import EcraDefinicoes from '../src/screens/Perfil/EcraDefinicoes';
import EcraEditarPerfil from '../src/screens/Perfil/EcraEditarPerfil';
import EcraSessoes from '../src/screens/Perfil/EcraSessoes';
import EcraAlterarSenha from '../src/screens/Perfil/EcraAlterarSenha';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: effect => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const fb = require('../test-utils/firebaseFalso');
const tick = () => act(async () => { for (let i = 0; i < 6; i++) await fb.tick(); });
let ctx;
const Sonda = () => { ctx = useAutenticacao(); return null; };
const nav = () => ({
  navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), setParams: jest.fn(),
  addListener: () => () => {},
});

async function montar(Ecra, props = {}) {
  let r;
  await act(async () => {
    r = renderer.create(
      <ProvedorTema>
        <ProvedorAutenticacao>
          <Sonda />
          <Ecra navigation={props.navigation ?? nav()} route={{ params: {} }} />
        </ProvedorAutenticacao>
      </ProvedorTema>,
    );
  });
  await tick();
  return r;
}
// Junta todos os textos visíveis (o JSX divide "Passo {n} de {m}" em vários nós).
const folhas = no => (no == null ? [] : typeof no === 'string' ? [no] : Array.isArray(no) ? no.flatMap(folhas) : folhas(no.children));
const textos = r => folhas(r.toJSON()).join('');

beforeEach(() => { fb.repor(); require('@react-native-async-storage/async-storage').clear(); });

it('Login renderiza com Google e demo', async () => {
  const r = await montar(EcraLogin);
  expect(textos(r)).toContain('Google');
  expect(textos(r)).toContain('Continuar sem conta (demo)');
  r.unmount();
});

it('Recuperar senha renderiza', async () => {
  const r = await montar(EcraRecuperarSenha);
  expect(textos(r)).toBeTruthy();
  r.unmount();
});

it('Registo (normal): 1.º passo tem botão Google e "Entra"', async () => {
  const r = await montar(EcraRegisto);
  expect(textos(r)).toContain('Como te chamas?');
  expect(textos(r)).toContain('Google');
  expect(textos(r)).toContain('Entra');
  // 11 passos com verificação de contacto (SMS/email), 10 sem ela (plano gratuito: CANAIS_VERIFICACAO.SMS = false)
  const { CANAIS_VERIFICACAO } = require('../src/config/firebase');
  expect(textos(r)).toContain(`Passo 1 de ${CANAIS_VERIFICACAO.EMAIL || CANAIS_VERIFICACAO.SMS ? 11 : 10}`);
  r.unmount();
});

it('Registo (completar, após Google): 7 passos, nome preenchido, sem "Entra"', async () => {
  const r = await montar(EcraRegisto);
  await act(async () => { await ctx.loginGoogle(); });
  await tick();
  expect(ctx.contaPendente).toBeTruthy();
  // o NavegadorAutenticacao faria o remount; aqui remontamos o ecrã
  r.unmount();
  const r2 = await montar(EcraRegisto);
  expect(textos(r2)).toContain('Passo 1 de 7');
  const { TextInput } = require('react-native');
  expect(r2.root.findAllByType(TextInput)[0].props.value).toBe('Maria Silva');
  expect(textos(r2)).toContain('Usar outra conta');
  expect(textos(r2)).not.toContain('Já tens conta?');
  r2.unmount();
});

it('Definições e Editar perfil renderizam (demo)', async () => {
  let r = await montar(EcraDefinicoes);
  expect(textos(r)).toContain('Eliminar conta');
  r.unmount();
  r = await montar(EcraEditarPerfil);
  expect(textos(r)).toBeTruthy();
  r.unmount();
});

it('Editar perfil mostra os campos da Fase 2 (peso, género, país, actividades, objectivo)', async () => {
  const r = await montar(EcraEditarPerfil);
  const t = textos(r);
  ['Nome', 'Peso (kg)', 'Género', 'País', 'Actividades principais', 'Objectivo', 'Guardar alterações'].forEach(rotulo =>
    expect(t).toContain(rotulo));
  r.unmount();
});

it('Sessões (demo) explica que a lista só existe em contas reais', async () => {
  const r = await montar(EcraSessoes);
  expect(textos(r)).toContain('Sessões indisponíveis');
  r.unmount();
});

it('Sessões (conta real) lista este dispositivo', async () => {
  const conta = fb.criarContaRegistada();
  const r = await montar(EcraSessoes);
  await act(async () => { await ctx.login(conta.email, conta.senha); });
  await tick();
  expect(textos(r)).toContain('Este dispositivo');
  r.unmount();
});

it('Alterar palavra passe: conta com palavra passe vê o formulário; demo vê o aviso', async () => {
  let r = await montar(EcraAlterarSenha);
  expect(textos(r)).toContain('não usa palavra passe');
  r.unmount();

  const conta = fb.criarContaRegistada();
  r = await montar(EcraAlterarSenha);
  await act(async () => { await ctx.login(conta.email, conta.senha); });
  await tick();
  expect(textos(r)).toContain('Palavra passe actual');
  expect(textos(r)).toContain('Nova palavra passe');
  r.unmount();
});
