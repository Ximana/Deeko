import {
  collection, collectionGroup, doc, getDoc, getDocs, limit, orderBy, query, startAfter, where, endAt, startAt,
} from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { deleteObject, getDownloadURL, putFile, ref } from '@react-native-firebase/storage';
import { armazenamento, bd, funcoes } from './inicializacao';
import { codigoDoErro, criarErro } from './erros';
import { comLimite } from './limite';
import {
  converterEvento, converterInscrito, converterKamone, converterMatanga, ordenarKamones, normalizarCodigoMatanga,
} from '../../utils/comunidade';
import { normalizar } from '../../utils/localizacao';
import { converterFinanceiro, converterRepasse } from '../../utils/eventosPagos';

/**
 * Matanga e eventos (Fase 9; pagos na Fase 13) - acesso ao Firestore, às Functions e ao Storage.
 *
 * REGRA DE OURO: o cliente SÓ LÊ. Entrar, sair, convidar, remover, inscrever, presença e pontos passam por Cloud Functions
 * (firestore.rules nega toda a escrita): é isso que garante o limite de vagas, os contadores e os pontos pagos uma só vez.
 * O cliente apenas envia a capa/banner para o Storage (antes de pedir a criação).
 *
 * Paginação: `limit` + cursor `startAfter` (o cursor é o último documento lido). Nunca se carrega "tudo".
 */
export const LIMITE_LEITURA_COMUNIDADE_MS = 12000;
const LIMITE_ENVIO_IMAGEM_MS = 90000;
const CODIGOS_DO_SERVIDOR = ['functions/failed-precondition', 'functions/not-found', 'functions/permission-denied', 'functions/invalid-argument', 'functions/resource-exhausted', 'functions/already-exists'];

async function chamar(nome, dados) {
  try {
    const r = await httpsCallable(funcoes(), nome)(dados);
    return r.data;
  } catch (erro) {
    if (CODIGOS_DO_SERVIDOR.includes(codigoDoErro(erro)) && erro.message) {
      const novo = criarErro('app/servidor', erro.message);
      novo.originalCode = codigoDoErro(erro);
      throw novo;
    }
    throw erro;
  }
}

const negado = erro => /permission-denied/.test(codigoDoErro(erro) ?? '') || /permission-denied/.test(String(erro?.message ?? ''));
const existe = s => (typeof s.exists === 'function' ? s.exists() : s.exists);

// ================================================================================ MATANGA
/** Estado do próprio utilizador numa Matanga: papel (se for Kamone) + convite/pedido pendente. 2 leituras. */
async function relacaoComMatanga(uid, id) {
  const f = bd();
  const [k, p] = await Promise.all([
    getDoc(doc(f, 'matangas', id, 'kamones', uid)).catch(() => null),
    getDoc(doc(f, 'matangas', id, 'pedidos', uid)).catch(() => null),
  ]);
  return {
    papel: k && existe(k) ? k.data().papel ?? 'MEMBRO' : null,
    convite: p && existe(p) && p.data().tipo === 'CONVITE' ? p.data() : null,
    pedido: !!(p && existe(p) && p.data().tipo === 'PEDIDO'),
  };
}

/** Uma Matanga + a minha relação com ela. `null` = não existe ou já não está disponível. */
export async function obterMatanga(uid, id) {
  try {
    const s = await comLimite(getDoc(doc(bd(), 'matangas', id)), LIMITE_LEITURA_COMUNIDADE_MS);
    if (!existe(s)) return null;
    const rel = await relacaoComMatanga(uid, id);
    return converterMatanga(id, s.data(), { papel: rel.papel, convite: rel.convite, pedido: rel.pedido });
  } catch (erro) {
    if (negado(erro)) return null;
    throw erro;
  }
}

/** Convites e pertenças do utilizador, em paralelo: [matangaId] das Matangas onde é Kamone / foi convidado. */
async function idsDasMinhasMatangas(uid) {
  const s = await comLimite(getDocs(query(collectionGroup(bd(), 'kamones'), where('uid', '==', uid), limit(100))), LIMITE_LEITURA_COMUNIDADE_MS);
  return s.docs.map(d => ({ id: d.data().matangaId ?? d.ref.parent.parent.id, papel: d.data().papel ?? 'MEMBRO' }));
}

async function carregarMatangas(uid, ids) {
  const lidas = await Promise.all(ids.map(async ({ id, papel, convite }) => {
    try {
      const s = await getDoc(doc(bd(), 'matangas', id));
      return existe(s) ? converterMatanga(id, s.data(), { papel: papel ?? null, convite: convite ?? null }) : null;
    } catch {
      return null; // já não tens acesso (removida, em revisão)
    }
  }));
  return lidas.filter(Boolean);
}

