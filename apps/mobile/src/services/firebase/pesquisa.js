import { chamarServidor } from './chamadas';
import { comLimite } from './limite';
import { limparConsulta } from '../../utils/pesquisa';

/**
 * Pesquisa global (Fase 14) - a Function `pesquisar` (functions/pesquisa) devolve só o que ESTA pessoa pode ver: pessoas, publicações
 * públicas, desafios, Matanga, eventos públicos e Fezada. O resto (feed de amigos, as minhas actividades) pesquisa-se no telemóvel
 * (utils/pesquisa.js). Os termos recentes continuam locais (utils/pesquisasRecentes.js).
 */
export const LIMITE_PESQUISA_MS = 12000;

/**
 * @param {{ consulta: string, categoria?: string }} pedido  categoria = TUDO | PESSOAS | PUBLICACOES | DESAFIOS | MATANGAS | EVENTOS | FEZADA
 * @returns {Promise<{ consulta: string, categoria: string, resultados: object[], contagens: object, haMais: boolean }>}
 */
export async function pesquisarGlobal({ consulta, categoria = 'TUDO' }) {
  const r = await comLimite(chamarServidor('pesquisar', { consulta: limparConsulta(consulta), categoria }), LIMITE_PESQUISA_MS);
  return { consulta: r?.consulta ?? '', categoria: r?.categoria ?? categoria, resultados: Array.isArray(r?.resultados) ? r.resultados : [], contagens: r?.contagens ?? {}, haMais: r?.haMais === true };
}
