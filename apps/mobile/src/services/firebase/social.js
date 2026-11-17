import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, startAfter, where,
} from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { getDownloadURL, putFile, ref } from '@react-native-firebase/storage';
import { armazenamento, bd, funcoes } from './inicializacao';
import { codigoDoErro, criarErro } from './erros';
import { comLimite } from './limite';
import { converterComentario, converterPerfilPublico, converterPublicacao, paraMs, RELACAO } from '../../utils/social';

/**
 * Social (Fase 7) - acesso ao Firestore, às Functions e ao Storage.
 *
 * REGRA DE OURO: tudo o que cria RELAÇÕES (amizades, seguidores, bloqueios), PUBLICAÇÕES, DENÚNCIAS ou
 * RANKINGS passa por Cloud Functions (firestore.rules nega a escrita do cliente). O cliente só escreve o que
 * é dele e não tem efeitos colaterais: kule, dicas, guardar, ocultar e apagar as suas publicações.
 *
 * Paginação: tudo o que cresce usa `limit` + cursor `startAfter` (o cursor é o último documento lido).
 * Nunca se carrega "tudo".
 */
export const LIMITE_LEITURA_SOCIAL_MS = 12000;
const LIMITE_ENVIO_MIDIA_MS = 120000;

const CODIGOS_DO_SERVIDOR = ['functions/failed-precondition', 'functions/not-found', 'functions/permission-denied', 'functions/invalid-argument', 'functions/resource-exhausted'];

async function chamar(nome, dados) {
  try {
    const r = await httpsCallable(funcoes(), nome)(dados);
    return r.data;
  } catch (erro) {
    // O servidor explica o motivo em português: mostra-se tal e qual.
    if (CODIGOS_DO_SERVIDOR.includes(codigoDoErro(erro)) && erro.message) {
      const novo = criarErro('app/servidor', erro.message);
      novo.detalhes = erro.details ?? null;
      novo.originalCode = codigoDoErro(erro);
      throw novo;
    }
    throw erro;
  }
}

const negado = erro => /permission-denied/.test(codigoDoErro(erro) ?? '') || /permission-denied/.test(String(erro?.message ?? ''));

// ------------------------------------------------------------------------------ amizades
export const enviarPedidoAmizade = uid => chamar('enviarPedidoAmizade', { uid });
export const aceitarPedidoAmizade = uid => chamar('responderPedidoAmizade', { uid, aceitar: true });
export const recusarPedidoAmizade = uid => chamar('responderPedidoAmizade', { uid, aceitar: false });
export const cancelarPedidoAmizade = uid => chamar('cancelarPedidoAmizade', { uid });
export const removerAmigo = uid => chamar('removerAmigo', { uid });
export const seguirUtilizador = uid => chamar('seguirUtilizador', { uid });
export const deixarDeSeguirUtilizador = uid => chamar('deixarDeSeguirUtilizador', { uid });
export const bloquearUtilizador = uid => chamar('bloquearUtilizador', { uid });
export const desbloquearUtilizador = uid => chamar('desbloquearUtilizador', { uid });
export async function procurarPessoas(termo) {
  const r = await chamar('procurarPessoas', { termo });
  return r?.resultados ?? [];
}
export const denunciar = dados => chamar('denunciar', dados);

/** Perfil público de alguém (uma leitura). `null` = não existe OU não podes vê-lo (bloqueio). */
export async function obterPerfilPublico(uid) {
  try {
    const s = await comLimite(getDoc(doc(bd(), 'perfisPublicos', uid)), LIMITE_LEITURA_SOCIAL_MS);
    return s.exists ? converterPerfilPublico(uid, s.data()) : null;
  } catch (erro) {
    if (negado(erro)) return null;
    throw erro;
  }
}

export async function obterPerfisPublicos(uids) {
  const lista = await Promise.all([...new Set(uids)].map(uid => obterPerfilPublico(uid).catch(() => null)));
  return new Map(lista.filter(Boolean).map(p => [p.id, p]));
}

/** Relação entre `eu` e `outro`: 5 leituras por id (as regras permitem-nas mesmo que o documento não exista). */
export async function obterRelacao(eu, outro) {
  const f = bd();
  const existe = async caminho => (await getDoc(doc(f, caminho))).exists;
  const pedido = async caminho => {
    const s = await getDoc(doc(f, caminho));
    return s.exists && s.data().estado === 'PENDENTE';
  };
  const [amigo, enviado, recebido, segue, bloqueei] = await comLimite(
    Promise.all([
      existe(`amizades/${eu}_${outro}`), pedido(`pedidosAmizade/${eu}_${outro}`), pedido(`pedidosAmizade/${outro}_${eu}`),
      existe(`seguidores/${eu}_${outro}`), existe(`bloqueios/${eu}_${outro}`),
    ]),
    LIMITE_LEITURA_SOCIAL_MS,
  );
  return {
    relacao: amigo ? RELACAO.AMIGO : enviado ? RELACAO.PEDIDO_ENVIADO : recebido ? RELACAO.PEDIDO_RECEBIDO : RELACAO.NENHUMA,
    segue, bloqueei,
  };
}

