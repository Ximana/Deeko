'use strict';
const {
  VELOCIDADE_MAXIMA_KMH,
  distanciaEntrePontos,
  velocidadeKmH,
  distanciaTotal,
} = require('./geo');

/**
 * Verificação anti-fraude no SERVIDOR (Fase 4).
 *
 * `verificarFraude` é a mesma verificação que a app já fazia no telemóvel
 * (src/utils/deteccaoFraude.js) - agora repetida aqui, com o PERCURSO BRUTO lido do
 * Firestore, que é a única cópia em que se pode confiar. No telemóvel serve só para dar
 * feedback imediato; quem decide se há pontos é esta.
 *
 * `avaliarActividade` junta-lhe o que SÓ o servidor consegue verificar:
 *   - o percurso guardado ser coerente (segmentos, contagens, ordem e instantes);
 *   - a duração declarada caber entre `inicio` e `fim`;
 *   - não haver velocidade impossível ENTRE PONTOS (o telemóvel já filtra em tempo real,
 *     por isso um percurso com saltos só pode vir de um cliente alterado);
 *   - a actividade não ser duplicada nem sobrepor-se a outra do mesmo utilizador.
 *
 * Os nomes dos motivos são os mesmos que a app mostra (components/AvisoFraude.js).
 */

const MOTIVO_FRAUDE = {
  VELOCIDADE_IMPOSSIVEL: 'velocidade_impossivel',
  GPS_INCONSISTENTE: 'gps_inconsistente',
  DISTANCIA_INCOMPATIVEL: 'distancia_incompativel',
  TELETRANSPORTE: 'teletransporte',
  FAKE_GPS: 'fake_gps',
  ACTIVIDADE_DUPLICADA: 'actividade_duplicada',
  MANIPULACAO_FICHEIRO: 'manipulacao_ficheiro',
  PADRAO_ANORMAL: 'padrao_anormal',
  // Fase 4: duas actividades do mesmo utilizador ao mesmo tempo.
  SOBREPOSICAO_TEMPORAL: 'sobreposicao_temporal',
};

// ---- limiares (iguais aos da app; ver comentários em src/utils/deteccaoFraude.js) ----
const DISTANCIA_TELETRANSPORTE_KM = 1;
const TEMPO_MAX_TELETRANSPORTE_SEG = 8;
const FRACCAO_MAXIMA_PONTOS_REJEITADOS = 0.5;
const DISTANCIA_MINIMA_PARA_PADRAO_KM = 3;
const VARIACAO_MINIMA_VELOCIDADE_COEFICIENTE = 0.03;
const DURACAO_MINIMA_POR_KM_MIN = { CORRIDA: 2, CAMINHADA: 5, CICLISMO: 1 };

// ---- só do servidor ----
const TOLERANCIA_DISTANCIA_KM = 0.05;
const TOLERANCIA_DURACAO_MIN = 1;
const JANELA_DUPLICADO_MIN = 15;
// Pode haver sobreposição de segundos (parar uma e começar outra): só conta acima disto.
const TOLERANCIA_SOBREPOSICAO_MS = 60 * 1000;
// Folga sobre o limite de velocidade antes de acusar (arredondamentos e ruído do GPS).
const MARGEM_VELOCIDADE = 1.1;
const DISTANCIA_MINIMA_SALTO_KM = 0.005;
// O relógio do telemóvel pode estar ligeiramente desfasado do `inicio`/`fim` declarados.
const TOLERANCIA_INSTANTES_MS = 60 * 1000;
const TOLERANCIA_DURACAO_SEG = 5;
// Sem percurso, uma distância até isto é ruído de arredondamento.
const DISTANCIA_SEM_PERCURSO_KM = 0.05;

function desvioPadrao(valores) {
  const media = valores.reduce((a, b) => a + b, 0) / valores.length;
  const variancia = valores.reduce((a, v) => a + (v - media) ** 2, 0) / valores.length;
  return { desvio: Math.sqrt(variancia), media };
}

