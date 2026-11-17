import { getApp } from '@react-native-firebase/app';
import { getAuth, connectAuthEmulator, setLanguageCode } from '@react-native-firebase/auth';
import { getFirestore, connectFirestoreEmulator } from '@react-native-firebase/firestore';
import { getFunctions, connectFunctionsEmulator } from '@react-native-firebase/functions';
import { getStorage, connectStorageEmulator } from '@react-native-firebase/storage';
import { getMessaging } from '@react-native-firebase/messaging';
import { getInstallations } from '@react-native-firebase/installations';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { FIREBASE, EMULADORES, emuladoresActivos } from '../../config/firebase';
import { resolverAmbiente } from '../../config/ambientes';

/**
 * Ponto ÚNICO de acesso às instâncias do Firebase. Os restantes ficheiros
 * importam `autenticacao()`, `bd()`, `funcoes()`, `armazenamento()`, `mensagens()` e `instalacoes()` daqui - assim a escolha entre
 * Firebase real e Emulator Suite fica num só sítio.
 *
 * O Firebase já está inicializado de forma nativa (google-services.json /
 * GoogleService-Info.plist) antes de o JavaScript arrancar; aqui só afinamos
 * as opções. Chamar `iniciarFirebase()` uma vez, no arranque (index.js).
 */

export const autenticacao = () => getAuth();
export const bd = () => getFirestore();
export const funcoes = () => getFunctions(getApp(), FIREBASE.REGIAO_FUNCTIONS);
export const armazenamento = () => getStorage();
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

let iniciado = false;

export function iniciarFirebase() {
  if (iniciado) return;
  iniciado = true;

  const auth = autenticacao();

  // Emails do Firebase (recuperar palavra passe, verificação) em português.
  // Os textos podem ser editados na consola: Authentication > Templates.
  setLanguageCode(auth, 'pt-PT').catch(() => {});

  // Têm de ser ligados ANTES de qualquer outra chamada ao respectivo serviço.
  if (emuladoresActivos()) {
    const { HOST, PORTA_AUTH, PORTA_FIRESTORE, PORTA_FUNCTIONS, PORTA_STORAGE } = EMULADORES;
    connectAuthEmulator(auth, `http://${HOST}:${PORTA_AUTH}`);
    connectFirestoreEmulator(bd(), HOST, PORTA_FIRESTORE);
    connectFunctionsEmulator(funcoes(), HOST, PORTA_FUNCTIONS);
    connectStorageEmulator(armazenamento(), HOST, PORTA_STORAGE);
  }

  // `webClientId` é obrigatório para o Google devolver o idToken que o
  // Firebase Auth valida - e é diferente em cada ambiente (cada projecto
  // Firebase tem o seu). offlineAccess não é preciso.
  GoogleSignin.configure({
    webClientId: ambienteActual().googleWebClientId,
    offlineAccess: false,
  });
}
