const dtf = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Luanda' });
const df = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium', timeZone: 'Africa/Luanda' });

/** Timestamp do Firestore | Date | ISO | ms -> Date (ou null). */
export function paraData(v) {
  if (v == null || v === '') return null;
  if (typeof v.toDate === 'function') return v.toDate();
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const dataHora = v => (paraData(v) ? dtf.format(paraData(v)) : '—');
export const soData = v => (paraData(v) ? df.format(paraData(v)) : '—');
export const numero = (v, casas = 0) => (v == null ? '—' : Number(v).toLocaleString('pt-PT', { maximumFractionDigits: casas }));
export const kwanzas = v => (v == null ? '—' : `${Number(v).toLocaleString('pt-PT')} Kz`);

/** Date -> valor de <input type="datetime-local"> (hora de Luanda, UTC+1 fixo, sem horário de verão). */
export function paraInputData(v) {
  const d = paraData(v);
  if (!d) return '';
  return new Date(d.getTime() + 3600000).toISOString().slice(0, 16);
}

/** valor de <input type="datetime-local"> (hora de Luanda) -> ISO UTC. */
export function deInputData(texto) {
  if (!texto) return null;
  const ms = Date.parse(`${texto}:00Z`);
  return Number.isNaN(ms) ? null : new Date(ms - 3600000).toISOString();
}

export const diasRestantes = (fim, agora = Date.now()) => {
  const d = paraData(fim);
  return d ? Math.ceil((d.getTime() - agora) / 86400000) : null;
};

/** Valor para mostrar numa diferença antes/depois. */
export function valorCurto(v) {
  if (v == null) return '—';
  if (typeof v === 'object') {
    const d = paraData(v);
    if (d && (typeof v.toDate === 'function' || v instanceof Date)) return dataHora(d);
    return JSON.stringify(v);
  }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return dataHora(v);
  return String(v);
}
