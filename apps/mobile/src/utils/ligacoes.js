import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizarCodigoConvite } from './convites';

/**
 * Deep links (Fase 14, D10). Dois tipos de endereço chegam à app:
 *   https://<dominio>/convite/<CODIGO>   Universal Link / App Link (a app abre sem passar pelo navegador)
 *   https://<dominio>/p/<ID>             publicação ou actividade partilhada
 *   deeko://convite/<CODIGO>            esquema próprio (botão «Abrir na app» da página de partilha)
 *   deeko://p/<ID>
 * Nada aqui navega: `interpretarLigacao` só diz O QUE é; quem navega é `usarLigacoes` (navigation/) com o que já existe para as
 * notificações (`abrirDestino`).
 *
 * SEM deep link diferido: se a app não estava instalada, o código não sobrevive à instalação por si. A página de partilha mostra-o com
 * «Copiar código» e o registo oferece «Colar». Um código recebido com a app já instalada fica guardado (`guardarConvitePendente`) até ao
 * registo.
 */

const ID_PUBLICACAO = /^[A-Za-z0-9_-]{6,120}$/;

/**
 * @param {string} url
 * @param {string[]} dominios  anfitriões https aceites (o do ambiente); o esquema `deeko://` é sempre aceite
 * @returns {{ tipo: 'convite', codigo: string } | { tipo: 'publicacao', id: string } | null}
 */
export function interpretarLigacao(url, dominios = []) {
  if (typeof url !== 'string' || url.length > 2048) {return null;}
  let caminho = null;
  const https = /^https:\/\/([^/?#:]+)(?::\d+)?([^?#]*)/i.exec(url);
  if (https) {
    if (!dominios.map(d => d.toLowerCase()).includes(https[1].toLowerCase())) {return null;}
    caminho = https[2];
  } else {
    const proprio = /^deeko:\/\/([^?#]*)/i.exec(url);
    if (!proprio) {return null;}
    caminho = `/${proprio[1]}`;
  }
  const partes = caminho.split('/').filter(Boolean).map(p => {
    try { return decodeURIComponent(p); } catch { return ''; }
  });
  if (partes.length !== 2) {return null;}
  const [rota, valor] = partes;
  if (rota === 'convite') {
    const codigo = normalizarCodigoConvite(valor);
    return codigo ? { tipo: 'convite', codigo } : null;
  }
  if (rota === 'p' && ID_PUBLICACAO.test(valor)) {return { tipo: 'publicacao', id: valor };}
  return null;
}

// ---------------------------------------------------------------------------------------- convite pendente
const CHAVE_CONVITE = '@deeko/convitePendente';
const VALIDADE_CONVITE_MS = 14 * 24 * 3600 * 1000;

/** Guarda o código de um link aberto antes de haver conta (o registo preenche-o sozinho). */
export async function guardarConvitePendente(codigo, agora = Date.now()) {
  const limpo = normalizarCodigoConvite(codigo);
  if (!limpo) {return false;}
  try {
    await AsyncStorage.setItem(CHAVE_CONVITE, JSON.stringify({ codigo: limpo, em: agora }));
    return true;
  } catch {
    return false;
  }
}

/** O código guardado, se ainda for recente. */
export async function lerConvitePendente(agora = Date.now()) {
  try {
    const bruto = await AsyncStorage.getItem(CHAVE_CONVITE);
    if (!bruto) {return null;}
    const { codigo, em } = JSON.parse(bruto);
    if (!normalizarCodigoConvite(codigo) || !Number.isFinite(em) || agora - em > VALIDADE_CONVITE_MS) {
      await AsyncStorage.removeItem(CHAVE_CONVITE);
      return null;
    }
    return normalizarCodigoConvite(codigo);
  } catch {
    return null;
  }
}

export async function limparConvitePendente() {
  try {
    await AsyncStorage.removeItem(CHAVE_CONVITE);
  } catch {
    // sem armazenamento: o código só dura esta sessão
  }
}

export default { interpretarLigacao, guardarConvitePendente, lerConvitePendente, limparConvitePendente };
