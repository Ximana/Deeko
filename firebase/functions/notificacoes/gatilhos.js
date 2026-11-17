'use strict';
const C = require('./catalogo');

/**
 * Gatilhos das notificações (Fase 8): ligam os eventos do Firestore de cada módulo ao serviço de notificações.
 * Cada gatilho olha SÓ para os dados do evento (e, quando preciso, lê o documento relacionado): os módulos
 * (amizades, desafios, pontos...) não sabem que as notificações existem - tirar este ficheiro não parte nada.
 *
 *   Fase 7  aoPedidoAmizadeEscrito, aoCriarAmizade, aoCriarPublicacao (actividade de amigos), aoCriarReaccao, aoCriarComentario
 *   Fase 6  aoActualizarParticipacao (desafio concluído), aoCriarConquista
 *   Fase 4  aoAlterarActividade (sinalizada / aprovada na revisão)
 *   Fase 9  aoCriarPedidoMatanga (convite / pedido de entrada), aoCriarKamone (pedido aceite), aoAlterarEvento (cancelado / alterado),
 *           aoActualizarInscrito (inscrição aprovada / presença), enviarLembretesEventos (agendado)
 *   Fase 10 aoActualizarSaldo (novo benefício desbloqueado), aoActualizarResgate (usado / expirado / cancelado pela equipa),
 *           enviarAvisosExpiracao (agendado)
 *   Fase 11 aoActualizarPagamento (confirmado / recusado / expirado / comprovativo rejeitado / reembolso)
 *   Fase 12 aoActualizarSubscricao (expirada / cancelada pela equipa), enviarAvisosRenovacao (agendado: «a acabar»)
 *   Fase 13 aoActualizarRepasse (repasse ao organizador liquidado); evento pago cancelado avisa de reembolso; referência cancelada pelo evento
 *
 * Os gatilhos repetem-se se lançarem erro: tudo é idempotente (ver servico.js). Erros "esperados" (documento
 * já não existe, tipo desligado...) resolvem em silêncio com um resultado descritivo.
 */
const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
};

