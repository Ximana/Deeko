import {
  collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, deleteDoc, where, writeBatch,
} from '@react-native-firebase/firestore';
import { bd } from './inicializacao';
import { comLimite } from './limite';

/**
 * Lista de notificações in-app (Fase 8):  utilizadores/{uid}/notificacoes/{id}
 *
 * Quem CRIA são as Cloud Functions (gatilhos de cada módulo, functions/notificacoes/): o cliente só lê, marca
 * como lida (`lida` false -> true + `lidaEm`) e apaga - é o que firestore.rules permite. O texto e o destino
 * ao tocar (`ecra` + `params`) vêm prontos do servidor.
 *
 * O contador de "não lidas" é uma consulta (`lida == false`, no máximo LIMITE_NAO_LIDAS): em tempo real, sem
 * um contador que pudesse sair de sincronia. Acima do limite mostra-se "99+".
 */
export const SUBCOLECAO_NOTIFICACOES = 'notificacoes';
export const LIMITE_NAO_LIDAS = 99;
export const TAMANHO_PAGINA_NOTIFICACOES = 30;
export const LIMITE_MAXIMO_NOTIFICACOES = 300;
const LOTE_MARCAR = 400; // um lote do Firestore aceita 500 escritas

const colecao = uid => collection(bd(), 'utilizadores', uid, SUBCOLECAO_NOTIFICACOES);
const caminho = (uid, id) => doc(bd(), 'utilizadores', uid, SUBCOLECAO_NOTIFICACOES, id);
const paraISO = ts => (ts && typeof ts.toDate === 'function' ? ts.toDate().toISOString() : null);

/** Documento do Firestore -> forma que a app usa. Tolerante a campos em falta (versões antigas do servidor). */
export function converterNotificacao(snapshot) {
  const d = snapshot.data() ?? {};
  return {
    id: snapshot.id,
    tipo: d.tipo ?? 'COMUNICADO',
    titulo: d.titulo ?? '',
    mensagem: d.mensagem ?? '',
    lida: d.lida === true,
    // Um documento acabado de criar localmente pode ainda não ter o instante do servidor.
    data: paraISO(d.criadoEm) ?? new Date().toISOString(),
    ecra: d.ecra ?? null,
    params: d.params && typeof d.params === 'object' ? d.params : {},
    origemUid: d.origemUid ?? null,
    origemAvatarUrl: d.origemAvatarUrl ?? null,
  };
}

/** Lista em tempo real, a mais recente primeiro, com `tamanho` notificações. `aoReceber(lista, { temMais })`. */
export function observarNotificacoes(uid, tamanho, aoReceber, aoErro) {
  const limite = Math.min(Math.max(1, tamanho), LIMITE_MAXIMO_NOTIFICACOES);
  // Pede uma a mais só para saber se há mais por carregar.
  const consulta = query(colecao(uid), orderBy('criadoEm', 'desc'), limit(limite + 1));
  return onSnapshot(
    consulta,
    snapshot => {
      const todas = snapshot.docs.map(converterNotificacao);
      aoReceber(todas.slice(0, limite), { temMais: todas.length > limite && limite < LIMITE_MAXIMO_NOTIFICACOES });
    },
    aoErro,
  );
}

/** Quantas por ler (até LIMITE_NAO_LIDAS; acima disso devolve LIMITE_NAO_LIDAS + 1). Em tempo real. */
export function observarNaoLidas(uid, aoReceber, aoErro) {
  const consulta = query(colecao(uid), where('lida', '==', false), orderBy('criadoEm', 'desc'), limit(LIMITE_NAO_LIDAS + 1));
  return onSnapshot(consulta, snapshot => aoReceber(snapshot.docs.length), aoErro);
}

export const marcarNotificacaoLida = (uid, id) => comLimite(updateDoc(caminho(uid, id), { lida: true, lidaEm: serverTimestamp() }));

/** Marca todas como lidas (em lotes). Devolve quantas marcou. */
export async function marcarTodasNotificacoesLidas(uid) {
  let total = 0;
  for (;;) {
    const pagina = await getDocs(query(colecao(uid), where('lida', '==', false), orderBy('criadoEm', 'desc'), limit(LOTE_MARCAR)));
    if (pagina.docs.length === 0) {break;}
    const lote = writeBatch(bd());
    pagina.docs.forEach(d => lote.update(d.ref ?? caminho(uid, d.id), { lida: true, lidaEm: serverTimestamp() }));
    await comLimite(lote.commit());
    total += pagina.docs.length;
    if (pagina.docs.length < LOTE_MARCAR) {break;}
  }
  return total;
}

export const apagarNotificacao = (uid, id) => comLimite(deleteDoc(caminho(uid, id)));
