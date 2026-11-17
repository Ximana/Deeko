'use strict';
const crypto = require('crypto');
const { HttpsError } = require('firebase-functions/v2/https');
const C = require('./catalogo');

/**
 * Comunicados do back-office (Fase 8): uma notificação escrita pela equipa, para TODOS os utilizadores ou para UM.
 *
 *   comunicados/{id}   registo do envio (quem, quando, o quê, quantos receberam). Só as Functions escrevem;
 *                      os administradores leem-no no painel (regras do Firestore).
 *
 * Tipos permitidos:
 *   COMUNICADO  aviso geral - chega a toda a gente (não tem interruptor; o push respeita `notificacoesPush`).
 *   BENEFICIO   \"novos benefícios\" - só a quem tem `notificarBeneficios` ligado (a preferência da Fezada).
 *
 * O destino ao tocar é uma lista FECHADA (ECRAS_COMUNICADO): o back-office nunca envia texto livre como ecrã.
 * Idempotente por comunicado: a chave de cada notificação é o id do comunicado.
 *
 * Limite conhecido: o envio para TODOS corre dentro de UMA chamada (timeout de 9 minutos). Acima de MAX_PUBLICO_TODOS
 * utilizadores recusa-se - nessa escala passa a fila (Cloud Tasks) ou tópicos FCM. Dentro do limite, não há perda.
 */
const TIPOS_COMUNICADO = [C.TIPO.COMUNICADO, C.TIPO.BENEFICIO];
const PUBLICO = { TODOS: 'TODOS', UTILIZADOR: 'UTILIZADOR' };
const MAX_PUBLICO_TODOS = 10000;
const PAGINA = 300;

function texto(v, { nome, min, max }) {
  if (typeof v !== 'string') throw new HttpsError('invalid-argument', `${nome}: obrigatório.`);
  const t = v.replace(/\s+/g, ' ').trim();
  if (t.length < min) throw new HttpsError('invalid-argument', `${nome}: mínimo ${min} caracteres.`);
  if (t.length > max) throw new HttpsError('invalid-argument', `${nome}: máximo ${max} caracteres.`);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(t)) throw new HttpsError('invalid-argument', `${nome}: caracteres inválidos.`);
  return t;
}

