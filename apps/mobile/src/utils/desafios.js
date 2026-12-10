/**
 * Desafios (Babulo) - lógica pura do lado da APP (Fase 6).
 *
 * A app NUNCA calcula progresso: lê o que o servidor escreveu em
 * `desafios/{id}/participantes/{uid}` e junta-o ao desafio do catálogo. O que conta para um desafio
 * está em functions/desafios/modelo.js (e é explicado ao utilizador em `regrasDoDesafio`).
 */
export const ESTADO_PARTICIPACAO = { EM_CURSO: 'EM_CURSO', CONCLUIDO: 'CONCLUIDO' };
export const DURACAO_MINIMA_CONTAGEM_MIN = 5; // espelha functions/desafios/modelo.js
const DIA_MS = 86400000;

const NOMES_TIPO = { CORRIDA: 'kibidi', CICLISMO: 'pedalar', CAMINHADA: 'matutinar' };

const numero = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Número para mostrar: 1 casa decimal para km, inteiro nos restantes (vírgula decimal). */
export function formatarValor(valor, unidade) {
  const v = numero(valor);
  const casas = unidade === 'km' ? 1 : 0;
  const f = 10 ** casas;
  return String(Math.round(v * f) / f).replace('.', ',');
}

/** Junta a participação (ou nada) ao desafio do catálogo. */
export function juntarParticipacao(desafio, participacao) {
  const equipa = desafio.ambito === 'EQUIPA';
  const pessoal = numero(participacao?.progresso);
  const concluido = participacao?.estado === ESTADO_PARTICIPACAO.CONCLUIDO;
  return {
    ...desafio,
    aInscrito: !!participacao,
    concluido,
    contribuicao: pessoal, // o que EU fiz
    progresso: equipa ? numero(desafio.progressoEquipa) : pessoal, // o que se mostra na barra
    pontosCreditados: participacao?.pontosCreditados ?? null,
    concluidoEmMs: participacao?.concluidoEmMs ?? null,
    numActividades: numero(participacao?.numActividades),
  };
}

/** 0..1 */
export const fraccao = d => (d?.meta > 0 ? Math.max(0, Math.min(1, numero(d.progresso) / d.meta)) : 0);

/** Pontos que o desafio dá ao concluir: o do desafio ou o das regras de pontuação. */
export const pontosDoDesafio = (d, regras) => Math.round(numero(d?.pontosBonus ?? regras?.pontosPorDesafio));

/** Linhas que explicam, ao utilizador, o que conta para este desafio. */
export function regrasDoDesafio(d) {
  const tipos = Array.isArray(d.tiposActividade) && d.tiposActividade.length ? d.tiposActividade : ['CORRIDA', 'CICLISMO', 'CAMINHADA'];
  const linhas = [`Contam as actividades validadas de ${tipos.map(t => NOMES_TIPO[t] ?? t.toLowerCase()).join(', ')}, feitas depois de participares e durante o desafio.`];
  if (d.tipo === 'NUMERO_ACTIVIDADES') linhas.push(`Cada actividade tem de durar pelo menos ${DURACAO_MINIMA_CONTAGEM_MIN} minutos.`);
  if (d.ambito === 'EQUIPA') linhas.push('Desafio de equipa: o progresso é somado por todos os participantes. Recebes o bónus se contribuíres.');
  linhas.push('Actividades sinalizadas ou eliminadas não contam.');
  return linhas;
}

/** Mensagem curta do tempo que falta. */
export function rotuloPrazo(d, agora = Date.now()) {
  if (d.fimMs == null) return '';
  const dias = Math.max(0, Math.ceil((d.fimMs - agora) / DIA_MS));
  if (dias === 0) return 'Termina hoje';
  return dias === 1 ? 'Falta 1 dia' : `Faltam ${dias} dias`;
}

/**
 * Desafio principal do resumo: o em curso (participa e não concluído) que termina primeiro;
 * senão o concluído mais recente.
 */
export function desafioEmDestaque(desafios) {
  const meus = desafios.filter(d => d.aInscrito);
  const emCurso = meus.filter(d => !d.concluido).sort((a, b) => a.fimMs - b.fimMs);
  return emCurso[0] ?? null;
}

export default { juntarParticipacao, fraccao, formatarValor, regrasDoDesafio, rotuloPrazo, pontosDoDesafio, desafioEmDestaque };
