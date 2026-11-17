'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Serviço da subscrição (Fase 12). O motor de pagamentos (Fase 11, `pagamentos/origens.js`) ACTIVA/PROLONGA a subscrição ao
 * confirmar um pagamento e desfaz-a nos reembolsos; aqui fica o resto do ciclo de vida:
 *
 *   expirar()              ACTIVA com `fim` passado -> EXPIRADA (agendado, a cada 15 min). Idempotente; transacção por documento
 *                          (se um pagamento renovar entretanto, a transacção vê o novo `fim` e não expira nada).
 *   paraAvisar()           ACTIVAS a ≤ 3 dias do fim que ainda não foram avisadas neste período (agendado, diário).
 *   marcarAviso(uid, fim)  regista o lembrete (`lembreteFim`) — só se o período continuar o mesmo.
 *   cancelar(ator, ...)    a equipa termina uma subscrição activa (abuso, engano...). NÃO devolve dinheiro: reembolsos fazem-se em Pagamentos.
 *   apagarDoUtilizador(uid) conta eliminada: a subscrição não sobrevive à conta (os pagamentos guardam-se, anonimizados: Fase 11).
 *
 * As varreduras usam uma CONSULTA DE GRUPO sobre `subscricao` (estado + fim): índice em firestore.indexes.json. Percorrem em
 * páginas por cursor (nunca carregam tudo) e têm um tecto de páginas por execução.
 *
 * O documento é legível pelo próprio utilizador: nada de interno (motivos da equipa, notas) se escreve nele — isso vai para a auditoria.
 */
const refActual = (db, uid) => db.doc(`utilizadores/${uid}/subscricao/actual`);
const uidDoCaminho = caminho => String(caminho).split('/')[1];

function criarServicoSubscricoes({ db, agora = Date.now, log = console }) {
  const grupo = () => db.collectionGroup('subscricao');

  /** Percorre uma consulta (já ordenada por `fim`) em páginas; `aoDoc(snap)` por documento. */
  async function percorrer(consulta, aoDoc) {
    let cursor = null;
    for (let pagina = 0; pagina < M.LIMITES.MAX_PAGINAS; pagina += 1) {
      const q = cursor ? consulta.startAfter(cursor).limit(M.LIMITES.LOTE) : consulta.limit(M.LIMITES.LOTE);
      const res = await q.get();
      for (const snap of res.docs) await aoDoc(snap);
      if (res.docs.length < M.LIMITES.LOTE) return;
      cursor = res.docs[res.docs.length - 1];
    }
    log.warn?.(`[subscricao] varredura interrompida no tecto de ${M.LIMITES.MAX_PAGINAS} páginas (continua na próxima execução)`);
  }

  // ------------------------------------------------------------------------------------ expirar
  /** Marca como EXPIRADA, numa transacção que volta a ler o documento (um pagamento pode ter renovado entretanto). */
  async function expirarUma(ref, instante) {
    return db.runTransaction(async t => {
      const s = await t.get(ref);
      const sub = s.exists ? s.data() : null;
      if (!M.porExpirar(sub, instante)) return false;
      t.update(ref, { estado: M.ESTADO.EXPIRADA, expiradaEm: new Date(instante), actualizadoEm: new Date(instante) });
      return true;
    });
  }

  async function expirar() {
    const instante = agora();
    const r = { encontradas: 0, expiradas: 0, falhas: 0 };
    const consulta = grupo().where('estado', '==', M.ESTADO.ACTIVA).where('fim', '<=', new Date(instante)).orderBy('fim');
    await percorrer(consulta, async snap => {
      r.encontradas += 1;
      try {
        if (await expirarUma(snap.ref, instante)) r.expiradas += 1;
      } catch (erro) {
        r.falhas += 1;
        log.error?.(`[subscricao] expirar ${uidDoCaminho(snap.ref.path)} falhou`, erro?.message ?? erro);
      }
    });
    return r;
  }

  // ------------------------------------------------------------------------------------ lembretes
  /** [{ uid, planoNome, fimMs, dias }] das subscrições a avisar. Só lê; quem avisa marca depois (`marcarAviso`). */
  async function paraAvisar() {
    const instante = agora();
    const limite = instante + M.LIMITES.DIAS_AVISO_RENOVACAO * M.DIA_MS;
    const lista = [];
    const consulta = grupo()
      .where('estado', '==', M.ESTADO.ACTIVA)
      .where('fim', '>', new Date(instante))
      .where('fim', '<=', new Date(limite))
      .orderBy('fim');
    await percorrer(consulta, snap => {
      const sub = snap.data();
      if (!M.precisaDeAviso(sub, instante)) return;
      const fimMs = M.emMs(sub.fim);
      lista.push({ uid: uidDoCaminho(snap.ref.path), planoNome: sub.planoNome ?? 'Subscrição', fimMs, dias: Math.max(1, Math.ceil((fimMs - instante) / M.DIA_MS)) });
    });
    return lista;
  }

  /** Regista que este período (`fimMs`) já foi avisado. Se o período mudou (renovou), não faz nada. */
  async function marcarAviso(uid, fimMs) {
    const ref = refActual(db, uid);
    return db.runTransaction(async t => {
      const s = await t.get(ref);
      const sub = s.exists ? s.data() : null;
      if (sub?.estado !== M.ESTADO.ACTIVA || M.emMs(sub.fim) !== fimMs) return false;
      t.update(ref, { lembreteFim: new Date(fimMs) });
      return true;
    });
  }

  // ------------------------------------------------------------------------------------ equipa
  /**
   * A equipa termina uma subscrição ACTIVA já. O `fim` passa a ser agora (como num reembolso total): se o utilizador pagar de novo,
   * o novo período conta a partir do pagamento. Não mexe em dinheiro. `antes`/`depois` seguem para a auditoria.
   */
  async function cancelar(ator, { uid }) {
    if (typeof uid !== 'string' || !uid || /[/\s]/.test(uid) || uid.length > 160) throw new HttpsError('invalid-argument', 'Utilizador inválido.');
    const instante = agora();
    const ref = refActual(db, uid);
    return db.runTransaction(async t => {
      const s = await t.get(ref);
      const sub = s.exists ? s.data() : null;
      if (!sub) throw new HttpsError('not-found', 'Este utilizador não tem subscrição.');
      if (!M.estaActiva(sub, instante)) throw new HttpsError('failed-precondition', 'Esta subscrição já não está activa.');
      const depois = { estado: M.ESTADO.CANCELADA, fim: new Date(instante), canceladaEm: new Date(instante), motivoFim: M.MOTIVO_FIM.EQUIPA, actualizadoEm: new Date(instante) };
      t.update(ref, depois);
      return {
        uid,
        antes: { estado: sub.estado, planoId: sub.planoId ?? null, fim: new Date(M.emMs(sub.fim)) },
        depois: { estado: depois.estado, planoId: sub.planoId ?? null, fim: depois.fim, motivoFim: depois.motivoFim },
      };
    });
  }

  // ------------------------------------------------------------------------------------ conta eliminada
  async function apagarDoUtilizador(uid) {
    const ref = refActual(db, uid);
    const s = await ref.get();
    if (!s.exists) return { apagadas: 0 };
    await ref.delete();
    return { apagadas: 1 };
  }

  return { expirar, paraAvisar, marcarAviso, cancelar, apagarDoUtilizador };
}

module.exports = { criarServicoSubscricoes };
