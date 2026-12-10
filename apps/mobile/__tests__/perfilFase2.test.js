/**
 * Fase 2 - perfil e identidade: foto (Storage), campos editáveis, preferências, dispositivos/sessões,
 * token FCM, palavra passe. Corre com o Firebase simulado (test-utils/firebaseFalso.js); as regras
 * a sério (Firestore e Storage) são testadas no emulador em regras-tests/.
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ProvedorAutenticacao, useAutenticacao } from '../src/context/ContextoAutenticacao';
import {
  actualizarPerfil, alterarSenha, apagarAvatares, CAMPOS_EDITAVEIS, descreverErro, descreverDispositivo,
  eliminarDispositivos, enviarAvatar, estadoPermissaoNotificacoes, nomeNovoAvatar, observarDispositivoActual,
  observarDispositivos, observarPerfilPublico, pedirPermissaoNotificacoes, PREFERENCIAS_OMISSAO, preferenciasDe,
  registarDispositivo, removerAvatar, substituirAvatar, terminarOutrasSessoes, terminarSessaoDispositivo,
} from '../src/services/firebase';
import { interpretarPeso, validarAlterarSenha, validarPeso } from '../src/utils/validacao';
import { tempoRelativo } from '../src/utils/tempoRelativo';
import { traduzirErroFoto } from '../src/utils/fotoPerfil';

const fb = require('../test-utils/firebaseFalso');

const tick = () => act(async () => { for (let i = 0; i < 8; i++) await fb.tick(); });
const agir = fn => act(async () => { await fn(); });
const auth = require('@react-native-firebase/auth');
const entrarNoFirebase = async conta => auth.signInWithEmailAndPassword(null, conta.email, conta.senha);
const perfilDe = uid => fb.estado.docs.get(`utilizadores/${uid}`);
const publicoDe = uid => fb.estado.docs.get(`perfisPublicos/${uid}`);
const dispositivosDe = uid => [...fb.estado.docs.keys()].filter(k => k.startsWith(`utilizadores/${uid}/dispositivos/`));

beforeEach(() => {
  fb.repor();
  AsyncStorage.clear();
});

// ---------------------------------------------------------------- validações
describe('peso e palavra passe (validações)', () => {
  it('interpreta o peso (vírgula decimal, vazio = null, lixo = NaN)', () => {
    expect(interpretarPeso('68,5')).toBe(68.5);
    expect(interpretarPeso(' 70 ')).toBe(70);
    expect(interpretarPeso('68.456')).toBe(68.5);
    expect(interpretarPeso('')).toBeNull();
    expect(interpretarPeso(null)).toBeNull();
    expect(interpretarPeso('abc')).toBeNaN();
    expect(interpretarPeso('-5')).toBeNaN();
    expect(interpretarPeso('6 8')).toBeNaN();
  });

  it('o peso respeita os limites das regras (20-400 kg); vazio é válido', () => {
    expect(validarPeso('')).toBeNull();
    expect(validarPeso('20')).toBeNull();
    expect(validarPeso('400')).toBeNull();
    expect(validarPeso('19,9')).toMatch(/entre 20 e 400/);
    expect(validarPeso('401')).toMatch(/entre 20 e 400/);
    expect(validarPeso('muito')).toMatch(/números/);
  });

  it('alterar palavra passe: pede a actual, 8+ caracteres, diferente da actual, e confirmação igual', () => {
    expect(validarAlterarSenha({ senhaActual: 'Segredo123', novaSenha: 'NovaSenha456', repetir: 'NovaSenha456' })).toEqual({});
    expect(validarAlterarSenha({ senhaActual: '', novaSenha: 'NovaSenha456', repetir: 'NovaSenha456' }).senhaActual).toBeTruthy();
    expect(validarAlterarSenha({ senhaActual: 'a', novaSenha: 'curta', repetir: 'curta' }).novaSenha).toMatch(/8 caracteres/);
    expect(validarAlterarSenha({ senhaActual: 'Segredo123', novaSenha: 'Segredo123', repetir: 'Segredo123' }).novaSenha).toMatch(/diferente/);
    expect(validarAlterarSenha({ senhaActual: 'Segredo123', novaSenha: 'NovaSenha456', repetir: 'Outra12345' }).repetir).toMatch(/coincidem/);
  });

  it('tempo relativo', () => {
    const agora = new Date('2026-10-28T12:00:00Z').getTime();
    const antes = ms => new Date(agora - ms).toISOString();
    expect(tempoRelativo(null, agora)).toBe('Sem registo');
    expect(tempoRelativo(antes(30 * 1000), agora)).toBe('Agora mesmo');
    expect(tempoRelativo(antes(5 * 60000), agora)).toBe('Há 5 min');
    expect(tempoRelativo(antes(3 * 3600000), agora)).toBe('Há 3 h');
    expect(tempoRelativo(antes(30 * 3600000), agora)).toBe('Ontem');
    expect(tempoRelativo(antes(4 * 86400000), agora)).toBe('Há 4 dias');
  });

  it('erros do seletor de fotos: cancelar não é erro; sem permissão tem mensagem própria', () => {
    expect(traduzirErroFoto({ code: 'E_PICKER_CANCELLED' })).toBeNull();
    expect(traduzirErroFoto({ code: 'E_NO_LIBRARY_PERMISSION' }).code).toBe('app/foto-permissao');
    expect(traduzirErroFoto({ code: 'E_PICKER_NO_CAMERA_PERMISSION' }).code).toBe('app/foto-permissao');
    expect(traduzirErroFoto({ code: 'E_QUALQUER_OUTRO' }).code).toBe('app/foto-invalida');
    expect(descreverErro(traduzirErroFoto({ code: 'E_NO_CAMERA_PERMISSION' })).mensagem).toMatch(/permissão/);
  });
});

// -------------------------------------------------------------------- perfil
describe('campos editáveis e preferências (serviço de perfil)', () => {
  it('CAMPOS_EDITAVEIS inclui o peso, os restantes dados e as preferências', () => {
    expect(CAMPOS_EDITAVEIS).toEqual(
      expect.arrayContaining(['nome', 'avatarUrl', 'pesoKg', 'genero', 'pais', 'cidade', 'actividadePrincipal', 'actividadesPrincipais', 'objectivo', 'preferencias']),
    );
    ['nif', 'email', 'contacto', 'saldoPontos', 'uid'].forEach(c => expect(CAMPOS_EDITAVEIS).not.toContain(c));
  });

  it('actualizarPerfil grava no privado e, para nome/foto, também no público', async () => {
    const conta = fb.criarContaRegistada();
    await actualizarPerfil(conta.uid, { nome: 'Ana Maria Costa', pesoKg: 61.5, cidade: 'Benguela' });
    expect(perfilDe(conta.uid)).toMatchObject({ nome: 'Ana Maria Costa', pesoKg: 61.5, cidade: 'Benguela' });
    expect(publicoDe(conta.uid).nome).toBe('Ana Maria Costa');
    await actualizarPerfil(conta.uid, { pesoKg: 62 }); // só privado: o público não muda
    expect(publicoDe(conta.uid).nome).toBe('Ana Maria Costa');
  });

  it('actualizarPerfil recusa campos que o utilizador não pode alterar (nada é escrito)', async () => {
    const conta = fb.criarContaRegistada();
    await expect(actualizarPerfil(conta.uid, { nome: 'Outro Nome', saldoPontos: 999 })).rejects.toMatchObject({ code: 'app/campo-nao-editavel' });
    await expect(actualizarPerfil(conta.uid, { nif: '1' })).rejects.toMatchObject({ code: 'app/campo-nao-editavel' });
    expect(perfilDe(conta.uid).nome).toBe('Ana Costa');
    expect(perfilDe(conta.uid).saldoPontos).toBe(0);
  });

  it('os outros vêem a alteração: quem escuta o perfil público recebe o nome e a foto novos', async () => {
    const conta = fb.criarContaRegistada();
    const recebidos = [];
    const cancelar = observarPerfilPublico(conta.uid, ({ perfil }) => recebidos.push(perfil));
    await fb.tick();
    await actualizarPerfil(conta.uid, { nome: 'Ana Maria Costa', avatarUrl: 'https://x/nova.jpg' });
    cancelar();
    expect(recebidos[0]).toMatchObject({ nome: 'Ana Costa', avatarUrl: null });
    expect(recebidos[recebidos.length - 1]).toEqual({ id: conta.uid, nome: 'Ana Maria Costa', avatarUrl: 'https://x/nova.jpg' });
  });

  it('preferenciasDe: valores por omissão para contas antigas, e só aceita booleanos conhecidos', () => {
    expect(preferenciasDe({})).toEqual(PREFERENCIAS_OMISSAO);
    expect(preferenciasDe(null)).toEqual(PREFERENCIAS_OMISSAO);
    expect(preferenciasDe({ preferencias: { notificarBeneficios: false, usarQuilometros: 'nao', outra: true } })).toEqual({
      ...PREFERENCIAS_OMISSAO, notificarBeneficios: false,
    });
  });
});

// ------------------------------------------------------------------- Storage
describe('foto de perfil (Cloudinary)', () => {
  const URI = 'file:///cache/recorte.jpg';

  it('o nome do ficheiro segue o padrão exigido pelo servidor', () => {
    expect(nomeNovoAvatar(1730000000000)).toMatch(/^avatar_[0-9]{10,16}\.jpg$/);
    expect(nomeNovoAvatar()).toMatch(/^avatar_[0-9]{10,16}\.jpg$/);
  });

  it('envia para avatares/{uid}/ como JPEG, assinado e sem substituir ficheiros, e devolve o URL do Cloudinary', async () => {
    const { url, caminho } = await enviarAvatar('uid1', URI);
    expect(caminho).toMatch(/^avatares\/uid1\/avatar_\d+\.jpg$/);
    expect(url).toBe(`https://res.cloudinary.com/fake/image/upload/v1/${caminho}`);
    expect(fb.estado.ficheiros.get(caminho)).toMatchObject({ uri: URI, meta: { contentType: 'image/jpeg' } });
    expect(fb.estado.ficheiros.get(caminho).meta.campos).toMatchObject({ overwrite: 'false', signature: 's', api_key: 'k' });
    expect(fb.estado.chamadas.map(c => c[0])).toEqual(['assinarUploadMidia', 'confirmarUploadMidia']);
  });

  it('substituirAvatar: grava o URL e apaga as fotos anteriores (só as do próprio utilizador)', async () => {
    fb.estado.ficheiros.set('avatares/uid1/avatar_1730000000000.jpg', {});
    fb.estado.ficheiros.set('avatares/uid2/avatar_1730000000000.jpg', {});
    const gravado = [];
    const url = await substituirAvatar({ uid: 'uid1', uriLocal: URI, gravar: u => gravado.push(u) });
    await fb.tick();
    await fb.tick();
    expect(gravado).toEqual([url]);
    const restantes = [...fb.estado.ficheiros.keys()];
    expect(restantes.filter(k => k.startsWith('avatares/uid1/'))).toHaveLength(1);
    expect(restantes).toContain('avatares/uid2/avatar_1730000000000.jpg'); // de outro utilizador: intocado
    expect(restantes).not.toContain('avatares/uid1/avatar_1730000000000.jpg');
  });

  it('se as regras recusarem gravar, o ficheiro acabado de enviar é apagado', async () => {
    await expect(
      substituirAvatar({ uid: 'uid1', uriLocal: URI, gravar: async () => { throw Object.assign(new Error('x'), { code: 'firestore/permission-denied' }); } }),
    ).rejects.toMatchObject({ code: 'firestore/permission-denied' });
    expect(fb.estado.ficheiros.size).toBe(0);
  });

  it('se faltar a rede ao gravar, o ficheiro NÃO é apagado (a escrita fica pendente e vai usá-lo)', async () => {
    await expect(
      substituirAvatar({ uid: 'uid1', uriLocal: URI, gravar: async () => { throw Object.assign(new Error('x'), { code: 'firestore/unavailable' }); } }),
    ).rejects.toMatchObject({ code: 'firestore/unavailable' });
    expect(fb.estado.ficheiros.size).toBe(1);
  });

  it('o servidor recusa assinar o envio: não grava nada no perfil e mostra o motivo', async () => {
    fb.estado.midiaFalha = 'functions/permission-denied';
    const gravar = jest.fn();
    const erro = await substituirAvatar({ uid: 'uid1', uriLocal: URI, gravar }).catch(e => e);
    expect(erro.code).toBe('app/servidor');
    expect(descreverErro(erro).mensagem).toMatch(/permissão/);
    expect(gravar).not.toHaveBeenCalled();
    expect(fb.estado.ficheiros.size).toBe(0);
  });

  it('o Cloudinary recusa o ficheiro (grande demais / assinatura inválida): erros claros, nada gravado', async () => {
    const gravar = jest.fn();
    fb.estado.midiaEnvioHttp = 413;
    await expect(substituirAvatar({ uid: 'uid1', uriLocal: URI, gravar })).rejects.toMatchObject({ code: 'midia/grande' });
    fb.estado.midiaEnvioHttp = 401;
    await expect(substituirAvatar({ uid: 'uid1', uriLocal: URI, gravar })).rejects.toMatchObject({ code: 'midia/permissao' });
    expect(gravar).not.toHaveBeenCalled();
    expect(descreverErro({ code: 'midia/grande' }).mensagem).toMatch(/demasiado grande/);
  });

  it('sem rede o envio é cancelado ao fim do tempo (não fica a rodar para sempre)', async () => {
    jest.useFakeTimers();
    try {
      fb.estado.midiaPendurada = true;
      const promessa = enviarAvatar('uid1', URI);
      const verificado = expect(promessa).rejects.toMatchObject({ code: 'firestore/unavailable' });
      await jest.advanceTimersByTimeAsync(61000);
      await verificado;
      expect(fb.estado.chamadas.some(c => c[0] === 'cancelarEnvio')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('removerAvatar grava null e apaga os ficheiros', async () => {
    fb.estado.ficheiros.set('avatares/uid1/avatar_1730000000000.jpg', {});
    const gravar = jest.fn();
    await removerAvatar({ uid: 'uid1', gravar });
    await fb.tick();
    await fb.tick();
    expect(gravar).toHaveBeenCalledWith(null);
    expect(fb.estado.ficheiros.size).toBe(0);
  });

  it('apagarAvatares tolera ficheiros que já não existem', async () => {
    fb.estado.ficheiros.set('avatares/uid1/avatar_1730000000000.jpg', {});
    await expect(apagarAvatares('uid1')).resolves.toBeUndefined();
  });
});

// -------------------------------------------------------- dispositivos / FCM
describe('dispositivos e token FCM', () => {
  const uid = 'uid-dispositivos';
  const doc = () => fb.estado.docs.get(`utilizadores/${uid}/dispositivos/${fb.estado.instalacaoId}`);

  it('descreve o dispositivo dentro dos limites das regras', () => {
    const d = descreverDispositivo();
    expect(['android', 'ios']).toContain(d.plataforma);
    expect(d.modelo.length).toBeLessThanOrEqual(80);
    expect(d.versaoSistema.length).toBeLessThanOrEqual(40);
    expect(d.versaoApp).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('1.º registo: cria o documento com o id da instalação, token e permissão', async () => {
    fb.estado.permissaoPush = 1;
    const r = await registarDispositivo(uid);
    expect(r).toMatchObject({ estado: 'registado', instalacaoId: fb.estado.instalacaoId, token: 'fcm-token-1', pushActivo: true });
    expect(doc()).toMatchObject({
      instalacaoId: fb.estado.instalacaoId, fcmToken: 'fcm-token-1', pushActivo: true,
    });
    expect(doc().criadoEm).toBeTruthy();
    expect(doc().ultimoAcesso).toBeTruthy();
  });

  it('registos seguintes só actualizam (criadoEm mantém-se) e o token novo substitui o antigo', async () => {
    fb.estado.relogio = 1000;
    await registarDispositivo(uid);
    const criado = doc().criadoEm.toDate().getTime();
    fb.estado.relogio = 5000;
    fb.estado.fcmToken = 'fcm-token-2';
    await registarDispositivo(uid);
    expect(dispositivosDe(uid)).toHaveLength(1);
    expect(doc().fcmToken).toBe('fcm-token-2');
    expect(doc().criadoEm.toDate().getTime()).toBe(criado);
    expect(doc().ultimoAcesso.toDate().getTime()).toBe(5000);
  });

  it('sem permissão de notificações regista na mesma, com pushActivo=false; sem token regista com null', async () => {
    fb.estado.permissaoPush = 0;
    fb.estado.fcmFalha = true;
    const r = await registarDispositivo(uid);
    expect(r.estado).toBe('registado');
    expect(doc()).toMatchObject({ pushActivo: false, fcmToken: null });
  });

  it('permissão: estado e pedido ao sistema', async () => {
    expect(await estadoPermissaoNotificacoes()).toBe('indefinida');
    fb.estado.respostaPedidoPush = 0;
    expect(await pedirPermissaoNotificacoes()).toBe(false);
    expect(await estadoPermissaoNotificacoes()).toBe('negada');
    fb.estado.respostaPedidoPush = 1;
    expect(await pedirPermissaoNotificacoes()).toBe(true);
    expect(await estadoPermissaoNotificacoes()).toBe('concedida');
  });

  it('sem ligação ao servidor adia o registo (não cria nem falha)', async () => {
    fb.estado.servidorOffline = true;
    expect(await registarDispositivo(uid)).toEqual({ estado: 'adiado' });
    expect(dispositivosDe(uid)).toHaveLength(0);
  });

  it('sessão terminada noutro dispositivo: o documento desapareceu -> "revogado" (e não se volta a registar)', async () => {
    await registarDispositivo(uid);
    await terminarSessaoDispositivo(uid, fb.estado.instalacaoId); // outro telemóvel apagou-o
    expect(await registarDispositivo(uid)).toEqual({ estado: 'revogado' });
    expect(dispositivosDe(uid)).toHaveLength(0);
    // ao voltar a entrar nesta conta, neste telemóvel, regista-se normalmente
    expect((await registarDispositivo(uid)).estado).toBe('registado');
  });

  it('observarDispositivoActual avisa quando o documento é apagado, e só então', async () => {
    await registarDispositivo(uid);
    const aoRevogar = jest.fn();
    const cancelar = observarDispositivoActual(uid, fb.estado.instalacaoId, aoRevogar);
    await fb.tick();
    expect(aoRevogar).not.toHaveBeenCalled();
    await registarDispositivo(uid); // actualização normal
    expect(aoRevogar).not.toHaveBeenCalled();
    await terminarSessaoDispositivo(uid, fb.estado.instalacaoId);
    expect(aoRevogar).toHaveBeenCalledTimes(1);
    cancelar();
  });

  it('observarDispositivoActual não reage se o documento nunca existiu', async () => {
    const aoRevogar = jest.fn();
    const cancelar = observarDispositivoActual(uid, 'instalacao-que-nao-existe', aoRevogar);
    await fb.tick();
    expect(aoRevogar).not.toHaveBeenCalled();
    cancelar();
  });

  it('lista os dispositivos, mais recente primeiro; terminar as outras sessões mantém a actual', async () => {
    const ponha = (id, quando) =>
      fb.estado.docs.set(`utilizadores/${uid}/dispositivos/${id}`, {
        instalacaoId: id, plataforma: 'android', modelo: id, ultimoAcesso: { toDate: () => new Date(quando) }, criadoEm: { toDate: () => new Date(quando) },
      });
    ponha('instalacao-antiga-1', 1000);
    ponha('instalacao-recente-2', 9000);
    fb.estado.relogio = 5000;
    await registarDispositivo(uid); // este telemóvel, instante 5000

    let lista = [];
    const cancelar = observarDispositivos(uid, l => { lista = l; });
    await fb.tick();
    expect(lista.map(d => d.id)).toEqual(['instalacao-recente-2', fb.estado.instalacaoId, 'instalacao-antiga-1']);
    expect(lista[0].ultimoAcesso).toBe(new Date(9000).toISOString());

    expect(await terminarOutrasSessoes(uid, fb.estado.instalacaoId)).toBe(2);
    expect(lista.map(d => d.id)).toEqual([fb.estado.instalacaoId]);
    expect(await terminarOutrasSessoes(uid, fb.estado.instalacaoId)).toBe(0);
    cancelar();
  });

  it('eliminarDispositivos apaga todos os da conta e só os dela', async () => {
    await registarDispositivo(uid);
    fb.estado.docs.set('utilizadores/outra/dispositivos/instalacao-outra-1', { instalacaoId: 'instalacao-outra-1' });
    await eliminarDispositivos(uid);
    expect(dispositivosDe(uid)).toHaveLength(0);
    expect(dispositivosDe('outra')).toHaveLength(1);
  });
});

// ------------------------------------------------------------ palavra passe
describe('alterar palavra passe', () => {
  it('confirma a actual e define a nova (já só a nova entra)', async () => {
    const conta = fb.criarContaRegistada();
    await entrarNoFirebase(conta);
    await alterarSenha({ senhaActual: conta.senha, novaSenha: 'NovaSenha456' });
    expect(conta.senha).toBe('NovaSenha456');
    expect(fb.estado.chamadas).toContainEqual(['updatePassword']);
  });

  it('palavra passe actual errada: erro próprio e nada é alterado', async () => {
    const conta = fb.criarContaRegistada();
    await entrarNoFirebase(conta);
    await expect(alterarSenha({ senhaActual: 'errada', novaSenha: 'NovaSenha456' })).rejects.toMatchObject({ code: 'app/senha-actual-incorrecta' });
    expect(conta.senha).toBe('Segredo123');
    expect(descreverErro({ code: 'app/senha-actual-incorrecta' }).mensagem).toMatch(/actual/);
  });

  it('conta sem palavra passe (Google) não pode usar esta via', async () => {
    const conta = fb.criarContaRegistada();
    conta.providerData = [{ providerId: 'google.com' }];
    await entrarNoFirebase(conta);
    await expect(alterarSenha({ senhaActual: 'x', novaSenha: 'NovaSenha456' })).rejects.toMatchObject({ code: 'app/sem-senha' });
  });

  it('sem sessão', async () => {
    await expect(alterarSenha({ senhaActual: 'x', novaSenha: 'NovaSenha456' })).rejects.toMatchObject({ code: 'app/sem-sessao' });
  });
});

// ------------------------------------------------------------------ contexto
describe('contexto de autenticação (Fase 2)', () => {
  let ctx;
  const arvores = [];
  const Sonda = () => { ctx = useAutenticacao(); return null; };

  async function montar() {
    let arvore;
    await act(async () => {
      arvore = renderer.create(<ProvedorAutenticacao><Sonda /></ProvedorAutenticacao>);
    });
    await tick();
    arvores.push(arvore);
    return arvore;
  }
  async function entrar() {
    const conta = fb.criarContaRegistada();
    await montar();
    await agir(() => ctx.login(conta.email, conta.senha));
    await tick();
    return conta;
  }
  afterEach(() => { while (arvores.length) arvores.pop().unmount(); ctx = undefined; });

  it('ao entrar, regista este dispositivo; ao sair, retira-o', async () => {
    const conta = await entrar();
    expect(dispositivosDe(conta.uid)).toEqual([`utilizadores/${conta.uid}/dispositivos/${fb.estado.instalacaoId}`]);
    await agir(() => ctx.logout());
    await tick();
    expect(dispositivosDe(conta.uid)).toHaveLength(0);
    expect(ctx.autenticado).toBe(false);
  });

  it('outro dispositivo termina esta sessão: a app sai sozinha', async () => {
    const conta = await entrar();
    expect(ctx.autenticado).toBe(true);
    await agir(() => terminarSessaoDispositivo(conta.uid, fb.estado.instalacaoId));
    await tick();
    expect(ctx.autenticado).toBe(false);
  });

  it('reabrir a app depois de a sessão ter sido terminada noutro lado: sai em vez de se registar de novo', async () => {
    const conta = await entrar();
    arvores.pop().unmount(); // fecha a app
    await terminarSessaoDispositivo(conta.uid, fb.estado.instalacaoId);
    await montar(); // reabre, a sessão do Firebase ainda existe
    await tick();
    expect(ctx.autenticado).toBe(false);
    expect(dispositivosDe(conta.uid)).toHaveLength(0);
  });

  it('o token FCM renovado actualiza o documento do dispositivo', async () => {
    const conta = await entrar();
    await agir(async () => { fb.estado.ouvintesToken.forEach(fn => fn('fcm-token-novo')); });
    await tick();
    expect(fb.estado.docs.get(`utilizadores/${conta.uid}/dispositivos/${fb.estado.instalacaoId}`).fcmToken).toBe('fcm-token-novo');
  });

  it('preferências: valores por omissão, guardadas no perfil e preservadas entre sessões', async () => {
    const conta = await entrar();
    expect(ctx.preferencias).toEqual(PREFERENCIAS_OMISSAO);
    await agir(() => ctx.definirPreferencia('notificarBeneficios', false));
    await agir(() => ctx.definirPreferencia('usarQuilometros', false));
    await tick();
    expect(perfilDe(conta.uid).preferencias).toEqual({ ...PREFERENCIAS_OMISSAO, notificarBeneficios: false, usarQuilometros: false });
    expect(ctx.preferencias.notificarBeneficios).toBe(false);
  });

  it('preferência que falha ao guardar volta ao valor anterior', async () => {
    await entrar();
    fb.estado.falhaEscrita = 'firestore/permission-denied';
    await agir(async () => { await ctx.definirPreferencia('notificacoesAmigos', false).catch(() => {}); });
    expect(ctx.preferencias.notificacoesAmigos).toBe(true);
  });

  it('migra a preferência antiga "notificar benefícios" (AsyncStorage) para o perfil e apaga a chave', async () => {
    await AsyncStorage.setItem('@deeko/notificarBeneficios', 'false');
    const conta = await entrar();
    await tick();
    expect(perfilDe(conta.uid).preferencias.notificarBeneficios).toBe(false);
    expect(ctx.preferencias.notificarBeneficios).toBe(false);
    expect(await AsyncStorage.getItem('@deeko/notificarBeneficios')).toBeNull();
  });

  it('notificações push: ligar pede a permissão; se for recusada, a preferência não liga', async () => {
    const conta = await entrar();
    await agir(() => ctx.definirPreferencia('notificacoesPush', false));
    fb.estado.respostaPedidoPush = 0;
    let resultado;
    await agir(async () => { resultado = await ctx.definirNotificacoesPush(true); });
    expect(resultado).toBe(false);
    expect(ctx.preferencias.notificacoesPush).toBe(false);

    fb.estado.respostaPedidoPush = 1;
    await agir(async () => { resultado = await ctx.definirNotificacoesPush(true); });
    await tick();
    expect(resultado).toBe(true);
    expect(ctx.preferencias.notificacoesPush).toBe(true);
    expect(fb.estado.docs.get(`utilizadores/${conta.uid}/dispositivos/${fb.estado.instalacaoId}`).pushActivo).toBe(true);
  });

  it('trocar a foto grava o URL nos dois perfis (privado e público) e apaga a anterior; remover volta a null', async () => {
    const conta = await entrar();
    fb.estado.ficheiros.set(`avatares/${conta.uid}/avatar_1730000000000.jpg`, {});
    let url;
    await agir(async () => { url = await ctx.alterarFoto('file:///cache/recorte.jpg'); });
    await tick();
    expect(perfilDe(conta.uid).avatarUrl).toBe(url);
    expect(publicoDe(conta.uid).avatarUrl).toBe(url);
    expect(ctx.utilizador.avatarUrl).toBe(url);
    expect([...fb.estado.ficheiros.keys()].filter(k => k.startsWith(`avatares/${conta.uid}/`))).toHaveLength(1);

    await agir(() => ctx.removerFoto());
    await tick();
    expect(perfilDe(conta.uid).avatarUrl).toBeNull();
    expect(publicoDe(conta.uid).avatarUrl).toBeNull();
    expect([...fb.estado.ficheiros.keys()]).toHaveLength(0);
  });

  it('a foto não se altera em modo demo', async () => {
    await montar();
    await agir(() => ctx.entrarComoDemo());
    expect(ctx.eDemo).toBe(true);
    await expect(ctx.alterarFoto('file:///x.jpg')).rejects.toMatchObject({ code: 'app/sem-sessao' });
  });

  it('peso, género, país, cidade, actividades e objectivo gravam-se e voltam no perfil', async () => {
    const conta = await entrar();
    await agir(() => ctx.actualizarUtilizador({
      pesoKg: 72.5, genero: 'MASCULINO', pais: 'PT', cidade: 'Lisboa',
      actividadePrincipal: 'CICLISMO', actividadesPrincipais: ['CICLISMO', 'CORRIDA'], objectivo: 'COMPETIR',
    }));
    await tick();
    expect(perfilDe(conta.uid)).toMatchObject({ pesoKg: 72.5, pais: 'PT', cidade: 'Lisboa', actividadePrincipal: 'CICLISMO', objectivo: 'COMPETIR' });
    expect(ctx.utilizador.pesoKg).toBe(72.5);
  });

  it('só contas com palavra passe têm "temSenha"; alterar a palavra passe passa pelo contexto', async () => {
    const conta = await entrar();
    expect(ctx.temSenha).toBe(true);
    await agir(() => ctx.alterarSenha({ senhaActual: conta.senha, novaSenha: 'NovaSenha456' }));
    expect(conta.senha).toBe('NovaSenha456');
  });

  it('eliminar a conta apaga também os dispositivos e as fotos', async () => {
    const conta = await entrar();
    fb.estado.ficheiros.set(`avatares/${conta.uid}/avatar_1730000000000.jpg`, {});
    await agir(() => ctx.eliminarConta({ senha: conta.senha }));
    await tick();
    expect(dispositivosDe(conta.uid)).toHaveLength(0);
    expect(fb.estado.ficheiros.size).toBe(0);
    expect(perfilDe(conta.uid)).toBeUndefined();
  });
});
