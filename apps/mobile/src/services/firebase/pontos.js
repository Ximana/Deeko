import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter } from '@react-native-firebase/firestore';
import { bd } from './inicializacao';
import { comLimite } from './limite';
import { normalizarRegras, REGRAS_PONTUACAO_OMISSAO } from '../../utils/regrasPontuacao';

/**
 * Pontos no Firestore (Fase 4) - SÓ LEITURA. Quem escreve é o servidor (Cloud Functions).
 * Regras em firestore.rules.
 *
 *   configuracao/regrasPontuacao             regras de pontuação (autenticados lêem; só admin escreve)
 *   utilizadores/{uid}/transaccoes/{id}      LIVRO de pontos (o dono lê; ninguém escreve do cliente)
 *   utilizadores/{uid}                       saldoPontos, distanciaTotalKm... (ver ContextoAutenticacao)
 *
 * O saldo mostrado em qualquer ecrã vem de `utilizadores/{uid}.saldoPontos`, que o servidor
 * actualiza NA MESMA transacção que acrescenta ao livro: o extracto bate sempre com o saldo.
 */

export const COLECAO_REGRAS = 'configuracao';
export const DOC_REGRAS = 'regrasPontuacao';
export const SUBCOLECAO_TRANSACCOES = 'transaccoes';
export const TAMANHO_PAGINA_TRANSACCOES = 30;
export const LIMITE_LEITURA_MS = 12000;

// ------------------------------------------------------------------ regras
let regrasEmCache = REGRAS_PONTUACAO_OMISSAO;
let regrasLidasEm = 0;
const VALIDADE_CACHE_MS = 10 * 60 * 1000;
let emCurso = null;

/** Regras que há agora (as lidas do servidor, ou as por omissão). Síncrono: nunca bloqueia a UI. */
export const regrasPontuacaoActuais = () => regrasEmCache;

/**
 * Lê `configuracao/regrasPontuacao` (no máximo de 10 em 10 min). Nunca lança: sem rede, ou com o
 * documento por criar, ficam as regras por omissão. Chama-se ao entrar e ao concluir uma actividade.
 */
export function carregarRegrasPontuacao({ forcar = false } = {}) {
  if (!forcar && Date.now() - regrasLidasEm < VALIDADE_CACHE_MS) return Promise.resolve(regrasEmCache);
  if (emCurso) return emCurso;
  emCurso = comLimite(getDoc(doc(bd(), COLECAO_REGRAS, DOC_REGRAS)), 6000)
    .then(snapshot => {
      regrasEmCache = normalizarRegras(snapshot.exists() ? snapshot.data() : null);
      regrasLidasEm = Date.now();
      return regrasEmCache;
    })
    .catch(() => regrasEmCache)
    .finally(() => {
      emCurso = null;
    });
  return emCurso;
}

/** Para testes e para terminar sessão. */
export function reporRegrasPontuacao() {
  regrasEmCache = REGRAS_PONTUACAO_OMISSAO;
  regrasLidasEm = 0;
  emCurso = null;
}

// ------------------------------------------------------------- livro de pontos
const paraMs = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : v && typeof v.toDate === 'function' ? v.toDate().getTime() : null);

/** Documento do livro -> o que os ecrãs usam (`data` em ISO, como no resto da app). */
export function converterTransaccao(snapshot) {
  const d = snapshot.data() ?? {};
  const quando = paraMs(d.ocorreuEm) ?? paraMs(d.criadoEm);
  return {
    id: snapshot.id,
    tipo: d.tipo,
    pontos: d.pontos ?? 0,
    saldoApos: d.saldoApos ?? null,
    descricao: d.descricao ?? d.tipo ?? '',
    actividadeId: d.actividadeId ?? null,
    seq: d.seq ?? 0,
    data: quando != null ? new Date(quando).toISOString() : null,
    // Cursor para a página seguinte (não se usa fora do serviço).
    _snapshot: snapshot,
  };
}

const colecaoTransaccoes = uid => collection(bd(), 'utilizadores', uid, SUBCOLECAO_TRANSACCOES);

/**
 * Primeira página do extracto em TEMPO REAL (mais recentes primeiro): quando a Function termina
 * de validar uma actividade, o movimento aparece sozinho. `aoReceber({ itens, fim, daCache })`.
 */
export function observarTransaccoes(uid, aoReceber, aoErro, { limite = TAMANHO_PAGINA_TRANSACCOES } = {}) {
  return onSnapshot(
    query(colecaoTransaccoes(uid), orderBy('seq', 'desc'), limit(limite)),
    snapshot =>
      aoReceber({
        itens: snapshot.docs.map(converterTransaccao),
        fim: snapshot.docs.length < limite,
        daCache: !!snapshot.metadata?.fromCache,
      }),
    aoErro,
  );
}

/** Página seguinte, a partir do último item já mostrado. */
export async function listarTransaccoes({ uid, depoisDe = null, limite = TAMANHO_PAGINA_TRANSACCOES }) {
  const restricoes = [orderBy('seq', 'desc')];
  if (depoisDe) restricoes.push(startAfter(depoisDe._snapshot ?? depoisDe));
  restricoes.push(limit(limite));
  const snapshot = await comLimite(getDocs(query(colecaoTransaccoes(uid), ...restricoes)), LIMITE_LEITURA_MS);
  return { itens: snapshot.docs.map(converterTransaccao), fim: snapshot.docs.length < limite };
}
