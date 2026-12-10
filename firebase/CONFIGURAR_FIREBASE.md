# Configurar o Firebase (3 ambientes)

A app usa **Firebase Authentication** (email, Google, SMS), **Cloud Firestore**, **Cloud Functions**,
**App Check**, **Crashlytics** e **Analytics**, com **um projecto Firebase por ambiente**:
`dev`, `staging` e `prod`. O código e a configuração nativa **já estão no repositório**; este guia diz o que
tens de fazer **na consola e no teu computador** para os ligar.

> 📘 **Guia completo do zero** (pré-requisitos, instalação, Firebase, backoffice, landing, app, emuladores, staging/prod): [`docs/GUIA_COMPLETO_DEEKO.md`](../docs/GUIA_COMPLETO_DEEKO.md).
> Este documento é a referência **só do Firebase**.
>
> Roadmap: isto é a **Fase 1**. Só se dá por concluída quando a lista de [`docs/VALIDACAO_FASE1.md`](../docs/2.%20VALIDACAO_FASE1.md)
> passar num telemóvel real.

## O que já está feito vs. o que fazes tu

| Já está no repositório | Fazes tu |
|---|---|
| Pastas `apps/mobile/android/` e `apps/mobile/ios/` configuradas (Firebase, Crashlytics, Google, permissões, flavors, entitlements) | Criar os 3 projectos Firebase e registar as apps |
| `apps/mobile/src/config/ambientes.js` (a preencher) e `firebase/.firebaserc` (a preencher) | Descarregar os ficheiros de configuração de cada ambiente |
| Regras do Firestore, Functions, testes, CI | SHA-1/SHA-256, chave APNs, Blaze, SMTP, App Check na consola |
| Verificador: `npm run mobile -- firebase:verificar` | Segredos do GitHub (para o CI) |

Versões fixadas e porquê: [`docs/ATUALIZACOES.md`](../docs/ATUALIZACOES.md).

---

## 1. Criar os 3 projectos e registar as apps

Consola Firebase → **Adicionar projecto**, três vezes. Sugestão de IDs: `deeko-dev`, `deeko-staging`, `deeko-prod`
(ou os que preferires — ficam em `apps/mobile/src/config/ambientes.js` e `firebase/.firebaserc`).

> **Nota:** o projecto Firebase antigo (`rznapp`) já foi removido do código. `apps/mobile/android/app/google-services.json` e
> `apps/mobile/ios/deeko/GoogleService-Info.plist` são agora **modelos com marcadores** (`COLOCA-AQUI-...` / `SUBSTITUIR-...`): substitui-os pelos
> ficheiros descarregados dos teus novos projectos (a app só liga ao Firebase depois disso). Ver `docs/RENOMEACAO_DEEKO.md`.

Em **cada** projecto, regista:

| Ambiente | App Android (package) | App iOS (Bundle ID) |
|---|---|---|
| dev | `com.deeko.dev` | `com.deeko` |
| staging | `com.deeko.staging` | `com.deeko` |
| prod | `com.deeko` | `com.deeko` |

Regista também, em cada projecto, uma app **Web** (ícone `</>`) para o **back-office**: guarda `apiKey`, `authDomain`, `projectId` e `appId`
(vão para `apps/backoffice/.env.<ambiente>`; ver §17).

Como cada ambiente é um projecto diferente, o iOS pode usar o mesmo Bundle ID nos três. No Android os sufixos permitem
**ter dev, staging e prod instalados ao mesmo tempo**.

> ⚠️ `com.deeko` é o identificador **provisório**. Se a empresa tem um domínio próprio (ex.: `ao.empresa.deeko`), muda-o
> **antes de publicar**: depois de estar na loja, o identificador não se altera. Locais: `namespace`/`applicationId` em
> `apps/mobile/android/app/build.gradle`, pasta `apps/mobile/android/app/src/main/java/com/deeko/`, `PRODUCT_BUNDLE_IDENTIFIER` no Xcode,
> `PACOTE_BASE` em `apps/mobile/scripts/verificar-firebase.js` e as apps no Firebase.

