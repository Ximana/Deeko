/**
 * Splits por km (1 km, 2 km, 3 km...) a partir do percurso gravado -
 * tempo, pace e velocidade de cada quilómetro individual, tal como as
 * apps de fitness costumam mostrar por baixo do resumo da actividade.
 *
 * Precisa de `timestamp` em cada ponto; sem isso (ex.: percursos de
 * amostra antigos, sem GPS real) devolve uma lista vazia - a secção de
 * splits simplesmente não aparece no ecrã, em vez de mostrar tempos
 * inventados.
 */
import { distanciaEntrePontos, velocidadeKmH } from './geolocalizacao';

const KM_POR_SPLIT = 1;

/**
 * @param {Array<{latitude:number, longitude:number, timestamp?:number}>} pontos
 * @returns {Array<{km:number, distanciaKm:number, tempoSeg:number, paceMinKm:number, velocidadeKmH:number, parcial:boolean}>}
 */
export function calcularSplits(pontos = []) {
  if (!pontos || pontos.length < 2) return [];
  if (pontos.some(p => typeof p.timestamp !== 'number')) return [];

  const splits = [];
  let distanciaAcumulada = 0;
  let distanciaDesdeUltimoSplit = 0;
  let tempoInicioSplitMs = pontos[0].timestamp;
  let numeroSplit = 1;

  for (let i = 1; i < pontos.length; i += 1) {
    const anterior = pontos[i - 1];
    const actual = pontos[i];
    const segmento = distanciaEntrePontos(anterior, actual);
    let restanteSegmento = segmento;
    let pontoBase = anterior;

    // Um segmento entre dois pontos pode ele próprio ultrapassar o limite
    // de 1 km (GPS com poucos pontos/muito espaçados) - neste caso o
    // split fecha algures a meio do segmento; interpola linearmente a
    // proporção do segmento (distância e tempo) para não perder splits.
    while (distanciaDesdeUltimoSplit + restanteSegmento >= KM_POR_SPLIT) {
      const faltaParaFechar = KM_POR_SPLIT - distanciaDesdeUltimoSplit;
      const fraccao = restanteSegmento > 0 ? faltaParaFechar / restanteSegmento : 1;
      const tempoSegmentoMs = actual.timestamp - pontoBase.timestamp;
      const tempoFechoMs = pontoBase.timestamp + tempoSegmentoMs * fraccao;

      const tempoSeg = Math.max(0, Math.round((tempoFechoMs - tempoInicioSplitMs) / 1000));
      distanciaAcumulada += faltaParaFechar;

      splits.push({
        km: numeroSplit,
        distanciaKm: KM_POR_SPLIT,
        tempoSeg,
        paceMinKm: tempoSeg > 0 ? tempoSeg / 60 / KM_POR_SPLIT : null,
        velocidadeKmH: tempoSeg > 0 ? KM_POR_SPLIT / (tempoSeg / 3600) : null,
        parcial: false,
      });

      numeroSplit += 1;
      tempoInicioSplitMs = tempoFechoMs;
      restanteSegmento -= faltaParaFechar;
      pontoBase = { ...pontoBase, timestamp: tempoFechoMs };
      distanciaDesdeUltimoSplit = 0;
    }

    distanciaDesdeUltimoSplit += restanteSegmento;
    distanciaAcumulada += restanteSegmento;
  }

  // Último troço, mais curto que 1 km (a maioria das actividades não
  // termina exactamente num múltiplo redondo) - mostrado à parte,
  // marcado como parcial, tal como o "last split" de outras apps.
  if (distanciaDesdeUltimoSplit > 0.02) {
    const ultimoPonto = pontos[pontos.length - 1];
    const tempoSeg = Math.max(0, Math.round((ultimoPonto.timestamp - tempoInicioSplitMs) / 1000));
    splits.push({
      km: numeroSplit,
      distanciaKm: Number(distanciaDesdeUltimoSplit.toFixed(2)),
      tempoSeg,
      paceMinKm: tempoSeg > 0 ? tempoSeg / 60 / distanciaDesdeUltimoSplit : null,
      velocidadeKmH: tempoSeg > 0 ? distanciaDesdeUltimoSplit / (tempoSeg / 3600) : null,
      parcial: true,
    });
  }

  return splits;
}

export default { calcularSplits };
