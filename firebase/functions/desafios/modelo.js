'use strict';

/**
 * Desafios (Babulo) e conquistas - regras PURAS (Fase 6). Sem Firebase: testa-se directamente.
 *
 * MODELO
 *   desafios/{id}                                   (gerido no back-office - Fase 5)
 *       titulo, tipo, unidade, ambito, meta, tiposActividade, inicio, fim, pontosBonus, estado
 *       + contadores que SÓ o servidor escreve: numParticipantes, numConcluidos, progressoEquipa
 *   desafios/{id}/participantes/{uid}               progresso de cada participante
 *       uid, desafioId, estado (EM_CURSO | CONCLUIDO), progresso, numActividades,
 *       entrouEm, concluidoEm, pontosCreditados, actualizadoEm
 *   desafios/{id}/participantes/{uid}/contribuicoes/{actividadeId}
 *       actividadeId, valor, em       <- o que ESSA actividade deu ao desafio
 *   conquistas/{id}                                 definição (back-office): tipo + limiar
 *   utilizadores/{uid}/conquistas/{id}              o que o utilizador já obteve (cópia da definição)
 *
 * PORQUÊ "CONTRIBUIÇÕES"? O progresso é a SOMA das contribuições, uma por actividade. Cada
 * evento sobre uma actividade (validada, eliminada, aprovada/rejeitada por um moderador,
 * reavaliada) recalcula O QUE ELA VALE e acerta a diferença: reprocessar 5 vezes, em série ou ao
 * mesmo tempo, dá sempre o mesmo resultado e eliminar uma actividade retira exactamente o que ela
 * deu. O custo de cada evento é constante (não se relêem as actividades todas).
 *
 * O QUE CONTA PARA UM DESAFIO (e porquê)
 *   - Só actividades VÁLIDAS (o servidor já as verificou - Fase 4). Sinalizadas não contam;
 *     se um moderador as aprovar passam a contar, se rejeitar deixam de contar.
 *   - A distância é a RECALCULADA pelo servidor (`distanciaValidadaKm`), nunca a declarada.
 *   - Histórico migrado do telemóvel (origem MIGRADA) nunca conta: não é verificável.
 *   - A actividade tem de COMEÇAR depois de o utilizador entrar no desafio e dentro do período.
 *     (Regra simples de explicar e que não depende da hora a que a actividade chega ao servidor:
 *     uma actividade gravada offline conta se começou depois de entrar, mesmo que sincronize
 *     horas depois.)
 *   - Tem de ter chegado ao servidor até 3 dias depois do fim do desafio (GRACA_SINCRONIZACAO_MS):
 *     passado esse prazo o resultado fica CONGELADO (evita alterar um desafio já encerrado).
 *   - Só os tipos de actividade do desafio (`tiposActividade`).
 *   - Desafios de NÚMERO DE ACTIVIDADES: cada actividade tem de durar pelo menos 5 minutos.
 *   - Desafios de TEMPO: respeitam o tecto de minutos por actividade das regras de pontuação.
 */

const TIPOS_ACTIVIDADE = ['CORRIDA', 'CICLISMO', 'CAMINHADA'];
const TIPOS_DESAFIO = { DISTANCIA: 'km', NUMERO_ACTIVIDADES: 'actividades', TEMPO_ACTIVO: 'min' };
const AMBITOS = ['INDIVIDUAL', 'EQUIPA'];

const ESTADO_PARTICIPACAO = { EM_CURSO: 'EM_CURSO', CONCLUIDO: 'CONCLUIDO' };

const DIA_MS = 24 * 60 * 60 * 1000;
const GRACA_SINCRONIZACAO_MS = 3 * DIA_MS;
const DURACAO_MINIMA_CONTAGEM_MIN = 5;
const MINUTOS_MAX_POR_ACTIVIDADE_OMISSAO = 300;

/** Marcos que uma conquista pode medir. `inteiro`/`max` são os limites do limiar no back-office. */
const TIPOS_CONQUISTA = {
  TOTAL_ACTIVIDADES: { rotulo: 'Número de actividades', unidade: 'actividades', inteiro: true, max: 100000 },
  DISTANCIA_TOTAL: { rotulo: 'Distância acumulada', unidade: 'km', inteiro: false, max: 100000 },
  DISTANCIA_ACTIVIDADE: { rotulo: 'Distância numa só actividade', unidade: 'km', inteiro: false, max: 1000 },
  SEQUENCIA_DIAS: { rotulo: 'Dias seguidos com actividade', unidade: 'dias', inteiro: true, max: 3650 },
  DESAFIOS_CONCLUIDOS: { rotulo: 'Desafios concluídos', unidade: 'desafios', inteiro: true, max: 1000 },
};
const ESTADOS_CONQUISTA = ['RASCUNHO', 'ACTIVO', 'INACTIVO'];
/** Categoria ("classe") do troféu: só muda o aspecto na app (cor do aro e selo). */
const CATEGORIAS_CONQUISTA = ['BRONZE', 'PRATA', 'OURO', 'ESPECIAL'];

/** Ícones (Feather) que a app sabe desenhar - o back-office só deixa escolher destes. */
const ICONES_CONQUISTA = [
  'flag', 'zap', 'map', 'map-pin', 'sunrise', 'sun', 'moon', 'award', 'target', 'star', 'heart', 'trending-up',
  'clock', 'calendar', 'compass', 'navigation', 'shield', 'thumbs-up', 'activity', 'users', 'gift', 'bar-chart-2',
  'anchor', 'feather', 'coffee', 'smile',
];