/** As Matangas onde sou Kamone (mais recentes primeiro). */
export async function listarMinhasMatangas(uid) {
  const ids = await idsDasMinhasMatangas(uid);
  const lista = await carregarMatangas(uid, ids);
  return lista.sort((a, b) => (b.criadoEmMs ?? 0) - (a.criadoEmMs ?? 0));
}

/** Convites pendentes para mim. */
export async function listarMeusConvites(uid) {
  const s = await comLimite(getDocs(query(collectionGroup(bd(), 'pedidos'), where('uid', '==', uid), limit(50))), LIMITE_LEITURA_COMUNIDADE_MS);
  const convites = s.docs.filter(d => d.data().tipo === 'CONVITE').map(d => ({ id: d.data().matangaId ?? d.ref.parent.parent.id, convite: d.data() }));
  const lista = await carregarMatangas(uid, convites);
  return lista.filter(m => m.estado === 'ACTIVA');
}

/**
 * Descobrir: as Matangas ACTIVAS mais cheias primeiro (ou por nome, se houver `termo`: pesquisa por prefixo do nome).
 * `meus` (Map id -> papel) marca onde já sou Kamone.
 */
export async function listarMatangas(uid, { cursor = null, tamanho = 20, termo = '', meus = new Map() } = {}) {
  const t = normalizar(termo);
  const col = collection(bd(), 'matangas');
  const base = t
    ? [col, where('estado', '==', 'ACTIVA'), orderBy('nomeNormalizado', 'asc'), startAt(t), endAt(`${t}\uf8ff`)]
    : [col, where('estado', '==', 'ACTIVA'), orderBy('numKamones', 'desc')];
  const q = cursor ? query(...base, startAfter(cursor), limit(tamanho)) : query(...base, limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_COMUNIDADE_MS);
  return {
    itens: s.docs.map(d => converterMatanga(d.id, d.data(), { papel: meus.get(d.id) ?? null })),
    cursor: s.docs[s.docs.length - 1] ?? null,
    fim: s.docs.length < tamanho,
  };
}

/** Kamones (só quem é Kamone consegue ler). */
export async function listarKamones(matangaId, { cursor = null, tamanho = 50 } = {}) {
  const col = collection(bd(), 'matangas', matangaId, 'kamones');
  const q = cursor ? query(col, orderBy('desde', 'asc'), startAfter(cursor), limit(tamanho)) : query(col, orderBy('desde', 'asc'), limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_COMUNIDADE_MS);
  return { itens: ordenarKamones(s.docs.map(d => converterKamone(d.id, d.data()))), cursor: s.docs[s.docs.length - 1] ?? null, fim: s.docs.length < tamanho };
}

/** Pedidos de entrada por decidir (administradores). */
export async function listarPedidosDaMatanga(matangaId, tamanho = 50) {
  const q = query(collection(bd(), 'matangas', matangaId, 'pedidos'), where('tipo', '==', 'PEDIDO'), orderBy('criadoEm', 'desc'), limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_COMUNIDADE_MS);
  return s.docs.map(d => ({ id: d.id, nome: d.data().nome ?? 'Atleta', avatarUrl: d.data().avatarUrl ?? null }));
}

/** Código de convite (só Kamones leem). */
export async function obterCodigoDaMatanga(matangaId) {
  try {
    const s = await getDoc(doc(bd(), 'matangas', matangaId, 'segredos', 'codigo'));
    return existe(s) ? s.data().codigo ?? null : null;
  } catch (erro) {
    if (negado(erro)) return null;
    throw erro;
  }
}

export const criarMatanga = dados => chamar('criarMatanga', dados);
export const editarMatanga = (matangaId, dados) => chamar('editarMatanga', { matangaId, ...dados });
export const entrarNaMatanga = matangaId => chamar('entrarMatanga', { matangaId });
export const entrarNaMatangaPorCodigo = codigo => {
  const canonico = normalizarCodigoMatanga(codigo);
  if (!canonico) return Promise.reject(criarErro('app/servidor', 'Código inválido. Tem 6 letras/números, ex.: MAT-7QK2XD.'));
  return chamar('entrarMatangaPorCodigo', { codigo: canonico });
};
export const sairDaMatanga = matangaId => chamar('sairMatanga', { matangaId });
export const cancelarPedidoDeEntrada = matangaId => chamar('cancelarPedidoMatanga', { matangaId });
export const convidarKamone = (matangaId, uid) => chamar('convidarKamone', { matangaId, uid });
export const aceitarConvite = matangaId => chamar('responderConviteMatanga', { matangaId, aceitar: true });
export const recusarConvite = matangaId => chamar('responderConviteMatanga', { matangaId, aceitar: false });
export const aceitarPedidoDeEntrada = (matangaId, uid) => chamar('responderPedidoMatanga', { matangaId, uid, aceitar: true });
export const recusarPedidoDeEntrada = (matangaId, uid) => chamar('responderPedidoMatanga', { matangaId, uid, aceitar: false });
export const removerKamoneDaMatanga = (matangaId, uid) => chamar('removerKamone', { matangaId, uid });
export const definirPapelDoKamone = (matangaId, uid, papel) => chamar('definirPapelKamone', { matangaId, uid, papel });
export const transferirPosseDaMatanga = (matangaId, uid) => chamar('transferirPosseMatanga', { matangaId, uid });
export const renovarCodigoDaMatanga = matangaId => chamar('renovarCodigoMatanga', { matangaId });
export const eliminarMatanga = matangaId => chamar('eliminarMatanga', { matangaId });

