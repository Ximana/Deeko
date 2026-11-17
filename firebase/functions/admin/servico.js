'use strict';
const crypto = require('crypto');
const { HttpsError } = require('firebase-functions/v2/https');
const { normalizarRegras } = require('../pontuacao/regras');
const V = require('./validacao');
const { ESQUEMAS, validarRegrasPontuacao } = require('./esquemas');
const { TODOS_OS_PAPEIS, PAPEIS_EQUIPA, PAPEL, soPapeis, exigirPermissao } = require('./papeis');

/**
 * Serviço de administração (Fase 5). TODA a escrita do back-office passa por aqui:
 *
 *  - O cliente (a web de administração) só LÊ o Firestore (regras por papel); escreve através
 *    das Functions, que validam, escrevem e AUDITAM.
 *  - Auditoria `auditoria/{id}`: quem (uid, email, papéis), quando, o quê (acção, entidade),
 *    ANTES e DEPOIS, campos alterados, motivo, ambiente. É imutável (as regras negam a escrita
 *    do cliente) e escreve-se:
 *      - na MESMA transacção que a alteração, quando tudo é Firestore (catálogo, regras de pontos);
 *      - ANTES do efeito (resultado PENDENTE -> CONCLUIDO/FALHOU), quando há um sistema externo
 *        (Firebase Auth: papéis, desactivar conta) ou o serviço de pontos. Assim uma tentativa
 *        nunca fica sem rasto, mesmo que a operação falhe a meio.
 *  - Motivo obrigatório: regras de pontuação, planos (preços), eliminações, papéis, desactivar
 *    contas, ajustes de pontos e rejeições/aprovações manuais.
 *
 * Dependências injectadas (testa-se sem Firebase): db, auth, servicoPontos (registarMovimento),
 * agora, gerarId, ambiente.
 */
const CAMPOS_META = ['criadoEm', 'actualizadoEm', 'actualizadoPor', 'versao'];

const emMs = v => {
  if (v == null) return null;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
};

/** Valor -> JSON seguro (datas em ISO). */
function serializar(v) {
  if (v == null) return v ?? null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(serializar);
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, serializar(x)]));
  return v;
}

function iguais(a, b) {
  const ma = emMs(a);
  const mb = emMs(b);
  if (ma != null || mb != null) return ma === mb;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => iguais(a[k], b[k]));
}

/** Campos de topo (sem os de controlo) cujo valor mudou. */
function camposAlterados(antes, depois) {
  const chaves = new Set([...Object.keys(antes ?? {}), ...Object.keys(depois ?? {})]);
  return [...chaves].filter(k => !CAMPOS_META.includes(k) && !iguais(antes?.[k], depois?.[k])).sort();
}

const mascararNif = nif => (typeof nif === 'string' && nif.length > 4 ? `${'*'.repeat(nif.length - 4)}${nif.slice(-4)}` : null);
const mascararContacto = c => (typeof c === 'string' && c.length > 6 ? `${c.slice(0, 4)} *** *** ${c.slice(-3)}` : null);

