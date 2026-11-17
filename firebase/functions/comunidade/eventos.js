'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const { distanciaEntrePontos } = require('../pontuacao/geo');
const { TIPO_TRANSACCAO } = require('../pontuacao/regras');
const M = require('./modelo');

/**
 * Eventos - Fase 9 (gratuitos) e Fase 13 (pagos). Num evento PAGO a inscrição NÃO se faz aqui: faz-se pelo motor de pagamentos
 * (`criarPagamento` com origem EVENTO), que reserva a vaga na mesma transacção que cria a referência (functions/eventospagos/origem.js).
 * Aqui ficam o preço, as condições para o criar (organizador aprovado) e o que acontece quando se cancela inscrição/evento.
 *
 *   eventos/{id}                       dados públicos + contadores (`numInscritos`, `numPendentes`, `numPresentes`)
 *   eventos/{id}/inscritos/{uid}       CONFIRMADA | PENDENTE (evento com aprovação); presente, presencaEm, pontosCreditados
 *   eventos/{id}/segredos/presenca     { codigo } - o organizador mostra-o; só ele o lê
 *   eventos/{id}/segredos/financeiro   (pagos) numPagos, bruto, comissao, liquido, reembolsado - só o organizador e a equipa leem
 *   Inscrição de evento pago: PENDENTE + aguarda 'PAGAMENTO' (+ pagamentoId, pagarAte) até o webhook confirmar; depois CONFIRMADA.
 *
 * GARANTIAS
 *  - SEM SOBREVENDA: inscrever lê o evento e a inscrição e escreve a inscrição + `numInscritos` NUMA transacção.
 *    O Firestore serializa transacções que tocam no mesmo documento: com 200 pedidos simultâneos para 5 vagas
 *    entram exactamente 5. (Pendentes também ocupam vaga: aprovar nunca excede a capacidade.)
 *  - Pontos UMA SÓ VEZ: confirmar a presença marca a inscrição e acrescenta o movimento ao livro
 *    (BONUS_PARTICIPACAO_EVENTO, id determinístico `mov.BONUS_PARTICIPACAO_EVENTO.{eventoId}`) na MESMA transacção
 *    (Fase 4: `lerParaMovimento`/`escreverMovimento`). Repetir, noutro dispositivo ou em simultâneo, não paga outra vez.
 *    O organizador não ganha pontos pelo seu próprio evento.
 *  - A presença só se confirma com o evento ACTIVO, inscrição CONFIRMADA e dentro da janela (1 h antes até 3 h depois do fim):
 *      LOCALIZACAO  posição recente e com precisão a menos de 300 m do ponto do evento (calculado AQUI, não no telemóvel);
 *      CODIGO       código de 6 dígitos mostrado pelo organizador (máx. 5 tentativas erradas por pessoa);
 *      ORGANIZADOR  o organizador marca a pessoa à mão.
 *
 * Dependências injectadas: db, servicoPontos (lerRegras, lerParaMovimento, escreverMovimento), agora, aleatorio, bucket,
 * haBloqueio, permitirHttp, log.
 */
const refEvento = (db, id) => db.doc(`eventos/${id}`);
const refInscrito = (db, id, uid) => db.doc(`eventos/${id}/inscritos/${uid}`);
const refSegredo = (db, id) => db.doc(`eventos/${id}/segredos/presenca`);
const refFinanceiro = (db, id) => db.doc(`eventos/${id}/segredos/financeiro`);
const refKamone = (db, matangaId, uid) => db.doc(`matangas/${matangaId}/kamones/${uid}`);
const n = v => (Number.isFinite(v) ? v : 0);

