/**
 * Percurso GPS de uma actividade - decisão D2 do roadmap (Fase 3).
 *
 * PROBLEMA: um documento do Firestore tem no máximo 1 MiB, e uma actividade de
 * 3 h tem milhares de pontos. Além disso o Firestore NÃO aceita arrays dentro de
 * arrays, e cada elemento de um array gera entradas de índice (limite de 40 000
 * por documento).
 *
 * SOLUÇÃO (D2): o percurso bruto vai em BLOCOS, na subcolecção
 *   actividades/{id}/segmentos/{n}      n = "000", "001", ...
 * com até PONTOS_POR_SEGMENTO pontos cada. Cada ponto é codificado numa sequência
 * PLANA de INTEIROS (sem arrays aninhados e sem nomes de campos repetidos):
 *
 *   pts = [lat, lon, t, precisao, altitude,  lat, lon, t, precisao, altitude, ...]
 *
 *   lat/lon     graus × 1e6  (resolução ~0,11 m - mais fina que o GPS)
 *   t           timestamp em ms
 *   precisao    metros × 10  (null se o GPS não a deu)
 *   altitude    metros × 10  (null se não há; pode ser negativa)
 *
 * 500 pontos ≈ 25-30 KB: muito abaixo do limite. O campo `pts` tem de ficar
 * FORA dos índices (firestore.indexes.json > fieldOverrides).
 *
 * No documento da actividade fica só um RESUMO (`resumoPercurso`: contagens,
 * extremos, e uma polilinha simplificada) - chega para desenhar o mapa e as
 * listas sem ler os segmentos.
 *
 * Este módulo é puro (sem React nem Firebase) para se poder testar sozinho.
 */

export const ESCALA_COORDENADAS = 1e6;
export const ESCALA_DECIMOS = 10;
export const CAMPOS_POR_PONTO = 5;
export const PONTOS_POR_SEGMENTO = 500;
// Teto de pontos guardados por actividade (~11 h a 1 ponto/2 s). Acima disto o
// percurso é reduzido uniformemente (e a actividade fica marcada `percursoReduzido`).
export const MAX_PONTOS_ACTIVIDADE = 20000;
export const MAX_SEGMENTOS = Math.ceil(MAX_PONTOS_ACTIVIDADE / PONTOS_POR_SEGMENTO);
// Pontos da polilinha de resumo (cabem folgadamente no documento da actividade).
export const MAX_PONTOS_POLILINHA = 200;

const arredondar = n => Math.round(n);
const temNumero = v => typeof v === 'number' && Number.isFinite(v);

/** Identificador do segmento: "000", "001"... (ordem lexicográfica = ordem numérica). */
export const idSegmento = n => String(n).padStart(3, '0');

/** Ponto da app → 5 números (ver formato acima). */
export function codificarPonto(ponto) {
  return [
    arredondar(ponto.latitude * ESCALA_COORDENADAS),
    arredondar(ponto.longitude * ESCALA_COORDENADAS),
    arredondar(temNumero(ponto.timestamp) ? ponto.timestamp : 0),
    temNumero(ponto.precisao) ? arredondar(ponto.precisao * ESCALA_DECIMOS) : null,
    temNumero(ponto.altitude) ? arredondar(ponto.altitude * ESCALA_DECIMOS) : null,
  ];
}

/** Sequência plana (de um ou mais segmentos) → pontos da app. */
export function descodificarPontos(pts) {
  const pontos = [];
  for (let i = 0; i + CAMPOS_POR_PONTO <= pts.length; i += CAMPOS_POR_PONTO) {
    const ponto = {
      latitude: pts[i] / ESCALA_COORDENADAS,
      longitude: pts[i + 1] / ESCALA_COORDENADAS,
    };
    if (pts[i + 2] > 0) ponto.timestamp = pts[i + 2];
    if (pts[i + 3] != null) ponto.precisao = pts[i + 3] / ESCALA_DECIMOS;
    if (pts[i + 4] != null) ponto.altitude = pts[i + 4] / ESCALA_DECIMOS;
    pontos.push(ponto);
  }
  return pontos;
}

/** Junta os segmentos (pela ordem `n`) e devolve os pontos. */
export function pontosDeSegmentos(segmentos) {
  const ordenados = [...segmentos].sort((a, b) => a.n - b.n);
  return ordenados.reduce((todos, s) => todos.concat(descodificarPontos(s.pts ?? [])), []);
}

/**
 * Reduz uniformemente para `maximo` pontos, mantendo o 1.º e o último.
 * Devolve `{ pontos, reduzido }`.
 */
export function limitarPontos(pontos, maximo = MAX_PONTOS_ACTIVIDADE) {
  if (pontos.length <= maximo) return { pontos, reduzido: false };
  const resultado = [];
  const passo = (pontos.length - 1) / (maximo - 1);
  for (let i = 0; i < maximo; i += 1) resultado.push(pontos[Math.round(i * passo)]);
  return { pontos: resultado, reduzido: true };
}

/**
 * Parte os pontos em segmentos `{ n, pts, qtd, de, ate }` prontos a gravar.
 * `de`/`ate` = primeiro e último instante (ms), úteis para o servidor validar a ordem.
 */
