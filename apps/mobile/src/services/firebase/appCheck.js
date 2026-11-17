import { getApp } from '@react-native-firebase/app';
import {
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from '@react-native-firebase/app-check';
import { emuladoresActivos } from '../../config/firebase';
import { ambienteActual } from './inicializacao';
import { registarErro } from './telemetria';

/**
 * Firebase App Check: prova ao Firebase (Auth, Firestore, Functions) que o
 * pedido vem da NOSSA app, num dispositivo genuíno, e não de um script.
 *
 *  - Android: Play Integrity  - iOS: App Attest (com DeviceCheck de reserva)
 *  - Builds de desenvolvimento (e `forcarDebug`): provider "debug". O token de
 *    debug aparece no log do dispositivo na 1.ª execução e tem de ser
 *    registado na consola (App Check > Apps > Gerir tokens de depuração).
 *
 * Este módulo só ENVIA os tokens. A OBRIGATORIEDADE (rejeitar pedidos sem
 * token) liga-se na consola, por serviço, e nas Functions (functions/.env.*).
 * Ver CONFIGURAR_FIREBASE.md > App Check.
 *
 * Nunca lança erro: se falhar (ex.: dispositivo sem Play Services), a app
 * continua - o Firebase decide se o pedido sem token passa ou não.
 */
let prontidao = Promise.resolve(false);

/**
 * Espera (no máximo `limiteMs`) que o App Check esteja inicializado. O
 * contexto de autenticação chama-o antes do primeiro pedido ao Firebase: com o
 * App Check obrigatório, um pedido sem token seria recusado. Nunca bloqueia
 * para sempre - passado o limite, segue.
 */
export function aguardarAppCheck(limiteMs = 4000) {
  let temporizador;
  const limite = new Promise(resolver => {
    temporizador = setTimeout(() => resolver(false), limiteMs);
  });
  return Promise.race([prontidao, limite]).finally(() => clearTimeout(temporizador));
}

export function iniciarAppCheck() {
  prontidao = configurarAppCheck();
  return prontidao;
}

async function configurarAppCheck() {
  const { appCheck, nome } = ambienteActual();
  if (!appCheck.activo || emuladoresActivos()) return false;

  try {
    const debug = __DEV__ || appCheck.forcarDebug;
    const debugToken = appCheck.debugToken ?? undefined;

    const provider = new ReactNativeFirebaseAppCheckProvider();
    provider.configure({
      android: { provider: debug ? 'debug' : 'playIntegrity', debugToken },
      apple: { provider: debug ? 'debug' : 'appAttestWithDeviceCheckFallback', debugToken },
    });

    await initializeAppCheck(getApp(), { provider, isTokenAutoRefreshEnabled: true });
    return true;
  } catch (erro) {
    registarErro(erro, `app-check:${nome}`);
    return false;
  }
}
