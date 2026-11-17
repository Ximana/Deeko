/**
 * Tradução dos erros do Firebase para mensagens em português (a app nunca
 * deve mostrar "auth/invalid-credential" ao utilizador).
 *
 * Os erros chegam de 3 sítios, todos com a propriedade `code`:
 *   - Auth:       'auth/...'
 *   - Firestore:  'firestore/permission-denied', 'firestore/unavailable'...
 *   - Functions:  'functions/not-found', 'functions/resource-exhausted'...
 * mais os nossos próprios, criados com `criarErro` ('app/...').
 */

const CREDENCIAIS_INVALIDAS = 'Email ou palavra passe incorrectos.';

const MENSAGENS = {
  // --- Auth: início de sessão / registo
  'auth/invalid-email': 'Email inválido.',
  'auth/user-disabled': 'Esta conta foi desactivada. Contacta o suporte.',
  'auth/user-not-found': CREDENCIAIS_INVALIDAS,
  'auth/wrong-password': CREDENCIAIS_INVALIDAS,
  'auth/invalid-credential': CREDENCIAIS_INVALIDAS,
  'auth/invalid-login-credentials': CREDENCIAIS_INVALIDAS,
  'auth/email-already-in-use': 'Já existe uma conta com este email. Entra com ela ou recupera a palavra passe.',
  'auth/weak-password': 'A palavra passe é demasiado fraca. Usa pelo menos 8 caracteres.',
  'auth/account-exists-with-different-credential':
    'Já existe uma conta com este email, criada com outro método. Entra com ela.',
  'auth/credential-already-in-use': 'Estes dados já estão associados a outra conta.',
  'auth/provider-already-linked': 'Esta conta já tem este método de início de sessão.',
  'auth/requires-recent-login': 'Por segurança, confirma de novo a tua identidade.',
  'auth/operation-not-allowed':
    'Este método de início de sessão não está activo. Activa-o na consola do Firebase (Authentication).',

  // --- Auth: SMS
  'auth/invalid-phone-number': 'Número de telemóvel inválido.',
  'auth/missing-phone-number': 'Introduz o número de telemóvel.',
  'auth/invalid-verification-code': 'Código inválido.',
  'auth/missing-verification-code': 'Introduz o código.',
  'auth/code-expired': 'O código expirou. Pede um novo.',
  'auth/session-expired': 'O código expirou. Pede um novo.',
  'auth/quota-exceeded': 'Limite de SMS atingido. Tenta mais tarde ou verifica por email.',
  'auth/captcha-check-failed': 'Não foi possível validar o dispositivo. Tenta novamente.',
  'auth/app-not-authorized':
    'A app não está autorizada a usar o Firebase. Confirma o SHA-1/SHA-256 e o google-services.json.',

  // --- Rede / limites
  'auth/too-many-requests': 'Demasiadas tentativas. Aguarda uns minutos e tenta de novo.',
  'auth/network-request-failed': 'Sem ligação à internet. Verifica a rede e tenta de novo.',
  'firestore/unavailable': 'Sem ligação ao servidor. Verifica a internet e tenta de novo.',
  'functions/unavailable': 'Sem ligação ao servidor. Verifica a internet e tenta de novo.',
  'functions/deadline-exceeded': 'O servidor demorou demasiado a responder. Tenta de novo.',

  // --- Firestore
  'firestore/permission-denied': 'Sem permissão para guardar estes dados.',

  // --- Storage (foto de perfil)
  'storage/unauthorized': 'Sem permissão para enviar esta foto. Confirma que é uma imagem até 2 MB.',
  'storage/canceled': 'O envio da foto foi cancelado.',
  'storage/retry-limit-exceeded': 'Sem ligação ao servidor. Verifica a internet e tenta de novo.',
  'storage/quota-exceeded': 'O armazenamento está temporariamente indisponível. Tenta mais tarde.',
  'storage/object-not-found': 'A foto já não existe.',
  'storage/unknown': 'Não foi possível enviar a foto. Tenta novamente.',

  // --- Functions (verificação de email)
  'functions/invalid-argument': 'Dados inválidos.',
  'functions/resource-exhausted': 'Demasiados pedidos. Aguarda um pouco antes de tentar de novo.',
  'functions/failed-precondition': 'Código inválido ou expirado.',
  'functions/not-found': 'Serviço de verificação indisponível de momento.',
  'functions/internal': 'Erro no servidor. Tenta novamente daqui a pouco.',

  // --- Google Sign-In
  SIGN_IN_CANCELLED: null, // cancelar não é um erro - ver `foiCancelado`
  PLAY_SERVICES_NOT_AVAILABLE: 'Os Serviços Google Play não estão disponíveis neste telemóvel.',
  IN_PROGRESS: 'Já há um início de sessão em curso.',

  // --- Sign in with Apple (códigos do ASAuthorizationError)
  1000: 'Não foi possível entrar com a Apple. Confirma que tens sessão iniciada com o teu Apple ID nas Definições do telemóvel.',
  1002: 'A Apple devolveu uma resposta inválida. Tenta novamente.',
  1003: 'A Apple não conseguiu tratar o pedido. Tenta novamente.',
  1004: 'Não foi possível entrar com a Apple. Tenta novamente.',

  // --- Nossos
  'app/apple-indisponivel': 'O início de sessão com a Apple precisa do iOS 13 ou superior.',
  'app/apple-sem-token': 'Não foi possível obter os dados da conta Apple. Tenta novamente.',
  'app/nif-ja-registado': 'Este NIF já está associado a outra conta.',
  'app/contacto-ja-registado': 'Este contacto já está associado a outra conta.',
  'app/verificacao-expirada': 'A verificação do contacto expirou. Confirma-o novamente.',
  'app/google-sem-token': 'Não foi possível obter os dados da conta Google. Tenta novamente.',
  'app/sem-sessao': 'A sessão terminou. Entra novamente.',
  'app/sem-senha': 'Esta conta não tem palavra passe.',
  'app/senha-actual-incorrecta': 'A palavra passe actual está incorrecta.',
  'app/campo-nao-editavel': 'Este dado não pode ser alterado.',
  'app/foto-permissao':
    'A app não tem permissão para aceder à câmara ou às fotos. Activa-a nas definições do telemóvel.',
  'app/foto-invalida': 'Não foi possível usar esta foto. Escolhe outra.',
  'app/foto-grande': 'A foto é demasiado grande. Escolhe outra.',
};

