import Geolocation from '@react-native-community/geolocation';
import { pedirPermissaoLocalizacao } from './permissaoLocalizacao';

/**
 * Uma posição GPS actual para o check-in de eventos. Pede a permissão, espera até 15 s e devolve
 * { latitude, longitude, precisao (m), timestampMs }. O SERVIDOR é que decide (distância, precisão e idade da posição).
 */
export async function obterPosicaoActual({ tempoMs = 15000 } = {}) {
  const permitido = await pedirPermissaoLocalizacao();
  if (!permitido) {
    const erro = new Error('Precisamos da permissão de localização para confirmar a tua presença.');
    erro.code = 'app/sem-permissao';
    throw erro;
  }
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      p => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, precisao: p.coords.accuracy, timestampMs: Date.now() }),
      () => reject(Object.assign(new Error('Não foi possível obter a tua localização. Verifica se o GPS está ligado.'), { code: 'app/sem-gps' })),
      { enableHighAccuracy: true, timeout: tempoMs, maximumAge: 0 },
    );
  });
}

export default { obterPosicaoActual };
