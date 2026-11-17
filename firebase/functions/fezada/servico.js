'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const { TIPO_TRANSACCAO } = require('../pontuacao/regras');
const M = require('./modelo');

/**
 * Serviço da Fezada (Fase 10): resgatar, cancelar, validar no balcão do parceiro e expirar. TUDO aqui, nunca no cliente.
 *
 * GARANTIAS
 *  - SEM SOBREVENDA: `resgatar` lê a recompensa, o saldo e os contadores e escreve o stock, o livro e o resgate NUMA transacção.
 *    O Firestore serializa as que tocam no mesmo documento: com N pedidos simultâneos para a última unidade só um passa;
 *    os outros repetem-se, vêem `stock == 0` e recebem «esgotada» (e nada lhes é debitado).
 *  - PONTOS: o débito e o estorno vão para o LIVRO da Fase 4 (`GASTO_RECOMPENSA` / `ESTORNO_RESGATE`, ids determinísticos
 *    `mov.<tipo>.<resgateId>`) na MESMA transacção - o saldo nunca diverge do livro. O estorno devolve `resgate.pontos`, o custo
 *    CONGELADO no momento do resgate (mudar o preço da recompensa depois não altera o que se devolve).
 *  - IDEMPOTENTE: o id do resgate é `{uid}-{pedidoId}` e o `pedidoId` vem da app (um por toque, reutilizado nas repetições por falta de
 *    rede). Repetir o pedido devolve o mesmo resgate e não gasta duas vezes; cancelar duas vezes estorna uma só.
 *  - CÓDIGO ÚNICO: gerado no servidor (crypto) e reservado em `codigosResgate/{codigo}` na mesma transacção.
 *  - ANTI-ABUSO: máx. resgates e cancelamentos por dia (Angola), máx. resgates por usar, limite por pessoa por recompensa.
 *  - BALCÃO: só quem tem papel e, sendo operador, pertence ao parceiro do resgate; falhas seguidas travam a conta.
 *
 * Dependências injectadas: db, servicoPontos (lerParaMovimento, escreverMovimento), agora, gerarCodigo, log.
 */
const refResgate = (db, id) => db.doc(`resgates/${id}`);
const refCodigo = (db, codigo) => db.doc(`codigosResgate/${codigo}`);
const refDia = (db, uid, dia) => db.doc(`utilizadores/${uid}/resgatesDia/${dia}`);
const refBalcao = (db, uid) => db.doc(`limitesBalcao/${uid}`);

const E = M.ESTADO_RESGATE;
const erro = (codigo, mensagem) => new HttpsError(codigo, mensagem);

