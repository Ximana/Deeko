import { TIPO_MIDIA, apagarAvataresNoServidor, apagarMidia, enviarMidia } from './midia';
import { codigoDoErro } from './erros';

/**
 * Cloudinary - fotos de perfil.
 *
 *   avatares/{uid}/avatar_<timestamp>.jpg
 *
 * As regras (só o dono escreve, só imagens, até 2 MB, nome controlado) são aplicadas pelo servidor
 * (`assinarUploadMidia`/`confirmarUploadMidia`, ver firebase/functions/cloudinary). Cada foto nova é um ficheiro novo (o URL
 * muda, por isso a cache de imagens nunca mostra a foto antiga) e as anteriores são apagadas depois de a nova estar gravada.
 */

export const TIPO_AVATAR = 'image/jpeg';
export const TAMANHO_MAXIMO_AVATAR = 2 * 1024 * 1024; // igual a cloudinary/modelo.js (LIMITES.AVATAR_MAX_BYTES)
const LIMITE_ENVIO_MS = 60000;

export const nomeNovoAvatar = (agora = Date.now()) => `avatar_${agora}.jpg`;

/** Envia a foto (já recortada e reduzida) e devolve `{ url, caminho }`. */
export async function enviarAvatar(uid, uriLocal) {
  const r = await enviarMidia({
    tipo: TIPO_MIDIA.AVATAR, alvoId: uid, nome: nomeNovoAvatar(), uriLocal, contentType: TIPO_AVATAR, limiteEnvioMs: LIMITE_ENVIO_MS,
  });
  return { url: r.url, caminho: r.caminho };
}

/** Apaga as fotos de perfil do utilizador, excepto `manterCaminho`. Nunca lança erro por um ficheiro isolado. */
export async function apagarAvatares(uid, { manterCaminho = null } = {}) {
  await apagarAvataresNoServidor(uid, manterCaminho);
}

/**
 * Troca a foto: envia o ficheiro, grava o URL (`gravar(url)` actualiza `utilizadores` e
 * `perfisPublicos` no mesmo lote) e só então apaga as fotos antigas.
 *
 * Se gravar falhar de forma definitiva (ex.: regras recusam), o ficheiro acabado de enviar é
 * apagado para não ficar lixo. Se falhar por falta de rede, NÃO se apaga: a escrita fica
 * pendente no telemóvel e, quando sincronizar, o perfil passa a apontar para esse ficheiro.
 */
export async function substituirAvatar({ uid, uriLocal, gravar }) {
  const { url, caminho } = await enviarAvatar(uid, uriLocal);
  try {
    await gravar(url);
  } catch (erro) {
    if (codigoDoErro(erro) !== 'firestore/unavailable') {
      await apagarMidia({ tipo: TIPO_MIDIA.AVATAR, alvoId: uid, nome: caminho.split('/').pop() }).catch(() => {});
    }
    throw erro;
  }
  // Limpeza das anteriores: não bloqueia nem falha a troca.
  apagarAvatares(uid, { manterCaminho: caminho }).catch(() => {});
  return url;
}

/** Remove a foto: grava `null` no perfil e apaga os ficheiros. */
export async function removerAvatar({ uid, gravar }) {
  await gravar(null);
  apagarAvatares(uid).catch(() => {});
}