## 2. Authentication (em cada projecto)

**Authentication → Método de início de sessão:**

| Método | Notas |
|---|---|
| **Email/palavra-passe** | Activar. **Não** activar "link por email". |
| **Google** | Activar, escolher o email de suporte. Copia o **Web client ID** (*Web SDK configuration*) → vai para `ambientes.js`. |
| **Telefone** | Activar. Em *Definições → Política de região de SMS* permite **Angola (+244)**. Para testar sem gastar SMS, adiciona **números de teste**. |
| **Apple** | Activar e preencher a *OAuth code flow configuration* (Team ID, Key ID, chave `.p8`) — sem isto o login funciona mas **a revogação ao eliminar conta falha**. Passo a passo (incl. a conta Apple Developer): [`docs/LOGIN_APPLE.md`](../docs/4.%20LOGIN_APPLE.md). |

Em *Definições → Acções do utilizador*, deixa a **protecção contra enumeração de emails activa** (a app conta com ela).

## 3. Preencher a configuração dos ambientes

1. `apps/mobile/src/config/ambientes.js` → para cada ambiente: `projectId` e `googleWebClientId`.
2. `firebase/.firebaserc` **e** `apps/backoffice/.firebaserc` (são dois ficheiros independentes, ambos com marcadores) → os mesmos `projectId` nos alias `dev`, `staging`, `prod` (e `default` = dev). Não renomeies os alias: todos os scripts os usam (`--project dev`).
3. Descarrega e guarda os ficheiros de cada ambiente (substituindo os `.example`):

   | Ficheiro | Caminho |
   |---|---|
   | `google-services.json` | `apps/mobile/android/app/src/dev/`, `apps/mobile/android/app/src/staging/`, `apps/mobile/android/app/src/prod/` |
   | `GoogleService-Info.plist` | `apps/mobile/ios/Firebase/dev/`, `apps/mobile/ios/Firebase/staging/`, `apps/mobile/ios/Firebase/prod/` |

   Descarrega-os **depois** de activares o Google e de acrescentares os SHA (passo 4), senão vêm sem o cliente OAuth.
   Não são segredos (as chaves ficam restringidas à app): podem ficar no git.
4. **Confirma tudo:**
   ```bash
   npm run mobile -- firebase:verificar               # os 3 ambientes
   npm run mobile -- firebase:verificar -- staging    # só um
   ```
   Verifica: IDs preenchidos, `firebase/.firebaserc` coerente, pacote/bundle certos, projecto certo, **Web client ID igual ao de
   `ambientes.js`**, SHA-1 registado e `REVERSED_CLIENT_ID` no iOS. Falha com código 1 se houver erros (usa-se no CI).

## 4. Android

### SHA-1 e SHA-256 (obrigatório para Google e SMS)

```bash
cd android && ./gradlew signingReport
```
Regista o **SHA-1 e SHA-256** de cada variante na app Android do projecto correspondente (*Definições do projecto →
As tuas apps → Adicionar impressão digital*). **Não te esqueças** da chave de **release** e, se usares Play App Signing,
da chave de assinatura da Play Console. Sem isto: `DEVELOPER_ERROR` no Google e `auth/app-not-authorized` no SMS.

### Assinatura de release

Cria `apps/mobile/android/keystore.properties` (**nunca** vai para o git; já está no `.gitignore`):
```properties
storeFile=/caminho/para/deeko-release.jks
storePassword=...
keyAlias=...
keyPassword=...
```
Sem este ficheiro, o build `release` usa a chave de debug — serve para testar, **não** para publicar. Guarda a keystore e as
palavras-passe num cofre: **se a perderes não consegues actualizar a app**.

### Correr

```bash
npm run mobile -- android:dev        # com.deeko.dev
npm run mobile -- android:staging
npm run mobile -- android:prod
```

## 5. iOS

