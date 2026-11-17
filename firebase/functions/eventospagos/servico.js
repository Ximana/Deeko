'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const PM = require('../pagamentos/modelo');
const C = require('../comunidade/modelo');
const E = require('./modelo');
const { criarLeitorConfig } = require('./config');

/**
 * Serviço dos EVENTOS PAGOS (Fase 13): o que acontece FORA da transacção de uma inscrição.
 *
 *   tratarCancelamento(eventoId)   evento cancelado: cancela as referências por pagar e pede o reembolso de tudo o que foi pago
 *   varrerCancelamentos()          rede de segurança (agendada): trata os eventos cancelados que ficaram por tratar
 *   gerarRepasses()                (agendada) fim do evento + 3 dias: calcula o que se deve ao organizador
 *   liquidarRepasse / recalcularRepasse / concluirReembolsosDoEvento / definirOrganizador / definirConfig   (equipa, auditadas)
 *
 * Tudo é idempotente: pode correr duas vezes (retry do trigger + varredura) sem pedir dois reembolsos nem gerar dois repasses.
 * O dinheiro nunca se move aqui: os reembolsos e os repasses são TRANSFERÊNCIAS BANCÁRIAS manuais da equipa, registadas no
 * back-office (ver docs/15. VALIDACAO_FASE13.md: «o que ainda depende do contrato T1»).
 */
const erro = (codigo, mensagem) => new HttpsError(codigo, mensagem);

