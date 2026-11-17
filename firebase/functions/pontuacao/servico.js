'use strict';
const { reconstruirPercurso } = require('./geo');
const { MOTIVO_FRAUDE, avaliarActividade } = require('./fraude');
const { TIPO_TRANSACCAO, normalizarRegras, calcularPontos } = require('./regras');
const { diaDe, calcularSequencia } = require('./consistencia');

/**
 * Serviço de pontos, níveis e anti-fraude (Fase 4).
 *
 * É AQUI, e só aqui, que um ponto nasce. O telemóvel envia a actividade (percurso bruto
 * incluído) e o servidor: repete a verificação anti-fraude, marca a actividade
 * VALIDA/SINALIZADA e só então escreve no livro de pontos.
 *
 *   utilizadores/{uid}                         saldoPontos, totalActividades, distanciaTotalKm,
 *                                              diasConsistentesSeguidos, ultimoDiaActividade
 *   utilizadores/{uid}/transaccoes/{id}        LIVRO de pontos - só se acrescenta, nunca se altera
 *                                              (`seq`: ordem única e crescente por utilizador)
 *   utilizadores/{uid}/diasActivos/{AAAA-MM-DD} auxiliar: nº de actividades válidas e pontos do dia
 *                                              (sequência de dias, bónus diário e tecto diário)
 *   actividades/{id}                           estadoValidacao, motivosValidacao, pontosGanhos,
 *                                              distanciaValidadaKm, credito{...} (o que foi pago)
 *
 * GARANTIAS
 *  - Idempotente: tudo corre numa transacção que lê o estado da actividade; os ids do livro são
 *    determinísticos (`{actividade}.{ciclo}.{tipo}`) e criam-se com `create` (falha se já existir).
 *    Reprocessar 5 vezes - em série ou ao mesmo tempo - paga uma só.
 *  - O livro é imutável: corrigir é acrescentar um ESTORNO (e, se for caso disso, um novo crédito).
 *  - saldoPontos == soma do livro (ver `auditarSaldo`).
 *  - O NÍVEL depende dos quilómetros VÁLIDOS acumulados (`distanciaTotalKm`), nunca do saldo:
 *    gastar pontos (Fase 10) não faz ninguém descer de nível.
 *
 * DEPENDÊNCIAS INJECTADAS (para testar sem Firebase):
 *   db                 Firestore (ou um fake): doc(), collection(), runTransaction()
 *   agora              () => ms
 *   resolverPatrocinio async ({ uid, actividade }) => boolean | { patrocinada, parceiroId, parceiroNome }
 *                      (Fase 10: parceiros com patrocínio activo - ver fezada/patrocinio.js). Quando devolve o
 *                      parceiro, o nome fica na descrição do bónus e o `parceiroId` no `credito` da actividade.
 */

const ESTADO = { PENDENTE: 'PENDENTE', VALIDA: 'VALIDA', SINALIZADA: 'SINALIZADA' };
const MAX_DIAS_LIDOS = 400; // sequência máxima que se consegue medir
const JANELA_CONSULTA_MS = 48 * 3600 * 1000; // duração máxima de uma actividade (regras)
const MAX_OUTRAS = 200;

// Motivo acrescentado quando um administrador rejeita à mão (a app tem o texto - AvisoFraude).
const MOTIVO_REVISAO_ADMIN = 'revisao_administrador';

// Tipos de movimento que outras fases podem registar através de `registarMovimento`.
const MOVIMENTOS_PERMITIDOS = {
  [TIPO_TRANSACCAO.BONUS_META_DESAFIO]: { sinal: 1, contador: 'desafiosConcluidos' },
  [TIPO_TRANSACCAO.BONUS_PARTICIPACAO_EVENTO]: { sinal: 1 },
  [TIPO_TRANSACCAO.BONUS_CONVITE]: { sinal: 1 },
  [TIPO_TRANSACCAO.BONUS_CONVIDADO]: { sinal: 1 },
  [TIPO_TRANSACCAO.AJUSTE_ADMIN]: { sinal: 0 },
  [TIPO_TRANSACCAO.GASTO_RECOMPENSA]: { sinal: -1 },
  [TIPO_TRANSACCAO.ESTORNO_RESGATE]: { sinal: 1 },
};

