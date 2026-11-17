import { Platform } from 'react-native';

/**
 * Configuração do Firebase (parte JavaScript).
 *
 * A LIGAÇÃO ao projecto Firebase não é feita aqui: vem dos ficheiros nativos,
 * um por ambiente (dev / staging / prod):
 *   - Android: android/app/src/<ambiente>/google-services.json
 *   - iOS:     ios/Firebase/<ambiente>/GoogleService-Info.plist
 * IDs e Web client ID de cada ambiente: `src/config/ambientes.js`.
 * Passo a passo completo em CONFIGURAR_FIREBASE.md ().
 *
 * Aqui ficam só as opções que a app precisa de saber em JavaScript.
 */
export const FIREBASE = {
  // O Client ID "Web" do Google (e o ID do projecto) são POR AMBIENTE: ver
  // `src/config/ambientes.js`. Não se configura aqui.

  // Região das Cloud Functions (verificação de email por código). Tem de ser a
  // mesma de functions/index.js. europe-west1 é a mais próxima de Angola
  // entre as regiões suportadas.
  REGIAO_FUNCTIONS: 'europe-west1',
};

/**
 * Canais de verificação de contacto no registo (passo "Vamos verificar a tua conta").
 *
 *  - SMS:   Firebase Phone Auth (código de 6 dígitos, sem backend próprio).
 *  - EMAIL: código de 6 dígitos enviado por uma Cloud Function (functions/).
 *           Precisa do plano Blaze + um servidor SMTP. Se ainda não fizeste
 *           deploy das functions, põe `false` para esconder esta opção.
 *
 * Se desligares os dois, o passo de verificação desaparece do registo e é
 * enviado ao utilizador o email de verificação nativo do Firebase (link) depois
 * de criar a conta - funciona no plano gratuito (Spark).
 */
export const CANAIS_VERIFICACAO = {
  EMAIL: true,
  SMS: true,
};

/**
 * Botão "Continuar sem conta (demo)" no ecrã de login. Mantém-se útil em
 * desenvolvimento; põe `false` antes de publicar a app nas lojas se não
 * quiseres que os utilizadores o vejam.
 */
export const MODO_DEMO_ACTIVO = true;

/**
 * Firebase Emulator Suite (só em desenvolvimento): corre Auth + Firestore +
 * Storage + Functions na tua máquina, sem tocar nos dados reais nem gastar SMS.
 * `npm run firebase:emuladores` e depois põe `ACTIVOS: true`.
 *
 * Android emulator -> a tua máquina é 10.0.2.2. iOS simulator -> localhost.
 * Em telemóvel físico, põe o IP da tua máquina na rede local em `HOST`.
 */
export const EMULADORES = {
  ACTIVOS: false,
  HOST: Platform.OS === 'android' ? '10.0.2.2' : 'localhost',
  PORTA_AUTH: 9099,
  PORTA_FIRESTORE: 8080,
  PORTA_FUNCTIONS: 5001,
  PORTA_STORAGE: 9199,
};

export const emuladoresActivos = () => __DEV__ && EMULADORES.ACTIVOS;

export default FIREBASE;
