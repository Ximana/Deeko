# Como criar e correr a app

Do zero até à app a abrir num telemóvel ou emulador. Versão do React Native: **0.74.5**
(não subas de versão sem seguir a nota em [`ATUALIZACOES.md`](./ATUALIZACOES.md)).

> 📘 Este documento é o **resumo da app mobile**. O guia completo — Firebase, backoffice, landing page, emuladores,
> staging/produção e CI — está em [`GUIA_COMPLETO_DEEKO.md`](./GUIA_COMPLETO_DEEKO.md).

## 1. Requisitos

| | Versão | Notas |
|---|---|---|
| Node.js | **22** (`nvm use` lê o `.nvmrc`) | `node -v`. O monorepo exige `>=22` (raiz e Functions). |
| JDK | **17** para compilar o Android | O Gradle do RN 0.74 não funciona com o JDK 21 como Java de compilação. |
| JDK | **21+** só para os emuladores do Firebase e `npm run test:regras` | Troca o `JAVA_HOME` conforme a tarefa (ver o guia completo, §2.5). |
| Android Studio | recente | SDK Platform **35** (e 34, que é o `targetSdk`), Build-Tools **35.0.0**, NDK **27.2.12479018** (SDK Manager → SDK Tools → *Show Package Details*). Valores em `apps/mobile/android/build.gradle`. |
| Xcode (só macOS) | **15.x** | O RN 0.74 não é suportado pelo Xcode 16+. |
| CocoaPods | via Bundler | `bundle install` instala a versão do `Gemfile` (`>= 1.13, < 1.15`). |
| Firebase CLI | via `npx` | Não precisas de o instalar (os scripts de `firebase/` usam o `firebase-tools` instalado em `firebase/`). |

Variáveis de ambiente Android: `ANDROID_HOME` (ex.: `~/Android/Sdk`) e `platform-tools` no `PATH`.
O emulador Android deve ter uma imagem **com Google Play** (necessária para o Google Sign-In).

## 2. Instalar

```bash
nvm use                 # Node 22
npm run instalar        # na raiz do monorepo: instala app, back-office, site, firebase e functions
# (ou, só a app:  cd apps/mobile && npm install --legacy-peer-deps)
```

Os comandos `npm run <script>` desta página corre-os **dentro de `apps/mobile`**, ou da raiz como `npm run mobile -- <script>`.

## 3. Ligar ao Firebase (obrigatório)

Sem isto a app **compila mas não faz login** (e o Android nem compila sem o `google-services.json` do flavor).
Segue [`CONFIGURAR_FIREBASE.md`](../firebase/CONFIGURAR_FIREBASE.md) (ou o [guia completo](./GUIA_COMPLETO_DEEKO.md), §4 a §6) e confirma com:

```bash
npm run mobile -- firebase:verificar -- dev   # só o ambiente dev
npm run mobile -- firebase:verificar          # os 3 ambientes
```

Em resumo, tens de:

1. criar o projecto Firebase e registar a app Android (`com.deeko.dev`) e iOS (`com.deeko`);
2. activar Email/palavra-passe, Google e Telefone em Authentication; registar **SHA-1 e SHA-256**;
3. descarregar `google-services.json` → `apps/mobile/android/app/src/dev/` e `GoogleService-Info.plist` → `apps/mobile/ios/Firebase/dev/`;
4. preencher `projectId` e `googleWebClientId` em `apps/mobile/src/config/ambientes.js`;
5. publicar regras, índices e Functions (`npm run firebase -- deploy:regras:dev` e `deploy:funcoes:dev`).

> O ficheiro `apps/mobile/.env` (`API_URL=…`) é **legado** da antiga API REST e nenhum código o lê: não precisas de o editar.

## 4. Correr

O Android tem **3 variantes** (uma por ambiente Firebase), que podem estar instaladas ao mesmo tempo:

```bash
npm run mobile -- start                     # Metro (deixa aberto, noutro terminal)
npm run mobile -- android:dev               # com.deeko.dev      (projecto Firebase "dev")
npm run mobile -- android:staging           # com.deeko.staging
npm run mobile -- android:prod              # com.deeko
```

Num telemóvel físico, se a app não encontrar o Metro: `adb reverse tcp:8081 tcp:8081`.

iOS (macOS):

```bash
cd apps/mobile && bundle install
cd ios && bundle exec pod install && cd ../../..
npm run mobile -- ios:dev                   # DEEKO_ENV=dev  (usa apps/mobile/ios/Firebase/dev/GoogleService-Info.plist)
```

Para outro ambiente no Xcode: *Build Settings → User-Defined → `DEEKO_ENV`* (`dev`, `staging` ou `prod`).
Abre sempre `apps/mobile/ios/deeko.xcworkspace` (nunca o `.xcodeproj`).

Sem backend? No ecrã de login, **«Continuar sem conta (demo)»** deixa navegar com dados de exemplo (`MODO_DEMO_ACTIVO` em `apps/mobile/src/config/firebase.js`; põe `false` antes de publicar).

## 5. Testes e qualidade

```bash
npm test                # na raiz: marca + contratos + Functions + back-office + site + app
npm run test:mobile     # só a app (Jest)
npm run test:functions  # Cloud Functions
npm run test:regras     # regras do Firestore/Storage (precisa de JDK 21+; liga o emulador sozinho)
npm run lint            # ESLint da app
```

## 6. Gerar o APK

Ver [`GERAR_APK.md`](./GERAR_APK.md).

## 7. Problemas comuns

| Sintoma | Solução |
|---|---|
| `File google-services.json is missing` | Falta `apps/mobile/android/app/src/<ambiente>/google-services.json`. |
| `No matching client found for package name` | O ficheiro é de outro ambiente/pacote. Corre `npm run mobile -- firebase:verificar`. |
| `Could not find com.google...:firebase-...` / erros de Gradle / `Unsupported class file major version` | `cd apps/mobile/android && ./gradlew clean`; confirma que o Java activo é o **JDK 17**. |
| `SDK location not found` | Define `ANDROID_HOME` ou cria `apps/mobile/android/local.properties` com `sdk.dir=…`. |
| `NDK … not found` / `Build-Tools … not found` | Instala o NDK `27.2.12479018` e as Build-Tools `35.0.0` no SDK Manager. |
| `pod install` falha com Firebase | Usa `bundle exec pod install`; confirma Xcode 15 e `USE_FRAMEWORKS` não definido (o Podfile usa frameworks estáticos). |
| A app abre e fecha ao iniciar uma actividade (Android 14) | Falta a permissão `FOREGROUND_SERVICE_LOCATION` (já está no manifest; não a removas). |
| Metro não vê alterações | `npm run mobile -- start -- --reset-cache`. |
| Emulador Android não chega ao Metro/emuladores Firebase | O host da tua máquina, vista do emulador, é `10.0.2.2` (já configurado em `apps/mobile/src/config/firebase.js`). |
| Google Sign-In: `DEVELOPER_ERROR` | SHA-1/SHA-256 em falta, ou `google-services.json` descarregado antes de os registares. |

Mais problemas (Firebase, deploy, backoffice): [`GUIA_COMPLETO_DEEKO.md`](./GUIA_COMPLETO_DEEKO.md), §18.
