import { Platform } from 'react-native';
// A revogação de tokens da Apple só existe na API "clássica" do RNFB: a modular
// (`revokeAccessToken`) lança "only supported on Web" na versão 22.4.0.
import authClassico, {
  AppleAuthProvider,
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getIdTokenResult,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut,
  unlink,
  updatePassword,
  updateProfile,
} from '@react-native-firebase/auth';
import { appleAuth } from '@invertase/react-native-apple-authentication';
import { GoogleSignin, isCancelledResponse } from '@react-native-google-signin/google-signin';
import { autenticacao } from './inicializacao';
import { registarErro } from './telemetria';
import { criarErro, codigoDoErro } from './erros';
import { criarPerfil, eliminarPerfil } from './perfil';
import { eliminarDispositivos } from './dispositivos';
import { apagarAvatares } from './armazenamento';
import { marcarEmailVerificado } from './verificacao';

export const observarSessao = aoMudar => onAuthStateChanged(autenticacao(), aoMudar);
export const utilizadorFirebase = () => autenticacao().currentUser;

export const provedoresDe = user => (user?.providerData ?? []).map(p => p.providerId);

const normalizarEmail = email => String(email ?? '').trim().toLowerCase();

// ---------------------------------------------------------------------------
// Início / fim de sessão
// ---------------------------------------------------------------------------

export async function entrarComEmail(email, senha) {
  const { user } = await signInWithEmailAndPassword(autenticacao(), normalizarEmail(email), senha);
  return user;
}

/**
 * Login/registo com Google. O Firebase cria a conta se for a primeira vez;
 * se ainda não houver perfil no Firestore, o contexto encaminha o utilizador
 * para completar o registo (ver ContextoAutenticacao).
 * Devolve `{ cancelado: true }` se o utilizador fechar o selector de contas.
 */
export async function entrarComGoogle() {
  const idToken = await obterIdTokenGoogle();
  if (!idToken) return { cancelado: true };
  const { user } = await signInWithCredential(autenticacao(), GoogleAuthProvider.credential(idToken));
  return { cancelado: false, user };
}

async function obterIdTokenGoogle() {
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const resposta = await GoogleSignin.signIn();
  if (isCancelledResponse(resposta)) return null;
  const idToken = resposta.data?.idToken;
  if (!idToken) throw criarErro('app/google-sem-token');
  return idToken;
}

// ---------------------------------------------------------------------------
// Sign in with Apple (só iOS 13+)
// ---------------------------------------------------------------------------

/** Sign in with Apple só está disponível em iOS 13+ (a Apple exige-o se a app oferece Google). */
export const loginAppleDisponivel = () => Platform.OS === 'ios' && appleAuth.isSupported === true;