function criarServicoEventosPagos({ db, pagamentos, agora = Date.now, log = console, lerConfig = criarLeitorConfig(db) }) {
  const quando = () => new Date(agora());
  const refEvento = id => db.doc(`eventos/${id}`);
  const refRepasse = id => db.doc(`repasses/${id}`);

  /** Percorre, por páginas, os pagamentos de um evento (consulta só com igualdades: dispensa índice composto). */
  async function* pagamentosDoEvento(eventoId, estado = null) {
    let ultimo = null;
    for (;;) {
      let q = db.collection('pagamentos').where('origem.id', '==', eventoId);
      if (estado) q = q.where('estado', '==', estado);
      if (ultimo) q = q.startAfter(ultimo);
      const r = await q.limit(E.LIMITES.LOTE).get();
      if (!r.docs.length) return;
      yield r.docs.filter(d => d.data().origem?.tipo === PM.ORIGEM.EVENTO);
      if (r.docs.length < E.LIMITES.LOTE) return;
      ultimo = r.docs[r.docs.length - 1];
    }
  }

  // ------------------------------------------------------------------------------ evento cancelado
  /**
   * 1) referências por pagar -> canceladas (ninguém paga um evento que já não existe; a vaga volta ao stock);
   * 2) pagamentos PAGOS -> pedido de reembolso do sistema (a equipa devolve o dinheiro e conclui no back-office);
   * Uma transferência com comprovativo em análise fica como está: se a equipa a aprovar, o motor pede o reembolso sozinho.
   */
  async function tratarCancelamento(eventoId) {
    PM.exigirId(eventoId, 'eventoId');
    const e = await refEvento(eventoId).get();
    if (!e.exists) return { resultado: 'DESCONHECIDO' };
    const ev = e.data();
    if (ev.estado !== C.ESTADO_EVENTO.CANCELADO) return { resultado: 'IGNORADO' };
    if (!(Number(ev.preco) > 0)) return { resultado: 'GRATUITO' };

    const r = { canceladas: 0, reembolsosPedidos: 0, emAnalise: 0, falhas: 0 };
    for await (const lote of pagamentosDoEvento(eventoId, PM.ESTADO.PENDENTE)) {
      for (const d of lote) {
        try {
          const x = await pagamentos.cancelarPorSistema(d.id, 'O evento foi cancelado. Não foi cobrado nada.');
          if (x.resultado === 'CANCELADO') r.canceladas += 1;
          else if (x.resultado === 'EM_ANALISE') r.emAnalise += 1;
        } catch (err) {
          r.falhas += 1;
          log.error?.(`[eventospagos] cancelar pagamento ${d.id}: ${err?.message ?? err}`);
        }
      }
    }
    for await (const lote of pagamentosDoEvento(eventoId, PM.ESTADO.PAGO)) {
      for (const d of lote) {
        if (d.data().reembolso) continue;
        try {
          const x = await pagamentos.pedirReembolsoPorSistema(d.id, 'O evento foi cancelado.');
          if (x.resultado === 'SOLICITADO') r.reembolsosPedidos += 1;
        } catch (err) {
          r.falhas += 1;
          log.error?.(`[eventospagos] reembolso ${d.id}: ${err?.message ?? err}`);
        }
      }
    }
    // Só se dá por tratado sem falhas: a varredura repete o que ficou (tudo é idempotente).
    if (r.falhas === 0) {
      await refEvento(eventoId).update({ reembolsosPorTratar: false, reembolsosTratadosEm: quando(), reembolsosEmAnalise: r.emAnalise });
    }
    return { resultado: r.falhas === 0 ? 'TRATADO' : 'PARCIAL', ...r };
  }

  async function varrerCancelamentos() {
    const q = await db.collection('eventos').where('reembolsosPorTratar', '==', true).limit(25).get();
    const r = { tratados: 0, parciais: 0 };
    for (const d of q.docs) {
      const x = await tratarCancelamento(d.id).catch(err => {
        log.error?.(`[eventospagos] varrer ${d.id}: ${err?.message ?? err}`);
        return { resultado: 'ERRO' };
      });
      if (x.resultado === 'TRATADO' || x.resultado === 'GRATUITO' || x.resultado === 'IGNORADO') r.tratados += 1;
      else r.parciais += 1;
    }
    return r;
  }

  // ------------------------------------------------------------------------------ repasses
  async function somarEvento(eventoId, comissaoOmissao) {
    const todos = [];
    for await (const lote of pagamentosDoEvento(eventoId)) lote.forEach(d => todos.push(d.data()));
    return E.somarParaRepasse(todos, comissaoOmissao);
  }

  /** Cria `repasses/{eventoId}` com o que se deve ao organizador, se já passou o tempo e nada o bloqueia. */
  async function gerarRepasse(eventoId) {
    const e = await refEvento(eventoId).get();
    if (!e.exists) return { resultado: 'DESCONHECIDO' };
    const ev = e.data();
    if (ev.estado !== C.ESTADO_EVENTO.ACTIVO || !(Number(ev.preco) > 0) || ev.repassePendente !== true) return { resultado: 'IGNORADO' };
    if (agora() < (PM.emMs(ev.repasseApos) ?? E.repasseApos(ev))) return { resultado: 'CEDO' };

    const cfg = await lerConfig();
    const soma = await somarEvento(eventoId, cfg.comissaoPct);
    if (soma.bloqueios.length) {
      await refEvento(eventoId).update({ repasseBloqueadoPor: soma.bloqueios, repasseVerificadoEm: quando() });
      return { resultado: 'BLOQUEADO', bloqueios: soma.bloqueios };
    }
    if (soma.numPagamentos === 0) {
      await refEvento(eventoId).update({ repassePendente: false, repasseGeradoEm: quando(), repasseBloqueadoPor: null });
      return { resultado: 'SEM_RECEITA' };
    }
    const fin = await db.doc(`eventos/${eventoId}/segredos/financeiro`).get();
    const conferido = fin.exists && fin.data().bruto === soma.bruto && fin.data().numPagos === soma.numPagamentos;
    return db.runTransaction(async t => {
      const ev2 = await t.get(refEvento(eventoId));
      const existente = await t.get(refRepasse(eventoId));
      if (existente.exists || ev2.data().repassePendente !== true) return { resultado: 'JA_GERADO' };
      t.create(refRepasse(eventoId), {
        eventoId, eventoTitulo: ev.titulo ?? null, organizadorId: ev.organizadorId, organizadorNome: ev.organizadorNome ?? null,
        bruto: soma.bruto, comissao: soma.comissao, liquido: soma.liquido, numPagamentos: soma.numPagamentos, reembolsado: soma.reembolsado,
        conferido, estado: E.ESTADO_REPASSE.POR_LIQUIDAR, requerRevisao: false, criadoEm: quando(),
      });
      t.update(refEvento(eventoId), { repassePendente: false, repasseGeradoEm: quando(), repasseBloqueadoPor: null });
      return { resultado: 'GERADO', liquido: soma.liquido };
    });
  }

  async function gerarRepasses() {
    const q = await db.collection('eventos').where('repassePendente', '==', true).where('repasseApos', '<=', quando()).limit(50).get();
    const r = { gerados: 0, bloqueados: 0, semReceita: 0, erros: 0 };
    for (const d of q.docs) {
      const x = await gerarRepasse(d.id).catch(err => {
        log.error?.(`[eventospagos] repasse ${d.id}: ${err?.message ?? err}`);
        return { resultado: 'ERRO' };
      });
      if (x.resultado === 'GERADO') r.gerados += 1;
      else if (x.resultado === 'BLOQUEADO') r.bloqueados += 1;
      else if (x.resultado === 'SEM_RECEITA') r.semReceita += 1;
      else if (x.resultado === 'ERRO') r.erros += 1;
    }
    return r;
  }

  /** A equipa recalcula um repasse POR LIQUIDAR (ex.: houve um reembolso depois de gerado). Limpa a marca «a rever». */
  async function recalcularRepasse(eventoId) {
    PM.exigirId(eventoId, 'eventoId');
    const cfg = await lerConfig();
    const soma = await somarEvento(eventoId, cfg.comissaoPct);
    return db.runTransaction(async t => {
      const r = await t.get(refRepasse(eventoId));
      if (!r.exists) throw erro('not-found', 'Este evento não tem repasse.');
      if (r.data().estado !== E.ESTADO_REPASSE.POR_LIQUIDAR) throw erro('failed-precondition', 'Este repasse já foi liquidado.');
      if (soma.bloqueios.length) throw erro('failed-precondition', 'Ainda há reembolsos ou pagamentos por decidir neste evento. Trata-os primeiro.');
      const antes = r.data();
      t.update(refRepasse(eventoId), {
        bruto: soma.bruto, comissao: soma.comissao, liquido: soma.liquido, numPagamentos: soma.numPagamentos, reembolsado: soma.reembolsado,
        conferido: true, requerRevisao: false, revisaoMotivo: null, recalculadoEm: quando(),
      });
      return { resultado: 'RECALCULADO', antes: { liquido: antes.liquido, bruto: antes.bruto }, depois: { liquido: soma.liquido, bruto: soma.bruto } };
    });
  }

  /** A equipa fez a transferência ao organizador: regista a referência. O organizador é avisado por trigger. */
  async function liquidarRepasse(ator, { eventoId, referenciaBancaria }) {
    PM.exigirId(eventoId, 'eventoId');
    const ref = String(referenciaBancaria ?? '').trim();
    if (ref.length < 4 || ref.length > 80) throw erro('invalid-argument', 'Indica a referência da transferência (4 a 80 caracteres).');
    return db.runTransaction(async t => {
      const r = await t.get(refRepasse(eventoId));
      if (!r.exists) throw erro('not-found', 'Este evento não tem repasse.');
      const d = r.data();
      if (d.estado === E.ESTADO_REPASSE.LIQUIDADO) return { resultado: 'JA_LIQUIDADO' };
      if (d.requerRevisao === true) throw erro('failed-precondition', 'Houve um reembolso depois de o repasse ser calculado: recalcula-o antes de pagar.');
      t.update(refRepasse(eventoId), {
        estado: E.ESTADO_REPASSE.LIQUIDADO, liquidadoEm: quando(), referenciaBancaria: ref, liquidadoPor: { uid: ator.uid }, // sem o email: o organizador lê este documento
      });
      return { resultado: 'LIQUIDADO', liquido: d.liquido };
    });
  }

  // ------------------------------------------------------------------------------ reembolsos em lote
  /** Conclui os reembolsos SOLICITADOS de um evento com a mesma referência de lote (uma transferência por pessoa, ou um ficheiro de pagamentos). */
  async function concluirReembolsosDoEvento(ator, { eventoId, referenciaBancaria, motivo }) {
    PM.exigirId(eventoId, 'eventoId');
    const r = { concluidos: 0, falhas: 0, restantes: 0 };
    let processados = 0;
    for await (const lote of pagamentosDoEvento(eventoId, PM.ESTADO.PAGO)) {
      for (const d of lote) {
        if (d.data().reembolso?.estado !== PM.REEMBOLSO.SOLICITADO) continue;
        if (processados >= E.LIMITES.MAX_REEMBOLSOS_POR_CHAMADA) { r.restantes += 1; continue; }
        processados += 1;
        try {
          await pagamentos.decidirReembolso(ator, { pagamentoId: d.id, decisao: 'CONCLUIR', motivo, referenciaBancaria });
          r.concluidos += 1;
        } catch (err) {
          r.falhas += 1;
          log.error?.(`[eventospagos] concluir reembolso ${d.id}: ${err?.message ?? err}`);
        }
      }
    }
    return { resultado: 'PROCESSADO', ...r };
  }

  // ------------------------------------------------------------------------------ organizadores e condições
  /**
   * Aprova (ou retira) um organizador de eventos pagos. Guarda os dados do repasse em `organizadores/{uid}` (só a equipa os lê)
   * e marca `utilizadores/{uid}.organizadorEventos` (só o servidor escreve) para a app mostrar o campo «Preço».
   */
  async function definirOrganizador(ator, { uid, activo, comissaoPct = null, banco = null, titular = null, iban = null }) {
    PM.exigirId(uid, 'uid');
    if (typeof activo !== 'boolean') throw erro('invalid-argument', 'activo tem de ser verdadeiro ou falso.');
    if (comissaoPct != null && !E.pctValida(comissaoPct)) throw erro('invalid-argument', `A comissão tem de estar entre 0 e ${E.LIMITES.COMISSAO_MAX} % (até 2 casas decimais).`);
    const dados = {
      banco: String(banco ?? '').trim().slice(0, 60), titular: String(titular ?? '').trim().slice(0, 100), iban: E.normalizarIban(iban),
    };
    if (activo) {
      if (!dados.banco || !dados.titular) throw erro('invalid-argument', 'Indica o banco e o titular da conta para o repasse.');
      if (!E.ibanValido(dados.iban)) throw erro('invalid-argument', 'IBAN inválido: em Angola tem 25 caracteres (AO + 23 dígitos).');
    }
    return db.runTransaction(async t => {
      const u = await t.get(db.doc(`utilizadores/${uid}`));
      if (!u.exists) throw erro('not-found', 'Utilizador não encontrado.');
      const o = await t.get(db.doc(`organizadores/${uid}`));
      const antes = o.exists ? { activo: o.data().activo === true, comissaoPct: o.data().comissaoPct ?? null, iban: E.ibanMascarado(o.data().iban) } : { activo: false, comissaoPct: null, iban: null };
      t.set(db.doc(`organizadores/${uid}`), {
        uid, nome: u.data().nome ?? null, activo, comissaoPct: comissaoPct ?? null, ...dados,
        criadoEm: o.exists ? o.data().criadoEm ?? quando() : quando(), actualizadoEm: quando(), actualizadoPor: { uid: ator.uid, email: ator.email ?? null },
      });
      t.update(db.doc(`utilizadores/${uid}`), { organizadorEventos: activo });
      return { resultado: 'ACTUALIZADO', antes, depois: { activo, comissaoPct: comissaoPct ?? null, iban: E.ibanMascarado(dados.iban) } };
    });
  }

  /** Comissão global da plataforma. Só vale para pagamentos NOVOS (a comissão fica congelada em cada pagamento). */
  async function definirConfig(ator, { comissaoPct }) {
    if (!E.pctValida(comissaoPct)) throw erro('invalid-argument', `A comissão tem de estar entre 0 e ${E.LIMITES.COMISSAO_MAX} % (até 2 casas decimais).`);
    const antes = await lerConfig();
    await db.doc('configuracao/eventosPagos').set({ comissaoPct, versao: antes.versao + 1, actualizadoEm: quando(), actualizadoPor: { uid: ator.uid, email: ator.email ?? null } });
    return { resultado: 'ACTUALIZADO', antes: { comissaoPct: antes.comissaoPct }, depois: { comissaoPct } };
  }

  return {
    tratarCancelamento, varrerCancelamentos, gerarRepasse, gerarRepasses, recalcularRepasse, liquidarRepasse, concluirReembolsosDoEvento,
    definirOrganizador, definirConfig, lerConfig, somarEvento,
  };
}

module.exports = { criarServicoEventosPagos };
