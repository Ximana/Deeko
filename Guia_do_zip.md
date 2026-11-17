# Guia: do zip à app e ao Firebase a funcionar

Faz isto por fases: primeiro o ambiente **dev** de ponta a ponta, e só depois staging e prod. Cada fase tem um ponto de controlo, para não avançares com algo partido.

## Documentos a seguir (por ordem)

| Fase                                 | Documento                                                    |
| ------------------------------------ | ------------------------------------------------------------ |
| Visão geral                          | `README.md` (raiz)                                           |
| Instalar e correr a app              | `docs/COMO_CRIAR_E_CORRER.md`                                |
| Firebase completo                    | `firebase/CONFIGURAR_FIREBASE.md` (documento principal)      |
| Primeiro administrador e back-office | `apps/backoffice/README.md`                                  |
| Google e Apple                       | `docs/CONFIGURAR_LOGIN_SOCIAL.md` e `docs/4. LOGIN_APPLE.md` |
| Links de convite                     | `docs/LINKS_PARTILHA.md`                                     |
| Mapas                                | `docs/CONFIGURAR_MAPS.md`                                    |
| APK de teste                         | `docs/GERAR_APK.md.md`                                       |
| Processo de trabalho e releases      | `docs/COMO_TRABALHAR.md`                                     |
| O que fica pendente do rebrand       | `docs/RENOMEACAO_DEEKO.md`                                   |

Os caminhos nesses documentos são relativos à raiz do monorepo. Onde um script disser `cd functions`, usa `cd firebase/functions`.

---

## FASE 0 — Preparar o computador

1. **Node 22** (`nvm use`, há um `.nvmrc`). Se o build nativo da app der problemas com 22, usa Node 20 só para a app: testei os testes em 22, mas não compilei Android/iOS.
2. **JDK 17** e **Android Studio** (SDK 34, Build-Tools 34.0.0, NDK 26.1.10909125). Define `ANDROID_HOME`.
3. **Java 21**, só para o emulador das regras do Firestore.
4. **Xcode 15.x + CocoaPods** (só macOS, para iOS).
5. **Python 3** com `pillow numpy scipy cairosvg`, só se fores regenerar imagens.
6. Conta Google/Firebase e, para iOS, conta Apple Developer (99 USD/ano).

## FASE 1 — Instalar e validar localmente (sem Firebase)

```bash
unzip deeko_monorepo.zip && cd deeko
git init && git add . && git commit -m "chore(repo): importa monorepo Deeko"
npm run instalar        # raiz + app + back-office + firebase + functions
npm test                # marca + contratos + Functions + back-office + app
```

**Ponto de controlo:** tudo verde. Se a instalação da app der erro de dependências, corre `cd apps/mobile && npm install --legacy-peer-deps`.

## FASE 2 — Correr a app em modo demo

A app tem um botão **"Continuar sem conta (demo)"** que dispensa o Firebase.

```bash
npm run mobile -- start           # terminal 1 (Metro)
npm run mobile -- android:dev     # terminal 2 (emulador ou telemóvel)
```

No iOS: `cd apps/mobile && bundle install && cd ios && bundle exec pod install && cd ..`, depois `npm run ios:dev`.

**Ponto de controlo:** a app abre com o logo e as cores novas e consegues navegar em modo demo. Isto confirma o rebrand e a estrutura antes de mexer no Firebase.

## FASE 3 — Firebase: projecto de DEV

Segue `firebase/CONFIGURAR_FIREBASE.md`, secções 1 a 6.

1. Em console.firebase.google.com cria o projecto (por exemplo `deeko-dev`). Os IDs são globais, por isso pode ser preciso variar o nome.
2. Passa o projecto para o plano **Blaze**. É obrigatório para Cloud Functions. Define já os **alertas de orçamento** (secção 10).
3. **Authentication**, activa os provedores que vais usar: Email/Password, Telefone e Google. A Apple fica para a Fase 7. Guarda o **Web client ID** do Google (Authentication → Google → configuração do Web SDK).
4. **Regista as apps** no projecto dev:
   - Android com o pacote `com.deeko.dev`;
   - iOS com o bundle `com.deeko`.
5. **Descarrega e coloca os ficheiros:**
   - `google-services.json` em `apps/mobile/android/app/src/dev/`;
   - `GoogleService-Info.plist` em `apps/mobile/ios/Firebase/dev/`.
   - O `apps/mobile/android/app/google-services.json` e o `apps/mobile/ios/deeko/GoogleService-Info.plist` são modelos com marcadores. Substitui-os pelos do ambiente que usares por omissão (normalmente o dev) e confirma o nome do ficheiro iOS no Xcode.
