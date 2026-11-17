import { marca } from '../theme/marca.gerada';

/**
 * Convites e partilha (Fase 14) - regras do lado da app. O servidor (functions/convites) manda: aqui só se normaliza o que a pessoa
 * escreve, se montam as mensagens de partilha e se traduzem os estados para texto.
 */

// Mesmo alfabeto do servidor (functions/convites/modelo.js): sem 0, O, 1, I.
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TAMANHO = 6;
const PREFIXO = marca.negocio.codigoPrefixo; // packages/marca/marca.json

/** «deeko-8f3k2a», «DEEKO 8F3K2A», «8f3k2a» -> `8F3K2A`; algo inválido -> `null`. */
export function normalizarCodigoConvite(bruto) {
  if (typeof bruto !== 'string' || bruto.length > 40) {return null;}
  let t = bruto.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (t.length === TAMANHO + PREFIXO.length && t.startsWith(PREFIXO)) {t = t.slice(PREFIXO.length);}
  if (t.length !== TAMANHO) {return null;}
  return [...t].every(c => ALFABETO.includes(c)) ? t : null;
}

/** `8F3K2A` -> `DEEKO-8F3K2A`. */
export const codigoVisivel = codigo => `${PREFIXO}-${codigo}`;

/** Formata o que se escreve enquanto se escreve: maiúsculas, só letras/números/hífen, até `DEEKO-XXXXXX`. */
export const formatarEntradaCodigo = texto => String(texto ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);

/** O texto parece um código de convite (para o botão «Colar» aceitar só isso da área de transferência)? */
export const pareceCodigoConvite = texto => normalizarCodigoConvite(String(texto ?? '').trim()) !== null && String(texto).trim().length <= 14;

/** Mensagem do botão «Partilhar» do convite. O link leva o código e mostra a pré-visualização (Open Graph). */
export function mensagemConvite({ codigoVisivel: cod, ligacao, pontosConvidado = 0 }) {
  const bonus = pontosConvidado > 0 ? ` Ganhas ${pontosConvidado} pontos de boas-vindas quando fizeres a tua primeira actividade.` : '';
  return `Anda mexer-te comigo na Deeko! Usa o meu código ${cod} ao criar a conta.${bonus}\n${ligacao}`;
}

/** Link de uma publicação PÚBLICA (a página mostra a pré-visualização; a app abre-a se estiver instalada). */
export const ligacaoPublicacao = (dominio, id) => `https://${dominio}/p/${encodeURIComponent(id)}`;

/** Texto de partilha de uma actividade/publicação pública com o link. */
export function mensagemPartilhaPublicacao({ resumo, ligacao }) {
  return `${resumo}\n${ligacao}`;
}

export const ROTULO_ESTADO_INDICACAO = {
  PENDENTE: 'À espera da 1.ª actividade',
  RECOMPENSADA: 'Recompensa recebida',
  REVISAO: 'Em verificação',
  RECUSADA: 'Sem recompensa',
  EXPIRADA: 'Expirou',
};

export const TOM_ESTADO_INDICACAO = {
  PENDENTE: 'neutral',
  RECOMPENSADA: 'primary',
  REVISAO: 'neutral',
  RECUSADA: 'neutral',
  EXPIRADA: 'neutral',
};

export default { normalizarCodigoConvite, codigoVisivel, mensagemConvite, ligacaoPublicacao };