/** "João Pedro Silva" a partir dos campos que a Apple devolve (só na 1.ª autorização). */
export function nomeDaApple(fullName) {
  if (!fullName) return '';
  return [fullName.givenName, fullName.middleName, fullName.familyName]
    .map(parte => (parte ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

/**
 * Abre a folha nativa da Apple e devolve a credencial para o Firebase, ou `null` se o
 * utilizador a fechar. O `nonce` é gerado (e enviado com SHA-256) pela biblioteca nativa; o Firebase
 * valida-o contra o token, o que impede reutilizar um token roubado.
 */
async function pedirCredencialApple() {
  if (!loginAppleDisponivel()) throw criarErro('app/apple-indisponivel');

  let resposta;
  try {
    resposta = await appleAuth.performRequest({
      requestedOperation: appleAuth.Operation.LOGIN,
      requestedScopes: [appleAuth.Scope.FULL_NAME, appleAuth.Scope.EMAIL],
    });
  } catch (erro) {
    if (codigoDoErro(erro) === appleAuth.Error.CANCELED) return null;
    throw erro;
  }
  if (!resposta?.identityToken) throw criarErro('app/apple-sem-token');

  return { credencial: AppleAuthProvider.credential(resposta.identityToken, resposta.nonce), resposta };
}

/**
 * Login/registo com a Apple. Como no Google, o Firebase cria a conta na 1.ª vez e o contexto
 * encaminha para completar o registo se ainda não houver perfil.
 *
 * ⚠️ A Apple só envia o NOME na primeira autorização (e o email pode ser um endereço de reencaminhamento
 * `…@privaterelay.appleid.com`, que é válido). Por isso guardamo-lo já no Firebase (displayName) e devolvemo-lo.
 * Devolve `{ cancelado: true }` se o utilizador fechar a folha.
 */
export async function entrarComApple() {
  const pedido = await pedirCredencialApple();
  if (!pedido) return { cancelado: true };

  const { user } = await signInWithCredential(autenticacao(), pedido.credencial);
  const nome = nomeDaApple(pedido.resposta.fullName);
  if (nome && !user.displayName) await updateProfile(user, { displayName: nome }).catch(() => {});
  return { cancelado: false, user, nome };
}

/**
 * Termina a sessão se o utilizador revogar a app nas definições do Apple ID
 * (Definições › Apple ID › Início de sessão com Apple). A Apple exige que a app reaja a isto.
 * Verifica já o estado e escuta revogações futuras. Devolve a função que cancela a escuta.
 */
export function observarRevogacaoApple(user, aoRevogar) {
  const apple = (user?.providerData ?? []).find(p => p.providerId === 'apple.com');
  if (!apple?.uid || !loginAppleDisponivel()) return () => {};

  let activo = true;
  const revogada = () => activo && aoRevogar();

  appleAuth
    .getCredentialStateForUser(apple.uid)
    .then(estado => {
      if (estado === appleAuth.State.REVOKED || estado === appleAuth.State.NOT_FOUND) revogada();
    })
    .catch(() => {});

  let cancelar = () => {};
  try {
    cancelar = appleAuth.onCredentialRevoked(revogada) ?? cancelar;
  } catch {
    // sem emissor nativo: ficamos só com a verificação inicial
  }
  return () => {
    activo = false;
    cancelar();
  };
}

export async function terminarSessao() {
  await signOut(autenticacao());
  // Sem isto, o Android lembra-se da última conta Google e não deixa escolher outra.
  await GoogleSignin.signOut().catch(() => {});
}

export const recuperarSenha = email => sendPasswordResetEmail(autenticacao(), normalizarEmail(email));

// ---------------------------------------------------------------------------
// Registo com email + palavra passe
// ---------------------------------------------------------------------------

/**
 * Cria a conta de email/palavra passe.
 *
 * Se o contacto foi verificado por SMS, o utilizador de telefone já existe: em
 * vez de criar outro, juntamos-lhe o email/palavra passe (assim o número fica
 * verificado nesta conta). Idempotente: se um registo anterior falhou a meio,
 * retira o método antigo e junta o novo.
 */
async function criarContaEmail({ email, senha, canalVerificado }) {
  const auth = autenticacao();
  const actual = auth.currentUser;

  if (canalVerificado === 'SMS' && provedoresDe(actual).includes('phone')) {
    try {
      if (provedoresDe(actual).includes('password')) await unlink(actual, 'password');
      await linkWithCredential(actual, EmailAuthProvider.credential(email, senha));
    } catch (erro) {
      // Passou demasiado tempo desde o SMS: o Firebase exige um login recente.
      if (codigoDoErro(erro) === 'auth/requires-recent-login') throw criarErro('app/verificacao-expirada');
      throw erro;
    }
    return { user: actual, criadaAgora: false };
  }

  const { user } = await createUserWithEmailAndPassword(auth, email, senha);
  return { user, criadaAgora: true };
}

/** `dados`: o que o onboarding recolheu (nome, nif, email, contacto, senha, ...). */
export async function registarConta({ dados, canalVerificado = null }) {
  const email = normalizarEmail(dados.email);
  const { user, criadaAgora } = await criarContaEmail({ email, senha: dados.senha, canalVerificado });

  let emailVerificado = false;
  try {
    if (canalVerificado === 'EMAIL') await marcarEmailVerificado();
    // Força um token novo: as regras do Firestore validam `emailVerificado` e
    // `contactoVerificado` contra as claims do token.
    const { claims } = await getIdTokenResult(user, true);
    emailVerificado = claims.email_verified === true;
    await criarPerfil({
      uid: user.uid,
      email,
      dados,
      metodo: 'email',
      emailVerificado,
      contactoVerificado: !!claims.phone_number,
    });
  } catch (erro) {
    // Conta acabada de criar sem perfil: apaga-a para o email poder ser reutilizado.
    if (criadaAgora) await deleteUser(user).catch(() => {});
    throw erro;
  }

  // Quando o utilizador não verificou o email (SMS ou sem verificação), envia o
  // email de verificação nativo (link). Não bloqueia o registo.
  if (!emailVerificado) sendEmailVerification(user).catch(() => {});
  return user;
}

/** 'google' | 'apple' | 'email' - como a conta foi criada (guardado no perfil). */
export function metodoDeRegisto(user) {
  const provedores = provedoresDe(user);
  if (provedores.includes('google.com')) return 'google';
  if (provedores.includes('apple.com')) return 'apple';
  return 'email';
}

/**
 * Completa o registo de uma conta que já existe no Firebase mas ainda não tem
 * perfil (Google, Apple, ou um registo interrompido a meio).
 */
export async function completarRegisto({ dados }) {
  const user = autenticacao().currentUser;
  if (!user) throw criarErro('app/sem-sessao');

  const { claims } = await getIdTokenResult(user, true);
  await criarPerfil({
    uid: user.uid,
    email: normalizarEmail(user.email),
    avatarUrl: user.photoURL ?? null,
    dados,
    metodo: metodoDeRegisto(user),
    emailVerificado: claims.email_verified === true,
    contactoVerificado: !!claims.phone_number,
  });
  return user;
}

// ---------------------------------------------------------------------------
// Eliminar conta
// ---------------------------------------------------------------------------

/**
 * 'apple' | 'google' | 'senha' | null - o que é preciso para confirmar a identidade.
 * A Apple tem prioridade: contas com Sign in with Apple TÊM de a voltar a pedir ao eliminar, porque só
 * assim se obtém o código necessário para revogar o token (exigência da App Store).
 */
export function metodoReautenticacao() {
  const provedores = provedoresDe(utilizadorFirebase());
  if (provedores.includes('apple.com') && loginAppleDisponivel()) return 'apple';
  if (provedores.includes('google.com')) return 'google';
  if (provedores.includes('password')) return 'senha';
  return null;
}

/**
 * Confirma a identidade com o método da conta (Apple, Google ou palavra passe) - o Firebase exige um
 * login recente para operações sensíveis. Devolve `{ ok, codigoApple? }`; `ok: false` se o utilizador cancelou.
 */
export async function reautenticar(user, senha) {
  const metodo = metodoReautenticacao();

  if (metodo === 'apple') {
    const pedido = await pedirCredencialApple();
    if (!pedido) return { ok: false };
    await reauthenticateWithCredential(user, pedido.credencial);
    return { ok: true, codigoApple: pedido.resposta.authorizationCode ?? null };
  }
  if (metodo === 'google') {
    const idToken = await obterIdTokenGoogle();
    if (!idToken) return { ok: false };
    await reauthenticateWithCredential(user, GoogleAuthProvider.credential(idToken));
    return { ok: true };
  }
  if (!senha) throw criarErro('app/sem-senha');
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(normalizarEmail(user.email), senha));
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Alterar palavra passe
// ---------------------------------------------------------------------------

/** A conta tem início de sessão por palavra passe? (Contas só Google/Apple/SMS não têm o que alterar.) */
export const contaTemSenha = user => provedoresDe(user).includes('password');

/**
 * Altera a palavra passe: confirma a actual (reautenticação) e define a nova.
 * O Firebase invalida os tokens de renovação dos outros dispositivos ao mudar a palavra passe - eles
 * pedem o login de novo quando o token actual expirar (até 1 hora).
 *
 * A confirmação é SEMPRE com a palavra passe (não com Google/Apple, como em `reautenticar`), mesmo que a
 * conta também tenha esses métodos - é a palavra passe que está a ser mudada.
 */
export async function alterarSenha({ senhaActual, novaSenha }) {
  const user = utilizadorFirebase();
  if (!user) throw criarErro('app/sem-sessao');
  if (!contaTemSenha(user) || !senhaActual) throw criarErro('app/sem-senha');

  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(normalizarEmail(user.email), senhaActual));
  } catch (erro) {
    const codigo = codigoDoErro(erro);
    if (codigo === 'auth/wrong-password' || codigo === 'auth/invalid-credential' || codigo === 'auth/invalid-login-credentials') {
      throw criarErro('app/senha-actual-incorrecta');
    }
    throw erro;
  }
  await updatePassword(user, novaSenha);
}

/**
 * Revoga o acesso da app à conta Apple do utilizador (o ligação desaparece de Definições › Apple ID).
 * A App Store exige-o quando se elimina uma conta criada com Sign in with Apple.
 * Precisa de a chave .p8 estar configurada no provedor Apple do Firebase (docs/LOGIN_APPLE.md). Se falhar, NÃO
 * bloqueamos a eliminação (seria pior para o utilizador): regista-se o erro para a equipa ver.
 */
async function revogarTokenApple(codigoAutorizacao) {
  try {
    await authClassico().revokeToken(codigoAutorizacao);
  } catch (erro) {
    registarErro(erro, 'revogar-token-apple');
  }
}

/**
 * Apaga a conta: 1) confirma a identidade (o Firebase exige login recente para
 * apagar), 2) apaga os dados do Firestore e do Storage (enquanto ainda há sessão, senão as
 * regras recusam), 3) apaga o utilizador. Devolve false se o utilizador
 * cancelou a confirmação (Google ou Apple).
 */
export async function eliminarConta({ senha, nif }) {
  const user = utilizadorFirebase();
  if (!user) throw criarErro('app/sem-sessao');

  const confirmacao = await reautenticar(user, senha);
  if (!confirmacao.ok) return false;
  // O código da Apple é de uso único e expira em minutos: revoga-se logo, antes de apagar o resto.
  if (confirmacao.codigoApple) await revogarTokenApple(confirmacao.codigoApple);
  // Dispositivos e fotos primeiro (ainda há sessão; sem ela as regras recusavam). Se falharem não
  // bloqueiam a eliminação: o que sobrar fica inacessível (as regras só o dono lê) e não identifica ninguém.
  await eliminarDispositivos(user.uid).catch(erro => registarErro(erro, 'eliminar-dispositivos'));
  await apagarAvatares(user.uid).catch(erro => registarErro(erro, 'eliminar-avatares'));
  await eliminarPerfil(user.uid, nif);
  await deleteUser(user);
  await GoogleSignin.signOut().catch(() => {});
  return true;
}
