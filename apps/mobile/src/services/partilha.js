import { obterPublicacao } from './firebase/social';
import { dominioLinks } from './firebase/inicializacao';
import { ligacaoPublicacao } from '../utils/convites';

/**
 * Partilha com pré-visualização (Fase 14). O link de uma actividade/publicação só se junta à mensagem se a publicação for PÚBLICA:
 * a página do link (functions/partilha) só mostra o cartão de publicações públicas, por isso um link de uma actividade só para
 * amigos ou ainda não publicada seria um cartão vazio. O id da publicação de uma actividade é o id da própria actividade.
 *
 * @returns {Promise<string|null>} o link, ou `null` (partilha-se só o texto)
 */
export async function ligacaoDePartilha({ publicacaoId, uid }) {
  if (!publicacaoId || !uid) {return null;}
  try {
    const r = await obterPublicacao(publicacaoId, uid);
    return r?.publicacao?.visibilidade === 'PUBLICA' ? ligacaoPublicacao(dominioLinks(), publicacaoId) : null;
  } catch {
    return null; // sem rede ou sem permissão: partilha-se o texto
  }
}

export default { ligacaoDePartilha };