function criarServicoFezada({ db, servicoPontos, agora = Date.now, gerarCodigo = M.gerarCodigoResgate, log = console }) {
  // ================================================================== resgatar
  /**
   * @returns {{resultado:'CRIADO'|'JA_RESGATADO', resgate:object, saldo:number|null}}
   */
  async function resgatar(uid, recompensaId, pedidoId) {
    M.exigirId(uid, 'uid');
    M.exigirId(recompensaId, 'recompensaId');
    if (!M.pedidoValido(pedidoId)) throw erro('invalid-argument', 'pedidoId: inválido (8 a 40 letras, números, - ou _).');
    const id = M.idResgate(uid, pedidoId);

    return db.runTransaction(async t => {
      // ---- 1. leituras (todas antes de qualquer escrita)
      const instante = agora();
      const dia = M.diaDeAngola(instante);
      const existente = await t.get(refResgate(db, id));
      if (existente.exists) {
        const e = existente.data();
        if (e.recompensaId !== recompensaId || e.utilizadorId !== uid) throw erro('invalid-argument', 'pedidoId: já foi usado noutro pedido.');
        return { resultado: 'JA_RESGATADO', resgate: M.resumoResgate(id, e, instante), saldo: null };
      }
      const recSnap = await t.get(db.doc(`recompensas/${recompensaId}`));
      const recompensa = recSnap.exists ? recSnap.data() : null;
      const parceiroSnap = recompensa ? await t.get(db.doc(`parceiros/${recompensa.parceiroId}`)) : null;
      const parceiro = parceiroSnap?.exists ? parceiroSnap.data() : null;
      const lidos = await servicoPontos.lerParaMovimento(t, uid, TIPO_TRANSACCAO.GASTO_RECOMPENSA, id);
      const diaSnap = await t.get(refDia(db, uid, dia));
      const activos = await t.get(db.collection('resgates').where('utilizadorId', '==', uid).where('estado', '==', E.ACTIVO).limit(M.LIMITES.MAX_ACTIVOS));
      let jaTemDestaRecompensa = 0;
      if (recompensa?.limitePorUtilizador != null) {
        const meus = await t.get(db.collection('resgates').where('utilizadorId', '==', uid).where('recompensaId', '==', recompensaId).where('estado', 'in', [E.ACTIVO, E.UTILIZADO]).limit(M.LIMITES.LIMITE_POR_UTILIZADOR_MAX + 1));
        jaTemDestaRecompensa = meus.docs.length;
      }
      // Código único: reserva-se um que ainda não exista (colisão = 1 em ~10^15; a repetição é só rigor).
      let codigo = null;
      for (let i = 0; i < M.LIMITES.TENTATIVAS_CODIGO && !codigo; i += 1) {
        const candidato = gerarCodigo();
        if (!(await t.get(refCodigo(db, candidato))).exists) codigo = candidato;
      }
      if (!codigo) throw erro('internal', 'Não foi possível gerar o código. Tenta de novo.');

      // ---- 2. validações
      const motivo = M.motivoIndisponivel(recompensa, parceiro, instante);
      if (motivo) throw erro('failed-precondition', M.MENSAGEM_INDISPONIVEL[motivo]);
      if (!lidos.user.exists) throw erro('failed-precondition', 'A conta ainda não tem perfil.');
      const u = lidos.user.data();
      if (u.desactivada === true) throw erro('permission-denied', 'Conta desactivada.');

      const custo = recompensa.pontosNecessarios;
      if (!Number.isInteger(custo) || custo < 1) throw erro('failed-precondition', 'Esta recompensa não está bem configurada. Tenta mais tarde.');
      if ((u.saldoPontos ?? 0) < custo) throw erro('failed-precondition', `Pontos insuficientes: faltam ${custo - (u.saldoPontos ?? 0)}.`);

      const contadores = diaSnap.exists ? diaSnap.data() : {};
      if ((contadores.resgates ?? 0) >= M.LIMITES.MAX_RESGATES_POR_DIA) {
        throw erro('resource-exhausted', `Atingiste o limite de ${M.LIMITES.MAX_RESGATES_POR_DIA} resgates por dia. Volta amanhã.`);
      }
      if (activos.docs.length >= M.LIMITES.MAX_ACTIVOS) {
        throw erro('resource-exhausted', `Já tens ${M.LIMITES.MAX_ACTIVOS} resgates por usar. Usa (ou cancela) algum antes de resgatar mais.`);
      }
      if (recompensa.limitePorUtilizador != null && jaTemDestaRecompensa >= recompensa.limitePorUtilizador) {
        throw erro('resource-exhausted', recompensa.limitePorUtilizador === 1
          ? 'Esta recompensa só pode ser resgatada uma vez por pessoa.'
          : `Esta recompensa só pode ser resgatada ${recompensa.limitePorUtilizador} vezes por pessoa.`);
      }

      // ---- 3. escritas
      const mov = servicoPontos.escreverMovimento(t, lidos, {
        uid, tipo: TIPO_TRANSACCAO.GASTO_RECOMPENSA, pontos: -custo, descricao: `Resgate: ${recompensa.titulo}`.slice(0, 120), referencia: { resgateId: id, recompensaId },
      });
      if (mov.resultado === 'SALDO_INSUFICIENTE') throw erro('failed-precondition', 'Pontos insuficientes.');
      if (mov.resultado !== 'REGISTADO') throw erro('aborted', 'Não foi possível registar o movimento. Tenta de novo.');

      const validoAte = new Date(M.validadeDoResgate(recompensa, instante));
      const resgate = {
        utilizadorId: uid,
        utilizadorNome: M.nomeAbreviado(u.nome),
        recompensaId,
        parceiroId: recompensa.parceiroId,
        parceiro: { nome: parceiro.nome, logoUrl: parceiro.logoUrl ?? null, logo: parceiro.logo ?? null },
        titulo: recompensa.titulo,
        condicoes: recompensa.condicoes ?? null,
        pontos: custo,
        codigo,
        estado: E.ACTIVO,
        criadoEm: new Date(instante),
        validoAte,
        utilizadoEm: null,
        canceladoEm: null,
        expiradoEm: null,
        validadoPor: null,
        avisoExpiraEm: null,
      };
      t.create(refResgate(db, id), resgate);
      t.create(refCodigo(db, codigo), { resgateId: id, parceiroId: recompensa.parceiroId, uid, criadoEm: new Date(instante) });
      const alteracoes = { numResgates: (recompensa.numResgates ?? 0) + 1 };
      if (recompensa.stock != null) alteracoes.stock = recompensa.stock - 1;
      t.update(db.doc(`recompensas/${recompensaId}`), alteracoes);
      t.set(refDia(db, uid, dia), { dia, resgates: (contadores.resgates ?? 0) + 1, cancelamentos: contadores.cancelamentos ?? 0 });

      return { resultado: 'CRIADO', resgate: M.resumoResgate(id, resgate, instante), saldo: mov.saldo };
    });
  }

  // ================================================================== cancelar
  /**
   * Cancela um resgate ACTIVO e devolve os pontos. `por`: UTILIZADOR (dono, sujeito ao limite diário) ou ADMIN (a equipa).
   * Depois de expirado ou usado, já não se cancela - nem a equipa: um cupão usado foi entregue (ajusta-se à mão, se for erro).
   */
  async function cancelar(resgateId, { uid = null, por = M.CANCELADO_POR.UTILIZADOR, motivo = null } = {}) {
    M.exigirId(resgateId, 'resgateId');
    return db.runTransaction(async t => {
      const instante = agora();
      const dia = M.diaDeAngola(instante);
      const snap = await t.get(refResgate(db, resgateId));
      if (!snap.exists) throw erro('not-found', 'Resgate não encontrado.');
      const r = snap.data();
      if (por === M.CANCELADO_POR.UTILIZADOR && r.utilizadorId !== uid) throw erro('not-found', 'Resgate não encontrado.'); // não revela que existe
      if (r.estado === E.CANCELADO) return { resultado: 'JA_CANCELADO', resgate: M.resumoResgate(resgateId, r, instante) };
      if (r.estado === E.UTILIZADO) throw erro('failed-precondition', 'Este resgate já foi utilizado: já não se pode cancelar.');
      if (r.estado === E.EXPIRADO || (M.emMs(r.validoAte) ?? Infinity) <= instante) throw erro('failed-precondition', 'Este resgate já expirou: já não se pode cancelar.');

      const recSnap = await t.get(db.doc(`recompensas/${r.recompensaId}`));
      const lidos = await servicoPontos.lerParaMovimento(t, r.utilizadorId, TIPO_TRANSACCAO.ESTORNO_RESGATE, resgateId);
      const diaSnap = por === M.CANCELADO_POR.UTILIZADOR ? await t.get(refDia(db, r.utilizadorId, dia)) : null;
      const contadores = diaSnap?.exists ? diaSnap.data() : {};
      if (por === M.CANCELADO_POR.UTILIZADOR && (contadores.cancelamentos ?? 0) >= M.LIMITES.MAX_CANCELAMENTOS_POR_DIA) {
        throw erro('resource-exhausted', `Atingiste o limite de ${M.LIMITES.MAX_CANCELAMENTOS_POR_DIA} cancelamentos por dia. Volta amanhã.`);
      }

      const mov = servicoPontos.escreverMovimento(t, lidos, {
        uid: r.utilizadorId, tipo: TIPO_TRANSACCAO.ESTORNO_RESGATE, pontos: r.pontos, descricao: `Estorno do resgate: ${r.titulo}`.slice(0, 120), referencia: { resgateId, recompensaId: r.recompensaId },
      });
      if (mov.resultado === 'SEM_UTILIZADOR') throw erro('failed-precondition', 'A conta já não existe.');
      if (mov.resultado !== 'REGISTADO') throw erro('aborted', 'Não foi possível devolver os pontos. Tenta de novo.');

      t.update(refResgate(db, resgateId), {
        estado: E.CANCELADO, canceladoEm: new Date(instante), canceladoPor: por, motivoCancelamento: motivo ?? null,
      });
      // A unidade volta à loja (se a recompensa ainda existe e tem stock controlado).
      if (recSnap.exists) {
        const rec = recSnap.data();
        const alteracoes = { numResgates: Math.max(0, (rec.numResgates ?? 0) - 1) };
        if (rec.stock != null) alteracoes.stock = rec.stock + 1;
        t.update(db.doc(`recompensas/${r.recompensaId}`), alteracoes);
      }
      if (por === M.CANCELADO_POR.UTILIZADOR) {
        t.set(refDia(db, r.utilizadorId, dia), { dia, resgates: contadores.resgates ?? 0, cancelamentos: (contadores.cancelamentos ?? 0) + 1 });
      }
      return { resultado: 'CANCELADO', pontosDevolvidos: r.pontos, saldo: mov.saldo, resgate: M.resumoResgate(resgateId, { ...r, estado: E.CANCELADO, canceladoEm: new Date(instante) }, instante) };
    });
  }

  // ================================================================== balcão do parceiro
  async function podeOperar(ator, parceiroId) {
    if (ator?.papeis?.admin === true || ator?.papeis?.parceiros === true) return true;
    if (ator?.papeis?.balcao === true) {
      const s = await db.doc(`parceiros/${parceiroId}/operadores/${ator.uid}`).get();
      return s.exists && s.data().activo === true;
    }
    return false;
  }

  async function exigirSemBloqueio(uid) {
    const s = await refBalcao(db, uid).get();
    if (!s.exists) return;
    const { falhas = 0, desdeMs = 0 } = s.data();
    if (falhas >= M.LIMITES.BALCAO_FALHAS_MAX && agora() - desdeMs < M.LIMITES.BALCAO_JANELA_MS) {
      throw erro('resource-exhausted', 'Demasiadas tentativas com códigos inválidos. Espera alguns minutos e tenta de novo.');
    }
  }

  async function registarFalha(uid) {
    await db.runTransaction(async t => {
      const s = await t.get(refBalcao(db, uid));
      const d = s.exists ? s.data() : { falhas: 0, desdeMs: 0 };
      const fora = agora() - (d.desdeMs ?? 0) >= M.LIMITES.BALCAO_JANELA_MS;
      t.set(refBalcao(db, uid), fora ? { falhas: 1, desdeMs: agora() } : { falhas: (d.falhas ?? 0) + 1, desdeMs: d.desdeMs });
    });
  }

  /** Código (digitado ou lido do QR) -> o resgate, depois de confirmar que este operador pode tratá-lo. */
  async function localizar(codigoBruto, ator) {
    if (!ator?.uid) throw erro('unauthenticated', 'Sem sessão.');
    await exigirSemBloqueio(ator.uid);
    const codigo = M.normalizarCodigo(codigoBruto);
    if (!codigo) {
      await registarFalha(ator.uid);
      throw erro('invalid-argument', 'Código inválido. São 10 letras e números (DEEKO-XXXXX-XXXXX).');
    }
    const idx = await refCodigo(db, codigo).get();
    if (!idx.exists) {
      await registarFalha(ator.uid);
      throw erro('not-found', 'Código não reconhecido.');
    }
    const { resgateId, parceiroId } = idx.data();
    if (!(await podeOperar(ator, parceiroId))) {
      await registarFalha(ator.uid);
      throw erro('permission-denied', 'Este código não pertence a um resgate do teu parceiro.');
    }
    return { codigo, resgateId, parceiroId };
  }

  /** Só leitura: o que o parceiro vê ao ler o código, antes de confirmar. */
  async function consultar(codigoBruto, ator) {
    const { resgateId } = await localizar(codigoBruto, ator);
    const snap = await refResgate(db, resgateId).get();
    if (!snap.exists) throw erro('not-found', 'Código não reconhecido.');
    return { resgate: M.resumoResgate(resgateId, snap.data(), agora()) };
  }

  /** Marca como UTILIZADO. Idempotente: um código já usado devolve JA_UTILIZADO (o balcão mostra QUANDO). */
  async function validar(codigoBruto, ator, { metodo = 'CODIGO' } = {}) {
    const { resgateId } = await localizar(codigoBruto, ator);
    const resultado = await db.runTransaction(async t => {
      const instante = agora();
      const snap = await t.get(refResgate(db, resgateId));
      if (!snap.exists) throw erro('not-found', 'Código não reconhecido.');
      const r = snap.data();
      if (r.estado === E.UTILIZADO) return { resultado: 'JA_UTILIZADO', resgate: M.resumoResgate(resgateId, r, instante) };
      if (r.estado === E.CANCELADO) throw erro('failed-precondition', 'Este resgate foi cancelado: não é válido.');
      if (r.estado === E.EXPIRADO || (M.emMs(r.validoAte) ?? Infinity) <= instante) throw erro('failed-precondition', 'Este resgate expirou: não é válido.');
      const validado = { ...r, estado: E.UTILIZADO, utilizadoEm: new Date(instante) };
      t.update(refResgate(db, resgateId), {
        estado: E.UTILIZADO,
        utilizadoEm: validado.utilizadoEm,
        validadoPor: ator.uid,
        validadoPorEmail: ator.email ?? null,
        validadoMetodo: metodo === 'QR' ? 'QR' : 'CODIGO',
      });
      return { resultado: 'VALIDADO', resgate: M.resumoResgate(resgateId, validado, instante) };
    });
    await db.doc(`limitesBalcao/${ator.uid}`).delete().catch(() => {}); // uma validação certa zera as falhas
    return resultado;
  }

  /** As últimas validações deste operador (o balcão confere o que já fez). */
  async function validacoesRecentes(ator) {
    if (!ator?.uid) throw erro('unauthenticated', 'Sem sessão.');
    const snap = await db.collection('resgates').where('validadoPor', '==', ator.uid).orderBy('utilizadoEm', 'desc').limit(M.LIMITES.RECENTES_BALCAO).get();
    return { resgates: snap.docs.map(s => M.resumoResgate(s.id, s.data(), agora())) };
  }

  // ================================================================== expirar
  /**
   * Agendado: ACTIVO com `validoAte` passado -> EXPIRADO. Cada um na sua transacção (relê o estado: pode ter sido usado ou
   * cancelado entretanto). Não devolve pontos nem stock (ver ESTORNAR_NA_EXPIRACAO).
   */
  async function expirarResgates({ limite = M.LIMITES.LOTE } = {}) {
    const instante = agora();
    const vencidos = await db.collection('resgates').where('estado', '==', E.ACTIVO).where('validoAte', '<=', new Date(instante)).orderBy('validoAte', 'asc').limit(limite).get();
    const resumo = { encontrados: vencidos.docs.length, expirados: 0, ignorados: 0, falhas: 0 };
    for (const s of vencidos.docs) {
      try {
        const feito = await db.runTransaction(async t => {
          const actual = await t.get(refResgate(db, s.id));
          if (!actual.exists || actual.data().estado !== E.ACTIVO || (M.emMs(actual.data().validoAte) ?? Infinity) > instante) return false;
          t.update(refResgate(db, s.id), { estado: E.EXPIRADO, expiradoEm: new Date(instante) });
          return true;
        });
        if (feito) resumo.expirados += 1;
        else resumo.ignorados += 1;
      } catch (e) {
        resumo.falhas += 1;
        log.error?.(`[fezada] expirar ${s.id}:`, e?.message ?? e);
      }
    }
    return resumo;
  }

  /** Para os avisos: ACTIVOS que expiram dentro de `AVISO_EXPIRA_DIAS` e ainda não foram avisados. */
  async function resgatesAExpirar({ limite = M.LIMITES.LOTE } = {}) {
    const instante = agora();
    const snap = await db.collection('resgates')
      .where('estado', '==', E.ACTIVO)
      .where('validoAte', '>', new Date(instante))
      .where('validoAte', '<=', new Date(instante + M.LIMITES.AVISO_EXPIRA_DIAS * M.DIA_MS))
      .orderBy('validoAte', 'asc').limit(limite).get();
    return snap.docs.filter(s => s.data().avisoExpiraEm == null).map(s => ({ id: s.id, ...s.data() }));
  }

  async function marcarAvisoExpiracao(resgateId) {
    await db.runTransaction(async t => {
      const s = await t.get(refResgate(db, resgateId));
      if (s.exists && s.data().estado === E.ACTIVO && s.data().avisoExpiraEm == null) t.update(refResgate(db, resgateId), { avisoExpiraEm: new Date(agora()) });
    });
  }

  // ================================================================== conta eliminada
  /**
   * A conta foi apagada: as unidades por usar voltam à loja e os resgates (dados pessoais) vão com ela. Os pontos já não existem.
   * Também apaga o índice de códigos e os contadores do dia.
   */
  async function apagarDadosDoUtilizador(uid) {
    let apagados = 0;
    let devolvidas = 0;
    for (;;) {
      const pagina = await db.collection('resgates').where('utilizadorId', '==', uid).limit(M.LIMITES.LOTE).get();
      if (!pagina.docs.length) break;
      for (const s of pagina.docs) {
        const r = s.data();
        if (r.estado === E.ACTIVO) {
          await db.runTransaction(async t => {
            const actual = await t.get(refResgate(db, s.id));
            if (!actual.exists || actual.data().estado !== E.ACTIVO) return;
            const rec = await t.get(db.doc(`recompensas/${r.recompensaId}`));
            if (rec.exists) {
              const d = rec.data();
              t.update(db.doc(`recompensas/${r.recompensaId}`), { numResgates: Math.max(0, (d.numResgates ?? 0) - 1), ...(d.stock != null ? { stock: d.stock + 1 } : {}) });
              devolvidas += 1;
            }
          });
        }
        if (r.codigo) await refCodigo(db, r.codigo).delete();
        await s.ref.delete();
        apagados += 1;
      }
    }
    for (;;) {
      const dias = await db.collection(`utilizadores/${uid}/resgatesDia`).limit(M.LIMITES.LOTE).get();
      if (!dias.docs.length) break;
      await Promise.all(dias.docs.map(d => d.ref.delete()));
    }
    return { apagados, devolvidas };
  }

  return {
    resgatar, cancelar, consultar, validar, validacoesRecentes, expirarResgates, resgatesAExpirar, marcarAvisoExpiracao,
    apagarDadosDoUtilizador, podeOperar,
  };
}

module.exports = { criarServicoFezada };
