/**
 * Ambientes da app: dev, staging e prod (um projecto Firebase por ambiente).
 *
 * COMO FUNCIONA: cada "flavor" Android (e cada ambiente iOS) é compilado com
 * o `google-services.json` / `GoogleService-Info.plist` do SEU projecto
 * Firebase. Em runtime, a app lê o `projectId` desse ficheiro e procura-o
 * aqui - é assim que sabe em que ambiente está, sem bibliotecas extra.
 *
 * O QUE EDITAR: o `projectId` (o ID do projecto na consola Firebase) e o
 * `googleWebClientId` (Authentication > Google > Web SDK configuration) de
 * cada ambiente. O resto são valores por omissão sensatos.
 *
 * Mantém os mesmos IDs em `.firebaserc`.
 *
 * `dominioLinks` (Fase 14): o domínio dos links de partilha e convites (Firebase Hosting do ambiente). Tem de coincidir com
 * `DOMINIO_PARTILHA` em functions/.env.<ambiente>, com `linksHost` dos flavors (android/app/build.gradle) e com os
 * `applinks:` dos entitlements iOS.
 */
export const AMBIENTES = {
  dev: {
    projectId: 'COLOCA-AQUI-O-ID-DO-PROJECTO-DEV',
    dominioLinks: 'dev.deeko.com',
    googleWebClientId: 'COLOCA_AQUI_O_WEB_CLIENT_ID_DEV.apps.googleusercontent.com',
    // App Check: em dev fica desligado (as regras/Functions de dev não o exigem).
    appCheck: { activo: false, forcarDebug: true, debugToken: null },
    // Recolha de dados no arranque (o utilizador pode mudar em Definições).
    telemetria: { analytics: false, crashlytics: false },
  },
  staging: {
    projectId: 'COLOCA-AQUI-O-ID-DO-PROJECTO-STAGING',
    dominioLinks: 'staging.deeko.com',
    googleWebClientId: 'COLOCA_AQUI_O_WEB_CLIENT_ID_STAGING.apps.googleusercontent.com',
    // `forcarDebug`: builds de staging distribuídas à equipa usam o provider de
    // debug (token registado na consola). Põe `false` para testar o App Check real.
    appCheck: { activo: true, forcarDebug: false, debugToken: null },
    telemetria: { analytics: true, crashlytics: true },
  },
  prod: {
    projectId: 'COLOCA-AQUI-O-ID-DO-PROJECTO-PROD',
    dominioLinks: 'deeko.com',
    googleWebClientId: 'COLOCA_AQUI_O_WEB_CLIENT_ID_PROD.apps.googleusercontent.com',
    appCheck: { activo: true, forcarDebug: false, debugToken: null },
    telemetria: { analytics: true, crashlytics: true },
  },
};

/**
 * Procura o ambiente pelo `projectId`. Se não encontrar (ex.: ainda não
 * preencheste os IDs), devolve `dev` com `reconhecido: false` - assim a app
 * nunca fica sem configuração, mas avisa em desenvolvimento.
 */
export function resolverAmbiente(projectId, ambientes = AMBIENTES) {
  const entrada = Object.entries(ambientes).find(([, amb]) => amb.projectId === projectId);
  if (entrada) return { ...entrada[1], nome: entrada[0], reconhecido: true };
  return { ...ambientes.dev, nome: 'dev', reconhecido: false };
}

export default AMBIENTES;
