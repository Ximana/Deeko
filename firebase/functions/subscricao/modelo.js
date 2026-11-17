'use strict';

/**
 * Modelo e regras puras da subscrição (Fase 12). Sem Firebase: testa-se à parte.
 *
 *   utilizadores/{uid}/subscricao/actual     plano, estado e fim. QUEM ESCREVE: só o servidor
 *                                            (motor de pagamentos ao confirmar/reembolsar; os jobs e a equipa abaixo).
 *
 * ESTADOS
 *   ACTIVA     tem dias por usufruir (`fim` no futuro). Dá os benefícios (hoje: «sem anúncios»).
 *   EXPIRADA   chegou ao `fim` sem ser renovada. Marcada pelo job `subscricoesExpirar`. Pagar de novo reactiva-a (conta a partir de agora).
 *   CANCELADA  terminada ANTES do fim: reembolso concluído (sem dias que sobrem) ou cancelada pela equipa. Também se pode pagar de novo.
 * Não há renovação automática (o pagamento é único por período), por isso o utilizador não «cancela»: só deixa acabar. O estado
 * CANCELADA existe para as duas saídas que NÃO são o simples fim do prazo.
 *
 * COERÊNCIA com a app: a app decide «tem benefícios?» pela DATA (`estado === ACTIVA` e `fim > agora`), não só pelo estado — por isso,
 * entre o `fim` e o job (≤ 15 min) o telemóvel já trata a subscrição como expirada. O job existe para: gravar o estado, avisar o
 * utilizador, e o back-office/relatórios verem a verdade. Ver src/utils/subscricao.js (`estadoDaSubscricao`).
 */
const ESTADO = { ACTIVA: 'ACTIVA', EXPIRADA: 'EXPIRADA', CANCELADA: 'CANCELADA' };
const ESTADOS = Object.values(ESTADO);

/** Porque é que uma subscrição ficou CANCELADA (`motivoFim`). */
const MOTIVO_FIM = { REEMBOLSO: 'REEMBOLSO', EQUIPA: 'EQUIPA', CONTA_ELIMINADA: 'CONTA_ELIMINADA' };

const HORA_MS = 3600 * 1000;
const DIA_MS = 24 * HORA_MS;

const LIMITES = {
  /** Lembrete de renovação (push + lista): quando faltam, no máximo, estes dias. Uma vez por período (por `fim`). */
  DIAS_AVISO_RENOVACAO: 3,
  /** Documentos por página nas varreduras (paginação por cursor: nunca se carrega tudo). */
  LOTE: 200,
  /** Tecto de páginas por execução (protege de um ciclo infinito se algo falhar sempre). */
  MAX_PAGINAS: 50,
};

const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
};

/** Dia/mês em Angola (UTC+1, sem horário de Verão): «12/11». Usado nos textos das notificações. */
function dataEmLuanda(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + HORA_MS);
  const p = v => String(v).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`;
}

/** Estado a mostrar/decidir AGORA: uma ACTIVA que já passou do `fim` é, na prática, EXPIRADA (o job ainda não a marcou). */
function estadoEfectivo(sub, agoraMs) {
  if (!sub || !ESTADOS.includes(sub.estado)) return null;
  if (sub.estado === ESTADO.ACTIVA && !(emMs(sub.fim) > agoraMs)) return ESTADO.EXPIRADA;
  return sub.estado;
}

const estaActiva = (sub, agoraMs) => estadoEfectivo(sub, agoraMs) === ESTADO.ACTIVA;

/** Já passou do fim e ainda está marcada ACTIVA? (o que o job `expirar` trata) */
const porExpirar = (sub, agoraMs) => sub?.estado === ESTADO.ACTIVA && emMs(sub.fim) != null && emMs(sub.fim) <= agoraMs;

/**
 * Falta pouco para acabar e ainda não se avisou ESTE período? O período identifica-se pelo `fim`: renovar muda o `fim`
 * (e o documento é reescrito pelo motor), por isso o lembrete seguinte volta a poder sair.
 */
function precisaDeAviso(sub, agoraMs, dias = LIMITES.DIAS_AVISO_RENOVACAO) {
  if (sub?.estado !== ESTADO.ACTIVA) return false;
  const fim = emMs(sub.fim);
  if (fim == null || fim <= agoraMs || fim - agoraMs > dias * DIA_MS) return false;
  return emMs(sub.lembreteFim) !== fim;
}

module.exports = {
  ESTADO, ESTADOS, MOTIVO_FIM, LIMITES, HORA_MS, DIA_MS,
  emMs, dataEmLuanda, estadoEfectivo, estaActiva, porExpirar, precisaDeAviso,
};
