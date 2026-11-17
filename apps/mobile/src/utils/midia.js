import { Alert } from 'react-native';
import { launchImageLibrary, launchCamera } from 'react-native-image-picker';

/**
 * Escolha de fotos/vídeos para publicar (dicas e capa de Matanga).
 *
 * Usa `react-native-image-picker` (dependência nativa - ver package.json e
 * docs/ATUALIZACOES.md para as permissões de iOS/Android). Cada item devolvido é:
 *   { id, uri, tipo: 'imagem' | 'video', largura, altura, duracaoSeg }
 *
 * Fase 7: cada `uri` é enviada para o Storage (publicacoes/{id}/...) por `enviarMidiaPublicacao`
 * (services/firebase/social.js) antes de a publicação ser criada. As fotos saem já reduzidas
 * (máx. 1600 px): o Storage só aceita até 5 MB por foto e 50 MB por vídeo.
 */

export const MAX_MIDIA = 6;
export const MAX_VIDEO_SEG = 60;
export const LADO_MAXIMO_FOTO = 1600;

const MENSAGENS_ERRO = {
  permission: 'A app não tem permissão para aceder à câmara ou às fotos. Activa-a nas definições do telemóvel.',
  camera_unavailable: 'A câmara não está disponível neste dispositivo.',
  others: 'Não foi possível abrir a galeria/câmara. Tenta novamente.',
};

function normalizar(resposta) {
  if (!resposta || resposta.didCancel) return [];
  if (resposta.errorCode) {
    const erro = new Error(MENSAGENS_ERRO[resposta.errorCode] ?? MENSAGENS_ERRO.others);
    erro.codigo = resposta.errorCode;
    throw erro;
  }
  return (resposta.assets ?? [])
    .filter(a => a?.uri)
    .map((a, i) => ({
      id: `midia-${Date.now()}-${i}`,
      uri: a.uri,
      tipo: String(a.type ?? '').startsWith('video') ? 'video' : 'imagem',
      largura: a.width ?? null,
      altura: a.height ?? null,
      duracaoSeg: a.duration != null ? Math.round(a.duration) : null,
    }));
}

/** Junta fotos E vídeos numa só escolha, até `restantes` itens. */
export async function escolherDaGaleria(restantes = MAX_MIDIA) {
  const resposta = await launchImageLibrary({
    mediaType: 'mixed',
    selectionLimit: Math.max(1, restantes),
    quality: 0.85,
    maxWidth: LADO_MAXIMO_FOTO,
    maxHeight: LADO_MAXIMO_FOTO,
    videoQuality: 'medium',
    includeExtra: false,
  });
  return normalizar(resposta);
}

/** Só fotos (usado na capa da Matanga). */
export async function escolherFoto() {
  const resposta = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.85, maxWidth: LADO_MAXIMO_FOTO, maxHeight: LADO_MAXIMO_FOTO });
  return normalizar(resposta)[0] ?? null;
}

/** Abre a câmara no modo pedido ('photo' | 'video'). */
export async function usarCamara(modo = 'photo') {
  const resposta = await launchCamera({
    mediaType: modo,
    quality: 0.85,
    maxWidth: LADO_MAXIMO_FOTO,
    maxHeight: LADO_MAXIMO_FOTO,
    videoQuality: 'medium',
    durationLimit: MAX_VIDEO_SEG,
    saveToPhotos: false,
  });
  return normalizar(resposta);
}

/** Pergunta "foto ou vídeo?" e abre a câmara. Devolve [] se o utilizador cancelar. */
export function perguntarEUsarCamara() {
  return new Promise((resolve, reject) => {
    const abrir = modo => usarCamara(modo).then(resolve, reject);
    Alert.alert('Câmara', 'O que queres registar?', [
      { text: 'Tirar foto', onPress: () => abrir('photo') },
      { text: 'Gravar vídeo', onPress: () => abrir('video') },
      { text: 'Cancelar', style: 'cancel', onPress: () => resolve([]) },
    ]);
  });
}

export function formatarDuracao(seg) {
  if (seg == null) return '';
  const m = Math.floor(seg / 60);
  return `${m}:${String(seg % 60).padStart(2, '0')}`;
}

export default { MAX_MIDIA, escolherDaGaleria, escolherFoto, usarCamara, perguntarEUsarCamara, formatarDuracao };
