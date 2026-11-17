'use strict';
const { criarBd } = require('./bdFalsa');
const { criarServico } = require('../pontuacao/servico');
const { distanciaTotal } = require('../pontuacao/geo');

/** Gerador pseudo-aleatório determinístico (os testes não podem ser instáveis). */
function aleatorio(semente = 1) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KM_POR_GRAU_LAT = 111.19;

/**
 * Percurso de uma pessoa a deslocar-se para norte, com a variação natural de passo.
 * @param {object} p
 * @param {number} p.inicioMs
 * @param {number} p.duracaoSeg
 * @param {number} p.velocidadeKmH   média
 * @param {number} [p.variacao=0.25] variação aleatória da velocidade (0 = constante, "perfeito demais")
 * @param {number} [p.intervaloSeg=5]
 * @param {number} [p.ruidoLon] ruído lateral (0 = linha recta perfeita)
 */
function gerarPercurso({ inicioMs, duracaoSeg, velocidadeKmH, variacao = 0.25, intervaloSeg = 5, semente = 7, ruidoLon = 0.00002, latInicial = -8.8137, lonInicial = 13.2302 }) {
  const rnd = aleatorio(semente);
  const pontos = [];
  let lat = latInicial;
  for (let t = 0; t <= duracaoSeg; t += intervaloSeg) {
    pontos.push({
      latitude: Math.round(lat * 1e6) / 1e6,
      longitude: lonInicial + (rnd() - 0.5) * ruidoLon,
      timestamp: inicioMs + t * 1000,
      precisao: 8,
      altitude: 12 + Math.sin(t / 60),
    });
    const v = velocidadeKmH * (1 + (rnd() - 0.5) * 2 * variacao);
    lat += (v * (intervaloSeg / 3600)) / KM_POR_GRAU_LAT;
  }
  return pontos;
}

// Mesmo formato de src/utils/percurso.js (5 inteiros por ponto, 500 pontos por segmento).
const codificar = p => [
  Math.round(p.latitude * 1e6),
  Math.round(p.longitude * 1e6),
  Math.round(p.timestamp ?? 0),
  p.precisao != null ? Math.round(p.precisao * 10) : null,
  p.altitude != null ? Math.round(p.altitude * 10) : null,
];
function dividir(pontos, porSegmento = 500) {
  const seg = [];
  for (let i = 0, n = 0; i < pontos.length; i += porSegmento, n += 1) {
    const fatia = pontos.slice(i, i + porSegmento);
    seg.push({ n, qtd: fatia.length, de: fatia[0].timestamp, ate: fatia[fatia.length - 1].timestamp, pts: fatia.flatMap(codificar) });
  }
  return seg;
}

const idSegmento = n => String(n).padStart(3, '0');

/** Utilizador como o cria o registo (campos de gamificação a zero). */
function criarUtilizador(bd, uid, extra = {}) {
  bd.escrever(`utilizadores/${uid}`, {
    uid, nome: 'Ana Costa', saldoPontos: 0, totalActividades: 0, diasConsistentesSeguidos: 0, desafiosConcluidos: 0, ...extra,
  });
}

/**
 * Escreve uma actividade tal como a app a envia (PENDENTE) + os segmentos.
 * `declarado` permite mentir sobre qualquer campo (cliente alterado).
 */
function criarActividade(bd, uid, {
  sufixo = 'a1',
  tipo = 'CORRIDA',
  inicioMs,
  duracaoSeg = 1800,
  velocidadeKmH = 10,
  variacao = 0.25,
  pontos = null,
  declarado = {},
  criadoMs = null,
  titulo = 'Kibidi matinal',
  semSegmentos = false,
  semente = 7,
} = {}) {
  const id = `${uid}-${sufixo}`;
  const percurso = pontos ?? gerarPercurso({ inicioMs, duracaoSeg, velocidadeKmH, variacao, semente });
  const km = Math.round(distanciaTotal(percurso) * 100) / 100; // a app arredonda a 2 casas
  const segmentos = dividir(percurso);
  const fimMs = inicioMs + duracaoSeg * 1000;
  bd.escrever(`actividades/${id}`, {
    utilizadorId: uid, tipo, titulo,
    inicio: new Date(inicioMs), fim: new Date(fimMs),
    duracaoSeg, duracaoMin: Math.max(1, Math.round(duracaoSeg / 60)),
    distanciaKm: km,
    ritmoMedioSegKm: null, velocidadeMediaKmH: null, velocidadeMaximaKmH: null, elevacaoGanhoM: null, calorias: null,
    splits: [],
    resumoPercurso: { numPontos: percurso.length, numSegmentos: segmentos.length, polilinha: [] },
    percursoReduzido: false,
    contadoresGps: { recebidos: percurso.length, ficticios: 0 },
    verificacaoLocal: { valida: true, motivos: [] },
    pontosEstimados: 9999, // o servidor ignora o que o telemóvel "estima"
    origem: 'APP', versaoApp: '1.0.0', plataforma: 'android',
    estadoValidacao: 'PENDENTE', eliminada: false,
    criadoEm: new Date(criadoMs ?? fimMs + 1000),
    ...declarado,
  });
  if (!semSegmentos) segmentos.forEach(s => bd.escrever(`actividades/${id}/segmentos/${idSegmento(s.n)}`, s));
  return { id, km, percurso, segmentos, fimMs };
}

function preparar({ agoraMs = Date.UTC(2026, 9, 29, 12, 0, 0), patrocinada = false } = {}) {
  let relogio = agoraMs;
  const bd = criarBd();
  const avisos = [];
  const servico = criarServico({
    db: bd,
    agora: () => relogio,
    resolverPatrocinio: async () => patrocinada,
    log: { info() {}, warn: (...a) => avisos.push(a.join(' ')), error: (...a) => avisos.push(a.join(' ')) },
  });
  return { bd, servico, avisos, avancar: ms => { relogio += ms; }, agora: () => relogio };
}

/** Soma do livro de um utilizador. */
const somaDoLivro = (bd, uid) => bd.listar(`utilizadores/${uid}/transaccoes`).reduce((s, t) => s + t.pontos, 0);
const livro = (bd, uid) => bd.listar(`utilizadores/${uid}/transaccoes`).sort((a, b) => a.seq - b.seq);

module.exports = { aleatorio, gerarPercurso, dividir, criarUtilizador, criarActividade, preparar, somaDoLivro, livro, idSegmento };
