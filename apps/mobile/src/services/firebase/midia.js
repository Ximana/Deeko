import { chamavel } from './inicializacao';
import { codigoDoErro, criarErro } from './erros';
import { comLimite } from './limite';

/**
 * Ficheiros multimédia no CLOUDINARY (substitui o Firebase Storage). Ponto ÚNICO de envio/remoção de imagens e vídeos.
 *
 * A app NUNCA tem o segredo do Cloudinary. Cada envio faz 3 passos:
 *   1. `assinarUploadMidia`    (Function)  o servidor confere se podes enviar isto e dá uma assinatura de uso único
 *   2. POST ao Cloudinary      (directo)   o ficheiro vai do telemóvel para o Cloudinary (não passa pelas Functions)
 *   3. `confirmarUploadMidia`  (Function)  o servidor confere tamanho/formato reais e devolve o URL e o caminho canónicos
 *
 * `tipo` (as regras de cada um estão em firebase/functions/cloudinary/modelo.js):
 *   AVATAR · PUBLICACAO · MATANGA_CAPA · EVENTO_BANNER · COMPROVATIVO (privado: nunca tem URL)
 */
export const TIPO_MIDIA = {
  AVATAR: 'AVATAR',
  PUBLICACAO: 'PUBLICACAO',
  MATANGA_CAPA: 'MATANGA_CAPA',
  EVENTO_BANNER: 'EVENTO_BANNER',
  COMPROVATIVO: 'COMPROVATIVO',
};

const CODIGOS_DO_SERVIDOR = [
  'functions/failed-precondition', 'functions/not-found', 'functions/permission-denied', 'functions/invalid-argument',
  'functions/resource-exhausted',
];
const LIMITE_PASSO_SERVIDOR_MS = 20000;

async function chamar(nome, dados) {
  try {
    const r = await chamavel(nome)(dados);
    return r.data;
  } catch (erro) {
    // O servidor explica o motivo em português (ex.: «Este pagamento já não aceita comprovativos.»).
    if (CODIGOS_DO_SERVIDOR.includes(codigoDoErro(erro)) && erro.message && !/^(UNAVAILABLE|unavailable)/.test(erro.message)) {
      throw criarErro('app/servidor', erro.message);
    }
    throw erro;
  }
}

/** Envia o ficheiro para o Cloudinary com os campos assinados. Cancela (`AbortController`) se passar o tempo. */
async function enviarAoCloudinary({ urlEnvio, campos }, { uri, contentType, nome }, limiteMs) {
  const form = new FormData();
  Object.entries(campos).forEach(([chave, valor]) => form.append(chave, String(valor)));
  // O `file` tem de ser o último campo. Não se define Content-Type: o fetch acrescenta o `boundary`.
  form.append('file', { uri, type: contentType, name: nome });

  const controlador = new AbortController();
  let resposta;
  try {
    resposta = await comLimite(fetch(urlEnvio, { method: 'POST', body: form, signal: controlador.signal }), limiteMs, () => controlador.abort());
  } catch (erro) {
    if (codigoDoErro(erro) === 'firestore/unavailable') throw erro; // tempo esgotado: «Sem ligação ao servidor»
    if (erro?.name === 'AbortError') throw criarErro('midia/cancelado');
    throw criarErro('firestore/unavailable'); // falha de rede
  }
  if (!resposta.ok) {
    let detalhe = '';
    try {
      detalhe = (await resposta.json())?.error?.message ?? '';
    } catch {
      // resposta sem JSON
    }
    if (resposta.status === 413 || /too large|file size/i.test(detalhe)) throw criarErro('midia/grande');
    if (resposta.status === 401 || resposta.status === 403) throw criarErro('midia/permissao');
    throw criarErro('midia/envio-falhou');
  }
  return resposta.json().catch(() => ({}));
}

/**
 * Envia UM ficheiro e devolve o que o servidor confirmou:
 *   { caminho, url|null, tipo: 'imagem'|'video'|'documento', bytes, formato, contentType, largura, altura, duracaoSeg }
 * `nome` tem de seguir o padrão do tipo (ex.: `avatar_<timestamp>.jpg`). `tamanho` (bytes), se o souberes, evita um envio inútil.
 */
export async function enviarMidia({ tipo, alvoId, nome, uriLocal, contentType, tamanho = null, limiteEnvioMs = 60000 }) {
  const pedido = { tipo, alvoId, nome, ...(tamanho ? { tamanho } : {}) };
  const assinatura = await comLimite(chamar('assinarUploadMidia', pedido), LIMITE_PASSO_SERVIDOR_MS);
  await enviarAoCloudinary(assinatura, { uri: uriLocal, contentType, nome }, limiteEnvioMs);
  return comLimite(chamar('confirmarUploadMidia', { tipo, alvoId, nome }), LIMITE_PASSO_SERVIDOR_MS);
}

/** Apaga um ficheiro (melhor esforço quando quem chama já não precisa do resultado: use `.catch`). */
export const apagarMidia = ({ tipo, alvoId, nome }) => chamar('apagarMidia', { tipo, alvoId, nome });

/** Apaga as fotos de perfil do utilizador, excepto `manter` (caminho). Sem `manter`, apaga todas. */
export const apagarAvataresNoServidor = (uid, manter = null) => chamar('apagarMidia', { tipo: TIPO_MIDIA.AVATAR, alvoId: uid, ...(manter ? { manter } : {}) });

/**
 * Caminho lógico do ficheiro (`matangas/x/capa_1.jpg`) a partir do URL de entrega do Cloudinary:
 *   https://res.cloudinary.com/<cloud>/image/upload/[transformações/][v123/]matangas/x/capa_1.jpg
 */
export const caminhoDoUrl = url => {
  const m = /^https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload\/(.+)$/.exec(String(url ?? '').split('?')[0]);
  if (!m) return null;
  const segmentos = m[1].split('/');
  // Salta as transformações (`w_200,h_200,c_fill`, `f_auto`...) e a versão (`v1700000000`).
  while (segmentos.length > 1 && (/^v[0-9]+$/.test(segmentos[0]) || /^[a-z]{1,3}_[^/]*$/.test(segmentos[0]) || segmentos[0].includes(','))) segmentos.shift();
  try {
    return decodeURIComponent(segmentos.join('/'));
  } catch {
    return null;
  }
};

/**
 * URL optimizado para MOSTRAR (menos dados móveis): formato e qualidade automáticos e, opcionalmente, largura máxima.
 * Só mexe em URLs de imagem/vídeo do Cloudinary; qualquer outro URL volta igual. NÃO se guarda no Firestore: o que se guarda é o canónico.
 */
export function urlOptimizado(url, { largura = null } = {}) {
  const m = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload\/)(.+)$/.exec(String(url ?? ''));
  if (!m || m[2].split('/')[0].includes('f_auto')) return url; // não é do Cloudinary, ou já está optimizado
  const transf = ['f_auto', 'q_auto', ...(largura ? [`w_${Math.round(largura)}`, 'c_limit'] : [])].join(',');
  return `${m[1]}${transf}/${m[2]}`;
}
