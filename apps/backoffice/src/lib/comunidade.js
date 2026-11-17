import { paraData } from './formatos.js';
import { ESTADOS_EVENTO, ESTADOS_MATANGA } from './constantes.js';

/**
 * Matanga e eventos no back-office (Fase 9). Funções puras: filtros, resumos e que acções fazem sentido em cada estado.
 * O painel só LÊ o Firestore; moderar uma Matanga e cancelar um evento passam pelas Functions `adminModerarMatanga` e
 * `adminCancelarEvento` (papel confirmado ao vivo + motivo + auditoria).
 */
const semAcentos = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Filtra por estado ('TODOS' ou um estado) e por texto (nome, local, dono; sem acentos). */
export function filtrarMatangas(itens, { estado = 'TODOS', termo = '' } = {}) {
  const t = semAcentos(termo).trim();
  return (itens ?? []).filter(m => (estado === 'TODOS' || m.estado === estado)
    && (!t || [m.nome, m.local, m.donoNome].some(c => semAcentos(c).includes(t))));
}

/** Estados para onde se pode mover uma Matanga a partir do actual (e o que cada um quer dizer). */
export function transicoesDaMatanga(estado) {
  switch (estado) {
    case 'ACTIVA': return [{ estado: 'EM_REVISAO', rotulo: 'Ocultar (em revisão)', perigo: false }, { estado: 'REMOVIDA', rotulo: 'Remover', perigo: true }];
    case 'EM_REVISAO': return [{ estado: 'ACTIVA', rotulo: 'Pôr no ar', perigo: false }, { estado: 'REMOVIDA', rotulo: 'Remover', perigo: true }];
    case 'REMOVIDA': return [{ estado: 'ACTIVA', rotulo: 'Repor no ar', perigo: false }];
    default: return [];
  }
}

export const rotuloEstadoMatanga = e => ESTADOS_MATANGA[e] ?? e ?? '—';
export const tomEstadoMatanga = e => (e === 'ACTIVA' ? 'ok' : e === 'EM_REVISAO' ? 'aviso' : 'perigo');

/** Estado "efectivo" de um evento para o painel: cancelado, a decorrer, terminado ou por vir. */
export function faseDoEvento(e, agoraMs = Date.now()) {
  if (e?.estado === 'CANCELADO') return 'CANCELADO';
  const inicio = paraData(e?.data)?.getTime();
  if (inicio == null) return 'ACTIVO';
  const fim = paraData(e?.fim)?.getTime() ?? inicio + 3 * 3600 * 1000;
  if (agoraMs < inicio) return 'POR_VIR';
  if (agoraMs <= fim) return 'A_DECORRER';
  return 'TERMINADO';
}

export const ROTULO_FASE_EVENTO = { POR_VIR: 'Por vir', A_DECORRER: 'A decorrer', TERMINADO: 'Terminado', CANCELADO: 'Cancelado', ACTIVO: 'Activo' };

export function filtrarEventos(itens, { fase = 'TODOS', termo = '' } = {}, agoraMs = Date.now()) {
  const t = semAcentos(termo).trim();
  return (itens ?? []).filter(e => (fase === 'TODOS' || faseDoEvento(e, agoraMs) === fase)
    && (!t || [e.titulo, e.local, e.organizadorNome, e.matangaNome].some(c => semAcentos(c).includes(t))));
}

/** O moderador pode cancelar enquanto o evento estiver activo e não tiver terminado. */
export const podeCancelarEvento = (e, agoraMs = Date.now()) => e?.estado === 'ACTIVO' && ['POR_VIR', 'A_DECORRER'].includes(faseDoEvento(e, agoraMs));

/** "7 / 50 (14 %)"; capacidade em falta não rebenta. */
export function ocupacaoDoEvento(e) {
  const n = Number(e?.numInscritos) || 0;
  const c = Number(e?.capacidade) || 0;
  return c ? `${n} / ${c} (${Math.round((n / c) * 100)} %)` : `${n}`;
}

/** O contador do documento bate com os documentos de inscrição lidos? (conferência manual no painel) */
export const contadorCoerente = (contador, lidos) => Number(contador) === Number(lidos);

export const rotuloEstadoEvento = e => ESTADOS_EVENTO[e] ?? e ?? '—';