/** Uma página de amigos (do mais recente ao mais antigo). */
export async function listarAmigos(uid, { cursor = null, tamanho = 30 } = {}) {
  let q = query(collection(bd(), 'amizades'), where('uid', '==', uid), orderBy('desde', 'desc'), limit(tamanho));
  if (cursor) q = query(collection(bd(), 'amizades'), where('uid', '==', uid), orderBy('desde', 'desc'), startAfter(cursor), limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_SOCIAL_MS);
  const perfis = await obterPerfisPublicos(s.docs.map(d => d.data().amigoId));
  return {
    itens: s.docs.map(d => perfis.get(d.data().amigoId)).filter(Boolean),
    cursor: s.docs[s.docs.length - 1] ?? null,
    fim: s.docs.length < tamanho,
  };
}

/**
 * Uma página de quem SEGUE `uid` (`modo` 'SEGUIDORES') ou de quem `uid` SEGUE (`modo` 'A_SEGUIR'), do mais recente ao mais antigo.
 * As regras só deixam listar as próprias relações (seguidorId/seguidoId == o teu uid), por isso só serve para o teu perfil.
 */
export async function listarSeguidores(uid, { modo = 'SEGUIDORES', cursor = null, tamanho = 30 } = {}) {
  const meu = modo === 'A_SEGUIR' ? 'seguidorId' : 'seguidoId';
  const outro = modo === 'A_SEGUIR' ? 'seguidoId' : 'seguidorId';
  const base = [collection(bd(), 'seguidores'), where(meu, '==', uid), orderBy('criadoEm', 'desc')];
  const q = cursor ? query(...base, startAfter(cursor), limit(tamanho)) : query(...base, limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_SOCIAL_MS);
  const perfis = await obterPerfisPublicos(s.docs.map(d => d.data()[outro]));
  return {
    itens: s.docs.map(d => perfis.get(d.data()[outro])).filter(Boolean),
    cursor: s.docs[s.docs.length - 1] ?? null,
    fim: s.docs.length < tamanho,
  };
}

async function listarPedidos(campo, uid, tamanho) {
  const q = query(collection(bd(), 'pedidosAmizade'), where(campo, '==', uid), where('estado', '==', 'PENDENTE'), orderBy('criadoEm', 'desc'), limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_SOCIAL_MS);
  return s.docs.map(d => {
    const p = d.data();
    return { id: d.id, de: p.de, para: p.para, deNome: p.deNome ?? 'Atleta', deAvatarUrl: p.deAvatarUrl ?? null, criadoEmMs: paraMs(p.criadoEm) };
  });
}
export const listarPedidosRecebidos = (uid, tamanho = 50) => listarPedidos('para', uid, tamanho);
export async function listarPedidosEnviados(uid, tamanho = 50) {
  const itens = await listarPedidos('de', uid, tamanho);
  const perfis = await obterPerfisPublicos(itens.map(p => p.para));
  return itens.map(p => ({ ...p, perfil: perfis.get(p.para) ?? null }));
}

export async function listarBloqueados(uid, tamanho = 200) {
  const q = query(collection(bd(), 'bloqueios'), where('bloqueadorId', '==', uid), orderBy('criadoEm', 'desc'), limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_SOCIAL_MS);
  return s.docs.map(d => ({ uid: d.data().bloqueadoId, nome: d.data().nome ?? 'Atleta', avatarUrl: d.data().avatarUrl ?? null }));
}

// ---------------------------------------------------------------------------- publicações
const refPub = id => doc(bd(), 'publicacoes', id);

/** Estado de quem vê (kule e guardada), por publicação: 2 leituras por id. */
async function estadoDoUtilizador(uid, id) {
  const [kule, guardada] = await Promise.all([
    getDoc(doc(bd(), 'publicacoes', id, 'reaccoes', uid)).then(s => s.exists).catch(() => false),
    getDoc(doc(bd(), 'utilizadores', uid, 'guardadas', id)).then(s => s.exists).catch(() => false),
  ]);
  return { gostou: kule, guardada };
}

/** Uma publicação + o estado de quem vê. `null` se não existir ou não puder ver. */
export async function obterPublicacao(id, uid) {
  try {
    const s = await comLimite(getDoc(refPub(id)), LIMITE_LEITURA_SOCIAL_MS);
    if (!s.exists) return null;
    const publicacao = converterPublicacao(id, s.data(), uid);
    if (!publicacao) return null;
    return { publicacao, ...(await estadoDoUtilizador(uid, id)) };
  } catch (erro) {
    if (negado(erro)) return null;
    throw erro;
  }
}

