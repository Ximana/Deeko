import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Armazenamento LOCAL das actividades (offline-first, Fase 3).
 *
 * Concluir uma actividade grava PRIMEIRO aqui; só depois a sincronização
 * (`sincronizacao.js`) a envia ao Firestore. Por isso é este módulo que garante
 * que nada se perde sem rede.
 *
 * Como o AsyncStorage tem limites (Android: ~6 MB no total e valores > ~2 MB não
 * se conseguem ler), NUNCA se guarda uma actividade inteira numa só chave:
 *
 *   @deeko/act/{id}            cabeçalho (modelo local, sem pontos)
 *   @deeko/act/{id}/s/{n}      segmento do percurso (~25 KB, os mesmos do Firestore)
 *   @deeko/actIdx/{uid}        FILA: o que falta enviar/eliminar no servidor
 *   @deeko/actCache/{uid}      últimas actividades vistas do servidor (para a lista offline)
 *   @deeko/actMigrado/{uid}    "1" depois de migrado o histórico antigo
 *
 * Todas as leituras toleram dados em falta ou corrompidos (devolvem o valor
 * "vazio") - o armazenamento local nunca deve impedir a app de arrancar.
 */

const P = '@deeko';
export const chaves = {
  cabecalho: id => `${P}/act/${id}`,
  segmento: (id, n) => `${P}/act/${id}/s/${n}`,
  indice: uid => `${P}/actIdx/${uid}`,
  cache: uid => `${P}/actCache/${uid}`,
  migrado: uid => `${P}/actMigrado/${uid}`,
};

export const MAX_CACHE = 50;

// ---------------------------------------------------------------------------
// Exclusão mútua por chave: o motor de sincronização e a interface alteram o
// mesmo índice - sem isto, duas escritas seguidas podiam "perder" uma delas.
// ---------------------------------------------------------------------------
const filas = new Map();
function comExclusao(chave, tarefa) {
  const anterior = filas.get(chave) ?? Promise.resolve();
  const proxima = anterior.catch(() => {}).then(tarefa);
  filas.set(chave, proxima);
  proxima.catch(() => {}).finally(() => {
    if (filas.get(chave) === proxima) filas.delete(chave);
  });
  return proxima;
}

async function lerJSON(chave, omissao) {
  try {
    const texto = await AsyncStorage.getItem(chave);
    if (!texto) return omissao;
    const valor = JSON.parse(texto);
    return valor ?? omissao;
  } catch {
    return omissao;
  }
}

// ---------------------------------------------------------------------------
// Actividades concluídas (cabeçalho + segmentos)
// ---------------------------------------------------------------------------

/**
 * Grava o cabeçalho e TODOS os segmentos numa só operação (`multiSet`, atómica).
 * LANÇA se não conseguir (sem espaço, por exemplo): quem chama tem de saber que
 * a actividade NÃO ficou guardada e não pode apagar a gravação em curso.
 */
export async function guardarActividadeLocal(actividade, segmentos) {
  const pares = [[chaves.cabecalho(actividade.id), JSON.stringify(actividade)]];
  segmentos.forEach(s => pares.push([chaves.segmento(actividade.id, s.n), JSON.stringify(s)]));
  await AsyncStorage.multiSet(pares);
}

export const lerActividadeLocal = id => lerJSON(chaves.cabecalho(id), null);

export async function lerSegmentosLocais(id, numSegmentos) {
  if (!numSegmentos) return [];
  const ks = Array.from({ length: numSegmentos }, (_, n) => chaves.segmento(id, n));
  try {
    const pares = await AsyncStorage.multiGet(ks);
    return pares.map(([, texto]) => (texto ? JSON.parse(texto) : null));
  } catch {
    return ks.map(() => null);
  }
}

export async function removerActividadeLocal(id) {
  try {
    const cab = await lerActividadeLocal(id);
    const n = cab?.resumoPercurso?.numSegmentos ?? 0;
    const ks = [chaves.cabecalho(id), ...Array.from({ length: n }, (_, i) => chaves.segmento(id, i))];
    await AsyncStorage.multiRemove(ks);
  } catch {
    // melhor esforço
  }
}

// ---------------------------------------------------------------------------
// Fila (índice por utilizador)
// ---------------------------------------------------------------------------
// Entrada: { id, accao: 'ENVIAR' | 'ELIMINAR', estado: 'PENDENTE' | 'REJEITADA',
//            tentativas, proximaTentativaMs, erro, criadoMs }

export const ACCAO = { ENVIAR: 'ENVIAR', ELIMINAR: 'ELIMINAR' };
export const ESTADO_FILA = { PENDENTE: 'PENDENTE', REJEITADA: 'REJEITADA' };

export const lerIndice = async uid => {
  const lido = await lerJSON(chaves.indice(uid), []);
  return Array.isArray(lido) ? lido : [];
};

/** Lê, transforma e grava o índice sem que outra alteração se intrometa. */
export function alterarIndice(uid, transformar) {
  return comExclusao(chaves.indice(uid), async () => {
    const actual = await lerIndice(uid);
    const novo = transformar(actual);
    if (novo === actual) return actual;
    await AsyncStorage.setItem(chaves.indice(uid), JSON.stringify(novo));
    return novo;
  });
}

const mesma = (a, id, accao) => a.id === id && (accao == null || a.accao === accao);

