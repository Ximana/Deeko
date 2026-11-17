'use strict';

/**
 * Dias e sequências (streak) - lógica pura.
 *
 * O "dia" de uma actividade é o dia civil em ANGOLA (UTC+1, sem horário de Verão) em que
 * ela TERMINOU. É uma constante (e não uma regra configurável) de propósito: mudá-la a meio
 * baralhava os documentos `utilizadores/{uid}/diasActivos/{dia}` já escritos.
 *
 * ESPELHA `src/utils/consistencia.js` da app.
 */

const FUSO_HORARIO_MIN = 60;
const DIA_MS = 24 * 60 * 60 * 1000;

/** ms -> 'AAAA-MM-DD' no fuso de Angola. */
function diaDe(ms) {
  return new Date(ms + FUSO_HORARIO_MIN * 60000).toISOString().slice(0, 10);
}

const paraUTC = dia => Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));

function diaAnterior(dia) {
  return new Date(paraUTC(dia) - DIA_MS).toISOString().slice(0, 10);
}

/**
 * Sequência de dias seguidos que TERMINA no dia mais recente da lista.
 * (Se a última actividade foi há 5 dias, a sequência "que ficou gravada" é a daquele dia;
 * a app é que decide se ainda está viva - ver `diasSeguidosActuais` na app.)
 */
function calcularSequencia(dias) {
  const ordenados = [...new Set(dias)].sort();
  if (ordenados.length === 0) return { sequencia: 0, ultimoDia: null };
  let sequencia = 1;
  for (let i = ordenados.length - 2; i >= 0; i -= 1) {
    if (diaAnterior(ordenados[i + 1]) === ordenados[i]) sequencia += 1;
    else break;
  }
  return { sequencia, ultimoDia: ordenados[ordenados.length - 1] };
}

module.exports = { FUSO_HORARIO_MIN, diaDe, diaAnterior, calcularSequencia };
