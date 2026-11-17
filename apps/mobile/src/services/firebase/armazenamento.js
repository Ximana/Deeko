import { deleteObject, getDownloadURL, listAll, putFile, ref } from '@react-native-firebase/storage';
import { armazenamento } from './inicializacao';
import { comLimite } from './limite';
import { codigoDoErro } from './erros';

/**
 * Firebase Storage - fotos de perfil.
 *
 *   avatares/{uid}/avatar_<timestamp>.jpg
 *
 * Regras em storage.rules: só o dono escreve, só imagens, até 2 MB, nome controlado.
 * Cada foto nova é um ficheiro novo (o URL muda, por isso a cache de imagens nunca
 * mostra a foto antiga) e as anteriores são apagadas depois de a nova estar gravada.
 */

export const TIPO_AVATAR = 'image/jpeg';
export const TAMANHO_MAXIMO_AVATAR = 2 * 1024 * 1024; // igual a storage.rules
const LIMITE_ENVIO_MS = 60000;
const LIMITE_URL_MS = 20000;
// O ficheiro nunca muda (o nome tem o timestamp): pode ficar em cache um ano.
const CACHE_CONTROL = 'public,max-age=31536000,immutable';

const pastaAvatares = uid => `avatares/${uid}`;
export const nomeNovoAvatar = (agora = Date.now()) => `avatar_${agora}.jpg`;

/** Envia a foto (já recortada e reduzida) e devolve `{ url, caminho }`. */
export async function enviarAvatar(uid, uriLocal) {
  const destino = ref(armazenamento(), `${pastaAvatares(uid)}/${nomeNovoAvatar()}`);
  const tarefa = putFile(destino, uriLocal, { contentType: TIPO_AVATAR, cacheControl: CACHE_CONTROL });
  // Sem rede o envio ficaria pendurado: cancela ao fim do tempo.
  await comLimite(tarefa, LIMITE_ENVIO_MS, () => tarefa.cancel?.());
  const url = await comLimite(getDownloadURL(destino), LIMITE_URL_MS);
  return { url, caminho: destino.fullPath };
}

/** Apaga as fotos de perfil do utilizador, excepto `manterCaminho`. Nunca lança erro por um ficheiro isolado. */
export async function apagarAvatares(uid, { manterCaminho = null } = {}) {
  const lista = await listAll(ref(armazenamento(), pastaAvatares(uid)));
  await Promise.all(
    lista.items.filter(item => item.fullPath !== manterCaminho).map(item => deleteObject(item).catch(() => {})),
  );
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
      await deleteObject(ref(armazenamento(), caminho)).catch(() => {});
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