function criarServicoEventos({ db, servicoPontos, agora = Date.now, aleatorio = Math.random, bucket = null, haBloqueio = async () => false, permitirHttp = false, log = console, pagamentos = null }) {
  const instante = () => new Date(agora());
  const idDoCriador = (uid, id) => typeof id === 'string' && id.startsWith(`${uid}-`) && /^[A-Za-z0-9_-]{8,120}$/.test(id);

  function bannerValido(url, id) {
    const u = M.urlOuNulo(url, 'bannerUrl');
    if (u == null) return null;
    const origemOk = /^https:\/\/(firebasestorage\.googleapis\.com\/v0\/b\/[^/]+|storage\.googleapis\.com\/[^/]+)/.test(u) || (permitirHttp && /^https?:\/\/(127\.0\.0\.1|localhost|10\.0\.2\.2)/.test(u));
    if (!origemOk || !u.includes(`/o/eventos%2F${encodeURIComponent(id)}%2F`)) throw new HttpsError('invalid-argument', 'bannerUrl: tem de ser uma imagem deste evento.');
    return u;
  }

  async function pessoa(uid) {
    const [p, u] = await Promise.all([db.doc(`perfisPublicos/${uid}`).get(), db.doc(`utilizadores/${uid}`).get()]);
    if (!p.exists || !u.exists) throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
    if (u.data().desactivada === true || p.data().suspenso === true) throw new HttpsError('permission-denied', 'Conta desactivada.');
    return { nome: p.data().nome ?? 'Atleta', avatarUrl: p.data().avatarUrl ?? null };
  }

  const exigirEvento = e => {
    if (!e.exists) throw new HttpsError('not-found', 'Este evento não está disponível.');
  };

  /** Só organizadores aprovados pela equipa criam/passam a pagos (há contrato e IBAN para o repasse). */
  async function exigirOrganizadorAprovado(uid) {
    const o = await db.doc(`organizadores/${uid}`).get();
    if (!o.exists || o.data().activo !== true) {
      throw new HttpsError('permission-denied', 'Para criares eventos pagos precisas de ser organizador aprovado pela equipa Deeko. Fala connosco.');
    }
  }

  /** Quando se deve gerar o repasse deste evento (fim + 3 dias). */
  const repasseApos = (inicioMs, fimMs) => new Date((fimMs ?? inicioMs + M.LIMITES.DURACAO_OMISSAO_MS) + 3 * 86400e3);

  // ---------------------------------------------------------------------------------- criar
  async function criar(uid, dados = {}) {
    M.exigirId(uid);
    const id = dados.id;
    if (!idDoCriador(uid, id)) throw new HttpsError('invalid-argument', 'id inválido (tem de começar pelo teu uid).');
    const campos = M.validarDadosEvento(dados, { agoraMs: agora(), criar: true });
    campos.bannerUrl = bannerValido(dados.bannerUrl, id);
    const eu = await pessoa(uid);
    const preco = campos.preco ?? 0;
    if (preco > 0) await exigirOrganizadorAprovado(uid);

    const matangaId = dados.matangaId ?? null;
    let matangaNome = null;
    if (matangaId != null) {
      M.exigirId(matangaId, 'matangaId');
      const [m, k] = await Promise.all([db.doc(`matangas/${matangaId}`).get(), refKamone(db, matangaId, uid).get()]);
      if (!m.exists || m.data().estado !== M.ESTADO_MATANGA.ACTIVA) throw new HttpsError('not-found', 'Esta Matanga não está disponível.');
      if (!k.exists || ![M.PAPEL.DONO, M.PAPEL.ADMIN].includes(k.data().papel)) throw new HttpsError('permission-denied', 'Só os administradores da Matanga criam eventos em nome dela.');
      matangaNome = m.data().nome ?? null;
    } else if (campos.visibilidade === M.VISIBILIDADE_EVENTO.KAMONES) {
      throw new HttpsError('invalid-argument', 'Um evento só para Kamones tem de pertencer a uma Matanga.');
    }

    const activos = (await db.collection('eventos').where('organizadorId', '==', uid).where('estado', '==', M.ESTADO_EVENTO.ACTIVO).count().get()).data().count;
    if (activos >= M.LIMITES.MAX_EVENTOS_ACTIVOS_POR_ORGANIZADOR) throw new HttpsError('resource-exhausted', 'Tens demasiados eventos activos. Cancela ou espera que terminem.');

    const { dataMs, fimMs, ...resto } = campos;
    const quando = instante();
    const codigo = M.gerarCodigoPresenca(aleatorio);
    await db.runTransaction(async t => {
      if ((await t.get(refEvento(db, id))).exists) throw new HttpsError('already-exists', 'Este evento já existe.');
      t.create(refEvento(db, id), {
        ...resto,
        data: new Date(dataMs), fim: fimMs != null ? new Date(fimMs) : null,
        preco, repassePendente: preco > 0, repasseApos: preco > 0 ? repasseApos(dataMs, fimMs) : null, reembolsosPorTratar: false,
        organizadorId: uid, organizadorNome: eu.nome, organizadorAvatarUrl: eu.avatarUrl,
        matangaId, matangaNome, estado: M.ESTADO_EVENTO.ACTIVO,
        numInscritos: 1, numPendentes: 0, numPresentes: 0,
        lembrete24Em: null, lembrete1Em: null, criadoEm: quando, actualizadoEm: quando,
      });
      t.create(refInscrito(db, id, uid), {
        uid, eventoId: id, nome: eu.nome, avatarUrl: eu.avatarUrl, estado: M.ESTADO_INSCRICAO.CONFIRMADA, organizador: true,
        presente: false, presencaEm: null, metodoPresenca: null, pontosCreditados: 0, tentativasCodigo: 0, inscritoEm: quando,
      });
      t.create(refSegredo(db, id), { codigo, criadoEm: quando });
      if (preco > 0) t.create(refFinanceiro(db, id), { numPagos: 0, bruto: 0, comissao: 0, liquido: 0, reembolsado: 0, actualizadoEm: quando });
    });
    return { resultado: 'CRIADO', id };
  }

  // --------------------------------------------------------------------------------- editar
  async function editar(uid, eventoId, dados = {}) {
    M.exigirId(uid);
    M.exigirId(eventoId, 'eventoId');
    const campos = M.validarDadosEvento(dados, { parcial: true, agoraMs: agora() });
    if (Object.prototype.hasOwnProperty.call(dados, 'bannerUrl')) campos.bannerUrl = bannerValido(dados.bannerUrl, eventoId);
    if (!Object.keys(campos).length) throw new HttpsError('invalid-argument', 'Nada para alterar.');
    return db.runTransaction(async t => {
      const e = await t.get(refEvento(db, eventoId));
      exigirEvento(e);
      const ev = e.data();
      if (ev.organizadorId !== uid) throw new HttpsError('permission-denied', 'Só o organizador pode editar o evento.');
      if (ev.estado !== M.ESTADO_EVENTO.ACTIVO) throw new HttpsError('failed-precondition', 'Um evento cancelado não se edita.');
      const { dataMs, fimMs, ...resto } = campos;
      const alteracoes = { ...resto, actualizadoEm: instante() };
      if (dataMs !== undefined) {
        alteracoes.data = new Date(dataMs);
        if (dataMs !== M.emMs(ev.data)) { alteracoes.lembrete24Em = null; alteracoes.lembrete1Em = null; } // novo horário => novos lembretes
      }
      if (fimMs !== undefined) alteracoes.fim = fimMs != null ? new Date(fimMs) : null;
      const inicio = alteracoes.data ? alteracoes.data.getTime() : M.emMs(ev.data);
      const fim = 'fim' in alteracoes ? (alteracoes.fim ? alteracoes.fim.getTime() : null) : M.emMs(ev.fim);
      if (fim != null && fim <= inicio) throw new HttpsError('invalid-argument', 'O fim tem de ser depois do início.');
      if (campos.capacidade != null && campos.capacidade < n(ev.numInscritos)) {
        throw new HttpsError('failed-precondition', `Já há ${ev.numInscritos} inscritos: a capacidade não pode ser menor.`);
      }
      if (campos.visibilidade === M.VISIBILIDADE_EVENTO.KAMONES && !ev.matangaId) throw new HttpsError('invalid-argument', 'Um evento só para Kamones tem de pertencer a uma Matanga.');
      // Preço (Fase 13): não muda depois de haver inscritos (já há quem pagou, ou reservou, ao preço antigo) e um evento pago não tem aprovação.
      const precoActual = n(ev.preco);
      const precoNovo = campos.preco !== undefined ? campos.preco : precoActual;
      if (precoNovo !== precoActual && n(ev.numInscritos) > 1) throw new HttpsError('failed-precondition', 'O preço não pode mudar depois de haver inscritos.');
      const aprovacaoFinal = campos.aprovacao !== undefined ? campos.aprovacao : ev.aprovacao === true;
      if (precoNovo > 0 && aprovacaoFinal) throw new HttpsError('invalid-argument', 'Um evento pago não tem aprovação: a inscrição confirma-se com o pagamento.');
      if (precoNovo !== precoActual) {
        alteracoes.repassePendente = precoNovo > 0;
        if (precoNovo > 0) {
          // Só quem é organizador aprovado põe preço (reenviar o mesmo preço de um evento que já era pago não conta).
          const org = await t.get(db.doc(`organizadores/${uid}`));
          if (!org.exists || org.data().activo !== true) throw new HttpsError('permission-denied', 'Para criares eventos pagos precisas de ser organizador aprovado pela equipa Deeko. Fala connosco.');
        }
        if (precoNovo > 0 && !(await t.get(refFinanceiro(db, eventoId))).exists) {
          t.create(refFinanceiro(db, eventoId), { numPagos: 0, bruto: 0, comissao: 0, liquido: 0, reembolsado: 0, actualizadoEm: instante() });
        }
      }
      // Novo horário => o repasse conta a partir do novo fim.
      if (precoNovo > 0 && (alteracoes.data || 'fim' in alteracoes || precoNovo !== precoActual)) alteracoes.repasseApos = repasseApos(inicio, fim);
      // O ponto de encontro tem de ser dado por inteiro ou retirado por inteiro.
      t.update(refEvento(db, eventoId), alteracoes);
      return { resultado: 'EDITADO', campos: Object.keys(campos) };
    });
  }

  // -------------------------------------------------------------------------------- cancelar
  /** Cancela o evento (organizador, ou a moderação com `autorizadoPor`). A notificação aos inscritos é por trigger. */
  async function cancelar(uid, eventoId, { motivo = null, autorizadoPor = null } = {}) {
    M.exigirId(eventoId, 'eventoId');
    const motivoLimpo = M.textoLimpo(motivo, { max: 200, nome: 'motivo' });
    return db.runTransaction(async t => {
      const e = await t.get(refEvento(db, eventoId));
      exigirEvento(e);
      if (!autorizadoPor && e.data().organizadorId !== uid) throw new HttpsError('permission-denied', 'Só o organizador pode cancelar o evento.');
      if (e.data().estado === M.ESTADO_EVENTO.CANCELADO) return { resultado: 'JA_CANCELADO' };
      const pago = n(e.data().preco) > 0;
      t.update(refEvento(db, eventoId), {
        estado: M.ESTADO_EVENTO.CANCELADO, canceladoEm: instante(), motivoCancelamento: motivoLimpo, canceladoPor: autorizadoPor ?? uid, actualizadoEm: instante(),
        // Evento pago: um trigger cancela as referências por pagar e pede o reembolso de tudo o que foi pago (eventospagos/servico.js).
        ...(pago ? { reembolsosPorTratar: true, repassePendente: false } : {}),
      });
      return { resultado: 'CANCELADO' };
    });
  }

  // -------------------------------------------------------------------------------- inscrever
  /**
   * Inscrição. Resultados: CONFIRMADA | PENDENTE | JA_INSCRITO. Sem vagas: `resource-exhausted` ("Este evento já não tem vagas").
   * É a transacção que garante o limite - nunca uma leitura feita antes.
   */
  async function inscrever(uid, eventoId) {
    M.exigirId(uid);
    M.exigirId(eventoId, 'eventoId');
    const eu = await pessoa(uid);
    return db.runTransaction(async t => {
      const e = await t.get(refEvento(db, eventoId));
      const insc = await t.get(refInscrito(db, eventoId, uid));
      exigirEvento(e);
      const ev = e.data();
      const kamone = ev.matangaId ? await t.get(refKamone(db, ev.matangaId, uid)) : null;
      if (insc.exists) return { resultado: 'JA_INSCRITO', estado: insc.data().estado };
      if (ev.estado !== M.ESTADO_EVENTO.ACTIVO) throw new HttpsError('failed-precondition', 'Este evento foi cancelado.');
      if (n(ev.preco) > 0) throw new HttpsError('failed-precondition', 'Este evento é pago: escolhe a forma de pagamento para te inscreveres.');
      if (ev.visibilidade === M.VISIBILIDADE_EVENTO.KAMONES && !kamone?.exists) throw new HttpsError('permission-denied', 'Este evento é só para Kamones da Matanga.');
      const fim = M.emMs(ev.fim) ?? M.emMs(ev.data) + M.LIMITES.DURACAO_OMISSAO_MS;
      if (agora() > fim) throw new HttpsError('failed-precondition', 'Este evento já terminou.');
      if (n(ev.numInscritos) >= n(ev.capacidade)) throw new HttpsError('resource-exhausted', 'Este evento já não tem vagas.');
      const estado = ev.aprovacao ? M.ESTADO_INSCRICAO.PENDENTE : M.ESTADO_INSCRICAO.CONFIRMADA;
      t.create(refInscrito(db, eventoId, uid), {
        uid, eventoId, nome: eu.nome, avatarUrl: eu.avatarUrl, estado, organizador: false,
        presente: false, presencaEm: null, metodoPresenca: null, pontosCreditados: 0, tentativasCodigo: 0, inscritoEm: instante(),
      });
      t.update(refEvento(db, eventoId), {
        numInscritos: n(ev.numInscritos) + 1,
        numPendentes: n(ev.numPendentes) + (estado === M.ESTADO_INSCRICAO.PENDENTE ? 1 : 0),
      });
      return { resultado: estado };
    }).then(async r => {
      if (r.resultado === 'CONFIRMADA' || r.resultado === 'PENDENTE') {
        // Quem acabou de se inscrever num evento de organizador bloqueado: desfaz (o bloqueio impede relações entre os dois).
        const ev = (await refEvento(db, eventoId).get()).data();
        if (ev?.organizadorId && ev.organizadorId !== uid && (await haBloqueio(uid, ev.organizadorId))) {
          await cancelarInscricao(uid, eventoId);
          throw new HttpsError('not-found', 'Este evento não está disponível.');
        }
      }
      return r;
    });
  }

  /** Cancelar a minha inscrição (liberta a vaga). O organizador cancela o evento, não a inscrição. */
  async function cancelarInscricao(uid, eventoId, { permitirOrganizador = false, retirada = null } = {}) {
    M.exigirId(uid);
    M.exigirId(eventoId, 'eventoId');
    // Inscrição com pagamento (Fase 13): primeiro resolve-se o dinheiro, depois a vaga.
    //   por pagar  -> cancela-se o pagamento (a vaga volta ao stock na mesma transacção do motor)
    //   já paga    -> o participante tem de pedir REEMBOLSO (política: até 24 h antes); quando a SAÍDA é do sistema
    //                 (removido da Matanga) pede-se o reembolso por ele; conta eliminada = sem reembolso (política da subscrição)
    if (pagamentos) {
      const antes = await refInscrito(db, eventoId, uid).get();
      const pagamentoId = antes.exists ? antes.data().pagamentoId : null;
      if (pagamentoId) {
        const pag = await db.doc(`pagamentos/${pagamentoId}`).get();
        const p = pag.exists ? pag.data() : null;
        if (p?.estado === 'PENDENTE') {
          if (retirada) await pagamentos.cancelarPorSistema(pagamentoId, 'Saíste do evento.');
          else await pagamentos.cancelar(uid, pagamentoId);
          if (!(await refInscrito(db, eventoId, uid).get()).exists) return { resultado: 'CANCELADA' };
        } else if (p?.estado === 'PAGO' && p.reembolso?.estado !== 'CONCLUIDO') {
          if (!retirada) throw new HttpsError('failed-precondition', 'Já pagaste esta inscrição. Para a cancelares, pede o reembolso (até 24 horas antes do início).');
          if (retirada === 'REEMBOLSAR') await pagamentos.pedirReembolsoPorSistema(pagamentoId, 'Foste removido do evento (saíste da Matanga).');
        }
      }
    }
    return db.runTransaction(async t => {
      const e = await t.get(refEvento(db, eventoId));
      const insc = await t.get(refInscrito(db, eventoId, uid));
      if (!insc.exists) return { resultado: 'NAO_INSCRITO' };
      if (insc.data().organizador === true && !permitirOrganizador) throw new HttpsError('failed-precondition', 'O organizador não pode cancelar a inscrição: cancela o evento.');
      t.delete(refInscrito(db, eventoId, uid));
      if (e.exists) {
        t.update(refEvento(db, eventoId), {
          numInscritos: Math.max(0, n(e.data().numInscritos) - 1),
          numPendentes: Math.max(0, n(e.data().numPendentes) - (insc.data().estado === M.ESTADO_INSCRICAO.PENDENTE ? 1 : 0)),
          numPresentes: Math.max(0, n(e.data().numPresentes) - (insc.data().presente === true ? 1 : 0)),
        });
      }
      return { resultado: 'CANCELADA' };
    });
  }

  /** O organizador aprova ou recusa uma inscrição PENDENTE. */
  async function decidirInscricao(uid, eventoId, alvoUid, aceitar) {
    M.exigirId(uid);
    M.exigirId(eventoId, 'eventoId');
    M.exigirId(alvoUid, 'uid');
    return db.runTransaction(async t => {
      const e = await t.get(refEvento(db, eventoId));
      const insc = await t.get(refInscrito(db, eventoId, alvoUid));
      exigirEvento(e);
      if (e.data().organizadorId !== uid) throw new HttpsError('permission-denied', 'Só o organizador decide as inscrições.');
      if (e.data().estado !== M.ESTADO_EVENTO.ACTIVO) throw new HttpsError('failed-precondition', 'Este evento foi cancelado.');
      if (!insc.exists || insc.data().estado !== M.ESTADO_INSCRICAO.PENDENTE) throw new HttpsError('not-found', 'Esta inscrição já não está pendente.');
      if (aceitar) {
        t.update(refInscrito(db, eventoId, alvoUid), { estado: M.ESTADO_INSCRICAO.CONFIRMADA, decididaEm: instante() });
        t.update(refEvento(db, eventoId), { numPendentes: Math.max(0, n(e.data().numPendentes) - 1) });
        return { resultado: 'CONFIRMADA' };
      }
      t.delete(refInscrito(db, eventoId, alvoUid));
      t.update(refEvento(db, eventoId), { numInscritos: Math.max(0, n(e.data().numInscritos) - 1), numPendentes: Math.max(0, n(e.data().numPendentes) - 1) });
      return { resultado: 'RECUSADA' };
    });
  }

  // --------------------------------------------------------------------------------- presença
  /**
   * Núcleo da presença: dentro da transacção, marca a inscrição e credita os pontos (uma só vez).
   * `lidos` traz o que já foi lido (todas as leituras antes de qualquer escrita).
   */
  function escreverPresenca(t, { eventoId, uid, e, insc, lidos, pontos, metodo }) {
    const quando = instante();
    let creditados = 0;
    let movimento = 'SEM_PONTOS';
    if (pontos > 0 && insc.data().organizador !== true) {
      const r = servicoPontos.escreverMovimento(t, lidos, {
        uid, tipo: TIPO_TRANSACCAO.BONUS_PARTICIPACAO_EVENTO, pontos, descricao: `Participação em “${String(e.data().titulo ?? 'evento').slice(0, 60)}”`,
        referencia: { eventoId },
      });
      movimento = r.resultado;
      if (r.resultado === 'REGISTADO') creditados = pontos;
      else if (r.resultado === 'SEM_UTILIZADOR') throw new HttpsError('failed-precondition', 'A conta ainda não tem perfil.');
    }
    t.update(refInscrito(db, eventoId, uid), { presente: true, presencaEm: quando, metodoPresenca: metodo, pontosCreditados: creditados });
    t.update(refEvento(db, eventoId), { numPresentes: n(e.data().numPresentes) + 1 });
    return { creditados, movimento };
  }

  const textoDistancia = metros => (metros >= 1000 ? `${(metros / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(metros)} m`);

  async function confirmarPresenca(uid, eventoId, { metodo, codigo = null, latitude = null, longitude = null, precisao = null, timestampMs = null } = {}) {
    M.exigirId(uid);
    M.exigirId(eventoId, 'eventoId');
    if (![M.METODO_PRESENCA.LOCALIZACAO, M.METODO_PRESENCA.CODIGO].includes(metodo)) throw new HttpsError('invalid-argument', 'metodo tem de ser LOCALIZACAO ou CODIGO.');
    const regras = await servicoPontos.lerRegras();
    const pontos = Math.round(regras.pontosPorParticipacaoEvento ?? 0);
    const agoraMs = agora();

    const r = await db.runTransaction(async t => {
      const e = await t.get(refEvento(db, eventoId));
      const insc = await t.get(refInscrito(db, eventoId, uid));
      const segredo = metodo === M.METODO_PRESENCA.CODIGO ? await t.get(refSegredo(db, eventoId)) : null;
      const lidos = pontos > 0 ? await servicoPontos.lerParaMovimento(t, uid, TIPO_TRANSACCAO.BONUS_PARTICIPACAO_EVENTO, eventoId) : null;
      exigirEvento(e);
      const ev = e.data();
      if (!insc.exists) throw new HttpsError('failed-precondition', 'Não estás inscrito neste evento.');
      if (insc.data().presente === true) return { resultado: 'JA_CONFIRMADA' };
      if (ev.estado !== M.ESTADO_EVENTO.ACTIVO) throw new HttpsError('failed-precondition', 'Este evento foi cancelado.');
      if (insc.data().estado !== M.ESTADO_INSCRICAO.CONFIRMADA) {
        throw new HttpsError('failed-precondition', insc.data().aguarda === 'PAGAMENTO' ? 'Conclui o pagamento para confirmares a tua inscrição.' : 'A tua inscrição ainda não foi aprovada.');
      }
      const janela = M.janelaPresenca(ev);
      if (agoraMs < janela.abre) throw new HttpsError('failed-precondition', 'O check-in só abre 1 hora antes do evento.');
      if (agoraMs > janela.fecha) throw new HttpsError('failed-precondition', 'O check-in deste evento já fechou.');

      if (metodo === M.METODO_PRESENCA.LOCALIZACAO) {
        if (ev.latitude == null || ev.longitude == null) throw new HttpsError('failed-precondition', 'Este evento não tem ponto de encontro no mapa: pede o código de presença ao organizador.');
        const lat = Number(latitude);
        const lon = Number(longitude);
        const ts = Number(timestampMs);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new HttpsError('invalid-argument', 'Localização inválida.');
        if (!Number.isFinite(ts) || Math.abs(agoraMs - ts) > M.LIMITES.IDADE_MAX_POSICAO_MS) throw new HttpsError('failed-precondition', 'A localização está desactualizada. Tenta outra vez.');
        const prec = Number(precisao);
        if (!Number.isFinite(prec) || prec < 0 || prec > M.LIMITES.PRECISAO_MAX_METROS) throw new HttpsError('failed-precondition', 'O sinal de GPS está fraco. Sai para um local aberto e tenta outra vez.');
        const metros = distanciaEntrePontos({ latitude: ev.latitude, longitude: ev.longitude }, { latitude: lat, longitude: lon }) * 1000;
        if (metros > M.LIMITES.RAIO_CHECKIN_METROS) throw new HttpsError('failed-precondition', `Estás a ${textoDistancia(metros)} do local do evento. Aproxima-te (máx. ${M.LIMITES.RAIO_CHECKIN_METROS} m).`);
      } else {
        if (n(insc.data().tentativasCodigo) >= M.LIMITES.TENTATIVAS_CODIGO_MAX) throw new HttpsError('resource-exhausted', 'Demasiadas tentativas. Fala com o organizador.');
        const certo = segredo?.exists ? String(segredo.data().codigo) : null;
        if (!certo || String(codigo ?? '').trim() !== certo) return { resultado: 'CODIGO_ERRADO' };
      }
      const efeito = escreverPresenca(t, { eventoId, uid, e, insc, lidos, pontos, metodo });
      return { resultado: 'CONFIRMADA', ...efeito, pontos: efeito.creditados };
    });

    if (r.resultado === 'CODIGO_ERRADO') {
      // Fora da transacção: tem de ficar gravado mesmo que a chamada falhe.
      const insc = await refInscrito(db, eventoId, uid).get();
      if (insc.exists) await refInscrito(db, eventoId, uid).update({ tentativasCodigo: n(insc.data().tentativasCodigo) + 1 });
      const restantes = Math.max(0, M.LIMITES.TENTATIVAS_CODIGO_MAX - n(insc.data()?.tentativasCodigo) - 1);
      throw new HttpsError('failed-precondition', restantes > 0 ? `Código errado. Tens mais ${restantes} tentativa(s).` : 'Código errado. Já não tens mais tentativas: fala com o organizador.');
    }
    return r;
  }

  /** O organizador marca a presença de um inscrito (por exemplo, sem GPS nem código). Mesmas regras de janela e de pontos. */
  async function marcarPresenca(uid, eventoId, alvoUid) {
    M.exigirId(uid);
    M.exigirId(eventoId, 'eventoId');
    M.exigirId(alvoUid, 'uid');
    const regras = await servicoPontos.lerRegras();
    const pontos = Math.round(regras.pontosPorParticipacaoEvento ?? 0);
    return db.runTransaction(async t => {
      const e = await t.get(refEvento(db, eventoId));
      const insc = await t.get(refInscrito(db, eventoId, alvoUid));
      const lidos = pontos > 0 ? await servicoPontos.lerParaMovimento(t, alvoUid, TIPO_TRANSACCAO.BONUS_PARTICIPACAO_EVENTO, eventoId) : null;
      exigirEvento(e);
      if (e.data().organizadorId !== uid) throw new HttpsError('permission-denied', 'Só o organizador marca presenças.');
      if (e.data().estado !== M.ESTADO_EVENTO.ACTIVO) throw new HttpsError('failed-precondition', 'Este evento foi cancelado.');
      if (!insc.exists || insc.data().estado !== M.ESTADO_INSCRICAO.CONFIRMADA) throw new HttpsError('failed-precondition', 'Esta pessoa não tem inscrição confirmada.');
      if (insc.data().presente === true) return { resultado: 'JA_CONFIRMADA' };
      const janela = M.janelaPresenca(e.data());
      if (agora() < janela.abre || agora() > janela.fecha) throw new HttpsError('failed-precondition', 'Fora do período de check-in.');
      const efeito = escreverPresenca(t, { eventoId, uid: alvoUid, e, insc, lidos, pontos, metodo: M.METODO_PRESENCA.ORGANIZADOR });
      return { resultado: 'CONFIRMADA', ...efeito, pontos: efeito.creditados };
    });
  }

  /** Novo código de presença (se vazou). Só o organizador. */
  async function renovarCodigoPresenca(uid, eventoId) {
    M.exigirId(uid);
    M.exigirId(eventoId, 'eventoId');
    const codigo = M.gerarCodigoPresenca(aleatorio);
    return db.runTransaction(async t => {
      const e = await t.get(refEvento(db, eventoId));
      exigirEvento(e);
      if (e.data().organizadorId !== uid) throw new HttpsError('permission-denied', 'Só o organizador pode fazer isto.');
      t.set(refSegredo(db, eventoId), { codigo, criadoEm: instante() });
      return { resultado: 'RENOVADO', codigo };
    });
  }

  // ---------------------------------------------------------------------------- lembretes
  /**
   * Eventos que precisam de lembrete agora. H1 (≤ 70 min) ou H24 (≤ 24 h). Um evento só recebe UM lembrete de cada vez:
   * se já está a menos de 70 min do início e nunca recebeu o de 24 h, salta-se esse (não faz sentido avisar "amanhã").
   */
  async function eventosParaLembrar() {
    const a = agora();
    const q = await db.collection('eventos')
      .where('estado', '==', M.ESTADO_EVENTO.ACTIVO)
      .where('data', '>', new Date(a))
      .where('data', '<=', new Date(a + 24 * 3600 * 1000))
      .orderBy('data', 'asc')
      .limit(200)
      .get();
    return q.docs.map(d => {
      const ev = d.data();
      const falta = M.emMs(ev.data) - a;
      const janela = falta <= 70 * 60 * 1000 ? 'H1' : 'H24';
      const feito = janela === 'H1' ? ev.lembrete1Em : ev.lembrete24Em;
      return feito ? null : { id: d.id, ev, janela };
    }).filter(Boolean);
  }

  async function marcarLembrete(eventoId, janela) {
    const campos = janela === 'H1' ? { lembrete1Em: instante(), lembrete24Em: instante() } : { lembrete24Em: instante() };
    await refEvento(db, eventoId).update(campos);
  }

  /** Inscritos CONFIRMADOS (uids) por páginas - para os avisos a todos. */
  async function* inscritosConfirmados(eventoId) {
    let ultimo = null;
    for (;;) {
      const base = db.collection(`eventos/${eventoId}/inscritos`).where('estado', '==', M.ESTADO_INSCRICAO.CONFIRMADA).orderBy('inscritoEm', 'asc');
      const pagina = await (ultimo ? base.startAfter(ultimo) : base).limit(M.LIMITES.LOTE).get();
      if (!pagina.docs.length) return;
      yield pagina.docs.map(d => d.id);
      if (pagina.docs.length < M.LIMITES.LOTE) return;
      ultimo = pagina.docs[pagina.docs.length - 1];
    }
  }

  // ----------------------------------------------------------------------------- matangas
  /** A Matanga foi eliminada: eventos só para Kamones cancelam-se; os restantes ficam independentes. */
  async function tratarEventosDaMatanga(matangaId) {
    const q = await db.collection('eventos').where('matangaId', '==', matangaId).get();
    let cancelados = 0;
    let soltos = 0;
    for (const d of q.docs) {
      const ev = d.data();
      if (ev.visibilidade === M.VISIBILIDADE_EVENTO.KAMONES && ev.estado === M.ESTADO_EVENTO.ACTIVO) {
        await cancelar(null, d.id, { motivo: 'A Matanga foi eliminada.', autorizadoPor: 'sistema' });
        cancelados += 1;
      }
      await d.ref.update({ matangaId: null, matangaNome: null, visibilidade: M.VISIBILIDADE_EVENTO.PUBLICO });
      soltos += 1;
    }
    return { cancelados, soltos };
  }

  /**
   * Quem sai (ou é removido) de uma Matanga perde o acesso aos eventos só para Kamones dela: as inscrições
   * cancelam-se e as vagas libertam-se. Idempotente.
   */
  async function retirarInscricoesDoKamone(matangaId, uid) {
    const q = await db.collection('eventos').where('matangaId', '==', matangaId).where('visibilidade', '==', M.VISIBILIDADE_EVENTO.KAMONES).get();
    let retiradas = 0;
    for (const d of q.docs) {
      if (d.data().organizadorId === uid) continue; // o organizador mantém o evento dele (a Matanga pode cancelá-lo)
      const r = await cancelarInscricao(uid, d.id, { retirada: 'REEMBOLSAR' }).catch(erro => {
        log.warn?.(`[eventos] retirar ${uid} de ${d.id}: ${erro?.message ?? erro}`);
        return { resultado: 'ERRO' };
      });
      if (r.resultado === 'CANCELADA') retiradas += 1;
    }
    return { retiradas };
  }

  // ------------------------------------------------------------------------- conta eliminada
  /** Conta eliminada: sai de todos os eventos e cancela os que organizava. */
  async function limparDoUtilizador(uid) {
    let inscricoesRetiradas = 0;
    let cancelados = 0;
    const inscritos = await db.collectionGroup('inscritos').where('uid', '==', uid).get();
    for (const d of inscritos.docs) {
      const eventoId = d.ref.parent.parent?.id ?? d.data().eventoId;
      if (!eventoId) continue;
      if (d.data().organizador === true) {
        const r = await cancelar(null, eventoId, { motivo: 'O organizador eliminou a conta.', autorizadoPor: 'sistema' }).catch(() => null);
        if (r?.resultado === 'CANCELADO') cancelados += 1;
      }
      const r = await cancelarInscricao(uid, eventoId, { permitirOrganizador: true, retirada: 'SEM_REEMBOLSO' }).catch(() => ({ resultado: 'ERRO' }));
      if (r.resultado === 'CANCELADA') inscricoesRetiradas += 1;
    }
    return { inscricoesRetiradas, cancelados };
  }

  return {
    criar, editar, cancelar, inscrever, cancelarInscricao, decidirInscricao, confirmarPresenca, marcarPresenca, renovarCodigoPresenca,
    eventosParaLembrar, marcarLembrete, inscritosConfirmados, tratarEventosDaMatanga, retirarInscricoesDoKamone, limparDoUtilizador, idDoCriador,
  };
}

module.exports = { criarServicoEventos };