const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return null;
};
const arredondar = (n, casas = 3) => {
  const f = 10 ** casas;
  return Math.round(n * f) / f;
};
const numeroOu = (v, omissao = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : omissao);

/** O desafio já não aceita contribuições (fim + prazo de sincronização). */
const encerrado = (desafio, agoraMs) => {
  const fim = emMs(desafio.fim);
  return fim != null && agoraMs > fim + GRACA_SINCRONIZACAO_MS;
};

/** Intervalo em que uma actividade TEM de começar para contar: [de, ate[. */
function janelaDaParticipacao(desafio, participante) {
  const inicio = emMs(desafio.inicio) ?? 0;
  const entrou = emMs(participante?.entrouEm) ?? 0;
  return { deMs: Math.max(inicio, entrou), ateMs: emMs(desafio.fim) ?? 0 };
}

/**
 * Quanto vale uma actividade para um desafio, na unidade do desafio (0 = não conta).
 * `regras` = regras de pontuação efectivas (só se usa o tecto de minutos por actividade).
 */
function valorDaActividade(desafio, participante, a, regras = null) {
  if (!a || a.eliminada === true) return 0;
  if (a.estadoValidacao !== 'VALIDA' || a.origem === 'MIGRADA') return 0;
  const tipos = Array.isArray(desafio.tiposActividade) && desafio.tiposActividade.length ? desafio.tiposActividade : TIPOS_ACTIVIDADE;
  if (!tipos.includes(a.tipo)) return 0;

  const inicioMs = emMs(a.inicio);
  if (inicioMs == null) return 0;
  const { deMs, ateMs } = janelaDaParticipacao(desafio, participante);
  if (inicioMs < deMs || inicioMs >= ateMs) return 0;
  const chegouMs = emMs(a.criadoEm);
  if (chegouMs != null && chegouMs > ateMs + GRACA_SINCRONIZACAO_MS) return 0;

  const segundos = Math.max(0, numeroOu(a.duracaoValidadaSeg));
  switch (desafio.tipo) {
    case 'DISTANCIA':
      return arredondar(Math.max(0, numeroOu(a.distanciaValidadaKm)), 3);
    case 'NUMERO_ACTIVIDADES':
      return segundos / 60 >= DURACAO_MINIMA_CONTAGEM_MIN ? 1 : 0;
    case 'TEMPO_ACTIVO': {
      const tecto = numeroOu(regras?.limites?.minutosMaxPorActividade, MINUTOS_MAX_POR_ACTIVIDADE_OMISSAO);
      return arredondar(Math.min(segundos / 60, tecto), 2);
    }
    default:
      return 0;
  }
}

/** Campos da actividade que mudam o que ela vale para desafios/conquistas (filtra o trigger). */
const CAMPOS_RELEVANTES = ['estadoValidacao', 'eliminada', 'distanciaValidadaKm', 'duracaoValidadaSeg'];
const mudouParaDesafios = (antes, depois) => CAMPOS_RELEVANTES.some(c => (antes?.[c] ?? null) !== (depois?.[c] ?? null));

/** Pontos de bónus de um desafio: o do próprio desafio, ou o das regras de pontuação. */
const pontosDoDesafio = (desafio, regras) => Math.max(0, Math.round(numeroOu(desafio.pontosBonus ?? regras?.pontosPorDesafio, 0)));

// ----------------------------------------------------------------------------- conquistas
const actividadeValida = a => !!a && a.eliminada !== true && a.estadoValidacao === 'VALIDA' && a.origem !== 'MIGRADA';

/** O utilizador (contadores do servidor) e/ou a actividade acabada de validar atingem o marco? */
function criterioAtingido(conquista, { utilizador = null, actividade = null } = {}) {
  const limiar = numeroOu(conquista?.limiar, NaN);
  if (!Number.isFinite(limiar) || limiar <= 0) return false;
  const u = utilizador ?? {};
  switch (conquista.tipo) {
    case 'TOTAL_ACTIVIDADES': return numeroOu(u.totalActividades) >= limiar;
    case 'DISTANCIA_TOTAL': return numeroOu(u.distanciaTotalKm) >= limiar;
    case 'SEQUENCIA_DIAS': return numeroOu(u.diasConsistentesSeguidos) >= limiar;
    case 'DESAFIOS_CONCLUIDOS': return numeroOu(u.desafiosConcluidos) >= limiar;
    case 'DISTANCIA_ACTIVIDADE': return actividadeValida(actividade) && numeroOu(actividade.distanciaValidadaKm) >= limiar;
    default: return false;
  }
}

module.exports = {
  TIPOS_ACTIVIDADE, TIPOS_DESAFIO, AMBITOS, ESTADO_PARTICIPACAO,
  TIPOS_CONQUISTA, ESTADOS_CONQUISTA, CATEGORIAS_CONQUISTA, ICONES_CONQUISTA,
  DIA_MS, GRACA_SINCRONIZACAO_MS, DURACAO_MINIMA_CONTAGEM_MIN, MINUTOS_MAX_POR_ACTIVIDADE_OMISSAO,
  CAMPOS_RELEVANTES,
  emMs, arredondar, encerrado, janelaDaParticipacao, valorDaActividade, mudouParaDesafios, pontosDoDesafio,
  actividadeValida, criterioAtingido,
};
