'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');
const { criarOrigemEvento } = require('../eventospagos/origem');
const { criarLeitorConfig } = require('../eventospagos/config');

/**
 * ORIGENS do motor: quem pede o pagamento e o que acontece quando ele se confirma. É o ponto de extensão que torna o motor
 * reutilizável (Fase 12 = subscrição; Fase 13 = eventos pagos): para uma origem nova, acrescenta-se UM objecto aqui.
 *
 *   resolver({ db, uid, origemId })      Decide o PREÇO e o que se vende, a partir dos dados do servidor (nunca do telemóvel).
 *                                        -> { valor (AOA, inteiro ≥ 1), titulo, descricao, meta }. `meta` fica congelado no pagamento
 *                                        (o que foi vendido não muda se o catálogo mudar depois). Lança HttpsError se não se pode pagar.
 *   lerParaAplicar(t, pagamento)         Leituras da transacção que confirma o pagamento (todas as leituras antes de qualquer escrita).
 *   aplicarPago(t, ctx, pagamento, { instanteMs, tardio })
 *                                        Escritas na MESMA transacção que marca PAGO: ou ficam as duas coisas, ou nenhuma, e como a
 *                                        transição PENDENTE->PAGO só acontece uma vez, a origem nunca é aplicada duas vezes.
 *                                        -> { aplicado: true } | { aplicado: false, motivo } (ex.: a vaga do evento já não existe: o
 *                                        pagamento fica PAGO mas marcado «a rever» para a equipa reembolsar).
 *   aplicarReembolso(t, ctx, pagamento, { instanteMs })
 *                                        Desfaz o que o pagamento deu (reembolso concluído pela equipa).
 *
 * GANCHOS OPCIONAIS (a subscrição não precisa deles; os eventos pagos da Fase 13 sim — ver eventospagos/origem.js):
 *   resolver devolve também `prazoMaxMs` (a origem pode encurtar o prazo do método, nunca alargá-lo)
 *   lerParaCriar(t, { uid, origemId }) + aplicarCriado(t, ctx, pagamento, { instanteMs, uid })
 *                                        Reservam o que se vende (ex.: a vaga) NA MESMA transacção que cria o pagamento.
 *   aplicarFinal(t, ctx, pagamento, estado, { instanteMs })
 *                                        O pagamento morreu sem ser pago (RECUSADO/EXPIRADO/CANCELADO): devolve a reserva.
 *   impedimentoReembolso(ctx, pagamento, instanteMs)
 *                                        Política própria da origem para o reembolso pedido PELO UTILIZADOR (texto ou null).
 *   aplicarPago pode devolver { aplicado: false, reembolsar: true, motivo }: o motor pede o reembolso sozinho (dinheiro que entrou
 *   mas que não se pode «entregar»: evento cancelado, cheio, terminado).
 *
 * O servidor decide o preço aqui e só aqui. Nenhum `valor`/`preco` vindo da app é lido.
 */
const refSubscricao = (db, uid) => db.doc(`utilizadores/${uid}/subscricao/actual`);

function criarOrigemSubscricao({ db }) {
  return {
    tipo: M.ORIGEM.SUBSCRICAO,

    async resolver({ origemId }) {
      M.exigirId(origemId, 'planoId');
      const snap = await db.doc(`planosSubscricao/${origemId}`).get();
      const plano = snap.exists ? snap.data() : null;
      if (!plano || plano.estado !== 'ACTIVO') throw new HttpsError('not-found', 'Este plano já não está disponível.');
      if (!Number.isInteger(plano.preco) || plano.preco < 1 || !Number.isInteger(plano.duracaoDias) || plano.duracaoDias < 1) {
        throw new HttpsError('failed-precondition', 'Este plano não está bem configurado. Tenta mais tarde.');
      }
      return {
        valor: plano.preco,
        titulo: `Subscrição ${plano.nome}`,
        descricao: `Deeko · plano ${plano.nome}`,
        meta: { planoId: origemId, planoNome: plano.nome, duracaoDias: plano.duracaoDias },
      };
    },

    async lerParaAplicar(t, pagamento) {
      return { sub: await t.get(refSubscricao(db, pagamento.utilizadorId)) };
    },

    /**
     * Prolonga a partir do fim actual (ou de agora, se já expirou/foi cancelada): pagar a renovar antes de acabar não perde dias.
     * O `set` REESCREVE o documento: os marcadores do período anterior (`expiradaEm`, `lembreteFim`, `motivoFim`...) desaparecem,
     * por isso o lembrete de renovação volta a poder sair no período novo.
     */
    aplicarPago(t, ctx, pagamento, { instanteMs }) {
      const meta = pagamento.origem?.meta ?? {};
      if (!Number.isInteger(meta.duracaoDias) || meta.duracaoDias < 1) return { aplicado: false, motivo: 'Plano sem duração.' };
      const actual = ctx.sub.exists ? ctx.sub.data() : null;
      const fimActual = M.emMs(actual?.fim) ?? 0;
      const activa = actual?.estado === 'ACTIVA' && fimActual > instanteMs;
      const inicioMs = activa ? fimActual : instanteMs;
      t.set(refSubscricao(db, pagamento.utilizadorId), {
        planoId: meta.planoId,
        planoNome: meta.planoNome,
        estado: 'ACTIVA',
        inicio: activa ? (actual.inicio ?? new Date(instanteMs)) : new Date(instanteMs),
        fim: new Date(inicioMs + meta.duracaoDias * M.DIA_MS),
        ultimoPagamentoId: pagamento.id,
        actualizadoEm: new Date(instanteMs),
      });
      return { aplicado: true };
    },

    /** Tira ao fim os dias que este pagamento deu. Se não sobrar nada, a subscrição fica CANCELADA. */
    aplicarReembolso(t, ctx, pagamento, { instanteMs }) {
      if (!ctx.sub.exists) return;
      const s = ctx.sub.data();
      const dias = pagamento.origem?.meta?.duracaoDias ?? 0;
      const novoFim = (M.emMs(s.fim) ?? instanteMs) - dias * M.DIA_MS;
      // CANCELADA = terminou antes do fim (reembolso sem dias que sobrem). `motivoFim` fica para o back-office e para a app
      // não avisarem duas vezes: o reembolso já tem o seu aviso (REEMBOLSO_CONCLUIDO).
      t.update(refSubscricao(db, pagamento.utilizadorId), novoFim <= instanteMs
        ? { estado: 'CANCELADA', fim: new Date(instanteMs), canceladaEm: new Date(instanteMs), motivoFim: 'REEMBOLSO', actualizadoEm: new Date(instanteMs) }
        : { fim: new Date(novoFim), actualizadoEm: new Date(instanteMs) });
    },
  };
}

function criarOrigens({ db, extra = {}, lerConfig = criarLeitorConfig(db), haBloqueio = async () => false }) {
  // Eventos pagos (Fase 13): ver functions/eventospagos/origem.js.
  const lista = [criarOrigemSubscricao({ db }), criarOrigemEvento({ db, lerConfig, haBloqueio })];
  const mapa = Object.fromEntries(lista.map(o => [o.tipo, o]));
  return { ...mapa, ...extra };
}

module.exports = { criarOrigens, criarOrigemSubscricao };
