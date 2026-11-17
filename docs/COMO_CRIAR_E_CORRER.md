# Como criar e correr a app

Do zero até à app a abrir num telemóvel ou emulador. Versão do React Native: **0.74.5**
(não subas de versão sem seguir a nota em [`ATUALIZACOES.md`](./ATUALIZACOES.md)).

## 1. Requisitos

| | Versão | Notas |
|---|---|---|
| Node.js | **20 LTS** (mínimo 18) | `node -v` |
| JDK | **17** | O Gradle do RN 0.74 não funciona com 21 no Android Studio embebido de algumas versões; usa 17. |
| Android Studio | recente | SDK Platform **34**, Build-Tools **34.0.0**, NDK **26.1.10909125** (SDK Manager > SDK Tools > Show Package Details) |
| Xcode (só macOS) | **15.x** | O RN 0.74 não é suportado pelo Xcode 16+. |
| CocoaPods | via Bundler | `bundle install` instala a versão do `Gemfile`. |
| Firebase CLI | via `npx` | Não precisas de o instalar (os scripts de `firebase/` usam o `firebase-tools` instalado em `firebase/`). |

Variáveis de ambiente Android: `ANDROID_HOME` (ex.: `~/Android/Sdk`) e `platform-tools` no `PATH`.

## 2. Instalar

```bash
npm run instalar        # na raiz do monorepo: instala app, back-office, firebase e functions
# (ou, só a app:  cd apps/mobile && npm install --legacy-peer-deps)
```

Os comandos `npm run <script>` desta página corre-os **dentro de `apps/mobile`**, ou da raiz como `npm run mobile -- <script>`.

## 3. Ligar ao Firebase (obrigatório)

Sem isto a app **compila mas não faz login**. Segue [`CONFIGURAR_FIREBASE.md`](../firebase/CONFIGURAR_FIREBASE.md) e confirma com:

```bash
npm run mobile -- firebase:verificar        # ✅ por ambiente, ou o que falta corrigir
```

## 4. Correr

O Android tem **3 variantes** (uma por ambiente Firebase), que podem estar instaladas ao mesmo tempo:

```bash
npm start                         # Metro (deixa aberto)
npm run mobile -- android:dev               # com.deeko.dev      (projecto Firebase "dev")
npm run mobile -- android:staging           # com.deeko.staging
npm run mobile -- android:prod              # com.deeko
```

iOS (macOS):

```bash
bundle install
cd ios && bundle exec pod install && cd ..
npm run mobile -- ios:dev                   # DEEKO_ENV=dev  (usa apps/mobile/ios/Firebase/dev/GoogleService-Info.plist)
```
Para outro ambiente no Xcode: *Build Settings > User-Defined > `DEEKO_ENV`* (`dev`, `staging` ou `prod`).

## 5. Testes e qualidade

```bash
npm test                # app (Jest)
npm run test:functions  # Cloud Functions
npm run test:regras     # regras do Firestore (precisa de Java; liga o emulador sozinho)
npm run lint
```

## 6. Problemas comuns

| Sintoma | Solução |
|---|---|
| `File google-services.json is missing` | Falta `apps/mobile/android/app/src/<ambiente>/google-services.json`. |
| `Could not find com.google...:firebase-...` / erros de Gradle | `cd android && ./gradlew clean`; confirma JDK 17. |
| `pod install` falha com Firebase | Usa `bundle exec pod install`; confirma Xcode 15 e `USE_FRAMEWORKS` não definido (o Podfile usa frameworks estáticos). |
| A app abre e fecha ao iniciar uma actividade (Android 14) | Falta a permissão `FOREGROUND_SERVICE_LOCATION` (já está no manifest; não a removas). |
| Metro não vê alterações | `npm start -- --reset-cache`. |
| Emulador Android não chega ao Metro/emuladores Firebase | O host da tua máquina, vista do emulador, é `10.0.2.2` (já configurado em `apps/mobile/src/config/firebase.js`). |
