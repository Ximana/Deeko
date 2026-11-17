'use strict';

/**
 * Geografia e descodificação do percurso, no servidor (Fase 4).
 *
 * ESPELHA `src/utils/geolocalizacao.js` e `src/utils/percurso.js` da app. As Functions só
 * levam a pasta `functions/`, por isso o código não se pode importar de `src/`: está
 * duplicado de propósito e o teste `__tests__/paridadeServidor.test.js` (na raiz) garante que
 * as duas cópias dão sempre o mesmo resultado. Se mudares uma, muda a outra.
 */

const RAIO_TERRA_KM = 6371;

// Velocidade máxima plausível por tipo (km/h) - igual à da app (utils/geolocalizacao.js).
const VELOCIDADE_MAXIMA_KMH = { CORRIDA: 30, CAMINHADA: 15, CICLISMO: 80 };

const paraRadianos = graus => (graus * Math.PI) / 180;

/** Distância (km) entre dois pontos, pela fórmula de Haversine. */
function distanciaEntrePontos(a, b) {
  const dLat = paraRadianos(b.latitude - a.latitude);
  const dLon = paraRadianos(b.longitude - a.longitude);
  const lat1 = paraRadianos(a.latitude);
  const lat2 = paraRadianos(b.latitude);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  return RAIO_TERRA_KM * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

/** Velocidade (km/h) implícita entre dois pontos com `timestamp` (ms). */
function velocidadeKmH(a, b) {
  const segundos = (b.timestamp - a.timestamp) / 1000;
  if (!(segundos > 0)) return Infinity;
  return distanciaEntrePontos(a, b) / (segundos / 3600);
}

function distanciaTotal(pontos) {
  let total = 0;
  for (let i = 1; i < pontos.length; i += 1) total += distanciaEntrePontos(pontos[i - 1], pontos[i]);
  return total;
}

// ---------------------------------------------------------------------------
// Percurso em segmentos (formato de src/utils/percurso.js)
// ---------------------------------------------------------------------------
const ESCALA_COORDENADAS = 1e6;
const ESCALA_DECIMOS = 10;
const CAMPOS_POR_PONTO = 5;
const PONTOS_POR_SEGMENTO = 500;
const MAX_PONTOS_ACTIVIDADE = 20000;

/** Sequência plana de inteiros -> pontos da app. */
function descodificarPontos(pts) {
  const pontos = [];
  for (let i = 0; i + CAMPOS_POR_PONTO <= pts.length; i += CAMPOS_POR_PONTO) {
    const ponto = { latitude: pts[i] / ESCALA_COORDENADAS, longitude: pts[i + 1] / ESCALA_COORDENADAS };
    if (pts[i + 2] > 0) ponto.timestamp = pts[i + 2];
    if (pts[i + 3] != null) ponto.precisao = pts[i + 3] / ESCALA_DECIMOS;
    if (pts[i + 4] != null) ponto.altitude = pts[i + 4] / ESCALA_DECIMOS;
    pontos.push(ponto);
  }
  return pontos;
}

/**
 * Junta os segmentos (por `n`) e verifica a SUA integridade - o servidor nunca assume que o
 * que está guardado é coerente: um cliente alterado escreve o que quiser (as regras só
 * validam a forma). Devolve `{ pontos, problemas }`; `problemas` vem vazio se tudo bate certo.
 *
 * @param {Array<{n:number,qtd:number,de:number,ate:number,pts:number[]}>} segmentos
 * @param {number|null} numSegmentosDeclarado `resumoPercurso.numSegmentos`
 * @param {number|null} numPontosDeclarado    `resumoPercurso.numPontos`
 */
function reconstruirPercurso(segmentos, numSegmentosDeclarado = null, numPontosDeclarado = null) {
  const problemas = [];
  const ordenados = [...segmentos].sort((a, b) => a.n - b.n);

  ordenados.forEach((s, i) => {
    if (s.n !== i) problemas.push('segmentos_em_falta_ou_repetidos');
    if (!Array.isArray(s.pts) || s.pts.length !== s.qtd * CAMPOS_POR_PONTO) problemas.push('segmento_incoerente');
    else if (s.pts.some(v => v != null && (typeof v !== 'number' || !Number.isFinite(v)))) problemas.push('segmento_incoerente');
  });
  if (numSegmentosDeclarado != null && numSegmentosDeclarado !== ordenados.length) problemas.push('numero_de_segmentos_diferente');

  const pontos = ordenados.reduce((todos, s) => (Array.isArray(s.pts) ? todos.concat(descodificarPontos(s.pts)) : todos), []);
  if (numPontosDeclarado != null && numPontosDeclarado !== pontos.length) problemas.push('numero_de_pontos_diferente');
  if (pontos.length > MAX_PONTOS_ACTIVIDADE) problemas.push('pontos_a_mais');

  const invalidos = pontos.some(
    p => !(Math.abs(p.latitude) <= 90) || !(Math.abs(p.longitude) <= 180),
  );
  if (invalidos) problemas.push('coordenadas_invalidas');

  return { pontos, problemas: [...new Set(problemas)] };
}

module.exports = {
  VELOCIDADE_MAXIMA_KMH,
  PONTOS_POR_SEGMENTO,
  MAX_PONTOS_ACTIVIDADE,
  distanciaEntrePontos,
  velocidadeKmH,
  distanciaTotal,
  descodificarPontos,
  reconstruirPercurso,
};