1. `cd ios && bundle exec pod install` (usa frameworks estáticos — exigência do Firebase).
2. **Ambiente** = *Build Settings → User-Defined → `DEEKO_ENV`* (`dev` por omissão), ou `DEEKO_ENV=staging` na linha de comandos.
   Um *Run Script* (`apps/mobile/ios/scripts/configurar-firebase.sh`) copia o `GoogleService-Info.plist` desse ambiente para a app e
   **escreve os URL schemes** do Google (`REVERSED_CLIENT_ID`) e do SMS (*Encoded App ID*) a partir dele — não os copies à mão.
3. **Capabilities** (conta Apple Developer paga, no *App ID*): **Push Notifications**, **App Attest** e **Sign in with Apple** (ver [`docs/LOGIN_APPLE.md`](../docs/4.%20LOGIN_APPLE.md)). O projecto já traz os
   entitlements (`deeko.entitlements` para Debug, `deekoRelease.entitlements` para Release). Sem as capabilities no teu
   *provisioning profile*, a build para dispositivo real falha (no simulador não é preciso).
4. **Chave APNs:** consola Firebase → *Definições → Cloud Messaging → Chave de autenticação APNs* (ficheiro `.p8`). O SMS do
   Firebase verifica o dispositivo por notificação silenciosa; sem a chave cai num reCAPTCHA no browser.
5. Limitação: o iOS muda de ambiente por *build setting*, não por esquema com Bundle ID próprio — por isso **não** dá para ter
   dev e prod instalados em simultâneo no mesmo iPhone (no Android dá).

## 6. Firestore

Em cada projecto: **Firestore Database → Criar** em **modo de produção**, região `eur3` ou `europe-west1` (a mesma nos três).
> **Ficheiros (imagens, vídeos, comprovativos):** já NÃO usam o Firebase Storage: vão para o **Cloudinary**. Não precisas de activar o Storage. Configura o Cloudinary de cada ambiente em [`docs/CONFIGURAR_CLOUDINARY.md`](../docs/CONFIGURAR_CLOUDINARY.md) (variáveis `CLOUDINARY_*` e o segredo `CLOUDINARY_API_SECRET`) **antes** do deploy das Functions.

Publicar regras e índices:
```bash
# (corre os comandos do Firebase CLI a partir da pasta firebase/ do monorepo)
npx firebase-tools login
npm run firebase -- deploy:regras:dev        # ou :staging  /  :prod
```

### Modelo de dados

| Colecção | Quem lê | Conteúdo |
|---|---|---|
| `utilizadores/{uid}` | só o próprio | nome, email, **NIF**, contacto, género, país, cidade, preferências, `emailVerificado`, `contactoVerificado`, pontos |
| `perfisPublicos/{uid}` | utilizadores autenticados | nome, avatarUrl |
| `nifs/{nif}` | ninguém | reserva → **1 conta por NIF** |
| `verificacoesEmail/{hash}` | ninguém (só Functions) | códigos de verificação (com hash) |

As regras garantem: o cliente **não** altera pontos, NIF, email nem verificações; `emailVerificado`/`contactoVerificado`
têm de bater certo com o token (não se falsificam); um NIF só se regista uma vez; tudo o resto está negado.
Pontos e contadores são somados **localmente** até à Fase 4 do roadmap.

## 7. Cloud Functions (código por email)

O Firebase Auth só envia links; para manter o código de 6 dígitos por email há 3 funções (`enviarCodigoEmail`,
`confirmarCodigoEmail`, `marcarEmailVerificado`). O código é guardado com hash, expira em 10 min, permite 5 tentativas e 5 envios/hora.

Requisitos: **plano Blaze** e um servidor **SMTP** (Brevo, Mailgun, Amazon SES, Gmail com palavra-passe de aplicação…). Por ambiente:

