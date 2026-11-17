'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const { TIPO_TRANSACCAO } = require('../pontuacao/regras');
const M = require('./modelo');

/**
 * Serviço de desafios (Fase 6). Ver desafios/modelo.js para o modelo de dados e as regras do
 * que conta.
 *
 * GARANTIAS
 *  - Participar é idempotente (participar duas vezes não duplica nem apaga progresso).
 *  - O progresso é a soma das contribuições (uma por actividade); cada evento de uma actividade
 *    acerta a diferença numa transacção. Reprocessar, em série ou em simultâneo, dá o mesmo.
 *  - Concluir um desafio e creditar o bónus é UMA transacção: marca o participante, acrescenta o
 *    movimento ao livro (BONUS_META_DESAFIO, id determinístico `mov.BONUS_META_DESAFIO.{desafio}`),
 *    actualiza o saldo e o contador `desafiosConcluidos`. Ou acontece tudo, ou nada - e só uma vez.
 *  - A conclusão é DEFINITIVA: se uma actividade for eliminada depois, os pontos mantêm-se (um
 *    moderador pode ajustá-los à mão). Mantém-se também o crédito se o progresso voltar a descer.
 *
 * DESAFIOS DE EQUIPA: todos os participantes somam para o MESMO objectivo (`progressoEquipa` no
 * desafio). Cada um recebe o bónus quando a meta da equipa é atingida E ele contribuiu com algo.
 * Quem não está a usar a app recebe-o quando o processamento dele correr (próxima actividade ou
 * `sincronizarDesafio`, que a app chama ao abrir o desafio). Tem um custo conhecido: o documento
 * do desafio é escrito a cada contribuição (limite do Firestore: ~1 escrita/segundo por documento).
 *
 * DEPENDÊNCIAS INJECTADAS: db, servicoPontos (lerRegras, lerParaMovimento, escreverMovimento), agora, log.
 */
