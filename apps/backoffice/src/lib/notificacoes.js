/**
 * Comunicados (Fase 8) - sem dependências, para testar. Espelha functions/notificacoes/catalogo.js (tipos, destinos, limites)
 * e a validação de functions/notificacoes/comunicados.js: o servidor volta a validar tudo; aqui é só para o formulário
 * dizer logo o que está mal.
 */
export const TIPOS_COMUNICADO = {
  COMUNICADO: 'Comunicado geral',
  BENEFICIO: 'Novos benefícios',
};
export const AJUDA_TIPO = {
  COMUNICADO: 'Chega a toda a gente (o push só a quem não o desligou nas definições do telemóvel/app).',
  BENEFICIO: 'Só a quem tem “Novos benefícios” ligado nas preferências.',
};
export const PUBLICOS_COMUNICADO = { TODOS: 'Todos os utilizadores', UTILIZADOR: 'Um utilizador' };
/** Destinos ao tocar: lista fechada (nunca texto livre). `''` = o destino por omissão do tipo. */
export const ECRAS_COMUNICADO = {
  '': 'Por omissão (Comunicado: notificações · Benefícios: Fezada)',
  INICIO: 'Início',
  FEZADA: 'Fezada',
  CONQUISTAS: 'Conquistas',
  NOTIFICACOES: 'Lista de notificações',
};
export const LIMITES_COMUNICADO = { TITULO: 60, MENSAGEM: 160, MIN: 3 };
export const ESTADOS_COMUNICADO = {
  A_ENVIAR: { rotulo: 'A enviar', tom: 'aviso' },
  CONCLUIDO: { rotulo: 'Enviado', tom: 'ok' },
  FALHOU: { rotulo: 'Falhou', tom: 'perigo' },
};

export const COMUNICADO_VAZIO = { tipo: 'COMUNICADO', publico: 'TODOS', uid: '', titulo: '', mensagem: '', ecra: '' };

const limpar = v => String(v ?? '').replace(/\s+/g, ' ').trim();

/** { campo: 'mensagem de erro' } - vazio se o formulário está válido. */
export function validarComunicado(f) {
  const erros = {};
  if (!TIPOS_COMUNICADO[f.tipo]) erros.tipo = 'Escolhe o tipo.';
  if (!PUBLICOS_COMUNICADO[f.publico]) erros.publico = 'Escolhe o público.';
  if (f.publico === 'UTILIZADOR' && (!limpar(f.uid) || limpar(f.uid).includes('/'))) erros.uid = 'Indica o UID do utilizador (vê-o na ficha em Utilizadores).';
  const titulo = limpar(f.titulo);
  if (titulo.length < LIMITES_COMUNICADO.MIN) erros.titulo = `Mínimo ${LIMITES_COMUNICADO.MIN} caracteres.`;
  else if (titulo.length > LIMITES_COMUNICADO.TITULO) erros.titulo = `Máximo ${LIMITES_COMUNICADO.TITULO} caracteres.`;
  const mensagem = limpar(f.mensagem);
  if (mensagem.length < LIMITES_COMUNICADO.MIN) erros.mensagem = `Mínimo ${LIMITES_COMUNICADO.MIN} caracteres.`;
  else if (mensagem.length > LIMITES_COMUNICADO.MENSAGEM) erros.mensagem = `Máximo ${LIMITES_COMUNICADO.MENSAGEM} caracteres.`;
  if (f.ecra && !ECRAS_COMUNICADO[f.ecra]) erros.ecra = 'Destino inválido.';
  return erros;
}

/** Pedido para a Function `adminEnviarComunicado` (sem o motivo, que o diálogo acrescenta). */
export function paraPedido(f) {
  return {
    tipo: f.tipo,
    publico: f.publico,
    uid: f.publico === 'UTILIZADOR' ? limpar(f.uid) : null,
    titulo: limpar(f.titulo),
    mensagem: limpar(f.mensagem),
    ecra: f.ecra || null,
  };
}

/** "47 de 50" - a quantos chegou (a lista na app) e quantos dispositivos receberam o push. */
export function resumoAlcance(c) {
  const criadas = c?.criadas ?? 0;
  const destinatarios = c?.destinatarios ?? 0;
  return { criadas, destinatarios, desligadas: c?.desligadas ?? 0, pushEnviados: c?.pushEnviados ?? 0, pushFalhas: c?.pushFalhas ?? 0 };
}
