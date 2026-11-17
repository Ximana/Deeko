'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');
const { TIPO_TRANSACCAO } = require('../pontuacao/regras');

/**
 * Serviço dos convites com código (Fase 14). O modelo, o ciclo de uma indicação e o anti-abuso estão em modelo.js.
 *
 * Tudo o que mexe em pontos passa por UMA transacção que escreve os dois movimentos do livro (convidante e convidado) e fecha a
 * indicação. Os ids dos movimentos são determinísticos (`mov.BONUS_CONVITE.{convidado}` / `mov.BONUS_CONVIDADO.{convidado}`), por isso
 * repetir o gatilho, a varredura ou a aprovação à mão NUNCA paga duas vezes.
 *
 * Dependências injectadas: db, servicoPontos (lerParaMovimento/escreverMovimento), haBloqueio (Fase 7), dominio (links), agora, aleatorio, log.
 */
const refConvite = (db, codigo) => db.doc(`convites/${codigo}`);
const refIndicacao = (db, uid) => db.doc(`indicacoes/${uid}`);
const refUtilizador = (db, uid) => db.doc(`utilizadores/${uid}`);
const n = v => (Number.isFinite(v) ? v : 0);

function criarServicoConvites({ db, servicoPontos, haBloqueio = async () => false, dominio = 'deeko.com', agora = Date.now, aleatorio = Math.random, log = console }) {
  const instante = () => new Date(agora());

  async function lerConfig() {
    const s = await db.doc('configuracao/convites').get();
    return M.normalizarConfig(s.exists ? s.data() : null);
  }

  async function lerUtilizador(uid) {
    const s = await refUtilizador(db, uid).get();
    return s.exists ? s.data() : null;
  }

  // ------------------------------------------------------------------------------- o meu código
  /** Cria (uma só vez) e devolve o código de quem pergunta. Idempotente e seguro em simultâneo. */
  async function obterOuCriarCodigo(uid) {
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    const user = await lerUtilizador(uid);
    if (!user) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
    if (user.desactivada === true) throw new HttpsError('permission-denied', 'Conta desactivada.');
    if (user.codigoConvite && M.normalizarCodigo(user.codigoConvite)) return M.normalizarCodigo(user.codigoConvite);

    const quando = instante();
    for (let i = 0; i < 10; i += 1) {
      const tentativa = M.gerarCodigo(aleatorio);
      try {
        const codigo = await db.runTransaction(async t => {
          const u = await t.get(refUtilizador(db, uid));
          if (!u.exists) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
          const existente = M.normalizarCodigo(u.data().codigoConvite);
          if (existente) return existente; // outra chamada ganhou a corrida
          if ((await t.get(refConvite(db, tentativa))).exists) throw Object.assign(new Error('colisão'), { colisao: true });
          t.create(refConvite(db, tentativa), { codigo: tentativa, donoId: uid, activo: true, numRegistos: 0, numRecompensas: 0, criadoEm: quando });
          t.update(refUtilizador(db, uid), { codigoConvite: tentativa });
          return tentativa;
        });
        return codigo;
      } catch (erro) {
        if (!erro.colisao) throw erro;
      }
    }
    throw new HttpsError('unavailable', 'Não foi possível criar o código agora. Tenta de novo.');
  }

  // ------------------------------------------------------------------------------- aplicar código
  const dentroDaJanela = (user, cfg, agoraMs) => {
    const criada = M.emMs(user.criadoEm);
    return criada != null && agoraMs - criada <= cfg.janelaAtribuicaoDias * M.DIA_MS;
  };
  /** O código só vale no início da vida da conta e antes de qualquer actividade (senão comprava-se depois de o esforço estar feito). */
  const podeUsarCodigo = (user, cfg, agoraMs) => !user.indicadoPor && dentroDaJanela(user, cfg, agoraMs)
    && n(user.distanciaTotalKm) === 0 && n(user.totalActividades) === 0;

  async function aplicarCodigo(uid, codigoBruto) {
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    const cfg = await lerConfig();
    if (!cfg.activo) throw new HttpsError('failed-precondition', 'Os convites estão temporariamente indisponíveis.');
    const codigo = M.normalizarCodigo(codigoBruto);
    if (!codigo) throw new HttpsError('invalid-argument', 'Código inválido. Tem 6 letras ou números (ex.: DEEKO-8F3K2A).');

    const convite0 = await refConvite(db, codigo).get();
    if (!convite0.exists || convite0.data().activo !== true) throw new HttpsError('not-found', 'Este código não existe.');
    const donoId = convite0.data().donoId;
    if (donoId === uid) throw new HttpsError('failed-precondition', 'Não podes usar o teu próprio código.');
    if (await haBloqueio(uid, donoId)) throw new HttpsError('not-found', 'Este código não existe.'); // não revela o bloqueio

    const quando = instante();
    const r = await db.runTransaction(async t => {
      const [uSnap, dSnap, iSnap, cSnap] = await Promise.all([
        t.get(refUtilizador(db, uid)), t.get(refUtilizador(db, donoId)), t.get(refIndicacao(db, uid)), t.get(refConvite(db, codigo)),
      ]);
      if (!uSnap.exists) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
      const u = uSnap.data();
      if (u.desactivada === true) throw new HttpsError('permission-denied', 'Conta desactivada.');
      if (iSnap.exists || u.indicadoPor) throw new HttpsError('already-exists', 'Esta conta já usou um código de convite.');
      if (!dentroDaJanela(u, cfg, quando.getTime())) {
        throw new HttpsError('failed-precondition', `O código só pode ser usado nos primeiros ${cfg.janelaAtribuicaoDias} dias da conta.`);
      }
      if (n(u.distanciaTotalKm) > 0 || n(u.totalActividades) > 0) throw new HttpsError('failed-precondition', 'O código só pode ser usado antes da primeira actividade.');
      if (!dSnap.exists || dSnap.data().desactivada === true || !cSnap.exists || cSnap.data().activo !== true) throw new HttpsError('not-found', 'Este código não existe.');

      t.create(refIndicacao(db, uid), {
        codigo, convidanteId: donoId, convidadoId: uid,
        convidanteNome: M.primeiroNome(dSnap.data().nome), convidadoNome: M.primeiroNome(u.nome),
        estado: M.ESTADO.PENDENTE, motivo: null, actividadeId: null, criadoEm: quando,
      });
      t.update(refUtilizador(db, uid), { indicadoPor: donoId });
      t.update(refConvite(db, codigo), { numRegistos: n(cSnap.data().numRegistos) + 1 });
      return { convidante: M.primeiroNome(dSnap.data().nome) };
    });

    return {
      resultado: 'APLICADO', convidante: r.convidante,
      pontosConvidado: cfg.pontosConvidado, distanciaMinimaKm: cfg.distanciaMinimaKm, janelaRecompensaDias: cfg.janelaRecompensaDias,
    };
  }

  // ----------------------------------------------------------------------- o estado para a app
  async function estado(uid) {
    const codigo = await obterOuCriarCodigo(uid);
    const [cfg, user, minha, lista] = await Promise.all([
      lerConfig(),
      lerUtilizador(uid),
      refIndicacao(db, uid).get(),
      db.collection('indicacoes').where('convidanteId', '==', uid).orderBy('criadoEm', 'desc').limit(30).get(),
    ]);
    const indicacoes = lista.docs.map(s => {
      const d = s.data();
      return { convidadoId: d.convidadoId, nome: d.convidadoNome ?? null, estado: d.estado, pontos: d.estado === M.ESTADO.RECOMPENSADA ? n(d.pontosConvidante) : 0, criadoEmMs: M.emMs(d.criadoEm) };
    });
    const contar = e => indicacoes.filter(i => i.estado === e).length;
    const m = minha.exists ? minha.data() : null;
    const agoraMs = agora();
    return {
      activo: cfg.activo,
      codigo,
      codigoVisivel: M.codigoVisivel(codigo),
      ligacao: M.ligacaoConvite(dominio, codigo),
      pontosConvidante: cfg.pontosConvidante,
      pontosConvidado: cfg.pontosConvidado,
      distanciaMinimaKm: cfg.distanciaMinimaKm,
      janelaRecompensaDias: cfg.janelaRecompensaDias,
      maxRecompensas: cfg.maxRecompensasConvidante,
      podeUsarCodigo: cfg.activo && !!user && podeUsarCodigo(user, cfg, agoraMs),
      indicadoPor: m ? { nome: m.convidanteNome ?? null, estado: m.estado } : null,
      resumo: {
        registos: indicacoes.length,
        recompensadas: contar(M.ESTADO.RECOMPENSADA),
        pendentes: contar(M.ESTADO.PENDENTE) + contar(M.ESTADO.REVISAO),
        pontosGanhos: indicacoes.reduce((a, i) => a + i.pontos, 0),
      },
      indicacoes,
    };
  }

  /** Para a página pública do link (Open Graph): só o 1.º nome, e só se o perfil de quem convida for público. */
  async function resumoPublico(codigoBruto) {
    const codigo = M.normalizarCodigo(codigoBruto);
    if (!codigo) return null;
    const c = await refConvite(db, codigo).get();
    if (!c.exists || c.data().activo !== true) return null;
    const perfil = await db.doc(`perfisPublicos/${c.data().donoId}`).get();
    if (!perfil.exists || perfil.data().suspenso === true) return null;
    const publico = perfil.data().perfilPublico !== false;
    const cfg = await lerConfig();
    return { codigo, convidante: publico ? M.primeiroNome(perfil.data().nome) : null, pontosConvidado: cfg.activo ? cfg.pontosConvidado : 0 };
  }

  // --------------------------------------------------------------------------------- recompensa
  async function dispositivosDe(uid) {
    const s = await db.collection(`utilizadores/${uid}/dispositivos`).limit(20).get();
    return s.docs.map(d => d.data());
  }

  /** Suspeitas que mandam a indicação para REVISAO em vez de pagar. `null` = limpa. */
  async function avaliarSuspeitas(ind, cfg, agoraMs) {
    const [convidante, convidado] = await Promise.all([lerUtilizador(ind.convidanteId), lerUtilizador(ind.convidadoId)]);
    if (!convidante || !convidado || convidante.desactivada === true || convidado.desactivada === true) return M.MOTIVO.CONTA_DESACTIVADA;

    const [dispA, dispB] = await Promise.all([dispositivosDe(ind.convidanteId), dispositivosDe(ind.convidadoId)]);
    const chaves = lista => new Set(lista.flatMap(d => [d.instalacaoId && `i:${d.instalacaoId}`, d.fcmToken && `t:${d.fcmToken}`].filter(Boolean)));
    const a = chaves(dispA);
    if ([...chaves(dispB)].some(k => a.has(k))) return M.MOTIVO.DISPOSITIVO_PARTILHADO;

    const doConvidante = db.collection('indicacoes').where('convidanteId', '==', ind.convidanteId);
    const total = (await doConvidante.where('estado', '==', M.ESTADO.RECOMPENSADA).count().get()).data().count;
    if (total >= cfg.maxRecompensasConvidante) return M.MOTIVO.LIMITE_TOTAL;
    const ultimas24h = (await doConvidante.where('estado', '==', M.ESTADO.RECOMPENSADA).where('recompensadaEm', '>=', new Date(agoraMs - M.DIA_MS)).count().get()).data().count;
    if (ultimas24h >= cfg.maxRecompensasPorDia) return M.MOTIVO.LIMITE_DIARIO;

    const criada = M.emMs(ind.criadoEm) ?? agoraMs;
    const registosPerto = (await doConvidante.where('criadoEm', '>=', new Date(criada - M.DIA_MS)).where('criadoEm', '<=', new Date(criada + M.DIA_MS)).count().get()).data().count;
    if (registosPerto > cfg.maxRegistosPorDia) return M.MOTIVO.MUITOS_REGISTOS;
    return null;
  }

  /**
   * Fecha a indicação e (se `pagar`) credita os dois, numa só transacção. `aceitar` diz que estados de partida servem:
   * o gatilho/varredura só tratam PENDENTE; a aprovação da equipa trata REVISAO.
   */
  async function liquidar(convidadoId, { aceitar, estadoFinal, motivo = null, actividadeId = null, decididaPor = null, motivoDecisao = null }) {
    const cfg = await lerConfig();
    return db.runTransaction(async t => {
      const iSnap = await t.get(refIndicacao(db, convidadoId));
      if (!iSnap.exists) return { resultado: 'SEM_INDICACAO' };
      const ind = iSnap.data();
      if (!aceitar.includes(ind.estado)) return { resultado: 'JA_TRATADA', estado: ind.estado };

      const quando = instante();
      const base = { estado: estadoFinal, motivo };
      if (decididaPor) Object.assign(base, { decididaPor, decididaEm: quando, motivoDecisao });

      if (estadoFinal !== M.ESTADO.RECOMPENSADA) {
        t.update(refIndicacao(db, convidadoId), { ...base, ...(actividadeId ? { actividadeId } : {}) });
        return { resultado: estadoFinal };
      }

      // ---- leituras (todas antes de qualquer escrita)
      const pontosA = cfg.pontosConvidante;
      const pontosB = cfg.pontosConvidado;
      const lidosA = pontosA > 0 ? await servicoPontos.lerParaMovimento(t, ind.convidanteId, TIPO_TRANSACCAO.BONUS_CONVITE, convidadoId) : null;
      const lidosB = pontosB > 0 ? await servicoPontos.lerParaMovimento(t, convidadoId, TIPO_TRANSACCAO.BONUS_CONVIDADO, convidadoId) : null;
      const cSnap = await t.get(refConvite(db, ind.codigo));
      if ((lidosA && !lidosA.user.exists) || (lidosB && !lidosB.user.exists)) {
        t.update(refIndicacao(db, convidadoId), { estado: M.ESTADO.RECUSADA, motivo: 'CONTA_REMOVIDA' });
        return { resultado: 'RECUSADA' };
      }

      // ---- escritas
      let creditouA = 0;
      let creditouB = 0;
      if (lidosA) {
        const r = servicoPontos.escreverMovimento(t, lidosA, {
          uid: ind.convidanteId, tipo: TIPO_TRANSACCAO.BONUS_CONVITE, pontos: pontosA,
          descricao: `Convite: ${ind.convidadoNome ?? 'o teu amigo'} fez a primeira actividade`.slice(0, 120), referencia: { convidadoId },
        });
        creditouA = r.resultado === 'REGISTADO' ? pontosA : n(lidosA.mov.exists ? lidosA.mov.data().pontos : 0);
      }
      if (lidosB) {
        const r = servicoPontos.escreverMovimento(t, lidosB, {
          uid: convidadoId, tipo: TIPO_TRANSACCAO.BONUS_CONVIDADO, pontos: pontosB,
          descricao: `Bónus de boas-vindas (convite de ${ind.convidanteNome ?? 'um amigo'})`.slice(0, 120), referencia: { convidanteId: ind.convidanteId },
        });
        creditouB = r.resultado === 'REGISTADO' ? pontosB : n(lidosB.mov.exists ? lidosB.mov.data().pontos : 0);
      }
      t.update(refIndicacao(db, convidadoId), {
        ...base, actividadeId: actividadeId ?? ind.actividadeId ?? null, recompensadaEm: quando, pontosConvidante: creditouA, pontosConvidado: creditouB,
      });
      if (cSnap.exists) t.update(refConvite(db, ind.codigo), { numRecompensas: n(cSnap.data().numRecompensas) + 1 });
      return { resultado: 'RECOMPENSADA', pontosConvidante: creditouA, pontosConvidado: creditouB };
    });
  }

  /**
   * A 1.ª actividade VÁLIDA de um convidado (gatilho e varredura). Devolve o que aconteceu:
   * SEM_INDICACAO | JA_TRATADA | DESACTIVADO | ACTIVIDADE_NAO_SERVE | EXPIRADA | REVISAO | RECOMPENSADA
   */
  async function processarActividade(convidadoId, actividadeId) {
    const iSnap = await refIndicacao(db, convidadoId).get();
    if (!iSnap.exists) return { resultado: 'SEM_INDICACAO' };
    const ind = iSnap.data();
    if (ind.estado !== M.ESTADO.PENDENTE) return { resultado: 'JA_TRATADA', estado: ind.estado };

    const cfg = await lerConfig();
    if (!cfg.activo) return { resultado: 'DESACTIVADO' };
    const agoraMs = agora();
    const criada = M.emMs(ind.criadoEm) ?? agoraMs;
    if (agoraMs > criada + cfg.janelaRecompensaDias * M.DIA_MS) {
      await liquidar(convidadoId, { aceitar: [M.ESTADO.PENDENTE], estadoFinal: M.ESTADO.EXPIRADA });
      return { resultado: 'EXPIRADA' };
    }

    const aSnap = await db.doc(`actividades/${actividadeId}`).get();
    if (!aSnap.exists) return { resultado: 'ACTIVIDADE_NAO_SERVE' };
    const a = aSnap.data();
    const km = n(a.distanciaValidadaKm ?? a.distanciaKm);
    const criadaA = M.emMs(a.criadoEm) ?? 0;
    const serve = a.utilizadorId === convidadoId && a.estadoValidacao === 'VALIDA' && a.eliminada !== true && a.origem !== 'MIGRADA' && a.semPontos !== 'MIGRADA'
      && km >= cfg.distanciaMinimaKm && criadaA >= criada && criadaA <= criada + cfg.janelaRecompensaDias * M.DIA_MS;
    if (!serve) return { resultado: 'ACTIVIDADE_NAO_SERVE' };

    const motivo = await avaliarSuspeitas(ind, cfg, agoraMs);
    if (motivo) {
      const r = await liquidar(convidadoId, { aceitar: [M.ESTADO.PENDENTE], estadoFinal: M.ESTADO.REVISAO, motivo, actividadeId });
      return { ...r, motivo };
    }
    return liquidar(convidadoId, { aceitar: [M.ESTADO.PENDENTE], estadoFinal: M.ESTADO.RECOMPENSADA, actividadeId });
  }

  /** Rede de segurança (agendada): expira o que passou da janela e recupera gatilhos falhados. */
  async function varrer({ limite = 200 } = {}) {
    const cfg = await lerConfig();
    const snap = await db.collection('indicacoes').where('estado', '==', M.ESTADO.PENDENTE).orderBy('criadoEm', 'asc').limit(limite).get();
    const resumo = { encontradas: snap.docs.length, expiradas: 0, recompensadas: 0, revisao: 0, falhas: 0 };
    const agoraMs = agora();
    for (const s of snap.docs) {
      const ind = s.data();
      try {
        const criada = M.emMs(ind.criadoEm) ?? agoraMs;
        if (agoraMs > criada + cfg.janelaRecompensaDias * M.DIA_MS) {
          const r = await liquidar(ind.convidadoId, { aceitar: [M.ESTADO.PENDENTE], estadoFinal: M.ESTADO.EXPIRADA });
          if (r.resultado === M.ESTADO.EXPIRADA) resumo.expiradas += 1;
        } else if (cfg.activo) {
          const act = await db.collection('actividades').where('utilizadorId', '==', ind.convidadoId).where('estadoValidacao', '==', 'VALIDA')
            .where('criadoEm', '>=', new Date(criada)).orderBy('criadoEm', 'asc').limit(5).get();
          for (const a of act.docs) {
            const r = await processarActividade(ind.convidadoId, a.id);
            if (r.resultado === M.ESTADO.RECOMPENSADA) { resumo.recompensadas += 1; break; }
            if (r.resultado === M.ESTADO.REVISAO) { resumo.revisao += 1; break; }
          }
        }
      } catch (erro) {
        resumo.falhas += 1;
        log.error?.(`[convites] varrer ${ind.convidadoId} falhou`, erro);
      }
    }
    return resumo;
  }

  // --------------------------------------------------------------------------- administração
  async function listar({ estado: filtro = null, limite = 50 } = {}) {
    if (filtro != null && !Object.values(M.ESTADO).includes(filtro)) throw new HttpsError('invalid-argument', 'Estado inválido.');
    let q = db.collection('indicacoes');
    if (filtro) q = q.where('estado', '==', filtro);
    const snap = await q.orderBy('criadoEm', 'desc').limit(Math.min(Math.max(1, Number(limite) || 50), 100)).get();
    return {
      indicacoes: snap.docs.map(s => {
        const d = s.data();
        return {
          convidadoId: s.id, convidanteId: d.convidanteId, convidadoNome: d.convidadoNome ?? null, convidanteNome: d.convidanteNome ?? null, codigo: d.codigo,
          estado: d.estado, motivo: d.motivo ?? null, criadoEmMs: M.emMs(d.criadoEm), recompensadaEmMs: M.emMs(d.recompensadaEm),
          pontosConvidante: n(d.pontosConvidante), pontosConvidado: n(d.pontosConvidado), actividadeId: d.actividadeId ?? null,
          decididaPor: d.decididaPor ?? null, motivoDecisao: d.motivoDecisao ?? null,
        };
      }),
    };
  }

  async function resumoAdmin() {
    const contagens = {};
    for (const e of Object.values(M.ESTADO)) contagens[e] = (await db.collection('indicacoes').where('estado', '==', e).count().get()).data().count;
    return { contagens, config: await lerConfig() };
  }

  async function decidir(ator, { convidadoId, decisao, motivo }) {
    if (typeof convidadoId !== 'string' || !convidadoId) throw new HttpsError('invalid-argument', 'convidadoId inválido.');
    if (!['APROVAR', 'RECUSAR'].includes(decisao)) throw new HttpsError('invalid-argument', 'Decisão inválida.');
    const r = decisao === 'APROVAR'
      ? await liquidar(convidadoId, { aceitar: [M.ESTADO.REVISAO], estadoFinal: M.ESTADO.RECOMPENSADA, decididaPor: ator.uid, motivoDecisao: motivo ?? null })
      : await liquidar(convidadoId, { aceitar: [M.ESTADO.PENDENTE, M.ESTADO.REVISAO], estadoFinal: M.ESTADO.RECUSADA, decididaPor: ator.uid, motivoDecisao: motivo ?? null });
    if (r.resultado === 'SEM_INDICACAO') throw new HttpsError('not-found', 'Indicação inexistente.');
    if (r.resultado === 'JA_TRATADA') throw new HttpsError('failed-precondition', `Esta indicação já está ${r.estado}.`);
    return r;
  }

  async function definirConfig(ator, dados) {
    const v = M.validarConfig(dados);
    if (v.erro) throw new HttpsError('invalid-argument', v.erro);
    const actual = await lerConfig();
    const nova = { ...v.valor, versao: actual.versao + 1, actualizadoEm: instante(), actualizadoPor: ator.uid };
    await db.doc('configuracao/convites').set(nova);
    return { resultado: 'GUARDADA', versao: nova.versao };
  }

  // ------------------------------------------------------------------------------- conta eliminada
  async function apagarDadosDoUtilizador(uid) {
    let apagados = 0;
    const user = await lerUtilizador(uid);
    const codigo = M.normalizarCodigo(user?.codigoConvite);
    if (codigo) { await refConvite(db, codigo).delete(); apagados += 1; }
    const minha = await refIndicacao(db, uid).get();
    if (minha.exists) { await refIndicacao(db, uid).delete(); apagados += 1; }
    // Quem convidou e saiu: o que estava por decidir fecha-se; o histórico pago fica sem o nome.
    const dele = await db.collection('indicacoes').where('convidanteId', '==', uid).limit(400).get();
    for (const s of dele.docs) {
      const d = s.data();
      const aberta = d.estado === M.ESTADO.PENDENTE || d.estado === M.ESTADO.REVISAO;
      await s.ref.update({ convidanteNome: null, ...(aberta ? { estado: M.ESTADO.RECUSADA, motivo: 'CONVIDANTE_REMOVIDO' } : {}) });
      apagados += 1;
    }
    return { apagados };
  }

  return {
    lerConfig, obterOuCriarCodigo, aplicarCodigo, estado, resumoPublico,
    processarActividade, varrer, listar, resumoAdmin, decidir, definirConfig, apagarDadosDoUtilizador,
    podeUsarCodigo,
  };
}

module.exports = { criarServicoConvites };
