const NBSP = '\u00a0';

/** 14000 -> «14 000 Kz» (espaço fino, como se escreve em Angola). */
export function formatarKz(valor) {
  const n = Math.round(Number(valor) || 0);
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)}${NBSP}Kz`;
}
export const formatarInteiro = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
/** '2026-11-15' -> '15 de Novembro de 2026' */
export function formatarData(iso) {
  const [a, m, d] = String(iso).split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}