/**
 * Uma página do FEED (fan-out on write): lê as referências em `feeds/{uid}/itens` (mais recentes primeiro) e
 * depois cada publicação. Referências cujas publicações já não existem ou já não podes ler são apagadas do feed
 * (limpeza preguiçosa) e não aparecem.
 */
export async function carregarFeed(uid, { cursor = null, tamanho = 15 } = {}) {
  const base = [collection(bd(), `feeds/${uid}/itens`), orderBy('criadoEm', 'desc')];
  const q = cursor ? query(...base, startAfter(cursor), limit(tamanho)) : query(...base, limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_SOCIAL_MS);
  const lidos = await Promise.all(
    s.docs.map(async item => {
      const id = item.data().publicacaoId ?? item.id;
      const r = await obterPublicacao(id, uid).catch(() => undefined); // undefined = erro de rede: não limpar
      if (r === null) deleteDoc(item.ref).catch(() => {});
      return r ?? null;
    }),
  );
  return { itens: lidos.filter(Boolean), cursor: s.docs[s.docs.length - 1] ?? null, fim: s.docs.length < tamanho };
}

/**
 * Publicações de um autor (perfil). Quem não é amigo tem de pedir só as PUBLICAS (as regras recusam o resto).
 * `apenasActividades`: a aba "Actividades".
 */
export async function publicacoesDe(autorId, uid, { apenasPublicas, apenasActividades = false, cursor = null, tamanho = 12 } = {}) {
  const filtros = [where('autorId', '==', autorId)];
  if (apenasActividades) filtros.push(where('tipo', '==', 'ACTIVIDADE'));
  filtros.push(where('estado', '==', 'ACTIVA'));
  if (apenasPublicas) filtros.push(where('visibilidade', '==', 'PUBLICA'));
  const extra = cursor ? [startAfter(cursor), limit(tamanho)] : [limit(tamanho)];
  const s = await comLimite(getDocs(query(collection(bd(), 'publicacoes'), ...filtros, orderBy('criadoEm', 'desc'), ...extra)), LIMITE_LEITURA_SOCIAL_MS);
  const itens = s.docs.map(d => converterPublicacao(d.id, d.data(), uid)).filter(Boolean);
  const estados = await Promise.all(itens.map(p => estadoDoUtilizador(uid, p.id)));
  return { itens: itens.map((publicacao, i) => ({ publicacao, ...estados[i] })), cursor: s.docs[s.docs.length - 1] ?? null, fim: s.docs.length < tamanho };
}

// ----------------------------------------------------------------- criar (Functions) + média
const EXTENSOES_FOTO = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

function nomeETipo(item, i) {
  const ext = String(item.uri ?? '').split('?')[0].split('.').pop().toLowerCase();
  const marca = `${Date.now().toString(36)}${i}`;
  if (item.tipo === 'video') {
    const mov = ext === 'mov';
    return { nome: `video_${marca}.${mov ? 'mov' : 'mp4'}`, contentType: mov ? 'video/quicktime' : 'video/mp4' };
  }
  const e = EXTENSOES_FOTO[ext] ? ext : 'jpg';
  return { nome: `foto_${marca}.${e}`, contentType: EXTENSOES_FOTO[e] };
}

/**
 * Envia as fotos/vídeos para `publicacoes/{pubId}/` e devolve a lista para a Function (`midia`).
 * Se um ficheiro falhar o erro sobe: quem chama decide (guardar para tentar mais tarde).
 */
export async function enviarMidiaPublicacao(pubId, itens = []) {
  const resultado = [];
  for (let i = 0; i < itens.length; i += 1) {
    const item = itens[i];
    const { nome, contentType } = nomeETipo(item, i);
    const destino = ref(armazenamento(), `publicacoes/${pubId}/${nome}`);
    const tarefa = putFile(destino, item.uri, { contentType });
    // eslint-disable-next-line no-await-in-loop
    await comLimite(tarefa, LIMITE_ENVIO_MIDIA_MS, () => tarefa.cancel?.());
    // eslint-disable-next-line no-await-in-loop
    const url = await comLimite(getDownloadURL(destino), 20000);
    resultado.push({
      tipo: item.tipo === 'video' ? 'video' : 'imagem', caminho: destino.fullPath, url,
      largura: item.largura ?? null, altura: item.altura ?? null, duracaoSeg: item.tipo === 'video' ? item.duracaoSeg ?? null : null,
    });
  }
  return resultado;
}

