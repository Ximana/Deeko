/**
 * Regras de pontuação - lado da APP (Fase 4).
 *
 * A fonte de verdade é o documento `configuracao/regrasPontuacao` do Firestore (só um
 * administrador o altera - Fase 5), lido por `services/firebase/pontos.js`. O que está
 * aqui serve para DUAS coisas e nenhuma decide pontos:
 *   1. valores por omissão, para a app funcionar antes de ler a configuração e sem rede;
 *   2. a ESTIMATIVA mostrada ao terminar uma actividade ("pontos estimados"), que o
 *      servidor confirma - ou corrige - assim que valida o percurso.
 *
 * Quem credita pontos é a Cloud Function `aoCriarActividade` (functions/pontuacao/). O
 * cálculo é o MESMO (functions/pontuacao/regras.js): `__tests__/paridadeServidor.test.js`
 * garante que as duas cópias dão sempre o mesmo resultado.
 *
 * Tipos de transacção: os mesmos do livro de pontos (utilizadores/{uid}/transaccoes).
 */

export const TIPO_TRANSACCAO = {
  GANHO_ACTIVIDADE: 'GANHO_ACTIVIDADE',
  BONUS_STREAK: 'BONUS_STREAK',
  BONUS_META_DESAFIO: 'BONUS_META_DESAFIO',
  BONUS_PARTICIPACAO_EVENTO: 'BONUS_PARTICIPACAO_EVENTO',
  BONUS_ACTIVIDADE_PATROCINADA: 'BONUS_ACTIVIDADE_PATROCINADA',
  BONUS_CONVITE: 'BONUS_CONVITE',
  BONUS_CONVIDADO: 'BONUS_CONVIDADO',
  GASTO_RECOMPENSA: 'GASTO_RECOMPENSA',
  ESTORNO_RESGATE: 'ESTORNO_RESGATE',
  AJUSTE_ADMIN: 'AJUSTE_ADMIN',
  ESTORNO: 'ESTORNO',
};

export const REGRAS_PONTUACAO_OMISSAO = {
  versao: 1,
  // Pontos por km, por tipo - o ciclismo rende menos por km (mais distância para o mesmo esforço).
  pontosPorKm: { CORRIDA: 20, CICLISMO: 10, CAMINHADA: 20 },
  pontosPorKmOmissao: 15,
  // Base por minuto: o tempo de esforço também conta.
  pontosPorMinuto: 1,
  // Bónus fixo por cada actividade VÁLIDA concluída (recompensa o hábito de começar).
  // (Estava definido mas nunca era somado: corrigido na Fase 4.)
  pontosPorActividadeConcluida: 5,
  // A partir de X dias seguidos, +N pontos - uma vez por dia (na 1.ª actividade válida do dia).
  pontosPorConsistencia: { diasSeguidosMinimo: 3, pontos: 15 },
  pontosPorDesafio: 50, // Fase 6
  pontosPorParticipacaoEvento: 30, // Fase 9
  // Actividade patrocinada: multiplicador sobre os pontos da actividade. Quem decide se uma
  // actividade é patrocinada é o SERVIDOR (Fase 10) - nunca o telemóvel.
  bonusActividadePatrocinada: { multiplicador: 1.5 },
  // Uma actividade sinalizada não paga distância nem bónus; paga (ou não) o tempo.
  sinalizadas: { pagaTempo: true },
  // Tectos anti-abuso.
  limites: { minutosMaxPorActividade: 300, pontosMaxPorActividade: 2500, pontosMaxPorDia: 4000 },
};

const eNumero = v => typeof v === 'number' && Number.isFinite(v);
const numeroEntre = (v, min, max, omissao) => (eNumero(v) && v >= min && v <= max ? v : omissao);
const inteiroEntre = (v, min, max, omissao) => (Number.isInteger(v) && v >= min && v <= max ? v : omissao);
const objecto = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/**
 * Documento lido do servidor -> regras efectivas. Nunca lança: o que for inválido (ou faltar)
 * volta ao valor por omissão. Mesmos limites que functions/pontuacao/regras.js.
 */