6. **Preenche os IDs** em dois sítios, que têm de coincidir:
   - `apps/mobile/src/config/ambientes.js`: `projectId` e `googleWebClientId` do `dev`;
   - `firebase/.firebaserc`: o `projectId` do `dev` (e `default`).
7. **SHA-1 e SHA-256 do Android** (obrigatório para Google e SMS). Obtém-nos com `cd apps/mobile/android && ./gradlew signingReport`, acrescenta-os na consola (Definições da app Android) e volta a descarregar o `google-services.json`.
8. Cria a **base de dados Firestore** (secção 6) e activa o **Storage**.
9. Verifica a configuração:
   ```bash
   npm run mobile -- firebase:verificar dev
   ```
   Corre só o `dev`. O `staging` e o `prod` vão falhar enquanto não os configurares, e é esperado. Também não existe ficheiro iOS de staging no repositório.

**Ponto de controlo:** o `firebase:verificar dev` sem erros.

## FASE 4 — Publicar o backend no DEV

1. **Variáveis das Functions.** Em `firebase/functions/`, copia `.env.example` para `.env.dev` e preenche:
   - `EMAIL_REMETENTE`;
   - `APPCHECK_OBRIGATORIO=false` em dev;
   - `BACKOFFICE_ORIGENS`, que pode ficar vazio em dev;
   - `PAGAMENTOS_FORNECEDOR=simulado` e `PAGAMENTOS_AMBIENTE=teste`;
   - `DOMINIO_PARTILHA` e `LINK_PLAY_STORE`.
2. **Segredo do email** (secção 7). Corre os comandos a partir de `firebase/`:
   ```bash
   cd firebase
   npx firebase-tools login
   npx firebase-tools functions:secrets:set SMTP_URL --project dev
   ```
   O valor é do tipo `smtps://UTILIZADOR:PALAVRA@smtp.exemplo.com:465`. Para pagamentos reais seriam também `PAGAMENTOS_API_KEY` e `PAGAMENTOS_WEBHOOK_SEGREDO`, mas em modo simulado não são precisos.
3. **Regras, índices e storage:**
   ```bash
   npm run firebase -- deploy:regras:dev
   ```
4. **Functions:**
   ```bash
   npm run firebase -- deploy:funcoes:dev
   ```
   Na primeira vez pode pedir para activar APIs; aceita. Se falhar por permissões, tenta de novo passados uns minutos.
5. **Testa as regras** antes de confiares nelas: `npm run test:regras` (precisa de Java 21).

**Ponto de controlo:** no painel Firebase vês as Functions listadas. Confirma também que `npm run contratos:verificar` passa.

## FASE 5 — Dados iniciais e primeiro administrador

Primeiro cria uma **chave de conta de serviço** (Definições do projecto → Contas de serviço → Gerar nova chave) e guarda-a **fora do repositório**. Depois, em `firebase/functions`:

```bash
cd firebase/functions
export GOOGLE_CLOUD_PROJECT=<id-do-projecto-dev>
export GOOGLE_APPLICATION_CREDENTIALS=/caminho/chave.json
node scripts/semearCatalogo.js          # 3 planos de subscrição
node scripts/semearConquistas.js        # conquistas de arranque
node scripts/semearRegrasPontuacao.js   # opcional (usa valores por omissão)
```

Regista-te na app com o teu email e **verifica-o**. Depois torna-te administrador:

```bash
node scripts/definirAdmin.js o-teu@email.com
```

Sai da sessão e entra de novo. Parceiros, recompensas e desafios criam-se depois no back-office.

## FASE 6 — Back-office

```bash
cd apps/backoffice
cp .env.example .env.dev
```

Preenche `.env.dev` com a configuração **Web** do projecto: cria uma app Web no Firebase para obter `API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID` e `APP_ID`. A região é `europe-west1`. Depois:

```bash
npm run dev          # http://localhost:3100
```

Entra com a conta de admin. Para o publicar: `npm run deploy:dev`. Em staging e prod, define `BACKOFFICE_ORIGENS` nas Functions com o domínio do painel.

## FASE 7 — App ligada ao Firebase dev