/**
 * Mesma assinatura e mesmo resultado que `verificarFraude` da app (testado em
 * `__tests__/paridadeServidor.test.js`), excepto o ponto 7 (duplicada): a app compara com
 * "agora"; o servidor compara com o instante da actividade (ver `avaliarActividade`).
 */
function verificarFraude({
  pontos = [],
  tipo,
  distanciaKm,
  duracaoMin,
  totalPontosRecebidos = pontos.length,
  totalPontosFicticios = 0,
  historicoRecente = [],
  agoraMs = Date.now(),
}) {
  const motivos = new Set();

  // 1) Fake GPS
  if (totalPontosFicticios > 0) motivos.add(MOTIVO_FRAUDE.FAKE_GPS);

  // 2) GPS inconsistente
  if (totalPontosRecebidos > 0) {
    const fraccaoRejeitados = 1 - pontos.length / totalPontosRecebidos;
    if (fraccaoRejeitados > FRACCAO_MAXIMA_PONTOS_REJEITADOS) motivos.add(MOTIVO_FRAUDE.GPS_INCONSISTENTE);
  }

  // 3) Velocidade média impossível
  const limiteVelocidade = VELOCIDADE_MAXIMA_KMH[tipo] ?? VELOCIDADE_MAXIMA_KMH.CICLISMO;
  const velocidadeMediaGeral = duracaoMin > 0 ? distanciaKm / (duracaoMin / 60) : 0;
  if (velocidadeMediaGeral > limiteVelocidade) motivos.add(MOTIVO_FRAUDE.VELOCIDADE_IMPOSSIVEL);

  // 4) Distância incompatível com o tempo
  const duracaoMinimaEsperada = distanciaKm * (DURACAO_MINIMA_POR_KM_MIN[tipo] ?? 1);
  if (distanciaKm > 0.3 && duracaoMin < duracaoMinimaEsperada * 0.5) motivos.add(MOTIVO_FRAUDE.DISTANCIA_INCOMPATIVEL);

  // 5) Teletransporte
  for (let i = 1; i < pontos.length; i += 1) {
    const a = pontos[i - 1];
    const b = pontos[i];
    if (typeof a.timestamp !== 'number' || typeof b.timestamp !== 'number') continue;
    const segundos = (b.timestamp - a.timestamp) / 1000;
    if (segundos <= 0 || segundos > TEMPO_MAX_TELETRANSPORTE_SEG) continue;
    if (distanciaEntrePontos(a, b) > DISTANCIA_TELETRANSPORTE_KM) {
      motivos.add(MOTIVO_FRAUDE.TELETRANSPORTE);
      break;
    }
  }

  // 6) Padrão anormal (sinal fraco)
  if (distanciaKm >= DISTANCIA_MINIMA_PARA_PADRAO_KM && pontos.length >= 20) {
    const velocidades = [];
    for (let i = 1; i < pontos.length; i += 1) {
      const a = pontos[i - 1];
      const b = pontos[i];
      if (typeof a.timestamp !== 'number' || typeof b.timestamp !== 'number') continue;
      const v = velocidadeKmH(a, b);
      if (Number.isFinite(v) && v > 0) velocidades.push(v);
    }
    if (velocidades.length >= 15) {
      const { desvio, media } = desvioPadrao(velocidades);
      const coeficiente = media > 0 ? desvio / media : 0;
      if (coeficiente < VARIACAO_MINIMA_VELOCIDADE_COEFICIENTE) motivos.add(MOTIVO_FRAUDE.PADRAO_ANORMAL);
    }
  }

  // 7) Duplicada (comparação com "agora", como na app)
  const duplicada = historicoRecente.some(anterior => {
    if (anterior.tipo !== tipo) return false;
    const minutosDesde = (agoraMs - new Date(anterior.data).getTime()) / 60000;
    if (minutosDesde < 0 || minutosDesde > JANELA_DUPLICADO_MIN) return false;
    const mesmaDistancia = Math.abs((anterior.distanciaKm ?? -999) - distanciaKm) <= TOLERANCIA_DISTANCIA_KM;
    const mesmaDuracao = Math.abs((anterior.duracaoMin ?? -999) - duracaoMin) <= TOLERANCIA_DURACAO_MIN;
    return mesmaDistancia && mesmaDuracao;
  });
  if (duplicada) motivos.add(MOTIVO_FRAUDE.ACTIVIDADE_DUPLICADA);

  // 8) Distância guardada vs distância recalculada do percurso
  if (pontos.length > 1) {
    const distanciaRecalculada = distanciaTotal(pontos);
    if (Math.abs(distanciaRecalculada - distanciaKm) > Math.max(0.1, distanciaKm * 0.15)) {
      motivos.add(MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO);
    }
  }

  // "Padrão anormal" sozinho não invalida (ver app).
  const outros = new Set(motivos);
  outros.delete(MOTIVO_FRAUDE.PADRAO_ANORMAL);
  return { valida: outros.size === 0, motivos: Array.from(motivos) };
}

