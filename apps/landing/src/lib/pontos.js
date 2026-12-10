/**
 * Espelho das regras de pontuação iniciais do servidor (firebase/functions/pontuacao/regras.js), só para a calculadora
 * da página. O servidor é a autoridade e a equipa pode ajustar os valores no back-office: por isso a página diz
 * «valores actuais». test/pontos.test.mjs falha se isto divergir do servidor.
 */
export const REGRAS = {
  pontosPorKm: { CORRIDA: 20, CICLISMO: 10, CAMINHADA: 20 },
  pontosPorMinuto: 1,
  pontosPorActividadeConcluida: 5,
  consistencia: { diasSeguidosMinimo: 3, pontos: 15 },
  pontosPorDesafio: 50,
  pontosPorParticipacaoEvento: 30,
  multiplicadorPatrocinada: 1.5,
  limites: { minutosMaxPorActividade: 300, pontosMaxPorActividade: 2500, pontosMaxPorDia: 4000 },
  convite: { pontosConvidante: 100, pontosConvidado: 50 },
};

export const ACTIVIDADES = [
  { chave: 'CORRIDA', nome: 'Corrida', verbo: 'corres' },
  { chave: 'CAMINHADA', nome: 'Matutinar', verbo: 'matutinas' },
  { chave: 'CICLISMO', nome: 'Pedalar', verbo: 'pedalas' },
];

/** Pontos de uma actividade válida (a primeira do dia), com o detalhe por parcela. */
export function estimarPontos({ tipo, km, minutos, diasSeguidos = 1, regras = REGRAS }) {
  const lim = regras.limites;
  const dist = Math.max(0, Number(km) || 0);
  const mins = Math.min(Math.max(0, Number(minutos) || 0), lim.minutosMaxPorActividade);
  const porKm = regras.pontosPorKm[tipo] ?? 15;

  const distancia = dist * porKm;
  const tempo = mins * regras.pontosPorMinuto;
  const concluida = regras.pontosPorActividadeConcluida;
  let ganho = Math.max(1, Math.round(distancia + tempo + concluida));
  let limitada = false;
  if (ganho > lim.pontosMaxPorActividade) { ganho = lim.pontosMaxPorActividade; limitada = true; }

  const bonus = diasSeguidos >= regras.consistencia.diasSeguidosMinimo ? regras.consistencia.pontos : 0;
  let total = ganho + bonus;
  if (total > lim.pontosMaxPorDia) { total = lim.pontosMaxPorDia; limitada = true; }

  return { distancia: Math.round(distancia), tempo: Math.round(tempo), concluida, bonus, total, limitada };
}
