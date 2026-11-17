'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const PM = require('../pagamentos/modelo');
const C = require('../comunidade/modelo');
const E = require('./modelo');

/**
 * Origem EVENTO do motor de pagamentos (Fase 13): o que acontece a uma INSCRIÇÃO quando o seu pagamento nasce, se confirma,
 * morre ou é reembolsado. É o ponto de ligação entre a Fase 9 (eventos) e a Fase 11 (pagamentos) e segue o contrato de
 * `pagamentos/origens.js`, com 4 ganchos que a subscrição não precisa (todos opcionais no motor):
 *
 *   resolver          preço e prazo, SEMPRE do servidor (preço do evento; a app só diz qual evento e o método)
 *   lerParaCriar      leituras da transacção que CRIA o pagamento ...
 *   aplicarCriado     ... e que, NA MESMA transacção, reserva a vaga (inscrição PENDENTE «aguarda pagamento»): ou existem as duas
 *                     coisas (pagamento + vaga) ou nenhuma. Nunca há vaga reservada sem pagamento a correr.
 *   aplicarPago       webhook confirmou: a inscrição passa a CONFIRMADA (se a vaga já tinha sido libertada, tenta recuperá-la;
 *                     se não der, o pagamento fica PAGO mas pede reembolso automático)
 *   aplicarFinal      RECUSADO / EXPIRADO / CANCELADO: a vaga VOLTA AO STOCK (apaga a inscrição e acerta os contadores), na mesma
 *                     transacção que muda o estado do pagamento
 *   impedimentoReembolso  política: o participante só pede reembolso até 24 h antes do início
 *   aplicarReembolso  reembolso concluído: sai do evento (se ainda lá estava) e acerta o financeiro
 *
 * Todas as leituras acontecem antes de qualquer escrita (regra das transacções do Firestore).
 */
const erro = (codigo, mensagem) => new HttpsError(codigo, mensagem);
const n = v => (Number.isFinite(v) ? v : 0);

const eventoIdDe = p => p?.origem?.meta?.eventoId ?? p?.origem?.id ?? null;

