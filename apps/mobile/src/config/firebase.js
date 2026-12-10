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
/**
 * MODO DO BACKEND - o interruptor que decide ONDE estão o servidor e as Cloud Functions.
 *
 *   'emuladores'  Auth + Firestore + Functions correm NA TUA MÁQUINA (Firebase Emulator Suite): `npm run emuladores`
 *                 (na raiz do monorepo). Funciona com o plano gratuito, SEM cartão e SEM Blaze, e com TODAS as
 *                 funcionalidades (pontos, pagamentos simulados, rankings, notificações...). Só existe em
 *                 desenvolvimento (__DEV__): numa build de release cai para 'spark'.
 *   'spark'       Firebase REAL no plano gratuito (Spark), SEM Cloud Functions (não há deploy sem Blaze). Auth, Firestore e
 *                 regras funcionam; o que depende do servidor (pontos, pagamentos, rankings, convites, pesquisa, envio
 *                 de ficheiros...) responde com uma mensagem clara em vez de falhar às cegas. Ver `chamavel()`.
 *   'completo'    Firebase REAL com as Functions publicadas (plano Blaze).
 *
 * Cada ambiente tem o seu valor em `src/config/ambientes.js` (campo `backend`). QUANDO PASSARES AO BLAZE: põe
 * `backend: 'completo'` nesse ambiente e corre `npm run firebase -- deploy:funcoes:<ambiente>`. Mais nada muda.
 * Guia: docs/MODO_SPARK.md.
 */
export const MODOS_BACKEND = Object.freeze({ EMULADORES: 'emuladores', SPARK: 'spark', COMPLETO: 'completo' });

/** Força UM modo para todos os ambientes (útil para experimentar). `null` = cada ambiente usa o seu (ambientes.js). */
export const MODO_BACKEND_FORCADO = null;

/**
 * Devolve um modo válido. Valores desconhecidos caem em 'spark' (o mais seguro: nunca tenta chamar Functions inexistentes)
 * e 'emuladores' fora de desenvolvimento também (uma build de release nunca deve apontar a 10.0.2.2).
 */
export function normalizarModoBackend(modo, emDesenvolvimento = __DEV__) {
  if (!Object.values(MODOS_BACKEND).includes(modo)) return MODOS_BACKEND.SPARK;
  if (modo === MODOS_BACKEND.EMULADORES && !emDesenvolvimento) return MODOS_BACKEND.SPARK;
  return modo;
}

export const FIREBASE = {
  // Região das Cloud Functions. Tem de ser a mesma de functions/index.js (REGIAO) e do back-office
  // (NEXT_PUBLIC_FIREBASE_REGIAO). ATENÇÃO: `eur3` é uma localização do Firestore, NÃO uma região de Functions.
  // europe-west1 (Bélgica) é a mais próxima de Angola entre as regiões suportadas.
  REGIAO_FUNCTIONS: 'europe-west1',
};

/**
 * Canais de verificação de contacto no registo (passo "Vamos verificar a tua conta").
 *
 *  - SMS:   Firebase Phone Auth (código de 6 dígitos, sem backend próprio).
 *  - EMAIL: código de 6 dígitos enviado por uma Cloud Function (functions/).
 *           Precisa das Functions (modo 'emuladores' ou 'completo') + um servidor SMTP. Em modo 'spark' não existem:
 *           deixa `false` para esconder esta opção.
 *
 * Se desligares os dois, o passo de verificação desaparece do registo e é
 * enviado ao utilizador o email de verificação nativo do Firebase (link) depois
 * de criar a conta - funciona no plano gratuito (Spark).
 */
export const CANAIS_VERIFICACAO = {
  EMAIL: false,
  // Plano gratuito (Spark): ~10 SMS por dia para o projecto todo, e o login por telefone exige o SHA-1 e o Play Integrity
  // configurados. Com `true`, os testadores de um APK ficam bloqueados no registo. Com `false` o registo não pede código
  // (as regras do Firestore aceitam `contactoVerificado: false`). Com o Blaze, volta a `true` se quiseres verificar o contacto.
  SMS: false,
};

/**
 * Botão "Continuar sem conta (demo)" no ecrã de login. Mantém-se útil em
 * desenvolvimento; põe `false` antes de publicar a app nas lojas se não
 * quiseres que os utilizadores o vejam.
 */
export const MODO_DEMO_ACTIVO = true;

/**
 * Onde estão os emuladores (só contam com `backend: 'emuladores'`). Arrancam com `npm run emuladores` na raiz.
 *
 * Android emulator -> a tua máquina é 10.0.2.2. iOS simulator -> localhost.
 * Telemóvel físico Android por USB: `npm run mobile -- adb:reverse` e põe `HOST_PERSONALIZADO: 'localhost'`.
 * Telemóvel físico por Wi-Fi: põe em `HOST_PERSONALIZADO` o IP da tua máquina na rede local (ex.: '192.168.1.20').
 */
export const EMULADORES = {
  HOST_PERSONALIZADO: 'localhost',
  HOST: Platform.OS === 'android' ? '10.0.2.2' : 'localhost',
  PORTA_AUTH: 9099,
  PORTA_FIRESTORE: 8080,
  PORTA_FUNCTIONS: 5001,
};

/** Host efectivo dos emuladores. */
export const hostEmuladores = () => EMULADORES.HOST_PERSONALIZADO || EMULADORES.HOST;

export default FIREBASE;
