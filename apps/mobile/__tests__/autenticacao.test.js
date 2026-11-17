import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ProvedorAutenticacao, useAutenticacao } from '../src/context/ContextoAutenticacao';
import { descreverErro, foiCancelado } from '../src/services/firebase';

const fb = require('../test-utils/firebaseFalso');

let ctx;
let historico = []; // o que a app "viu" em cada renderização
const arvores = [];
const Sonda = () => {
  ctx = useAutenticacao();
  historico.push({ autenticado: ctx.autenticado, pendente: !!ctx.contaPendente });
  return null;
};

const esperar = () =>
  act(async () => {
    for (let i = 0; i < 6; i++) await fb.tick();
  });
const agir = fn =>
  act(async () => {
    await fn();
  });
async function montar() {
  let arvore;
  await act(async () => {
    arvore = renderer.create(
      <ProvedorAutenticacao>
        <Sonda />
      </ProvedorAutenticacao>,
    );
  });
  await esperar();
  arvores.push(arvore);
  return arvore;
}

const dados = {
  nome: 'João Pedro', nif: '000999888LA041', email: 'joao@ex.com', contacto: '+244923456789',
  genero: 'MASCULINO', pais: 'AO', cidade: 'Luanda', senha: 'Segredo123',
  actividadePrincipal: 'CORRIDA', actividadesPrincipais: ['CORRIDA'], objectivo: 'MANTER_ACTIVO',
};
const dadosGoogle = (({ senha, email, ...resto }) => resto)(dados);
const perfilDe = uid => fb.estado.docs.get(`utilizadores/${uid}`);

beforeEach(() => {
  fb.repor();
  require('@react-native-async-storage/async-storage').clear();
  ctx = undefined;
  historico = [];
});

afterEach(() => {
  while (arvores.length) arvores.pop().unmount();
});

describe('arranque', () => {
  it('sem sessão: pronto e não autenticado', async () => {
    await montar();
    expect(ctx.aVerificarSessao).toBe(false);
    expect(ctx.autenticado).toBe(false);
    expect(ctx.contaPendente).toBeNull();
  });

  it('sessão existente com perfil: entra directamente, com id e datas simples', async () => {
    const conta = fb.criarContaRegistada();
    fb.estado.utilizador = null;
    // simula sessão persistida
    const auth = require('@react-native-firebase/auth');
    await auth.signInWithEmailAndPassword(null, conta.email, conta.senha);
    await montar();
    expect(ctx.autenticado).toBe(true);
    expect(ctx.utilizador.id).toBe(conta.uid);
    expect(ctx.utilizador.criadoEm).toBe(new Date(0).toISOString());
  });

  it('conta Google sem perfil (app reaberta): fica como conta pendente', async () => {
    await montar();
    await agir(() => ctx.loginGoogle());
    const arvore = await montar();
    expect(ctx.autenticado).toBe(false);
    expect(ctx.contaPendente.email).toBe('maria@gmail.com');
    arvore.unmount();
  });

  it('utilizador só com telefone (registo abandonado): sessão é limpa', async () => {
    const auth = require('@react-native-firebase/auth');
    fb.estado.sessaoSms = { numero: '+244923111222' };
    await auth.signInWithCredential(null, auth.PhoneAuthProvider.credential('vid', '654321'));
    await montar();
    expect(fb.estado.utilizador).toBeNull();
    expect(ctx.autenticado).toBe(false);
    expect(ctx.contaPendente).toBeNull();
  });
});

describe('login com email', () => {
  it('credenciais certas -> autenticado', async () => {
    const conta = fb.criarContaRegistada();
    await montar();
    await agir(() => ctx.login('  ANA@ex.com ', conta.senha));
    expect(ctx.autenticado).toBe(true);
    expect(ctx.utilizador.nome).toBe('Ana Costa');
  });

  it('credenciais erradas -> erro em português', async () => {
    fb.criarContaRegistada();
    await montar();
    let erro;
    await agir(async () => {
      try {
        await ctx.login('ana@ex.com', 'errada');
      } catch (e) {
        erro = e;
      }
    });
    expect(descreverErro(erro).mensagem).toBe('Email ou palavra passe incorrectos.');
    expect(ctx.autenticado).toBe(false);
  });
});

