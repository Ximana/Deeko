'use strict';

/**
 * Regras de pontuação no SERVIDOR (Fase 4).
 *
 * A fonte de verdade é o documento `configuracao/regrasPontuacao` (só um administrador o
 * escreve - Fase 5). Este módulo:
 *   - define os valores por omissão (os mesmos de src/utils/regrasPontuacao.js);
 *   - valida o documento (um valor inválido NUNCA chega ao cálculo: cai no valor por omissão);
 *   - calcula os pontos de uma actividade, com os limites anti-abuso.
 *
 * Tipos de transacção do livro de pontos: os mesmos que a app já mostra
 * (EcraCarteiraPontos / EcraHistoricoPontos).
 */

const TIPO_TRANSACCAO = {
  GANHO_ACTIVIDADE: 'GANHO_ACTIVIDADE',
  BONUS_STREAK: 'BONUS_STREAK',
  BONUS_META_DESAFIO: 'BONUS_META_DESAFIO',
  BONUS_PARTICIPACAO_EVENTO: 'BONUS_PARTICIPACAO_EVENTO',
  BONUS_ACTIVIDADE_PATROCINADA: 'BONUS_ACTIVIDADE_PATROCINADA',
  // Fase 14: recompensa de indicação (functions/convites). Fora do ranking: não se sobe ao topo a convidar.
  BONUS_CONVITE: 'BONUS_CONVITE', // quem convidou
  BONUS_CONVIDADO: 'BONUS_CONVIDADO', // quem entrou com o código
  // Previstos para fases seguintes / acções de administração:
  GASTO_RECOMPENSA: 'GASTO_RECOMPENSA', // Fase 10: resgate de uma recompensa (negativo)
  ESTORNO_RESGATE: 'ESTORNO_RESGATE', // Fase 10: resgate cancelado, devolve EXACTAMENTE os pontos gastos (positivo)
  AJUSTE_ADMIN: 'AJUSTE_ADMIN', // Fase 5
  ESTORNO: 'ESTORNO', // eliminar/rever uma actividade
};

const REGRAS_OMISSAO = {
  versao: 1,
  pontosPorKm: { CORRIDA: 20, CICLISMO: 10, CAMINHADA: 20 },
  pontosPorKmOmissao: 15,
  pontosPorMinuto: 1,
  pontosPorActividadeConcluida: 5,
  pontosPorConsistencia: { diasSeguidosMinimo: 3, pontos: 15 },
  pontosPorDesafio: 50,
  pontosPorParticipacaoEvento: 30,
  bonusActividadePatrocinada: { multiplicador: 1.5 },
  // Uma actividade sinalizada não paga distância nem bónus; paga ou não o tempo (como a app
  // sempre explicou ao utilizador). Pôr `false` retira-lhe todos os pontos.
  sinalizadas: { pagaTempo: true },
  // Tectos anti-abuso. Sem eles, deixar uma actividade a gravar durante 48 h pagava 2880 pontos.
  limites: { minutosMaxPorActividade: 300, pontosMaxPorActividade: 2500, pontosMaxPorDia: 4000 },
};

const eNumero = v => typeof v === 'number' && Number.isFinite(v);
const numeroEntre = (v, min, max, omissao) => (eNumero(v) && v >= min && v <= max ? v : omissao);
const inteiroEntre = (v, min, max, omissao) => (Number.isInteger(v) && v >= min && v <= max ? v : omissao);
const objecto = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/**
 * Documento (ou nada) -> regras efectivas. Nunca lança: o que for inválido volta ao valor
 * por omissão e fica registado em `avisos` (para o log).
 */
function normalizarRegras(bruto) {
  const o = REGRAS_OMISSAO;
  const b = objecto(bruto);
  const avisos = [];
  const pk = objecto(b.pontosPorKm);
  const cons = objecto(b.pontosPorConsistencia);
  const pat = objecto(b.bonusActividadePatrocinada);
  const sin = objecto(b.sinalizadas);
  const lim = objecto(b.limites);

  const regras = {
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

  // Aviso de qualquer campo presente que tenha sido substituído.
  const comparar = (caminho, dado, usado) => {
    if (dado !== undefined && dado !== usado) avisos.push(`${caminho}: valor inválido (${JSON.stringify(dado)}), usado ${usado}`);
  };
  comparar('pontosPorMinuto', b.pontosPorMinuto, regras.pontosPorMinuto);
  comparar('pontosPorActividadeConcluida', b.pontosPorActividadeConcluida, regras.pontosPorActividadeConcluida);
  comparar('pontosPorKm.CORRIDA', pk.CORRIDA, regras.pontosPorKm.CORRIDA);
  comparar('pontosPorKm.CICLISMO', pk.CICLISMO, regras.pontosPorKm.CICLISMO);
  comparar('pontosPorKm.CAMINHADA', pk.CAMINHADA, regras.pontosPorKm.CAMINHADA);
  comparar('limites.pontosMaxPorDia', lim.pontosMaxPorDia, regras.limites.pontosMaxPorDia);
  return { regras, avisos };
}

/**
 * Pontos de uma actividade, por transacção. Igual (com os mesmos nomes) a
 * `calcularPontosActividade` de src/utils/regrasPontuacao.js - a app usa-a só como estimativa.
 *
 * @param {object} p
 * @param {string} p.tipo
 * @param {number} p.distanciaKm      já RECALCULADA pelo servidor
 * @param {number} p.duracaoMin
 * @param {boolean} p.valida          resultado da verificação anti-fraude
 * @param {number} [p.diasConsistentesSeguidos] sequência INCLUINDO o dia desta actividade
 * @param {boolean} [p.primeiraDoDia] só a primeira actividade válida do dia paga o bónus de consistência
 * @param {boolean} [p.patrocinada]   decidido pelo SERVIDOR (nunca pelo telemóvel)
 * @param {number} [p.pontosJaHoje]   já creditados neste dia (tecto diário)
 * @param {object} p.regras           saída de normalizarRegras
 * @returns {{ total:number, transaccoes:Array<{tipo:string,pontos:number}>, limitadaPorTecto:boolean }}
 */
function calcularPontos({
  tipo,
  distanciaKm,
  duracaoMin,
  valida = true,
  diasConsistentesSeguidos = 0,
  primeiraDoDia = true,
  patrocinada = false,
  pontosJaHoje = 0,
  regras = REGRAS_OMISSAO,
}) {
  const lim = regras.limites ?? REGRAS_OMISSAO.limites;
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

  // Tecto diário: corta pela ordem (o ganho da actividade primeiro, depois os bónus).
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

module.exports = { TIPO_TRANSACCAO, REGRAS_OMISSAO, normalizarRegras, calcularPontos };
