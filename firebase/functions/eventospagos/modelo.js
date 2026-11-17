'use strict';
const crypto = require('node:crypto');
const { HttpsError } = require('firebase-functions/v2/https');
const { emMs, DIA_MS, HORA_MS, MIN_MS, METODO } = require('../pagamentos/modelo');
const C = require('../comunidade/modelo');

/**
 * Modelo e regras puras dos EVENTOS PAGOS (Fase 13). Sem Firebase: testa-se à parte.
 *
 * COMO FUNCIONA (resumo; o detalhe está em origem.js, servico.js e docs/15. VALIDACAO_FASE13.md)
 *
 *   eventos/{id}.preco                    Kz inteiros (0 = gratuito). O preço NÃO muda depois de haver inscritos.
 *   eventos/{id}/inscritos/{uid}          PENDENTE + `aguarda: 'PAGAMENTO'` + `pagamentoId` + `pagarAte` até o webhook confirmar;
 *                                         depois CONFIRMADA (+ `pago: true`). A vaga fica RESERVADA enquanto a referência vive.
 *   eventos/{id}/segredos/financeiro      só o organizador (e a equipa) lê: numPagos, bruto, comissao, liquido, reembolsado
 *   pagamentos/{uid}-{pedido}             origem { tipo: 'EVENTO', id: eventoId, meta { comissaoPct, ... } }  (motor da Fase 11)
 *   organizadores/{uid}                   quem pode criar eventos pagos + dados do repasse (IBAN). Só a equipa lê/escreve (por Function)
 *   repasses/{eventoId}                   o que a plataforma deve ao organizador: bruto - comissão. POR_LIQUIDAR -> LIQUIDADO (manual)
 *   configuracao/eventosPagos             comissão da plataforma (%)
 *
 * MODELO COMERCIAL (decisão tomada na Fase 13; tudo é configuração, não código):
 *   - A plataforma cobra TUDO (Multicaixa) e fica com uma COMISSÃO (omissão 10 %, global em configuracao/eventosPagos, com
 *     excepção por organizador). A comissão fica CONGELADA no pagamento no momento da compra: mudar a taxa nunca altera o que
 *     já se vendeu.
 *   - Só organizadores APROVADOS pela equipa criam eventos pagos (há contrato e IBAN para o repasse: trilhos T4/T6).
 *   - Repasse: 3 dias depois do fim do evento (janela de reclamações), por transferência manual, registada no back-office.
 *     Fica bloqueado enquanto houver reembolsos/pagamentos por decidir. Evento cancelado: não há repasse, reembolsa-se tudo.
 *   - Um evento pago não tem «aprovação» do organizador: a inscrição confirma-se com o pagamento (evita cobrar e depois recusar).
 */
const LIMITES = {
  PRECO_MIN: C.LIMITES.PRECO_MIN,
  PRECO_MAX: C.LIMITES.PRECO_MAX,
  COMISSAO_OMISSAO: 10,
  COMISSAO_MAX: 50,
  /** Quanto tempo a vaga fica reservada à espera do pagamento, por método (o motor só baixa o prazo, nunca o sobe). */
  RESERVA_MS: { [METODO.EXPRESS]: 10 * MIN_MS, [METODO.REFERENCIA]: 24 * HORA_MS, [METODO.TRANSFERENCIA]: 48 * HORA_MS },
  /** As inscrições pagas fecham antes do início (uma referência demora a pagar). */
  FECHO_ANTES_MS: HORA_MS,
  /** Tempo mínimo que tem de sobrar até ao fecho para o método fazer sentido. */
  MIN_RESTANTE_MS: { [METODO.EXPRESS]: 15 * MIN_MS, [METODO.REFERENCIA]: 2 * HORA_MS, [METODO.TRANSFERENCIA]: 6 * HORA_MS },
  /** O participante só pede reembolso até esta antecedência do início (a equipa pode reembolsar a qualquer altura). */
  REEMBOLSO_ANTES_MS: 24 * HORA_MS,
  /** O repasse gera-se depois do fim do evento + este tempo. */
  REPASSE_APOS_MS: 3 * DIA_MS,
  LOTE: 200,
  MAX_REEMBOLSOS_POR_CHAMADA: 200,
};

const AGUARDA = { PAGAMENTO: 'PAGAMENTO' };
const ESTADO_REPASSE = { POR_LIQUIDAR: 'POR_LIQUIDAR', LIQUIDADO: 'LIQUIDADO' };
const BLOQUEIO_REPASSE = {
  PAGAMENTO_POR_DECIDIR: 'PAGAMENTO_POR_DECIDIR',
  REEMBOLSO_POR_DECIDIR: 'REEMBOLSO_POR_DECIDIR',
  PAGAMENTO_A_REVER: 'PAGAMENTO_A_REVER',
};

const erro = (codigo, mensagem) => new HttpsError(codigo, mensagem);

// ------------------------------------------------------------------------------- preço e comissão
const precoPermitido = v => Number.isInteger(v) && (v === 0 || (v >= C.LIMITES.PRECO_MIN && v <= C.LIMITES.PRECO_MAX));
const lerPreco = C.lerPreco;

const pctValida = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= LIMITES.COMISSAO_MAX && Math.round(v * 100) === v * 100;

