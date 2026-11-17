'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');
const { ErroFornecedor } = require('./fornecedores/comum');

/**
 * Motor de pagamentos (Fase 11). Tudo o que muda dinheiro, estados ou o que o pagamento dá (subscrição, evento) passa AQUI,
 * nunca pelo cliente: as regras do Firestore negam qualquer escrita em `pagamentos`.
 *
 * GARANTIAS
 *  - PREÇO NO SERVIDOR: `criar` só recebe a origem (ex.: o plano), o método e o telefone. O valor vem de `origens[...].resolver`.
 *    Qualquer `valor`/`preco` enviado pela app é ignorado (nem sequer é lido).
 *  - IDEMPOTENTE: o id é `{uid}-{pedidoId}`; repetir o pedido (rede instável) devolve o mesmo pagamento e retoma o que faltar.
 *  - WEBHOOK IDEMPOTENTE: cada evento do fornecedor fica registado em `pagamentosEventos/{sha256}` NA MESMA transacção que o efeito.
 *    O mesmo evento repetido (ou dois em simultâneo) não duplica nada. Mesmo sem id de evento (consulta, reconciliação), a transição
 *    PENDENTE -> PAGO só acontece uma vez, por isso a origem (ex.: dias de subscrição) nunca se aplica duas vezes.
 *  - VALOR CONFERIDO: um PAGO cujo valor ou moeda não bate com o do pagamento NÃO confirma nada: fica marcado «a rever».
 *  - PAGAMENTO TARDIO: se o fornecedor confirma um pagamento que já expirou/foi cancelado, o dinheiro entrou: aceita-se (PAGO, `tardio`)
 *    e, se a origem já não se pode aplicar, fica «a rever» para a equipa reembolsar — ou, se a origem o pedir (`reembolsar: true`,
 *    ex.: evento cancelado ou cheio), o reembolso é pedido sozinho (Fase 13).
 *  - TRANSFERÊNCIA: sem fornecedor. O cliente envia o comprovativo (Storage + número da operação) e a equipa aprova (conferindo o valor)
 *    ou rejeita no back-office; rejeitar 3 vezes recusa o pagamento.
 *  - REEMBOLSO: manual (a equipa devolve o dinheiro por transferência e regista a referência); o motor desfaz o que o pagamento deu.
 *
 * Dependências injectadas: db, obterFornecedor() (pode lançar «não configurado»), origens, config() {banco,titular,iban},
 * armazenamento {verificar(caminho), urlDownload(caminho), apagarPrefixo(prefixo)}, agora, log.
 */
const E = M.ESTADO;
const erro = (codigo, mensagem) => new HttpsError(codigo, mensagem);
const refPagamento = (db, id) => db.doc(`pagamentos/${id}`);
const refEvento = (db, eventoId) => db.doc(`pagamentosEventos/${M.idEvento(eventoId)}`);
const refDia = (db, uid, dia) => db.doc(`utilizadores/${uid}/pagamentosDia/${dia}`);

const FICHEIRO_COMPROVATIVO = /^comprovativo_[0-9]{10,16}\.(jpg|jpeg|png|webp|pdf)$/;
const caminhoComprovativo = (id, ficheiro) => `comprovativos/${id}/${ficheiro}`;

const texto = (v, nome, { min = 0, max = 200, obrigatorio = false } = {}) => {
  if (v == null || v === '') {
    if (obrigatorio) throw erro('invalid-argument', `${nome}: obrigatório.`);
    return null;
  }
  if (typeof v !== 'string') throw erro('invalid-argument', `${nome}: tem de ser texto.`);
  const t = v.trim().replace(/\s+/g, ' ');
  if (t.length < min) throw erro('invalid-argument', `${nome}: mínimo ${min} caracteres.`);
  if (t.length > max) throw erro('invalid-argument', `${nome}: máximo ${max} caracteres.`);
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(t)) throw erro('invalid-argument', `${nome}: caracteres inválidos.`);
  return t;
};

