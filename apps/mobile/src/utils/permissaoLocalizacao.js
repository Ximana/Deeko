import { Platform, PermissionsAndroid } from 'react-native';
import Geolocation from '@react-native-community/geolocation';

/**
 * Pede a permissão de localização em primeiro plano.
 * Android: PermissionsAndroid (nativo do RN). iOS: a própria lib de
 * geolocalização mostra o alerta do sistema ao chamar requestAuthorization,
 * desde que NSLocationWhenInUseUsageDescription esteja definida no
 * Info.plist - ver docs/CONFIGURAR_MAPS.md.
 *
 * Extraído para aqui porque já é pedido em dois sítios: ao começar a
 * gravar uma actividade (EcraAcompanhamentoActividade) e, agora, também
 * no ecrã que a antecede - o "Pra cima deles" (EcraIniciarActividade) -
 * para já mostrar o estado do GPS antes de a pessoa tocar em "Começar".
 */
export async function pedirPermissaoLocalizacao() {
  if (Platform.OS === 'android') {
    const resultado = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: 'Permitir localização',
        message: 'A Deeko precisa da tua localização para registar o percurso da actividade.',
        buttonPositive: 'Permitir',
        buttonNegative: 'Agora não',
      },
    );
    return resultado === PermissionsAndroid.RESULTS.GRANTED;
  }
  return new Promise(resolve => {
    Geolocation.requestAuthorization(() => resolve(true), () => resolve(false));
  });
}

// Mesmos limiares/classificação usados no ecrã de acompanhamento em
// directo, para o rótulo de GPS ficar consistente entre os dois ecrãs.
const LIMIAR_SINAL_BOM_METROS = 20;
const LIMIAR_SINAL_FRACO_METROS = 60;

export function qualidadeSinal(precisaoMetros) {
  if (typeof precisaoMetros !== 'number' || Number.isNaN(precisaoMetros)) return 'fraco';
  if (precisaoMetros <= LIMIAR_SINAL_BOM_METROS) return 'bom';
  if (precisaoMetros <= LIMIAR_SINAL_FRACO_METROS) return 'fraco';
  return 'muito_fraco';
}

export default { pedirPermissaoLocalizacao, qualidadeSinal };
