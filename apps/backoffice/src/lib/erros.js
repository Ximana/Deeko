/** Erros das Cloud Functions -> mensagens para as pessoas (sem dependências: testável). */
const MENSAGENS = {
  unauthenticated: 'A sessão terminou. Entra de novo.',
  'permission-denied': 'Não tens permissão para esta operação.',
  'not-found': 'Não encontrado.',
  'already-exists': 'Já existe.',
  unavailable: 'Sem ligação ao servidor. Tenta de novo.',
  'deadline-exceeded': 'O servidor demorou demasiado. Tenta de novo.',
  'funcoes-desligadas': 'Esta operação precisa do servidor da Deeko, que ainda não está activo neste ambiente.',
  internal: 'Erro no servidor. Tenta de novo; se continuar, avisa a equipa técnica.',
};

export class ErroApi extends Error {
  constructor(codigo, mensagem) {
    super(mensagem);
    this.codigo = codigo;
  }
}

/** `functions/not-found` -> `not-found`; mensagens de validação do servidor passam como estão. */
export function traduzirErro(e) {
  const codigo = String(e?.code ?? '').replace('functions/', '');
  const doServidor = codigo === 'invalid-argument' || codigo === 'failed-precondition';
  const mensagem = doServidor && e?.message ? e.message : MENSAGENS[codigo] ?? e?.message ?? 'Erro desconhecido.';
  return new ErroApi(codigo || 'desconhecido', mensagem);
}