export const publicarActividadeNoFeed = ({ actividadeId, texto, visibilidade, midia, detalhes }) => chamar('publicarActividade', { actividadeId, texto: texto ?? null, visibilidade, midia: midia ?? [], detalhes: detalhes ?? null });
export const publicarDicaNoFeed = ({ id, texto, visibilidade, midia }) => chamar('publicarDica', { id, texto: texto ?? null, visibilidade, midia: midia ?? [] });
export const partilharNoFeed = ({ originalId, texto }) => chamar('partilharPublicacao', { originalId, texto: texto ?? null });
export const eliminarPublicacao = id => deleteDoc(refPub(id));

/** Id novo para uma dica (tem de começar pelo uid: regras do Storage e do servidor). */
export const novoIdPublicacao = uid => `${uid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// -------------------------------------------------------------------- kule e dicas
export function darKule(pubId, uid, perfil) {
  return setDoc(doc(bd(), 'publicacoes', pubId, 'reaccoes', uid), {
    uid, nome: perfil.nome, avatarUrl: perfil.avatarUrl ?? null, criadoEm: serverTimestamp(),
  });
}
export const tirarKule = (pubId, uid) => deleteDoc(doc(bd(), 'publicacoes', pubId, 'reaccoes', uid));

/** Dicas mais recentes primeiro, em páginas. */
export async function listarComentarios(pubId, { cursor = null, tamanho = 20 } = {}) {
  const base = [collection(bd(), 'publicacoes', pubId, 'comentarios'), where('estado', '==', 'ACTIVO'), orderBy('criadoEm', 'desc')];
  const q = cursor ? query(...base, startAfter(cursor), limit(tamanho)) : query(...base, limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_SOCIAL_MS);
  return {
    itens: s.docs.map(d => converterComentario(d.id, d.data())).filter(Boolean),
    cursor: s.docs[s.docs.length - 1] ?? null,
    fim: s.docs.length < tamanho,
  };
}

export async function enviarComentario(pubId, uid, perfil, texto) {
  const autor = { nome: perfil.nome, avatarUrl: perfil.avatarUrl ?? null };
  const r = await addDoc(collection(bd(), 'publicacoes', pubId, 'comentarios'), {
    autorId: uid, autor, texto, estado: 'ACTIVO', criadoEm: serverTimestamp(),
  });
  return { id: r.id, utilizador: { id: uid, ...autor }, texto, data: new Date().toISOString() };
}
export const eliminarComentario = (pubId, comentarioId) => deleteDoc(doc(bd(), 'publicacoes', pubId, 'comentarios', comentarioId));

// ----------------------------------------------------------------- guardar e ocultar
export const guardarPublicacao = (uid, id) => setDoc(doc(bd(), 'utilizadores', uid, 'guardadas', id), { publicacaoId: id, em: serverTimestamp() });
export const desguardarPublicacao = (uid, id) => deleteDoc(doc(bd(), 'utilizadores', uid, 'guardadas', id));
export const ocultarPublicacao = (uid, id) => setDoc(doc(bd(), 'utilizadores', uid, 'ocultas', id), { publicacaoId: id, em: serverTimestamp() });

/** As ocultas do utilizador (até 500; só serve para filtrar o feed). */
export async function listarOcultas(uid) {
  const s = await comLimite(getDocs(query(collection(bd(), 'utilizadores', uid, 'ocultas'), limit(500))), LIMITE_LEITURA_SOCIAL_MS);
  return new Set(s.docs.map(d => d.id));
}

export async function listarGuardadas(uid, { cursor = null, tamanho = 15 } = {}) {
  const base = [collection(bd(), 'utilizadores', uid, 'guardadas'), orderBy('em', 'desc')];
  const q = cursor ? query(...base, startAfter(cursor), limit(tamanho)) : query(...base, limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_SOCIAL_MS);
  const lidos = await Promise.all(s.docs.map(d => obterPublicacao(d.data().publicacaoId ?? d.id, uid).catch(() => undefined).then(r => {
    if (r === null) deleteDoc(d.ref).catch(() => {});
    return r ?? null;
  })));
  return { itens: lidos.filter(Boolean), cursor: s.docs[s.docs.length - 1] ?? null, fim: s.docs.length < tamanho };
}

// ----------------------------------------------------------------------------- ranking
export async function obterRanking(periodo) {
  const s = await comLimite(getDoc(doc(bd(), 'rankings', periodo)), LIMITE_LEITURA_SOCIAL_MS);
  return s.exists ? s.data() : null;
}
export async function obterMinhaPosicao(uid, periodo) {
  const s = await comLimite(getDoc(doc(bd(), 'rankings', periodo, 'posicoes', uid)), LIMITE_LEITURA_SOCIAL_MS);
  return s.exists ? s.data() : null;
}

