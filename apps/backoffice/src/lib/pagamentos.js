import { paraData } from './formatos.js';

/**
 * Pagamentos (Fase 11) no back-office: funções PURAS (testam-se sem browser). Quem decide é sempre a Function
 * (functions/pagamentos/): aqui só se prepara o que se mostra e se confere o que se digita antes de a chamar.
 */
const tiraAcentos = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ms = v => paraData(v)?.getTime() ?? null;

/** PENDENTE com comprovativo enviado e ainda por decidir: a equipa tem de agir. */
export const emAnalise = p => p?.estado === 'PENDENTE' && p?.comprovativo?.estado === 'EM_ANALISE';

/** Por pagar e fora de prazo (o job de expiração corre a cada 5 min). Uma transferência em análise não expira. */
export const expiradoPorPrazo = (p, agora = Date.now()) => p?.estado === 'PENDENTE' && !emAnalise(p) && ms(p.expiraEm) != null && ms(p.expiraEm) <= agora;

/**
 * Estado a mostrar: os cinco do servidor, mais «EM_ANALISE» (transferência com comprovativo por decidir) e o que já passou do
 * prazo mas o job ainda não marcou conta como EXPIRADO.
 */
export function estadoEfectivo(p, agora = Date.now()) {
  if (emAnalise(p)) return 'EM_ANALISE';
  if (expiradoPorPrazo(p, agora)) return 'EXPIRADO';
  return p?.estado;
}

export const reembolsoPedido = p => p?.reembolso?.estado === 'SOLICITADO';
export const reembolsado = p => p?.reembolso?.estado === 'CONCLUIDO';
export const precisaRevisao = p => p?.requerRevisao === true;

/** Qualquer coisa que espera uma decisão da equipa. */
export const precisaDeAccao = p => emAnalise(p) || precisaRevisao(p) || reembolsoPedido(p);

export const podeAprovarComprovativo = p => emAnalise(p);
/** Reembolso (total): pagamento confirmado e ainda não reembolsado. */
export const podeReembolsar = p => p?.estado === 'PAGO' && !reembolsado(p);
export const podeRejeitarReembolso = p => p?.estado === 'PAGO' && reembolsoPedido(p);
/** Só se pergunta ao fornecedor por pagamentos que lá existem. */
export const podeReconciliar = p => p?.estado === 'PENDENTE' && p?.metodo !== 'TRANSFERENCIA' && !!p?.referenciaFornecedor;

export const FILAS = {
  COMPROVATIVOS: 'Comprovativos por rever',
  A_REVER: 'Pagamentos a rever',
  REEMBOLSOS: 'Pedidos de reembolso',
};

const NA_FILA = {
  COMPROVATIVOS: emAnalise,
  A_REVER: precisaRevisao,
  REEMBOLSOS: reembolsoPedido,
};

export function filtrarPagamentos(lista, { estado = '', metodo = '', origem = '', fila = '', termo = '' } = {}, agora = Date.now()) {
  const t = tiraAcentos(termo.trim());
  return (lista ?? []).filter(p => {
    if (fila && !NA_FILA[fila]?.(p)) return false;
    if (estado && estadoEfectivo(p, agora) !== estado) return false;
    if (metodo && p.metodo !== metodo) return false;
    if (origem && p.origem?.tipo !== origem) return false;
    if (!t) return true;
    return [p.id, p.utilizadorId, p.titulo, p.referencia?.numero, p.transferencia?.descricao, p.comprovativo?.numeroOperacao, p.referenciaFornecedor, p.telefone]
      .some(c => tiraAcentos(c).includes(t));
  });
}

/** Contagem por estado, as filas de trabalho e o total recebido (pago e não reembolsado). */
export function resumirPagamentos(lista, agora = Date.now()) {
  const r = { total: 0, PENDENTE: 0, EM_ANALISE: 0, PAGO: 0, RECUSADO: 0, EXPIRADO: 0, CANCELADO: 0, comprovativos: 0, aRever: 0, reembolsos: 0, recebido: 0 };
  for (const p of lista ?? []) {
    const e = estadoEfectivo(p, agora);
    r.total += 1;
    if (e in r) r[e] += 1;
    if (emAnalise(p)) r.comprovativos += 1;
    if (precisaRevisao(p)) r.aRever += 1;
    if (reembolsoPedido(p)) r.reembolsos += 1;
    if (p.estado === 'PAGO' && !reembolsado(p)) r.recebido += Number(p.valor) || 0;
  }
  return r;
}

/** O valor que a equipa digita ao aprovar (aceita «1 500», «1.500», «1500,00»). null se não for um inteiro positivo. */
export function lerValorRecebido(texto) {
  if (typeof texto === 'number') return Number.isInteger(texto) && texto > 0 ? texto : null;
  const limpo = String(texto ?? '').replace(/[\s\u00A0]/g, '').replace(/kz$/i, '').replace(/[.,]00$/, '').replace(/[.,](?=\d{3}(\D|$))/g, '');
  return /^\d{1,9}$/.test(limpo) && Number(limpo) > 0 ? Number(limpo) : null;
}

/** O valor que a equipa digitou bate com o do pagamento? (a Function volta a conferir). */
export const valorConfere = (texto, p) => lerValorRecebido(texto) === p?.valor;

export const TEXTO_REVISAO = {
  VALOR_DIFERENTE: 'O valor que o fornecedor confirmou não bate com o do pedido.',
  PAGAMENTO_TARDIO: 'Pago depois de expirar ou ser cancelado.',
  ORIGEM_NAO_APLICADA: 'Pago, mas o que o pagamento dá não foi aplicado.',
};

/** 923456789 -> «923 ••• 789» (a equipa não precisa do número inteiro para ver o pagamento). */
export function telefoneMascarado(t) {
  const d = String(t ?? '').replace(/\D/g, '');
  return d.length === 9 ? `${d.slice(0, 3)} ••• ${d.slice(6)}` : null;
}