/**
 * Duplicada / sobreposta em relação a actividades do MESMO utilizador que chegaram ao
 * servidor ANTES desta ("quem chega primeiro, paga primeiro"). Comparar só com as que
 * chegaram antes dá sempre o mesmo resultado, seja qual for a ordem de processamento -
 * e não sinaliza as duas ao mesmo tempo.
 *
 * @param {{tipo:string,inicioMs:number,fimMs:number,distanciaKm:number,duracaoMin:number}} actual
 * @param {Array<{id:string,tipo:string,inicioMs:number,fimMs:number,distanciaKm:number,duracaoMin:number}>} outras
 */
function verificarConflitos(actual, outras = []) {
  const motivos = new Set();
  outras.forEach(o => {
    if (o.tipo === actual.tipo && Math.abs(o.inicioMs - actual.inicioMs) <= JANELA_DUPLICADO_MIN * 60000) {
      const mesmaDistancia = Math.abs((o.distanciaKm ?? -999) - actual.distanciaKm) <= TOLERANCIA_DISTANCIA_KM;
      const mesmaDuracao = Math.abs((o.duracaoMin ?? -999) - actual.duracaoMin) <= TOLERANCIA_DURACAO_MIN;
      if (mesmaDistancia && mesmaDuracao) motivos.add(MOTIVO_FRAUDE.ACTIVIDADE_DUPLICADA);
    }
    const sobreposicao = Math.min(o.fimMs, actual.fimMs) - Math.max(o.inicioMs, actual.inicioMs);
    if (sobreposicao > TOLERANCIA_SOBREPOSICAO_MS) motivos.add(MOTIVO_FRAUDE.SOBREPOSICAO_TEMPORAL);
  });
  return [...motivos];
}

/**
 * Verificações que exigem o percurso bruto e os instantes declarados.
 * Tudo o que aqui falha é, no fundo, "os dados guardados não correspondem ao percurso".
 */
function verificarIntegridade({ pontos, problemasPercurso = [], tipo, inicioMs, fimMs, duracaoSeg, distanciaKm }) {
  const motivos = new Set();
  if (problemasPercurso.length > 0) motivos.add(MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO);

  // Duração declarada maior do que o tempo decorrido entre início e fim: impossível.
  const decorridoSeg = (fimMs - inicioMs) / 1000;
  if (duracaoSeg > decorridoSeg + TOLERANCIA_DURACAO_SEG) motivos.add(MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO);

  // Distância declarada sem percurso que a sustente.
  if (pontos.length < 2 && distanciaKm > DISTANCIA_SEM_PERCURSO_KM) motivos.add(MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO);

  if (pontos.length >= 2) {
    const semInstante = pontos.some(p => typeof p.timestamp !== 'number');
    if (semInstante) motivos.add(MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO);

    // Instantes dentro da actividade e por ordem.
    const fora = pontos.some(
      p => typeof p.timestamp === 'number'
        && (p.timestamp < inicioMs - TOLERANCIA_INSTANTES_MS || p.timestamp > fimMs + TOLERANCIA_INSTANTES_MS),
    );
    if (fora) motivos.add(MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO);

    const limite = (VELOCIDADE_MAXIMA_KMH[tipo] ?? VELOCIDADE_MAXIMA_KMH.CICLISMO) * MARGEM_VELOCIDADE;
    for (let i = 1; i < pontos.length; i += 1) {
      const a = pontos[i - 1];
      const b = pontos[i];
      if (typeof a.timestamp !== 'number' || typeof b.timestamp !== 'number') continue;
      const d = distanciaEntrePontos(a, b);
      if (b.timestamp < a.timestamp) {
        motivos.add(MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO);
      } else if (d > DISTANCIA_MINIMA_SALTO_KM) {
        // Mesmo instante com deslocação, ou velocidade acima do limite entre dois pontos.
        if (b.timestamp === a.timestamp || velocidadeKmH(a, b) > limite) motivos.add(MOTIVO_FRAUDE.VELOCIDADE_IMPOSSIVEL);
      }
    }
  }
  return [...motivos];
}