```bash
cd firebase
npx firebase-tools login
npx firebase-tools functions:secrets:set SMTP_URL --project staging
#   valor, ex.:  smtps://UTILIZADOR:PALAVRA@smtp.exemplo.com:465
# Os pagamentos (Fase 11) declaram mais dois segredos; têm de existir ANTES do deploy (com o fornecedor simulado serve qualquer valor):
npx firebase-tools functions:secrets:set PAGAMENTOS_API_KEY --project staging
npx firebase-tools functions:secrets:set PAGAMENTOS_WEBHOOK_SEGREDO --project staging
cd ..
cp firebase/functions/.env.example firebase/functions/.env.staging     # ajusta EMAIL_REMETENTE, APPCHECK_OBRIGATORIO, DOMINIO_PARTILHA...
npm run firebase -- deploy:funcoes:staging
```
Faz o mesmo para `dev` e `prod`. O 1.º deploy demora (10–20 min), pede para activar APIs (Cloud Build, Artifact Registry, Eventarc,
Cloud Scheduler, Secret Manager…) e publica **15 funções agendadas**, por isso o plano **Blaze** é obrigatório. Sem SMTP ainda, podes
pôr um valor provisório em `SMTP_URL` (o código por email não será enviado). Sem Blaze, desliga `CANAIS_VERIFICACAO.EMAIL` em `apps/mobile/src/config/firebase.js`.
A região (`europe-west1`) tem de coincidir em `firebase/functions/index.js` e `apps/mobile/src/config/firebase.js`.

## 8. App Check

O App Check prova que o pedido vem da **nossa** app num dispositivo genuíno (Play Integrity no Android, App Attest no iOS).
A app já **envia** os tokens (`apps/mobile/src/services/firebase/appCheck.js`); falta registá-la e **depois** exigi-lo.

Em cada projecto (staging e prod no mínimo): **App Check → Apps**
- **Android:** registar com *Play Integrity* (ligar a Play Integrity API no Google Cloud do projecto; regista o SHA-256 da chave de assinatura).
- **iOS:** registar com *App Attest*.
- **Builds de debug / CI:** usam o provider de debug. Na 1.ª execução o token aparece no log do dispositivo
  (`adb logcat | grep -i "debug secret"`); regista-o em *Gerir tokens de depuração*.

**Exigir (enforce) — por esta ordem, para não bloquear utilizadores:**
1. Deixa a app com App Check publicada e distribuída.
2. Na consola, **App Check → APIs**, observa as métricas (pedidos verificados vs. não verificados) **sem** activar a obrigatoriedade.
3. Só quando os "não verificados" forem ~0, activa **Enforce** em *Cloud Firestore* e *Authentication*.
4. Nas Functions: `APPCHECK_OBRIGATORIO=true` em `firebase/functions/.env.<ambiente>` e volta a fazer deploy.

⚠️ Ligar o *enforce* **antes** de existir uma versão da app com App Check deixa de fora todos os utilizadores das versões antigas.
Em `dev` o App Check está desligado (`ambientes.js`).

## 9. Crashlytics e Analytics

- Activa-os na consola de cada projecto (*Crashlytics* e *Analytics* no menu).
- Valores por omissão por ambiente: `dev` **desligado**, `staging` e `prod` **ligados** (`ambientes.js › telemetria`). O utilizador
  pode desligar em *Definições → Partilhar dados de utilização*; a escolha fica guardada.
- **Privacidade:** só são enviados eventos da lista em `apps/mobile/src/services/firebase/telemetria.js` (`EVENTOS`), só com os parâmetros ali
  permitidos, e nunca email/NIF/nome/contacto (há um filtro e testes). O utilizador é identificado só pelo `uid`. O Advertising ID e
  os sinais de publicidade estão **desligados** (`firebase.json › react-native`).
- **Ver eventos em tempo real (DebugView):**
  ```bash
  adb shell setprop debug.firebase.analytics.app com.deeko.staging   # e depois abre a app
  ```
- **Crashlytics iOS:** o *Run Script* "[Deeko] Crashlytics: enviar dSYMs" envia os símbolos em cada build.
- **Lojas:** declara estes dados no formulário *Data safety* (Play) e nas *Privacy Nutrition Labels* (App Store).