function criarServicoAdmin({
  db,
  auth,
  servicoPontos = null,
  servicoDesafios = null,
  agora = Date.now,
  gerarId = () => crypto.randomBytes(10).toString('hex'),
  ambiente = process.env.GCLOUD_PROJECT ?? null,
}) {
  const ref = caminho => db.doc(caminho);

  // --------------------------------------------------------------------- auditoria
  // Prefixo = instante (ordem cronológica por id); sufixo aleatório inteiro (sem colisões no mesmo ms).
  const novoIdAuditoria = () => `${String(agora()).padStart(13, '0')}-${gerarId()}`;

  function registo({ ator, accao, entidadeTipo, entidadeId = null, antes = null, depois = null, motivo = null, extra = null, resultado = 'CONCLUIDO' }) {
    return {
      accao,
      entidadeTipo,
      entidadeId,
      atorUid: ator.uid,
      atorEmail: ator.email ?? null,
      atorPapeis: Object.keys(ator.papeis ?? {}).sort(),
      quando: new Date(agora()),
      ambiente,
      antes,
      depois,
      alterados: antes && depois ? camposAlterados(antes, depois) : null,
      motivo,
      resultado,
      ...(extra ? { extra } : {}),
    };
  }

  /** Efeito fora do Firestore (ou noutro serviço): audita ANTES, fecha com o resultado DEPOIS. */
  async function comAuditoriaPrevia(base, efeito) {
    const id = novoIdAuditoria();
    const caminho = `auditoria/${id}`;
    await ref(caminho).create({ ...registo({ ...base, resultado: 'PENDENTE' }) });
    try {
      const r = await efeito(id);
      const fecho = { resultado: 'CONCLUIDO' };
      if (r?.depois !== undefined) fecho.depois = r.depois;
      if (r?.antes !== undefined) fecho.antes = r.antes;
      if (r?.depois !== undefined || r?.antes !== undefined) {
        const a = r.antes ?? base.antes ?? null;
        const d = r.depois ?? base.depois ?? null;
        if (a && d) fecho.alterados = camposAlterados(a, d);
      }
      await ref(caminho).update(fecho);
      return { ...(r ?? {}), auditoriaId: id };
    } catch (e) {
      await ref(caminho).update({ resultado: 'FALHOU', erro: String(e?.message ?? e).slice(0, 300) }).catch(() => {});
      throw e;
    }
  }

  const lerDoc = async (colecao, id) => {
    const s = await ref(`${colecao}/${id}`).get();
    return s.exists ? s.data() : null;
  };

  // --------------------------------------------------- catálogo: criar / editar / eliminar
  function esquemaDe(tipo) {
    const e = ESQUEMAS[tipo];
    if (!e) throw V.invalido(`tipo desconhecido: ${tipo}.`);
    return e;
  }

  /**
   * Cria (sem `id`) ou edita (com `id`) um desafio, parceiro, recompensa ou plano.
   * Os planos têm o `id` escolhido por quem os cria (`dados.id`).
   */
  async function guardarEntidade({ ator, tipo, id = null, dados, motivo = null }) {
    const esquema = esquemaDe(tipo);
    exigirPermissao(ator, tipo);
    V.objecto(dados, 'dados');
    const motivoTexto = V.motivo(motivo, { obrigatorio: !!esquema.motivoObrigatorio });
    const idDestino = id ?? (esquema.idFornecido ? esquema.validarId(dados.id) : gerarId());
    if (typeof idDestino !== 'string' || !idDestino || idDestino.includes('/')) throw V.invalido('id inválido.');
    const caminho = `${esquema.colecao}/${idDestino}`;

    return db.runTransaction(async t => {
      const actual = await t.get(ref(caminho));
      const antes = actual.exists ? actual.data() : null;
      if (id && !antes) throw new HttpsError('not-found', `${esquema.rotulo}: não existe.`);
      if (!id && antes) throw new HttpsError('already-exists', `${esquema.rotulo}: o id já existe.`);

      const instante = agora();
      // Leitura de outros documentos DENTRO da transacção (ex.: o parceiro de uma recompensa).
      const lerNaTransaccao = async (colecao, docId) => {
        const s = await t.get(ref(`${colecao}/${docId}`));
        return s.exists ? s.data() : null;
      };
      const normalizado = await esquema.normalizar(dados, { agora: instante, lerDoc: lerNaTransaccao, antes });

      const depois = {
        ...(antes ?? {}),
        ...normalizado,
        versao: (antes?.versao ?? 0) + 1,
        criadoEm: antes?.criadoEm ?? new Date(instante),
        actualizadoEm: new Date(instante),
        actualizadoPor: 'back-office',
      };
      if (antes && camposAlterados(antes, depois).length === 0) return { resultado: 'SEM_ALTERACOES', id: idDestino };

      t.set(ref(caminho), depois);
      t.create(ref(`auditoria/${novoIdAuditoria()}`), registo({
        ator,
        accao: `${tipo.toUpperCase()}_${antes ? 'EDITAR' : 'CRIAR'}`,
        entidadeTipo: tipo,
        entidadeId: idDestino,
        antes: antes ? serializarParaAuditoria(antes) : null,
        depois: serializarParaAuditoria(depois),
        motivo: motivoTexto,
      }));
      return { resultado: antes ? 'ACTUALIZADO' : 'CRIADO', id: idDestino, versao: depois.versao };
    });
  }

  /** O Firestore guarda datas como Timestamp; na auditoria ficam como Date (consistente nos dois sentidos). */
  const serializarParaAuditoria = o => (o == null ? null : paraDatas(o));
  function paraDatas(v) {
    if (v == null) return v;
    if (v instanceof Date) return v;
    if (typeof v.toDate === 'function') return v.toDate();
    if (Array.isArray(v)) return v.map(paraDatas);
    if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, paraDatas(x)]));
    return v;
  }

  async function eliminarEntidade({ ator, tipo, id, motivo }) {
    const esquema = esquemaDe(tipo);
    exigirPermissao(ator, tipo);
    if (typeof id !== 'string' || !id || id.includes('/')) throw V.invalido('id inválido.');
    const motivoTexto = V.motivo(motivo, { obrigatorio: true });
    if (esquema.naoSeElimina) throw new HttpsError('failed-precondition', `Um ${esquema.rotulo} não se elimina: põe-no INACTIVO.`);
    const caminho = `${esquema.colecao}/${id}`;

    return db.runTransaction(async t => {
      const actual = await t.get(ref(caminho));
      if (!actual.exists) throw new HttpsError('not-found', `${esquema.rotulo}: não existe.`);
      const antes = actual.data();
      if (antes.estado === 'ACTIVO') throw new HttpsError('failed-precondition', 'Desactiva (ou arquiva) antes de eliminar.');
      if ((antes.numParticipantes ?? 0) > 0) throw new HttpsError('failed-precondition', 'Tem participantes: arquiva em vez de eliminar.');
      if (tipo === 'parceiro') {
        const usadas = await t.get(db.collection('recompensas').where('parceiroId', '==', id).limit(1));
        if (!usadas.empty) throw new HttpsError('failed-precondition', 'O parceiro ainda tem recompensas: elimina-as (ou deixa-o INACTIVO).');
        const operadores = await t.get(db.collection(`parceiros/${id}/operadores`).limit(1));
        if (!operadores.empty) throw new HttpsError('failed-precondition', 'O parceiro ainda tem operadores de balcão: desactiva-os primeiro (ou deixa o parceiro INACTIVO).');
      }
      if (tipo === 'recompensa') {
        // Os resgates guardam a recompensa como estava; ainda assim, apagar uma que já foi resgatada apagava o rasto de stock e custos.
        const resgatada = await t.get(db.collection('resgates').where('recompensaId', '==', id).limit(1));
        if (!resgatada.empty) throw new HttpsError('failed-precondition', 'Esta recompensa já tem resgates: deixa-a INACTIVA em vez de a eliminar.');
      }
      t.delete(ref(caminho));
      t.create(ref(`auditoria/${novoIdAuditoria()}`), registo({
        ator, accao: `${tipo.toUpperCase()}_ELIMINAR`, entidadeTipo: tipo, entidadeId: id,
        antes: serializarParaAuditoria(antes), depois: null, motivo: motivoTexto,
      }));
      return { resultado: 'ELIMINADO', id };
    });
  }

  // --------------------------------------------------------- regras de pontuação
  /**
   * Guarda `configuracao/regrasPontuacao` (documento completo). A `versao` SOBE sempre aqui
   * (fica registada em cada actividade e em cada movimento do livro). Não é retroactivo.
   */
  async function guardarRegrasPontuacao({ ator, regras, motivo }) {
    exigirPermissao(ator, 'regras');
    const motivoTexto = V.motivo(motivo, { obrigatorio: true });
    const novas = validarRegrasPontuacao(regras);
    const caminho = 'configuracao/regrasPontuacao';

    return db.runTransaction(async t => {
      const actual = await t.get(ref(caminho));
      const bruto = actual.exists ? actual.data() : null;
      // "Antes" = o que estava EM VIGOR (sem documento, são os valores por omissão).
      const { regras: efectivas } = normalizarRegras(bruto);
      const antes = { ...efectivas, versao: efectivas.versao };
      const comparavel = o => { const { versao, ...resto } = o; return resto; };
      if (iguais(comparavel(antes), comparavel(novas)) && bruto) return { resultado: 'SEM_ALTERACOES', versao: antes.versao };

      const versao = (bruto?.versao ?? efectivas.versao) + 1;
      const depois = { ...novas, versao, actualizadoEm: new Date(agora()), actualizadoPor: 'back-office' };
      t.set(ref(caminho), depois);
      t.create(ref(`auditoria/${novoIdAuditoria()}`), registo({
        ator, accao: 'REGRAS_PONTUACAO_EDITAR', entidadeTipo: 'regras', entidadeId: 'regrasPontuacao',
        antes, depois: { ...novas, versao }, motivo: motivoTexto,
      }));
      return { resultado: 'ACTUALIZADO', versao };
    });
  }

  // ----------------------------------------------------------------- papéis (claims)
  async function resolverConta({ uid, email }) {
    try {
      if (typeof email === 'string' && email.includes('@')) return await auth.getUserByEmail(email.trim().toLowerCase());
      if (typeof uid === 'string' && uid && !uid.includes('/')) return await auth.getUser(uid);
    } catch {
      throw new HttpsError('not-found', 'Conta não encontrada.');
    }
    throw V.invalido('Indica o email ou o uid.');
  }

  async function definirPapeis({ ator, uid = null, email = null, papeis, motivo }) {
    exigirPermissao(ator, 'papeis');
    const motivoTexto = V.motivo(motivo, { obrigatorio: true });
    V.objecto(papeis, 'papeis');
    V.soChaves(papeis, PAPEIS_EQUIPA, 'papeis'); // `balcao` não se atribui aqui: vem de ser operador de um parceiro
    const conta = await resolverConta({ uid, email });
    if (conta.disabled) throw new HttpsError('failed-precondition', 'A conta está desactivada.');
    if (!conta.emailVerified) throw new HttpsError('failed-precondition', 'O email da conta tem de estar verificado.');

    const todosActuais = soPapeis(conta.customClaims);
    const { [PAPEL.BALCAO]: eraBalcao, ...actuais } = todosActuais; // comparam-se só os papéis da equipa
    const novos = Object.fromEntries(PAPEIS_EQUIPA.filter(p => papeis[p] === true).map(p => [p, true]));
    if (conta.uid === ator.uid && actuais.admin && !novos.admin) {
      throw new HttpsError('failed-precondition', 'Não podes retirar o teu próprio papel de administrador.');
    }
    if (iguais(actuais, novos)) return { resultado: 'SEM_ALTERACOES', uid: conta.uid };

    return comAuditoriaPrevia({
      ator, accao: 'PAPEIS_DEFINIR', entidadeTipo: 'utilizador', entidadeId: conta.uid,
      antes: { papeis: actuais }, depois: { papeis: novos }, motivo: motivoTexto, extra: { alvoEmail: conta.email ?? null },
    }, async () => {
      // Mantém as claims que não são papéis.
      const resto = Object.fromEntries(Object.entries(conta.customClaims ?? {}).filter(([k]) => !TODOS_OS_PAPEIS.includes(k)));
      // O `balcao` (operador de parceiro) mantém-se: é gerido em Parceiros > Operadores.
      await auth.setCustomUserClaims(conta.uid, { ...resto, ...novos, ...(eraBalcao ? { [PAPEL.BALCAO]: true } : {}) });
      // Retira o acesso já: a próxima renovação do token apanha as claims novas.
      await auth.revokeRefreshTokens(conta.uid);
      return { resultado: 'ACTUALIZADO', uid: conta.uid, papeis: novos };
    });
  }

  async function listarEquipa({ ator }) {
    exigirPermissao(ator, 'papeis');
    const equipa = [];
    let pagina;
    for (let i = 0; i < 10; i += 1) {
      const r = await auth.listUsers(1000, pagina);
      r.users.forEach(u => {
        const papeis = soPapeis(u.customClaims);
        if (Object.keys(papeis).length) {
          equipa.push({ uid: u.uid, email: u.email ?? null, nome: u.displayName ?? null, papeis, desactivada: !!u.disabled });
        }
      });
      pagina = r.pageToken;
      if (!pagina) break;
    }
    return { equipa: equipa.sort((a, b) => String(a.email).localeCompare(String(b.email))) };
  }

  // ------------------------------------------------------------------- utilizadores
  const resumoUtilizador = (uid, d, conta) => ({
    uid,
    nome: d?.nome ?? conta?.displayName ?? null,
    email: d?.email ?? conta?.email ?? null,
    cidade: d?.cidade ?? null,
    saldoPontos: d?.saldoPontos ?? 0,
    distanciaTotalKm: d?.distanciaTotalKm ?? 0,
    totalActividades: d?.totalActividades ?? 0,
    desactivada: conta ? !!conta.disabled : d?.desactivada === true,
    criadoEm: emMs(d?.criadoEm),
  });

  const capitalizar = s => s.replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase());

  async function consultarUtilizadores({ ator, termo = '', limite = 20 }) {
    exigirPermissao(ator, 'utilizadores');
    const n = Math.min(Math.max(parseInt(limite, 10) || 20, 1), 50);
    const t = typeof termo === 'string' ? termo.trim() : '';
    if (t.length > 100) throw V.invalido('termo: máximo 100 caracteres.');
    const encontrados = new Map();
    const juntar = (uid, d, conta) => encontrados.set(uid, resumoUtilizador(uid, d, conta));

    if (t.includes('@')) {
      try {
        const conta = await auth.getUserByEmail(t.toLowerCase());
        juntar(conta.uid, await lerDoc('utilizadores', conta.uid), conta);
      } catch { /* sem resultados */ }
    } else if (/^[A-Za-z0-9]{20,40}$/.test(t)) {
      try {
        const conta = await auth.getUser(t);
        juntar(conta.uid, await lerDoc('utilizadores', conta.uid), conta);
      } catch { /* sem resultados */ }
    } else if (t) {
      // O Firestore só faz prefixo e distingue maiúsculas: tenta como escrito e com iniciais maiúsculas.
      for (const variante of new Set([t, capitalizar(t)])) {
        const snap = await db.collection('utilizadores').where('nome', '>=', variante).where('nome', '<=', `${variante}\uf8ff`).limit(n).get();
        snap.docs.forEach(s => juntar(s.id, s.data(), null));
      }
    } else {
      const snap = await db.collection('utilizadores').orderBy('criadoEm', 'desc').limit(n).get();
      snap.docs.forEach(s => juntar(s.id, s.data(), null));
    }
    return { utilizadores: [...encontrados.values()].slice(0, n) };
  }

  /**
   * Ficha de um utilizador para moderação: dados pessoais MASCARADOS (NIF e contacto nunca saem
   * inteiros), estado da conta, últimos movimentos, pontos por dia (para ver picos) e actividades
   * recentes. A consulta fica registada na auditoria (dados pessoais).
   */
  async function detalheUtilizador({ ator, uid }) {
    exigirPermissao(ator, 'utilizadores');
    if (typeof uid !== 'string' || !uid || uid.includes('/')) throw V.invalido('uid inválido.');
    const perfil = await lerDoc('utilizadores', uid);
    let conta = null;
    try { conta = await auth.getUser(uid); } catch { /* conta já não existe */ }
    if (!perfil && !conta) throw new HttpsError('not-found', 'Utilizador não encontrado.');

    const [movimentos, dias, actividades, subscricaoSnap] = await Promise.all([
      db.collection(`utilizadores/${uid}/transaccoes`).orderBy('seq', 'desc').limit(15).get(),
      db.collection(`utilizadores/${uid}/diasActivos`).orderBy('dia', 'desc').limit(14).get(),
      db.collection('actividades').where('utilizadorId', '==', uid).where('eliminada', '==', false).orderBy('inicio', 'desc').limit(10).get(),
      ref(`utilizadores/${uid}/subscricao/actual`).get(),
    ]);
    const sb = subscricaoSnap.exists ? subscricaoSnap.data() : null;

    await ref(`auditoria/${novoIdAuditoria()}`).create(registo({
      ator, accao: 'UTILIZADOR_CONSULTAR', entidadeTipo: 'utilizador', entidadeId: uid,
    }));

    return serializar({
      ...resumoUtilizador(uid, perfil, conta),
      nifMascarado: mascararNif(perfil?.nif),
      contactoMascarado: mascararContacto(perfil?.contacto),
      // Fase 12: só o que ajuda o suporte a responder (estado, plano, prazo); sem dados de pagamento.
      subscricao: sb ? { estado: sb.estado ?? null, planoNome: sb.planoNome ?? null, inicio: sb.inicio ?? null, fim: sb.fim ?? null, motivoFim: sb.motivoFim ?? null } : null,
      genero: perfil?.genero ?? null,
      pais: perfil?.pais ?? null,
      metodoRegisto: perfil?.metodoRegisto ?? null,
      emailVerificado: perfil?.emailVerificado ?? conta?.emailVerified ?? null,
      diasConsistentesSeguidos: perfil?.diasConsistentesSeguidos ?? 0,
      desafiosConcluidos: perfil?.desafiosConcluidos ?? 0,
      conta: conta ? {
        desactivada: !!conta.disabled,
        ultimoLogin: conta.metadata?.lastSignInTime ?? null,
        criadaEm: conta.metadata?.creationTime ?? null,
        papeis: soPapeis(conta.customClaims),
      } : null,
      movimentos: movimentos.docs.map(s => {
        const m = s.data();
        return { id: s.id, tipo: m.tipo, pontos: m.pontos, saldoApos: m.saldoApos, seq: m.seq, descricao: m.descricao ?? null, quando: m.ocorreuEm ?? m.criadoEm ?? null };
      }),
      diasActivos: dias.docs.map(s => ({ dia: s.id, n: s.data().n ?? 0, pontos: s.data().pontos ?? 0, km: s.data().km ?? 0 })),
      actividades: actividades.docs.map(s => {
        const a = s.data();
        return { id: s.id, titulo: a.titulo, tipo: a.tipo, inicio: a.inicio, distanciaKm: a.distanciaKm, estadoValidacao: a.estadoValidacao, pontosGanhos: a.pontosGanhos ?? 0 };
      }),
    });
  }

  async function definirUtilizadorActivo({ ator, uid, activo, motivo }) {
    exigirPermissao(ator, 'utilizadores');
    if (typeof uid !== 'string' || !uid || uid.includes('/')) throw V.invalido('uid inválido.');
    const activar = V.booleano(activo, 'activo');
    const motivoTexto = V.motivo(motivo, { obrigatorio: true });
    if (uid === ator.uid) throw new HttpsError('failed-precondition', 'Não podes desactivar a tua própria conta.');
    let conta;
    try { conta = await auth.getUser(uid); } catch { throw new HttpsError('not-found', 'Conta não encontrada.'); }
    // Contas da equipa só se mexem retirando primeiro os papéis (e só um administrador o faz).
    if (Object.keys(soPapeis(conta.customClaims)).length) {
      throw new HttpsError('failed-precondition', 'Conta da equipa: retira-lhe primeiro os papéis (Equipa).');
    }
    if (!!conta.disabled === !activar) return { resultado: 'SEM_ALTERACOES', uid };

    return comAuditoriaPrevia({
      ator, accao: activar ? 'UTILIZADOR_ACTIVAR' : 'UTILIZADOR_DESACTIVAR', entidadeTipo: 'utilizador', entidadeId: uid,
      antes: { desactivada: !!conta.disabled }, depois: { desactivada: !activar }, motivo: motivoTexto,
    }, async () => {
      await auth.updateUser(uid, { disabled: !activar });
      if (!activar) await auth.revokeRefreshTokens(uid); // corta as sessões já
      const perfil = ref(`utilizadores/${uid}`);
      if ((await perfil.get()).exists) await perfil.update({ desactivada: !activar, desactivadaEm: activar ? null : new Date(agora()) });
      return { resultado: activar ? 'ACTIVADA' : 'DESACTIVADA', uid };
    });
  }

  /** Correcção manual de pontos (movimento AJUSTE_ADMIN no livro, idempotente). Só administradores. */
  async function ajustarPontos({ ator, uid, pontos, motivo }) {
    exigirPermissao(ator, 'ajustarPontos');
    if (!servicoPontos) throw new HttpsError('internal', 'Serviço de pontos indisponível.');
    if (typeof uid !== 'string' || !uid || uid.includes('/')) throw V.invalido('uid inválido.');
    const n = V.numero(pontos, 'pontos', { min: -100000, max: 100000, inteiro: true });
    if (n === 0) throw V.invalido('pontos: tem de ser diferente de zero.');
    const motivoTexto = V.motivo(motivo, { obrigatorio: true });
    return comAuditoriaPrevia({
      ator, accao: 'PONTOS_AJUSTAR', entidadeTipo: 'utilizador', entidadeId: uid, motivo: motivoTexto, extra: { pontos: n },
    }, async idAuditoria => {
      const r = await servicoPontos.registarMovimento({
        uid, tipo: 'AJUSTE_ADMIN', pontos: n, idUnico: idAuditoria, descricao: `Ajuste: ${motivoTexto}`.slice(0, 120),
        referencia: { auditoriaId: idAuditoria },
      });
      if (r.resultado === 'SEM_UTILIZADOR') throw new HttpsError('not-found', 'Utilizador não encontrado.');
      return { resultado: r.resultado, saldo: r.saldo ?? null };
    });
  }

  /**
   * Suporte (só administradores): refaz o progresso de um participante a partir das actividades
   * reais. Para o caso raro de um evento perdido ("o progresso na app não bate com o esperado").
   */
  async function reconstruirParticipacao({ ator, desafioId, uid, motivo }) {
    exigirPermissao(ator, 'desafio');
    if (!servicoDesafios) throw new HttpsError('internal', 'Serviço de desafios indisponível.');
    for (const [nome, v] of [['desafioId', desafioId], ['uid', uid]]) {
      if (typeof v !== 'string' || !v || v.includes('/')) throw V.invalido(`${nome} inválido.`);
    }
    const motivoTexto = V.motivo(motivo, { obrigatorio: true });
    return comAuditoriaPrevia({
      ator, accao: 'DESAFIO_RECONSTRUIR', entidadeTipo: 'desafio', entidadeId: desafioId, motivo: motivoTexto, extra: { uid },
    }, () => servicoDesafios.reconstruir(uid, desafioId));
  }

  return {
    reconstruirParticipacao,
    guardarEntidade, eliminarEntidade, guardarRegrasPontuacao, definirPapeis, listarEquipa,
    consultarUtilizadores, detalheUtilizador, definirUtilizadorActivo, ajustarPontos,
    /** Para os handlers de pontos (rever actividades, corrigir saldo): audita antes do efeito. */
    auditar: comAuditoriaPrevia,
    // exportados para testes
    _comAuditoriaPrevia: comAuditoriaPrevia,
  };
}

module.exports = { criarServicoAdmin, serializar, camposAlterados, mascararNif, mascararContacto, PAPEL };
