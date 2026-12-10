import { getApp } from '@react-native-firebase/app';
import { getAuth, connectAuthEmulator, setLanguageCode } from '@react-native-firebase/auth';
import { getFirestore, connectFirestoreEmulator } from '@react-native-firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from '@react-native-firebase/functions';
import { getMessaging } from '@react-native-firebase/messaging';
import { getInstallations } from '@react-native-firebase/installations';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { FIREBASE, EMULADORES, MODOS_BACKEND, MODO_BACKEND_FORCADO, hostEmuladores, normalizarModoBackend } from '../../config/firebase';
import { resolverAmbiente } from '../../config/ambientes';
import { criarErro } from './erros';

/**
 * Ponto ÚNICO de acesso às instâncias do Firebase. Os restantes ficheiros
 * importam `autenticacao()`, `bd()`, `funcoes()`, `mensagens()` e `instalacoes()` daqui - assim a escolha entre
 * Firebase real e Emulator Suite fica num só sítio.
 *
 * O Firebase já está inicializado de forma nativa (google-services.json /
 * GoogleService-Info.plist) antes de o JavaScript arrancar; aqui só afinamos
 * as opções. Chamar `iniciarFirebase()` uma vez, no arranque (index.js).
 */

export const autenticacao = () => getAuth();
export const bd = () => getFirestore();
export const funcoes = () => getFunctions(getApp(), FIREBASE.REGIAO_FUNCTIONS);
export const mensagens = () => getMessaging();
export const instalacoes = () => getInstallations();

/** Domínio dos links de partilha do ambiente (Fase 14), ex.: `deeko.com` em produção. */
export function dominioLinks() {
  try {
    return ambienteActual().dominioLinks || 'deeko.com';
  } catch {
    return 'deeko.com';
  }
}

/** Ambiente em que a app está a correr (`dev` | `staging` | `prod`), deduzido do projecto Firebase. */
let ambienteEmCache = null;
export function ambienteActual() {
  if (!ambienteEmCache) {
    ambienteEmCache = resolverAmbiente(getApp().options?.projectId);
    if (!ambienteEmCache.reconhecido && __DEV__) {
      console.warn(
        `[firebase] O projectId "${getApp().options?.projectId}" não está em src/config/ambientes.js - ` +
          'a usar a configuração "dev". Preenche os projectId de cada ambiente.',
      );
    }
  }
  return ambienteEmCache;
}

/**
 * Modo do backend deste ambiente: 'emuladores' | 'spark' | 'completo' (ver `MODOS_BACKEND` em config/firebase.js).
 * Sai de `ambientes.js` (campo `backend`), salvo `MODO_BACKEND_FORCADO`.
 */
export function modoBackend() {
  return normalizarModoBackend(MODO_BACKEND_FORCADO ?? ambienteActual().backend);
}

/** Auth, Firestore e Functions a apontar aos emuladores locais (só em desenvolvimento). */
export const emuladoresActivos = () => modoBackend() === MODOS_BACKEND.EMULADORES;

/** Há Cloud Functions a responder (nos emuladores ou na nuvem)? Em 'spark' não há. */
export const funcoesActivas = () => modoBackend() !== MODOS_BACKEND.SPARK;

/**
 * ÚNICO sítio por onde a app chama Cloud Functions: `chamavel(<nome>)(dados)` em vez de `httpsCallable(funcoes(), <nome>)(dados)`.
 *
 * Com Functions (emuladores ou completo) é exactamente o `httpsCallable` de sempre. Em modo 'spark' (plano gratuito, sem Functions
 * publicadas) NÃO se faz a chamada - que só ia falhar com um erro de rede confuso - e devolve-se logo o erro `app/funcoes-desligadas`,
 * que a UI mostra em português (ver erros.js). O código dos serviços não muda quando passares ao Blaze: basta `backend: 'completo'`.
 */
export function chamavel(nome) {
  if (!funcoesActivas()) {
    return async () => {
      const erro = criarErro('app/funcoes-desligadas');
      erro.funcao = nome;
      throw erro;
    };
  }
  return httpsCallable(funcoes(), nome);
}

let iniciado = false;

export function iniciarFirebase() {
  if (iniciado) return;
  iniciado = true;

  if (__DEV__) console.log(`[firebase] ambiente "${ambienteActual().nome}" · backend "${modoBackend()}"`);

  const auth = autenticacao();

  // Emails do Firebase (recuperar palavra passe, verificação) em português.
  // Os textos podem ser editados na consola: Authentication > Templates.
  setLanguageCode(auth, 'pt-PT').catch(() => {});

  // Têm de ser ligados ANTES de qualquer outra chamada ao respectivo serviço.
  if (emuladoresActivos()) {
    const HOST = hostEmuladores();
    const { PORTA_AUTH, PORTA_FIRESTORE, PORTA_FUNCTIONS } = EMULADORES;
    connectAuthEmulator(auth, `http://${HOST}:${PORTA_AUTH}`);
    connectFirestoreEmulator(bd(), HOST, PORTA_FIRESTORE);
    connectFunctionsEmulator(funcoes(), HOST, PORTA_FUNCTIONS);
  }

  // `webClientId` é obrigatório para o Google devolver o idToken que o
  // Firebase Auth valida - e é diferente em cada ambiente (cada projecto
  // Firebase tem o seu). offlineAccess não é preciso.
  GoogleSignin.configure({
    webClientId: ambienteActual().googleWebClientId,
    offlineAccess: false,
  });
}

/**
 * Só em desenvolvimento e em modo 'emuladores': confirma que o emulador do Auth responde e, se não, explica no log o que fazer
 * (o erro de rede que a app daria sem isto - "Sem ligação à internet" - não diz que o problema são os emuladores).
 * Nunca bloqueia nem lança erro. Chamada em index.js.
 */
export async function sondarEmuladores({ limiteMs = 2500 } = {}) {
  if (!__DEV__ || !emuladoresActivos()) return true;
  const url = `http://${hostEmuladores()}:${EMULADORES.PORTA_AUTH}/`;
  const controlo = typeof AbortController === 'function' ? new AbortController() : null;
  const temporizador = setTimeout(() => controlo?.abort(), limiteMs);
  try {
    await fetch(url, controlo ? { signal: controlo.signal } : undefined);
    return true;
  } catch {
    console.warn(
      `[firebase] Os emuladores não respondem em ${url}.\n` +
        '  1) Arranca-os na raiz do projecto:  npm run emuladores\n' +
        "  2) Telemóvel físico Android por USB:  npm run mobile -- adb:reverse  e EMULADORES.HOST_PERSONALIZADO = 'localhost'\n" +
        "  3) Sem emuladores? Põe `backend: 'spark'` em src/config/ambientes.js (Firebase real, sem Functions).",
    );
    return false;
  } finally {
    clearTimeout(temporizador);
  }
}
