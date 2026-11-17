import ImagePicker from 'react-native-image-crop-picker';
import { criarErro } from '../services/firebase/erros';
import { TAMANHO_MAXIMO_AVATAR } from '../services/firebase/armazenamento';

/**
 * Escolher (galeria ou câmara), recortar e reduzir a foto de perfil, tudo no telemóvel,
 * ANTES de enviar: quadrada, 512x512, JPEG qualidade 0,8 (~50-150 KB). Assim não se gasta dados
 * a enviar uma foto de 12 MP e as regras do Storage (máx. 2 MB, só imagens) nunca são o limite.
 *
 * Usa `react-native-image-crop-picker` (nativo; permissões em Info.plist e AndroidManifest já existem).
 * Devolve `{ uri, tamanho }` ou `null` se o utilizador cancelar. Lança erros `app/foto-*`.
 */

export const LADO_AVATAR = 512;
export const QUALIDADE_AVATAR = 0.8;

const OPCOES = {
  width: LADO_AVATAR,
  height: LADO_AVATAR,
  cropping: true,
  cropperCircle: true, // a pré-visualização do recorte é circular, como o avatar
  mediaType: 'photo',
  forceJpg: true, // HEIC/PNG -> JPEG (o Storage só aceita o que as regras permitem)
  compressImageMaxWidth: LADO_AVATAR,
  compressImageMaxHeight: LADO_AVATAR,
  compressImageQuality: QUALIDADE_AVATAR,
  includeBase64: false,
  cropperToolbarTitle: 'Ajustar foto',
  cropperChooseText: 'Usar foto',
  cropperCancelText: 'Cancelar',
};

const SEM_PERMISSAO = new Set([
  'E_NO_LIBRARY_PERMISSION',
  'E_NO_CAMERA_PERMISSION',
  'E_PICKER_NO_CAMERA_PERMISSION',
  'E_PERMISSION_MISSING',
]);

export function traduzirErroFoto(erro) {
  const codigo = erro?.code;
  if (codigo === 'E_PICKER_CANCELLED') return null;
  if (SEM_PERMISSAO.has(codigo)) return criarErro('app/foto-permissao');
  return criarErro('app/foto-invalida');
}

/** @param {'galeria'|'camara'} origem */
export async function escolherFotoPerfil(origem = 'galeria') {
  let resultado;
  try {
    resultado = origem === 'camara' ? await ImagePicker.openCamera(OPCOES) : await ImagePicker.openPicker(OPCOES);
  } catch (erro) {
    const traduzido = traduzirErroFoto(erro);
    if (!traduzido) return null;
    throw traduzido;
  }

  const uri = resultado?.path;
  if (!uri) throw criarErro('app/foto-invalida');
  if (typeof resultado.size === 'number' && resultado.size > TAMANHO_MAXIMO_AVATAR) throw criarErro('app/foto-grande');
  return { uri, tamanho: resultado.size ?? null };
}

/** Apaga os ficheiros temporários que o seletor deixou na cache da app (depois de enviar). */
export function limparFotosTemporarias() {
  return ImagePicker.clean().catch(() => {});
}