/** Envia a capa (JPEG já reduzido) para `matangas/{id}/capa_<ts>.jpg` e devolve o URL. */
export async function enviarCapaDaMatanga(matangaId, uriLocal) {
  const destino = ref(armazenamento(), `matangas/${matangaId}/capa_${Date.now()}.jpg`);
  const tarefa = putFile(destino, uriLocal, { contentType: 'image/jpeg' });
  await comLimite(tarefa, LIMITE_ENVIO_IMAGEM_MS, () => tarefa.cancel?.());
  return { url: await comLimite(getDownloadURL(destino), 20000), caminho: destino.fullPath };
}

/** Caminho do ficheiro no Storage a partir do URL de descarga (`.../o/matangas%2Fx%2Fcapa_1.jpg?alt=media`). */
export const caminhoDoUrl = url => {
  const m = /\/o\/([^?]+)/.exec(String(url ?? ''));
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
};

/** Apaga uma capa/banner antigo (melhor esforço: nunca falha a operação principal). */
export const apagarImagemAntiga = async url => {
  const caminho = caminhoDoUrl(url);
  if (!caminho || !/^(matangas|eventos)\//.test(caminho)) return;
  try {
    await deleteObject(ref(armazenamento(), caminho));
  } catch {
    // ficheiro já apagado ou sem permissão: sem importância
  }
};

// ================================================================================ EVENTOS
async function minhaInscricao(uid, eventoId) {
  try {
    const s = await getDoc(doc(bd(), 'eventos', eventoId, 'inscritos', uid));
    return existe(s) ? s.data() : null;
  } catch {
    return null;
  }
}

/** Um evento + a minha inscrição. `null` = não existe ou não tenho acesso (ex.: só para Kamones e já saí). */
export async function obterEvento(uid, id) {
  try {
    const s = await comLimite(getDoc(doc(bd(), 'eventos', id)), LIMITE_LEITURA_COMUNIDADE_MS);
    if (!existe(s)) return null;
    return converterEvento(id, s.data(), { inscricao: await minhaInscricao(uid, id), uid });
  } catch (erro) {
    if (negado(erro)) return null;
    throw erro;
  }
}

async function comInscricoes(uid, docs) {
  const inscricoes = await Promise.all(docs.map(d => minhaInscricao(uid, d.id)));
  return docs.map((d, i) => converterEvento(d.id, d.data(), { inscricao: inscricoes[i], uid }));
}

/** Próximos eventos públicos (a começar por hoje; os já terminados saem). */
export async function listarEventos(uid, { cursor = null, tamanho = 20 } = {}) {
  const desde = new Date(Date.now() - 6 * 3600 * 1000); // ainda a decorrer ou acabados de começar
  const base = [collection(bd(), 'eventos'), where('visibilidade', '==', 'PUBLICO'), where('data', '>=', desde), orderBy('data', 'asc')];
  const q = cursor ? query(...base, startAfter(cursor), limit(tamanho)) : query(...base, limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_COMUNIDADE_MS);
  return { itens: await comInscricoes(uid, s.docs), cursor: s.docs[s.docs.length - 1] ?? null, fim: s.docs.length < tamanho };
}

/** Eventos de uma Matanga: se sou Kamone vejo todos; senão só os públicos. */
export async function listarEventosDaMatanga(uid, matangaId, { souKamone = false, tamanho = 20 } = {}) {
  const filtros = souKamone ? [where('matangaId', '==', matangaId)] : [where('matangaId', '==', matangaId), where('visibilidade', '==', 'PUBLICO')];
  const q = query(collection(bd(), 'eventos'), ...filtros, orderBy('data', 'desc'), limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_COMUNIDADE_MS);
  return comInscricoes(uid, s.docs);
}

/** Os eventos em que estou inscrito (collectionGroup por uid) - mais recentes primeiro. */
export async function listarMeusEventos(uid, tamanho = 50) {
  const s = await comLimite(getDocs(query(collectionGroup(bd(), 'inscritos'), where('uid', '==', uid), limit(tamanho))), LIMITE_LEITURA_COMUNIDADE_MS);
  const lidos = await Promise.all(s.docs.map(async i => {
    const eventoId = i.data().eventoId ?? i.ref.parent.parent.id;
    try {
      const e = await getDoc(doc(bd(), 'eventos', eventoId));
      return existe(e) ? converterEvento(eventoId, e.data(), { inscricao: i.data(), uid }) : null;
    } catch {
      return null; // perdi o acesso (saí da Matanga): o servidor também já retirou a inscrição
    }
  }));
  return lidos.filter(Boolean).sort((a, b) => (b.dataMs ?? 0) - (a.dataMs ?? 0));
}

/** Quem está inscrito (só inscritos e organizador leem). */
export async function listarInscritos(eventoId, { cursor = null, tamanho = 50 } = {}) {
  const col = collection(bd(), 'eventos', eventoId, 'inscritos');
  const q = cursor ? query(col, orderBy('inscritoEm', 'asc'), startAfter(cursor), limit(tamanho)) : query(col, orderBy('inscritoEm', 'asc'), limit(tamanho));
  const s = await comLimite(getDocs(q), LIMITE_LEITURA_COMUNIDADE_MS);
  return { itens: s.docs.map(d => converterInscrito(d.id, d.data())), cursor: s.docs[s.docs.length - 1] ?? null, fim: s.docs.length < tamanho };
}

/** Código de presença (só o organizador lê). */
export async function obterCodigoDePresenca(eventoId) {
  try {
    const s = await getDoc(doc(bd(), 'eventos', eventoId, 'segredos', 'presenca'));
    return existe(s) ? s.data().codigo ?? null : null;
  } catch (erro) {
    if (negado(erro)) return null;
    throw erro;
  }
}

/**
 * O dinheiro de um evento pago (só o organizador lê): o que se arrecadou e o repasse. Sem acesso ou sem documento = `null`.
 * O organizador não escreve nada aqui: os valores vêm do servidor (webhook de pagamento, reembolsos e repasse).
 */
export async function obterFinanceiroDoEvento(eventoId) {
  const ler = async caminho => {
    try {
      const s = await getDoc(doc(bd(), ...caminho));
      return existe(s) ? s.data() : null;
    } catch (erro) {
      if (negado(erro)) return null;
      throw erro;
    }
  };
  const [financeiro, repasse] = await Promise.all([
    ler(['eventos', eventoId, 'segredos', 'financeiro']),
    ler(['repasses', eventoId]),
  ]);
  return { financeiro: converterFinanceiro(financeiro), repasse: converterRepasse(repasse) };
}

export const criarEvento = dados => chamar('criarEvento', dados);
export const editarEvento = (eventoId, dados) => chamar('editarEvento', { eventoId, ...dados });
export const cancelarEvento = (eventoId, motivo = null) => chamar('cancelarEvento', { eventoId, motivo });
export const inscreverNoEvento = eventoId => chamar('inscreverEvento', { eventoId });
export const cancelarInscricaoNoEvento = eventoId => chamar('cancelarInscricaoEvento', { eventoId });
export const aprovarInscricao = (eventoId, uid) => chamar('decidirInscricaoEvento', { eventoId, uid, aceitar: true });
export const recusarInscricao = (eventoId, uid) => chamar('decidirInscricaoEvento', { eventoId, uid, aceitar: false });
export const confirmarPresencaPorLocalizacao = (eventoId, posicao) => chamar('confirmarPresencaEvento', {
  eventoId, metodo: 'LOCALIZACAO', latitude: posicao.latitude, longitude: posicao.longitude, precisao: posicao.precisao, timestampMs: posicao.timestampMs,
});
export const confirmarPresencaPorCodigo = (eventoId, codigo) => chamar('confirmarPresencaEvento', { eventoId, metodo: 'CODIGO', codigo: String(codigo ?? '').trim() });
export const marcarPresencaDe = (eventoId, uid) => chamar('marcarPresencaEvento', { eventoId, uid });
export const renovarCodigoDePresenca = eventoId => chamar('renovarCodigoPresencaEvento', { eventoId });

export async function enviarBannerDoEvento(eventoId, uriLocal) {
  const destino = ref(armazenamento(), `eventos/${eventoId}/banner_${Date.now()}.jpg`);
  const tarefa = putFile(destino, uriLocal, { contentType: 'image/jpeg' });
  await comLimite(tarefa, LIMITE_ENVIO_IMAGEM_MS, () => tarefa.cancel?.());
  return { url: await comLimite(getDownloadURL(destino), 20000), caminho: destino.fullPath };
}

/** Denúncia de uma Matanga (Fase 7 `denunciar` com `alvoTipo: 'MATANGA'`). */
export const denunciarMatanga = ({ matangaId, motivo, detalhe = null }) => chamar('denunciar', { alvoTipo: 'MATANGA', alvoId: matangaId, motivo, detalhe });
