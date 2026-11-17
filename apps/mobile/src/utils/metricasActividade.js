/**
 * Cálculo das métricas de performance mostradas no Resumo/Detalhe da
 * actividade: pace médio, velocidade média/máxima, elevação e calorias.
 *
 * Tudo aqui é derivado só de `pontosPercurso` (latitude/longitude/timestamp/
 * altitude, tal como gravados em EcraAcompanhamentoActividade.js) e dos
 * totais já conhecidos (distância, duração) - nada disto depende de um
 * sensor externo, por isso funciona tanto numa actividade real como numa
 * de amostra (ver dadosSimulados.js).
 */
import { distanciaEntrePontos, velocidadeKmH } from './geolocalizacao';

/** Pace médio em minutos por km (número decimal) - null sem distância. */
export function paceMedioMinKm(distanciaKm, duracaoMin) {
  if (!(distanciaKm > 0)) return null;
  return duracaoMin / distanciaKm;
}

/** Formata um pace (min/km, decimal) como "m'ss\"", tal como o resto da app já mostra tempos. */
export function formatarPace(minPorKm) {
  if (minPorKm == null || !Number.isFinite(minPorKm)) return '--';
  const minutos = Math.floor(minPorKm);
  const segundos = Math.round((minPorKm - minutos) * 60);
  // Arredondar os segundos pode chegar a 60 (ex.: 5.999 min/km) - normaliza.
  const minutosFinal = segundos === 60 ? minutos + 1 : minutos;
  const segundosFinal = segundos === 60 ? 0 : segundos;
  return `${minutosFinal}'${String(segundosFinal).padStart(2, '0')}"`;
}

/** Velocidade média em km/h - null sem duração. */
export function velocidadeMediaKmH(distanciaKm, duracaoMin) {
  if (!(duracaoMin > 0)) return null;
  return distanciaKm / (duracaoMin / 60);
}

// Acima disto, um pico de velocidade entre dois pontos é tratado como
// ruído de GPS em vez de velocidade real (o filtro em tempo real de
// `pontoAceitavel` já devia ter travado a maior parte destes casos, mas
// os pontos de amostra/demo não passam por esse filtro, e um salto
// residual não deve inflacionar a "velocidade máxima" mostrada).
const VELOCIDADE_MAXIMA_PLAUSIVEL_KMH = 90;

/**
 * Velocidade máxima (km/h) atingida durante a actividade, a partir dos
 * segmentos entre pontos consecutivos com `timestamp`. Sem timestamps
 * (ex.: alguns dados de amostra antigos) devolve null - a UI esconde a
 * estatística em vez de mostrar um valor inventado.
 */
export function velocidadeMaximaKmH(pontos = []) {
  if (!pontos || pontos.length < 2) return null;
  let maxima = null;
  for (let i = 1; i < pontos.length; i += 1) {
    const a = pontos[i - 1];
    const b = pontos[i];
    if (typeof a.timestamp !== 'number' || typeof b.timestamp !== 'number') continue;
    const v = velocidadeKmH(a, b);
    if (Number.isFinite(v) && v <= VELOCIDADE_MAXIMA_PLAUSIVEL_KMH && (maxima == null || v > maxima)) {
      maxima = v;
    }
  }
  return maxima;
}

/**
 * Ganho de elevação (em metros): soma só das subidas entre pontos
 * consecutivos com `altitude` (a descida não entra, tal como a maioria
 * das apps de fitness reporta "elevation gain"). Ignora variações muito
 * pequenas (< 1 m) para não somar o ruído normal do GPS/barómetro.
 * Sem nenhum ponto com altitude, devolve null (estatística escondida).
 */
export function elevacaoGanho(pontos = []) {
  const comAltitude = pontos.filter(p => typeof p.altitude === 'number');
  if (comAltitude.length < 2) return null;
  const LIMIAR_RUIDO_M = 1;
  let ganho = 0;
  for (let i = 1; i < comAltitude.length; i += 1) {
    const diff = comAltitude[i].altitude - comAltitude[i - 1].altitude;
    if (diff > LIMIAR_RUIDO_M) ganho += diff;
  }
  return Math.round(ganho);
}

// Estimativa de calorias por MET (Metabolic Equivalent of Task) - fórmula
// padrão: calorias = MET × peso(kg) × horas. Os valores por tipo são uma
// média para um ritmo moderado (não ajustam à velocidade real da
// actividade); é propositadamente simples, para dar uma estimativa útil
// sem precisar de um sensor de frequência cardíaca. Referência: Compêndio
// de Actividades Físicas (Ainsworth et al.).
const MET_POR_TIPO = { CORRIDA: 9.8, CICLISMO: 7.5, CAMINHADA: 3.8 };
const PESO_KG_OMISSAO = 70; // usado se o perfil do utilizador não tiver peso definido

export function estimarCalorias({ tipo, duracaoMin, pesoKg = PESO_KG_OMISSAO }) {
  const met = MET_POR_TIPO[tipo] ?? MET_POR_TIPO.CORRIDA;
  const horas = Math.max(0, duracaoMin) / 60;
  return Math.round(met * (pesoKg || PESO_KG_OMISSAO) * horas);
}

export default {
  paceMedioMinKm,
  formatarPace,
  velocidadeMediaKmH,
  velocidadeMaximaKmH,
  elevacaoGanho,
  estimarCalorias,
  distanciaEntrePontos,
};
