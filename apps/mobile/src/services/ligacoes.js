import { Linking } from 'react-native';
import { interpretarLigacao, guardarConvitePendente } from '../utils/ligacoes';
import { abrirDestino } from '../utils/notificacoesLigacao';

/**
 * Deep links (Fase 14, D10): liga o `Linking` do sistema (Universal Links, App Links e `deeko://`) à navegação.
 *
 *   convite      guarda o código (o registo preenche-o) e, com sessão, abre «Convidar amigos» (onde se pode aplicar o código nos
 *                primeiros dias da conta);
 *   publicação   abre-a (com a app fechada ou sem sessão fica pendente e abre depois do login: o mesmo mecanismo das notificações).
 *
 * Devolve a função que desliga o ouvinte. `estaAutenticado` evita abrir ecrãs da área privada sem sessão.
 */
export function iniciarLigacoes({ dominios, estaAutenticado = () => false, aoReceberConvite = null }) {
  const tratar = async url => {
    const ligacao = interpretarLigacao(url, dominios);
    if (!ligacao) {return;}
    if (ligacao.tipo === 'convite') {
      await guardarConvitePendente(ligacao.codigo);
      aoReceberConvite?.(ligacao.codigo);
      if (estaAutenticado()) {abrirDestino({ ecra: 'CONVIDAR_AMIGOS' });}
      return;
    }
    abrirDestino({ ecra: 'PUBLICACAO', params: { publicacaoId: ligacao.id } });
  };

  // Link que abriu a app (arranque a frio) e links recebidos com a app já aberta.
  Linking.getInitialURL().then(url => { if (url) {tratar(url);} }).catch(() => {});
  const subscricao = Linking.addEventListener('url', ({ url }) => { tratar(url); });
  return () => subscricao?.remove?.();
}

export default { iniciarLigacoes };