function criarGatilhos({ db, notificacoes, haBloqueio = async () => false, eventos = null, fezada = null, subscricoes = null, agora = Date.now, log = console }) {
  const dadosDe = event => event?.data?.data?.() ?? null;
  const antesDepois = event => [event?.data?.before?.data?.() ?? null, event?.data?.after?.data?.() ?? null];
  const lerDoc = async caminho => {
    const s = await db.doc(caminho).get();
    return s.exists ? s.data() : null;
  };

  // ---------------------------------------------------------------- amizades
  /**
   * pedidosAmizade/{de}_{para}: passou a PENDENTE (criado, ou reenviado depois de recusado - o servidor reescreve o
   * mesmo documento, por isso é "escrito" e não "criado"). Avisa quem o recebe.
   */
  async function aoPedidoAmizadeEscrito(event) {
    const [antes, p] = antesDepois(event);
    if (!p || p.estado !== 'PENDENTE' || antes?.estado === 'PENDENTE' || !p.de || !p.para) return { resultado: 'IGNORADO' };
    return notificacoes.notificar({
      uid: p.para,
      tipo: C.TIPO.PEDIDO_AMIZADE,
      chave: `${p.de}.${event.id}`,
      dados: { nome: p.deNome, utilizadorId: p.de },
      origemUid: p.de,
      origemAvatarUrl: p.deAvatarUrl ?? null,
    });
  }

  /**
   * amizades/{a}_{b} criado (existem sempre os dois documentos): só reage ao de QUEM ENVIOU o pedido
   * (`uid === pedidoDe`), para avisar uma vez, e avisa-o de que `amigoId` aceitou.
   */
  async function aoCriarAmizade(event) {
    const a = dadosDe(event);
    if (!a || !a.pedidoDe || a.uid !== a.pedidoDe || !a.amigoId) return { resultado: 'IGNORADO' };
    const perfil = await lerDoc(`perfisPublicos/${a.amigoId}`);
    return notificacoes.notificar({
      uid: a.uid,
      tipo: C.TIPO.AMIZADE_ACEITE,
      chave: `${a.amigoId}.${event.id}`,
      dados: { nome: perfil?.nome, utilizadorId: a.amigoId },
      origemUid: a.amigoId,
      origemAvatarUrl: perfil?.avatarUrl ?? null,
    });
  }

  // ----------------------------------------------------------------- actividade
  /**
   * publicacoes/{id} criada com uma actividade: "X acabou de concluir uma kibidi" aos amigos e - se a publicação é
   * pública - aos seguidores (no máximo MAX_DESTINATARIOS_ACTIVIDADE pessoas por actividade). Só se avisa de actividades
   * que o autor PUBLICOU (e que o servidor validou): nunca se revela uma actividade privada.
   */
  async function aoCriarPublicacao(event) {
    const pub = dadosDe(event);
    if (!pub || pub.tipo !== 'ACTIVIDADE' || pub.estado !== 'ACTIVA' || !pub.autorId) return { resultado: 'IGNORADO' };
    const pubId = event.params.id;

    const destinatarios = new Set();
    const amigos = await db.collection('amizades').where('uid', '==', pub.autorId).limit(C.LIMITES.MAX_DESTINATARIOS_ACTIVIDADE).get();
    amigos.docs.forEach(d => d.data().amigoId && destinatarios.add(d.data().amigoId));
    if (pub.visibilidade === 'PUBLICA' && destinatarios.size < C.LIMITES.MAX_DESTINATARIOS_ACTIVIDADE) {
      const seguidores = await db.collection('seguidores').where('seguidoId', '==', pub.autorId)
        .limit(C.LIMITES.MAX_DESTINATARIOS_ACTIVIDADE - destinatarios.size).get();
      seguidores.docs.forEach(d => d.data().seguidorId && destinatarios.add(d.data().seguidorId));
    }
    destinatarios.delete(pub.autorId);
    if (!destinatarios.size) return { resultado: 'SEM_DESTINATARIOS' };

    const dados = {
      nome: pub.autor?.nome,
      tipoActividade: pub.tipoActividade,
      distanciaKm: pub.distanciaKm,
      duracaoSeg: pub.duracaoSeg,
      publicacaoId: pubId,
    };
    const contagem = await notificacoes.notificarVarios([...destinatarios], uid => notificacoes.notificar({
      uid, tipo: C.TIPO.ACTIVIDADE_AMIGO, chave: pubId, dados, origemUid: pub.autorId, origemAvatarUrl: pub.autor?.avatarUrl ?? null,
    }));
    return { resultado: 'PROCESSADO', destinatarios: destinatarios.size, contagem };
  }

  // ----------------------------------------------------------- reacções e dicas
  async function publicacaoActivaDe(pubId) {
    const pub = await lerDoc(`publicacoes/${pubId}`);
    return pub && pub.estado === 'ACTIVA' && pub.autorId ? pub : null;
  }

  /** publicacoes/{id}/reaccoes/{uid} criada (kule). Uma só vez por pessoa e publicação: dar e tirar o kule não repete o aviso. */
  async function aoCriarReaccao(event) {
    const r = dadosDe(event);
    const { id: pubId, uid: reactorUid } = event.params;
    if (!r) return { resultado: 'IGNORADO' };
    const pub = await publicacaoActivaDe(pubId);
    if (!pub || pub.autorId === reactorUid) return { resultado: 'IGNORADO' };
    if (await haBloqueio(pub.autorId, reactorUid)) return { resultado: 'BLOQUEADO' };
    return notificacoes.notificar({
      uid: pub.autorId,
      tipo: C.TIPO.KULE,
      chave: `${pubId}.${reactorUid}`,
      dados: { nome: r.nome, publicacaoId: pubId },
      origemUid: reactorUid,
      origemAvatarUrl: r.avatarUrl ?? null,
    });
  }

  /** publicacoes/{id}/comentarios/{cid} criado (dica). */
  async function aoCriarComentario(event) {
    const c = dadosDe(event);
    const { id: pubId, cid } = event.params;
    if (!c || c.estado !== 'ACTIVO' || !c.autorId) return { resultado: 'IGNORADO' };
    const pub = await publicacaoActivaDe(pubId);
    if (!pub || pub.autorId === c.autorId) return { resultado: 'IGNORADO' };
    if (await haBloqueio(pub.autorId, c.autorId)) return { resultado: 'BLOQUEADO' };
    return notificacoes.notificar({
      uid: pub.autorId,
      tipo: C.TIPO.DICA,
      chave: `${pubId}.${cid}`,
      dados: { nome: c.autor?.nome, excerto: c.texto, publicacaoId: pubId },
      origemUid: c.autorId,
      origemAvatarUrl: c.autor?.avatarUrl ?? null,
    });
  }

  // ----------------------------------------------------------------- desafios
  /** desafios/{id}/participantes/{uid}: passou a CONCLUIDO (a Fase 6 escreve isto na mesma transacção que credita o bónus). */
  async function aoActualizarParticipacao(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois) return { resultado: 'IGNORADO' };
    if (antes.estado === 'CONCLUIDO' || depois.estado !== 'CONCLUIDO') return { resultado: 'IGNORADO' };
    const { id: desafioId, uid } = event.params;
    const desafio = await lerDoc(`desafios/${desafioId}`);
    return notificacoes.notificar({
      uid,
      tipo: C.TIPO.DESAFIO_CONCLUIDO,
      chave: desafioId, // a conclusão é definitiva: um aviso por desafio
      dados: { titulo: desafio?.titulo ?? 'desafio', pontos: depois.pontosCreditados ?? 0, desafioId },
    });
  }

  /** utilizadores/{uid}/conquistas/{id} criada (atribuída pelo servidor). */
  async function aoCriarConquista(event) {
    const c = dadosDe(event);
    if (!c) return { resultado: 'IGNORADO' };
    const { uid, cid } = event.params;
    return notificacoes.notificar({
      uid,
      tipo: C.TIPO.CONQUISTA_NOVA,
      chave: cid,
      dados: { titulo: c.titulo },
    });
  }

  // --------------------------------------------------------------- actividades
  /**
   * actividades/{id}: o servidor (Fase 4) validou-a como SINALIZADA - avisa o dono com o motivo - ou, depois de uma
   * revisão, passou de SINALIZADA a VALIDA - avisa que foi aprovada.
   */
  async function aoAlterarActividade(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois || depois.eliminada === true || !depois.utilizadorId) return { resultado: 'IGNORADO' };
    if (antes.estadoValidacao === depois.estadoValidacao) return { resultado: 'IGNORADO' };
    const id = event.params.id;
    const versao = emMs(depois.validadaEm) ?? 0;

    if (depois.estadoValidacao === 'SINALIZADA') {
      return notificacoes.notificar({
        uid: depois.utilizadorId,
        tipo: C.TIPO.ACTIVIDADE_SINALIZADA,
        chave: `${id}.${versao}`,
        dados: { titulo: depois.titulo, motivos: depois.motivosValidacao, actividadeId: id },
      });
    }
    if (antes.estadoValidacao === 'SINALIZADA' && depois.estadoValidacao === 'VALIDA') {
      return notificacoes.notificar({
        uid: depois.utilizadorId,
        tipo: C.TIPO.ACTIVIDADE_APROVADA,
        chave: `${id}.${versao}`,
        dados: { titulo: depois.titulo, actividadeId: id },
      });
    }
    return { resultado: 'IGNORADO' };
  }

  // ------------------------------------------------------------- Fase 9: Matanga e eventos
  const chaveCurta = texto => {
    let h = 7;
    for (const c of String(texto ?? '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h.toString(36);
  };

  /** matangas/{id}/pedidos/{uid} criado: CONVITE avisa o convidado; PEDIDO avisa o dono e os administradores. */
  async function aoCriarPedidoMatanga(event) {
    const p = dadosDe(event);
    const { id: matangaId, uid } = event.params;
    if (!p) return { resultado: 'IGNORADO' };
    const m = await lerDoc(`matangas/${matangaId}`);
    if (!m || m.estado !== 'ACTIVA') return { resultado: 'IGNORADO' };
    const versao = emMs(p.criadoEm) ?? 0;
    if (p.tipo === 'CONVITE') {
      if (p.porUid && (await haBloqueio(uid, p.porUid))) return { resultado: 'BLOQUEADO' };
      return notificacoes.notificar({
        uid, tipo: C.TIPO.CONVITE_MATANGA, chave: `${matangaId}.${versao}`,
        dados: { nome: p.porNome, matangaNome: m.nome, matangaId }, origemUid: p.porUid ?? null,
      });
    }
    const gestores = await db.collection(`matangas/${matangaId}/kamones`).where('papel', 'in', ['DONO', 'ADMIN']).limit(20).get();
    const contagem = await notificacoes.notificarVarios(gestores.docs.map(d => d.id).filter(g => g !== uid), gestor => notificacoes.notificar({
      uid: gestor, tipo: C.TIPO.PEDIDO_ENTRADA_MATANGA, chave: `${matangaId}.${uid}.${versao}`,
      dados: { nome: p.nome, matangaNome: m.nome, matangaId }, origemUid: uid, origemAvatarUrl: p.avatarUrl ?? null,
    }));
    return { resultado: 'PROCESSADO', contagem };
  }

  /** matangas/{id}/kamones/{uid} criado por um pedido aceite: avisa quem pediu. */
  async function aoCriarKamone(event) {
    const k = dadosDe(event);
    if (!k || k.entrouPor !== 'PEDIDO_ACEITE') return { resultado: 'IGNORADO' };
    const { id: matangaId, uid } = event.params;
    const m = await lerDoc(`matangas/${matangaId}`);
    if (!m) return { resultado: 'IGNORADO' };
    return notificacoes.notificar({
      uid, tipo: C.TIPO.PEDIDO_MATANGA_ACEITE, chave: `${matangaId}.${emMs(k.desde) ?? 0}`,
      dados: { matangaNome: m.nome, matangaId }, origemUid: m.donoId ?? null,
    });
  }

  /** Todos os inscritos de um evento (por páginas), menos o organizador. */
  async function uidsInscritos(eventoId, estados = null) {
    const uids = [];
    let ultimo = null;
    for (;;) {
      const base = db.collection(`eventos/${eventoId}/inscritos`).orderBy('inscritoEm', 'asc');
      const pagina = await (ultimo ? base.startAfter(ultimo) : base).limit(400).get();
      pagina.docs.forEach(d => {
        const i = d.data();
        if (i.organizador !== true && (!estados || estados.includes(i.estado))) uids.push(d.id);
      });
      if (pagina.docs.length < 400) break;
      ultimo = pagina.docs[pagina.docs.length - 1];
    }
    return uids;
  }

  /** Quem, entre os inscritos (menos o organizador), já pagou a inscrição (eventos pagos). */
  async function uidsPagos(eventoId) {
    const pagos = new Set();
    const q = await db.collection(`eventos/${eventoId}/inscritos`).where('pago', '==', true).get();
    q.docs.forEach(d => { if (d.data().organizador !== true) pagos.add(d.id); });
    return pagos;
  }

  /** eventos/{id}: cancelado avisa os inscritos; mudança de data ou local avisa os confirmados. */
  async function aoAlterarEvento(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois) return { resultado: 'IGNORADO' };
    const eventoId = event.params.id;
    if (antes.estado !== 'CANCELADO' && depois.estado === 'CANCELADO') {
      const uids = await uidsInscritos(eventoId);
      const pagos = Number(depois.preco) > 0 ? await uidsPagos(eventoId) : new Set();
      const contagem = await notificacoes.notificarVarios(uids, uid => notificacoes.notificar({
        uid, tipo: C.TIPO.EVENTO_CANCELADO, chave: eventoId,
        dados: { titulo: depois.titulo, motivo: depois.motivoCancelamento, eventoId, reembolso: pagos.has(uid) }, origemUid: depois.organizadorId ?? null,
      }));
      return { resultado: 'PROCESSADO', destinatarios: uids.length, contagem };
    }
    if (depois.estado !== 'ACTIVO' || antes.estado !== 'ACTIVO') return { resultado: 'IGNORADO' };
    if (emMs(antes.data) === emMs(depois.data) && antes.local === depois.local) return { resultado: 'IGNORADO' };
    const quando = C.quandoEmLuanda(emMs(depois.data));
    const uids = await uidsInscritos(eventoId, ['CONFIRMADA']);
    const contagem = await notificacoes.notificarVarios(uids, uid => notificacoes.notificar({
      uid, tipo: C.TIPO.EVENTO_ALTERADO, chave: `${eventoId}.${emMs(depois.data)}.${chaveCurta(depois.local)}`,
      dados: { titulo: depois.titulo, quando, local: depois.local, eventoId }, origemUid: depois.organizadorId ?? null,
    }));
    return { resultado: 'PROCESSADO', destinatarios: uids.length, contagem };
  }

  /** eventos/{id}/inscritos/{uid}: inscrição aprovada pelo organizador; presença confirmada (com os pontos creditados). */
  async function aoActualizarInscrito(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois) return { resultado: 'IGNORADO' };
    const { id: eventoId, uid } = event.params;
    const evento = await lerDoc(`eventos/${eventoId}`);
    if (!evento) return { resultado: 'IGNORADO' };
    if (antes.estado === 'PENDENTE' && depois.estado === 'CONFIRMADA') {
      return notificacoes.notificar({
        uid, tipo: C.TIPO.INSCRICAO_EVENTO_ACEITE, chave: eventoId, dados: { titulo: evento.titulo, eventoId }, origemUid: evento.organizadorId ?? null,
      });
    }
    if (antes.presente !== true && depois.presente === true && depois.organizador !== true) {
      return notificacoes.notificar({
        uid, tipo: C.TIPO.PRESENCA_EVENTO, chave: eventoId, dados: { titulo: evento.titulo, pontos: depois.pontosCreditados ?? 0, eventoId },
      });
    }
    return { resultado: 'IGNORADO' };
  }

  /**
   * Lembretes (agendado, de 15 em 15 min): 24 h e 1 h antes. Idempotente por inscrito (`{evento}.{janela}`);
   * o evento só fica marcado como avisado quando TODOS foram tratados - se falhar a meio, a próxima passagem continua.
   */
  async function enviarLembretesEventos() {
    if (!eventos) return { eventos: 0, enviados: 0 };
    const lista = await eventos.eventosParaLembrar();
    let enviados = 0;
    for (const { id, ev, janela } of lista) {
      const quando = C.quandoEmLuanda(emMs(ev.data));
      for await (const grupo of eventos.inscritosConfirmados(id)) {
        const uids = grupo.filter(u => u !== ev.organizadorId);
        const contagem = await notificacoes.notificarVarios(uids, uid => notificacoes.notificar({
          uid, tipo: C.TIPO.EVENTO_LEMBRETE, chave: `${id}.${janela}`,
          dados: { titulo: ev.titulo, quando, local: ev.local, janela, eventoId: id },
        }));
        enviados += contagem.ENVIADA ?? 0;
      }
      await eventos.marcarLembrete(id, janela);
    }
    if (enviados) log.info?.(`[notificacoes] ${enviados} lembrete(s) de eventos enviado(s)`);
    return { eventos: lista.length, enviados };
  }

  // ------------------------------------------------------------- Fase 10: Fezada
  const diaDeAngola = ms => new Date(ms + 3600 * 1000).toISOString().slice(0, 10);

  /**
   * utilizadores/{uid}: o saldo SUBIU (actividade, desafio, evento...) e ultrapassou o custo de recompensas que antes não dava:
   * «novo benefício desbloqueado». Avisa de UMA recompensa (a mais cara que passou a caber; as outras entram em «e mais N») e,
   * no máximo, uma vez por dia e por pessoa (chave = dia): quem sobe de nível todos os dias não recebe uma notificação por cada limiar.
   * Só entra o que se pode mesmo resgatar agora (activa, dentro do prazo, com stock e parceiro activo).
   */
  async function aoActualizarSaldo(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois || depois.desactivada === true) return { resultado: 'IGNORADO' };
    const de = antes.saldoPontos ?? 0;
    const para = depois.saldoPontos ?? 0;
    if (!(para > de)) return { resultado: 'IGNORADO' };

    const candidatas = await db.collection('recompensas')
      .where('estado', '==', 'ACTIVO').where('pontosNecessarios', '>', de).where('pontosNecessarios', '<=', para)
      .orderBy('pontosNecessarios', 'desc').limit(20).get();
    if (!candidatas.docs.length) return { resultado: 'SEM_RECOMPENSAS' };

    const instante = agora();
    const parceiros = new Map();
    const disponiveis = [];
    for (const s of candidatas.docs) {
      const r = s.data();
      if (!parceiros.has(r.parceiroId)) parceiros.set(r.parceiroId, await lerDoc(`parceiros/${r.parceiroId}`));
      const p = parceiros.get(r.parceiroId);
      const validaAte = emMs(r.validaAte);
      if (!p || p.estado !== 'ACTIVO' || (validaAte != null && validaAte <= instante) || (r.stock != null && r.stock <= 0)) continue;
      disponiveis.push({ id: s.id, titulo: r.titulo, parceiroNome: p.nome });
    }
    if (!disponiveis.length) return { resultado: 'SEM_RECOMPENSAS' };

    const [melhor, ...outras] = disponiveis;
    return notificacoes.notificar({
      uid: event.params.uid,
      tipo: C.TIPO.BENEFICIO_DESBLOQUEADO,
      chave: diaDeAngola(instante),
      dados: { titulo: melhor.titulo, parceiroNome: melhor.parceiroNome, recompensaId: melhor.id, outros: outras.length },
      utilizador: depois,
    });
  }

  /** resgates/{id}: ACTIVO -> UTILIZADO | EXPIRADO | CANCELADO (pela equipa; o utilizador que cancela já sabe). */
  async function aoActualizarResgate(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois || antes.estado !== 'ACTIVO' || depois.estado === 'ACTIVO' || !depois.utilizadorId) return { resultado: 'IGNORADO' };
    const base = { uid: depois.utilizadorId, chave: event.params.id };
    const dados = { titulo: depois.titulo, parceiroNome: depois.parceiro?.nome ?? null, resgateId: event.params.id };
    if (depois.estado === 'UTILIZADO') return notificacoes.notificar({ ...base, tipo: C.TIPO.RESGATE_UTILIZADO, dados });
    if (depois.estado === 'EXPIRADO') return notificacoes.notificar({ ...base, tipo: C.TIPO.RESGATE_EXPIRADO, dados });
    if (depois.estado === 'CANCELADO' && depois.canceladoPor === 'ADMIN') {
      return notificacoes.notificar({ ...base, tipo: C.TIPO.RESGATE_CANCELADO, dados: { ...dados, pontos: depois.pontos, motivo: depois.motivoCancelamento } });
    }
    return { resultado: 'IGNORADO' };
  }

  /** Agendado (diário): avisa quem tem resgates a expirar nos próximos dias. Uma vez por resgate (`avisoExpiraEm`). */
  async function enviarAvisosExpiracao() {
    if (!fezada) return { avisados: 0 };
    const lista = await fezada.resgatesAExpirar();
    let avisados = 0;
    for (const r of lista) {
      const res = await notificacoes.notificar({
        uid: r.utilizadorId, tipo: C.TIPO.RESGATE_A_EXPIRAR, chave: r.id,
        dados: { titulo: r.titulo, quando: C.quandoEmLuanda(emMs(r.validoAte)), resgateId: r.id },
      });
      // Mesmo desligado (DESLIGADA) fica marcado: não se volta a tentar todos os dias.
      await fezada.marcarAvisoExpiracao(r.id);
      if (res.resultado === 'ENVIADA') avisados += 1;
    }
    if (avisados) log.info?.(`[notificacoes] ${avisados} aviso(s) de resgate a expirar`);
    return { resgates: lista.length, avisados };
  }

  // ----------------------------------------------------------------- pagamentos (Fase 11)
  /**
   * pagamentos/{id}: PENDENTE -> PAGO | RECUSADO | EXPIRADO; comprovativo rejeitado; reembolso concluído/recusado.
   * A chave inclui o estado: cada transição avisa uma vez (os gatilhos repetem-se e o aviso não duplica).
   * Cancelado pelo próprio utilizador não avisa (ele sabe). Um pagamento tardio (PAGO depois de expirar) também avisa «confirmado».
   */
  async function aoActualizarPagamento(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois || !depois.utilizadorId) return { resultado: 'IGNORADO' };
    const uid = depois.utilizadorId;
    const id = event.params.id;
    const dados = { titulo: depois.titulo, valor: depois.valor, pagamentoId: id, origem: depois.origem?.tipo ?? null };
    if (antes.estado !== depois.estado) {
      // Evento pago cancelado: a referência que ainda estava por pagar é cancelada pelo sistema (com motivo). Quem só tinha a vaga
      // reservada recebe o mesmo aviso «Evento cancelado» (a chave é o evento: quem já o recebeu pelo evento não o recebe outra vez).
      if (depois.estado === 'CANCELADO' && depois.origem?.tipo === 'EVENTO' && /^O evento foi cancelado/.test(depois.motivo ?? '') && depois.origem?.meta?.eventoId) {
        return notificacoes.notificar({
          uid, tipo: C.TIPO.EVENTO_CANCELADO, chave: depois.origem.meta.eventoId,
          dados: { titulo: depois.origem.meta.eventoTitulo ?? depois.titulo, motivo: null, eventoId: depois.origem.meta.eventoId, reembolso: false },
        });
      }
      if (depois.estado === 'PAGO') return notificacoes.notificar({ uid, tipo: C.TIPO.PAGAMENTO_CONFIRMADO, chave: `${id}.PAGO`, dados });
      if (depois.estado === 'RECUSADO') return notificacoes.notificar({ uid, tipo: C.TIPO.PAGAMENTO_RECUSADO, chave: `${id}.RECUSADO`, dados: { ...dados, motivo: depois.comprovativo?.estado === 'REJEITADO' ? depois.comprovativo.motivo : depois.motivo } });
      if (depois.estado === 'EXPIRADO') return notificacoes.notificar({ uid, tipo: C.TIPO.PAGAMENTO_EXPIRADO, chave: `${id}.EXPIRADO`, dados });
      return { resultado: 'IGNORADO' };
    }
    if (depois.estado === 'PENDENTE' && depois.comprovativo?.estado === 'REJEITADO' && antes.comprovativo?.estado !== 'REJEITADO') {
      return notificacoes.notificar({ uid, tipo: C.TIPO.COMPROVATIVO_REJEITADO, chave: `${id}.COMPROVATIVO.${depois.comprovativo.tentativas ?? 1}`, dados: { ...dados, motivo: depois.comprovativo.motivo } });
    }
    const r0 = antes.reembolso?.estado;
    const r1 = depois.reembolso?.estado;
    if (r1 !== r0 && r1 === 'CONCLUIDO') return notificacoes.notificar({ uid, tipo: C.TIPO.REEMBOLSO_CONCLUIDO, chave: `${id}.REEMBOLSO`, dados });
    if (r1 !== r0 && r1 === 'REJEITADO') return notificacoes.notificar({ uid, tipo: C.TIPO.REEMBOLSO_REJEITADO, chave: `${id}.REEMBOLSO_RECUSADO`, dados: { ...dados, motivo: depois.reembolso.motivoDecisao } });
    return { resultado: 'IGNORADO' };
  }

  // ----------------------------------------------------------------- repasse (Fase 13)
  /** repasses/{eventoId}: POR_LIQUIDAR -> LIQUIDADO. Avisa o organizador (uma vez por evento). */
  async function aoActualizarRepasse(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois || antes.estado === 'LIQUIDADO' || depois.estado !== 'LIQUIDADO' || !depois.organizadorId) return { resultado: 'IGNORADO' };
    const eventoId = event.params.id;
    return notificacoes.notificar({
      uid: depois.organizadorId, tipo: C.TIPO.REPASSE_LIQUIDADO, chave: eventoId,
      dados: { titulo: depois.eventoTitulo, valor: depois.liquido, eventoId },
    });
  }

  // ----------------------------------------------------------------- convites (Fase 14)
  /** indicacoes/{convidadoId}: passou a RECOMPENSADA. Avisa os dois (uma vez cada: a chave é o convidado). */
  async function aoActualizarIndicacao(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois || antes.estado === 'RECOMPENSADA' || depois.estado !== 'RECOMPENSADA') return { resultado: 'IGNORADO' };
    const convidadoId = event.params.id;
    const resultados = [];
    if (depois.convidanteId && depois.pontosConvidante > 0) {
      resultados.push(await notificacoes.notificar({
        uid: depois.convidanteId, tipo: C.TIPO.CONVITE_RECOMPENSADO, chave: convidadoId, dados: { nome: depois.convidadoNome, pontos: depois.pontosConvidante },
      }));
    }
    if (depois.pontosConvidado > 0) {
      resultados.push(await notificacoes.notificar({
        uid: convidadoId, tipo: C.TIPO.CONVITE_BONUS, chave: convidadoId, dados: { nome: depois.convidanteNome, pontos: depois.pontosConvidado },
      }));
    }
    return { resultado: 'NOTIFICADO', resultados };
  }

  // ----------------------------------------------------------------- subscrição (Fase 12)
  /**
   * utilizadores/{uid}/subscricao/{id}: ACTIVA -> EXPIRADA (o job marcou-a) ou -> CANCELADA pela equipa. Cada período avisa uma vez
   * (a chave é o `fim`/`canceladaEm`). O reembolso que cancela não avisa aqui: já tem o seu aviso (REEMBOLSO_CONCLUIDO).
   */
  async function aoActualizarSubscricao(event) {
    const [antes, depois] = antesDepois(event);
    if (!antes || !depois || antes.estado !== 'ACTIVA' || depois.estado === 'ACTIVA') return { resultado: 'IGNORADO' };
    const uid = event.params.uid;
    const dados = { planoNome: depois.planoNome };
    if (depois.estado === 'EXPIRADA') {
      return notificacoes.notificar({ uid, tipo: C.TIPO.SUBSCRICAO_EXPIRADA, chave: String(emMs(depois.fim) ?? 'x'), dados });
    }
    if (depois.estado === 'CANCELADA' && depois.motivoFim === 'EQUIPA') {
      return notificacoes.notificar({ uid, tipo: C.TIPO.SUBSCRICAO_CANCELADA, chave: String(emMs(depois.canceladaEm) ?? 'x'), dados });
    }
    return { resultado: 'IGNORADO' };
  }

  /**
   * Agendado (diário): lembrete de renovação a quem tem a subscrição a ≤ 3 dias do fim. Uma vez por período: a chave da notificação
   * é o `fim` (idempotente) e `lembreteFim` na subscrição evita reprocessar todos os dias. Mesmo desligada/sem utilizador fica marcado.
   */
  async function enviarAvisosRenovacao() {
    if (!subscricoes) return { avisados: 0 };
    const lista = await subscricoes.paraAvisar();
    let avisados = 0;
    for (const s of lista) {
      const res = await notificacoes.notificar({
        uid: s.uid, tipo: C.TIPO.SUBSCRICAO_A_EXPIRAR, chave: String(s.fimMs),
        dados: { planoNome: s.planoNome, fim: C.dataEmLuanda(s.fimMs), dias: s.dias },
      });
      await subscricoes.marcarAviso(s.uid, s.fimMs);
      if (res.resultado === 'ENVIADA') avisados += 1;
    }
    if (avisados) log.info?.(`[notificacoes] ${avisados} lembrete(s) de renovação da subscrição`);
    return { subscricoes: lista.length, avisados };
  }

  // --------------------------------------------------------------- dispositivos
  /** Um token pertence a um só dispositivo (ver servico.reivindicarToken). */
  async function aoGravarDispositivo(event) {
    const [antes, depois] = antesDepois(event);
    const token = depois?.fcmToken;
    if (!depois || typeof token !== 'string' || !token || antes?.fcmToken === token) return { resultado: 'IGNORADO' };
    const r = await notificacoes.reivindicarToken(event.params.uid, event.params.id, token);
    if (r.limpos) log.info?.(`[notificacoes] token reivindicado por ${event.params.uid}: ${r.limpos} documento(s) limpo(s)`);
    return { resultado: 'PROCESSADO', ...r };
  }

  async function limparTokensInactivos() {
    const r = await notificacoes.limparTokensInactivos();
    if (r.limpos) log.info?.(`[notificacoes] ${r.limpos} token(s) inactivo(s) retirado(s)`);
    return r;
  }

  async function aoEliminarUtilizador(event) {
    const r = await notificacoes.apagarDoUtilizador(event.params.uid);
    log.info?.(`[notificacoes] conta ${event.params.uid} eliminada: ${r.apagadas} notificação(ões) apagada(s)`);
    return r;
  }

  return {
    aoPedidoAmizadeEscrito, aoCriarAmizade, aoCriarPublicacao, aoCriarReaccao, aoCriarComentario,
    aoActualizarParticipacao, aoCriarConquista, aoAlterarActividade,
    aoCriarPedidoMatanga, aoCriarKamone, aoAlterarEvento, aoActualizarInscrito, enviarLembretesEventos,
    aoActualizarSaldo, aoActualizarResgate, enviarAvisosExpiracao,
    aoActualizarPagamento,
    aoActualizarIndicacao,
    aoActualizarRepasse,
    aoActualizarSubscricao, enviarAvisosRenovacao,
    aoGravarDispositivo, limparTokensInactivos, aoEliminarUtilizador,
  };
}

module.exports = { criarGatilhos };
