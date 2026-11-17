'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Serviço da pesquisa global (Fase 14). Ver modelo.js para o desenho e as regras de privacidade.
 *
 *   indicePesquisa/{tipo}.{id}   uma entrada por coisa pesquisável (só o servidor lê e escreve)
 *   limitesPesquisa/{uid}        { janelaInicio, n }: pesquisas no último minuto (travão contra automatismos)
 *
 * MANUTENÇÃO: cada gatilho chama `sincronizar(tipo, id)`, que volta a ler a origem (não confia no evento: os gatilhos podem chegar fora
 * de ordem) e escreve, actualiza ou apaga a entrada. É idempotente e só escreve se algo pesquisável mudou. `reconstruir` repõe o índice
 * inteiro (primeira instalação, mudança de regras, gatilho perdido) em lotes: o back-office chama-o até `proximo` ser nulo.
 *
 * CONSULTA: `pesquisar` lê candidatos por prefixo da palavra mais longa, pontua em memória e só depois aplica o que DEPENDE DE QUEM
 * PERGUNTA (bloqueios nos dois sentidos, perfil suspenso do dono, conteúdo só para amigos), parando quando enche a lista. Assim o custo
 * em leituras é limitado pelo que se devolve, não pelo que se leu.
 *
 * Dependências injectadas: db, agora, haBloqueio e relacaoCom (Fase 7), log.
 */
