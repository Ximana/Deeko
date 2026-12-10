# Deeko — Guia completo: do zero até correr tudo

> Preparação do computador, instalação, criação e configuração dos projectos no Firebase, e execução da **app mobile**, do **backoffice** e da **landing page**.
>
> Escrito a partir do código do monorepo `deeko/` (ficheiros `package.json`, `firebase.json`, `.firebaserc`, `ambientes.js`, `build.gradle`, workflows e scripts). Onde a documentação antiga contradizia o código, seguiu-se **o código** e os documentos foram corrigidos (ver [Anexo C](#anexo-c--inconsistências-corrigidas-nesta-actualização)).
>
> Este é o **guia de referência** para pôr o projecto a funcionar de raiz. Os documentos específicos (`firebase/CONFIGURAR_FIREBASE.md`, `docs/COMO_CRIAR_E_CORRER.md`, `docs/GERAR_APK.md`, `docs/LINKS_PARTILHA.md`…) aprofundam cada tema.
>
> **Estado de validação:** os comandos foram verificados contra os ficheiros do repositório, mas o projecto **nunca foi compilado nem executado em dispositivo/emuladores por quem o escreveu** (ver `docs/2. VALIDACAO_FASE1.md`). Se algum passo se comportar de forma diferente, regista-o em `docs/ATUALIZACOES.md`.

---

## Índice

0. [Visão geral e arquitectura](#0-visão-geral-e-arquitectura)
1. [Caminho rápido (só ambiente `dev`)](#1-caminho-rápido-só-ambiente-dev)
2. [Pré-requisitos do computador](#2-pré-requisitos-do-computador)
3. [Obter o projecto e instalar dependências](#3-obter-o-projecto-e-instalar-dependências)
4. [Criar e configurar o projecto no Firebase](#4-criar-e-configurar-o-projecto-no-firebase)
5. [Ligar o código ao Firebase (ficheiros a editar)](#5-ligar-o-código-ao-firebase-ficheiros-a-editar)
6. [Firebase CLI e publicação do backend](#6-firebase-cli-e-publicação-do-backend)
7. [Primeiro administrador e dados iniciais](#7-primeiro-administrador-e-dados-iniciais)
8. [Backoffice](#8-backoffice)
9. [Landing page](#9-landing-page)
10. [App mobile — Android](#10-app-mobile--android)
11. [App mobile — iOS (macOS)](#11-app-mobile--ios-macos)
12. [Emuladores do Firebase (desenvolver sem custos)](#12-emuladores-do-firebase-desenvolver-sem-custos)
13. [Staging e produção](#13-staging-e-produção)
14. [Gerar APK / AAB de release](#14-gerar-apk--aab-de-release)
15. [CI/CD (GitHub Actions)](#15-cicd-github-actions)
16. [Testes e qualidade](#16-testes-e-qualidade)
17. [Checklist final de validação](#17-checklist-final-de-validação)
18. [Problemas comuns](#18-problemas-comuns)
- [Anexo A — Mapa de ficheiros a editar](#anexo-a--mapa-de-ficheiros-a-editar)
- [Anexo B — Comandos rápidos](#anexo-b--comandos-rápidos)
- [Anexo C — Inconsistências corrigidas nesta actualização](#anexo-c--inconsistências-corrigidas-nesta-actualização)
- [Anexo D — Segurança](#anexo-d--segurança)

---

## 0. Visão geral e arquitectura

O Deeko é um **monorepo** com 4 partes independentes (cada uma tem o seu `package.json` e o seu `node_modules`; a raiz só orquestra):

```
deeko/
├── apps/
│   ├── mobile/        App React Native 0.74.5 (CLI puro, SEM Expo) — Android e iOS
│   ├── backoffice/    Painel de administração — Next.js 15 (export estático) — porta 3100
│   └── landing/       Site público — Next.js 15 (export estático) — porta 3200
├── firebase/          Backend como código
│   ├── functions/     Cloud Functions (Node 22, região europe-west1)
│   ├── hosting-partilha/  .well-known (deep links) e imagem de partilha
│   ├── regras-tests/  Testes das regras de segurança (precisam do emulador)
│   ├── firestore.rules · storage.rules · firestore.indexes.json
│   └── firebase.json · .firebaserc
├── packages/          marca (cores) e contratos (registo das callables)
├── design/            SVG e imagens da marca
├── docs/              Documentação do projecto
└── .github/           CI/CD
```

### Como as peças se ligam

| Parte | Fala com o Firebase por | Ambientes |
|---|---|---|
| **App mobile** | SDK nativo `@react-native-firebase/*` (Auth, Firestore, Functions, Storage, Messaging, App Check, Crashlytics, Analytics). A ligação vem de ficheiros nativos (`google-services.json` / `GoogleService-Info.plist`). | Escolhido pelo **flavor Android** (`dev`/`staging`/`prod`) ou por `DEEKO_ENV` no iOS |
| **Backoffice** | SDK Web `firebase` (login por email/palavra-passe, leitura do Firestore, escrita **só** via Cloud Functions `admin*`) | Fixado **no build** por `.env.<ambiente>` |
| **Landing** | **Não fala** com o Firebase (é estática). É servida pelo Firebase Hosting (site `partilha`). | Fixado no build por `.env.<ambiente>` (opcional em dev/staging) |
| **Functions** | Admin SDK. Região `europe-west1`. | Escolhido por `--project <alias>` |

### Um projecto Firebase por ambiente

| Alias | ID do projecto (sugestão) | Pacote Android | Bundle ID iOS |
|---|---|---|---|
| `dev` | `deeko-dev` | `com.deeko.dev` | `com.deeko` |
| `staging` | `deeko-staging` | `com.deeko.staging` | `com.deeko` |
| `prod` | `deeko-prod` | `com.deeko` | `com.deeko` |

> Os IDs de projecto Firebase são **globais** (ninguém pode repetir um ID já usado). Se `deeko-dev` já existir, a consola propõe outro (ex.: `deeko-dev-a1b2c`). Podes usar o ID que quiseres — só tens de o colocar de forma **consistente** nos ficheiros do [§5](#5-ligar-o-código-ao-firebase-ficheiros-a-editar).

### Versões fixadas pelo código

| Componente | Versão |
|---|---|
| Node.js | **22** (`.nvmrc`, `engines: ">=22"` na raiz, `"node": "22"` nas Functions) |
| React Native / React | 0.74.5 / 18.2.0 |
| `@react-native-firebase/*` | 22.4.0 |
| Android `compileSdk` / `targetSdk` / `minSdk` | 35 / 34 / 23 |
| Android Build-Tools / NDK | 35.0.0 / 27.2.12479018 |
| JDK para compilar o Android | **17** |
| Next.js (backoffice e landing) | 15.5.28 |
| `firebase` (JS, backoffice) | 11.10.0 |
| `firebase-tools` (CLI, instalado em `firebase/`) | ^14 |
| Xcode (iOS) | 15.x |

---

## 1. Caminho rápido (só ambiente `dev`)

Se queres **ver tudo a correr o mais depressa possível**, cria **apenas o projecto `dev`** e deixa `staging`/`prod` para depois. Resumo (cada passo é detalhado nas secções seguintes):

| # | O que fazer | Secção |
|---|---|---|
| 1 | Instalar Node 22, JDK 17, Android Studio (e Xcode, se tiveres Mac) | [§2](#2-pré-requisitos-do-computador) |
| 2 | Descompactar o projecto e correr `npm run instalar` | [§3](#3-obter-o-projecto-e-instalar-dependências) |
| 3 | Criar o projecto Firebase `deeko-dev` (plano **Blaze**) e activar Auth, Firestore, Storage | [§4](#4-criar-e-configurar-o-projecto-no-firebase) |
| 4 | Registar as apps Android (`com.deeko.dev`), iOS (`com.deeko`) e Web | [§4.3](#43-registar-as-apps) |
| 5 | Adicionar SHA-1/SHA-256 e descarregar `google-services.json` / `GoogleService-Info.plist` | [§4.8](#48-sha-1-e-sha-256-android) |
| 6 | Editar `ambientes.js`, os dois `.firebaserc` e criar os `.env.dev` | [§5](#5-ligar-o-código-ao-firebase-ficheiros-a-editar) |
| 7 | Publicar regras, índices, segredos e Functions | [§6](#6-firebase-cli-e-publicação-do-backend) |
| 8 | Criar o 1.º administrador e semear dados | [§7](#7-primeiro-administrador-e-dados-iniciais) |
| 9 | `npm run backoffice -- dev` → http://localhost:3100 | [§8](#8-backoffice) |
| 10 | `npm run landing -- dev` → http://localhost:3200 | [§9](#9-landing-page) |
| 11 | `npm run mobile -- start` e `npm run mobile -- android:dev` | [§10](#10-app-mobile--android) |

> 💡 **A landing page não precisa de Firebase para correr localmente.** Podes vê-la logo após o passo 2.

---

## 2. Pré-requisitos do computador

### 2.1 Tabela de requisitos

| Ferramenta | Versão | Para quê | Obrigatório para |
|---|---|---|---|
| **Git** | recente | Controlo de versões (o `husky` usa-o) | tudo |
| **Node.js** | **22** | Tudo | tudo |
| **npm** | vem com o Node 22 | Gestor de pacotes | tudo |
| **JDK 17** | 17 (Temurin/OpenJDK) | Compilar o Android (Gradle do RN 0.74) | app Android |
| **Android Studio** | recente | SDK, emulador, `adb` | app Android |
| **JDK 21+** | 21 | **Emuladores do Firebase** e testes das regras (`firebase-tools` 14 exige-o) | emuladores / `test:regras` |
| **Xcode** | **15.x** (não use 16+) | Compilar iOS | app iOS |
| **Ruby + Bundler** | Ruby ≥ 2.6.10 | CocoaPods (versão fixada no `Gemfile`: `>= 1.13, < 1.15`) | app iOS |
| **Watchman** | opcional | Metro mais rápido | opcional (macOS/Linux) |
| **Python 3** | opcional | Só para regenerar imagens da marca | opcional |
| **Firebase CLI** | — | **Não precisas de instalar globalmente**: está em `firebase/node_modules` e usa-se via `npm run firebase -- …` ou `npx firebase-tools …` | Firebase |
| **gcloud CLI** | opcional | Autenticar scripts de administração sem descarregar chaves; alertas de orçamento por linha de comandos | opcional |

> ⚠️ **Dois JDKs:** o Android precisa do **17** e os emuladores do Firebase precisam do **21+**. Instala ambos e troca o `JAVA_HOME` conforme o que vais fazer (ver [§2.5](#25-java-17-e-21-trocar-entre-versões)).

### 2.2 Node.js 22 (recomendado via nvm)

**Linux / macOS**

```bash
# instalar o nvm: https://github.com/nvm-sh/nvm  (siga o comando oficial de instalação)
nvm install 22
nvm use 22
node -v     # deve mostrar v22.x
npm -v
```

Depois de descompactar o projecto, basta `nvm use` dentro da pasta `deeko/` (lê o `.nvmrc`, que contém `22`).

**Windows**

Instala o **nvm-windows** (https://github.com/coreybutler/nvm-windows) ou o instalador oficial do Node 22 em https://nodejs.org, e confirma com `node -v` num novo terminal.

> 💻 **Windows:** o Android funciona em Windows nativo. O **iOS exige macOS**. Se tiveres problemas com comandos de terminal, usa o **WSL2** (Ubuntu) para o backend/backoffice/landing, mas compila o Android a partir do Windows ou do Linux — misturar os dois no mesmo clone costuma dar problemas de caminhos.

### 2.3 Android Studio e SDK

1. Instala o **Android Studio** (https://developer.android.com/studio).
2. Abre-o → **More Actions → SDK Manager**:
   - **SDK Platforms:** marca **Android 15 (API 35)** (e, por segurança, também **Android 14 (API 34)**, que é o `targetSdk`).
   - **SDK Tools** → marca **Show Package Details** e instala:
     - **Android SDK Build-Tools `35.0.0`**
     - **NDK (Side by side) `27.2.12479018`**
     - **Android SDK Platform-Tools**
     - **Android SDK Command-line Tools (latest)**
     - **Android Emulator**
3. Define as variáveis de ambiente.

**Linux / macOS** (`~/.bashrc` ou `~/.zshrc`):

```bash
export ANDROID_HOME=$HOME/Android/Sdk          # macOS: $HOME/Library/Android/sdk
export PATH=$PATH:$ANDROID_HOME/emulator
export PATH=$PATH:$ANDROID_HOME/platform-tools
```

**Windows** (PowerShell, uma vez):

```powershell
[Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")
# Acrescenta ao PATH: %ANDROID_HOME%\platform-tools  e  %ANDROID_HOME%\emulator
```

Fecha e reabre o terminal e confirma:

```bash
adb --version
```

4. Cria um **emulador**: *Device Manager → Create device* → um Pixel com imagem do sistema **com "Google Play"** (é obrigatória para o **Google Sign-In**; sem Google Play Services o login com Google falha).

### 2.4 JDK 17

```bash
# Ubuntu / Debian
sudo apt install openjdk-17-jdk
# macOS (Homebrew)
brew install --cask temurin@17
# Windows: instala o Temurin 17 (https://adoptium.net) 
java -version     # deve indicar 17.x
```

### 2.5 Java 17 e 21: trocar entre versões

```bash
# Linux — para compilar o Android:
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
# Linux — para os emuladores do Firebase:
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64

# macOS
export JAVA_HOME=$(/usr/libexec/java_home -v 17)    # ou -v 21
```

```powershell
# Windows (sessão actual)
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17...."   # ajusta ao teu caminho
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
```

> Regra prática: **terminal A** (Java 21) para os emuladores; **terminal B** (Java 17) para `android:dev`.

### 2.6 Só macOS (para iOS)

```bash
xcode-select --install
# Xcode 15.x via App Store / developer.apple.com/download (NÃO uses o Xcode 16+ com o RN 0.74)
sudo gem install bundler          # se ainda não tiveres
brew install watchman             # opcional
```

Abre o Xcode uma vez para aceitar a licença e instalar os componentes. Precisas de um **Apple ID** (simulador) ou de uma **conta Apple Developer paga** (dispositivo real, Push, App Attest, Sign in with Apple).

### 2.7 Contas necessárias

| Conta | Para quê | Custo |
|---|---|---|
| **Google** (Firebase/Google Cloud) | Projectos Firebase | Grátis; **plano Blaze (pago por utilização) é obrigatório** para Functions, Scheduler e Secret Manager |
| **Apple Developer** | iOS em dispositivo, Push, Login com Apple, publicar na App Store | Pago (anual) |
| **Google Play Console** | Publicar na Play Store | Pago (único) |
| **Servidor SMTP** (Brevo, Mailgun, Amazon SES, Gmail com palavra-passe de aplicação) | Enviar o código de verificação por email | Há planos gratuitos |
| **GitHub** | CI/CD (opcional) | Grátis |

---

## 3. Obter o projecto e instalar dependências

### 3.1 Descompactar

```bash
unzip deeko_monorepo_completo_com_landing__1_.zip
cd deeko
nvm use                 # Node 22
node -v
```

(No Windows, usa "Extrair tudo…" e abre o terminal dentro da pasta `deeko`. **Evita caminhos longos ou com espaços/acentos**, ex.: `C:\dev\deeko`.)

### 3.2 Iniciar o repositório Git (recomendado)

O projecto usa `husky` + `commitlint` + `lint-staged` (Conventional Commits). Para os *hooks* funcionarem:

```bash
git init
git add -A
git commit -m "chore: importar projecto"
```

> Os hooks do `husky` só se instalam em repositórios Git. Se não usares Git, não faz mal: o script `prepare` termina com `husky || true`.

### 3.3 Instalar tudo

Na **raiz** do monorepo:

```bash
npm run instalar
```

Este comando executa, em sequência:

1. `apps/mobile` → `npm install --legacy-peer-deps`
2. `apps/backoffice` → `npm install`
3. `apps/landing` → `npm install`
4. `firebase` → `npm install` (inclui o **firebase-tools**)
5. `firebase/functions` → `npm install`
6. raiz → `npm install` (husky, commitlint, lint-staged)

Demora vários minutos na primeira vez. Se falhar a meio, corre cada parte à mão:

```bash
npm --prefix apps/mobile install --legacy-peer-deps
npm --prefix apps/backoffice install
npm --prefix apps/landing install
npm --prefix firebase install
npm --prefix firebase/functions install
npm install
```

### 3.4 Confirmar que o código base está saudável

```bash
npm run verificar          # marca e contratos em dia
npm run test:landing       # testes da landing (não precisam de Firebase)
npm run test:backoffice
npm run test:functions
```

### 3.5 Ver a landing já (sem Firebase)

```bash
npm run landing -- dev
# abre http://localhost:3200
```

---

## 4. Criar e configurar o projecto no Firebase

Faz esta secção **uma vez por ambiente**. Para começar, só `dev`.

### 4.1 Criar o projecto

1. Vai a https://console.firebase.google.com → **Adicionar projecto**.
2. Nome/ID: `deeko-dev` (aceita o ID que a consola sugerir; **anota-o**).
3. **Google Analytics:** pode activar (recomendado em staging/prod; em dev é opcional).
4. Cria o projecto.

### 4.2 Passar para o plano Blaze

Consola → ícone de engrenagem → **Utilização e faturação → Modificar plano → Blaze**.

Obrigatório para: **Cloud Functions**, **Cloud Scheduler** (o projecto tem 15 funções agendadas), **Secret Manager** e, em projectos novos, normalmente também o **Storage**. O plano Blaze tem um nível gratuito mensal, mas **não tem tecto de custo**: configura já os alertas de orçamento ([§13.4](#134-alertas-de-orçamento-obrigatório-antes-de-abrir-ao-público)).

### 4.3 Registar as apps

Em **Definições do projecto (engrenagem) → Geral → As tuas apps**, regista três apps:

**a) Android**

| Campo | Valor (em `dev`) |
|---|---|
| Nome do pacote Android | **`com.deeko.dev`** |
| Nome da app | Deeko Dev |
| Certificado SHA-1 | Podes deixar em branco agora (acrescentas no [§4.8](#48-sha-1-e-sha-256-android)) |

> Em `staging` usa `com.deeko.staging`; em `prod` usa `com.deeko`. **Não descarregues o `google-services.json` ainda** (só depois de activar Google Sign-In e registar os SHA — [§4.8](#48-sha-1-e-sha-256-android)).

**b) iOS**

| Campo | Valor |
|---|---|
| ID do pacote (Bundle ID) | **`com.deeko`** (o mesmo nos 3 ambientes, porque cada ambiente é um projecto diferente) |
| Nome da app | Deeko Dev |
| ID da App Store | em branco |

**c) Web** (para o backoffice) — ícone `</>`:

| Campo | Valor |
|---|---|
| Nome da app | Deeko Backoffice Dev |
| Firebase Hosting | não marques agora |

Depois de registar, a consola mostra o objecto `firebaseConfig`. **Copia estes 4 valores** (vais precisar deles no [§5.5](#55-backoffice-appsbackofficeenvdev)):

```
apiKey      → NEXT_PUBLIC_FIREBASE_API_KEY
authDomain  → NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
projectId   → NEXT_PUBLIC_FIREBASE_PROJECT_ID
appId       → NEXT_PUBLIC_FIREBASE_APP_ID
```

> Podes voltar a vê-los em *Definições do projecto → As tuas apps → Web → Configuração do SDK*.

### 4.4 Authentication

**Build → Authentication → Começar → Método de início de sessão**. Activa:

| Método | O que fazer |
|---|---|
| **Email/palavra-passe** | Activar. **Não** activar "link por email (sem palavra-passe)". |
| **Google** | Activar; escolhe o email de suporte. Em **Configuração do SDK Web**, copia o **ID de cliente Web** (termina em `.apps.googleusercontent.com`) → vai para `googleWebClientId` ([§5.1](#51-appsmobilesrcconfigambientesjs)). |
| **Telefone** | Activar. Em **Definições → Política de região de SMS**, permite **Angola (+244)**. Em **Números de telefone para testes**, adiciona números fictícios (ex.: `+244 900 000 000` com código `123456`) para testares sem gastar SMS. |
| **Apple** | Só se fores publicar em iOS: exige conta Apple Developer. Passo a passo em `docs/4. LOGIN_APPLE.md`. Pode ficar para depois. |

Em **Authentication → Definições → Acções do utilizador**, mantém a **protecção contra enumeração de emails** activa (a app conta com ela).

Em **Authentication → Definições → Domínios autorizados**: `localhost` já vem por omissão (serve para o backoffice local). Quando publicares o backoffice, o domínio `<projecto>.web.app` já vem; acrescenta domínios próprios, se houver.

### 4.5 Firestore

**Build → Firestore Database → Criar base de dados**

- Modo: **produção** (as regras do repositório serão publicadas a seguir).
- Localização: escolhe **uma** e usa a **mesma nos três ambientes** — `eur3` (Europa, multi-região) ou `europe-west1`. As Functions correm em `europe-west1`; **a localização do Firestore não se pode mudar depois**.

### 4.6 Storage

**Build → Storage → Começar** → modo de produção → mesma localização do Firestore.

> Tem de estar activado **antes** de publicar as regras (o comando de regras publica também `storage.rules`). Se a consola exigir Blaze, já o tens do [§4.2](#42-passar-para-o-plano-blaze).

### 4.7 Cloud Messaging, Crashlytics e Analytics

- **Cloud Messaging (FCM):** já vem activo. No **iOS**, falta carregar a **chave APNs** (`.p8`) em *Definições do projecto → Cloud Messaging → Configuração da app Apple* (só com conta Apple Developer).
- **Crashlytics:** menu *Release & Monitor → Crashlytics → Activar*.
- **Analytics:** activo se o escolheste na criação.
- **App Check:** em `dev` está **desligado** (`ambientes.js`). Em staging/prod só se "exige" (enforce) depois de a app com App Check estar distribuída — [§13.3](#133-app-check-staging-e-prod).

### 4.8 SHA-1 e SHA-256 (Android)

**Obrigatório** para o Google Sign-In (erro `DEVELOPER_ERROR`) e para o SMS (`auth/app-not-authorized`).

**Opção A — keytool (mais simples, usa a chave de debug que vem no repositório):**

```bash
cd apps/mobile/android
keytool -list -v -keystore app/debug.keystore -alias androiddebugkey -storepass android -keypass android
```

Copia o **SHA1** e o **SHA256** da saída.

**Opção B — Gradle:**

```bash
cd apps/mobile/android
./gradlew signingReport          # Windows: gradlew.bat signingReport
```

Procura a variante `devDebug` e copia SHA-1 e SHA-256.

Na consola: **Definições do projecto → As tuas apps → app Android `com.deeko.dev` → Adicionar impressão digital** → cola o SHA-1 e depois o SHA-256.

> Mais tarde, para **release**, acrescenta também os SHA da tua *upload key* e, se usares Play App Signing, os da chave de assinatura da Play Console.

### 4.9 Descarregar os ficheiros de configuração nativos

⚠️ **Faz isto só depois de:** activar o provedor Google ([§4.4](#44-authentication)) **e** adicionar os SHA ([§4.8](#48-sha-1-e-sha-256-android)). Caso contrário o ficheiro vem **sem o cliente OAuth** e o Google Sign-In não funciona (o verificador acusa-o).

Na consola → *Definições do projecto → As tuas apps*:

| Ficheiro | Descarregar da app | Guardar em |
|---|---|---|
| `google-services.json` | Android `com.deeko.dev` | `apps/mobile/android/app/src/dev/google-services.json` |
| `GoogleService-Info.plist` | iOS `com.deeko` | `apps/mobile/ios/Firebase/dev/GoogleService-Info.plist` |

(Para `staging` e `prod` os mesmos ficheiros vão para as pastas `staging/` e `prod/` correspondentes.)

Cada pasta tem um `*.example` — podes apagá-lo ou deixá-lo; o que conta é o ficheiro real com o nome exacto acima.

> Estes ficheiros **não são segredos** (as chaves ficam restringidas à app) e o projecto versiona-os no Git.
>
> O `apps/mobile/android/app/google-services.json` e o `apps/mobile/ios/deeko/GoogleService-Info.plist` que vêm no zip são **modelos com marcadores** (`COLOCA-AQUI-…`). Com o Android em flavors, o Gradle usa o ficheiro de `src/<flavor>/`, por isso o modelo da raiz de `app/` pode ficar como está.

---

## 5. Ligar o código ao Firebase (ficheiros a editar)

Esta é a secção onde mais erros acontecem. A regra de ouro: **o mesmo ID de projecto tem de aparecer, igual, em todos os sítios.**

### 5.1 `apps/mobile/src/config/ambientes.js`

Substitui os marcadores por ambiente:

```js
export const AMBIENTES = {
  dev: {
    projectId: 'deeko-dev',                       // ← o teu ID real do projecto dev
    dominioLinks: 'dev.deeko.com',                // domínio dos links de partilha (ver §6.9)
    googleWebClientId: '1234567890-abc...apps.googleusercontent.com',  // ← Web client ID (Auth → Google)
    appCheck: { activo: false, forcarDebug: true, debugToken: null },
    telemetria: { analytics: false, crashlytics: false },
  },
  staging: { projectId: 'COLOCA-AQUI-O-ID-DO-PROJECTO-STAGING', /* … preenche quando o criares */ },
  prod:    { projectId: 'COLOCA-AQUI-O-ID-DO-PROJECTO-PROD',    /* … preenche quando o criares */ },
};
```

- `projectId` tem de ser **igual** ao `project_id` dentro do `google-services.json` desse ambiente (é assim que a app descobre em que ambiente está).
- `googleWebClientId` tem de ser o cliente **Web** (tipo 3) — o mesmo que aparece no `google-services.json`.
- Se ainda não tens `staging`/`prod`, **deixa os marcadores** e usa só `dev`; a app cai em `dev` com um aviso.

### 5.2 `firebase/.firebaserc` e `apps/backoffice/.firebaserc`

**Há dois ficheiros `.firebaserc`** (o do backoffice é independente) e **ambos** têm marcadores. Preenche os dois **com os mesmos IDs**:

```json
{
  "projects": {
    "default": "deeko-dev",
    "dev": "deeko-dev",
    "staging": "COLOCA-AQUI-O-ID-DO-PROJECTO-STAGING",
    "prod": "COLOCA-AQUI-O-ID-DO-PROJECTO-PROD"
  }
}
```

> Os aliases `dev`, `staging` e `prod` são usados por **todos** os scripts (`--project dev`, `--project staging`…). **Não os renomeies.**

### 5.3 `firebase/functions/.env.dev`

Cria o ficheiro a partir do modelo:

```bash
cp firebase/functions/.env.example firebase/functions/.env.dev
```

Edita-o (valores para `dev`):

```ini
EMAIL_REMETENTE="Deeko <nao-responder@o-teu-dominio.com>"
APPCHECK_OBRIGATORIO=false

# Origens autorizadas a chamar as funções de administração (CORS). Vazio = qualquer origem (só em dev).
BACKOFFICE_ORIGENS=

# Pagamentos: em dev usa o fornecedor simulado
PAGAMENTOS_FORNECEDOR=simulado
PAGAMENTOS_AMBIENTE=teste
PAGAMENTOS_URL_BASE=
PAGAMENTOS_ENTIDADE=
PAGAMENTOS_BANCO="Banco de Teste"
PAGAMENTOS_TITULAR="Deeko, Lda"
PAGAMENTOS_IBAN="AO06 0000 0000 0000 0000 0000 0"

# Links de partilha (deve coincidir com dominioLinks em ambientes.js)
DOMINIO_PARTILHA=dev.deeko.com
LINK_PLAY_STORE=https://play.google.com/store/apps/details?id=com.deeko
LINK_APP_STORE=
```

> O Firebase CLI escolhe `.env.dev` automaticamente quando fazes deploy com `--project dev`. Estes ficheiros **não vão para o Git** (`.gitignore`).

### 5.4 Segredos das Functions (Secret Manager)

As Functions declaram **3 segredos** — têm de existir **antes** do deploy das Functions (senão o deploy falha ou pede o valor):

| Segredo | Uso | Valor em `dev` |
|---|---|---|
| `SMTP_URL` | Envio do código de verificação por email | `smtps://UTILIZADOR:PALAVRA@smtp.exemplo.com:465` |
| `PAGAMENTOS_API_KEY` | Chave da API do fornecedor de pagamentos | Qualquer valor (fornecedor simulado) |
| `PAGAMENTOS_WEBHOOK_SEGREDO` | Segredo HMAC dos webhooks | Qualquer valor (fornecedor simulado) |

Define-os (o CLI pede o valor no terminal), a partir da pasta `firebase/`:

```bash
cd firebase
npx firebase-tools login          # abre o browser; faz login com a conta Google do projecto
npx firebase-tools functions:secrets:set SMTP_URL --project dev
npx firebase-tools functions:secrets:set PAGAMENTOS_API_KEY --project dev
npx firebase-tools functions:secrets:set PAGAMENTOS_WEBHOOK_SEGREDO --project dev
```

**Sem SMTP ainda?** Podes pôr um valor provisório em `SMTP_URL` (ex.: `smtp://localhost:25`) só para o deploy passar, mas **o código de verificação por email não será enviado**. Alternativas:

- Usar um SMTP gratuito (Brevo, etc.) — recomendado; ou
- Em `apps/mobile/src/config/firebase.js` pôr `CANAIS_VERIFICACAO.EMAIL = false` (a app passa a usar só SMS e/ou o email de verificação nativo do Firebase, que funciona no Spark/Blaze sem SMTP).

### 5.5 `apps/backoffice/.env.dev`

```bash
cd apps/backoffice
cp .env.example .env.dev
```

Preenche com os 4 valores da app **Web** ([§4.3 c](#43-registar-as-apps)):

```ini
NEXT_PUBLIC_DEEKO_AMBIENTE=dev
NEXT_PUBLIC_FIREBASE_API_KEY=AIza...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=deeko-dev.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=deeko-dev
NEXT_PUBLIC_FIREBASE_APP_ID=1:123456789:web:abc123
NEXT_PUBLIC_FIREBASE_REGIAO=europe-west1
NEXT_PUBLIC_USAR_EMULADORES=false
```

> ⚠️ `NEXT_PUBLIC_DEEKO_AMBIENTE` **tem de coincidir com o nome do ficheiro** (`.env.dev` → `dev`). O script recusa-se a correr se não coincidir, e recusa `USAR_EMULADORES=true` fora do `.env.emuladores`.

### 5.6 `apps/landing/.env.dev` (opcional)

Em dev não é necessário. Só precisas dele para ver/testar os dados de contacto e lojas:

```bash
cd apps/landing
cp .env.example .env.dev
```

```ini
NEXT_PUBLIC_DEEKO_AMBIENTE=dev
NEXT_PUBLIC_SITE_URL=http://localhost:3200
NEXT_PUBLIC_LINK_PLAY_STORE=
NEXT_PUBLIC_LINK_APP_STORE=
NEXT_PUBLIC_EMAIL_APOIO=apoio@exemplo.com
NEXT_PUBLIC_EMAIL_PRIVACIDADE=privacidade@exemplo.com
NEXT_PUBLIC_EMAIL_PARCEIROS=
NEXT_PUBLIC_WHATSAPP=244900000000
NEXT_PUBLIC_EMPRESA_NOME=
NEXT_PUBLIC_EMPRESA_NIF=
NEXT_PUBLIC_EMPRESA_MORADA=
NEXT_PUBLIC_TEXTOS_LEGAIS_REVISTOS=false
```

### 5.7 `apps/mobile/.env` (legado — ignorar)

O ficheiro `apps/mobile/.env` só contém `API_URL=http://localhost:3000/v1` (a antiga API REST `deeko-api`). **Nenhum código da app o lê** (não há `react-native-config` nem `@env`). Não precisas de o editar. O backend actual é o Firebase.

### 5.8 Verificar a configuração do mobile

```bash
npm run mobile -- firebase:verificar -- dev
```

Verifica: IDs preenchidos, `.firebaserc` coerente, pacote/bundle certos, projecto certo, **Web client ID igual ao de `ambientes.js`**, SHA-1 registado e `REVERSED_CLIENT_ID` no iOS. Termina com código 1 se houver **erros** (avisos não falham). Sem argumento, verifica os 3 ambientes (e vai falhar nos que ainda não criaste — é normal).

---

## 6. Firebase CLI e publicação do backend

Todos os comandos desta secção são a partir da **raiz** do monorepo, com `npm run firebase -- <script>` (corre o script na pasta `firebase/`).

### 6.1 Login no Firebase CLI

```bash
cd firebase
npx firebase-tools login
npx firebase-tools projects:list      # deve listar o teu projecto dev
cd ..
```

### 6.2 Publicar regras, índices e Storage

```bash
npm run firebase -- deploy:regras:dev
```

Faz: `firebase deploy --only firestore:rules,firestore:indexes,storage --project dev`.

Depois vai à consola → **Firestore → Índices** e **espera até todos ficarem "Enabled"** (pode levar alguns minutos; sem isso, certas consultas dão erro *"The query requires an index"*).

### 6.3 Publicar as Cloud Functions

```bash
npm run firebase -- deploy:funcoes:dev
```

Faz: `npm --prefix functions ci` e depois `firebase deploy --only functions --project dev`.

O que esperar:

- Na **1.ª vez** o CLI pede para activar APIs (Cloud Functions, Cloud Build, Artifact Registry, Eventarc, Cloud Scheduler, Secret Manager…). Responde **sim**. Precisas de ser **Proprietário** do projecto.
- Pode demorar **10 a 20 minutos** (são muitas funções, 15 delas agendadas).
- Pode perguntar sobre uma **política de limpeza do Artifact Registry** — aceita um valor (ex.: 1 dia).
- Em caso de erro, relê o log: causas típicas são segredo em falta ([§5.4](#54-segredos-das-functions-secret-manager)), plano Blaze não activo, ou região diferente.

No fim, confirma na consola → **Functions** que as funções aparecem em `europe-west1`.

> A região `europe-west1` está fixa em `firebase/functions/index.js` (`const REGIAO`), em `apps/mobile/src/config/firebase.js` (`REGIAO_FUNCTIONS`) e no backoffice (`NEXT_PUBLIC_FIREBASE_REGIAO`). **Têm de coincidir.**

### 6.4 Sites do Hosting (backoffice e landing)

Cada projecto Firebase tem **um site por omissão** (`<projecto>.web.app`). O projecto usa dois sites distintos:

| Site | Serve | Como se liga |
|---|---|---|
| **Site por omissão** (`deeko-dev.web.app`) | **Backoffice** (`apps/backoffice/firebase.json`, sem `target`) | automático |
| **Site extra** (ex.: `deeko-dev-partilha`) | **Landing** + `/convite/**` e `/p/**` → Function `paginaPartilha` (`firebase/firebase.json`, target `partilha`) | tens de criar e ligar (abaixo) |

Criar o site extra e ligar o target (**uma vez por ambiente**):

```bash
cd firebase
npx firebase-tools hosting:sites:create deeko-dev-partilha --project dev
npx firebase-tools target:apply hosting partilha deeko-dev-partilha --project dev
cd ..
```

O segundo comando grava o mapeamento em `firebase/.firebaserc`. **Faz commit** dessa alteração.

> O nome do site (`deeko-dev-partilha`) é global como os IDs de projecto: se estiver ocupado, escolhe outro.

### 6.5 Publicar a landing + página de partilha

```bash
npm run firebase -- deploy:partilha:dev
```

Faz: build da landing (`build:dev`) e `firebase deploy --only hosting:partilha,functions:paginaPartilha --project dev`. No fim aparece o URL (`https://deeko-dev-partilha.web.app`).

### 6.6 (Opcional) Domínios e deep links

Só é necessário para **links de convite/partilha** abrirem a app directamente e mostrarem pré-visualização. Para **correr** a app não é preciso. Resumo (detalhe em `docs/LINKS_PARTILHA.md`):

1. Ligar o domínio (`dev.deeko.com`, `staging.deeko.com`, `deeko.com`) ao site Hosting `partilha` (consola → Hosting → Adicionar domínio personalizado).
2. O **mesmo domínio** tem de estar em quatro sítios:
   - `dominioLinks` em `apps/mobile/src/config/ambientes.js`
   - `DOMINIO_PARTILHA` em `firebase/functions/.env.<ambiente>`
   - `manifestPlaceholders linksHost` em `apps/mobile/android/app/build.gradle` (por flavor)
   - `applinks:` nos entitlements iOS (`apps/mobile/ios/deeko/deeko.entitlements` e `deekoRelease.entitlements`)
3. Preencher `firebase/hosting-partilha/.well-known/assetlinks.json` (3 × SHA-256 de cada pacote) e `apple-app-site-association` (Team ID da Apple). **Enquanto tiverem os marcadores `COLOCA…`, os deep links não são verificados** (não impede a app de correr).
4. Verificar: `curl -I https://<dominio>/.well-known/apple-app-site-association` → `200` e `content-type: application/json`.

### 6.7 Reconstruir o índice de pesquisa

Depois do 1.º deploy e de teres o backoffice a funcionar ([§8](#8-backoffice)): **Backoffice → Pesquisa → reconstruir índice**. A pesquisa global da app depende disto.

---

## 7. Primeiro administrador e dados iniciais

O backoffice só deixa entrar quem tem um **papel** (`admin`, `moderador`, `parceiros`). O primeiro `admin` tem de ser criado por script. Faz-se **uma vez por ambiente**.

### 7.1 Credenciais para correr os scripts

Os scripts usam o Admin SDK. Escolhe **uma** forma de os autenticar.

**Opção A — gcloud (sem descarregar chaves; recomendada):**

```bash
gcloud auth application-default login
```

**Opção B — chave de conta de serviço:**

Consola → Definições do projecto → **Contas de serviço → Gerar nova chave privada** → guarda o JSON **fora do repositório** (ex.: `~/chaves/deeko-dev.json`).

> ⚠️ **Nunca** faças commit deste ficheiro. Apaga-o quando já não precisares.

### 7.2 Criar a conta (email verificado)

O script `definirAdmin.js` **recusa** contas com email **não verificado**. Há duas formas de obter uma conta verificada:

**Opção 1 — Registar-te na própria app** (já com `dev` a funcionar e SMTP configurado) e verificar o email com o código. É o caminho "normal" e cria também os documentos do utilizador.

**Opção 2 — Criar a conta na consola e marcar o email como verificado por script** (útil se ainda não tens a app a correr nem SMTP):

1. Consola → **Authentication → Utilizadores → Adicionar utilizador** → email e palavra-passe.
2. Cria (local, não versionar) o ficheiro `firebase/functions/scripts/_verificarEmail.js`:

   ```js
   'use strict';
   const { initializeApp } = require('firebase-admin/app');
   const { getAuth } = require('firebase-admin/auth');
   initializeApp();
   (async () => {
     const email = process.argv[2];
     const u = await getAuth().getUserByEmail(email.toLowerCase());
     await getAuth().updateUser(u.uid, { emailVerified: true });
     console.log('Email marcado como verificado:', email);
   })().catch(e => { console.error(e.message); process.exit(1); });
   ```

3. Corre-o (ver 7.3 para a forma de definir variáveis em cada sistema).

### 7.3 Atribuir o papel `admin`

A partir de `firebase/functions`:

**Linux / macOS**

```bash
cd firebase/functions
export GOOGLE_CLOUD_PROJECT=deeko-dev
# só com a Opção B:  export GOOGLE_APPLICATION_CREDENTIALS=$HOME/chaves/deeko-dev.json

node scripts/_verificarEmail.js eu@exemplo.com     # só se usaste a Opção 2
node scripts/definirAdmin.js eu@exemplo.com
```

**Windows (PowerShell)**

```powershell
cd firebase\functions
$env:GOOGLE_CLOUD_PROJECT = "deeko-dev"
# só com a Opção B:  $env:GOOGLE_APPLICATION_CREDENTIALS = "C:\chaves\deeko-dev.json"

node scripts/_verificarEmail.js eu@exemplo.com
node scripts/definirAdmin.js eu@exemplo.com
```

Outros papéis: `node scripts/definirAdmin.js ana@exemplo.com --papeis=moderador,parceiros` · remover: `--remover`. Depois do 1.º admin, os papéis gerem-se no backoffice (**Equipa**).

> Quem recebe o papel tem de **terminar sessão e voltar a entrar** no painel.

### 7.4 Semear dados iniciais

Ainda em `firebase/functions`, com as mesmas variáveis definidas:

```bash
node scripts/semearCatalogo.js          # 3 planos de subscrição (mensal 1500, trimestral 4000, anual 14000 Kz)
node scripts/semearConquistas.js        # 8 conquistas de arranque
node scripts/semearRegrasPontuacao.js   # (opcional) regras de pontos visíveis/editáveis no backoffice
```

Todos são idempotentes (só criam o que não existe). Os preços reais confirmam-se no backoffice (**Planos**). **Parceiros, recompensas e desafios** criam-se no backoffice.

> `migrarSocial.js` **não é necessário** num projecto novo (só migra perfis de fases antigas).

---

## 8. Backoffice

### 8.1 Correr em desenvolvimento

```bash
npm run backoffice -- dev
# http://localhost:3100
```

Usa o `.env.dev`. A faixa no topo mostra o ambiente e o projecto.

**Login:** email e palavra-passe da conta que recebeu o papel (§7). Se aparecer *"Esta conta não tem permissões de administração"*, termina sessão e entra de novo (os papéis lêem-se ao vivo, mas a sessão tem de ser renovada) e confirma que o `definirAdmin` correu no **mesmo projecto**.

Se aparecer *"Falta configurar o Firebase deste ambiente"*, o `.env.dev` está em falta ou incompleto ([§5.5](#55-backoffice-appsbackofficeenvdev)).

### 8.2 Primeiros passos no painel

1. **Parceiros** → criar um parceiro de teste.
2. **Recompensas** → criar uma recompensa desse parceiro (ex.: 100 pontos, estado **Activa**).
3. **Desafios** → criar um desafio (ex.: Distância 5 km, início já, fim daqui a 7 dias, estado **Activo**).
4. **Regras de pontos / Planos / Conquistas** → rever os valores semeados.
5. **Pesquisa** → reconstruir o índice ([§6.7](#67-reconstruir-o-índice-de-pesquisa)).
6. **Equipa** → atribuir papéis a outras contas.

Toda a alteração fica na **Auditoria** (quem, quando, motivo, antes/depois).

### 8.3 Compilar e publicar

```bash
npm run backoffice -- build:dev           # gera apps/backoffice/out/
npm run backoffice -- deploy:dev          # build + firebase deploy --only hosting --project dev
```

O deploy publica no **site por omissão** do projecto: `https://deeko-dev.web.app`. (Usa `apps/backoffice/.firebaserc` — [§5.2](#52-firebaserc-e-appsbackofficefirebaserc).)

Depois de publicar:

- Em `firebase/functions/.env.dev`, define `BACKOFFICE_ORIGENS=https://deeko-dev.web.app` (CORS) e volta a fazer `deploy:funcoes:dev`. Obrigatório em staging/prod; opcional em dev.
- Authentication → **Domínios autorizados**: confirma que o domínio do backoffice está lá.

### 8.4 Testes

```bash
npm run backoffice -- test
```

---

## 9. Landing page

### 9.1 Correr em desenvolvimento

```bash
npm run landing -- dev
# http://localhost:3200
```

Antes do arranque, o script `predev` copia `firebase/hosting-partilha/.well-known` e `og-padrao.png` para `apps/landing/public/` (não precisas de fazer nada).

Páginas: `/`, `/como-funciona/`, `/funcionalidades/`, `/planos/`, `/parceiros/`, `/ajuda/`, `/sobre/`, `/contactos/`, `/privacidade/`, `/termos/`, `/reembolso/`, `/eliminar-conta/`.

> `/convite/**` e `/p/**` **não são desta app** — em produção são reencaminhadas para a Function `paginaPartilha`; localmente dão 404.

### 9.2 Compilar

```bash
npm run landing -- build:dev
npm run landing -- build:staging
npm run landing -- build:prod
```

O resultado vai para `apps/landing/out/` (site estático).

### 9.3 Produção: o build recusa-se a correr até estar tudo preenchido

`build:prod` **falha** enquanto faltar, no `.env.prod`:

| Variável | Descrição |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Endereço público (ex.: `https://deeko.com`) |
| `NEXT_PUBLIC_EMAIL_APOIO` | Email de apoio |
| `NEXT_PUBLIC_EMAIL_PRIVACIDADE` | Email para pedidos de privacidade |
| `NEXT_PUBLIC_EMPRESA_NOME` | Nome legal do titular |
| `NEXT_PUBLIC_EMPRESA_NIF` | NIF do titular |
| `NEXT_PUBLIC_EMPRESA_MORADA` | Morada do titular |
| `NEXT_PUBLIC_TEXTOS_LEGAIS_REVISTOS=true` | Só depois de o **jurídico** rever Privacidade, Termos e Reembolso (`src/lib/legal.js` é um rascunho técnico) |

Também: `NEXT_PUBLIC_LINK_PLAY_STORE` e `NEXT_PUBLIC_LINK_APP_STORE` (em branco → botão "Em breve"). Só `prod` é indexável pelos motores de pesquisa.

### 9.4 Publicar

A landing é servida pelo site `partilha` (ver [§6.4](#64-sites-do-hosting-backoffice-e-landing)):

```bash
npm run firebase -- deploy:partilha:dev        # ou :staging / :prod
```

### 9.5 Testes

```bash
npm run landing -- test
```

Os testes confirmam que o conteúdo do site (pontos, níveis, planos, convites) **coincide com o servidor e com a app** — falham se alguém mudar uma regra num sítio e esquecer o outro.

---

## 10. App mobile — Android

### 10.1 Pré-verificações

- [ ] JDK 17 activo (`java -version`) — **não** o 21.
- [ ] `ANDROID_HOME` definido; `adb --version` funciona.
- [ ] `apps/mobile/android/app/src/dev/google-services.json` existe e é o do projecto `dev` ([§4.9](#49-descarregar-os-ficheiros-de-configuração-nativos)).
- [ ] `ambientes.js` preenchido ([§5.1](#51-appsmobilesrcconfigambientesjs)); `npm run mobile -- firebase:verificar -- dev` sem erros.
- [ ] Backend `dev` publicado ([§6](#6-firebase-cli-e-publicação-do-backend)).

### 10.2 Ligar um dispositivo

**Emulador:** abre o *Device Manager* do Android Studio e arranca o AVD (imagem com Google Play).

**Telemóvel físico:**
1. Activa **Opções de programador** (toca 7× em *Número da compilação*) e **Depuração USB**.
2. Liga por cabo e aceita a chave RSA no telemóvel.
3. Confirma: `adb devices` (deve listar o dispositivo como `device`).

### 10.3 Arrancar

Em **dois terminais**, na raiz do monorepo:

```bash
# Terminal 1 — Metro (deixa aberto)
npm run mobile -- start

# Terminal 2 — compilar e instalar a variante dev (com.deeko.dev)
npm run mobile -- android:dev
```

O 1.º build demora (descarrega dependências Gradle, compila código nativo): **5 a 20 minutos**. Os seguintes são bem mais rápidos.

Variantes disponíveis (podem coexistir instaladas ao mesmo tempo):

| Comando | Pacote | Projecto Firebase |
|---|---|---|
| `npm run mobile -- android:dev` | `com.deeko.dev` | dev |
| `npm run mobile -- android:staging` | `com.deeko.staging` | staging |
| `npm run mobile -- android:prod` | `com.deeko` | prod |

**Telemóvel físico** — se a app não encontrar o Metro:

```bash
adb reverse tcp:8081 tcp:8081
```

### 10.4 Primeira utilização

- O ecrã de login tem **"Continuar sem conta (demo)"** (activo por `MODO_DEMO_ACTIVO = true` em `apps/mobile/src/config/firebase.js`): permite navegar na app com dados de exemplo, sem backend. Põe `false` antes de publicar.
- **Registo real:** email + palavra-passe → verificação por **código** (email ou SMS) → NIF, contacto, género, país, cidade, actividade e objectivo. Cada conta é única por **NIF**.
- **SMS em dev:** usa os **números de teste** configurados no [§4.4](#44-authentication) para não gastar SMS.
- **Google Sign-In:** exige emulador com **Google Play**, SHA-1/SHA-256 registados e `googleWebClientId` correcto.
- **Mapas:** MapLibre + OpenFreeMap — **não precisa de chave de API**.
- **Permissões de localização:** aceita-as (a app regista o percurso em segundo plano via serviço em primeiro plano).

### 10.5 Fluxo de desenvolvimento diário

```bash
npm run mobile -- start                    # Metro
npm run mobile -- android:dev              # só quando mudas código nativo ou dependências
npm run mobile -- start -- --reset-cache   # se o Metro não vê alterações
```

Alterações em JavaScript aparecem com *Fast Refresh* (sem recompilar). Menu de desenvolvimento no emulador: `Ctrl+M` (Windows/Linux) ou `Cmd+M` (macOS).

---

## 11. App mobile — iOS (macOS)

> Só em Mac, com Xcode **15.x**.

### 11.1 Instalar os Pods

```bash
cd apps/mobile
bundle install
cd ios
bundle exec pod install
cd ../../..
```

(O Podfile usa **frameworks estáticos**, exigência do Firebase. Usa sempre `bundle exec pod install`.)

### 11.2 Ficheiro Firebase do ambiente

`apps/mobile/ios/Firebase/dev/GoogleService-Info.plist` ([§4.9](#49-descarregar-os-ficheiros-de-configuração-nativos)).

Um *Run Script* do Xcode (`ios/scripts/configurar-firebase.sh`) copia o `.plist` do ambiente escolhido para a app e **escreve os URL schemes** do Google (`REVERSED_CLIENT_ID`) e do SMS — **não os copies à mão**.

### 11.3 Correr

```bash
npm run mobile -- start                  # Metro, noutro terminal
npm run mobile -- ios:dev                # DEEKO_ENV=dev react-native run-ios (simulador)
```

Ou abre `apps/mobile/ios/deeko.xcworkspace` no Xcode (**o `.xcworkspace`, nunca o `.xcodeproj`**) → escolhe o *scheme* `deeko` e um simulador/dispositivo → ▶.

### 11.4 Escolher o ambiente

Xcode → target **deeko** → *Build Settings → User-Defined → `DEEKO_ENV`* = `dev` (omissão), `staging` ou `prod`. Ou na linha de comandos: `DEEKO_ENV=staging`.

> No iOS o ambiente muda por *build setting*, não por flavor com Bundle ID próprio: **não** consegues ter dev e prod instalados em simultâneo no mesmo iPhone (no Android consegues).

### 11.5 Dispositivo real (conta Apple Developer paga)

1. Xcode → target **deeko** → *Signing & Capabilities* → escolhe a tua **Team**.
2. No *App ID* `com.deeko` do portal da Apple, activa: **Push Notifications**, **App Attest**, **Sign in with Apple** e (para deep links) **Associated Domains**. O projecto já traz os entitlements (`deeko.entitlements` em Debug e `deekoRelease.entitlements` em Release).
3. Carrega a **chave APNs** (`.p8`) na consola Firebase (Cloud Messaging) — sem ela o SMS cai num reCAPTCHA no browser e o push não chega.
4. Login com a Apple: `docs/4. LOGIN_APPLE.md` (Team ID, Key ID e `.p8` no Firebase — sem isto, a revogação ao eliminar a conta falha).

No **simulador** nada disto é necessário.

---

## 12. Emuladores do Firebase (desenvolver sem custos)

Permitem correr **Auth, Firestore, Storage e Functions** na tua máquina, sem tocar em dados reais nem gastar SMS.

### 12.1 Requisitos

- **JDK 21+** activo (ver [§2.5](#25-java-17-e-21-trocar-entre-versões)).
- Pastas e dependências instaladas ([§3](#3-obter-o-projecto-e-instalar-dependências)).

### 12.2 Segredos locais das Functions

Para as funções que usam segredos nos emuladores, cria `firebase/functions/.secret.local`:

```ini
PAGAMENTOS_API_KEY=qualquer-valor
PAGAMENTOS_WEBHOOK_SEGREDO=qualquer-valor
```

(Já está no `.gitignore`.) O envio de email por SMTP falha nos emuladores — olha para o código nos logs do emulador ou desliga `CANAIS_VERIFICACAO.EMAIL`.

### 12.3 Arrancar

```bash
npm run firebase -- emuladores
```

| Serviço | Porta |
|---|---|
| Authentication | 9099 |
| Firestore | 8080 |
| Functions | 5001 |
| Storage | 9199 |
| **UI dos emuladores** | **4000** → http://localhost:4000 |

O script `emuladores` arranca só **Auth, Firestore, Storage e Functions** (o Hosting, porta 5000, está configurado em `firebase.json` mas não arranca por omissão).

Nos emuladores de Auth os **SMS não são enviados**: o código aparece na UI.

### 12.4 Backoffice contra os emuladores

```bash
cd apps/backoffice
cp .env.emuladores.example .env.emuladores
npm run dev:emuladores           # http://localhost:3100
```

> ⚠️ **Mesmo ID de projecto em todo o lado.** O `.env.emuladores.example` usa `demo-deeko`. Como `firebase.json` tem `singleProjectMode: true`, o emulador corre sob **um** ID de projecto. Se a app mobile usa o `projectId` de `dev` (vem do `google-services.json`), alinha o resto: ou arranca com `npx firebase-tools emulators:start --project demo-deeko` e usa `demo-deeko` no `.env.emuladores`, ou então põe no `.env.emuladores` o ID real do teu projecto `dev`. O que importa é **coincidirem**.

### 12.5 App mobile contra os emuladores

Em `apps/mobile/src/config/firebase.js`:

```js
export const EMULADORES = {
  ACTIVOS: true,                                              // ← mudar para true
  HOST: Platform.OS === 'android' ? '10.0.2.2' : 'localhost', // emulador Android → 10.0.2.2
  // …
};
```

- **Emulador Android:** `10.0.2.2` (já é a omissão).
- **iOS simulator:** `localhost`.
- **Telemóvel físico:** `HOST` = IP da tua máquina na rede local (ex.: `'192.168.1.20'`).

Só funciona com `__DEV__` (builds de debug). Volta a pôr `ACTIVOS: false` quando acabares.

### 12.6 Criar um admin nos emuladores

```bash
cd firebase/functions
# bash:
FIRESTORE_EMULATOR_HOST=localhost:8080 FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 \
GOOGLE_CLOUD_PROJECT=demo-deeko node scripts/definirAdmin.js eu@exemplo.com
```

(Cria primeiro a conta na UI dos emuladores — http://localhost:4000 → Authentication — e marca o email como verificado, ou regista-te na app. O `GOOGLE_CLOUD_PROJECT` tem de ser o ID que os emuladores estão a usar.)

---

## 13. Staging e produção

Repete, para cada ambiente, o mesmo processo do `dev` (§4 a §7), mudando os nomes.

### 13.1 Checklist por ambiente

| Passo | `staging` | `prod` |
|---|---|---|
| Criar projecto Firebase + Blaze | `deeko-staging` | `deeko-prod` |
| Registar apps Android / iOS / Web | `com.deeko.staging` / `com.deeko` / Web | `com.deeko` / `com.deeko` / Web |
| Auth (Email, Google, Telefone, Apple) | ✔ | ✔ |
| Firestore + Storage (mesma região) | ✔ | ✔ |
| SHA-1/SHA-256 (debug **e** release/Play) | ✔ | ✔ |
| `google-services.json` → `android/app/src/<amb>/` | ✔ | ✔ |
| `GoogleService-Info.plist` → `ios/Firebase/<amb>/` | ✔ | ✔ |
| `ambientes.js` (projectId, Web client ID) | ✔ | ✔ |
| Ambos os `.firebaserc` | ✔ | ✔ |
| `firebase/functions/.env.<amb>` | `APPCHECK_OBRIGATORIO=true` | idem + `BACKOFFICE_ORIGENS` + pagamentos reais |
| 3 segredos (`SMTP_URL`, `PAGAMENTOS_*`) | ✔ | ✔ |
| `apps/backoffice/.env.<amb>` | ✔ | ✔ |
| `apps/landing/.env.<amb>` | opcional | **obrigatório** ([§9.3](#93-produção-o-build-recusa-se-a-correr-até-estar-tudo-preenchido)) |
| Site Hosting `partilha` + `target:apply` | ✔ | ✔ |
| Deploy: regras → funções → partilha → backoffice | `:staging` | `:prod` |
| 1.º admin + semear + reconstruir índice de pesquisa | ✔ | ✔ |
| Alertas de orçamento | ✔ | ✔ |

Comandos de deploy:

```bash
npm run firebase -- deploy:regras:staging
npm run firebase -- deploy:funcoes:staging
npm run firebase -- deploy:partilha:staging
npm run backoffice -- deploy:staging

npm run firebase -- deploy:regras:prod
npm run firebase -- deploy:funcoes:prod
npm run firebase -- deploy:partilha:prod
npm run backoffice -- deploy:prod
```

### 13.2 Pagamentos reais (produção)

- Em `PAGAMENTOS_AMBIENTE=producao` o fornecedor **simulado é recusado**: tens de configurar `PAGAMENTOS_FORNECEDOR=http`, `PAGAMENTOS_URL_BASE` e `PAGAMENTOS_ENTIDADE`, e pôr nos segredos a chave e o segredo de webhook **reais**.
- URL do webhook a registar no fornecedor: `https://europe-west1-<projecto>.cloudfunctions.net/webhookPagamentos`.
- Os **dados bancários** (`PAGAMENTOS_BANCO`, `PAGAMENTOS_TITULAR`, `PAGAMENTOS_IBAN`) ficam só em `.env.<amb>` e a app mostra-os nas transferências — confirma que são os correctos.

### 13.3 App Check (staging e prod)

A app já **envia** os tokens; falta registá-la e **só depois** exigi-lo.

1. Consola → **App Check → Apps**: Android com **Play Integrity** (liga a Play Integrity API no Google Cloud; regista o SHA-256 da chave de assinatura) e iOS com **App Attest**.
2. Builds de debug/CI usam o provider de debug: na 1.ª execução o token aparece no log (`adb logcat | grep -i "debug secret"`); regista-o em **Gerir tokens de depuração**.
3. Distribui uma versão da app **com** App Check e **observa as métricas** (App Check → APIs) sem activar o enforce.
4. Só quando os "não verificados" forem ~0, activa **Enforce** em **Cloud Firestore** e **Authentication**.
5. Nas Functions: `APPCHECK_OBRIGATORIO=true` em `firebase/functions/.env.<amb>` e novo `deploy:funcoes`.

⚠️ Ligar o enforce **antes** de existir uma versão da app com App Check bloqueia os utilizadores de versões antigas.

### 13.4 Alertas de orçamento (obrigatório antes de abrir ao público)

O Blaze não tem tecto. Em **cada** projecto: Google Cloud Console → **Faturação → Orçamentos e alertas → Criar orçamento** → âmbito: o projecto → valor mensal → limiares **50 %, 90 %, 100 %** → notificar por email. Ou:

```bash
gcloud billing budgets create --billing-account=ID_DA_CONTA --display-name="deeko-prod mensal" \
  --budget-amount=100USD --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 \
  --filter-projects=projects/ID_DO_PROJECTO
```

Os orçamentos **avisam, não cortam**. O custo mais imprevisível é o **SMS**: vigia o consumo.

### 13.5 Crashlytics, Analytics e privacidade

Por omissão: `dev` **desligado**, `staging`/`prod` **ligados** (`ambientes.js → telemetria`). O utilizador pode desligar em *Definições*. Só são enviados os eventos listados em `apps/mobile/src/services/firebase/telemetria.js`, nunca email/NIF/nome/contacto. Declara estes dados no **Data safety** (Play) e nas **Privacy Nutrition Labels** (App Store).

### 13.6 Antes de publicar nas lojas

- [ ] Decidir o **identificador definitivo** (`com.deeko` é provisório): depois de publicado não se altera. Onde mudar: `namespace`/`applicationId` em `android/app/build.gradle`, pasta `android/app/src/main/java/com/deeko/`, `PRODUCT_BUNDLE_IDENTIFIER` no Xcode, `PACOTE_BASE` em `apps/mobile/scripts/verificar-firebase.js`, `package_name` no `assetlinks.json` e as apps no Firebase.
- [ ] `MODO_DEMO_ACTIVO = false` em `src/config/firebase.js`.
- [ ] Keystore de release criada e guardada num cofre ([§14](#14-gerar-apk--aab-de-release)).
- [ ] MFA activo nas contas de administração (Authentication → Multi-factor).
- [ ] Textos legais revistos pelo jurídico; URL de eliminação de conta (`/eliminar-conta/`) indicado na Play Console.
- [ ] Mapas: avaliar fornecedor com garantias (o OpenFreeMap não tem SLA) — `docs/CONFIGURAR_MAPS.md`.

---

## 14. Gerar APK / AAB de release

### 14.1 Criar a chave de assinatura (uma vez)

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore deeko-release.jks \
  -alias deeko -keyalg RSA -keysize 2048 -validity 10000
```

Guarda o `.jks` e as palavras-passe num **cofre** (gestor de palavras-passe). **Se a perderes, não consegues actualizar a app.** Mantém-no fora do Git.

### 14.2 Configurar a assinatura

Cria `apps/mobile/android/keystore.properties` (já está no `.gitignore`):

```properties
storeFile=/caminho/absoluto/para/deeko-release.jks
storePassword=...
keyAlias=deeko
keyPassword=...
```

Sem este ficheiro (nem as variáveis `DEEKO_STORE_FILE`, `DEEKO_STORE_PASSWORD`, `DEEKO_KEY_ALIAS`, `DEEKO_KEY_PASSWORD`), o build `release` usa a chave de **debug** — serve para testar, **não** para publicar.

Regista o **SHA-1/SHA-256** desta chave na app Android do Firebase (§4.8) e, para App Links, o SHA-256 em `assetlinks.json`.

### 14.3 Compilar

```bash
cd apps/mobile/android
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64      # JDK 17!
./gradlew clean

# APK de produção (para testar / partilhar)
./gradlew assembleProdRelease -PversionCode=1 -PversionName=1.0.0

# AAB de produção (para a Play Store)
./gradlew bundleProdRelease -PversionCode=1 -PversionName=1.0.0
```

Resultados:

```
apps/mobile/android/app/build/outputs/apk/prod/release/app-prod-release.apk
apps/mobile/android/app/build/outputs/bundle/prodRelease/app-prod-release.aab
```

> Usa **`assembleProdRelease`** (e não `assembleRelease`): este último compila os **3 flavors** e exige os 3 `google-services.json`. Aumenta o `versionCode` em cada versão enviada à loja. Para staging: `assembleStagingRelease`.

---

## 15. CI/CD (GitHub Actions)

Workflows em `.github/workflows/`. Cada um corre só a parte respectiva.

| Workflow | Quando | O que faz |
|---|---|---|
| `ci.yml` | PR e push a `main` | Marca/contratos; ESLint + Jest da app; testes + build do backoffice e da landing; testes das Functions; testes das regras; build Android de verificação |
| `implementar-firebase.yml` | push a `main` em `firebase/**` (→ staging) · tag `firebase-v*` (→ prod) · manual | Testa e publica regras, índices, Functions e hosting `partilha` |
| `implementar-backoffice.yml` | tag `backoffice-v*` (→ prod) · manual | Testa, compila e publica o backoffice |
| `implementar-landing.yml` | tag `landing-v*` (→ prod) · manual | Compila e publica a landing |
| `distribuir-android.yml` | tag `mobile-v*` · manual | Gera APK/AAB e distribui via **Firebase App Distribution** |
| `ios-verificar.yml` | manual / PRs a `apps/mobile/ios/` | Compila para simulador (sem assinatura) |

### Segredos e variáveis

No GitHub: **Settings → Environments** → cria `dev`, `staging`, `prod` (em `prod` activa **Required reviewers**).

| Nome | Onde | Conteúdo |
|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | segredo do ambiente | JSON da conta de serviço (permissões de deploy e App Distribution) |
| `BACKOFFICE_ENV` | segredo do ambiente | Conteúdo do `apps/backoffice/.env.<amb>` |
| `LANDING_ENV` | **variável** (não segredo) do ambiente | Conteúdo do `apps/landing/.env.<amb>` |
| `GOOGLE_SERVICES_JSON` | segredo do ambiente | `base64 -w0 google-services.json` |
| `GOOGLE_SERVICE_INFO_PLIST` | segredo do ambiente | `base64 -w0 GoogleService-Info.plist` |
| `FIREBASE_APP_ID_ANDROID` | segredo do ambiente | App ID Android (`1:123…:android:abc…`) |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | segredos | Keystore de release |
| `GOOGLE_SERVICES_DEV` | segredo do repositório | `google-services.json` de dev em base64 (para o job de build do `ci.yml`) |

Sem estes segredos, os jobs correspondentes são **saltados com aviso** (não falham). Cria também um grupo de testers `equipa` no App Distribution. O TestFlight (iOS) **não está automatizado**.

Convenção de releases por parte: tags `mobile-v1.2.0`, `backoffice-v0.4.0`, `landing-v0.1.0`, `firebase-v2026.11.1`.

---

## 16. Testes e qualidade

```bash
npm test                         # verificar + Functions + backoffice + landing + mobile
npm run test:tudo                # o anterior + regras no emulador (precisa de JDK 21+)

npm run test:mobile              # Jest da app
npm run test:backoffice
npm run test:landing
npm run test:functions
npm run test:regras              # regras do Firestore/Storage (liga o emulador sozinho)
npm run lint                     # ESLint da app

npm run marca:gerar              # propaga packages/marca/marca.json (cores) para app, backoffice, landing, Functions
npm run contratos:gerar          # depois de mudar a API das Functions
npm run verificar                # confirma marca e contratos em dia (corre também na CI)
```

> ⚠️ Os testes de regras (`test:regras`) e o código nativo **nunca foram executados** por quem escreveu o projecto (nota do próprio repositório). Corre-os tu e valida em dispositivo real: o roteiro completo está em `docs/2. VALIDACAO_FASE1.md` e seguintes.

---

## 17. Checklist final de validação

### Firebase
- [ ] Projecto `dev` em **Blaze**; Auth (Email, Google, Telefone), Firestore, Storage activos.
- [ ] `deploy:regras:dev` concluído e **índices "Enabled"**.
- [ ] `deploy:funcoes:dev` concluído; funções visíveis em `europe-west1`.
- [ ] Segredos `SMTP_URL`, `PAGAMENTOS_API_KEY`, `PAGAMENTOS_WEBHOOK_SEGREDO` definidos.
- [ ] Site Hosting `partilha` criado e `target:apply` feito; `deploy:partilha:dev` concluído.

### Configuração
- [ ] `ambientes.js` com `projectId` e `googleWebClientId` do dev.
- [ ] Os **dois** `.firebaserc` com os mesmos IDs.
- [ ] `google-services.json` em `android/app/src/dev/` e `.plist` em `ios/Firebase/dev/`.
- [ ] `npm run mobile -- firebase:verificar -- dev` sem erros.

### Backoffice
- [ ] `npm run backoffice -- dev` abre em http://localhost:3100, faixa a dizer **Desenvolvimento** e o projecto certo.
- [ ] Conta **sem papel** é recusada; conta **admin** entra.
- [ ] Criar parceiro, recompensa (Activa) e desafio (Activo) → aparecem na **Auditoria**.
- [ ] Índice de pesquisa reconstruído.

### Landing
- [ ] `npm run landing -- dev` abre em http://localhost:3200; calculadora de pontos funciona.
- [ ] `npm run landing -- test` verde.

### App
- [ ] Android compila (`android:dev`) e abre.
- [ ] Registo por **email** (código) e/ou **SMS** (número de teste) funcionam.
- [ ] **Google Sign-In** com conta nova e existente.
- [ ] Palavra-passe errada → mensagem em português; recuperar palavra-passe → chega o email.
- [ ] Desafio e recompensa criados no backoffice **aparecem** na app (puxar para actualizar).
- [ ] Registar uma actividade → pontos creditados pelo servidor.
- [ ] Notificação push recebida.
- [ ] Eliminar conta → desaparecem os dados; o NIF pode ser reutilizado.

---

## 18. Problemas comuns

### Ambiente e instalação

| Sintoma | Causa provável / solução |
|---|---|
| `npm ERR! engine Unsupported engine` | Node < 22. `nvm use 22`. |
| `npm install` da app falha com `ERESOLVE` | Usa `--legacy-peer-deps` (já está em `npm run instalar`). |
| `npm ci` falha por lock desactualizado | Corre `npm install` na parte em causa e faz commit do `package-lock.json`. |
| `firebase: command not found` | Não está instalado globalmente: usa `npm run firebase -- …` ou `npx firebase-tools …` (a partir de `firebase/`). |
| Emuladores: erro de Java / versão | `firebase-tools` 14 exige **JDK 21+**. Troca o `JAVA_HOME` ([§2.5](#25-java-17-e-21-trocar-entre-versões)). |

### Android

| Sintoma | Causa provável / solução |
|---|---|
| `File google-services.json is missing` | Falta `apps/mobile/android/app/src/<flavor>/google-services.json`. |
| `No matching client found for package name` | O ficheiro é de outro ambiente/pacote. Corre `firebase:verificar`. |
| Erros de Gradle / `Unsupported class file major version` | Estás com JDK 21+. Usa **JDK 17** e `./gradlew clean`. |
| `SDK location not found` | Falta `ANDROID_HOME` ou `apps/mobile/android/local.properties` com `sdk.dir=…`. |
| `NDK ... not found` / `Build-Tools ... not found` | Instala NDK `27.2.12479018` e Build-Tools `35.0.0` no SDK Manager. |
| App não encontra o Metro | `adb reverse tcp:8081 tcp:8081`; `npm run mobile -- start -- --reset-cache`. |
| App fecha ao iniciar uma actividade (Android 14) | Falta `FOREGROUND_SERVICE_LOCATION` (já está no manifest; não a removas). |
| Emulador não chega aos emuladores Firebase | O host da máquina visto do emulador Android é `10.0.2.2`. |

### iOS

| Sintoma | Causa provável / solução |
|---|---|
| `pod install` falha | Usa `bundle exec pod install`; Xcode **15.x**; não definas `USE_FRAMEWORKS`. |
| Google/SMS não voltam à app | O Run Script não correu ou `DEEKO_ENV` aponta ao `.plist` errado. |
| "Falta GoogleService-Info.plist" no build | Ficheiro não está em `ios/Firebase/<amb>/`. |
| Build em dispositivo falha por capabilities | Falta activar Push / App Attest / Sign in with Apple no App ID e regenerar o perfil. |

### Firebase / Auth

| Sintoma | Causa provável / solução |
|---|---|
| Google: `DEVELOPER_ERROR` / `10` | SHA-1/SHA-256 em falta, ou `google-services.json` descarregado **antes** de os adicionar. Volta a descarregar. |
| Google: sem `idToken` | `googleWebClientId` errado (tem de ser o cliente **Web**). |
| SMS `auth/app-not-authorized` | SHA em falta (Android) ou capabilities/APNs (iOS). |
| SMS não chega / `quota-exceeded` | Angola não permitida na política de SMS, ou quota esgotada. Usa números de teste. |
| `auth/operation-not-allowed` | Método não activado em Authentication nesse projecto. |
| "NIF já associado" com NIF novo | Regras **não publicadas** nesse ambiente (`deploy:regras:<amb>`). |
| Email por código: "Serviço indisponível" | Functions não publicadas, ou região diferente em `firebase.js`/`index.js`. |
| `No Firebase App '[DEFAULT]'` | Falta `google-services.json`/`.plist` ou foi parar à pasta errada. |
| *"The query requires an index"* | Índices ainda a construir, ou regras/índices não publicados. |
| Pedidos recusados após activar enforce | App Check sem tokens válidos (versão antiga da app ou token de debug por registar). |

### Deploy

| Sintoma | Causa provável / solução |
|---|---|
| Deploy de Functions falha por segredo | Define `SMTP_URL`, `PAGAMENTOS_API_KEY` e `PAGAMENTOS_WEBHOOK_SEGREDO` no projecto/alias certo. |
| `Billing account ... must be on Blaze` | Passa o projecto a **Blaze**. |
| `Hosting target partilha not configured` / site em falta | Faltou `hosting:sites:create` + `target:apply hosting partilha …` ([§6.4](#64-sites-do-hosting-backoffice-e-landing)). |
| `Permission denied` / `403` no deploy | Conta sem papel de Proprietário/Editor; faz `firebase login` com a conta certa. |
| Deploy foi para o projecto errado | Confere `--project` e os IDs nos **dois** `.firebaserc`. |
| `build:prod` da landing recusa-se a correr | Faltam variáveis legais ([§9.3](#93-produção-o-build-recusa-se-a-correr-até-estar-tudo-preenchido)). |

### Backoffice

| Sintoma | Causa provável / solução |
|---|---|
| `Falta .../.env.dev` | Cria-o a partir do `.env.example` ([§5.5](#55-backoffice-appsbackofficeenvdev)). |
| `.env.X declara NEXT_PUBLIC_DEEKO_AMBIENTE=Y` | O ambiente declarado não coincide com o nome do ficheiro. |
| "Esta conta não tem permissões" | Sem papel, ou papel dado no projecto errado; termina sessão e entra de novo. |
| `definirAdmin`: "email ainda não está verificado" | Verifica o email (app ou `_verificarEmail.js`). |
| Erros CORS ao chamar `admin*` | Em staging/prod define `BACKOFFICE_ORIGENS` com o domínio do painel e volta a publicar as Functions. |

---

## Anexo A — Mapa de ficheiros a editar

| Ficheiro | O que preencher | Versionado? |
|---|---|---|
| `apps/mobile/src/config/ambientes.js` | `projectId`, `googleWebClientId`, `dominioLinks` (por ambiente) | ✔ |
| `apps/mobile/src/config/firebase.js` | `CANAIS_VERIFICACAO`, `MODO_DEMO_ACTIVO`, `EMULADORES`, `REGIAO_FUNCTIONS` | ✔ |
| `apps/mobile/android/app/src/<amb>/google-services.json` | Descarregado do Firebase | ✔ |
| `apps/mobile/ios/Firebase/<amb>/GoogleService-Info.plist` | Descarregado do Firebase | ✔ |
| `apps/mobile/android/keystore.properties` | Assinatura de release | ✘ **nunca** |
| `apps/mobile/android/app/build.gradle` | `applicationId`, `linksHost` por flavor (se mudares domínio/identificador) | ✔ |
| `firebase/.firebaserc` | 3 IDs de projecto + target `partilha` | ✔ |
| `apps/backoffice/.firebaserc` | Os mesmos 3 IDs | ✔ |
| `firebase/functions/.env.<amb>` | Remetente, App Check, CORS, pagamentos, domínio de partilha, lojas | ✘ |
| Secret Manager | `SMTP_URL`, `PAGAMENTOS_API_KEY`, `PAGAMENTOS_WEBHOOK_SEGREDO` | n/a |
| `firebase/functions/.secret.local` | Segredos para os emuladores | ✘ |
| `apps/backoffice/.env.<amb>` | `NEXT_PUBLIC_FIREBASE_*` da app Web | ✘ |
| `apps/landing/.env.<amb>` | Contactos, lojas, dados legais | ✘ |
| `firebase/hosting-partilha/.well-known/assetlinks.json` | SHA-256 por pacote Android | ✔ |
| `firebase/hosting-partilha/.well-known/apple-app-site-association` | Team ID da Apple | ✔ |

---

## Anexo B — Comandos rápidos

```bash
# ----- instalar / verificar -----
npm run instalar
npm run verificar
npm test

# ----- landing -----
npm run landing -- dev                     # :3200
npm run landing -- build:prod

# ----- backoffice -----
npm run backoffice -- dev                  # :3100  (usa .env.dev)
npm run backoffice -- dev:emuladores       # usa .env.emuladores
npm run backoffice -- deploy:staging

# ----- app mobile -----
npm run mobile -- start                    # Metro
npm run mobile -- android:dev              # | android:staging | android:prod
npm run mobile -- ios:dev                  # macOS
npm run mobile -- firebase:verificar -- dev

# ----- firebase -----
npx firebase-tools login                   # (a partir de firebase/)
npm run firebase -- emuladores
npm run firebase -- deploy:regras:dev      # | :staging | :prod
npm run firebase -- deploy:funcoes:dev
npm run firebase -- deploy:partilha:dev

# ----- admin e seeds (a partir de firebase/functions) -----
node scripts/definirAdmin.js eu@exemplo.com
node scripts/semearCatalogo.js
node scripts/semearConquistas.js
node scripts/semearRegrasPontuacao.js
```

---

## Anexo C — Inconsistências corrigidas nesta actualização

Detectadas ao cruzar a documentação com o código. Em todos os casos prevaleceu o **código**.

| Onde | A documentação dizia | O código mostra | Resolução |
|---|---|---|---|
| `docs/COMO_CRIAR_E_CORRER.md` | Node **20** (mín. 18) | `.nvmrc` = 22; `engines >=22` na raiz; Functions `"node": "22"` | Corrigido para **Node 22** |
| `docs/COMO_CRIAR_E_CORRER.md`, `docs/ATUALIZACOES.md`, `docs/2. VALIDACAO_FASE1.md` | SDK 34, Build-Tools 34.0.0, NDK 26.1.10909125 | `android/build.gradle`: compileSdk 35, targetSdk 34, buildTools 35.0.0, NDK 27.2.12479018 | Corrigido |
| `docs/GERAR_APK.md.md` | `./gradlew assembleRelease`; credenciais em `gradle.properties` (`MYAPP_UPLOAD_*`) | `build.gradle` lê `keystore.properties` / variáveis `DEEKO_*`; existem 3 flavors | Reescrito como `docs/GERAR_APK.md` |
| `docs/CONFIGURAR_LOGIN_SOCIAL.md` | Botões Google/Apple "Em breve", sem SDK | `@react-native-google-signin/google-signin` e `@invertase/react-native-apple-authentication` já estão no `package.json` e ligados | Reescrito |
| `apps/mobile/README.md`, `docs/CONFIGURAR_EXPORTAR_IMAGEM.md`, `docs/0. ROADMAP.md` | `src/services/api/` (REST antigo), `API_URL`, `deeko-api` | A pasta **já foi removida** (ver `docs/ALTERACOES-ULTIMA-ATUALIZACAO.md`); só existe `services/firebase/` | Menções removidas |
| `apps/mobile/.env` | `API_URL=http://localhost:3000/v1` | Nenhum código o lê (não há `react-native-config`) | Documentado como legado e dispensável |
| `docs/1. CONFIGURAR_FIREBASE.md` vs `firebase/CONFIGURAR_FIREBASE.md` | Duas versões diferentes (a de `docs/` ficou num só ambiente) | — | A de `firebase/` passou a ser a única; a de `docs/` é um ponteiro |
| `docs/RENOMEACAO_DEEKO.md` | Acrescentar o `REVERSED_CLIENT_ID` ao `Info.plist` à mão | O *Run Script* `configurar-firebase.sh` já o escreve | Corrigido |
| `docs/7. VALIDACAO_FASE5.md` | "criar a conta na consola" para o 1.º admin | `definirAdmin.js` exige **email verificado** (contas criadas na consola não o estão) | Passo corrigido (ver [§7.2](#72-criar-a-conta-email-verificado)) |
| `docs/7. VALIDACAO_FASE5.md`, `docs/LINKS_PARTILHA.md` | Só mencionam `firebase/.firebaserc` | Existe **outro** `apps/backoffice/.firebaserc`; e o site `partilha` precisa de `hosting:sites:create` + `target:apply` | Acrescentado |
| `docs/0. ROADMAP.md` | Resumo e estado de 25/10/2026 | Existem validações das Fases 1–14 | Nota de actualização no topo |
| Zip original | — | Inclui `apps/mobile/android/app/my-upload-key.keystore` e passwords em `android/gradle.properties` | Ver [Anexo D](#anexo-d--segurança) |

**Por fazer à mão (não é documentação):** a dependência `axios` em `apps/mobile/package.json` **não é usada** em `src/` (`npm --prefix apps/mobile uninstall axios --legacy-peer-deps` e commit do lock); as linhas `API_URL` de `apps/mobile/.env` e `.env.example` podem apagar-se; e as linhas `MYAPP_UPLOAD_*` de `apps/mobile/android/gradle.properties` devem sair (Anexo D).

---

## Anexo D — Segurança

1. **Keystore e palavras-passe no zip.** `apps/mobile/android/app/my-upload-key.keystore` e `apps/mobile/android/gradle.properties` (com `MYAPP_UPLOAD_*_PASSWORD=…`) vieram no ficheiro que enviaste. O `.gitignore` da app já exclui `*.keystore` (excepto `debug.keystore`), mas confirma com `git status` que **não** foram parar ao repositório. Se alguma vez estiveram num repositório partilhado, considera-as **comprometidas**: gera uma nova *upload key* e (na Play Console) pede a substituição. Remove as linhas `MYAPP_UPLOAD_*` do `gradle.properties` — o build actual não as usa.
2. **Chaves de conta de serviço (JSON)**: nunca no repositório; preferir `gcloud auth application-default login`.
3. **Ficheiros `.env.*`**: ignorados pelo Git (`.gitignore` da raiz). Para a CI usa os segredos/variáveis do GitHub.
4. **`google-services.json` / `GoogleService-Info.plist`**: não são segredos (podem ir para o Git) — mas **restringe as chaves de API** no Google Cloud (por pacote/SHA, e a API Web por domínio).
5. **MFA** nas contas com papel `admin` antes de ir a produção.
6. **Alertas de orçamento** em todos os projectos Blaze ([§13.4](#134-alertas-de-orçamento-obrigatório-antes-de-abrir-ao-público)).
7. Nunca activar `NEXT_PUBLIC_USAR_EMULADORES=true` fora do `.env.emuladores` (o script já o impede).

---

*Actualizado em 18/11/2026. Para detalhes de cada fase do produto, consulta `docs/0. ROADMAP.md` e os `docs/N. VALIDACAO_FASE*.md`.*
