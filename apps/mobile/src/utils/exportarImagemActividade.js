import { PermissionsAndroid, Platform, Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';

const PREFIXO_FICHEIRO = 'Deeko';

const par = n => String(n).padStart(2, '0');

/**
 * Nome único de cada imagem exportada, com o nome da app: data e hora até
 * ao segundo + sufixo aleatório, para duas imagens nunca terem o mesmo nome
 * (nem no mesmo segundo). Ex.: "Deeko_20261021-153045_k3f9a" (sem
 * espaços nem acentos, seguro em qualquer sistema de ficheiros; a extensão
 * .png é acrescentada ao gravar).
 */
export function nomeUnicoImagem(agora = new Date()) {
  const data = `${agora.getFullYear()}${par(agora.getMonth() + 1)}${par(agora.getDate())}`;
  const hora = `${par(agora.getHours())}${par(agora.getMinutes())}${par(agora.getSeconds())}`;
  const sufixo = Math.random().toString(36).slice(2, 7).padEnd(5, '0');
  return `${PREFIXO_FICHEIRO}_${data}-${hora}_${sufixo}`;
}

/**
 * Captura uma <View> como PNG (mantém a transparência) e devolve o caminho
 * do ficheiro temporário, já com o nome da app (ver `nomeUnicoImagem`) em
 * vez do nome genérico que a biblioteca gera por omissão.
 */
export async function capturarVista(ref, { largura = 1080, altura = 1350 } = {}) {
  return captureRef(ref, {
    format: 'png',
    quality: 1,
    result: 'tmpfile',
    fileName: nomeUnicoImagem(),
    width: largura,
    height: altura,
  });
}

async function permissaoGaleriaAndroid() {
  // A partir do Android 10 (API 29) guardar na galeria não pede permissão.
  if (Platform.OS !== 'android' || Platform.Version >= 29) return true;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

/**
 * Guarda a imagem na galeria do telemóvel. Devolve true se guardou.
 * Usa `@react-native-camera-roll/camera-roll` (módulo nativo - ver
 * CONFIGURAR_EXPORTAR_IMAGEM.md). Sem o módulo instalado, cai na folha de
 * partilha do sistema, de onde o utilizador também pode guardar a imagem.
 */
export async function guardarNaGaleria(uriFicheiro) {
  let CameraRoll = null;
  try {
    // eslint-disable-next-line global-require
    CameraRoll = require('@react-native-camera-roll/camera-roll').CameraRoll;
  } catch (e) {
    CameraRoll = null;
  }
  if (!CameraRoll) {
    await Share.share(Platform.OS === 'ios' ? { url: uriFicheiro } : { message: uriFicheiro });
    return false;
  }
  if (!(await permissaoGaleriaAndroid())) throw new Error('permissao_negada');
  await CameraRoll.save(uriFicheiro, { type: 'photo', album: 'Deeko' });
  return true;
}

/**
 * Abre a folha de partilha do telemóvel (WhatsApp, Instagram, Mensagens,
 * guardar imagem, etc.) com o PNG da actividade. Devolve true se abriu.
 * Usa `react-native-share` (módulo nativo) porque o `Share` do React Native
 * só partilha ficheiros no iOS - no Android envia apenas texto. Sem o módulo
 * instalado, cai no `Share` do RN (iOS partilha o ficheiro).
 */
export async function partilharImagem(uriFicheiro) {
  let RNShare = null;
  try {
    // eslint-disable-next-line global-require
    RNShare = require('react-native-share').default;
  } catch (e) {
    RNShare = null;
  }
  if (RNShare) {
    try {
      await RNShare.open({
        url: uriFicheiro,
        type: 'image/png',
        title: 'Partilhar actividade',
        filename: nomeDoFicheiro(uriFicheiro),
        failOnCancel: false, // fechar a folha sem partilhar não é erro
      });
      return true;
    } catch (e) {
      // Algumas versões lançam ao cancelar; só é erro real se não for isso.
      if (/did not share|cancel/i.test(e?.message ?? '')) return false;
      throw e;
    }
  }
  await Share.share(Platform.OS === 'ios' ? { url: uriFicheiro } : { message: uriFicheiro });
  return true;
}

// "file:///.../Deeko_2026...png" -> "Deeko_2026..." (sem extensão).
const nomeDoFicheiro = uri => decodeURIComponent(uri.split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '') || nomeUnicoImagem();

// Garante o prefixo file:// (o takeSnap/captureRef podem devolver só o caminho).
export const comoUriFicheiro = uri => (uri?.startsWith('file://') || uri?.startsWith('data:') ? uri : `file://${uri}`);