## 10. Alertas de orçamento (obrigatório antes de abrir ao público)

O plano Blaze **não tem tecto**: um erro (ex.: ciclo de leituras) ou abuso pode gerar uma factura grande. Cria alertas em **cada** projecto:

Consola Google Cloud → **Faturação → Orçamentos e alertas → Criar orçamento** → âmbito: o projecto → valor mensal →
limiares **50 %, 90 %, 100 %** → notificar por email os responsáveis.
Ou por linha de comandos (precisa do `gcloud` e do ID da conta de faturação):
```bash
gcloud billing budgets create --billing-account=ID_DA_CONTA --display-name="deeko-prod mensal" \
  --budget-amount=100USD --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 \
  --filter-projects=projects/ID_DO_PROJECTO
```
> Os orçamentos **avisam, não cortam**. Para um corte real é preciso automatizá-lo (Function a desligar a faturação) — decisão a
> tomar à parte. O SMS é o custo mais imprevisível: acompanha o consumo na consola e tem o email como plano B.

## 11. Emuladores (desenvolver sem gastar SMS nem tocar em dados reais)

```bash
npm run firebase -- emuladores        # Auth :9099, Firestore :8080, Functions :5001, UI :4000
```
Arrancam **Auth, Firestore e Functions** (os ficheiros vão para o Cloudinary, que não tem emulador: usa o ambiente `dev` do Cloudinary; as Functions lêem as credenciais de `functions/.env.local` e `functions/.secret.local`) (precisa de **JDK 21+**). Põe `EMULADORES.ACTIVOS = true` em `apps/mobile/src/config/firebase.js`. No emulador de Auth os SMS **não são enviados**: o código aparece na UI
(`http://localhost:4000`). O App Check não se aplica aos emuladores. Para as funções com segredos, cria `firebase/functions/.secret.local` com `PAGAMENTOS_API_KEY=…` e `PAGAMENTOS_WEBHOOK_SEGREDO=…`.
`firebase.json` usa `singleProjectMode`: o **ID de projecto dos emuladores tem de coincidir** com o que os clientes usam (o `projectId` do `google-services.json` na app; `NEXT_PUBLIC_FIREBASE_PROJECT_ID` no back-office — o modelo `.env.emuladores.example` usa `demo-deeko`, por isso arranca os emuladores com `--project demo-deeko` ou altera o `.env.emuladores`). Em telemóvel físico define `EMULADORES.HOST` com o IP da tua máquina.

## 12. CI/CD (GitHub Actions)

Workflows em `.github/workflows/` (na raiz do monorepo; cada um corre só a parte respectiva e usa os caminhos `apps/…` / `firebase/…`):

| Workflow | Quando | O que faz |
|---|---|---|
| `ci.yml` | PR e push para `main` | **Por partes** (filtros de caminhos): marca e contratos sempre; ESLint+Jest da app; testes+build do back-office; testes das Functions; **testes das regras (emulador)**; build Android de verificação |
| `distribuir-android.yml` | tag `mobile-v*` / manual | Gera APK/AAB do ambiente escolhido e distribui via **Firebase App Distribution** |
| `ios-verificar.yml` | manual / PRs a `apps/mobile/ios/` | Compila para o simulador (sem assinatura) para apanhar erros de pods e scripts |
| `implementar-firebase.yml` | push a `main` em `firebase/**` (→ staging) / tag `firebase-v*` (→ prod) / manual | Verifica contratos, testa e publica **regras, índices, Functions e hosting de partilha** |
| `implementar-backoffice.yml` | tag `backoffice-v*` (→ prod) / manual | Testa, compila e publica o **back-office** no Firebase Hosting (segredo `BACKOFFICE_ENV` = conteúdo do `.env.<ambiente>`) |

**Segredos.** Cria em *Settings → Environments* os ambientes `dev`, `staging`, `prod` (em `prod` activa **Required reviewers**,
para exigir aprovação) e, em cada um:

| Segredo | Conteúdo |
|---|---|
| `GOOGLE_SERVICES_JSON` | `base64 -w0 google-services.json` do ambiente |
| `GOOGLE_SERVICE_INFO_PLIST` | `base64 -w0 GoogleService-Info.plist` do ambiente (iOS) |
| `FIREBASE_APP_ID_ANDROID` | App ID Android do Firebase (`1:123…:android:abc…`) |
| `FIREBASE_SERVICE_ACCOUNT` | JSON de uma conta de serviço com permissões de *Firebase App Distribution Admin* e de deploy (Firebase Admin) |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Keystore de release |

E, ao nível do repositório (para o job de build no `ci.yml`): `GOOGLE_SERVICES_DEV` (o `google-services.json` do `dev` em base64).
Sem estes segredos os jobs correspondentes são **saltados com aviso** (não falham).
Cria também um grupo de testers `equipa` no App Distribution.

> Faz commit do `package-lock.json` (`npm install` gera-o): os workflows usam `npm ci` quando existe, que é reprodutível.
> iOS → TestFlight **não está automatizado** (exige certificados e perfis, p.ex. via fastlane `match`): é trabalho a acrescentar.

## 13. Lista de testes (resumo — completa em `docs/VALIDACAO_FASE1.md`)

- [ ] Registo por **email**, por **SMS**, **Google** novo e **Google** existente; NIF duplicado; eliminar conta.
- [ ] `npm run mobile -- firebase:verificar` sem erros.
- [ ] App Check a enviar tokens (métricas na consola) antes de activar o enforce.
- [ ] Eventos no DebugView; um crash de teste no Crashlytics.
- [ ] `npm run test:regras` verde.

## 14. Problemas comuns

| Sintoma | Causa provável |
|---|---|
| `File google-services.json is missing` | Falta o ficheiro do flavor (`apps/mobile/android/app/src/<ambiente>/`). |
| `No matching client found for package name` | O ficheiro é de outro ambiente/pacote. `npm run mobile -- firebase:verificar`. |
| Google: `DEVELOPER_ERROR` / `10` | SHA-1/SHA-256 em falta, ou ficheiro anterior ao registo dos SHA (descarrega de novo). |
| Google: sem `idToken` | `googleWebClientId` do ambiente errado (tem de ser o **Web**). |
| Em iOS, Google/SMS não voltam à app | URL schemes: o Run Script não correu ou `DEEKO_ENV` apontou para o plist errado. |
| SMS `auth/app-not-authorized` | SHA em falta (Android) ou capabilities/chave APNs (iOS). |
| SMS não chega / `quota-exceeded` | Região **Angola** não permitida, ou quota esgotada. Usa números de teste. |
| "NIF já associado" com um NIF novo | Regras **não publicadas** nesse ambiente (`npm run firebase:regras:<amb>`). Em desenvolvimento aparece o erro original na consola. |
| Pedidos recusados depois de activar o enforce | App Check ainda sem tokens válidos (versão antiga da app, ou token de debug por registar). |
| `auth/operation-not-allowed` | Método (email, Google, telefone ou Apple) não activado em Authentication nesse projecto. |
| Email por código: "Serviço indisponível" | Functions não publicadas nesse ambiente, ou região diferente. |
| Deploy das Functions falha / pede valores | Falta algum dos 3 segredos (`SMTP_URL`, `PAGAMENTOS_API_KEY`, `PAGAMENTOS_WEBHOOK_SEGREDO`) nesse projecto, ou o plano Blaze não está activo. |
| `Hosting target partilha not configured` | Falta `hosting:sites:create` + `target:apply hosting partilha …` (§16). |
| `definirAdmin`: "email ainda não está verificado" | Contas criadas na consola não têm o email verificado (§17). |
| Emuladores não arrancam / erro de Java | O `firebase-tools` 14 precisa de **JDK 21+** (o Android compila com o 17: troca o `JAVA_HOME`). |
| *"The query requires an index"* | Índices ainda a construir (consola → Firestore → Índices) ou `deploy:regras:<amb>` por fazer. |