function criarServicoPagamentos({
  db, obterFornecedor, origens, config = () => ({}), armazenamento = null, agora = Date.now, log = console,
  // Só Multicaixa Express e referência são aceites para NOVOS pagamentos. A transferência fica só para ler/gerir o histórico
  // (comprovativos pendentes, reembolsos); `true` só nos testes que exercitam esse histórico.
  aceitaTransferencia = false,
}) {
  const origemDe = tipo => {
    const o = origens[tipo];
    if (!o) throw erro('invalid-argument', 'origem: inválida.');
    return o;
  };

  // ===================================================================================== criar
  /**
   * @returns {{resultado:'CRIADO'|'EXISTENTE', pagamentoId:string, estado:string}}
   */
  async function criar(uid, { origem, origemId, metodo, telefone, pedidoId } = {}) {
    M.exigirId(uid, 'uid');
    if (!M.pedidoValido(pedidoId)) throw erro('invalid-argument', 'pedidoId: inválido (8 a 40 letras, números, - ou _).');
    if (!M.METODOS.includes(metodo)) throw erro('invalid-argument', 'metodo: inválido.');
    const origemSvc = origemDe(origem);
    M.exigirId(origemId, 'origemId');
    const tel = metodo === M.METODO.EXPRESS ? M.normalizarTelefone(telefone) : null;
    if (metodo === M.METODO.EXPRESS && !M.telefoneValido(tel)) throw erro('invalid-argument', 'Indica um número de telemóvel angolano com 9 dígitos.');
    const id = M.idPagamento(uid, pedidoId);

    // Repetição do mesmo pedido: devolve o pagamento (e retoma a criação no fornecedor se tinha ficado a meio).
    const anterior = await refPagamento(db, id).get();
    if (anterior.exists) {
      const a = anterior.data();
      if (a.utilizadorId !== uid || a.origem?.tipo !== origem || a.origem?.id !== origemId || a.metodo !== metodo) {
        throw erro('invalid-argument', 'pedidoId: já foi usado noutro pedido.');
      }
      const estado = await completar(id);
      return { resultado: 'EXISTENTE', pagamentoId: id, estado };
    }

    // Falhar cedo, sem deixar nada criado, se o método não está disponível.
    const cfg = config() ?? {};
    if (metodo === M.METODO.TRANSFERENCIA) {
      if (!aceitaTransferencia) throw erro('failed-precondition', 'A transferência bancária já não é aceite. Usa Multicaixa Express ou pagamento por referência.');
      if (!cfg.iban || !cfg.banco || !cfg.titular) throw erro('failed-precondition', 'A transferência bancária não está disponível neste momento.');
    } else {
      obterFornecedor(); // lança «não disponível» se o fornecedor não está configurado
    }

    const preco = await origemSvc.resolver({ db, uid, origemId, metodo, agoraMs: agora() });
    if (!Number.isInteger(preco?.valor) || preco.valor < 1) throw erro('failed-precondition', 'Este item não tem um preço válido.');

    const criado = await db.runTransaction(async t => {
      const instante = agora();
      const dia = M.diaDeAngola(instante);
      if ((await t.get(refPagamento(db, id))).exists) return false; // corrida com um pedido igual
      const diaSnap = await t.get(refDia(db, uid, dia));
      // Origens com reserva (eventos pagos): leem o que precisam AQUI, antes de qualquer escrita.
      const ctxOrigem = origemSvc.lerParaCriar ? await origemSvc.lerParaCriar(t, { uid, origemId }) : null;
      const pendentes = await t.get(db.collection('pagamentos').where('utilizadorId', '==', uid).where('estado', '==', E.PENDENTE).limit(M.LIMITES.MAX_PENDENTES + 1));
      const vivos = pendentes.docs.map(d => d.data()).filter(p => !M.expiradoPorPrazo(p, instante));
      if (vivos.some(p => p.origem?.tipo === origem && p.origem?.id === origemId)) {
        throw erro('failed-precondition', 'Já tens um pagamento por concluir para isto. Continua-o ou cancela-o primeiro.');
      }
      if (vivos.length >= M.LIMITES.MAX_PENDENTES) throw erro('resource-exhausted', 'Tens demasiados pagamentos por concluir. Conclui ou cancela alguns.');
      const criadosHoje = diaSnap.exists ? diaSnap.data().criados ?? 0 : 0;
      if (criadosHoje >= M.LIMITES.MAX_CRIADOS_POR_DIA) throw erro('resource-exhausted', 'Atingiste o limite de pagamentos por dia. Tenta amanhã.');

      const pagamento = {
        utilizadorId: uid,
        origem: { tipo: origem, id: origemId, meta: preco.meta ?? {} },
        titulo: preco.titulo,
        descricao: preco.descricao ?? preco.titulo,
        valor: preco.valor,
        moeda: 'AOA',
        metodo,
        estado: E.PENDENTE,
        criadoEm: new Date(instante),
        actualizadoEm: new Date(instante),
        // A origem pode encurtar o prazo do método (ex.: um evento que começa em breve), nunca alargá-lo.
        expiraEm: new Date(Number.isFinite(preco.prazoMaxMs) ? Math.min(M.validadeDoMetodo(metodo, instante), instante + preco.prazoMaxMs) : M.validadeDoMetodo(metodo, instante)),
        pagoEm: null,
        motivo: null,
        telefone: tel,
        referencia: null,
        transferencia: metodo === M.METODO.TRANSFERENCIA
          ? { banco: cfg.banco, titular: cfg.titular, iban: cfg.iban, descricao: M.descricaoTransferencia(id), valor: preco.valor }
          : null,
        comprovativo: null,
        reembolso: null,
        fornecedor: null,
        referenciaFornecedor: null,
        requerRevisao: false,
        revisao: null,
        tardio: false,
        origemAplicada: false,
        pedidoId,
      };
      // A reserva (ex.: a vaga do evento) e o pagamento nascem juntos: ou existem os dois, ou nenhum.
      origemSvc.aplicarCriado?.(t, ctxOrigem, { id, ...pagamento }, { instanteMs: instante, uid });
      t.create(refPagamento(db, id), pagamento);
      t.set(refDia(db, uid, dia), { dia, criados: criadosHoje + 1 });
      return true;
    });

    const estado = await completar(id);
    return { resultado: criado ? 'CRIADO' : 'EXISTENTE', pagamentoId: id, estado };
  }

  /** Cria o pedido no fornecedor (Express/Referência) se ainda não existe. Repetível: o fornecedor recebe o mesmo `pagamentoId`. */
  async function completar(id) {
    const snap = await refPagamento(db, id).get();
    if (!snap.exists) throw erro('not-found', 'Pagamento não encontrado.');
    const p = { id, ...snap.data() };
    if (p.estado !== E.PENDENTE || p.metodo === M.METODO.TRANSFERENCIA || p.referenciaFornecedor) return p.estado;

    const f = obterFornecedor();
    const base = { pagamentoId: id, valor: p.valor, moeda: p.moeda, expiraEmMs: M.emMs(p.expiraEm), descricao: p.descricao };
    let resposta;
    try {
      resposta = p.metodo === M.METODO.EXPRESS
        ? await f.criarExpress({ ...base, telefone: p.telefone })
        : await f.criarReferencia(base);
    } catch (e) {
      if (e instanceof ErroFornecedor && e.definitivo) {
        log.warn?.(`[pagamentos] ${id}: o fornecedor recusou o pedido: ${e.message}`);
        await aplicarResultado(id, { estado: E.RECUSADO, motivo: 'O pedido de pagamento foi recusado. Verifica os dados e tenta de novo.' }, { fonte: 'CRIACAO' });
        throw erro('failed-precondition', 'Não foi possível criar o pagamento. Verifica os dados e tenta de novo.');
      }
      log.error?.(`[pagamentos] ${id}: fornecedor indisponível: ${e.message}`);
      throw erro('unavailable', 'O serviço de pagamentos não está a responder. Tenta de novo dentro de instantes.');
    }

    return db.runTransaction(async t => {
      const actual = await t.get(refPagamento(db, id));
      const a = actual.data();
      if (a.estado !== E.PENDENTE || a.referenciaFornecedor) return a.estado; // outra chamada ou o webhook chegaram primeiro
      t.update(refPagamento(db, id), {
        fornecedor: f.nome,
        referenciaFornecedor: resposta.referenciaFornecedor,
        referencia: p.metodo === M.METODO.REFERENCIA
          ? { entidade: resposta.entidade, numero: resposta.numero, valor: p.valor, validoAte: a.expiraEm }
          : null,
        actualizadoEm: new Date(agora()),
      });
      return a.estado;
    });
  }

  // ===================================================================================== aplicar resultado (o coração)
  /**
   * Aplica o que o fornecedor (webhook, consulta) ou o tempo (expiração) diz sobre um pagamento. Uma transacção:
   * regista o evento (idempotência), muda o estado e aplica a origem.
   * @param {{estado:string, valor?:number|null, moeda?:string, motivo?:string|null}} res
   * @param {{eventoId?:string|null, fonte:string, soSeExpirado?:boolean}} opcoes
   */
  async function aplicarResultado(id, res, { eventoId = null, fonte, soSeExpirado = false } = {}) {
    return db.runTransaction(async t => {
      const instante = agora();
      const evRef = eventoId ? refEvento(db, eventoId) : null;
      if (evRef && (await t.get(evRef)).exists) return { resultado: 'DUPLICADO', estado: null };
      const snap = await t.get(refPagamento(db, id));
      const registar = resultado => { if (evRef) t.create(evRef, { pagamentoId: id, estado: res.estado, valor: res.valor ?? null, resultado, fonte, recebidoEm: new Date(instante) }); };
      if (!snap.exists) {
        registar('DESCONHECIDO');
        return { resultado: 'DESCONHECIDO', estado: null };
      }
      const p = { id, ...snap.data() };
      const ref = refPagamento(db, id);
      const ignorar = resultado => { registar(resultado); return { resultado, estado: p.estado }; };

      if (res.estado === E.PENDENTE) return ignorar('PENDENTE');

      if (res.estado === E.PAGO) {
        if (p.estado === E.PAGO) return ignorar('JA_PAGO');
        if ((res.valor != null && res.valor !== p.valor) || (res.moeda && res.moeda !== p.moeda)) {
          // Dinheiro que não bate com o que se pediu: não se confirma nada; a equipa decide (reembolsar, pedir o resto...).
          t.update(ref, {
            requerRevisao: true,
            revisao: { motivo: 'VALOR_DIFERENTE', detalhe: `O fornecedor confirmou ${res.valor} ${res.moeda ?? ''}`.trim() + `, esperado ${p.valor} ${p.moeda}.`, em: new Date(instante) },
            actualizadoEm: new Date(instante),
          });
          registar('VALOR_DIFERENTE');
          return { resultado: 'VALOR_DIFERENTE', estado: p.estado };
        }
        if (!M.transicaoPermitida(p.estado, E.PAGO, { confirmadoPeloFornecedor: true })) return ignorar('IGNORADO');
        const tardio = p.estado !== E.PENDENTE;
        const ctx = await origemDe(p.origem.tipo).lerParaAplicar(t, p);
        escreverPago(t, p, ctx, { instante, tardio });
        registar(tardio ? 'PAGO_TARDIO' : 'PAGO');
        return { resultado: tardio ? 'PAGO_TARDIO' : 'PAGO', estado: E.PAGO };
      }

      // RECUSADO / EXPIRADO / CANCELADO: só se estava por pagar (e, na expiração, só se mesmo passou o prazo e não está em análise).
      if (p.estado !== E.PENDENTE || !M.transicaoPermitida(p.estado, res.estado)) return ignorar('IGNORADO');
      if (res.estado === E.EXPIRADO && (M.emAnalise(p) || (soSeExpirado && !M.expiradoPorPrazo(p, instante)))) return ignorar('IGNORADO');
      const origem = origemDe(p.origem.tipo);
      const ctxFim = origem.aplicarFinal ? await origem.lerParaAplicar(t, p) : null; // leituras antes das escritas
      const mudancas = { estado: res.estado, motivo: res.motivo ?? null, actualizadoEm: new Date(instante) };
      mudancas[{ [E.RECUSADO]: 'recusadoEm', [E.EXPIRADO]: 'expiradoEm', [E.CANCELADO]: 'canceladoEm' }[res.estado]] = new Date(instante);
      t.update(ref, mudancas);
      registar(res.estado);
      // O pagamento morreu sem ser pago: a origem devolve a reserva (ex.: a vaga volta ao stock) NA MESMA transacção.
      origem.aplicarFinal?.(t, ctxFim, p, res.estado, { instanteMs: instante });
      return { resultado: res.estado, estado: res.estado };
    });
  }

  /** Escreve PAGO e aplica a origem. Só dentro de uma transacção em que `ctx` foi lido antes de qualquer escrita. */
  function escreverPago(t, p, ctx, { instante, tardio = false, extra = {} }) {
    const aplicado = origemDe(p.origem.tipo).aplicarPago(t, ctx, p, { instanteMs: instante, tardio });
    const mudancas = {
      estado: E.PAGO, pagoEm: new Date(instante), motivo: null, tardio, origemAplicada: aplicado.aplicado === true, actualizadoEm: new Date(instante), ...extra,
    };
    if (!aplicado.aplicado && aplicado.reembolsar === true && !p.reembolso) {
      // O dinheiro entrou mas não há nada para «entregar» (ex.: evento cancelado ou cheio): pede-se logo o reembolso, que a equipa
      // só tem de executar. Não fica «a rever»: a fila de reembolsos já o mostra.
      mudancas.reembolso = { estado: M.REEMBOLSO.SOLICITADO, motivo: aplicado.motivo ?? 'Não foi possível aplicar o pagamento.', valor: p.valor, pedidoEm: new Date(instante), pedidoPor: 'SISTEMA' };
      mudancas.revisao = { motivo: 'ORIGEM_NAO_APLICADA', detalhe: aplicado.motivo ?? 'A origem do pagamento já não se pode aplicar.', em: new Date(instante) };
    } else if (!aplicado.aplicado) {
      mudancas.requerRevisao = true;
      mudancas.revisao = { motivo: 'ORIGEM_NAO_APLICADA', detalhe: aplicado.motivo ?? 'A origem do pagamento já não se pode aplicar.', em: new Date(instante) };
    } else if (tardio) {
      mudancas.requerRevisao = true;
      mudancas.revisao = { motivo: 'PAGAMENTO_TARDIO', detalhe: 'O pagamento chegou depois de expirar ou ser cancelado. A origem foi aplicada: confirma que está certo.', em: new Date(instante) };
    }
    t.update(refPagamento(db, p.id), mudancas);
  }

  // ===================================================================================== webhook
  /**
   * Processa um webhook do fornecedor. Não lança: devolve o código HTTP e o resultado, para o handler responder.
   *  401 assinatura inválida · 400 corpo ilegível · 200 processado (também duplicado/desconhecido: o fornecedor não deve insistir).
   */
  async function processarWebhook({ corpoCru, cabecalhos }) {
    let f;
    try {
      f = obterFornecedor();
    } catch {
      return { http: 503, resultado: 'NAO_CONFIGURADO' };
    }
    if (!f.assinaturaValida(corpoCru, cabecalhos)) {
      log.warn?.('[pagamentos] webhook com assinatura inválida');
      return { http: 401, resultado: 'ASSINATURA_INVALIDA' };
    }
    const ev = f.lerEvento(corpoCru);
    if (!ev) return { http: 400, resultado: 'CORPO_INVALIDO' };

    let id = ev.pagamentoId;
    if (!id && ev.referenciaFornecedor) {
      const r = await db.collection('pagamentos').where('referenciaFornecedor', '==', ev.referenciaFornecedor).limit(1).get();
      id = r.docs[0]?.id ?? null;
    }
    if (!id || !M.idSimples(id)) {
      log.warn?.(`[pagamentos] webhook de um pagamento desconhecido (evento ${ev.eventoId})`);
      return { http: 200, resultado: 'DESCONHECIDO' };
    }
    const r = await aplicarResultado(id, ev, { eventoId: ev.eventoId, fonte: 'WEBHOOK' });
    return { http: 200, ...r };
  }

  // ===================================================================================== consultar / expirar / reconciliar
  /**
   * Põe um pagamento por pagar em dia: pergunta ao fornecedor (se há pedido lá) e, se passou o prazo e continua por pagar, expira-o.
   * Nunca expira sem antes perguntar ao fornecedor (o webhook pode ter-se perdido).
   */
  async function reconciliarUm(id) {
    const snap = await refPagamento(db, id).get();
    if (!snap.exists) return { resultado: 'DESCONHECIDO' };
    const p = { id, ...snap.data() };
    if (p.estado !== E.PENDENTE) return { resultado: 'SEM_ACCAO', estado: p.estado };
    const instante = agora();
    const vencido = M.expiradoPorPrazo(p, instante);

    let f = null;
    try {
      f = obterFornecedor();
    } catch {
      f = null;
    }
    if (f && p.metodo !== M.METODO.TRANSFERENCIA && p.referenciaFornecedor) {
      try {
        const res = await f.consultar({ referenciaFornecedor: p.referenciaFornecedor, pagamento: p });
        const r = await aplicarResultado(id, res, { fonte: 'CONSULTA' });
        if (r.estado !== E.PENDENTE) return r;
      } catch (e) {
        log.warn?.(`[pagamentos] ${id}: consulta ao fornecedor falhou: ${e.message}`);
        if (!vencido) return { resultado: 'FORNECEDOR_INDISPONIVEL', estado: p.estado };
      }
    }
    if (vencido) {
      const r = await aplicarResultado(id, { estado: E.EXPIRADO, motivo: 'Passou o prazo para pagar. Não foi cobrado nada.' }, { fonte: 'EXPIRACAO', soSeExpirado: true });
      if (r.estado === E.EXPIRADO && f && p.referenciaFornecedor) await f.cancelar({ referenciaFornecedor: p.referenciaFornecedor });
      return r;
    }
    // Nunca chegou a existir no fornecedor (a criação falhou a meio e a app não voltou a tentar): cancela-se.
    if (p.metodo !== M.METODO.TRANSFERENCIA && !p.referenciaFornecedor && instante - (M.emMs(p.criadoEm) ?? instante) > M.LIMITES.SEM_FORNECEDOR_APOS_MS) {
      return aplicarResultado(id, { estado: E.CANCELADO, motivo: 'O pedido não chegou ao fornecedor de pagamentos. Não foi cobrado nada.' }, { fonte: 'RECONCILIACAO' });
    }
    return { resultado: 'PENDENTE', estado: E.PENDENTE };
  }

  /** O botão «já paguei / verificar» da app: consulta já, mas no máximo uma vez a cada poucos segundos. */
  async function verificar(uid, pagamentoId) {
    M.exigirId(pagamentoId, 'pagamentoId');
    const ref = refPagamento(db, pagamentoId);
    const snap = await ref.get();
    if (!snap.exists || snap.data().utilizadorId !== uid) throw erro('not-found', 'Pagamento não encontrado.');
    const p = snap.data();
    if (p.estado !== E.PENDENTE) return { resultado: 'SEM_ACCAO', estado: p.estado };
    const ultima = M.emMs(p.ultimaConsultaEm);
    if (ultima != null && agora() - ultima < M.LIMITES.INTERVALO_VERIFICACAO_MS) return { resultado: 'AGUARDE', estado: p.estado };
    await ref.update({ ultimaConsultaEm: new Date(agora()) });
    return reconciliarUm(pagamentoId);
  }

  async function percorrer(consulta, accao) {
    const r = await consulta.limit(M.LIMITES.LOTE).get();
    const resumo = { encontrados: r.docs.length, alterados: 0, falhas: 0 };
    for (const d of r.docs) {
      try {
        const res = await accao(d.id);
        if (res?.estado && res.estado !== E.PENDENTE) resumo.alterados += 1;
      } catch (e) {
        resumo.falhas += 1;
        log.error?.(`[pagamentos] ${d.id}: ${e.message}`);
      }
    }
    return resumo;
  }

  /** Agendado: expira o que passou do prazo (depois de perguntar ao fornecedor). */
  async function expirar() {
    return percorrer(db.collection('pagamentos').where('estado', '==', E.PENDENTE).where('expiraEm', '<=', new Date(agora())), reconciliarUm);
  }

  /** Agendado: confere com o fornecedor os pendentes que o webhook ainda não resolveu (webhook perdido ou atrasado). */
  async function reconciliar() {
    return percorrer(db.collection('pagamentos').where('estado', '==', E.PENDENTE).where('criadoEm', '<=', new Date(agora() - M.LIMITES.RECONCILIAR_APOS_MS)), reconciliarUm);
  }

  // ===================================================================================== cancelar
  async function cancelar(uid, pagamentoId) {
    M.exigirId(pagamentoId, 'pagamentoId');
    const r = await db.runTransaction(async t => {
      const snap = await t.get(refPagamento(db, pagamentoId));
      if (!snap.exists || snap.data().utilizadorId !== uid) throw erro('not-found', 'Pagamento não encontrado.');
      const p = { id: pagamentoId, ...snap.data() };
      if (p.estado === E.CANCELADO) return { resultado: 'JA_CANCELADO', p };
      if (p.estado !== E.PENDENTE) throw erro('failed-precondition', 'Este pagamento já não pode ser cancelado.');
      if (M.emAnalise(p)) throw erro('failed-precondition', 'Este pagamento está em validação. Aguarda a decisão da equipa.');
      const instante = agora();
      const origem = origemDe(p.origem.tipo);
      const ctxFim = origem.aplicarFinal ? await origem.lerParaAplicar(t, p) : null;
      t.update(refPagamento(db, pagamentoId), { estado: E.CANCELADO, canceladoEm: new Date(instante), motivo: null, actualizadoEm: new Date(instante) });
      origem.aplicarFinal?.(t, ctxFim, p, E.CANCELADO, { instanteMs: instante }); // a vaga volta ao stock
      return { resultado: 'CANCELADO', p };
    });
    if (r.resultado === 'CANCELADO' && r.p.referenciaFornecedor) {
      try {
        await obterFornecedor().cancelar({ referenciaFornecedor: r.p.referenciaFornecedor });
      } catch {
        // melhor esforço
      }
    }
    return { resultado: r.resultado, estado: E.CANCELADO };
  }

  // ===================================================================================== transferência: comprovativo
  async function enviarComprovativo(uid, { pagamentoId, numeroOperacao, ordenante, ficheiro } = {}) {
    M.exigirId(pagamentoId, 'pagamentoId');
    const operacao = texto(numeroOperacao, 'numeroOperacao', { min: 4, max: 40, obrigatorio: true });
    const nome = texto(ordenante, 'ordenante', { max: 80 });
    if (typeof ficheiro !== 'string' || !FICHEIRO_COMPROVATIVO.test(ficheiro)) throw erro('invalid-argument', 'ficheiro: nome inválido.');
    const caminho = caminhoComprovativo(pagamentoId, ficheiro);

    const antes = await refPagamento(db, pagamentoId).get();
    if (!antes.exists || antes.data().utilizadorId !== uid) throw erro('not-found', 'Pagamento não encontrado.');
    const ant = antes.data();
    if (ant.metodo !== M.METODO.TRANSFERENCIA) throw erro('failed-precondition', 'Este pagamento não é uma transferência.');
    if (M.emAnalise(ant) && ant.comprovativo.ficheiro === ficheiro) return { resultado: 'JA_ENVIADO', estado: ant.estado };

    // O ficheiro tem de existir no Storage (as regras só deixam o dono criá-lo) e ser do tipo/tamanho esperados.
    const info = armazenamento ? await armazenamento.verificar(caminho) : null;
    if (!info?.existe) throw erro('failed-precondition', 'O comprovativo não foi recebido. Volta a enviá-lo.');
    if (!M.TIPOS_COMPROVATIVO.includes(info.contentType) || !(info.size > 0) || info.size > M.LIMITES.COMPROVATIVO_MAX_BYTES) {
      throw erro('failed-precondition', 'O comprovativo tem de ser uma imagem (JPEG, PNG ou WebP) ou um PDF até 5 MB.');
    }

    return db.runTransaction(async t => {
      const snap = await t.get(refPagamento(db, pagamentoId));
      const p = { id: pagamentoId, ...snap.data() };
      const instante = agora();
      if (M.emAnalise(p)) return { resultado: p.comprovativo.ficheiro === ficheiro ? 'JA_ENVIADO' : 'EM_ANALISE', estado: p.estado };
      if (p.estado !== E.PENDENTE) throw erro('failed-precondition', 'Este pagamento já não aceita comprovativos.');
      if (M.expiradoPorPrazo(p, instante)) throw erro('failed-precondition', 'O prazo deste pagamento terminou. Cria um novo.');
      const tentativas = (p.comprovativo?.tentativas ?? 0) + 1;
      if (tentativas > M.LIMITES.MAX_COMPROVATIVOS) throw erro('resource-exhausted', 'Já enviaste o número máximo de comprovativos. Fala com o suporte.');
      t.update(refPagamento(db, pagamentoId), {
        comprovativo: {
          estado: M.COMPROVATIVO.EM_ANALISE, numeroOperacao: operacao, ordenante: nome, ficheiro, caminho, contentType: info.contentType, tamanho: info.size,
          enviadoEm: new Date(instante), tentativas, revistoPor: null, revistoEm: null, motivo: null,
        },
        actualizadoEm: new Date(instante),
      });
      return { resultado: 'ENVIADO', estado: E.PENDENTE };
    });
  }

  /** Back-office: aprovar (conferindo o valor) ou rejeitar um comprovativo. `ator` = { uid, email }. */
  async function revisarComprovativo(ator, { pagamentoId, decisao, motivo, valorRecebido } = {}) {
    M.exigirId(pagamentoId, 'pagamentoId');
    if (!['APROVAR', 'REJEITAR'].includes(decisao)) throw erro('invalid-argument', 'decisao: tem de ser APROVAR ou REJEITAR.');
    const explicacao = texto(motivo, 'motivo', { min: decisao === 'REJEITAR' ? 5 : 0, max: M.LIMITES.MOTIVO_MAX, obrigatorio: decisao === 'REJEITAR' });
    return db.runTransaction(async t => {
      const snap = await t.get(refPagamento(db, pagamentoId));
      if (!snap.exists) throw erro('not-found', 'Pagamento não encontrado.');
      const p = { id: pagamentoId, ...snap.data() };
      if (p.metodo !== M.METODO.TRANSFERENCIA) throw erro('failed-precondition', 'Só as transferências têm comprovativo.');
      if (!M.emAnalise(p)) {
        if (decisao === 'APROVAR' && p.estado === E.PAGO) return { resultado: 'JA_PAGO', estado: p.estado };
        throw erro('failed-precondition', 'Este comprovativo já foi decidido (ou ainda não foi enviado).');
      }
      const instante = agora();
      const revisto = { revistoPor: { uid: ator.uid, email: ator.email ?? null }, revistoEm: new Date(instante) };

      if (decisao === 'APROVAR') {
        if (!Number.isFinite(Number(valorRecebido)) || Number(valorRecebido) !== p.valor) {
          throw erro('invalid-argument', `O valor recebido (${valorRecebido ?? '—'}) tem de ser igual ao valor do pagamento (${p.valor} Kz). Se não for, rejeita o comprovativo e explica ao cliente.`);
        }
        const ctx = await origemDe(p.origem.tipo).lerParaAplicar(t, p);
        escreverPago(t, p, ctx, { instante, extra: { comprovativo: { ...p.comprovativo, estado: M.COMPROVATIVO.APROVADO, ...revisto, motivo: explicacao } } });
        return { resultado: 'APROVADO', estado: E.PAGO };
      }

      const esgotou = (p.comprovativo.tentativas ?? 1) >= M.LIMITES.MAX_COMPROVATIVOS;
      const comprovativo = { ...p.comprovativo, estado: M.COMPROVATIVO.REJEITADO, ...revisto, motivo: explicacao };
      if (esgotou) {
        const origem = origemDe(p.origem.tipo);
        const ctxFim = origem.aplicarFinal ? await origem.lerParaAplicar(t, p) : null;
        t.update(refPagamento(db, pagamentoId), {
          comprovativo, estado: E.RECUSADO, recusadoEm: new Date(instante), motivo: `Comprovativo rejeitado: ${explicacao}`, actualizadoEm: new Date(instante),
        });
        origem.aplicarFinal?.(t, ctxFim, p, E.RECUSADO, { instanteMs: instante });
        return { resultado: 'REJEITADO', estado: E.RECUSADO };
      }
      // Dá ao cliente tempo para enviar outro: o prazo nunca fica menor do que a graça.
      const expiraEm = Math.max(M.emMs(p.expiraEm) ?? 0, instante + M.LIMITES.GRACA_REJEICAO_MS);
      t.update(refPagamento(db, pagamentoId), { comprovativo, expiraEm: new Date(expiraEm), actualizadoEm: new Date(instante) });
      return { resultado: 'REJEITADO', estado: E.PENDENTE };
    });
  }

  async function urlComprovativo(pagamentoId) {
    M.exigirId(pagamentoId, 'pagamentoId');
    const snap = await refPagamento(db, pagamentoId).get();
    const caminho = snap.exists ? snap.data().comprovativo?.caminho : null;
    if (!caminho) throw erro('not-found', 'Este pagamento não tem comprovativo.');
    if (!armazenamento) throw erro('failed-precondition', 'Armazenamento indisponível.');
    return { url: await armazenamento.urlDownload(caminho), contentType: snap.data().comprovativo.contentType ?? null };
  }

  // ===================================================================================== reembolsos
  /** O utilizador pede reembolso (política: ≤ 7 dias após pagar). Só regista o pedido; quem devolve o dinheiro é a equipa. */
  async function pedirReembolso(uid, { pagamentoId, motivo } = {}) {
    M.exigirId(pagamentoId, 'pagamentoId');
    const m = texto(motivo, 'motivo', { min: 5, max: M.LIMITES.MOTIVO_MAX, obrigatorio: true });
    return db.runTransaction(async t => {
      const snap = await t.get(refPagamento(db, pagamentoId));
      if (!snap.exists || snap.data().utilizadorId !== uid) throw erro('not-found', 'Pagamento não encontrado.');
      const p = { id: pagamentoId, ...snap.data() };
      const instante = agora();
      const impedimento = M.motivoSemReembolso(p, instante);
      if (impedimento) throw erro('failed-precondition', impedimento);
      // Cada origem pode ter a sua política (eventos: só até 24 h antes do início).
      const origem = origemDe(p.origem.tipo);
      if (origem.impedimentoReembolso) {
        const impedimentoOrigem = origem.impedimentoReembolso(await origem.lerParaAplicar(t, p), p, instante);
        if (impedimentoOrigem) throw erro('failed-precondition', impedimentoOrigem);
      }
      t.update(refPagamento(db, pagamentoId), {
        reembolso: { estado: M.REEMBOLSO.SOLICITADO, motivo: m, valor: p.valor, pedidoEm: new Date(instante), pedidoPor: 'UTILIZADOR' },
        actualizadoEm: new Date(instante),
      });
      return { resultado: 'SOLICITADO' };
    });
  }

  /**
   * Back-office: concluir o reembolso (a equipa já devolveu o dinheiro por transferência: regista a referência) ou rejeitar o pedido.
   * Reembolso TOTAL: o motor desfaz o que o pagamento deu (ex.: tira os dias da subscrição). Sem pedido prévio, a equipa também o pode iniciar.
   */
  async function decidirReembolso(ator, { pagamentoId, decisao, motivo, referenciaBancaria } = {}) {
    M.exigirId(pagamentoId, 'pagamentoId');
    if (!['CONCLUIR', 'REJEITAR'].includes(decisao)) throw erro('invalid-argument', 'decisao: tem de ser CONCLUIR ou REJEITAR.');
    const explicacao = texto(motivo, 'motivo', { min: 5, max: M.LIMITES.MOTIVO_MAX, obrigatorio: true });
    const referencia = decisao === 'CONCLUIR' ? texto(referenciaBancaria, 'referenciaBancaria', { min: 4, max: 60, obrigatorio: true }) : null;
    return db.runTransaction(async t => {
      const snap = await t.get(refPagamento(db, pagamentoId));
      if (!snap.exists) throw erro('not-found', 'Pagamento não encontrado.');
      const p = { id: pagamentoId, ...snap.data() };
      if (p.estado !== E.PAGO) throw erro('failed-precondition', 'Só se reembolsam pagamentos confirmados.');
      const r = p.reembolso;
      if (r?.estado === M.REEMBOLSO.CONCLUIDO) {
        if (decisao === 'CONCLUIR') return { resultado: 'JA_REEMBOLSADO' };
        throw erro('failed-precondition', 'Este pagamento já foi reembolsado.');
      }
      const instante = agora();
      const feito = { revistoPor: { uid: ator.uid, email: ator.email ?? null }, decididoEm: new Date(instante), motivoDecisao: explicacao };
      if (decisao === 'REJEITAR') {
        if (r?.estado !== M.REEMBOLSO.SOLICITADO) throw erro('failed-precondition', 'Não há nenhum pedido de reembolso para rejeitar.');
        t.update(refPagamento(db, pagamentoId), { reembolso: { ...r, estado: M.REEMBOLSO.REJEITADO, ...feito }, actualizadoEm: new Date(instante) });
        return { resultado: 'REJEITADO' };
      }
      const ctx = await origemDe(p.origem.tipo).lerParaAplicar(t, p);
      origemDe(p.origem.tipo).aplicarReembolso(t, ctx, p, { instanteMs: instante });
      t.update(refPagamento(db, pagamentoId), {
        reembolso: {
          motivo: explicacao, pedidoEm: new Date(instante), pedidoPor: 'EQUIPA', ...r, estado: M.REEMBOLSO.CONCLUIDO, valor: p.valor, referenciaBancaria: referencia, ...feito,
        },
        actualizadoEm: new Date(instante),
      });
      return { resultado: 'REEMBOLSADO' };
    });
  }

  // ===================================================================================== acções do sistema (Fase 13)
  /**
   * O sistema cancela um pagamento por pagar (ex.: o evento foi cancelado). Uma transferência com comprovativo em análise NÃO se
   * cancela: o dinheiro pode já ter saído do cliente; a equipa decide e, se aprovar, o motor pede o reembolso sozinho.
   */
  async function cancelarPorSistema(pagamentoId, motivo) {
    M.exigirId(pagamentoId, 'pagamentoId');
    const snap = await refPagamento(db, pagamentoId).get();
    if (!snap.exists) return { resultado: 'DESCONHECIDO' };
    const p = { id: pagamentoId, ...snap.data() };
    if (p.estado !== E.PENDENTE) return { resultado: 'SEM_ACCAO', estado: p.estado };
    if (M.emAnalise(p)) return { resultado: 'EM_ANALISE', estado: p.estado };
    const r = await aplicarResultado(pagamentoId, { estado: E.CANCELADO, motivo: texto(motivo, 'motivo', { max: M.LIMITES.MOTIVO_MAX }) }, { fonte: 'SISTEMA' });
    if (r.estado === E.CANCELADO && p.referenciaFornecedor) {
      try {
        await obterFornecedor().cancelar({ referenciaFornecedor: p.referenciaFornecedor });
      } catch {
        // melhor esforço: o fornecedor também deixa a referência expirar
      }
    }
    return { resultado: r.resultado === 'CANCELADO' ? 'CANCELADO' : r.resultado, estado: r.estado };
  }

  /** O sistema pede o reembolso de um pagamento PAGO (evento cancelado, pessoa removida...). Idempotente. A equipa devolve o dinheiro. */
  async function pedirReembolsoPorSistema(pagamentoId, motivo) {
    M.exigirId(pagamentoId, 'pagamentoId');
    const m = texto(motivo, 'motivo', { min: 5, max: M.LIMITES.MOTIVO_MAX, obrigatorio: true });
    return db.runTransaction(async t => {
      const snap = await t.get(refPagamento(db, pagamentoId));
      if (!snap.exists) return { resultado: 'DESCONHECIDO' };
      const p = snap.data();
      if (p.estado !== E.PAGO) return { resultado: 'SEM_ACCAO', estado: p.estado };
      if (p.reembolso) return { resultado: 'JA_TEM', reembolso: p.reembolso.estado };
      const instante = agora();
      t.update(refPagamento(db, pagamentoId), {
        reembolso: { estado: M.REEMBOLSO.SOLICITADO, motivo: m, valor: p.valor, pedidoEm: new Date(instante), pedidoPor: 'SISTEMA' },
        actualizadoEm: new Date(instante),
      });
      return { resultado: 'SOLICITADO' };
    });
  }

  /** Dá por tratado um pagamento «a rever» (valor diferente, tardio, origem não aplicada). */
  async function marcarRevisto(ator, { pagamentoId, nota } = {}) {
    M.exigirId(pagamentoId, 'pagamentoId');
    const n = texto(nota, 'nota', { min: 5, max: M.LIMITES.MOTIVO_MAX, obrigatorio: true });
    return db.runTransaction(async t => {
      const snap = await t.get(refPagamento(db, pagamentoId));
      if (!snap.exists) throw erro('not-found', 'Pagamento não encontrado.');
      const p = snap.data();
      if (p.requerRevisao !== true) return { resultado: 'JA_REVISTO' };
      const instante = agora();
      t.update(refPagamento(db, pagamentoId), {
        requerRevisao: false,
        revisao: { ...(p.revisao ?? {}), resolvidoPor: { uid: ator.uid, email: ator.email ?? null }, resolvidoEm: new Date(instante), nota: n },
        actualizadoEm: new Date(instante),
      });
      return { resultado: 'REVISTO' };
    });
  }

  /** Back-office: força a consulta ao fornecedor (sem o limite do utilizador). */
  async function reconciliarPagamento(pagamentoId) {
    M.exigirId(pagamentoId, 'pagamentoId');
    return reconciliarUm(pagamentoId);
  }

  // ===================================================================================== conta eliminada
  /**
   * Os pagamentos são registo contabilístico: guardam-se. Mas retira-se o que é dado pessoal que já não é preciso (telefone, ordenante,
   * ficheiros dos comprovativos) e cancelam-se os que estavam por pagar. A política de retenção final é a D11 (Fase 15).
   */
  async function anonimizarDoUtilizador(uid) {
    M.exigirId(uid, 'uid');
    const r = await db.collection('pagamentos').where('utilizadorId', '==', uid).get();
    let anonimizados = 0;
    for (const d of r.docs) {
      const p = d.data();
      if (p.estado === E.PENDENTE) await aplicarResultado(d.id, { estado: E.CANCELADO, motivo: 'Conta eliminada.' }, { fonte: 'CONTA_ELIMINADA' });
      if (armazenamento?.apagarPrefixo) await armazenamento.apagarPrefixo(`comprovativos/${d.id}/`);
      await d.ref.update({
        telefone: null,
        comprovativo: p.comprovativo ? { ...p.comprovativo, ordenante: null, ficheiro: null, caminho: null } : null,
        anonimizado: true,
      });
      anonimizados += 1;
    }
    return { anonimizados };
  }

  return {
    criar, completar, cancelar, verificar, expirar, reconciliar, reconciliarUm, aplicarResultado, processarWebhook,
    enviarComprovativo, revisarComprovativo, urlComprovativo,
    pedirReembolso, decidirReembolso, marcarRevisto, reconciliarPagamento, anonimizarDoUtilizador, cancelarPorSistema, pedirReembolsoPorSistema,
  };
}

module.exports = { criarServicoPagamentos, FICHEIRO_COMPROVATIVO, caminhoComprovativo };