function criarServicoDesafios({ db, servicoPontos, agora = Date.now, log = console }) {
  const refDesafio = id => db.doc(`desafios/${id}`);
  const refParticipante = (id, uid) => db.doc(`desafios/${id}/participantes/${uid}`);
  const colContribuicoes = (id, uid) => db.collection(`desafios/${id}/participantes/${uid}/contribuicoes`);
  const refContribuicao = (id, uid, actividadeId) => db.doc(`desafios/${id}/participantes/${uid}/contribuicoes/${actividadeId}`);
  const refUtilizador = uid => db.doc(`utilizadores/${uid}`);
  const refActividade = id => db.doc(`actividades/${id}`);

  const idValido = id => typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('/');

  const resumoParticipacao = p => ({
    estado: p.estado,
    progresso: p.progresso ?? 0,
    numActividades: p.numActividades ?? 0,
    pontosCreditados: p.pontosCreditados ?? null,
  });

  // ------------------------------------------------------------------------ participar
  /** O utilizador entra no desafio. Só desafios ACTIVOS e em curso; repetir não faz nada. */
  async function participar(uid, desafioId) {
    if (!idValido(uid) || !idValido(desafioId)) throw new HttpsError('invalid-argument', 'Identificador inválido.');
    return db.runTransaction(async t => {
      const uSnap = await t.get(refUtilizador(uid));
      const dSnap = await t.get(refDesafio(desafioId));
      const pSnap = await t.get(refParticipante(desafioId, uid));

      if (!uSnap.exists) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
      if (uSnap.data().desactivada === true) throw new HttpsError('permission-denied', 'Conta desactivada.');
      if (!dSnap.exists || dSnap.data().estado !== 'ACTIVO') throw new HttpsError('not-found', 'Este desafio não está disponível.');
      if (pSnap.exists) return { resultado: 'JA_PARTICIPA', participacao: resumoParticipacao(pSnap.data()) };

      const d = dSnap.data();
      const agoraMs = agora();
      if ((M.emMs(d.inicio) ?? 0) > agoraMs) throw new HttpsError('failed-precondition', 'Este desafio ainda não começou.');
      if ((M.emMs(d.fim) ?? 0) <= agoraMs) throw new HttpsError('failed-precondition', 'Este desafio já terminou.');

      const instante = new Date(agoraMs);
      t.create(refParticipante(desafioId, uid), {
        uid,
        desafioId,
        estado: M.ESTADO_PARTICIPACAO.EM_CURSO,
        progresso: 0,
        numActividades: 0,
        entrouEm: instante,
        concluidoEm: null,
        pontosCreditados: null,
        actualizadoEm: instante,
      });
      t.update(refDesafio(desafioId), { numParticipantes: (d.numParticipantes ?? 0) + 1 });
      return { resultado: 'PARTICIPA', participacao: { estado: M.ESTADO_PARTICIPACAO.EM_CURSO, progresso: 0, numActividades: 0, pontosCreditados: null } };
    });
  }

  // ------------------------------------------------------------------------ processar
  /**
   * Acerta o que UMA actividade vale para UM desafio (se `actividadeId`) e verifica a conclusão.
   * Sem `actividadeId` só verifica a conclusão (desafios de equipa e recuperação de eventos perdidos).
   */
  async function processar(uid, desafioId, { actividadeId = null, regras = null } = {}) {
    if (!idValido(uid) || !idValido(desafioId) || (actividadeId != null && !idValido(actividadeId))) {
      throw new HttpsError('invalid-argument', 'Identificador inválido.');
    }
    const regrasEfectivas = regras ?? (await servicoPontos.lerRegras());

    return db.runTransaction(async t => {
      // ---- 1. LEITURAS (todas antes de qualquer escrita)
      const dSnap = await t.get(refDesafio(desafioId));
      const pSnap = await t.get(refParticipante(desafioId, uid));
      if (!dSnap.exists) return { resultado: 'DESAFIO_INEXISTENTE' };
      if (!pSnap.exists) return { resultado: 'SEM_PARTICIPACAO' };
      const d = dSnap.data();
      const p = pSnap.data();
      if (d.estado !== 'ACTIVO') return { resultado: 'DESAFIO_INACTIVO' };
      const agoraMs = agora();
      if (M.encerrado(d, agoraMs)) return { resultado: 'ENCERRADO', progresso: p.progresso ?? 0 };

      let aSnap = null;
      let cSnap = null;
      if (actividadeId) {
        aSnap = await t.get(refActividade(actividadeId));
        cSnap = await t.get(refContribuicao(desafioId, uid, actividadeId));
      }

      // ---- 2. contribuição desta actividade
      let progresso = p.progresso ?? 0;
      let numActividades = p.numActividades ?? 0;
      let delta = 0;
      let contribuicao = null; // { op: 'set' | 'delete', valor }
      if (actividadeId) {
        const a = aSnap.exists ? aSnap.data() : null;
        const valor = a && a.utilizadorId === uid ? M.valorDaActividade(d, p, a, regrasEfectivas) : 0;
        const antes = cSnap.exists ? cSnap.data().valor ?? 0 : 0;
        if (valor !== antes) {
          delta = M.arredondar(valor - antes);
          progresso = M.arredondar(Math.max(0, progresso + delta));
          if (valor > 0 && !cSnap.exists) numActividades += 1;
          if (valor === 0 && cSnap.exists) numActividades = Math.max(0, numActividades - 1);
          contribuicao = { op: valor > 0 ? 'set' : 'delete', valor };
        }
      }

      // ---- 3. conclusão
      const eEquipa = d.ambito === 'EQUIPA';
      const progressoEquipa = eEquipa ? M.arredondar(Math.max(0, (d.progressoEquipa ?? 0) + delta)) : null;
      const alvo = eEquipa ? progressoEquipa : progresso;
      const conclui = p.estado !== M.ESTADO_PARTICIPACAO.CONCLUIDO && alvo >= (d.meta ?? Infinity) && progresso > 0;

      let lidos = null;
      let pontos = 0;
      if (conclui) {
        pontos = M.pontosDoDesafio(d, regrasEfectivas);
        lidos = await servicoPontos.lerParaMovimento(t, uid, TIPO_TRANSACCAO.BONUS_META_DESAFIO, desafioId);
        if (!lidos.user.exists) return { resultado: 'SEM_UTILIZADOR' };
      }

      // ---- 4. ESCRITAS
      const instante = new Date(agoraMs);
      let pontosCreditados = null;
      if (conclui) {
        if (pontos > 0) {
          const r = servicoPontos.escreverMovimento(t, lidos, {
            uid,
            tipo: TIPO_TRANSACCAO.BONUS_META_DESAFIO,
            pontos,
            descricao: `Desafio concluído: ${d.titulo}`.slice(0, 120),
            referencia: { desafioId },
          });
          // JA_REGISTADO: o livro já tem este bónus (ex.: dados restaurados) - não se paga outra vez.
          pontosCreditados = r.resultado === 'REGISTADO' ? pontos : lidos.mov.exists ? lidos.mov.data().pontos ?? 0 : 0;
        } else {
          // Desafio sem bónus: conta como concluído, sem movimento no livro.
          pontosCreditados = 0;
          t.update(refUtilizador(uid), { desafiosConcluidos: (lidos.user.data().desafiosConcluidos ?? 0) + 1 });
        }
      }

      if (contribuicao) {
        if (contribuicao.op === 'set') {
          t.set(refContribuicao(desafioId, uid, actividadeId), { actividadeId, valor: contribuicao.valor, em: instante });
        } else {
          t.delete(refContribuicao(desafioId, uid, actividadeId));
        }
      }

      const alteracoesDesafio = {};
      if (eEquipa && delta !== 0) alteracoesDesafio.progressoEquipa = progressoEquipa;
      if (conclui) alteracoesDesafio.numConcluidos = (d.numConcluidos ?? 0) + 1;
      if (Object.keys(alteracoesDesafio).length) t.update(refDesafio(desafioId), alteracoesDesafio);

      const mudou = contribuicao || conclui;
      if (mudou) {
        const alteracoes = { progresso, numActividades, actualizadoEm: instante };
        if (conclui) {
          Object.assign(alteracoes, { estado: M.ESTADO_PARTICIPACAO.CONCLUIDO, concluidoEm: instante, pontosCreditados });
        }
        t.update(refParticipante(desafioId, uid), alteracoes);
      }

      return {
        resultado: conclui ? 'CONCLUIDO' : mudou ? 'ACTUALIZADO' : 'SEM_ALTERACOES',
        progresso,
        concluiuAgora: conclui,
        pontos: conclui ? pontosCreditados : 0,
      };
    });
  }

  /** O que a app chama ao abrir um desafio: recupera o que faltar e devolve o estado. */
  async function sincronizar(uid, desafioId) {
    const r = await processar(uid, desafioId, {});
    if (r.resultado === 'SEM_PARTICIPACAO') throw new HttpsError('failed-precondition', 'Ainda não participas neste desafio.');
    if (r.resultado === 'DESAFIO_INEXISTENTE') throw new HttpsError('not-found', 'Este desafio não existe.');
    return r;
  }

  // -------------------------------------------------------------- evento de uma actividade
  /**
   * Uma actividade mudou (validada, eliminada, aprovada/rejeitada, reavaliada): actualiza os
   * desafios em que o utilizador participa e em cujo período ela começou. Devolve os que concluiu.
   * Se algum falhar, lança no fim (o trigger repete - tudo é idempotente).
   */
  async function aoActividadeAlterada(actividadeId, a) {
    const uid = a?.utilizadorId;
    if (!idValido(uid) || a.origem === 'MIGRADA') return { resultado: 'IGNORADA', processados: [], concluidos: [] };
    const inicioMs = M.emMs(a.inicio);
    if (inicioMs == null) return { resultado: 'IGNORADA', processados: [], concluidos: [] };

    const activos = await db.collection('desafios').where('estado', '==', 'ACTIVO').get();
    const candidatos = activos.docs.filter(s => {
      const d = s.data();
      const tipos = Array.isArray(d.tiposActividade) && d.tiposActividade.length ? d.tiposActividade : M.TIPOS_ACTIVIDADE;
      return inicioMs >= (M.emMs(d.inicio) ?? Infinity) && inicioMs < (M.emMs(d.fim) ?? 0) && tipos.includes(a.tipo);
    });

    const processados = [];
    const concluidos = [];
    const falhas = [];
    let regras = null;
    for (const s of candidatos) {
      try {
        // Quem não participa não custa mais do que esta leitura.
        if (!(await refParticipante(s.id, uid).get()).exists) continue;
        regras ??= await servicoPontos.lerRegras();
        const r = await processar(uid, s.id, { actividadeId, regras });
        processados.push({ desafioId: s.id, resultado: r.resultado });
        if (r.concluiuAgora) concluidos.push(s.id);
      } catch (erro) {
        falhas.push(s.id);
        log.error?.(`[desafios] falhou ${s.id} (utilizador ${uid}, actividade ${actividadeId})`, erro);
      }
    }
    if (falhas.length) {
      const erro = new Error(`Desafios por actualizar: ${falhas.join(', ')}`);
      erro.concluidos = concluidos;
      throw erro;
    }
    return { resultado: 'PROCESSADA', processados, concluidos };
  }

  // ------------------------------------------------------------------ reconstruir (suporte)
  /**
   * Ferramenta de SUPORTE (administrador): refaz o progresso de um participante a partir das
   * actividades reais - para o caso (raro) de um evento perdido. Reaplica cada actividade do
   * período e cada contribuição existente (idempotente) e, no fim, confere que `progresso` é a
   * soma das contribuições.
   */
  async function reconstruir(uid, desafioId, { max = 300 } = {}) {
    if (!idValido(uid) || !idValido(desafioId)) throw new HttpsError('invalid-argument', 'Identificador inválido.');
    const dSnap = await refDesafio(desafioId).get();
    const pSnap = await refParticipante(desafioId, uid).get();
    if (!dSnap.exists) throw new HttpsError('not-found', 'Desafio inexistente.');
    if (!pSnap.exists) throw new HttpsError('not-found', 'Este utilizador não participa neste desafio.');
    const d = dSnap.data();
    const { deMs, ateMs } = M.janelaDaParticipacao(d, pSnap.data());

    const [noPeriodo, existentes] = await Promise.all([
      db.collection('actividades')
        .where('utilizadorId', '==', uid)
        .where('eliminada', '==', false)
        .where('inicio', '>=', new Date(deMs))
        .where('inicio', '<', new Date(ateMs))
        .orderBy('inicio', 'desc')
        .limit(max)
        .get(),
      colContribuicoes(desafioId, uid).limit(max).get(),
    ]);
    const ids = new Set([...noPeriodo.docs.map(s => s.id), ...existentes.docs.map(s => s.id)]);
    const regras = await servicoPontos.lerRegras();
    let alteradas = 0;
    for (const id of ids) {
      const r = await processar(uid, desafioId, { actividadeId: id, regras });
      if (r.resultado === 'ACTUALIZADO' || r.resultado === 'CONCLUIDO') alteradas += 1;
    }
    const final = await processar(uid, desafioId, { regras });

    // Confere o total contra a soma das contribuições (e corrige, se preciso).
    const corrigido = await db.runTransaction(async t => {
      const contribuicoes = await t.get(colContribuicoes(desafioId, uid).limit(max));
      const p = await t.get(refParticipante(desafioId, uid));
      const desafio = await t.get(refDesafio(desafioId));
      if (!p.exists || !desafio.exists) return false;
      const soma = M.arredondar(contribuicoes.docs.reduce((s, c) => s + (c.data().valor ?? 0), 0));
      const n = contribuicoes.docs.length;
      const atual = p.data();
      if (Math.abs((atual.progresso ?? 0) - soma) < 0.0005 && (atual.numActividades ?? 0) === n) return false;
      t.update(refParticipante(desafioId, uid), { progresso: soma, numActividades: n, actualizadoEm: new Date(agora()) });
      if (desafio.data().ambito === 'EQUIPA') {
        const dif = soma - (atual.progresso ?? 0);
        t.update(refDesafio(desafioId), { progressoEquipa: M.arredondar(Math.max(0, (desafio.data().progressoEquipa ?? 0) + dif)) });
      }
      return true;
    });

    const depois = (await refParticipante(desafioId, uid).get()).data();
    return {
      actividadesVistas: ids.size,
      alteradas,
      totaisCorrigidos: corrigido,
      truncado: noPeriodo.docs.length >= max || existentes.docs.length >= max,
      resultadoFinal: final.resultado,
      progresso: depois?.progresso ?? 0,
      estado: depois?.estado ?? null,
    };
  }

  // ------------------------------------------------------------------- conta eliminada
  /** Retira o utilizador de todos os desafios (e acerta os contadores). Idempotente. */
  async function apagarParticipacoesDoUtilizador(uid) {
    const todos = await db.collection('desafios').get();
    let removidas = 0;
    for (const s of todos.docs) {
      const existe = (await refParticipante(s.id, uid).get()).exists;
      if (!existe) continue;
      // Contribuições primeiro (sub-colecção): se isto falhar a meio, repete-se sem perder o rasto.
      for (;;) {
        const lote = await colContribuicoes(s.id, uid).limit(400).get();
        if (lote.docs.length === 0) break;
        await Promise.all(lote.docs.map(c => c.ref.delete()));
      }
      await db.runTransaction(async t => {
        const p = await t.get(refParticipante(s.id, uid));
        const d = await t.get(refDesafio(s.id));
        if (!p.exists) return;
        const dados = p.data();
        t.delete(refParticipante(s.id, uid));
        if (d.exists) {
          const dd = d.data();
          const alteracoes = {
            numParticipantes: Math.max(0, (dd.numParticipantes ?? 0) - 1),
            numConcluidos: Math.max(0, (dd.numConcluidos ?? 0) - (dados.estado === M.ESTADO_PARTICIPACAO.CONCLUIDO ? 1 : 0)),
          };
          if (dd.ambito === 'EQUIPA') alteracoes.progressoEquipa = M.arredondar(Math.max(0, (dd.progressoEquipa ?? 0) - (dados.progresso ?? 0)));
          t.update(refDesafio(s.id), alteracoes);
        }
      });
      removidas += 1;
    }
    return { removidas };
  }

  return { participar, processar, sincronizar, aoActividadeAlterada, reconstruir, apagarParticipacoesDoUtilizador };
}

module.exports = { criarServicoDesafios };