export function normalizarRegras(bruto) {
  const o = REGRAS_PONTUACAO_OMISSAO;
  const b = objecto(bruto);
  const pk = objecto(b.pontosPorKm);
  const cons = objecto(b.pontosPorConsistencia);
  const pat = objecto(b.bonusActividadePatrocinada);
  const sin = objecto(b.sinalizadas);
  const lim = objecto(b.limites);
  return {
    versao: inteiroEntre(b.versao, 1, 1e9, o.versao),
    pontosPorKm: {
      CORRIDA: numeroEntre(pk.CORRIDA, 0, 1000, o.pontosPorKm.CORRIDA),
      CICLISMO: numeroEntre(pk.CICLISMO, 0, 1000, o.pontosPorKm.CICLISMO),
      CAMINHADA: numeroEntre(pk.CAMINHADA, 0, 1000, o.pontosPorKm.CAMINHADA),
    },
    pontosPorKmOmissao: numeroEntre(b.pontosPorKmOmissao, 0, 1000, o.pontosPorKmOmissao),
    pontosPorMinuto: numeroEntre(b.pontosPorMinuto, 0, 100, o.pontosPorMinuto),
    pontosPorActividadeConcluida: numeroEntre(b.pontosPorActividadeConcluida, 0, 10000, o.pontosPorActividadeConcluida),
    pontosPorConsistencia: {
      diasSeguidosMinimo: inteiroEntre(cons.diasSeguidosMinimo, 1, 366, o.pontosPorConsistencia.diasSeguidosMinimo),
      pontos: numeroEntre(cons.pontos, 0, 10000, o.pontosPorConsistencia.pontos),
    },
    pontosPorDesafio: numeroEntre(b.pontosPorDesafio, 0, 100000, o.pontosPorDesafio),
    pontosPorParticipacaoEvento: numeroEntre(b.pontosPorParticipacaoEvento, 0, 100000, o.pontosPorParticipacaoEvento),
    bonusActividadePatrocinada: { multiplicador: numeroEntre(pat.multiplicador, 1, 10, o.bonusActividadePatrocinada.multiplicador) },
    sinalizadas: { pagaTempo: typeof sin.pagaTempo === 'boolean' ? sin.pagaTempo : o.sinalizadas.pagaTempo },
    limites: {
      minutosMaxPorActividade: numeroEntre(lim.minutosMaxPorActividade, 1, 2880, o.limites.minutosMaxPorActividade),
      pontosMaxPorActividade: numeroEntre(lim.pontosMaxPorActividade, 1, 1e6, o.limites.pontosMaxPorActividade),
      pontosMaxPorDia: numeroEntre(lim.pontosMaxPorDia, 1, 1e6, o.limites.pontosMaxPorDia),
    },
  };
}

/**
 * Pontos de uma actividade, por tipo de transacção. Na app é só uma ESTIMATIVA (não conhece
 * os pontos já ganhos hoje nem decide se a actividade é patrocinada).
 *
 * @param {object} params
 * @param {string} params.tipo
 * @param {number} params.distanciaKm
 * @param {number} params.duracaoMin
 * @param {boolean} params.valida - resultado da verificação anti-fraude
 * @param {number} [params.diasConsistentesSeguidos] - sequência INCLUINDO o dia desta actividade
 * @param {boolean} [params.primeiraDoDia=true]
 * @param {boolean} [params.patrocinada=false]
 * @param {number} [params.pontosJaHoje=0]
 * @param {object} [params.regras]
 * @returns {{ total: number, transaccoes: Array<{tipo: string, pontos: number}>, limitadaPorTecto: boolean }}
 */
export function calcularPontosActividade({
  tipo,
  distanciaKm,
  duracaoMin,
  valida = true,
  diasConsistentesSeguidos = 0,
  primeiraDoDia = true,
  patrocinada = false,
  pontosJaHoje = 0,
  regras = REGRAS_PONTUACAO_OMISSAO,
}) {
  const lim = regras.limites ?? REGRAS_PONTUACAO_OMISSAO.limites;
  const pagaTempo = valida || regras.sinalizadas?.pagaTempo !== false;
  if (!valida && !pagaTempo) return { total: 0, transaccoes: [], limitadaPorTecto: false };

  const minutos = Math.min(Math.max(0, duracaoMin), lim.minutosMaxPorActividade);
  const pontosDistancia = valida ? distanciaKm * (regras.pontosPorKm[tipo] ?? regras.pontosPorKmOmissao ?? 15) : 0;
  const pontosTempo = minutos * regras.pontosPorMinuto;
  const pontosFixos = valida ? regras.pontosPorActividadeConcluida : 0;
  let ganho = Math.max(1, Math.round(pontosDistancia + pontosTempo + pontosFixos));
  let limitada = false;
  if (ganho > lim.pontosMaxPorActividade) {
    ganho = lim.pontosMaxPorActividade;
    limitada = true;
  }

  const entradas = [{ tipo: TIPO_TRANSACCAO.GANHO_ACTIVIDADE, pontos: ganho }];
  if (valida && patrocinada) {
    const extra = Math.round(ganho * (regras.bonusActividadePatrocinada.multiplicador - 1));
    if (extra > 0) entradas.push({ tipo: TIPO_TRANSACCAO.BONUS_ACTIVIDADE_PATROCINADA, pontos: extra });
  }
  if (valida && primeiraDoDia && diasConsistentesSeguidos >= regras.pontosPorConsistencia.diasSeguidosMinimo
    && regras.pontosPorConsistencia.pontos > 0) {
    entradas.push({ tipo: TIPO_TRANSACCAO.BONUS_STREAK, pontos: regras.pontosPorConsistencia.pontos });
  }

  let restante = Math.max(0, lim.pontosMaxPorDia - Math.max(0, pontosJaHoje));
  const transaccoes = [];
  entradas.forEach(e => {
    const pontos = Math.min(e.pontos, restante);
    if (pontos < e.pontos) limitada = true;
    restante -= pontos;
    if (pontos > 0) transaccoes.push({ tipo: e.tipo, pontos });
  });
  return { total: transaccoes.reduce((s, t) => s + t.pontos, 0), transaccoes, limitadaPorTecto: limitada };
}

export default { REGRAS_PONTUACAO_OMISSAO, TIPO_TRANSACCAO, normalizarRegras, calcularPontosActividade };
