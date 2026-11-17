import { formatarKz } from './subscricao';
import { paraMs } from './social';

/**
 * Eventos pagos (Fase 13) - funções puras (sem Firebase nem React): testam-se à parte e os ecrãs só as usam.
 * Espelham as regras do servidor (functions/eventospagos/modelo.js); quem decide é SEMPRE o servidor.
 */

const MIN_MS = 60 * 1000;
const HORA_MS = 60 * MIN_MS;

/** Quanto tempo a vaga fica reservada à espera do pagamento, por método (e nunca para além do fecho das inscrições). */
export const RESERVA_POR_METODO_MS = {
  MULTICAIXA_EXPRESS: 10 * MIN_MS,
  REFERENCIA: 24 * HORA_MS,
  TRANSFERENCIA: 48 * HORA_MS,
};

/** Tempo que tem de sobrar até ao fecho das inscrições para o método fazer sentido. */
export const MINIMO_RESTANTE_POR_METODO_MS = {
  MULTICAIXA_EXPRESS: 15 * MIN_MS,
  REFERENCIA: 2 * HORA_MS,
  TRANSFERENCIA: 6 * HORA_MS,
};

const FECHO_MS = HORA_MS;

/** Métodos que ainda fazem sentido para este evento (perto do início só o Express). */
export function metodosDisponiveis(evento, metodos, agoraMs = Date.now()) {
  const restante = (evento?.dataMs ?? 0) - FECHO_MS - agoraMs;
  return metodos.filter(m => restante >= (MINIMO_RESTANTE_POR_METODO_MS[m.id] ?? 0));
}

/** Quanto tempo a vaga fica reservada com este método, em texto: «10 minutos», «24 horas». */
export function textoReserva(metodo, evento, agoraMs = Date.now()) {
  const restante = (evento?.dataMs ?? 0) - FECHO_MS - agoraMs;
  const ms = Math.min(RESERVA_POR_METODO_MS[metodo] ?? 0, Math.max(0, restante));
  if (ms >= HORA_MS) {
    const h = Math.round(ms / HORA_MS);
    return `${h} ${h === 1 ? 'hora' : 'horas'}`;
  }
  const m = Math.max(1, Math.round(ms / MIN_MS));
  return `${m} ${m === 1 ? 'minuto' : 'minutos'}`;
}

/** O que o organizador vê do dinheiro: `eventos/{id}/segredos/financeiro` (valores em Kz). */
export function converterFinanceiro(d) {
  if (!d || typeof d !== 'object') return null;
  const n = v => (Number.isFinite(v) ? v : 0);
  return { numPagos: n(d.numPagos), bruto: n(d.bruto), comissao: n(d.comissao), liquido: n(d.liquido), reembolsado: n(d.reembolsado) };
}

/** `repasses/{eventoId}`: o que a plataforma deve (ou já pagou) ao organizador. */
export function converterRepasse(d) {
  if (!d || typeof d !== 'object' || !d.estado) return null;
  return {
    estado: d.estado === 'LIQUIDADO' ? 'LIQUIDADO' : 'POR_LIQUIDAR',
    bruto: Number(d.bruto) || 0,
    comissao: Number(d.comissao) || 0,
    liquido: Number(d.liquido) || 0,
    numPagamentos: Number(d.numPagamentos) || 0,
    requerRevisao: d.requerRevisao === true,
    liquidadoEmMs: paraMs(d.liquidadoEm),
    referenciaBancaria: typeof d.referenciaBancaria === 'string' ? d.referenciaBancaria : null,
  };
}

/** Linhas do cartão «Receita» do organizador (já formatadas). Sem vendas nem repasse devolve `null`. */
export function resumoFinanceiro(financeiro, repasse, { fimMs = null, agoraMs = Date.now() } = {}) {
  if (!financeiro && !repasse) return null;
  const f = financeiro ?? { numPagos: repasse?.numPagamentos ?? 0, bruto: repasse?.bruto ?? 0, comissao: repasse?.comissao ?? 0, liquido: repasse?.liquido ?? 0, reembolsado: 0 };
  let repasseTexto;
  if (repasse?.estado === 'LIQUIDADO') {
    repasseTexto = `Repasse efectuado${repasse.referenciaBancaria ? ` (ref. ${repasse.referenciaBancaria})` : ''}.`;
  } else if (repasse?.requerRevisao) {
    repasseTexto = 'Repasse em revisão: houve um reembolso depois de calculado. A equipa vai recalculá-lo.';
  } else if (repasse) {
    repasseTexto = `Repasse de ${formatarKz(repasse.liquido)} a caminho: a equipa transfere para a tua conta.`;
  } else if (fimMs && agoraMs < fimMs) {
    repasseTexto = 'O repasse é calculado 3 dias depois do fim do evento.';
  } else {
    repasseTexto = 'O repasse é calculado 3 dias depois do fim do evento, sem reembolsos por decidir.';
  }
  return {
    linhas: [
      { rotulo: 'Inscrições pagas', valor: String(f.numPagos) },
      { rotulo: 'Arrecadado', valor: formatarKz(f.bruto) },
      { rotulo: 'Comissão da plataforma', valor: `− ${formatarKz(f.comissao)}` },
      { rotulo: 'A receber', valor: formatarKz(f.liquido), destaque: true },
      ...(f.reembolsado > 0 ? [{ rotulo: 'Reembolsado', valor: formatarKz(f.reembolsado) }] : []),
    ],
    repasseTexto,
    liquidado: repasse?.estado === 'LIQUIDADO',
  };
}

/** Subtítulo de um inscrito na lista (confirmados / pendentes reais). */
export function subtituloInscrito(i, { organizador = false } = {}) {
  if (i.organizador) return 'Organizador';
  if (i.presente) return 'Presente';
  if (i.estado === 'PENDENTE') return i.aguardaPagamento ? 'A aguardar pagamento' : 'A aguardar aprovação';
  return i.pago ? 'Inscrição paga' : 'Inscrito';
}

/** Estados que o filtro da lista de inscritos separa (o organizador vê todos; os restantes só os confirmados e os a aprovar). */
export function inscritoVisivel(i, filtro, { organizador = false } = {}) {
  if (!organizador && i.estado === 'PENDENTE' && i.aguardaPagamento) return false; // a vaga reservada de outra pessoa não é para mostrar
  return filtro === 'TODOS' || i.estado === filtro;
}

/** Contagens reais da lista (confirmados / a aguardar pagamento / a aguardar aprovação), a partir dos contadores do evento. */
export function contagemInscritos(evento) {
  const total = evento?.participantes ?? 0;
  const pendentes = Math.min(evento?.numPendentes ?? 0, total);
  const pago = (evento?.preco ?? 0) > 0;
  return {
    total,
    confirmados: Math.max(0, total - pendentes),
    pendentes,
    aguardaPagamento: pago ? pendentes : 0,
    aguardaAprovacao: pago ? 0 : pendentes,
    presentes: evento?.numPresentes ?? 0,
  };
}
