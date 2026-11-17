import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import { bd } from './inicializacao';
import { comLimite } from './limite';
import {
  camposDoDocumento,
  COLECAO_ACTIVIDADES,
  converterActividade,
  SUBCOLECAO_SEGMENTOS,
} from '../../utils/actividadeModelo';
import { idSegmento, pontosDeSegmentos } from '../../utils/percurso';

/**
 * Actividades no Firestore (Fase 3). Regras em firestore.rules.
 *
 *   actividades/{id}                  resumo + métricas + `resumoPercurso`
 *   actividades/{id}/segmentos/{n}    percurso bruto em blocos de 500 pontos (D2)
 *
 * O documento e TODOS os segmentos são gravados num único lote atómico: ou existe
 * tudo ou nada. Isto é o que permite à Function da Fase 4 validar o percurso
 * completo assim que o documento da actividade for criado.
 *
 * Só se escreve a partir da fila (`services/actividades/sincronizacao.js`): as
 * ecrãs nunca chamam `enviarActividade` directamente.
 */

export const LIMITE_ENVIO_ACTIVIDADE_MS = 60000; // um lote pode ter ~0,5 MB
export const LIMITE_LEITURA_MS = 12000;
export const TAMANHO_PAGINA = 20;

const refActividade = id => doc(bd(), COLECAO_ACTIVIDADES, id);
const colecaoSegmentos = id => collection(bd(), COLECAO_ACTIVIDADES, id, SUBCOLECAO_SEGMENTOS);

/**
 * Envia a actividade e o percurso (lote atómico). Idempotente do ponto de vista do
 * cliente porque o id é gerado no telemóvel; se o documento já existir as regras
 * recusam (não há `update` de campos do cliente) e a fila trata esse caso.
 */
export async function enviarActividade(actividade, segmentos) {
  const lote = writeBatch(bd());
  segmentos.forEach(s => {
    lote.set(doc(bd(), COLECAO_ACTIVIDADES, actividade.id, SUBCOLECAO_SEGMENTOS, idSegmento(s.n)), {
      n: s.n,
      qtd: s.qtd,
      de: s.de,
      ate: s.ate,
      pts: s.pts,
    });
  });
  lote.set(refActividade(actividade.id), {
    ...camposDoDocumento(actividade),
    inicio: Timestamp.fromMillis(actividade.inicioMs),
    fim: Timestamp.fromMillis(actividade.fimMs),
    criadoEm: serverTimestamp(),
  });
  await comLimite(lote.commit(), LIMITE_ENVIO_ACTIVIDADE_MS);
}

/**
 * Pergunta ao SERVIDOR (não à cache) se a actividade já existe.
 * Serve de "sonda": falha depressa e com `firestore/unavailable` sem rede - é assim
 * que a fila sabe que ainda não vale a pena enviar (e evita encher a fila interna
 * do Firestore com várias cópias do mesmo lote) - e responde "já existe" quando um
 * envio anterior chegou a concluir mas a app foi fechada antes de o saber.
 * @returns {Promise<{ existe: boolean, eliminada: boolean }>}
 */
export async function consultarActividadeNoServidor(id) {
  const snapshot = await comLimite(getDocFromServer(refActividade(id)), LIMITE_LEITURA_MS);
  if (!snapshot.exists()) return { existe: false, eliminada: false };
  return { existe: true, eliminada: snapshot.data()?.eliminada === true };
}

/**
 * Uma página do histórico do utilizador (mais recentes primeiro), sem as eliminadas.
 * Sem rede o Firestore responde com a sua cache (`daCache: true`).
 *
 * Índices (firestore.indexes.json): utilizadorId + eliminada + inicio desc, e
 * utilizadorId + eliminada + tipo + inicio desc (com filtro por tipo).
 *
 * @param {{ uid: string, tipo?: string|null, depoisDe?: object|null, limite?: number }} opcoes
 * @returns {Promise<{ itens: object[], ultimo: object|null, fim: boolean, daCache: boolean }>}
 */
export async function listarActividades({ uid, tipo = null, depoisDe = null, limite = TAMANHO_PAGINA }) {
  const restricoes = [where('utilizadorId', '==', uid), where('eliminada', '==', false)];
  if (tipo && tipo !== 'TODAS') restricoes.push(where('tipo', '==', tipo));
  restricoes.push(orderBy('inicio', 'desc'));
  if (depoisDe) restricoes.push(startAfter(depoisDe));
  restricoes.push(limit(limite));

  const snapshot = await comLimite(getDocs(query(collection(bd(), COLECAO_ACTIVIDADES), ...restricoes)), LIMITE_LEITURA_MS);
  const daCache = !!snapshot.metadata?.fromCache;
  return {
    itens: snapshot.docs.map(d => converterActividade(d.id, d.data(), { sincronizada: true })),
    ultimo: snapshot.docs[snapshot.docs.length - 1] ?? null,
    fim: snapshot.docs.length < limite,
    daCache,
  };
}

/** Uma actividade (sem o percurso completo). `null` se não existe ou foi eliminada. */
export async function obterActividadeRemota(id) {
  const snapshot = await comLimite(getDoc(refActividade(id)), LIMITE_LEITURA_MS);
  if (!snapshot.exists()) return null;
  const dados = snapshot.data();
  if (dados.eliminada) return null;
  return converterActividade(snapshot.id, dados, { sincronizada: true });
}

/** Percurso bruto completo (junta os segmentos, por ordem). */
export async function obterPercursoRemoto(id) {
  const snapshot = await comLimite(getDocs(query(colecaoSegmentos(id), orderBy('n'))), LIMITE_LEITURA_MS * 2);
  return pontosDeSegmentos(snapshot.docs.map(d => d.data()));
}

/**
 * Eliminar = marcar `eliminada: true` (as regras só deixam o cliente fazer isto, e só
 * uma vez). O servidor (Fase 4) desfaz os pontos e apaga o percurso; entretanto a
 * actividade deixa de aparecer em todas as consultas.
 */
export async function marcarActividadeEliminada(id) {
  await comLimite(
    updateDoc(refActividade(id), {
      eliminada: true,
      eliminadaEm: serverTimestamp(),
      actualizadoEm: serverTimestamp(),
    }),
  );
}