describe('Google', () => {
  it('conta nova -> pendente -> completar registo -> autenticado, perfil correcto', async () => {
    await montar();
    await agir(() => ctx.loginGoogle());
    expect(ctx.autenticado).toBe(false);
    expect(ctx.contaPendente).toMatchObject({ nome: 'Maria Silva', email: 'maria@gmail.com' });

    await agir(() => ctx.registar(dadosGoogle));
    await esperar();
    expect(ctx.contaPendente).toBeNull();
    expect(ctx.autenticado).toBe(true);

    const perfil = perfilDe(ctx.utilizador.id);
    expect(perfil).toMatchObject({
      email: 'maria@gmail.com', metodoRegisto: 'google', emailVerificado: true,
      contactoVerificado: false, saldoPontos: 0, avatarUrl: 'https://foto/x.jpg',
    });
    expect(fb.estado.docs.get(`nifs/${dados.nif}`).uid).toBe(ctx.utilizador.id);
    expect(fb.estado.docs.has(`perfisPublicos/${ctx.utilizador.id}`)).toBe(true);
  });

  it('conta Google já registada -> entra sem passar pelo registo', async () => {
    fb.criarContaRegistada({ email: 'maria@gmail.com' });
    await montar();
    await agir(() => ctx.loginGoogle());
    expect(ctx.autenticado).toBe(true);
    expect(ctx.contaPendente).toBeNull();
  });

  it('cancelar o selector não é erro nem inicia sessão', async () => {
    fb.estado.googleResposta = { type: 'cancelled', data: null };
    await montar();
    let r;
    await agir(async () => {
      r = await ctx.loginGoogle();
    });
    expect(r.cancelado).toBe(true);
    expect(fb.estado.utilizador).toBeNull();
  });

  it('cancelarRegisto termina a sessão da conta pendente', async () => {
    await montar();
    await agir(() => ctx.loginGoogle());
    await agir(() => ctx.cancelarRegisto());
    await esperar();
    expect(fb.estado.utilizador).toBeNull();
    expect(ctx.contaPendente).toBeNull();
  });
});

