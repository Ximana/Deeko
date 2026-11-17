import { chamarServidor } from './chamadas';
import { comLimite } from './limite';

/**
 * Convites com código (Fase 14) - substitui o antigo `/convites` REST. Tudo passa por Functions (functions/convites): a app nunca
 * escreve convites nem pontos. A recompensa só é paga quando o convidado faz a 1.ª actividade válida.
 */
export const LIMITE_CONVITES_MS = 15000;

/**
 * O meu convite: código, link, regras da recompensa, as minhas indicações e se ainda posso usar o código de alguém.
 * @returns {Promise<{ activo: boolean, codigo: string, codigoVisivel: string, ligacao: string, pontosConvidante: number, pontosConvidado: number,
 *   distanciaMinimaKm: number, janelaRecompensaDias: number, maxRecompensas: number, podeUsarCodigo: boolean,
 *   indicadoPor: ({ nome: string|null, estado: string }|null), resumo: object, indicacoes: object[] }>}
 */
export const obterConvite = () => comLimite(chamarServidor('obterConvite', {}), LIMITE_CONVITES_MS);

/** Aplica o código de quem me convidou (no registo ou nos primeiros dias, antes da 1.ª actividade). */
export const aplicarCodigoConvite = codigo => comLimite(chamarServidor('aplicarCodigoConvite', { codigo }), LIMITE_CONVITES_MS);