function criarOrigemEvento({ db, lerConfig, haBloqueio = async () => false }) {
  const refEvento = id => db.doc(`eventos/${id}`);
  const refInscrito = (id, uid) => db.doc(`eventos/${id}/inscritos/${uid}`);
  const refFinanceiro = id => db.doc(`eventos/${id}/segredos/financeiro`);
  const refRepasse = id => db.doc(`repasses/${id}`);
  const refPerfil = uid => db.doc(`perfisPublicos/${uid}`);
  const refKamone = (matangaId, uid) => db.doc(`matangas/${matangaId}/kamones/${uid}`);

  const dadosPessoa = perfil => ({ nome: perfil.exists ? perfil.data().nome ?? 'Atleta' : 'Atleta', avatarUrl: perfil.exists ? perfil.data().avatarUrl ?? null : null });

  function novaInscricao({ uid, eventoId, pessoa, instanteMs, confirmada, pagamento }) {
    return {
      uid, eventoId, nome: pessoa.nome, avatarUrl: pessoa.avatarUrl,
      estado: confirmada ? C.ESTADO_INSCRICAO.CONFIRMADA : C.ESTADO_INSCRICAO.PENDENTE,
      aguarda: confirmada ? null : E.AGUARDA.PAGAMENTO,
      pagamentoId: pagamento.id,
      pagarAte: confirmada ? null : pagamento.expiraEm ?? null,
      pago: confirmada,
      pagoEm: confirmada ? new Date(instanteMs) : null,
      organizador: false, presente: false, presencaEm: null, metodoPresenca: null, pontosCreditados: 0, tentativasCodigo: 0,
      inscritoEm: new Date(instanteMs),
    };
  }

  /** Comissão (%) que vale para ESTE pagamento: a congelada na compra; sem ela, a das condições actuais. */
  const pctDoPagamento = p => (E.pctValida(p?.origem?.meta?.comissaoPct) ? p.origem.meta.comissaoPct : E.LIMITES.COMISSAO_OMISSAO);

  return {
    tipo: PM.ORIGEM.EVENTO,

    /** Valida (sem escrever) e decide preço e prazo. A transacção de `criar` volta a validar tudo o que é concorrente. */
    async resolver({ uid, origemId, metodo, agoraMs = Date.now() }) {
      PM.exigirId(origemId, 'eventoId');
      const [e, insc] = await Promise.all([refEvento(origemId).get(), refInscrito(origemId, uid).get()]);
      if (!e.exists) throw erro('not-found', 'Este evento não está disponível.');
      const ev = e.data();
      if (ev.estado !== C.ESTADO_EVENTO.ACTIVO) throw erro('failed-precondition', 'Este evento foi cancelado.');
      if (!(n(ev.preco) > 0)) throw erro('failed-precondition', 'Este evento é gratuito: inscreve-te sem pagamento.');
      if (ev.organizadorId === uid) throw erro('failed-precondition', 'És o organizador deste evento.');
      if (ev.visibilidade === C.VISIBILIDADE_EVENTO.KAMONES) {
        const k = ev.matangaId ? await refKamone(ev.matangaId, uid).get() : null;
        if (!k?.exists) throw erro('permission-denied', 'Este evento é só para Kamones da Matanga.');
      }
      if (ev.organizadorId && (await haBloqueio(uid, ev.organizadorId))) throw erro('not-found', 'Este evento não está disponível.');
      if (insc.exists) throw erro('failed-precondition', insc.data().estado === C.ESTADO_INSCRICAO.CONFIRMADA ? 'Já estás inscrito neste evento.' : 'Já tens uma inscrição a aguardar pagamento. Continua-a ou cancela-a primeiro.');
      const prazo = E.prazoDaReserva(metodo, ev, agoraMs); // o prazo (inscrições fechadas) explica-se antes das vagas
      if (!prazo.ok) throw erro('failed-precondition', prazo.motivo);
      if (n(ev.numInscritos) >= n(ev.capacidade)) throw erro('resource-exhausted', 'Este evento já não tem vagas.');
      if (agoraMs > E.fimDoEvento(ev)) throw erro('failed-precondition', 'Este evento já terminou.');

      // Comissão congelada AGORA: a do organizador (se a equipa lhe deu uma condição própria) ou a global.
      const [org, cfg] = await Promise.all([db.doc(`organizadores/${ev.organizadorId}`).get(), lerConfig()]);
      const comissaoPct = org.exists && E.pctValida(org.data().comissaoPct) ? org.data().comissaoPct : E.comissaoDaConfig(cfg);
      const titulo = String(ev.titulo ?? 'Evento').slice(0, 60);
      return {
        valor: ev.preco,
        titulo: `Inscrição: ${titulo}`,
        descricao: `Deeko · inscrição em ${titulo}`,
        prazoMaxMs: prazo.prazoMs,
        meta: { eventoId: origemId, eventoTitulo: titulo, organizadorId: ev.organizadorId ?? null, comissaoPct, eventoInicioMs: PM.emMs(ev.data) },
      };
    },

    async lerParaCriar(t, { uid, origemId }) {
      const e = await t.get(refEvento(origemId));
      const insc = await t.get(refInscrito(origemId, uid));
      const perfil = await t.get(refPerfil(uid));
      return { e, insc, perfil };
    },

    /** Reserva a vaga: inscrição PENDENTE «aguarda pagamento» + contadores, na transacção que cria o pagamento. */
    aplicarCriado(t, ctx, pagamento, { instanteMs, uid }) {
      const eventoId = eventoIdDe(pagamento);
      if (!ctx.e.exists) throw erro('not-found', 'Este evento não está disponível.');
      const ev = ctx.e.data();
      if (ev.estado !== C.ESTADO_EVENTO.ACTIVO) throw erro('failed-precondition', 'Este evento foi cancelado.');
      if (n(ev.preco) !== pagamento.valor) throw erro('failed-precondition', 'O preço do evento mudou. Tenta de novo.');
      if (ctx.insc.exists) throw erro('failed-precondition', 'Já estás inscrito neste evento.');
      if (instanteMs > E.fechoDasInscricoes(ev)) throw erro('failed-precondition', 'As inscrições deste evento já fecharam.');
      // O limite de vagas é garantido AQUI, dentro da transacção: com muita gente a inscrever-se ao mesmo tempo, entram só as que cabem.
      if (n(ev.numInscritos) >= n(ev.capacidade)) throw erro('resource-exhausted', 'Este evento já não tem vagas.');
      t.create(refInscrito(eventoId, uid), novaInscricao({ uid, eventoId, pessoa: dadosPessoa(ctx.perfil), instanteMs, confirmada: false, pagamento }));
      t.update(refEvento(eventoId), { numInscritos: n(ev.numInscritos) + 1, numPendentes: n(ev.numPendentes) + 1 });
    },

    async lerParaAplicar(t, pagamento) {
      const eventoId = eventoIdDe(pagamento);
      if (!eventoId) return { e: { exists: false }, insc: { exists: false }, fin: { exists: false }, repasse: { exists: false }, perfil: { exists: false } };
      const e = await t.get(refEvento(eventoId));
      const insc = await t.get(refInscrito(eventoId, pagamento.utilizadorId));
      const fin = await t.get(refFinanceiro(eventoId));
      const repasse = await t.get(refRepasse(eventoId));
      const perfil = await t.get(refPerfil(pagamento.utilizadorId));
      return { e, insc, fin, repasse, perfil };
    },

    /** O pagamento confirmou-se: a inscrição fica CONFIRMADA e o dinheiro entra na conta do evento. */
    aplicarPago(t, ctx, pagamento, { instanteMs }) {
      const eventoId = eventoIdDe(pagamento);
      const uid = pagamento.utilizadorId;
      if (!ctx.e.exists) return { aplicado: false, reembolsar: true, motivo: 'O evento já não existe.' };
      const ev = ctx.e.data();
      if (ev.estado !== C.ESTADO_EVENTO.ACTIVO) return { aplicado: false, reembolsar: true, motivo: 'O evento foi cancelado antes de o pagamento chegar.' };
      if (instanteMs > E.fimDoEvento(ev)) return { aplicado: false, reembolsar: true, motivo: 'O evento já terminou quando o pagamento chegou.' };

      if (ctx.insc.exists) {
        const insc = ctx.insc.data();
        if (insc.estado === C.ESTADO_INSCRICAO.CONFIRMADA || (insc.pagamentoId && insc.pagamentoId !== pagamento.id)) {
          return { aplicado: false, reembolsar: true, motivo: 'A pessoa já tem outra inscrição (ou outro pagamento) neste evento: este foi pago a mais.' };
        }
        t.update(refInscrito(eventoId, uid), { estado: C.ESTADO_INSCRICAO.CONFIRMADA, aguarda: null, pagarAte: null, pagamentoId: pagamento.id, pago: true, pagoEm: new Date(instanteMs), decididaEm: new Date(instanteMs) });
        t.update(refEvento(eventoId), { numPendentes: Math.max(0, n(ev.numPendentes) - 1) });
      } else {
        // A reserva expirou antes de o dinheiro chegar (pagamento tardio): tenta recuperar a vaga; se já não há, devolve-se o dinheiro.
        if (n(ev.numInscritos) >= n(ev.capacidade)) return { aplicado: false, reembolsar: true, motivo: 'A reserva expirou e o evento já está cheio.' };
        t.create(refInscrito(eventoId, uid), novaInscricao({ uid, eventoId, pessoa: dadosPessoa(ctx.perfil), instanteMs, confirmada: true, pagamento }));
        t.update(refEvento(eventoId), { numInscritos: n(ev.numInscritos) + 1 });
      }

      const fin = ctx.fin.exists ? ctx.fin.data() : E.financeiroVazio();
      const comissao = E.comissaoDe(pagamento.valor, pctDoPagamento(pagamento));
      t.set(refFinanceiro(eventoId), {
        numPagos: n(fin.numPagos) + 1,
        bruto: n(fin.bruto) + pagamento.valor,
        comissao: n(fin.comissao) + comissao,
        liquido: n(fin.liquido) + pagamento.valor - comissao,
        reembolsado: n(fin.reembolsado),
        actualizadoEm: new Date(instanteMs),
      });
      return { aplicado: true };
    },

    /** RECUSADO / EXPIRADO / CANCELADO: a vaga volta ao stock. Só mexe na inscrição que ESTE pagamento reservou. */
    aplicarFinal(t, ctx, pagamento) {
      const eventoId = eventoIdDe(pagamento);
      if (!ctx.insc.exists) return;
      const insc = ctx.insc.data();
      if (insc.pagamentoId !== pagamento.id || insc.estado !== C.ESTADO_INSCRICAO.PENDENTE) return;
      t.delete(refInscrito(eventoId, pagamento.utilizadorId));
      if (ctx.e.exists) {
        const ev = ctx.e.data();
        t.update(refEvento(eventoId), { numInscritos: Math.max(0, n(ev.numInscritos) - 1), numPendentes: Math.max(0, n(ev.numPendentes) - 1) });
      }
    },

    /** O participante pede reembolso: só até 24 h antes do início (a equipa pode sempre reembolsar à mão). */
    impedimentoReembolso(ctx, _pagamento, instanteMs) {
      if (!ctx.e.exists) return null;
      const ev = ctx.e.data();
      if (ev.estado === C.ESTADO_EVENTO.CANCELADO) return null;
      if (instanteMs > E.limiteParaReembolso(ev)) {
        return 'O prazo para pedires reembolso terminou: só é possível até 24 horas antes do início do evento. Fala com o organizador ou com o suporte.';
      }
      return null;
    },

    /** Reembolso concluído: a pessoa sai do evento (se ainda lá estava) e o dinheiro sai das contas do evento. */
    aplicarReembolso(t, ctx, pagamento, { instanteMs }) {
      const eventoId = eventoIdDe(pagamento);
      if (!eventoId) return;
      const insc = ctx.insc.exists ? ctx.insc.data() : null;
      if (insc && insc.pagamentoId === pagamento.id && insc.organizador !== true) {
        t.delete(refInscrito(eventoId, pagamento.utilizadorId));
        if (ctx.e.exists) {
          const ev = ctx.e.data();
          t.update(refEvento(eventoId), {
            numInscritos: Math.max(0, n(ev.numInscritos) - 1),
            numPendentes: Math.max(0, n(ev.numPendentes) - (insc.estado === C.ESTADO_INSCRICAO.PENDENTE ? 1 : 0)),
            numPresentes: Math.max(0, n(ev.numPresentes) - (insc.presente === true ? 1 : 0)),
          });
        }
      }
      // Só o dinheiro que ENTROU nas contas do evento sai delas (um pagamento que nunca foi aplicado nunca lá entrou).
      if (pagamento.origemAplicada === true && ctx.fin.exists) {
        const fin = ctx.fin.data();
        const comissao = E.comissaoDe(pagamento.valor, pctDoPagamento(pagamento));
        t.update(refFinanceiro(eventoId), {
          numPagos: Math.max(0, n(fin.numPagos) - 1),
          bruto: Math.max(0, n(fin.bruto) - pagamento.valor),
          comissao: Math.max(0, n(fin.comissao) - comissao),
          liquido: Math.max(0, n(fin.liquido) - (pagamento.valor - comissao)),
          reembolsado: n(fin.reembolsado) + pagamento.valor,
          actualizadoEm: new Date(instanteMs),
        });
      }
      // O repasse já estava feito (ou calculado): fica marcado para a equipa recalcular antes de pagar.
      if (ctx.repasse.exists && pagamento.origemAplicada === true) {
        t.update(refRepasse(eventoId), { requerRevisao: true, revisaoMotivo: 'REEMBOLSO_POSTERIOR', revisaoEm: new Date(instanteMs) });
      }
    },
  };
}

module.exports = { criarOrigemEvento, eventoIdDe };