## 15. Pagamentos Multicaixa (Fase 11): configuração

Os pagamentos precisam dos **segredos** `PAGAMENTOS_API_KEY` e `PAGAMENTOS_WEBHOOK_SEGREDO` (Secret Manager; ver §7) e de variáveis não secretas em
`firebase/functions/.env.<ambiente>` (modelo em `.env.example`): `PAGAMENTOS_FORNECEDOR` (`simulado`|`http`), `PAGAMENTOS_AMBIENTE` (`teste`|`producao`),
`PAGAMENTOS_URL_BASE`, `PAGAMENTOS_ENTIDADE` e os **dados bancários da conta Deeko** (`PAGAMENTOS_BANCO`, `PAGAMENTOS_TITULAR`, `PAGAMENTOS_IBAN`) que a app mostra nas transferências.

- Com o fornecedor `simulado`, qualquer valor serve nos segredos; o que usas em `firebase/functions/scripts/enviarWebhookTeste.js` é o `PAGAMENTOS_WEBHOOK_SEGREDO`.
- Em `PAGAMENTOS_AMBIENTE=producao` o fornecedor simulado é **recusado**: tem de haver `PAGAMENTOS_FORNECEDOR=http` configurado.
- URL do webhook a registar no fornecedor: `https://europe-west1-<projecto>.cloudfunctions.net/webhookPagamentos`.
- Detalhes e checklist: [`docs/13. VALIDACAO_FASE11.md`](../docs/13.%20VALIDACAO_FASE11.md).

## 16. Hosting: back-office, site público e links de partilha

Cada projecto Firebase tem **um site de Hosting por omissão** (`<projecto>.web.app`) e o monorepo usa **dois**:

| Site | Serve | Configuração |
|---|---|---|
| Por omissão (`<projecto>.web.app`) | **Back-office** (`apps/backoffice/firebase.json`, sem *target*; `npm run backoffice -- deploy:<amb>`) | `apps/backoffice/.firebaserc` |
| Site extra (ex.: `deeko-dev-partilha`) | **Site público** (`apps/landing/out`) + `/convite/**` e `/p/**` → Function `paginaPartilha` + `.well-known` (`firebase/firebase.json`, *target* `partilha`) | `firebase/.firebaserc` (`targets`) |

Criar o site extra e ligar o *target* (**uma vez por ambiente**; faz commit do `.firebaserc` alterado):

```bash
cd firebase
npx firebase-tools hosting:sites:create deeko-dev-partilha --project dev
npx firebase-tools target:apply hosting partilha deeko-dev-partilha --project dev
cd ..
npm run firebase -- deploy:partilha:dev       # constrói apps/landing e publica hosting:partilha + functions:paginaPartilha
```

O nome do site é global (como os IDs de projecto): escolhe outro se estiver ocupado.

**Domínio e deep links** (só necessários para os links de convite/partilha, não para correr a app):

1. Liga o domínio (`dev.deeko.com`, `staging.deeko.com`, `deeko.com`) ao site `partilha` (consola → Hosting → Adicionar domínio personalizado).
2. O **mesmo domínio** tem de estar em: `dominioLinks` (`apps/mobile/src/config/ambientes.js`), `DOMINIO_PARTILHA` (`firebase/functions/.env.<ambiente>`),
   `manifestPlaceholders linksHost` (`apps/mobile/android/app/build.gradle`) e `applinks:` (entitlements iOS).
3. Preenche `firebase/hosting-partilha/.well-known/assetlinks.json` (SHA-256 por pacote) e `apple-app-site-association` (Team ID). Com os marcadores `COLOCA…`, os deep links não são verificados.

Passo a passo e verificações: [`docs/LINKS_PARTILHA.md`](../docs/LINKS_PARTILHA.md).