describe('registo com email', () => {
  it('canal EMAIL: código -> conta + perfil, email verificado', async () => {
    await montar();
    await agir(() => ctx.enviarCodigoVerificacao({ canal: 'EMAIL', destino: dados.email }));
    await agir(() => ctx.confirmarCodigoVerificacao({ canal: 'EMAIL', destino: dados.email, codigo: '123456' }));
    expect(ctx.autenticado).toBe(false);
    await agir(() => ctx.registar(dados));
    await esperar();

    expect(ctx.autenticado).toBe(true);
    const perfil = perfilDe(ctx.utilizador.id);
    expect(perfil).toMatchObject({ metodoRegisto: 'email', emailVerificado: true, contactoVerificado: false });
    expect(fb.estado.chamadas.map(c => c[0])).toContain('marcarEmailVerificado');
  });

  it('código errado -> erro traduzido', async () => {
    await montar();
    await agir(() => ctx.enviarCodigoVerificacao({ canal: 'EMAIL', destino: dados.email }));
    let erro;
    await agir(async () => {
      try {
        await ctx.confirmarCodigoVerificacao({ canal: 'EMAIL', destino: dados.email, codigo: '000000' });
      } catch (e) {
        erro = e;
      }
    });
    expect(descreverErro(erro)).toMatchObject({ mensagem: 'Código inválido ou expirado.', passo: 'verificacao' });
  });

  it('canal SMS: a sessão de telefone NÃO entra na app; no fim junta email e fica verificado', async () => {
    await montar();
    await agir(() => ctx.enviarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto }));
    await agir(() => ctx.confirmarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto, codigo: '654321' }));
    await esperar();

    // Há utilizador de telefone, mas a app não reage (nem pendente, nem entra, nem limpa).
    expect(fb.estado.utilizador).not.toBeNull();
    expect(ctx.autenticado).toBe(false);
    expect(ctx.contaPendente).toBeNull();
    expect(historico.some(h => h.pendente || h.autenticado)).toBe(false);

    await agir(() => ctx.registar(dados));
    await esperar();
    expect(ctx.autenticado).toBe(true);
    const perfil = perfilDe(ctx.utilizador.id);
    expect(perfil).toMatchObject({ contactoVerificado: true, emailVerificado: false, email: dados.email });
    // mesma conta (ligada), não duas
    expect(fb.estado.contas).toHaveLength(1);
    expect(fb.estado.contas[0].providerData.map(p => p.providerId).sort()).toEqual(['password', 'phone']);
  });

  it('SMS com verificação automática (Android)', async () => {
    fb.estado.smsAutomatico = true;
    await montar();
    let r;
    await agir(async () => {
      r = await ctx.enviarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto });
    });
    expect(r.automatico).toBe(true);
    fb.estado.sessaoSms = { numero: dados.contacto };
    await agir(() => ctx.confirmarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto, codigo: null }));
    await agir(() => ctx.registar(dados));
    await esperar();
    expect(ctx.autenticado).toBe(true);
  });

  it('SMS para um número que já tem conta -> recusa e NÃO entra nessa conta', async () => {
    fb.criarContaRegistada({ phone: dados.contacto });
    await montar();
    await agir(() => ctx.enviarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto }));
    let erro;
    await agir(async () => {
      try {
        await ctx.confirmarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto, codigo: '654321' });
      } catch (e) {
        erro = e;
      }
    });
    await esperar();
    expect(descreverErro(erro)).toMatchObject({ codigo: 'app/contacto-ja-registado', passo: 'contacto' });
    expect(ctx.autenticado).toBe(false);
    expect(fb.estado.utilizador).toBeNull();
  });

  it('NIF já registado: recusa, passo "nif", e a conta acabada de criar é apagada', async () => {
    fb.criarContaRegistada({ nif: dados.nif });
    await montar();
    const antes = fb.estado.contas.length;
    let erro;
    await agir(async () => {
      try {
        await ctx.registar(dados);
      } catch (e) {
        erro = e;
      }
    });
    await esperar();
    expect(descreverErro(erro)).toMatchObject({ codigo: 'app/nif-ja-registado', passo: 'nif' });
    expect(fb.estado.contas).toHaveLength(antes); // rollback: email livre para nova tentativa
    expect(ctx.autenticado).toBe(false);
  });

  it('email já em uso: erro com passo "email"', async () => {
    fb.criarContaRegistada({ email: dados.email });
    await montar();
    let erro;
    await agir(async () => {
      try {
        await ctx.registar(dados);
      } catch (e) {
        erro = e;
      }
    });
    expect(descreverErro(erro)).toMatchObject({ codigo: 'auth/email-already-in-use', passo: 'email' });
  });

  it('corrigir o NIF e repetir: funciona (registo idempotente)', async () => {
    fb.criarContaRegistada({ nif: dados.nif });
    await montar();
    await agir(async () => {
      await ctx.registar(dados).catch(() => {});
    });
    await agir(() => ctx.registar({ ...dados, nif: '111222333LA999' }));
    await esperar();
    expect(ctx.autenticado).toBe(true);
    expect(perfilDe(ctx.utilizador.id).nif).toBe('111222333LA999');
  });

  it('cancelarRegisto depois de verificar por SMS termina a sessão de telefone', async () => {
    await montar();
    await agir(() => ctx.enviarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto }));
    await agir(() => ctx.confirmarCodigoVerificacao({ canal: 'SMS', destino: dados.contacto, codigo: '654321' }));
    await agir(() => ctx.cancelarRegisto());
    await esperar();
    expect(fb.estado.utilizador).toBeNull();
  });

  it('fazer login a meio de um registo SMS não fica bloqueado', async () => {
    const conta = fb.criarContaRegistada();
    await montar();
    await agir(() => ctx.enviarCodigoVerificacao({ canal: 'SMS', destino: '+244923999888' }));
    await agir(() => ctx.confirmarCodigoVerificacao({ canal: 'SMS', destino: '+244923999888', codigo: '654321' }));
    await agir(() => ctx.login(conta.email, conta.senha));
    expect(ctx.autenticado).toBe(true);
  });
});