function criarServicoComunicados({ db, notificacoes, agora = Date.now, gerarId = () => crypto.randomBytes(10).toString('hex'), log = console }) {
  /** Valida e devolve o comunicado normalizado (lança HttpsError). */
  function validar(d) {
    if (!TIPOS_COMUNICADO.includes(d.tipo)) throw new HttpsError('invalid-argument', `tipo tem de ser um de: ${TIPOS_COMUNICADO.join(', ')}.`);
    if (!Object.values(PUBLICO).includes(d.publico)) throw new HttpsError('invalid-argument', `publico tem de ser um de: ${Object.values(PUBLICO).join(', ')}.`);
    const alvo = d.publico === PUBLICO.UTILIZADOR ? d.uid : null;
    if (d.publico === PUBLICO.UTILIZADOR && (typeof alvo !== 'string' || !alvo.trim() || alvo.includes('/'))) {
      throw new HttpsError('invalid-argument', 'uid do utilizador inválido.');
    }
    const ecra = d.ecra == null || d.ecra === '' ? null : d.ecra;
    if (ecra && !C.ECRAS_COMUNICADO.includes(ecra)) throw new HttpsError('invalid-argument', `ecra tem de ser um de: ${C.ECRAS_COMUNICADO.join(', ')}.`);
    return {
      tipo: d.tipo,
      publico: d.publico,
      uidAlvo: alvo ? alvo.trim() : null,
      titulo: texto(d.titulo, { nome: 'título', min: 3, max: C.LIMITES.TITULO }),
      mensagem: texto(d.mensagem, { nome: 'mensagem', min: 3, max: C.LIMITES.MENSAGEM }),
      ecra,
    };
  }

  async function paraUm(id, c) {
    const s = await db.doc(`utilizadores/${c.uidAlvo}`).get();
    if (!s.exists) throw new HttpsError('not-found', 'Este utilizador não existe.');
    return [{ uid: c.uidAlvo, dados: s.data() }];
  }

  async function* utilizadores() {
    let ultimo = null;
    for (;;) {
      const base = db.collection('utilizadores');
      const pagina = await (ultimo ? base.startAfter(ultimo) : base).limit(PAGINA).get();
      if (!pagina.docs.length) return;
      yield pagina.docs.map(s => ({ uid: s.id, dados: s.data() }));
      if (pagina.docs.length < PAGINA) return;
      ultimo = pagina.docs[pagina.docs.length - 1];
    }
  }

  /** Envia e regista. `ator` = { uid, email }. Devolve o resumo (ver `comunicados/{id}`). */
  async function enviar({ ator, id: idPedido = null, ...pedido }) {
    const c = validar(pedido);
    if (c.publico === PUBLICO.TODOS) {
      const total = (await db.collection('utilizadores').count().get()).data().count;
      if (total > MAX_PUBLICO_TODOS) {
        throw new HttpsError('failed-precondition', `Há ${total} utilizadores: o envio directo está limitado a ${MAX_PUBLICO_TODOS}. Envia por segmentos ou activa a fila de envio.`);
      }
    }

    const id = idPedido ?? gerarId();
    const referencia = db.doc(`comunicados/${id}`);
    await referencia.create({
      ...c,
      estado: 'A_ENVIAR',
      criadoPor: ator.uid,
      criadoPorEmail: ator.email ?? null,
      criadoEm: new Date(agora()),
      concluidoEm: null,
      destinatarios: 0,
      criadas: 0,
      desligadas: 0,
      pushEnviados: 0,
      pushFalhas: 0,
      erro: null,
    });

    const resumo = { destinatarios: 0, criadas: 0, desligadas: 0, jaEnviadas: 0, pushEnviados: 0, pushFalhas: 0 };
    const processar = async ({ uid, dados }) => {
      resumo.destinatarios += 1;
      const r = await notificacoes.notificar({
        uid, utilizador: dados, tipo: c.tipo, chave: id,
        dados: { titulo: c.titulo, mensagem: c.mensagem, ecra: c.ecra ?? undefined },
      });
      if (r.resultado === 'ENVIADA') {
        resumo.criadas += 1;
        resumo.pushEnviados += r.push?.enviados ?? 0;
        resumo.pushFalhas += r.push?.falhas ?? 0;
      } else if (r.resultado === 'JA_ENVIADA') resumo.jaEnviadas += 1;
      else resumo.desligadas += 1; // DESLIGADA, DESACTIVADA, SEM_UTILIZADOR
    };

    try {
      const grupos = c.publico === PUBLICO.UTILIZADOR ? [await paraUm(id, c)] : utilizadores();
      for await (const grupo of grupos) {
        for (let i = 0; i < grupo.length; i += 10) {
          await Promise.all(grupo.slice(i, i + 10).map(processar));
        }
      }
    } catch (erro) {
      await referencia.update({
        estado: 'FALHOU', concluidoEm: new Date(agora()), erro: String(erro?.message ?? erro).slice(0, 300),
        destinatarios: resumo.destinatarios, criadas: resumo.criadas, desligadas: resumo.desligadas,
        pushEnviados: resumo.pushEnviados, pushFalhas: resumo.pushFalhas,
      }).catch(() => {});
      log.error?.(`[comunicados] ${id} falhou`, erro?.message ?? erro);
      throw erro;
    }

    await referencia.update({
      estado: 'CONCLUIDO', concluidoEm: new Date(agora()),
      destinatarios: resumo.destinatarios, criadas: resumo.criadas, desligadas: resumo.desligadas,
      pushEnviados: resumo.pushEnviados, pushFalhas: resumo.pushFalhas,
    });
    return { id, tipo: c.tipo, publico: c.publico, ...resumo };
  }

  return { enviar, validar, novoId: gerarId };
}

/** `autorizar(request, 'notificacoes')` confirma o papel ao vivo; `auditar` regista a tentativa ANTES (Fase 5). */
function criarHandlersComunicados({ servico, autorizar, auditar = (_base, efeito) => efeito() }) {
  async function adminEnviarComunicado(request) {
    const ator = await autorizar(request, 'notificacoes');
    const d = request.data && typeof request.data === 'object' ? request.data : {};
    const motivo = typeof d.motivo === 'string' ? d.motivo.trim() : '';
    if (motivo.length < 3) throw new HttpsError('invalid-argument', 'Indica o motivo do envio.');
    // Valida ANTES de auditar: um pedido inválido não deve ficar na auditoria como tentativa.
    servico.validar(d);
    const id = servico.novoId(); // o id do comunicado já consta da auditoria (que se escreve ANTES do envio)
    return auditar({
      ator, accao: 'COMUNICADO_ENVIAR', entidadeTipo: 'comunicado', entidadeId: id, motivo: motivo.slice(0, 200),
      extra: { tipo: d.tipo, publico: d.publico, uidAlvo: d.publico === PUBLICO.UTILIZADOR ? d.uid : null, titulo: String(d.titulo).slice(0, 60) },
    }, () => servico.enviar({ ator, ...d, id }));
  }
  return { adminEnviarComunicado };
}

module.exports = { criarServicoComunicados, criarHandlersComunicados, TIPOS_COMUNICADO, PUBLICO, MAX_PUBLICO_TODOS };