// Passo do registo onde o utilizador deve corrigir o problema (ver EcraRegisto).
const PASSO_POR_CODIGO = {
  'auth/email-already-in-use': 'email',
  'auth/invalid-email': 'email',
  'auth/weak-password': 'senha',
  'auth/credential-already-in-use': 'contacto',
  'functions/failed-precondition': 'verificacao',
  'app/nif-ja-registado': 'nif',
  'app/contacto-ja-registado': 'contacto',
  'app/verificacao-expirada': 'verificacao',
};

const MENSAGEM_GENERICA = 'Ocorreu um erro inesperado. Tenta novamente.';

/** Cria um erro nosso, com `code` (para `descreverErro`) e, se fizer sentido, o passo a corrigir. */
export function criarErro(codigo, mensagem) {
  const erro = new Error(mensagem ?? MENSAGENS[codigo] ?? codigo);
  erro.code = codigo;
  return erro;
}

export const codigoDoErro = erro => erro?.code ?? erro?.userInfo?.code ?? null;

/** O utilizador fechou o selector de conta Google (não deve mostrar alerta). */
export const foiCancelado = erro => {
  const codigo = codigoDoErro(erro);
  // '1001' = o utilizador fechou a folha de Sign in with Apple.
  return codigo === 'SIGN_IN_CANCELLED' || codigo === '12501' || codigo === '1001' || codigo === 'auth/cancelled-popup-request';
};

/**
 * Converte qualquer erro numa estrutura pronta para a UI:
 *   { codigo, mensagem, passo }
 * `passo` (opcional) = passo do registo onde o utilizador pode corrigir o erro.
 */
export function descreverErro(erro) {
  const codigo = codigoDoErro(erro);
  // 'app/servidor': o servidor já explicou o motivo em português (ex.: "Este desafio já terminou.").
  const mensagem = (codigo && MENSAGENS[codigo]) || (codigo === 'app/servidor' && erro?.message) || MENSAGEM_GENERICA;
  return { codigo, mensagem, passo: PASSO_POR_CODIGO[codigo] ?? null };
}

export default { criarErro, descreverErro, foiCancelado, codigoDoErro };