1. Recompila a app: `npm run mobile -- android:dev`.
2. Testa registo por email (recebes o código), por SMS, Google, e criar e eliminar conta. Há uma lista de testes na secção 13 do `CONFIGURAR_FIREBASE.md`.
3. **Google:** segue `docs/CONFIGURAR_LOGIN_SOCIAL.md` (Web client ID e SHA já feitos).
4. **Apple (iOS):** segue `docs/4. LOGIN_APPLE.md`, partes B e C. A chave para revogar tokens e a configuração do provedor são necessárias.
5. **Mapas:** `docs/CONFIGURAR_MAPS.md`. Tem uma secção "antes de ir para produção".
6. **Links de convite:** `docs/LINKS_PARTILHA.md`. O domínio tem de coincidir em três sítios: `ambientes.js`, `DOMINIO_PARTILHA` nas Functions e os domínios associados no Android (`build.gradle`) e iOS (entitlements). O deploy é `npm run firebase -- deploy:partilha:dev`.

**Ponto de controlo:** fazes uma actividade na app e vês os pontos no Firestore e no back-office.

## FASE 8 — Staging e prod

Repete as Fases 3 a 6 para cada ambiente, com estas diferenças:

- Android `com.deeko.staging` / `com.deeko`; ficheiros nas pastas `src/staging` e `src/prod`, e `ios/Firebase/prod` (o iOS só tem pastas dev e prod no repositório; cria `staging` se precisares).
- Preenche `ambientes.js` e `.firebaserc` para os três.
- Em **staging e prod**: `APPCHECK_OBRIGATORIO=true` só **depois** de a app com App Check estar distribuída (secção 8), senão bloqueias as versões antigas. Define `BACKOFFICE_ORIGENS`.
- **Pagamentos em produção** exigem o fornecedor real (`PAGAMENTOS_FORNECEDOR=http`); o modo simulado nunca funciona em produção.
- Corre `npm run mobile -- firebase:verificar` sem argumentos: todos os ambientes sem erros.

## FASE 9 — GitHub e CI/CD

1. Cria o repositório e faz push. Substitui `@SEU-UTILIZADOR` em `.github/CODEOWNERS`.
2. Activa a protecção do `main` (CI obrigatória e revisão dos code owners).
3. Cria os **Environments** `dev`, `staging` e `prod` (em `prod` activa _Required reviewers_) e os segredos listados na secção 12 do `CONFIGURAR_FIREBASE.md`:
   - `GOOGLE_SERVICES_JSON` e `GOOGLE_SERVICE_INFO_PLIST`;
   - `FIREBASE_APP_ID_ANDROID` e `FIREBASE_SERVICE_ACCOUNT`;
   - as quatro `ANDROID_*` da chave de assinatura;
   - `BACKOFFICE_ENV` (conteúdo do `.env.<ambiente>` do back-office).
   - Ao nível do repositório: `GOOGLE_SERVICES_DEV`.
4. Faz um PR de teste e confirma que a CI corre só as partes afectadas.
5. Releases: tags `firebase-vAAAA.M.N`, `backoffice-vX.Y.Z`, `mobile-vX.Y.Z`. Detalhe em `docs/COMO_TRABALHAR.md`.

Não testei os workflows no GitHub. O primeiro run pode pedir pequenos ajustes (versões de actions, nomes de segredos).

## FASE 10 — APK para testadores

Segue `docs/GERAR_APK.md.md` e a secção "Assinatura de release" do `CONFIGURAR_FIREBASE.md`. Sem a chave de release o build usa a de debug e **não pode ir para as lojas**. Guarda a keystore e as palavras-passe num sítio seguro: se as perderes, não consegues actualizar a app na Play Store.

---

## Checklist final

- [ ] `npm test` verde na raiz
- [ ] App em modo demo com o visual novo
- [ ] `firebase:verificar` sem erros nos ambientes que usas
- [ ] Regras e Functions publicadas; `npm run test:regras` verde
- [ ] Planos e conquistas semeados; tu és admin
- [ ] Back-office a entrar com a conta de admin
- [ ] Registo por email, SMS e Google a funcionar
- [ ] Alertas de orçamento activos
- [ ] CI verde no GitHub

## Dois pormenores a ter em conta

- Alguns comentários em scripts e no `ambientes.js` ainda dizem `functions/.env.<ambiente>` ou `cd functions`; o caminho certo agora é `firebase/functions/…`.
- A secção 14 do `CONFIGURAR_FIREBASE.md` e os "Problemas comuns" do `COMO_CRIAR_E_CORRER.md` cobrem os erros mais frequentes (SHA em falta, `google-services.json` do ambiente errado, Pods).