const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return null;
};
const arredondar3 = n => Math.round(n * 1000) / 1000;

/** `resolverPatrocinio` pode devolver um boolean (Fase 4) ou o parceiro patrocinador (Fase 10). */
function normalizarPatrocinio(v) {
  if (v && typeof v === 'object') {
    return { patrocinada: v.patrocinada === true, parceiroId: v.parceiroId ?? null, parceiroNome: v.parceiroNome ?? null };
  }
  return { patrocinada: v === true, parceiroId: null, parceiroNome: null };
}

const refUtilizador = (db, uid) => db.doc(`utilizadores/${uid}`);
const refTransaccao = (db, uid, id) => db.doc(`utilizadores/${uid}/transaccoes/${id}`);
const refDia = (db, uid, dia) => db.doc(`utilizadores/${uid}/diasActivos/${dia}`);
const colDias = (db, uid) => db.collection(`utilizadores/${uid}/diasActivos`);

function criarServico({ db, agora = Date.now, resolverPatrocinio = async () => false, log = console }) {
  // ------------------------------------------------------------------ leitura
  async function lerRegras() {
    const snap = await db.doc('configuracao/regrasPontuacao').get();
    const { regras, avisos } = normalizarRegras(snap.exists ? snap.data() : null);
    if (avisos.length) log.warn?.('[pontos] configuracao/regrasPontuacao com valores inválidos:', avisos.join('; '));
    return regras;
  }

  const lerActividade = (id, d) => ({
    id,
    uid: d.utilizadorId,
    tipo: d.tipo,
    titulo: d.titulo ?? 'Actividade',
    inicioMs: emMs(d.inicio),
    fimMs: emMs(d.fim),
    duracaoSeg: d.duracaoSeg,
    distanciaKm: d.distanciaKm ?? 0,
    contadoresGps: d.contadoresGps ?? null,
    percursoReduzido: !!d.percursoReduzido,
    numSegmentos: d.resumoPercurso?.numSegmentos ?? null,
    numPontos: d.resumoPercurso?.numPontos ?? null,
    criadoMs: emMs(d.criadoEm),
  });

  async function lerPercurso(a) {
    const snap = await db.collection(`actividades/${a.id}/segmentos`).orderBy('n').get();
    return reconstruirPercurso(snap.docs.map(s => s.data()), a.numSegmentos, a.numPontos);
  }

  /** Actividades do mesmo utilizador que chegaram ao servidor ANTES desta (e não foram eliminadas). */
  async function lerAnteriores(a) {
    const snap = await db
      .collection('actividades')
      .where('utilizadorId', '==', a.uid)
      .where('eliminada', '==', false)
      .where('inicio', '>=', new Date(a.inicioMs - JANELA_CONSULTA_MS))
      .where('inicio', '<=', new Date(a.fimMs))
      .orderBy('inicio', 'desc')
      .limit(MAX_OUTRAS)
      .get();
    const meuCriado = a.criadoMs ?? agora();
    return snap.docs
      .filter(s => s.id !== a.id)
      .map(s => lerActividade(s.id, s.data()))
      .filter(o => {
        const c = o.criadoMs ?? 0;
        return c < meuCriado || (c === meuCriado && o.id < a.id);
      })
      .map(o => ({
        id: o.id,
        tipo: o.tipo,
        inicioMs: o.inicioMs,
        fimMs: o.fimMs,
        distanciaKm: o.distanciaKm,
        duracaoMin: Math.max(1, Math.round(o.duracaoSeg / 60)),
      }));
  }

  // ----------------------------------------------- estado em memória (dentro da transacção)
  async function lerEstado(t, uid, utilizador) {
    const snap = await t.get(colDias(db, uid).orderBy('dia', 'desc').limit(MAX_DIAS_LIDOS));
    const dias = new Map();
    snap.docs.forEach(s => {
      const d = s.data();
      dias.set(s.id, { dia: s.id, n: d.n ?? 0, pontos: d.pontos ?? 0, km: d.km ?? 0 });
    });
    return {
      saldo: utilizador.saldoPontos ?? 0,
      seq: utilizador.seqLivro ?? 0,
      total: utilizador.totalActividades ?? 0,
      km: utilizador.distanciaTotalKm ?? 0,
      dias,
      tocados: new Set(),
      escritas: [],
      ordem: 0,
      alterouUtilizador: false,
    };
  }

  const dia = (estado, d) => {
    if (!estado.dias.has(d)) estado.dias.set(d, { dia: d, n: 0, pontos: 0, km: 0 });
    estado.tocados.add(d);
    return estado.dias.get(d);
  };

  // `criadoEm` cresce 1 ms por movimento da mesma transacção: a ordenação do extracto fica estável.
  const instanteDoMovimento = estado => new Date(agora() + estado.ordem++);

  function acrescentarMovimento(estado, uid, id, { tipo, pontos, descricao, actividadeId = null, ciclo = null, ocorreuMs = null, versaoRegras = null }) {
    estado.saldo += pontos;
    estado.seq += 1;
    estado.alterouUtilizador = true;
    estado.escritas.push({
      op: 'create',
      ref: refTransaccao(db, uid, id),
      dados: {
        tipo,
        pontos,
        saldoApos: estado.saldo,
        seq: estado.seq, // ordem do extracto (única e crescente por utilizador)
        descricao,
        actividadeId,
        ciclo,
        versaoRegras,
        ocorreuEm: new Date(ocorreuMs ?? agora()),
        criadoEm: instanteDoMovimento(estado),
      },
    });
  }

  /** Desfaz, no livro e nos contadores, o crédito de um ciclo (acrescenta um ESTORNO). */
  function reverter(estado, uid, a, credito, motivoTexto) {
    if (credito.pontos !== 0) {
      acrescentarMovimento(estado, uid, `${a.id}.${credito.ciclo}.${TIPO_TRANSACCAO.ESTORNO}`, {
        tipo: TIPO_TRANSACCAO.ESTORNO,
        pontos: -credito.pontos,
        descricao: `Estorno: ${a.titulo} (${motivoTexto})`,
        actividadeId: a.id,
        ciclo: credito.ciclo,
        ocorreuMs: a.fimMs,
      });
    }
    estado.alterouUtilizador = true;
    const d = dia(estado, credito.dia);
    if (credito.valida) {
      estado.total = Math.max(0, estado.total - 1);
      estado.km = Math.max(0, arredondar3(estado.km - credito.distanciaKm));
      d.n = Math.max(0, d.n - 1);
      d.km = Math.max(0, arredondar3(d.km - credito.distanciaKm));
    }
    d.pontos = Math.max(0, d.pontos - credito.pontos);
  }

  /** Credita uma actividade segundo a decisão. Devolve o `credito` a gravar (ou null se nada se pagou). */
  function creditar(estado, uid, a, decisao, regras, ciclo, patrocinio) {
    const patrocinada = patrocinio.patrocinada;
    const d = dia(estado, diaDe(a.fimMs));
    const primeiraDoDia = d.n === 0;
    let sequencia = 0;
    if (decisao.valida) {
      const diasComActividade = [...estado.dias.values()].filter(x => x.n > 0).map(x => x.dia);
      sequencia = calcularSequencia([...diasComActividade, d.dia]).sequencia;
    }

    const calculo = calcularPontos({
      tipo: a.tipo,
      distanciaKm: decisao.distanciaKm,
      duracaoMin: decisao.duracaoMin,
      valida: decisao.valida,
      diasConsistentesSeguidos: sequencia,
      primeiraDoDia,
      patrocinada,
      pontosJaHoje: d.pontos,
      regras,
    });

    const descricoes = {
      [TIPO_TRANSACCAO.GANHO_ACTIVIDADE]: decisao.valida ? a.titulo : `${a.titulo} (só pelo tempo)`,
      [TIPO_TRANSACCAO.BONUS_STREAK]: `Bónus de ${sequencia} dias seguidos`,
      [TIPO_TRANSACCAO.BONUS_ACTIVIDADE_PATROCINADA]: patrocinio.parceiroNome
        ? `Bónus de actividade patrocinada (${patrocinio.parceiroNome})`.slice(0, 120)
        : 'Bónus de actividade patrocinada',
    };
    calculo.transaccoes.forEach(tr => {
      acrescentarMovimento(estado, uid, `${a.id}.${ciclo}.${tr.tipo}`, {
        tipo: tr.tipo,
        pontos: tr.pontos,
        descricao: descricoes[tr.tipo] ?? tr.tipo,
        actividadeId: a.id,
        ciclo,
        ocorreuMs: a.fimMs,
        versaoRegras: regras.versao,
      });
    });

    const bonusPago = calculo.transaccoes.some(t => t.tipo === TIPO_TRANSACCAO.BONUS_ACTIVIDADE_PATROCINADA);

    // Uma actividade sinalizada que não pagou nada não deixa rasto de crédito.
    if (!decisao.valida && calculo.transaccoes.length === 0) return null;

    estado.alterouUtilizador = true;
    d.pontos += calculo.total;
    if (decisao.valida) {
      estado.total += 1;
      estado.km = arredondar3(estado.km + decisao.distanciaKm);
      d.n += 1;
      d.km = arredondar3(d.km + decisao.distanciaKm);
    }
    return {
      ciclo,
      valida: decisao.valida,
      pontos: calculo.total,
      distanciaKm: decisao.valida ? decisao.distanciaKm : 0,
      dia: d.dia,
      entradas: calculo.transaccoes,
      limitadaPorTecto: calculo.limitadaPorTecto,
      // Fase 10: só fica registado se o bónus foi mesmo pago (pode ter sido cortado pelo tecto diário).
      patrocinada: bonusPago,
      patrocinadoPor: bonusPago ? (patrocinio.parceiroId ?? null) : null,
    };
  }

  /** Converte o estado em memória nas escritas finais (utilizador e dias). */
  function fecharEstado(estado, uid) {
    const comActividade = [...estado.dias.values()].filter(x => x.n > 0).map(x => x.dia);
    const { sequencia, ultimoDia } = calcularSequencia(comActividade);

    estado.tocados.forEach(d => {
      const v = estado.dias.get(d);
      if (v.n === 0 && v.pontos === 0) estado.escritas.push({ op: 'delete', ref: refDia(db, uid, d) });
      else estado.escritas.push({ op: 'set', ref: refDia(db, uid, d), dados: { dia: d, n: v.n, pontos: v.pontos, km: v.km } });
    });
    if (estado.alterouUtilizador) {
      estado.escritas.push({
        op: 'update',
        ref: refUtilizador(db, uid),
        dados: {
          saldoPontos: estado.saldo,
          seqLivro: estado.seq,
          totalActividades: estado.total,
          distanciaTotalKm: arredondar3(estado.km),
          diasConsistentesSeguidos: sequencia,
          ultimoDiaActividade: ultimoDia,
          pontosActualizadosEm: new Date(agora()),
        },
      });
    }
  }

  function aplicarEscritas(t, escritas) {
    escritas.forEach(e => {
      if (e.op === 'create') t.create(e.ref, e.dados);
      else if (e.op === 'set') t.set(e.ref, e.dados);
      else if (e.op === 'update') t.update(e.ref, e.dados);
      else if (e.op === 'delete') t.delete(e.ref);
    });
  }

  // ------------------------------------------------------------- decisão + crédito
  /**
   * Avalia e aplica. `modo`: 'AUTOMATICO' (só se PENDENTE), 'REPROCESSAR' (qualquer estado),
   * 'APROVAR' / 'REJEITAR' (decisão de um administrador, depois de um recurso).
   */
  async function processarActividade(id, { modo = 'AUTOMATICO', revisao = null } = {}) {
    const refAct = db.doc(`actividades/${id}`);
    const snap = await refAct.get();
    if (!snap.exists) return { resultado: 'INEXISTENTE' };
    const dados = snap.data();
    if (dados.eliminada === true) return { resultado: 'ELIMINADA' };
    if (modo === 'AUTOMATICO' && dados.estadoValidacao !== ESTADO.PENDENTE) {
      return { resultado: 'JA_PROCESSADA', estado: dados.estadoValidacao };
    }
    const a = lerActividade(id, dados);
    if (!a.uid || !id.startsWith(`${a.uid}-`) || a.inicioMs == null || a.fimMs == null) {
      log.error?.(`[pontos] actividade ${id} com dono/instantes inválidos: ignorada`);
      return { resultado: 'INVALIDA' };
    }

    // Histórico antigo migrado do telemóvel (origem MIGRADA): não se verifica nem se paga. O
    // percurso foi reduzido a ~300 pontos e não há como o confirmar; já foi "pago" no telemóvel
    // antes da Fase 4 e esses pontos perderam-se (decisão: pré-lançamento). Ficam no histórico.
    if (dados.origem === 'MIGRADA') {
      return db.runTransaction(async t => {
        const actual = await t.get(refAct);
        if (!actual.exists) return { resultado: 'INEXISTENTE' };
        if (actual.data().eliminada === true) return { resultado: 'ELIMINADA' };
        if (modo === 'AUTOMATICO' && actual.data().estadoValidacao !== ESTADO.PENDENTE) {
          return { resultado: 'JA_PROCESSADA', estado: actual.data().estadoValidacao };
        }
        t.update(refAct, {
          estadoValidacao: ESTADO.VALIDA,
          motivosValidacao: [],
          pontosGanhos: 0,
          credito: null,
          semPontos: 'MIGRADA',
          validadaEm: new Date(agora()),
        });
        return { resultado: 'MIGRADA_SEM_PONTOS', pontos: 0 };
      });
    }

    const regras = await lerRegras();
    const [percurso, anteriores, patrocinioBruto] = await Promise.all([
      lerPercurso(a),
      lerAnteriores(a),
      // Um erro a consultar parceiros NUNCA impede os pontos normais: só se perde o bónus (e fica no registo).
      Promise.resolve(resolverPatrocinio({ uid: a.uid, actividade: a })).catch(erro => {
        log.error?.(`[pontos] patrocínio de ${id}: ${erro?.message ?? erro}`);
        return false;
      }),
    ]);
    const patrocinio = normalizarPatrocinio(patrocinioBruto);
    const avaliacao = avaliarActividade({ actividade: a, pontos: percurso.pontos, problemasPercurso: percurso.problemas, outras: anteriores });

    // Decisão: a do algoritmo, ou a do administrador por cima dela.
    let decisao = { ...avaliacao };
    if (modo === 'APROVAR') decisao = { ...avaliacao, valida: true, motivosOriginais: avaliacao.motivos, motivos: [] };
    if (modo === 'REJEITAR') {
      decisao = { ...avaliacao, valida: false, motivos: avaliacao.motivos.length ? avaliacao.motivos : [MOTIVO_REVISAO_ADMIN] };
    }

    return db.runTransaction(async t => {
      const [actSnap, userSnap] = [await t.get(refAct), await t.get(refUtilizador(db, a.uid))];
      if (!actSnap.exists) return { resultado: 'INEXISTENTE' };
      const atual = actSnap.data();
      if (atual.eliminada === true) return { resultado: 'ELIMINADA' };
      if (modo === 'AUTOMATICO' && atual.estadoValidacao !== ESTADO.PENDENTE) {
        return { resultado: 'JA_PROCESSADA', estado: atual.estadoValidacao };
      }
      // Conta apagada entretanto: não a ressuscitar.
      if (!userSnap.exists) return { resultado: 'SEM_UTILIZADOR' };

      const estado = await lerEstado(t, a.uid, userSnap.data());
      const anterior = atual.credito ?? null;
      let credito = anterior;
      const mudaCredito = !anterior || anterior.valida !== decisao.valida;
      if (anterior && mudaCredito) {
        reverter(estado, a.uid, a, anterior, 'actividade revista');
        credito = null;
      }
      if (mudaCredito) {
        const ciclo = (atual.cicloCredito ?? 0) + 1;
        credito = creditar(estado, a.uid, a, decisao, regras, ciclo, patrocinio);
      }

      fecharEstado(estado, a.uid);

      const alteracoes = {
        estadoValidacao: decisao.valida ? ESTADO.VALIDA : ESTADO.SINALIZADA,
        motivosValidacao: decisao.motivos,
        distanciaValidadaKm: decisao.distanciaKm,
        duracaoValidadaSeg: decisao.duracaoSeg,
        pontosGanhos: credito ? credito.pontos : 0,
        credito,
        cicloCredito: credito ? credito.ciclo : (atual.cicloCredito ?? 0),
        versaoRegras: regras.versao,
        validadaEm: new Date(agora()),
      };
      if (decisao.motivosOriginais) alteracoes.motivosOriginais = decisao.motivosOriginais;
      if (revisao) alteracoes.revisaoAdmin = revisao;
      estado.escritas.push({ op: 'update', ref: refAct, dados: alteracoes });

      aplicarEscritas(t, estado.escritas);
      return {
        resultado: decisao.valida ? 'VALIDA' : 'SINALIZADA',
        pontos: credito ? credito.pontos : 0,
        motivos: decisao.motivos,
        creditou: mudaCredito && !!credito,
      };
    });
  }

  // --------------------------------------------------------------------- estorno
  /** Chamado quando o utilizador elimina uma actividade: desfaz o que ela pagou. */
  async function estornarActividade(id, motivoTexto = 'actividade eliminada') {
    const refAct = db.doc(`actividades/${id}`);
    const resultado = await db.runTransaction(async t => {
      const actSnap = await t.get(refAct);
      if (!actSnap.exists) return { resultado: 'INEXISTENTE' };
      const atual = actSnap.data();
      const a = lerActividade(id, atual);
      const credito = atual.credito ?? null;
      if (!credito) return { resultado: 'SEM_CREDITO' };
      const userSnap = await t.get(refUtilizador(db, a.uid));
      if (!userSnap.exists) return { resultado: 'SEM_UTILIZADOR' };

      const estado = await lerEstado(t, a.uid, userSnap.data());
      reverter(estado, a.uid, a, credito, motivoTexto);
      fecharEstado(estado, a.uid);
      estado.escritas.push({
        op: 'update',
        ref: refAct,
        dados: { credito: null, pontosGanhos: 0, estornadaEm: new Date(agora()) },
      });
      aplicarEscritas(t, estado.escritas);
      return { resultado: 'ESTORNADA', pontos: -credito.pontos };
    });

    // O percurso já não faz falta (nem se pode reprocessar): liberta o espaço. O documento fica
    // como lápide - é ele que impede recriar a mesma actividade e ganhar pontos outra vez.
    if (resultado.resultado === 'ESTORNADA' || resultado.resultado === 'SEM_CREDITO') {
      await apagarSegmentos(id);
    }
    return resultado;
  }

  async function apagarSegmentos(id) {
    const snap = await db.collection(`actividades/${id}/segmentos`).get();
    await Promise.all(snap.docs.map(s => s.ref.delete()));
  }

  // -------------------------------------------- movimentos de outras fases (6, 9, 10, admin)
  const validarMovimento = ({ tipo, pontos, idUnico }) => {
    const regra = MOVIMENTOS_PERMITIDOS[tipo];
    if (!regra) throw new Error(`Tipo de movimento não permitido: ${tipo}`);
    if (!Number.isInteger(pontos) || pontos === 0) throw new Error('Os pontos têm de ser um inteiro diferente de zero.');
    if (regra.sinal > 0 && pontos < 0) throw new Error(`${tipo} só pode ser positivo.`);
    if (regra.sinal < 0 && pontos > 0) throw new Error(`${tipo} só pode ser negativo.`);
    if (!idUnico || /[/\s]/.test(idUnico)) throw new Error('idUnico inválido.');
    return { regra, id: `mov.${tipo}.${idUnico}` };
  };

  /**
   * Para quem já está DENTRO de uma transacção (a Fase 6 conclui um desafio e credita o bónus
   * na MESMA transacção que marca o participante como concluído): lê o que o movimento precisa.
   * Todas as leituras da transacção têm de vir ANTES de qualquer escrita.
   */
  async function lerParaMovimento(t, uid, tipo, idUnico) {
    if (!MOVIMENTOS_PERMITIDOS[tipo]) throw new Error(`Tipo de movimento não permitido: ${tipo}`);
    if (!idUnico || /[/\s]/.test(idUnico)) throw new Error('idUnico inválido.');
    const id = `mov.${tipo}.${idUnico}`;
    const mov = await t.get(refTransaccao(db, uid, id));
    const user = await t.get(refUtilizador(db, uid));
    return { id, mov, user };
  }

  /** Acrescenta o movimento ao livro (e actualiza o saldo) com as leituras de `lerParaMovimento`. */
  function escreverMovimento(t, lidos, { uid, tipo, pontos, descricao, referencia = null }) {
    const { regra, id } = validarMovimento({ tipo, pontos, idUnico: lidos.id.slice(`mov.${tipo}.`.length) });
    if (lidos.mov.exists) return { resultado: 'JA_REGISTADO' };
    if (!lidos.user.exists) return { resultado: 'SEM_UTILIZADOR' };
    const u = lidos.user.data();
    const saldo = (u.saldoPontos ?? 0) + pontos;
    if (regra.sinal < 0 && saldo < 0) return { resultado: 'SALDO_INSUFICIENTE' };

    const estado = { ordem: 0, saldo: u.saldoPontos ?? 0, seq: u.seqLivro ?? 0, escritas: [], alterouUtilizador: false };
    acrescentarMovimento(estado, uid, id, { tipo, pontos, descricao: descricao ?? tipo });
    if (referencia) estado.escritas[0].dados.referencia = referencia;
    const alteracoes = { saldoPontos: estado.saldo, seqLivro: estado.seq, pontosActualizadosEm: new Date(agora()) };
    if (regra.contador) alteracoes[regra.contador] = (u[regra.contador] ?? 0) + 1;
    estado.escritas.push({ op: 'update', ref: refUtilizador(db, uid), dados: alteracoes });
    aplicarEscritas(t, estado.escritas);
    return { resultado: 'REGISTADO', saldo: estado.saldo };
  }

  /**
   * Regista um movimento que não vem de uma actividade (desafio concluído, evento, gasto,
   * ajuste). `idUnico` torna-o idempotente: o mesmo movimento nunca é registado duas vezes.
   * Não está exposto ao cliente - só outras Functions o chamam.
   */
  async function registarMovimento({ uid, tipo, pontos, idUnico, descricao, referencia = null }) {
    validarMovimento({ tipo, pontos, idUnico });
    return db.runTransaction(async t => {
      const lidos = await lerParaMovimento(t, uid, tipo, idUnico);
      return escreverMovimento(t, lidos, { uid, tipo, pontos, descricao, referencia });
    });
  }

  // ------------------------------------------------------------------- auditoria
  /**
   * Compara o saldo guardado com a soma do livro (e confere a cadeia `saldoApos`).
   * Com `corrigir`, repõe `saldoPontos` pelo livro - o livro manda.
   */
  async function auditarSaldo(uid, { corrigir = false } = {}) {
    const userSnap = await refUtilizador(db, uid).get();
    if (!userSnap.exists) return { resultado: 'SEM_UTILIZADOR' };
    const saldoGuardado = userSnap.data().saldoPontos ?? 0;

    let soma = 0;
    let entradas = 0;
    let cadeiaOk = true;
    let anterior = 0;
    let ultimo = null;
    for (;;) {
      let q = db.collection(`utilizadores/${uid}/transaccoes`).orderBy('seq', 'asc').limit(500);
      if (ultimo) q = q.startAfter(ultimo);
      const pagina = await q.get();
      pagina.docs.forEach(s => {
        const d = s.data();
        soma += d.pontos;
        entradas += 1;
        if (d.saldoApos !== anterior + d.pontos) cadeiaOk = false;
        anterior = d.saldoApos;
      });
      if (pagina.docs.length < 500) break;
      ultimo = pagina.docs[pagina.docs.length - 1];
    }

    const coerente = soma === saldoGuardado && cadeiaOk;
    if (!coerente && corrigir) await refUtilizador(db, uid).update({ saldoPontos: soma, pontosActualizadosEm: new Date(agora()) });
    return { resultado: coerente ? 'COERENTE' : 'INCOERENTE', saldoLivro: soma, saldoGuardado, cadeiaOk, entradas, corrigido: !coerente && corrigir };
  }

  // ------------------------------------------------------------------ manutenção
  /** Rede de segurança: processa o que ficou PENDENTE (trigger falhado, deploy a meio...). */
  async function varrerPendentes({ limite = 50, minimoMs = 2 * 60 * 1000 } = {}) {
    const snap = await db
      .collection('actividades')
      .where('estadoValidacao', '==', ESTADO.PENDENTE)
      .where('criadoEm', '<=', new Date(agora() - minimoMs))
      .orderBy('criadoEm', 'asc')
      .limit(limite)
      .get();
    const resumo = { encontradas: snap.docs.length, processadas: 0, falhas: 0 };
    for (const s of snap.docs) {
      try {
        await processarActividade(s.id);
        resumo.processadas += 1;
      } catch (erro) {
        resumo.falhas += 1;
        log.error?.(`[pontos] varrer: falhou ${s.id}`, erro);
      }
    }
    return resumo;
  }

  /** Conta eliminada: o livro e os dias vão com ela (não ficam dados pessoais para trás). */
  async function apagarDadosDoUtilizador(uid) {
    let total = 0;
    for (const colecao of ['transaccoes', 'diasActivos']) {
      for (;;) {
        const snap = await db.collection(`utilizadores/${uid}/${colecao}`).limit(400).get();
        if (snap.docs.length === 0) break;
        await Promise.all(snap.docs.map(s => s.ref.delete()));
        total += snap.docs.length;
      }
    }
    // As actividades (com o percurso GPS e os segmentos) são dados pessoais de localização: saem com a conta.
    // `recursiveDelete` leva também as subcoleções; o limite por página evita rebentar o tempo da função.
    for (;;) {
      const snap = await db.collection('actividades').where('utilizadorId', '==', uid).limit(100).get();
      if (snap.docs.length === 0) break;
      for (const d of snap.docs) {
        // eslint-disable-next-line no-await-in-loop
        await db.recursiveDelete(d.ref);
      }
      total += snap.docs.length;
    }
    return { apagados: total };
  }

  return {
    processarActividade,
    estornarActividade,
    registarMovimento,
    lerParaMovimento,
    escreverMovimento,
    auditarSaldo,
    varrerPendentes,
    apagarDadosDoUtilizador,
    lerRegras,
  };
}

module.exports = { criarServico, ESTADO, MOTIVO_REVISAO_ADMIN, MOVIMENTOS_PERMITIDOS, MOTIVO_FRAUDE };
