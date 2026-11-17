/**
 * Utilitários de geolocalização usados no tracking de actividades.
 */

const RAIO_TERRA_KM = 6371;

function paraRadianos(graus) {
  return (graus * Math.PI) / 180;
}

/** Distância (em km) entre dois pontos GPS, pela fórmula de Haversine. */
export function distanciaEntrePontos(a, b) {
  const dLat = paraRadianos(b.latitude - a.latitude);
  const dLon = paraRadianos(b.longitude - a.longitude);
  const lat1 = paraRadianos(a.latitude);
  const lat2 = paraRadianos(b.latitude);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);

  return RAIO_TERRA_KM * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

/** Soma a distância total (em km) de uma sequência de pontos GPS. */
export function distanciaTotal(pontos) {
  if (!pontos || pontos.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < pontos.length; i += 1) {
    total += distanciaEntrePontos(pontos[i - 1], pontos[i]);
  }
  return total;
}

// Acima disto, um ponto de GPS é considerado pouco fiável (comum ao
// arrancar o GPS ou dentro de edifícios) e é descartado da rota.
export const LIMIAR_PRECISAO_METROS = 30;

// Velocidade máxima plausível por tipo de actividade, em km/h. Dou alguma
// margem de segurança acima do que seria "normal" (ex.: sprints curtos,
// descidas de bicicleta), porque o custo de rejeitar por engano um troço
// real (falso positivo) é pior para a experiência do utilizador do que o
// benefício marginal de um limite mais apertado - a app já tem outras
// camadas de defesa (precisão, detecção de mock) para o mesmo problema.
export const VELOCIDADE_MAXIMA_KMH = {
  CORRIDA: 30,
  CAMINHADA: 15,
  CICLISMO: 80,
};

/** Velocidade (em km/h) implícita entre dois pontos com `timestamp` (ms). */
export function velocidadeKmH(a, b) {
  const segundos = (b.timestamp - a.timestamp) / 1000;
  if (!(segundos > 0)) return Infinity;
  const distanciaKm = distanciaEntrePontos(a, b);
  return distanciaKm / (segundos / 3600);
}

/**
 * Decide se um novo ponto de GPS deve entrar na rota de uma actividade.
 * Espera-se que `pontoNovo` traga, além de `latitude`/`longitude`:
 *  - `precisao`: o `accuracy` (metros) devolvido pelo GPS;
 *  - `timestamp`: o instante da leitura (ms), para calcular velocidade;
 *  - `ficticia`: true se a posição vier de um provider simulado
 *    (Android: `posicao.mocked` - ver EcraAcompanhamentoActividade.js).
 *
 * Filtra os 3 problemas mais comuns no tracking por GPS num telemóvel:
 * precisão fraca, saltos de velocidade impossível, e localização falsa
 * ("fake GPS"), esta última especialmente relevante por a app dar
 * pontos por distância percorrida.
 */
export function pontoAceitavel({ pontoAnterior, pontoNovo, tipo }) {
  if (pontoNovo.ficticia) {
    return { aceite: false, motivo: 'localizacao_ficticia' };
  }
  if (typeof pontoNovo.precisao === 'number' && pontoNovo.precisao > LIMIAR_PRECISAO_METROS) {
    return { aceite: false, motivo: 'precisao_insuficiente' };
  }
  if (pontoAnterior && typeof pontoNovo.timestamp === 'number' && typeof pontoAnterior.timestamp === 'number') {
    const limite = VELOCIDADE_MAXIMA_KMH[tipo] ?? VELOCIDADE_MAXIMA_KMH.CICLISMO;
    if (velocidadeKmH(pontoAnterior, pontoNovo) > limite) {
      return { aceite: false, motivo: 'salto_de_velocidade' };
    }
  }
  return { aceite: true };
}

export default {
  distanciaEntrePontos,
  distanciaTotal,
  pontoAceitavel,
  velocidadeKmH,
  LIMIAR_PRECISAO_METROS,
  VELOCIDADE_MAXIMA_KMH,
};