describe('perfil e sessão', () => {
  async function entrar() {
    const conta = fb.criarContaRegistada();
    await montar();
    await agir(() => ctx.login(conta.email, conta.senha));
    return conta;
  }

  it('nome vai para o Firestore (privado e público); pontos NÃO se alteram a partir da app (Fase 4)', async () => {
    const conta = await entrar();
    await agir(() => ctx.actualizarUtilizador({ nome: 'Ana Maria Costa' }));
    await esperar();
    expect(perfilDe(conta.uid).nome).toBe('Ana Maria Costa');
    expect(fb.estado.docs.get(`perfisPublicos/${conta.uid}`).nome).toBe('Ana Maria Costa');

    // Pontos, quilómetros e contadores são do servidor: a app nem tenta (e nada fica "só local").
    for (const campo of ['saldoPontos', 'totalActividades', 'distanciaTotalKm', 'diasConsistentesSeguidos', 'desafiosConcluidos']) {
      let erro;
      await agir(async () => { await ctx.actualizarUtilizador({ [campo]: 50 }).catch(e => { erro = e; }); });
      expect(erro).toMatchObject({ code: 'app/campo-nao-editavel' });
    }
    expect(perfilDe(conta.uid).saldoPontos).toBe(0);
    expect(ctx.utilizador.saldoPontos).toBe(0);
    expect(ctx.utilizador.totalActividades).toBe(0);
  });

  it('o saldo e os quilómetros vêm do servidor em tempo real (nada de sobreposição local)', async () => {
    const conta = await entrar();
    expect(ctx.utilizador.saldoPontos).toBe(0);
    // A Cloud Function actualiza o perfil: a app limita-se a mostrar.
    await agir(async () => {
      fb.escreverDoServidor(`utilizadores/${conta.uid}`, { ...perfilDe(conta.uid), saldoPontos: 137, distanciaTotalKm: 5.4, totalActividades: 1 });
    });
    await esperar();
    expect(ctx.utilizador).toMatchObject({ saldoPontos: 137, distanciaTotalKm: 5.4, totalActividades: 1 });
  });

  it('restos dos pontos locais da Fase 3 apagam-se ao entrar (decisão: perdem-se)', async () => {
    const conta = fb.criarContaRegistada();
    await AsyncStorage.setItem(`@deeko/progresso/${conta.uid}`, JSON.stringify({ saldoPontos: 999, totalActividades: 9 }));
    await AsyncStorage.setItem(`@deeko/actCreditadas/${conta.uid}`, JSON.stringify(['x']));
    await montar();
    await agir(() => ctx.login(conta.email, conta.senha));
    await esperar();
    expect(await AsyncStorage.getItem(`@deeko/progresso/${conta.uid}`)).toBeNull();
    expect(await AsyncStorage.getItem(`@deeko/actCreditadas/${conta.uid}`)).toBeNull();
    expect(ctx.utilizador.saldoPontos).toBe(0);
  });

  it('logout', async () => {
    await entrar();
    await agir(() => ctx.logout());
    await esperar();
    expect(ctx.autenticado).toBe(false);
    expect(fb.estado.utilizador).toBeNull();
  });

  it('eliminar conta (palavra passe): apaga dados + utilizador, sem passar por "conta pendente"', async () => {
    const conta = await entrar();
    historico = [];
    await agir(() => ctx.eliminarConta({ senha: conta.senha }));
    await esperar();
    expect(ctx.autenticado).toBe(false);
    expect(fb.estado.contas.find(c => c.uid === conta.uid)).toBeUndefined();
    expect(perfilDe(conta.uid)).toBeUndefined();
    expect(fb.estado.docs.has('nifs/000111222LA041')).toBe(false); // NIF liberto
    // Nunca apareceu o ecrã de "completar registo" durante a eliminação.
    expect(historico.some(h => h.pendente)).toBe(false);
  });

  it('eliminar conta com palavra passe errada não apaga nada', async () => {
    const conta = await entrar();
    await agir(async () => {
      await ctx.eliminarConta({ senha: 'errada' }).catch(() => {});
    });
    await esperar();
    expect(ctx.autenticado).toBe(true);
    expect(perfilDe(conta.uid)).toBeDefined();
  });

  it('modo demo continua a funcionar e persiste', async () => {
    await montar();
    await agir(() => ctx.entrarComoDemo());
    expect(ctx.utilizador.id).toBe('demo-1');
    await agir(() => ctx.actualizarUtilizador({ saldoPontos: 10 }));
    const arvore = await montar();
    expect(ctx.utilizador).toMatchObject({ id: 'demo-1', saldoPontos: 10 });
    await agir(() => ctx.logout());
    expect(ctx.autenticado).toBe(false);
    arvore.unmount();
  });

  it('recuperar palavra passe chama o Firebase com o email normalizado', async () => {
    await montar();
    await agir(() => ctx.recuperarSenha('  Ana@Ex.com '));
    expect(fb.estado.chamadas).toContainEqual(['reset', 'ana@ex.com']);
  });
});

describe('erros', () => {
  it('traduz códigos do Firebase e identifica cancelamento', () => {
    expect(descreverErro({ code: 'auth/network-request-failed' }).mensagem).toMatch(/internet/);
    expect(descreverErro({ code: 'auth/too-many-requests' }).mensagem).toMatch(/Demasiadas/);
    expect(descreverErro({ code: 'auth/email-already-in-use' }).passo).toBe('email');
    expect(descreverErro(new Error('x')).mensagem).toMatch(/inesperado/);
    expect(foiCancelado({ code: 'SIGN_IN_CANCELLED' })).toBe(true);
    expect(foiCancelado({ code: 'auth/invalid-credential' })).toBe(false);
  });
});
