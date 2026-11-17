import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from '@react-native-firebase/firestore';
import {
  AuthorizationStatus,
  deleteToken,
  getToken,
  hasPermission,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { getId } from '@react-native-firebase/installations';
import { bd, instalacoes, mensagens } from './inicializacao';
import { comLimite } from './limite';
import { registarErro } from './telemetria';
import pacote from '../../../package.json';

/**
 * Dispositivos / sessões (decisão D5 do roadmap) e registo do token FCM.
 *
 *   utilizadores/{uid}/dispositivos/{instalacaoId}
 *     instalacaoId, plataforma, modelo, versaoSistema, versaoApp,
 *     fcmToken, pushActivo, criadoEm, ultimoAcesso
 *
 * O Firebase Auth não lista sessões por dispositivo, por isso a app mantém esta lista:
 *  - ao abrir a app com sessão, regista-se (ou actualiza `ultimoAcesso` e o token);
 *  - "terminar a sessão" noutro dispositivo = apagar o documento dele; esse dispositivo, ao
 *    receber a alteração (ou ao abrir a app), vê que o seu documento desapareceu e sai.
 *
 * ⚠️ Isto termina a sessão DA APP nos outros telemóveis, mas não invalida o token de
 * autenticação do Firebase (isso exige o Admin SDK, numa Cloud Function - fica para a Fase 15).
 * A mudança de palavra passe, essa sim, invalida os tokens de renovação de todos os dispositivos.
 *
 * O envio de notificações (Fase 8) usa `fcmToken` + `pushActivo` de TODOS os dispositivos da conta
 * (functions/notificacoes/). Quem põe o token a null (token inválido, telemóvel parado há muito) é o servidor;
 * a app volta a registá-lo ao abrir. Não acrescentar aqui campos que `dispositivoValido` das regras não conheça.
 */

export const SUBCOLECAO_DISPOSITIVOS = 'dispositivos';

// Marca "este telemóvel já se registou nesta conta": distingue "primeiro registo" de
// "o documento foi apagado por outro dispositivo" (sessão terminada remotamente).
const chaveRegisto = uid => `@deeko/dispositivo/${uid}`;

/** Esquece que este telemóvel estava registado na conta (ao sair, ao ser revogado, ao eliminar a conta). */
export const limparRegistoLocal = uid => AsyncStorage.removeItem(chaveRegisto(uid)).catch(() => {});

const caminhoDispositivo = (uid, instalacaoId) => doc(bd(), 'utilizadores', uid, SUBCOLECAO_DISPOSITIVOS, instalacaoId);
const colecaoDispositivos = uid => collection(bd(), 'utilizadores', uid, SUBCOLECAO_DISPOSITIVOS);

const cortar = (texto, max) => String(texto ?? '').slice(0, max);
const paraISO = ts => (ts && typeof ts.toDate === 'function' ? ts.toDate().toISOString() : null);

/** Identificador estável desta instalação da app (muda se a app for reinstalada). */
export const obterIdInstalacao = () => getId(instalacoes());

/** Plataforma, modelo e versões, nos limites que as regras aceitam. */
export function descreverDispositivo() {
  const c = Platform.constants ?? {};
  const versaoApp = cortar(pacote.version, 40);

  if (Platform.OS === 'android') {
    const marca = String(c.Brand ?? '').trim();
    const modelo = String(c.Model ?? '').trim();
    const nomeMarca = marca ? marca[0].toUpperCase() + marca.slice(1) : '';
    const nome =
      modelo && marca && modelo.toLowerCase().startsWith(marca.toLowerCase()) ? modelo : [nomeMarca, modelo].filter(Boolean).join(' ');
    return {
      plataforma: 'android',
      modelo: cortar(nome || 'Android', 80),
      versaoSistema: cortar(c.Release ? `Android ${c.Release}` : 'Android', 40),
      versaoApp,
    };
  }
  return {
    plataforma: 'ios',
    modelo: c.interfaceIdiom === 'pad' ? 'iPad' : 'iPhone',
    versaoSistema: cortar(c.osVersion ? `iOS ${c.osVersion}` : 'iOS', 40),
    versaoApp,
  };
}

export function converterDispositivo(snapshot) {
  const d = snapshot.data() ?? {};
  return {
    id: snapshot.id,
    plataforma: d.plataforma ?? null,
    modelo: d.modelo ?? null,
    versaoSistema: d.versaoSistema ?? null,
    versaoApp: d.versaoApp ?? null,
    pushActivo: d.pushActivo === true,
    criadoEm: paraISO(d.criadoEm),
    ultimoAcesso: paraISO(d.ultimoAcesso),
  };
}

// ---------------------------------------------------------------------------
// Notificações: permissão e token FCM
// ---------------------------------------------------------------------------

const concedida = estado => estado === AuthorizationStatus.AUTHORIZED || estado === AuthorizationStatus.PROVISIONAL;

/** 'concedida' | 'negada' | 'indefinida' (ainda não perguntámos). */
export async function estadoPermissaoNotificacoes() {
  try {
    const estado = await hasPermission(mensagens());
    if (concedida(estado)) return 'concedida';
    return estado === AuthorizationStatus.DENIED ? 'negada' : 'indefinida';
  } catch (erro) {
    registarErro(erro, 'permissao-notificacoes');
    return 'indefinida';
  }
}

/** Mostra o pedido do sistema (iOS, Android 13+). Devolve true se o utilizador aceitou. */
export async function pedirPermissaoNotificacoes() {
  try {
    return concedida(await requestPermission(mensagens()));
  } catch (erro) {
    registarErro(erro, 'pedir-permissao-notificacoes');
    return false;
  }
}

/** Token FCM, ou `null` se ainda não está disponível (ex.: iOS sem token APNs). Nunca lança erro. */
async function obterTokenFcm() {
  try {
    return (await getToken(mensagens())) ?? null;
  } catch (erro) {
    registarErro(erro, 'token-fcm');
    return null;
  }
}

// ---------------------------------------------------------------------------
// Registo deste dispositivo
// ---------------------------------------------------------------------------

/**
 * Regista (ou actualiza) este telemóvel na conta. Resolve com:
 *   { estado: 'registado', instalacaoId, token, pushActivo }
 *   { estado: 'revogado' }  -> outro dispositivo terminou esta sessão: sair
 *   { estado: 'adiado' }    -> sem ligação ao servidor: tenta-se na próxima vez
 *
 * Não pede permissão de notificações (isso é uma escolha do utilizador, em Definições):
 * regista o token e se há permissão (`pushActivo`).
 */
export async function registarDispositivo(uid) {
  const instalacaoId = await obterIdInstalacao();
  const referencia = caminhoDispositivo(uid, instalacaoId);

  let existe;
  try {
    existe = (await getDocFromServer(referencia)).exists();
  } catch {
    return { estado: 'adiado' };
  }

  const jaRegistado = (await AsyncStorage.getItem(chaveRegisto(uid)).catch(() => null)) === '1';
  if (!existe && jaRegistado) {
    // Limpa a marca: senão o próximo login nesta conta, neste telemóvel, seria tomado por revogado.
    await limparRegistoLocal(uid);
    return { estado: 'revogado' };
  }

  const [token, permissao] = await Promise.all([obterTokenFcm(), estadoPermissaoNotificacoes()]);
  const pushActivo = permissao === 'concedida';
  const dispositivo = descreverDispositivo();

  if (existe) {
    await comLimite(
      updateDoc(referencia, { ...dispositivo, fcmToken: token, pushActivo, ultimoAcesso: serverTimestamp() }),
    );
  } else {
    const agora = serverTimestamp();
    await comLimite(
      setDoc(referencia, { instalacaoId, ...dispositivo, fcmToken: token, pushActivo, criadoEm: agora, ultimoAcesso: agora }),
    );
  }
  await AsyncStorage.setItem(chaveRegisto(uid), '1').catch(() => {});
  return { estado: 'registado', instalacaoId, token, pushActivo };
}

/** Mantém o token FCM actualizado quando o Firebase o renova. Devolve a função que cancela a escuta. */
export function observarRenovacaoToken(uid, instalacaoId) {
  return onTokenRefresh(mensagens(), token => {
    updateDoc(caminhoDispositivo(uid, instalacaoId), { fcmToken: token, ultimoAcesso: serverTimestamp() }).catch(erro =>
      registarErro(erro, 'renovar-token-fcm'),
    );
  });
}

/**
 * Avisa quando ESTE dispositivo deixa de constar da lista (sessão terminada noutro telemóvel).
 * Só reage a uma remoção confirmada pelo servidor de um documento que já existia.
 */
export function observarDispositivoActual(uid, instalacaoId, aoRevogar) {
  let existiu = false;
  return onSnapshot(
    caminhoDispositivo(uid, instalacaoId),
    snapshot => {
      if (snapshot.exists()) {
        existiu = true;
        return;
      }
      const { fromCache, hasPendingWrites } = snapshot.metadata ?? {};
      if (existiu && !fromCache && !hasPendingWrites) aoRevogar();
    },
    () => {},
  );
}

/** Retira este dispositivo da conta (ao terminar sessão: deixa de receber notificações dela). */
export async function removerDispositivoActual(uid) {
  const instalacaoId = await obterIdInstalacao();
  await limparRegistoLocal(uid);
  try {
    await comLimite(deleteDoc(caminhoDispositivo(uid, instalacaoId)), 5000);
  } finally {
    // O token FCM é do telemóvel, não da conta: apaga-se para a próxima conta que entrar aqui ter o seu
    // (senão as notificações desta continuariam a chegar a quem entrar depois). O servidor também o garante.
    deleteToken(mensagens()).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Ecrã "Sessões activas"
// ---------------------------------------------------------------------------

/** Lista em tempo real (mais recente primeiro). `aoReceber(dispositivos[])`. */
export function observarDispositivos(uid, aoReceber, aoErro) {
  const consulta = query(colecaoDispositivos(uid), orderBy('ultimoAcesso', 'desc'));
  return onSnapshot(consulta, snapshot => aoReceber(snapshot.docs.map(converterDispositivo)), aoErro);
}

/** Termina a sessão de UM dispositivo (apaga o documento; ele sai quando der por isso). */
export const terminarSessaoDispositivo = (uid, instalacaoId) =>
  comLimite(deleteDoc(caminhoDispositivo(uid, instalacaoId)));

/** Termina todas as sessões excepto a deste dispositivo. Devolve quantas terminou. */
export async function terminarOutrasSessoes(uid, instalacaoIdActual) {
  const todos = await getDocs(colecaoDispositivos(uid));
  const outros = todos.docs.filter(d => d.id !== instalacaoIdActual);
  if (outros.length === 0) return 0;
  const lote = writeBatch(bd());
  outros.forEach(d => lote.delete(d.ref ?? caminhoDispositivo(uid, d.id)));
  await comLimite(lote.commit());
  return outros.length;
}

/** Apaga todos os dispositivos da conta (usado ao eliminar a conta). */
export async function eliminarDispositivos(uid) {
  const todos = await getDocs(colecaoDispositivos(uid));
  if (todos.docs.length === 0) return;
  const lote = writeBatch(bd());
  todos.docs.forEach(d => lote.delete(d.ref ?? caminhoDispositivo(uid, d.id)));
  await comLimite(lote.commit());
}
