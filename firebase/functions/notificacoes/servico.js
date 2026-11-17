'use strict';
const C = require('./catalogo');

/**
 * Serviço de notificações (Fase 8): cria a entrada na lista do utilizador e envia o push.
 *
 *   utilizadores/{uid}/notificacoes/{id}   a lista in-app. Só o servidor cria; o dono lê, marca como lida e apaga.
 *   utilizadores/{uid}/dispositivos/{id}   um por telemóvel (Fase 2): `fcmToken` + `pushActivo`.
 *
 * GARANTIAS
 *  - Idempotente: o id da notificação é `{TIPO}.{chave}` e cria-se com `create`. Um evento repetido (o trigger
 *    repete-se em caso de falha) não duplica a entrada nem volta a enviar o push (só envia quem a criou).
 *    Consequência assumida: o push é "no máximo uma vez" - se a função morrer entre criar a entrada e enviar,
 *    o push perde-se, mas a notificação fica na lista da app.
 *  - Preferências: tipo desligado => nem entrada nem push; `notificacoesPush` desligado => só entrada.
 *    Preferências em falta valem o valor por omissão (ligado).
 *  - Vários dispositivos: o push vai para TODOS os dispositivos com token e permissão (`pushActivo`).
 *  - Tokens inválidos (desinstalada, token expirado): o `fcmToken` desse dispositivo passa a null. NUNCA se apaga
 *    o documento do dispositivo - isso terminaria a sessão dele (D5) - nem se acrescentam campos que as regras
 *    não conhecem (a app deixaria de conseguir actualizá-lo).
 *  - O push nunca faz falhar o evento: a entrada já está guardada; um erro do FCM só fica no registo.
 *
 * Dependências injectadas (testa-se sem Firebase): db, messaging (`sendEachForMulticast`), agora, log.
 */
const DIA_MS = 24 * 3600 * 1000;
const TOKEN_INVALIDO = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);
const { COR_MARCA } = require('../marca.gerada'); // packages/marca/marca.json (verde-lima da Deeko)
const LOTE = 400;

const jaExiste = erro => erro?.code === 6 || erro?.code === 'already-exists' || /ALREADY_EXISTS/.test(String(erro?.message ?? ''));
const idSeguro = texto => String(texto).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200);

