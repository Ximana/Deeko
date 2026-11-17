'use strict';
const M = require('./modelo');

/**
 * Ranking (Fase 7, passo 8 - D9). Uma Function AGENDADA escreve o resultado; o cliente só LÊ:
 *
 *   rankings/{semanal|mensal|geral}                 { top: [...100], total, inicio, fim, actualizadoEm }
 *   rankings/{periodo}/posicoes/{uid}               { posicao | null, pontos, ciclo }   (só o dono lê)
 *
 * FONTE DA VERDADE = o LIVRO DE PONTOS (`utilizadores/{uid}/transaccoes`, Fase 4): os pontos de um período são
 * a soma dos movimentos cujo `ocorreuEm` cai nesse período, EXCEPTO gastos na Fezada (gastar pontos não faz
 * ninguém descer). Estornos entram (negativos) e ajustes de administrador também. É por isso que "o ranking
 * bate com os pontos do livro": é a mesma soma, por construção.
 *
 * Fora do ranking: perfis privados, contas suspensas e quem não tem perfil. Empates partilham a posição.
 * `ciclo` (início do período) permite ao cliente ignorar posições de um período anterior: o semanal muda de
 * segunda para segunda sem ser preciso apagar nada.
 *
 * CUSTO: lê cada movimento do período uma vez por execução (semanal/mensal: horário; geral: diário - é a
 * soma de TODO o livro). Se o livro crescer muito, o `geral` passa a incremental (limite conhecido).
 */
function criarServicoRanking({ db, agora = Date.now, log = console }) {
  async function somarLivro(inicioMs, fimMs) {
    const somas = new Map();
    let lidos = 0;
    let ultimo = null;
    for (;;) {
      let q = db.collectionGroup('transaccoes').where('ocorreuEm', '>=', new Date(inicioMs)).where('ocorreuEm', '<=', new Date(fimMs)).orderBy('ocorreuEm');
      if (ultimo) q = q.startAfter(ultimo);
      const pagina = await q.limit(500).get();
      pagina.docs.forEach(s => {
        const d = s.data();
        lidos += 1;
        if (M.TIPOS_FORA_DO_RANKING.includes(d.tipo)) return;
        const uid = s.ref.path.split('/')[1]; // utilizadores/{uid}/transaccoes/{id}
        somas.set(uid, (somas.get(uid) ?? 0) + (d.pontos ?? 0));
      });
      if (pagina.docs.length < 500) break;
      ultimo = pagina.docs[pagina.docs.length - 1];
    }
    return { somas, lidos };
  }

  async function perfis(uids) {
    const mapa = new Map();
    for (let i = 0; i < uids.length; i += 100) {
      const refs = uids.slice(i, i + 100).map(uid => db.doc(`perfisPublicos/${uid}`));
      (await db.getAll(...refs)).forEach(s => { if (s.exists) mapa.set(s.id, s.data()); });
    }
    return mapa;
  }

  /** Calcula e grava um período. Devolve um resumo. */
  async function calcular(periodo) {
    if (!M.PERIODOS.includes(periodo)) throw new Error(`período inválido: ${periodo}`);
    const fimMs = agora();
    const inicioMs = M.inicioDoPeriodo(periodo, fimMs);
    const { somas, lidos } = await somarLivro(inicioMs, fimMs);
    const dadosPerfil = await perfis([...somas.keys()]);

    const elegiveis = [...somas].filter(([uid]) => {
      const p = dadosPerfil.get(uid);
      return p && p.perfilPublico !== false && p.suspenso !== true;
    }).map(([uid, pontos]) => ({ uid, pontos }));
    const classificados = M.classificar(elegiveis);
    const instante = new Date(fimMs);

    const top = classificados.slice(0, M.LIMITES.TAMANHO_TOP_RANKING).map(e => ({
      uid: e.uid, posicao: e.posicao, pontos: e.pontos,
      nome: dadosPerfil.get(e.uid).nome ?? null, avatarUrl: dadosPerfil.get(e.uid).avatarUrl ?? null,
      kmTotais: dadosPerfil.get(e.uid).estatisticas?.kmTotais ?? 0,
    }));
    await db.doc(`rankings/${periodo}`).set({
      periodo, inicio: new Date(inicioMs), fim: instante, actualizadoEm: instante, total: classificados.length, top,
    });

    // Posição de cada um (quem está fora do top também precisa de saber a sua).
    const posicao = new Map(classificados.map(e => [e.uid, e.posicao]));
    const todos = [...somas.keys()];
    for (let i = 0; i < todos.length; i += M.LIMITES.LOTE_ESCRITAS) {
      const lote = db.batch();
      todos.slice(i, i + M.LIMITES.LOTE_ESCRITAS).forEach(uid => {
        lote.set(db.doc(`rankings/${periodo}/posicoes/${uid}`), {
          uid, posicao: posicao.get(uid) ?? null, pontos: somas.get(uid), ciclo: new Date(inicioMs), actualizadoEm: instante,
        });
      });
      await lote.commit();
    }
    log.info?.(`[ranking] ${periodo}: ${lidos} movimentos, ${classificados.length} classificados`);
    return { periodo, movimentos: lidos, classificados: classificados.length, utilizadores: todos.length };
  }

  async function calcularTodos(periodos = M.PERIODOS) {
    const resumo = [];
    for (const p of periodos) resumo.push(await calcular(p));
    return resumo;
  }

  /**
   * CONFERÊNCIA: soma o livro de UM utilizador no período (directamente, sem passar pelo cálculo geral) e
   * compara com o que o ranking guardou. Serve ao back-office para provar que "o ranking bate com o livro".
   */
  async function conferirUtilizador(periodo, uid) {
    if (!M.PERIODOS.includes(periodo)) throw new Error(`período inválido: ${periodo}`);
    M.exigirUid(uid);
    const inicioMs = M.inicioDoPeriodo(periodo, agora());
    const [movimentos, posicao, ranking] = [
      await db.collection(`utilizadores/${uid}/transaccoes`).where('ocorreuEm', '>=', new Date(inicioMs)).get(),
      await db.doc(`rankings/${periodo}/posicoes/${uid}`).get(),
      await db.doc(`rankings/${periodo}`).get(),
    ];
    const pontosLivro = movimentos.docs.filter(d => !M.TIPOS_FORA_DO_RANKING.includes(d.data().tipo)).reduce((a, d) => a + (d.data().pontos ?? 0), 0);
    const guardada = posicao.exists ? posicao.data() : null;
    const cicloMs = guardada ? M.emMs(guardada.ciclo) : null;
    const actualizadoEmMs = ranking.exists ? M.emMs(ranking.data().actualizadoEm) : null;
    return {
      periodo, uid, inicioMs, movimentos: movimentos.docs.length,
      pontosLivro, pontosRanking: guardada && cicloMs === inicioMs ? guardada.pontos : null,
      posicao: guardada && cicloMs === inicioMs ? guardada.posicao : null,
      actualizadoEmMs,
      // Coincide se o ranking tem a mesma soma. Se o livro mexeu depois do último cálculo pode haver diferença
      // temporária: recalcula e volta a conferir.
      coincide: guardada && cicloMs === inicioMs ? guardada.pontos === pontosLivro : pontosLivro === 0,
    };
  }

  return { calcular, calcularTodos, somarLivro, conferirUtilizador };
}

module.exports = { criarServicoRanking };