/** Acrescenta (ou substitui a de igual id+acção) - nunca duplica. */
export function adicionarEntrada(uid, { id, accao = ACCAO.ENVIAR, agora = Date.now() }) {
  return alterarIndice(uid, actual => [
    ...actual.filter(e => !mesma(e, id, accao)),
    { id, accao, estado: ESTADO_FILA.PENDENTE, tentativas: 0, proximaTentativaMs: 0, erro: null, criadoMs: agora },
  ]);
}

export const removerEntrada = (uid, id, accao) => alterarIndice(uid, actual => actual.filter(e => !mesma(e, id, accao)));

export const actualizarEntrada = (uid, id, accao, alteracoes) =>
  alterarIndice(uid, actual => actual.map(e => (mesma(e, id, accao) ? { ...e, ...alteracoes } : e)));

// ---------------------------------------------------------------------------
// Cache da lista do servidor
// ---------------------------------------------------------------------------

export const lerCache = async uid => {
  const lido = await lerJSON(chaves.cache(uid), []);
  return Array.isArray(lido) ? lido : [];
};

/** Substitui a cache pelas `itens` mais recentes (já convertidas e sem `splits`). */
export async function guardarCache(uid, itens) {
  try {
    await AsyncStorage.setItem(chaves.cache(uid), JSON.stringify(itens.slice(0, MAX_CACHE)));
  } catch {
    // cache é só optimização
  }
}

/** Junta/actualiza itens na cache, mantendo a ordem por início (mais recente primeiro). */
export function mesclarNaCache(uid, itens) {
  return comExclusao(chaves.cache(uid), async () => {
    const actual = await lerCache(uid);
    const ids = new Set(itens.map(i => i.id));
    const juntos = [...itens, ...actual.filter(i => !ids.has(i.id))].sort((a, b) => (b.inicioMs ?? 0) - (a.inicioMs ?? 0));
    await guardarCache(uid, juntos);
  });
}

/**
 * Depois de ler a 1.ª página do servidor: a página manda no que é recente (o que lá não
 * está foi eliminado noutro sítio) e a cache só conserva o que é mais antigo que ela.
 * Se a página não estava cheia (`fim`), o servidor tem tudo e a cache é substituída.
 */
export function reconciliarCache(uid, pagina, fim) {
  return comExclusao(chaves.cache(uid), async () => {
    const actual = await lerCache(uid);
    const maisAntigo = pagina.length ? Math.min(...pagina.map(i => i.inicioMs ?? 0)) : Infinity;
    const antigas = fim ? [] : actual.filter(i => (i.inicioMs ?? 0) < maisAntigo && !pagina.some(p => p.id === i.id));
    const juntos = [...pagina, ...antigas].sort((a, b) => (b.inicioMs ?? 0) - (a.inicioMs ?? 0));
    await guardarCache(uid, juntos);
  });
}

export function removerDaCache(uid, id) {
  return comExclusao(chaves.cache(uid), async () => {
    const actual = await lerCache(uid);
    if (actual.some(i => i.id === id)) await guardarCache(uid, actual.filter(i => i.id !== id));
  });
}

// ---------------------------------------------------------------------------
// Restos da Fase 3: pontos somados no telemóvel (apagados na Fase 4)
// ---------------------------------------------------------------------------

/**
 * Até à Fase 3 a app somava pontos AQUI, neste telemóvel (`@deeko/progresso/{uid}` e a lista
 * `@deeko/actCreditadas/{uid}`). Desde a Fase 4 só o servidor credita: estes dados são lixo e
 * podiam até confundir. Decisão tomada: PERDEM-SE (ainda é pré-lançamento) em vez de se
 * importarem - importar seria dar ao telemóvel a palavra sobre pontos, que é o que a Fase 4 tira.
 * Idempotente e barato: pode correr sempre que se entra na conta.
 */
export async function limparProgressoLocalLegado(uid) {
  try {
    await AsyncStorage.multiRemove([`${P}/progresso/${uid}`, `${P}/actCreditadas/${uid}`]);
  } catch {
    // melhor esforço
  }
}

// ---------------------------------------------------------------------------
// Migração e limpeza
// ---------------------------------------------------------------------------

export const migracaoFeita = async uid => (await AsyncStorage.getItem(chaves.migrado(uid)).catch(() => null)) === '1';
export const marcarMigracaoFeita = uid => AsyncStorage.setItem(chaves.migrado(uid), '1').catch(() => {});

/** Apaga TUDO o que é local deste utilizador (eliminar conta). */
export async function limparDadosLocais(uid) {
  try {
    const indice = await lerIndice(uid);
    await Promise.all([...new Set(indice.map(e => e.id))].map(removerActividadeLocal));
    await AsyncStorage.multiRemove([chaves.indice(uid), chaves.cache(uid), chaves.migrado(uid)]);
    await limparProgressoLocalLegado(uid);
  } catch {
    // melhor esforço
  }
}

export default {
  guardarActividadeLocal,
  lerActividadeLocal,
  lerSegmentosLocais,
  removerActividadeLocal,
  lerIndice,
  adicionarEntrada,
  removerEntrada,
  actualizarEntrada,
  lerCache,
  mesclarNaCache,
  removerDaCache,
  limparDadosLocais,
};