function criarServicoNotificacoes({ db, messaging = null, agora = Date.now, log = console }) {
  const colNotificacoes = uid => db.collection(`utilizadores/${uid}/notificacoes`);
  const colDispositivos = uid => db.collection(`utilizadores/${uid}/dispositivos`);

  // ------------------------------------------------------------------- push
  /** Dispositivos que podem receber push: com token e com a permissão do sistema concedida. */
  async function dispositivosComPush(uid) {
    const todos = await colDispositivos(uid).get();
    return todos.docs
      .map(s => ({ id: s.id, ...s.data() }))
      .filter(d => d.pushActivo === true && typeof d.fcmToken === 'string' && d.fcmToken.length > 0);
  }

  /** Retira o token (e só o token) dos dispositivos do utilizador que o tinham. */
  async function limparTokens(uid, tokens) {
    let limpos = 0;
    for (const token of new Set(tokens)) {
      const docs = await colDispositivos(uid).where('fcmToken', '==', token).get();
      for (const d of docs.docs) {
        await d.ref.update({ fcmToken: null });
        limpos += 1;
      }
    }
    return limpos;
  }

  function montarMensagem({ tokens, id, tipo, def, texto, ecra, params, naoLidas }) {
    const data = { notificacaoId: id, tipo, ecra };
    Object.entries(params).forEach(([k, v]) => {
      if (v != null) data[k] = v;
    });
    return {
      tokens,
      notification: { title: texto.titulo, body: texto.mensagem },
      data,
      android: {
        priority: 'high',
        notification: { channelId: def.canal, icon: 'ic_notification', color: COR_MARCA },
      },
      apns: {
        headers: { 'apns-priority': '10' },
        payload: { aps: { sound: 'default', badge: naoLidas, 'thread-id': def.canal } },
      },
    };
  }

  async function enviarPush(uid, mensagemBase) {
    if (!messaging) return { dispositivos: 0, enviados: 0, falhas: 0, limpos: 0 };
    const dispositivos = await dispositivosComPush(uid);
    const tokens = [...new Set(dispositivos.map(d => d.fcmToken))];
    if (!tokens.length) return { dispositivos: 0, enviados: 0, falhas: 0, limpos: 0 };

    let resposta;
    try {
      resposta = await messaging.sendEachForMulticast({ ...mensagemBase, tokens });
    } catch (erro) {
      log.error?.(`[notificacoes] push para ${uid} falhou`, erro?.message ?? erro);
      return { dispositivos: tokens.length, enviados: 0, falhas: tokens.length, limpos: 0, erro: String(erro?.code ?? erro?.message ?? erro) };
    }
    const invalidos = [];
    resposta.responses.forEach((r, i) => {
      if (!r.success && TOKEN_INVALIDO.has(r.error?.code)) invalidos.push(tokens[i]);
      else if (!r.success) log.warn?.(`[notificacoes] push para ${uid}: ${r.error?.code ?? 'erro'}`);
    });
    const limpos = invalidos.length ? await limparTokens(uid, invalidos).catch(() => 0) : 0;
    return { dispositivos: tokens.length, enviados: resposta.successCount, falhas: resposta.failureCount, limpos };
  }

  // -------------------------------------------------------------- notificar
  /**
   * Cria a notificação de `uid` e envia o push. `dados` traz o que o texto e os parâmetros do destino precisam
   * (ver o catálogo). `utilizador` (opcional) evita reler o perfil quando o chamador já o tem.
   * Resolve com `{ resultado, id?, push? }`; resultados: ENVIADA, JA_ENVIADA, DESLIGADA, SEM_UTILIZADOR, DESACTIVADA.
   */
  async function notificar({ uid, tipo, chave, dados = {}, origemUid = null, origemAvatarUrl = null, extra = null, utilizador = null }) {
    const def = C.definicaoDe(tipo);
    if (!def) throw new Error(`tipo de notificação desconhecido: ${tipo}`);
    if (typeof uid !== 'string' || !uid || uid.includes('/')) throw new Error('uid inválido');
    if (chave == null || chave === '') throw new Error('chave obrigatória (garante a idempotência)');

    let u = utilizador;
    if (!u) {
      const s = await db.doc(`utilizadores/${uid}`).get();
      if (!s.exists) return { resultado: 'SEM_UTILIZADOR' };
      u = s.data();
    }
    if (u.desactivada === true) return { resultado: 'DESACTIVADA' };
    const preferencias = u.preferencias ?? {};
    if (!C.tipoPermitido(preferencias, tipo)) return { resultado: 'DESLIGADA' };

    const texto = def.texto(dados);
    const params = {};
    (def.parametros ?? []).forEach(p => {
      const v = C.textoSeguro(dados[p]);
      if (v != null) params[p] = v;
    });
    const ecra = dados.ecra && Object.values(C.ECRA).includes(dados.ecra) ? dados.ecra : def.ecra;
    const id = idSeguro(`${tipo}.${chave}`);
    const instante = new Date(agora());

    try {
      await db.doc(`utilizadores/${uid}/notificacoes/${id}`).create({
        tipo,
        titulo: texto.titulo,
        mensagem: texto.mensagem,
        ecra,
        params,
        canal: def.canal,
        lida: false,
        lidaEm: null,
        origemUid: origemUid ?? null,
        origemAvatarUrl: origemAvatarUrl ?? null,
        criadoEm: instante,
        expiraEm: new Date(instante.getTime() + C.LIMITES.RETENCAO_DIAS * DIA_MS),
        ...(extra ? { extra } : {}),
      });
    } catch (erro) {
      if (jaExiste(erro)) return { resultado: 'JA_ENVIADA', id };
      throw erro;
    }

    let push = { dispositivos: 0, enviados: 0, falhas: 0, limpos: 0 };
    if (C.pushPermitido(preferencias)) {
      try {
        const naoLidas = (await colNotificacoes(uid).where('lida', '==', false).count().get()).data().count;
        push = await enviarPush(uid, montarMensagem({ tokens: [], id, tipo, def, texto, ecra, params, naoLidas }));
      } catch (erro) {
        log.error?.(`[notificacoes] push ${tipo} para ${uid}`, erro?.message ?? erro);
        push = { ...push, erro: String(erro?.message ?? erro) };
      }
    }
    return { resultado: 'ENVIADA', id, push };
  }

  /** O mesmo aviso (chave por destinatário) para várias pessoas, em pequenos grupos. Devolve contagens por resultado. */
  async function notificarVarios(uids, fazer, { concorrencia = 10 } = {}) {
    const contagem = {};
    const lista = [...new Set(uids)];
    for (let i = 0; i < lista.length; i += concorrencia) {
      const resultados = await Promise.all(lista.slice(i, i + concorrencia).map(uid => fazer(uid).catch(erro => {
        log.error?.(`[notificacoes] ${uid}`, erro?.message ?? erro);
        return { resultado: 'ERRO' };
      })));
      resultados.forEach(r => {
        contagem[r.resultado] = (contagem[r.resultado] ?? 0) + 1;
      });
    }
    return contagem;
  }

  // ------------------------------------------------------------ manutenção
  /**
   * Um token pertence a UM dispositivo: se foi registado agora em `(uid, dispositivoId)`, retira-o de qualquer outro
   * documento (outra conta no mesmo telemóvel, reinstalação). Sem isto, a notificação de uma conta aparecia no telemóvel
   * em que outra pessoa entrou depois.
   */
  async function reivindicarToken(uid, dispositivoId, token) {
    if (typeof token !== 'string' || !token) return { limpos: 0 };
    const outros = await db.collectionGroup('dispositivos').where('fcmToken', '==', token).get();
    let limpos = 0;
    for (const d of outros.docs) {
      if (d.ref.path === `utilizadores/${uid}/dispositivos/${dispositivoId}`) continue;
      await d.ref.update({ fcmToken: null });
      limpos += 1;
    }
    return { limpos };
  }

  /** Tokens de telemóveis que não abrem a app há muito: deixam de receber push (a app volta a registá-los ao abrir). */
  async function limparTokensInactivos() {
    const limite = new Date(agora() - C.LIMITES.TOKEN_INACTIVO_DIAS * DIA_MS);
    let limpos = 0;
    let ultimo = null;
    for (;;) {
      const base = db.collectionGroup('dispositivos').where('ultimoAcesso', '<', limite);
      const pagina = await (ultimo ? base.startAfter(ultimo) : base).limit(LOTE).get();
      if (!pagina.docs.length) break;
      for (const d of pagina.docs) {
        if (typeof d.data().fcmToken === 'string' && d.data().fcmToken) {
          await d.ref.update({ fcmToken: null });
          limpos += 1;
        }
      }
      if (pagina.docs.length < LOTE) break;
      ultimo = pagina.docs[pagina.docs.length - 1];
    }
    return { limpos };
  }

  /** Conta eliminada: a lista de notificações (sub-colecção) não se apaga sozinha. */
  async function apagarDoUtilizador(uid) {
    let apagadas = 0;
    for (;;) {
      const pagina = await colNotificacoes(uid).limit(LOTE).get();
      if (!pagina.docs.length) break;
      const lote = db.batch();
      pagina.docs.forEach(d => lote.delete(d.ref));
      await lote.commit();
      apagadas += pagina.docs.length;
      if (pagina.docs.length < LOTE) break;
    }
    return { apagadas };
  }

  return { notificar, notificarVarios, dispositivosComPush, reivindicarToken, limparTokensInactivos, apagarDoUtilizador };
}

module.exports = { criarServicoNotificacoes, TOKEN_INVALIDO, idSeguro };