export function dividirEmSegmentos(pontos, porSegmento = PONTOS_POR_SEGMENTO) {
  const segmentos = [];
  for (let inicio = 0, n = 0; inicio < pontos.length; inicio += porSegmento, n += 1) {
    const fatia = pontos.slice(inicio, inicio + porSegmento);
    const pts = [];
    fatia.forEach(p => pts.push(...codificarPonto(p)));
    segmentos.push({
      n,
      qtd: fatia.length,
      de: fatia[0].timestamp ?? 0,
      ate: fatia[fatia.length - 1].timestamp ?? 0,
      pts,
    });
  }
  return segmentos;
}

/** Extremos do percurso (sem `Math.min(...array)`, que rebenta com muitos pontos). */
export function limitesDoPercurso(pontos) {
  if (!pontos?.length) return null;
  let sul = Infinity;
  let norte = -Infinity;
  let oeste = Infinity;
  let este = -Infinity;
  pontos.forEach(p => {
    if (p.latitude < sul) sul = p.latitude;
    if (p.latitude > norte) norte = p.latitude;
    if (p.longitude < oeste) oeste = p.longitude;
    if (p.longitude > este) este = p.longitude;
  });
  const r = n => Math.round(n * ESCALA_COORDENADAS) / ESCALA_COORDENADAS;
  return { norte: r(norte), sul: r(sul), este: r(este), oeste: r(oeste) };
}

// ---------------------------------------------------------------------------
// Polilinha simplificada (Ramer-Douglas-Peucker, iterativa)
// ---------------------------------------------------------------------------

// Distância de `p` ao segmento a-b num plano local (graus, longitude corrigida
// pelo coseno da latitude). Para simplificar um desenho chega e é barato.
function distanciaAoSegmento(p, a, b, cosLat) {
  const ax = a.longitude * cosLat;
  const ay = a.latitude;
  const bx = b.longitude * cosLat;
  const by = b.latitude;
  const px = p.longitude * cosLat;
  const py = p.latitude;
  const dx = bx - ax;
  const dy = by - ay;
  const quadrado = dx * dx + dy * dy;
  let t = quadrado === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / quadrado;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function rdp(pontos, epsilon, cosLat) {
  const manter = new Uint8Array(pontos.length);
  manter[0] = 1;
  manter[pontos.length - 1] = 1;
  const pilha = [[0, pontos.length - 1]];
  while (pilha.length) {
    const [ini, fim] = pilha.pop();
    let maior = 0;
    let indice = -1;
    for (let i = ini + 1; i < fim; i += 1) {
      const d = distanciaAoSegmento(pontos[i], pontos[ini], pontos[fim], cosLat);
      if (d > maior) {
        maior = d;
        indice = i;
      }
    }
    if (indice !== -1 && maior > epsilon) {
      manter[indice] = 1;
      pilha.push([ini, indice], [indice, fim]);
    }
  }
  return pontos.filter((_, i) => manter[i]);
}

/**
 * Reduz o percurso a no máximo `maximo` pontos preservando a forma
 * (procura, por bisecção, a menor tolerância que cumpre o limite).
 */
export function simplificarPercurso(pontos, maximo = MAX_PONTOS_POLILINHA) {
  if (pontos.length <= maximo) return pontos;
  const cosLat = Math.cos(((pontos[0].latitude ?? 0) * Math.PI) / 180) || 1;
  let baixo = 0;
  let alto = 1; // ~111 km: certamente reduz a 2 pontos
  let melhor = [pontos[0], pontos[pontos.length - 1]];
  for (let i = 0; i < 18; i += 1) {
    const meio = (baixo + alto) / 2;
    const candidato = rdp(pontos, meio, cosLat);
    if (candidato.length > maximo) {
      baixo = meio;
    } else {
      alto = meio;
      melhor = candidato;
    }
  }
  return melhor;
}

/** Polilinha plana `[lat, lon, lat, lon...]` (inteiros × 1e6). */
export function codificarPolilinha(pontos) {
  const plana = [];
  pontos.forEach(p => {
    plana.push(arredondar(p.latitude * ESCALA_COORDENADAS), arredondar(p.longitude * ESCALA_COORDENADAS));
  });
  return plana;
}

export function descodificarPolilinha(plana = []) {
  const pontos = [];
  for (let i = 0; i + 1 < plana.length; i += 2) {
    pontos.push({ latitude: plana[i] / ESCALA_COORDENADAS, longitude: plana[i + 1] / ESCALA_COORDENADAS });
  }
  return pontos;
}

/** Resumo guardado no documento da actividade (`resumoPercurso`). */
export function resumirPercurso(pontos, numSegmentos) {
  if (!pontos.length) {
    return { numPontos: 0, numSegmentos: 0, inicio: null, fim: null, limites: null, polilinha: [] };
  }
  const primeiro = pontos[0];
  const ultimo = pontos[pontos.length - 1];
  return {
    numPontos: pontos.length,
    numSegmentos,
    inicio: { latitude: primeiro.latitude, longitude: primeiro.longitude },
    fim: { latitude: ultimo.latitude, longitude: ultimo.longitude },
    limites: limitesDoPercurso(pontos),
    polilinha: codificarPolilinha(simplificarPercurso(pontos)),
  };
}

export default {
  idSegmento,
  codificarPonto,
  descodificarPontos,
  pontosDeSegmentos,
  limitarPontos,
  dividirEmSegmentos,
  limitesDoPercurso,
  simplificarPercurso,
  codificarPolilinha,
  descodificarPolilinha,
  resumirPercurso,
};
