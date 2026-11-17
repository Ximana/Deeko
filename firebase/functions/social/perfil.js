'use strict';
const M = require('./modelo');

/**
 * Perfil público real (Fase 7, passo 2): `perfisPublicos/{uid}` ganha, escrito SÓ pelo servidor,
 *   nomeBusca, ultimoNomeBusca         pesquisa por nome (procurarPessoas)
 *   perfilPublico, suspenso            espelho da preferência e do estado da conta
 *   cidade, pais                       "local" do perfil
 *   estatisticas { kmTotais, totalActividades, diasConsistentesSeguidos, desafiosConcluidos,
 *                  tempoActivoSeg, ritmoMedioSegKm }
 *   marcas { '1': { segundos, actividadeId }, '5', '10', '21' }      melhores marcas de corrida
 *   numAmigos, numSeguidores, numASeguir, numPublicacoes             (contadores: ver amizades.js e publicacoes.js)
 * O dono só pode alterar `nome` e `avatarUrl` (regras do Firestore).
 *
 * Os totais vêm de `utilizadores/{uid}` (Fase 4: só actividades VALIDAS, medidas pelo servidor). O tempo
 * activo e as marcas recalculam-se a partir das actividades válidas (varrimento paginado) sempre que uma
 * muda de estado; para quem tiver milhares de actividades isto passa a incremental (limite conhecido).
 */
const n = v => (Number.isFinite(v) ? v : 0);

function criarServicoPerfil({ db, agora = Date.now, log = console }) {
  const refPerfil = uid => db.doc(`perfisPublicos/${uid}`);

  /** Campos de pesquisa a partir do nome. */
  function camposDeBusca(nome) {
    const normal = M.normalizarNome(nome);
    return { nomeBusca: normal, ultimoNomeBusca: M.ultimoNome(normal) };
  }

  /** Perfil criado/alterado: mantém os campos de pesquisa em dia. Devolve o que mudou. */
  async function sincronizarBusca(uid, perfil) {
    if (!perfil) return { resultado: 'SEM_PERFIL' };
    const campos = camposDeBusca(perfil.nome);
    if (perfil.nomeBusca === campos.nomeBusca && perfil.ultimoNomeBusca === campos.ultimoNomeBusca) return { resultado: 'SEM_ALTERACOES' };
    await refPerfil(uid).update(campos);
    return { resultado: 'ACTUALIZADO' };
  }

  /**
   * `utilizadores/{uid}` mudou: espelha o que é público. Só escreve se algo mudou (cada movimento de pontos
   * também actualiza o utilizador, e isso não deve gerar escritas no perfil).
   * @returns {{ resultado: string, ficouPrivado?: boolean }}
   */
  async function espelharUtilizador(uid, antes, depois) {
    if (!depois) return { resultado: 'SEM_UTILIZADOR' };
    const publico = depois.preferencias?.perfilPublico !== false;
    const novo = {
      perfilPublico: publico,
      suspenso: depois.desactivada === true,
      cidade: depois.cidade ?? null,
      pais: depois.pais ?? null,
      kmTotais: Math.round(n(depois.distanciaTotalKm) * 100) / 100,
      totalActividades: n(depois.totalActividades),
      diasConsistentesSeguidos: n(depois.diasConsistentesSeguidos),
      desafiosConcluidos: n(depois.desafiosConcluidos),
    };
    const p = await refPerfil(uid).get();
    if (!p.exists) return { resultado: 'SEM_PERFIL' };
    const actual = p.data();
    const e = actual.estatisticas ?? {};
    const mudou = actual.perfilPublico !== novo.perfilPublico || actual.suspenso !== novo.suspenso || actual.cidade !== novo.cidade || actual.pais !== novo.pais
      || e.kmTotais !== novo.kmTotais || e.totalActividades !== novo.totalActividades
      || e.diasConsistentesSeguidos !== novo.diasConsistentesSeguidos || e.desafiosConcluidos !== novo.desafiosConcluidos;
    if (!mudou) return { resultado: 'SEM_ALTERACOES' };
    await refPerfil(uid).update({
      perfilPublico: novo.perfilPublico, suspenso: novo.suspenso, cidade: novo.cidade, pais: novo.pais,
      estatisticas: {
        ...e,
        kmTotais: novo.kmTotais, totalActividades: novo.totalActividades,
        diasConsistentesSeguidos: novo.diasConsistentesSeguidos, desafiosConcluidos: novo.desafiosConcluidos,
      },
      estatisticasEm: new Date(agora()),
    });
    // Só quando passa de público a privado: o resto do módulo tem de reagir.
    return { resultado: 'ACTUALIZADO', ficouPrivado: actual.perfilPublico !== false && !publico };
  }

  /** Recalcula tempo activo, ritmo médio e melhores marcas a partir das actividades VÁLIDAS e não eliminadas. */
  async function recalcularActividades(uid) {
    let tempoSeg = 0;
    let corridaSeg = 0;
    let corridaKm = 0;
    const marcas = {};
    let ultimo = null;
    for (;;) {
      let q = db.collection('actividades').where('utilizadorId', '==', uid).where('estadoValidacao', '==', 'VALIDA').where('eliminada', '==', false);
      if (ultimo) q = q.startAfter(ultimo);
      const pagina = await q.limit(200).get();
      pagina.docs.forEach(s => {
        const a = s.data();
        if (a.origem === 'MIGRADA') return;
        const dur = n(a.duracaoValidadaSeg ?? a.duracaoSeg);
        const km = n(a.distanciaValidadaKm ?? a.distanciaKm);
        tempoSeg += dur;
        if (a.tipo !== 'CORRIDA') return;
        corridaSeg += dur;
        corridaKm += km;
        if (!M.TIPOS_COM_MARCAS.includes(a.tipo)) return;
        const encontradas = M.melhoresMarcasDe(a.splits, km, { duracaoSeg: dur });
        Object.entries(encontradas).forEach(([d, segundos]) => {
          if (!marcas[d] || segundos < marcas[d].segundos) marcas[d] = { segundos, actividadeId: s.id };
        });
      });
      if (pagina.docs.length < 200) break;
      ultimo = pagina.docs[pagina.docs.length - 1];
    }
    const p = await refPerfil(uid).get();
    if (!p.exists) return { resultado: 'SEM_PERFIL' };
    const e = p.data().estatisticas ?? {};
    const ritmo = corridaKm >= 1 ? Math.round(corridaSeg / corridaKm) : null;
    await refPerfil(uid).update({
      marcas,
      estatisticas: { ...e, tempoActivoSeg: Math.round(tempoSeg), ritmoMedioSegKm: ritmo },
      estatisticasEm: new Date(agora()),
    });
    return { resultado: 'ACTUALIZADO', tempoActivoSeg: Math.round(tempoSeg), ritmoMedioSegKm: ritmo, marcas };
  }

  return { camposDeBusca, sincronizarBusca, espelharUtilizador, recalcularActividades };
}

module.exports = { criarServicoPerfil };