/**
 * Decisão final sobre uma actividade. Devolve a distância RECALCULADA (é a que paga) e a
 * duração aceite (nunca maior do que o tempo decorrido).
 *
 * @param {object} p
 * @param {object} p.actividade     campos já convertidos: tipo, inicioMs, fimMs, duracaoSeg,
 *                                  distanciaKm, contadoresGps, percursoReduzido
 * @param {Array}  p.pontos         percurso reconstruído
 * @param {string[]} p.problemasPercurso
 * @param {Array}  p.outras         actividades anteriores do utilizador (ver verificarConflitos)
 */
function avaliarActividade({ actividade, pontos, problemasPercurso = [], outras = [] }) {
  const { tipo, inicioMs, fimMs, distanciaKm: distanciaDeclaradaKm } = actividade;
  const decorridoSeg = Math.max(1, Math.round((fimMs - inicioMs) / 1000));
  const duracaoSeg = Math.max(1, Math.min(Math.round(actividade.duracaoSeg), decorridoSeg));
  const duracaoMin = Math.max(1, Math.round(duracaoSeg / 60));
  const duracaoMinDeclarada = Math.max(1, Math.round(actividade.duracaoSeg / 60));
  const distanciaRecalculadaKm = pontos.length > 1 ? distanciaTotal(pontos) : 0;

  // Percurso reduzido (> 20 000 pontos): os "recebidos" já não se comparam com os guardados.
  const recebidos = actividade.percursoReduzido ? pontos.length : actividade.contadoresGps?.recebidos ?? pontos.length;

  const base = verificarFraude({
    pontos,
    tipo,
    distanciaKm: distanciaDeclaradaKm,
    duracaoMin: duracaoMinDeclarada,
    totalPontosRecebidos: recebidos,
    totalPontosFicticios: actividade.contadoresGps?.ficticios ?? 0,
  });

  const motivos = new Set(base.motivos);
  verificarIntegridade({
    pontos, problemasPercurso, tipo, inicioMs, fimMs, duracaoSeg: actividade.duracaoSeg, distanciaKm: distanciaDeclaradaKm,
  }).forEach(m => motivos.add(m));
  verificarConflitos(
    { tipo, inicioMs, fimMs, distanciaKm: distanciaDeclaradaKm, duracaoMin: duracaoMinDeclarada },
    outras,
  ).forEach(m => motivos.add(m));

  const outrosMotivos = new Set(motivos);
  outrosMotivos.delete(MOTIVO_FRAUDE.PADRAO_ANORMAL);
  return {
    valida: outrosMotivos.size === 0,
    motivos: [...motivos],
    // O que paga é SEMPRE o que o servidor mediu, não o que o telemóvel declarou.
    distanciaKm: Math.round(distanciaRecalculadaKm * 1000) / 1000,
    duracaoSeg,
    duracaoMin,
  };
}

module.exports = {
  MOTIVO_FRAUDE,
  verificarFraude,
  verificarConflitos,
  verificarIntegridade,
  avaliarActividade,
};