/** Comissão em Kz (inteiro): arredonda por pagamento, para a soma dos repasses ser sempre igual à soma dos pagamentos. */
const comissaoDe = (valor, pct) => Math.round((Number(valor) || 0) * (pctValida(pct) ? pct : LIMITES.COMISSAO_OMISSAO) / 100);
const liquidoDe = (valor, pct) => (Number(valor) || 0) - comissaoDe(valor, pct);

/** Comissão do documento de configuração (em falta/ inválida = omissão). */
const comissaoDaConfig = cfg => (pctValida(cfg?.comissaoPct) ? cfg.comissaoPct : LIMITES.COMISSAO_OMISSAO);

// ------------------------------------------------------------------------------- tempo
const fimDoEvento = ev => emMs(ev?.fim) ?? (emMs(ev?.data) ?? 0) + C.LIMITES.DURACAO_OMISSAO_MS;
const fechoDasInscricoes = ev => (emMs(ev?.data) ?? 0) - LIMITES.FECHO_ANTES_MS;
const repasseApos = ev => fimDoEvento(ev) + LIMITES.REPASSE_APOS_MS;
const limiteParaReembolso = ev => (emMs(ev?.data) ?? 0) - LIMITES.REEMBOLSO_ANTES_MS;

/**
 * Pode inscrever-se agora com este método? Devolve o prazo (ms) que a vaga fica reservada: o do método, mas nunca para além do
 * fecho das inscrições. { ok: false, motivo } explica porquê, em português.
 */
function prazoDaReserva(metodo, ev, agoraMs) {
  const padrao = LIMITES.RESERVA_MS[metodo];
  if (!padrao) return { ok: false, motivo: 'Método de pagamento inválido.' };
  const restante = fechoDasInscricoes(ev) - agoraMs;
  if (restante <= 0) return { ok: false, motivo: 'As inscrições deste evento já fecharam (fecham 1 hora antes do início).' };
  if (restante < LIMITES.MIN_RESTANTE_MS[metodo]) {
    return { ok: false, motivo: metodo === METODO.EXPRESS
      ? 'O evento começa daqui a pouco. Já não há tempo para confirmar o pagamento.'
      : 'O evento começa em breve: este método demora demasiado. Tenta o Multicaixa Express.' };
  }
  return { ok: true, prazoMs: Math.min(padrao, restante) };
}

// ------------------------------------------------------------------------------- IBAN (Angola: AO + 23 dígitos)
const normalizarIban = v => String(v ?? '').replace(/\s+/g, '').toUpperCase();
const ibanValido = v => /^AO\d{23}$/.test(normalizarIban(v));
const ibanMascarado = v => {
  const i = normalizarIban(v);
  return i.length >= 8 ? `${i.slice(0, 4)} •••• ${i.slice(-4)}` : null;
};

// ------------------------------------------------------------------------------- repasse
/**
 * Soma o que se deve ao organizador a partir dos PAGAMENTOS do evento (a verdade): só os pagos, aplicados e não reembolsados.
 * Devolve também o que BLOQUEIA o repasse (decisões da equipa em aberto).
 */
function somarParaRepasse(pagamentos, comissaoOmissao = LIMITES.COMISSAO_OMISSAO) {
  const r = { bruto: 0, comissao: 0, liquido: 0, numPagamentos: 0, reembolsado: 0, numReembolsos: 0, bloqueios: [] };
  const bloquear = b => { if (!r.bloqueios.includes(b)) r.bloqueios.push(b); };
  for (const p of pagamentos) {
    if (p.estado === 'PENDENTE') {
      bloquear(BLOQUEIO_REPASSE.PAGAMENTO_POR_DECIDIR);
    } else if (p.estado === 'PAGO') {
      if (p.reembolso?.estado === 'CONCLUIDO') {
        r.reembolsado += Number(p.valor) || 0;
        r.numReembolsos += 1;
      } else if (p.reembolso?.estado === 'SOLICITADO') {
        bloquear(BLOQUEIO_REPASSE.REEMBOLSO_POR_DECIDIR);
      } else if (p.requerRevisao === true || p.origemAplicada !== true) {
        bloquear(BLOQUEIO_REPASSE.PAGAMENTO_A_REVER);
      } else {
        const pct = pctValida(p.origem?.meta?.comissaoPct) ? p.origem.meta.comissaoPct : comissaoOmissao;
        r.bruto += Number(p.valor) || 0;
        r.comissao += comissaoDe(p.valor, pct);
        r.numPagamentos += 1;
      }
    }
  }
  r.liquido = r.bruto - r.comissao;
  return r;
}

const financeiroVazio = () => ({ numPagos: 0, bruto: 0, comissao: 0, liquido: 0, reembolsado: 0 });

/** Id do documento da fila de tratamento de um evento (para logs). */
const idLog = id => crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 8);

module.exports = {
  LIMITES, AGUARDA, ESTADO_REPASSE, BLOQUEIO_REPASSE,
  precoPermitido, lerPreco, pctValida, comissaoDe, liquidoDe, comissaoDaConfig,
  fimDoEvento, fechoDasInscricoes, repasseApos, limiteParaReembolso, prazoDaReserva,
  normalizarIban, ibanValido, ibanMascarado, somarParaRepasse, financeiroVazio, idLog,
};
