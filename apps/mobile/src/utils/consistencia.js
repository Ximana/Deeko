/**
 * Dias seguidos com actividade (consistência) - leitura no telemóvel.
 *
 * Quem CALCULA a sequência é o servidor (`diasConsistentesSeguidos` e `ultimoDiaActividade`
 * em utilizadores/{uid}); aqui só se interpreta. O "dia" é o dia civil de Angola (UTC+1),
 * o mesmo que o servidor usa (functions/pontuacao/consistencia.js).
 */
export const FUSO_HORARIO_MIN = 60;
const DIA_MS = 24 * 60 * 60 * 1000;

/** ms -> 'AAAA-MM-DD' no fuso de Angola. */
export function diaDe(ms) {
  return new Date(ms + FUSO_HORARIO_MIN * 60000).toISOString().slice(0, 10);
}

const paraUTC = dia => Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));
export const diasEntre = (de, ate) => Math.round((paraUTC(ate) - paraUTC(de)) / DIA_MS);

/**
 * Sequência que está VIVA agora. O servidor guarda a sequência do último dia com
 * actividade; se já passou mais de um dia, essa sequência acabou (0).
 */
export function diasSeguidosActuais(utilizador, agoraMs = Date.now()) {
  const guardados = utilizador?.diasConsistentesSeguidos ?? 0;
  const ultimo = utilizador?.ultimoDiaActividade;
  if (!guardados || !ultimo) return 0;
  return diasEntre(ultimo, diaDe(agoraMs)) <= 1 ? guardados : 0;
}

/** Sequência que ficaria ao concluir uma actividade AGORA (para a estimativa de pontos). */
export function diasSeguidosSeConcluirAgora(utilizador, agoraMs = Date.now()) {
  const hoje = diaDe(agoraMs);
  const ultimo = utilizador?.ultimoDiaActividade;
  const guardados = utilizador?.diasConsistentesSeguidos ?? 0;
  if (!ultimo || !guardados) return 1;
  const d = diasEntre(ultimo, hoje);
  if (d <= 0) return Math.max(1, guardados); // já houve actividade hoje
  return d === 1 ? guardados + 1 : 1;
}

export default { diaDe, diasSeguidosActuais, diasSeguidosSeConcluirAgora };
