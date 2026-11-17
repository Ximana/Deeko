import { paraData } from './formatos.js';
import { marca } from './marca.gerada.js';

const PREFIXO = marca.negocio.codigoPrefixo; // packages/marca/marca.json

/**
 * Fezada (Fase 10) no back-office: funções PURAS (testam-se sem browser). Quem decide é sempre a Function
 * (functions/fezada/): aqui só se prepara o que se mostra e se confere o que se digita antes de a chamar.
 */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0/O/1/I/L: espelha functions/fezada/modelo.js
const TAMANHO = 10;

/** Texto lido de um QR ou digitado -> `DEEKO-XXXXX-XXXXX`, ou null. Aceita minúsculas, espaços e sem prefixo. */
export function normalizarCodigo(texto) {
  if (typeof texto !== 'string') return null;
  const limpo = texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const corpo = limpo.startsWith(PREFIXO) ? limpo.slice(PREFIXO.length) : limpo;
  if (corpo.length !== TAMANHO || [...corpo].some(c => !ALFABETO.includes(c))) return null;
  return `${PREFIXO}-${corpo.slice(0, 5)}-${corpo.slice(5)}`;
}

const tiraAcentos = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O prazo passou mas o job de expiração ainda não marcou o resgate (corre a cada 15 min). */
export function expiradoPorPrazo(r, agora = Date.now()) {
  const fim = paraData(r?.validoAte)?.getTime();
  return r?.estado === 'ACTIVO' && fim != null && fim <= agora;
}

/** Só se cancela (com estorno) um resgate por usar e dentro do prazo (o servidor faz a mesma verificação). */
export const podeCancelarResgate = (r, agora = Date.now()) => r?.estado === 'ACTIVO' && !expiradoPorPrazo(r, agora);

/** Estado a mostrar: «Por usar», «Utilizado», «Cancelado», «Expirado» (inclui o que já passou do prazo). */
export const estadoEfectivo = (r, agora = Date.now()) => (expiradoPorPrazo(r, agora) ? 'EXPIRADO' : r?.estado);

export function filtrarResgates(lista, { estado = '', termo = '' } = {}, agora = Date.now()) {
  const t = tiraAcentos(termo.trim());
  return (lista ?? []).filter(r => {
    if (estado && estadoEfectivo(r, agora) !== estado) return false;
    if (!t) return true;
    return [r.codigo, r.titulo, r.utilizadorNome, r.parceiro?.nome, r.utilizadorId].some(c => tiraAcentos(c).includes(t));
  });
}

/** Contagem por estado e total de pontos em jogo (para o cabeçalho da página). */
export function resumirResgates(lista, agora = Date.now()) {
  const r = { total: 0, ACTIVO: 0, UTILIZADO: 0, CANCELADO: 0, EXPIRADO: 0, pontosActivos: 0 };
  for (const x of lista ?? []) {
    const e = estadoEfectivo(x, agora);
    r.total += 1;
    if (e in r) r[e] += 1;
    if (e === 'ACTIVO') r.pontosActivos += Number(x.pontos) || 0;
  }
  return r;
}

/**
 * O que o balcão deve mostrar a seguir à consulta de um código: pode validar? Se não, porquê, em palavras do balcão.
 * (A Function volta a decidir ao confirmar: isto só evita um clique em vão.)
 */
export function veredictoDoBalcao(resgate) {
  if (!resgate) return null;
  if (resgate.estado === 'UTILIZADO') return { pode: false, tom: 'aviso', texto: 'Este código JÁ FOI USADO. Não entregues nada.' };
  if (resgate.estado === 'CANCELADO') return { pode: false, tom: 'perigo', texto: 'Resgate cancelado. Não é válido.' };
  if (resgate.estado === 'EXPIRADO' || resgate.expirado) return { pode: false, tom: 'perigo', texto: 'Resgate expirado. Não é válido.' };
  return { pode: true, tom: 'ok', texto: 'Válido. Confirma os dados com o cliente e entrega o benefício.' };
}
