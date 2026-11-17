import { paraData } from './formatos.js';

/**
 * Subscrições (Fase 12) no back-office: funções PURAS (testam-se sem browser). Quem decide é sempre o servidor
 * (functions/subscricao/): aqui só se prepara o que se mostra. Espelham functions/subscricao/modelo.js.
 *
 *   utilizadores/{uid}/subscricao/actual   estado ACTIVA | EXPIRADA | CANCELADA, plano, inicio, fim, motivoFim (REEMBOLSO | EQUIPA)
 */
const DIA_MS = 86400000;
const tiraAcentos = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ms = v => paraData(v)?.getTime() ?? null;

/** Dias de antecedência a que o servidor envia o lembrete (functions/subscricao/modelo.js: DIAS_AVISO_RENOVACAO). */
export const DIAS_A_ACABAR = 7;

/** Estado a mostrar AGORA: uma ACTIVA que passou do `fim` é EXPIRADA (o job do servidor marca-a até 15 min depois). */
export function estadoEfectivo(s, agora = Date.now()) {
  if (!s || !['ACTIVA', 'EXPIRADA', 'CANCELADA'].includes(s.estado)) return null;
  if (s.estado === 'ACTIVA' && !(ms(s.fim) > agora)) return 'EXPIRADA';
  return s.estado;
}

export const estaActiva = (s, agora = Date.now()) => estadoEfectivo(s, agora) === 'ACTIVA';
/** Só se cancela o que está activo (a equipa não «cancela» uma que já acabou). */
export const podeCancelar = estaActiva;

export function diasParaOFim(s, agora = Date.now()) {
  const fim = ms(s?.fim);
  return fim == null ? null : Math.ceil((fim - agora) / DIA_MS);
}

/** Activa e a acabar nos próximos `DIAS_A_ACABAR` dias. */
export const aAcabar = (s, agora = Date.now()) => estaActiva(s, agora) && ms(s.fim) - agora <= DIAS_A_ACABAR * DIA_MS;

export const FILAS_SUBSCRICAO = { A_ACABAR: 'A acabar em breve' };

export function resumirSubscricoes(lista, agora = Date.now()) {
  const r = { total: 0, activas: 0, aAcabar: 0, expiradas: 0, canceladas: 0 };
  for (const s of lista ?? []) {
    const e = estadoEfectivo(s, agora);
    if (!e) continue;
    r.total += 1;
    if (e === 'ACTIVA') {
      r.activas += 1;
      if (aAcabar(s, agora)) r.aAcabar += 1;
    } else if (e === 'EXPIRADA') r.expiradas += 1;
    else r.canceladas += 1;
  }
  return r;
}

/** Activas por plano: [{ planoId, planoNome, n }] (maior primeiro). */
export function activasPorPlano(lista, agora = Date.now()) {
  const m = new Map();
  for (const s of lista ?? []) {
    if (!estaActiva(s, agora)) continue;
    const k = s.planoId ?? '—';
    const x = m.get(k) ?? { planoId: k, planoNome: s.planoNome ?? k, n: 0 };
    x.n += 1;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || String(a.planoNome).localeCompare(String(b.planoNome)));
}

export function filtrarSubscricoes(lista, { estado = '', plano = '', fila = '', termo = '' } = {}, agora = Date.now()) {
  const t = tiraAcentos(termo.trim());
  return (lista ?? []).filter(s => {
    if (estado && estadoEfectivo(s, agora) !== estado) return false;
    if (plano && s.planoId !== plano) return false;
    if (fila === 'A_ACABAR' && !aAcabar(s, agora)) return false;
    if (!t) return true;
    return [s.uid, s.planoNome, s.planoId].some(v => tiraAcentos(v).includes(t));
  });
}

/** Texto do motivo do fim de uma subscrição cancelada. */
export const MOTIVO_FIM = { REEMBOLSO: 'Reembolso concluído', EQUIPA: 'Cancelada pela equipa', CONTA_ELIMINADA: 'Conta eliminada' };