function criarServicoPesquisa({ db, agora = Date.now, haBloqueio = async () => false, relacaoCom = async () => 'NENHUMA', log = console }) {
  const refIndice = (tipo, id) => db.doc(`indicePesquisa/${M.idDoIndice(tipo, id)}`);
  const refOrigem = (tipo, id) => db.doc(`${M.ORIGEM[tipo]}/${id}`);
  const idValido = id => typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('/');
  const tipoValido = tipo => M.TIPOS.includes(tipo);

  // ---------------------------------------------------------------------------- manutenção
  /** Volta a ler a origem e põe o índice igual: `INDEXADO` | `ACTUALIZADO` | `REMOVIDO` | `SEM_ALTERACOES` | `IGNORADO`. */
  async function sincronizar(tipo, id) {
    if (!tipoValido(tipo) || !idValido(id)) return { resultado: 'IGNORADO' };
    const [origem, actual] = await Promise.all([refOrigem(tipo, id).get(), refIndice(tipo, id).get()]);
    const entrada = origem.exists ? M.entradaDe(tipo, id, origem.data(), agora()) : null;

    if (!entrada) {
      if (!actual.exists) return { resultado: 'IGNORADO' };
      await refIndice(tipo, id).delete();
      return { resultado: 'REMOVIDO' };
    }
    if (actual.exists && M.assinatura(entrada) === M.assinatura(actual.data())) return { resultado: 'SEM_ALTERACOES' };
    await refIndice(tipo, id).set({ ...entrada, actualizadoEm: new Date(agora()) });
    return { resultado: actual.exists ? 'ACTUALIZADO' : 'INDEXADO' };
  }

  /**
   * Reconstrói um tipo em lotes.
   *   fase ORIGEM  percorre a colecção de origem e indexa o que deve estar indexado;
   *   fase INDICE  percorre as entradas do tipo e apaga as órfãs (origem apagada ou que deixou de ser pesquisável).
   * Devolve `proximo` (id onde continuar) ou `null` quando acabou a fase.
   */
  async function reconstruir(tipo, { fase = 'ORIGEM', depoisDe = null, limite = M.LIMITES.LOTE_RECONSTRUCAO } = {}) {
    if (!tipoValido(tipo)) throw new HttpsError('invalid-argument', 'Tipo de pesquisa inválido.');
    if (!['ORIGEM', 'INDICE'].includes(fase)) throw new HttpsError('invalid-argument', 'Fase inválida.');
    const lote = Math.min(Math.max(1, Number(limite) || M.LIMITES.LOTE_RECONSTRUCAO), 500);

    let consulta;
    if (fase === 'ORIGEM') {
      consulta = db.collection(M.ORIGEM[tipo]).limit(lote);
      if (depoisDe) {
        const ancora = await refOrigem(tipo, depoisDe).get();
        if (ancora.exists) consulta = consulta.startAfter(ancora);
      }
    } else {
      // O cursor é um VALOR (`refId`), não um documento: apagar órfãs a meio não o invalida.
      consulta = db.collection('indicePesquisa').where('tipo', '==', tipo);
      if (depoisDe) consulta = consulta.where('refId', '>', depoisDe);
      consulta = consulta.orderBy('refId').limit(lote);
    }
    const pagina = await consulta.get();

    const resumo = { fase, tipo, processados: 0, indexados: 0, actualizados: 0, removidos: 0, semAlteracoes: 0, falhas: 0 };
    // Os ids lêem-se ANTES de sincronizar: apagar uma órfã torna o seu documento ilegível.
    const ids = pagina.docs.map(s => (fase === 'ORIGEM' ? s.id : s.data().refId));
    for (const id of ids) {
      try {
        const r = await sincronizar(tipo, id);
        resumo.processados += 1;
        if (r.resultado === 'INDEXADO') resumo.indexados += 1;
        else if (r.resultado === 'ACTUALIZADO') resumo.actualizados += 1;
        else if (r.resultado === 'REMOVIDO') resumo.removidos += 1;
        else resumo.semAlteracoes += 1;
      } catch (erro) {
        resumo.falhas += 1;
        log.error?.(`[pesquisa] reconstruir ${tipo}/${id} falhou`, erro);
      }
    }
    resumo.proximo = pagina.docs.length === lote ? ids[ids.length - 1] : null;
    return resumo;
  }

  /**
   * Agendada (diária): desafios e eventos que já terminaram não geram nenhum evento no Firestore, por isso saem do índice aqui.
   * (A consulta também ignora o que já expirou: isto só poupa espaço e leituras.)
   */
  async function limparExpirados({ limite = 400 } = {}) {
    const snap = await db.collection('indicePesquisa').where('validoAte', '<=', agora()).limit(limite).get();
    const refs = snap.docs.map(d => d.ref);
    for (const ref of refs) await ref.delete();
    return { removidos: refs.length, haMais: refs.length === limite };
  }

  /** Para o back-office: quantas entradas há de cada tipo. */
  async function estado() {
    const contagens = {};
    for (const tipo of M.TIPOS) {
      const c = await db.collection('indicePesquisa').where('tipo', '==', tipo).count().get();
      contagens[tipo] = c.data().count;
    }
    return { contagens, total: Object.values(contagens).reduce((a, b) => a + b, 0), motor: 'FIRESTORE' };
  }

  /** Para o back-office: o que está indexado vs o que devia estar (uma coisa). */
  async function inspeccionar(tipo, id) {
    if (!tipoValido(tipo) || !idValido(id)) throw new HttpsError('invalid-argument', 'Tipo ou id inválido.');
    const [origem, actual] = await Promise.all([refOrigem(tipo, id).get(), refIndice(tipo, id).get()]);
    const esperado = origem.exists ? M.entradaDe(tipo, id, origem.data(), agora()) : null;
    const guardado = actual.exists ? actual.data() : null;
    const resumo = e => (e ? { titulo: e.titulo, subtitulo: e.subtitulo, visibilidade: e.visibilidade, donoId: e.donoId, ordem: e.ordem, validoAte: M.emMs(e.validoAte), numPrefixos: (e.prefixos ?? []).length } : null);
    return {
      tipo, id, origemExiste: origem.exists, indexado: !!guardado, deviaEstarIndexado: !!esperado,
      coerente: M.assinatura(esperado) === M.assinatura(guardado),
      guardado: resumo(guardado), esperado: resumo(esperado),
    };
  }

  // --------------------------------------------------------------------------------- consulta
  /** Travão: no máximo PESQUISAS_POR_MINUTO por pessoa (cada pesquisa lê dezenas de documentos). */
  async function limitar(uid) {
    const ref = db.doc(`limitesPesquisa/${uid}`);
    await db.runTransaction(async t => {
      const s = await t.get(ref);
      const agoraMs = agora();
      const d = s.exists ? s.data() : null;
      const dentro = d && agoraMs - d.janelaInicio < 60 * 1000;
      const usadas = dentro ? d.n : 0;
      if (usadas >= M.LIMITES.PESQUISAS_POR_MINUTO) throw new HttpsError('resource-exhausted', 'Estás a pesquisar depressa de mais. Espera um instante.');
      t.set(ref, { janelaInicio: dentro ? d.janelaInicio : agoraMs, n: usadas + 1 });
    });
  }

  async function pesquisar(uid, { consulta, categoria = M.CATEGORIA.TUDO } = {}) {
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    const v = M.validarConsulta(consulta);
    if (v.erro) throw new HttpsError('invalid-argument', v.erro);
    const cat = M.TIPOS_DA_CATEGORIA[categoria] ? categoria : M.CATEGORIA.TUDO;
    const tipos = M.TIPOS_DA_CATEGORIA[cat];
    const emTudo = cat === M.CATEGORIA.TUDO;
    await limitar(uid);

    const agoraMs = agora();
    const candidatos = emTudo ? M.LIMITES.CANDIDATOS_TUDO : M.LIMITES.CANDIDATOS_SEPARADOR;
    const maximo = emTudo ? M.LIMITES.RESULTADOS_TUDO : M.LIMITES.RESULTADOS_SEPARADOR;
    // A palavra mais longa é a mais selectiva; o índice só sabe prefixos até PREFIXO_MAX.
    const base = [...v.termos].sort((a, b) => b.length - a.length)[0].slice(0, M.LIMITES.PREFIXO_MAX);

    // Verificações que dependem de quem pergunta, com cache durante esta pesquisa.
    const cache = { perfis: new Map(), bloqueios: new Map(), amigos: new Map() };
    const perfilSuspenso = async dono => {
      if (!cache.perfis.has(dono)) cache.perfis.set(dono, db.doc(`perfisPublicos/${dono}`).get().then(s => !s.exists || s.data().suspenso === true));
      return cache.perfis.get(dono);
    };
    const bloqueado = async dono => {
      if (!cache.bloqueios.has(dono)) cache.bloqueios.set(dono, haBloqueio(uid, dono));
      return cache.bloqueios.get(dono);
    };
    const eAmigo = async dono => {
      if (!cache.amigos.has(dono)) cache.amigos.set(dono, relacaoCom(uid, dono).then(r => r === 'AMIGO'));
      return cache.amigos.get(dono);
    };

    async function visivel(e) {
      const dono = e.donoId;
      if (e.tipo === M.TIPO.PESSOA && dono === uid) return false; // a pessoa não se procura a si própria
      if (dono && dono !== uid) {
        if (await bloqueado(dono)) return false;
        if (e.tipo !== M.TIPO.PESSOA && (await perfilSuspenso(dono))) return false;
        if (e.visibilidade === M.VISIBILIDADE.AMIGOS && !(await eAmigo(dono))) return false;
      } else if (e.visibilidade === M.VISIBILIDADE.AMIGOS && dono !== uid) {
        return false; // sem dono não há como provar a amizade: fecha
      }
      return true;
    }

    const porTipo = await Promise.all(tipos.map(async tipo => {
      const snap = await db.collection('indicePesquisa')
        .where('tipo', '==', tipo)
        .where('prefixos', 'array-contains', base)
        .orderBy('ordem', 'desc')
        .limit(candidatos)
        .get();
      const pontuados = snap.docs
        .map(s => ({ e: s.data(), p: 0 }))
        .filter(({ e }) => e.validoAte == null || M.emMs(e.validoAte) > agoraMs)
        .map(x => ({ ...x, p: M.pontuar(x.e, v.termos) }))
        .filter(x => x.p > 0)
        .sort((a, b) => b.p - a.p || b.e.ordem - a.e.ordem);

      const resultados = [];
      for (const { e, p } of pontuados) {
        if (resultados.length >= maximo) break;
        if (await visivel(e)) resultados.push({ tipo: e.tipo, id: e.refId, titulo: e.titulo, subtitulo: e.subtitulo || null, dados: e.dados ?? {}, pontuacao: p });
      }
      return { tipo, resultados, houveMais: pontuados.length > resultados.length };
    }));

    const resultados = porTipo.flatMap(x => x.resultados);
    const contagens = {};
    porTipo.forEach(x => { contagens[x.tipo] = x.resultados.length; });
    return { consulta: v.consulta, categoria: cat, resultados, contagens, haMais: porTipo.some(x => x.houveMais) };
  }

  return { sincronizar, reconstruir, limparExpirados, estado, inspeccionar, pesquisar, limitar };
}

module.exports = { criarServicoPesquisa };