## 17. Primeiro administrador, dados iniciais e back-office

O back-office só deixa entrar quem tem um **papel** (`admin`, `moderador`, `parceiros`). O 1.º `admin` cria-se por script, **uma vez por ambiente**.

1. **Credenciais dos scripts** (Admin SDK): `gcloud auth application-default login` (recomendado) **ou** uma chave de conta de serviço (Consola → Definições do projecto →
   Contas de serviço → Gerar nova chave privada), guardada **fora do repositório**, com `GOOGLE_APPLICATION_CREDENTIALS`.
2. **A conta tem de existir e ter o email VERIFICADO.** Ou te registas na própria app (e verificas o código), ou crias o utilizador na consola
   (Authentication → Utilizadores) e marcas o email como verificado — contas criadas na consola **não** o ficam. Script local de apoio
   (`firebase/functions/scripts/_verificarEmail.js`, não versionar):
   ```js
   'use strict';
   const { initializeApp } = require('firebase-admin/app');
   const { getAuth } = require('firebase-admin/auth');
   initializeApp();
   (async () => {
     const u = await getAuth().getUserByEmail(process.argv[2].toLowerCase());
     await getAuth().updateUser(u.uid, { emailVerified: true });
     console.log('Email marcado como verificado.');
   })().catch(e => { console.error(e.message); process.exit(1); });
   ```
3. **Atribuir o papel** (a partir de `firebase/functions`; em PowerShell usa `$env:GOOGLE_CLOUD_PROJECT = "<id>"`):
   ```bash
   cd firebase/functions
   export GOOGLE_CLOUD_PROJECT=<id-do-projecto>
   node scripts/_verificarEmail.js eu@exemplo.com      # só se a conta veio da consola
   node scripts/definirAdmin.js eu@exemplo.com         # | --papeis=moderador,parceiros | --remover
   ```
   A pessoa tem de **terminar sessão e voltar a entrar** no painel. Depois, os papéis gerem-se no back-office (**Equipa**).
4. **Dados iniciais** (idempotentes, mesmas variáveis): `node scripts/semearCatalogo.js` (3 planos), `node scripts/semearConquistas.js` (8 conquistas),
   `node scripts/semearRegrasPontuacao.js` (opcional). Parceiros, recompensas e desafios criam-se no back-office. `migrarSocial.js` não é preciso num projecto novo.
5. **Back-office:** `apps/backoffice/.env.<ambiente>` com os 4 valores da app Web (§1) e `NEXT_PUBLIC_DEEKO_AMBIENTE=<ambiente>`; `npm run backoffice -- dev`
   (http://localhost:3100) e `npm run backoffice -- deploy:<ambiente>` (site por omissão). Em staging/prod define `BACKOFFICE_ORIGENS=https://<dominio-do-painel>` em
   `firebase/functions/.env.<ambiente>` (CORS) e volta a fazer `deploy:funcoes`. Depois do 1.º deploy, **back-office → Pesquisa → reconstruir o índice**.

## Limitações conhecidas

- **Login com a Apple** só em iOS 13+ (a App Store exige-o por haver Google). Em Android não é oferecido. Ver [`docs/LOGIN_APPLE.md`](../docs/4.%20LOGIN_APPLE.md).
- **Sessões activas** (colecção `utilizadores/{uid}/dispositivos`) e **foto de perfil** (Cloudinary): implementadas na Fase 2, a validar em equipamento real (`docs/3. VALIDACAO_FASE2.md`). Terminar a sessão noutro dispositivo é por aplicação, não revoga o token.
- **NIF duplicado** só é detectado no fim do registo.
- No registo por SMS, juntar o email ao utilizador de telefone pode pedir "login recente" ao Firebase; se o recusar, a app volta
  ao passo de verificação. Não confirmei o tempo exacto do limite — testa este caso.
- **Nada disto foi compilado nem executado em dispositivo** por quem o escreveu: ver `docs/VALIDACAO_FASE1.md`.
