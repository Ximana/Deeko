'use strict';
const M = require('./modelo');

/**
 * Conquistas (medalhas) - atribuição no SERVIDOR (Fase 6).
 *
 *   conquistas/{id}                      definição (back-office): titulo, descricao, icone, tipo, limiar, estado
 *   utilizadores/{uid}/conquistas/{id}   o que o utilizador obteve - cópia da definição (título, ícone...)
 *                                        + `obtidaEm`. Só as Functions escrevem.
 *
 * COMO FUNCIONA
 *  - `avaliar(uid)` compara os CONTADORES do servidor (totalActividades, distanciaTotalKm,
 *    diasConsistentesSeguidos, desafiosConcluidos - Fase 4/6) e a actividade acabada de validar
 *    com cada definição ACTIVA que o utilizador ainda não tem.
 *  - Idempotente: o documento do utilizador cria-se com `create` (o id é o da definição); se já
 *    existir - repetição do evento, ou duas avaliações em simultâneo - a segunda é ignorada.
 *  - Uma conquista obtida NÃO se retira (eliminar uma actividade depois não a revoga). A cópia da
 *    definição guardada no utilizador garante que continua visível mesmo que o back-office
 *    desactive ou apague a definição.
 *  - Retroactividade: os marcos ACUMULADOS (actividades, km, sequência, desafios) aplicam-se na
 *    próxima avaliação, mesmo que a definição seja criada depois; o marco "numa só actividade" só
 *    avalia a actividade que acabou de ser validada.
 */
const jaExiste = erro => erro?.code === 6 || erro?.code === 'already-exists' || /ALREADY_EXISTS/.test(String(erro?.message ?? ''));

const arredondarKm = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null);

function criarServicoConquistas({ db, agora = Date.now, log = console }) {
  async function avaliar(uid, { actividade = null } = {}) {
    if (typeof uid !== 'string' || !uid || uid.includes('/')) return { resultado: 'UID_INVALIDO', novas: [] };
    const uSnap = await db.doc(`utilizadores/${uid}`).get();
    if (!uSnap.exists) return { resultado: 'SEM_UTILIZADOR', novas: [] };
    const utilizador = uSnap.data();

    const [definicoes, obtidas] = await Promise.all([
      db.collection('conquistas').where('estado', '==', 'ACTIVO').get(),
      db.collection(`utilizadores/${uid}/conquistas`).get(),
    ]);
    const tem = new Set(obtidas.docs.map(s => s.id));

    const novas = [];
    for (const s of definicoes.docs) {
      if (tem.has(s.id)) continue;
      const c = s.data();
      if (!M.criterioAtingido(c, { utilizador, actividade })) continue;
      try {
        await db.doc(`utilizadores/${uid}/conquistas/${s.id}`).create({
          conquistaId: s.id,
          titulo: c.titulo,
          descricao: c.descricao ?? null,
          icone: c.icone,
          tipo: c.tipo,
          limiar: c.limiar,
          unidade: c.unidade ?? null,
          // Personalização (back-office) copiada, para continuar igual mesmo que a definição mude.
          categoria: c.categoria ?? 'BRONZE',
          cor: c.cor ?? null,
          mensagem: c.mensagem ?? null,
          imagemUrl: c.imagemUrl ?? null,
          obtidaEm: new Date(agora()),
          // "Quando e por quantos km": total acumulado (servidor) no momento em que foi ganha - nunca desce.
          kmNaConquista: arredondarKm(utilizador.distanciaTotalKm),
          // Marcos "numa só actividade" (e a actividade que desencadeou a avaliação, se houver).
          actividadeId: actividade?.id ?? null,
          distanciaActividadeKm: actividade ? arredondarKm(actividade.distanciaValidadaKm ?? actividade.distanciaKm) : null,
          versaoDefinicao: c.versao ?? 1,
        });
        novas.push(s.id);
      } catch (erro) {
        if (!jaExiste(erro)) throw erro;
      }
    }
    if (novas.length) log.info?.(`[conquistas] ${uid}: ${novas.join(', ')}`);
    return { resultado: novas.length ? 'ATRIBUIDAS' : 'SEM_NOVAS', novas };
  }

  /** Conta eliminada: as conquistas vão com ela. */
  async function apagarConquistasDoUtilizador(uid) {
    let apagadas = 0;
    for (;;) {
      const lote = await db.collection(`utilizadores/${uid}/conquistas`).limit(400).get();
      if (lote.docs.length === 0) break;
      await Promise.all(lote.docs.map(s => s.ref.delete()));
      apagadas += lote.docs.length;
    }
    return { apagadas };
  }

  return { avaliar, apagarConquistasDoUtilizador };
}

module.exports = { criarServicoConquistas, jaExiste };
