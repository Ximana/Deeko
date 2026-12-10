# Modo Spark: o Deeko a funcionar no plano gratuito do Firebase, sem cartão

O deploy de Cloud Functions exige o plano **Blaze** (cartão). Mas as Functions **correm de graça na tua máquina**, nos emuladores do Firebase. Por isso o projecto tem três **modos de backend**, e muda-se de um para o outro alterando **uma palavra** por ambiente.

| Modo | Onde está o backend | Cartão | Funcionalidades |
|---|---|---|---|
| `emuladores` | Auth, Firestore, Functions e agendador **na tua máquina** | Não | **Todas** (pontos, pagamentos simulados, rankings, convites, notificações...) |
| `spark` | Firebase **real**, plano gratuito, **sem Functions** | Não | Login, perfil, leitura/escrita permitida pelas regras. O que depende do servidor mostra "servidor não activo" |
| `completo` | Firebase real **com Functions publicadas** | Sim (Blaze) | Todas |

Por omissão: **dev = `emuladores`**, **staging e prod = `spark`**.

## 1. Correr tudo grátis (modo `emuladores`)

Precisas de Java (JDK 21+) e de `npm ci` em `firebase/` e `firebase/functions/`.

```bash
# 1) Na raiz do monorepo: backend completo local (Auth+Firestore+Functions+Pub/Sub+UI+agendador)
npm run emuladores              # importa os dados de firebase/dados-emulador e exporta-os ao sair (Ctrl+C)
npm run emuladores -- --limpo   # começa do zero

# 2) Noutro terminal: a app
npm run android:dev             # (ver package.json da app)
```

- UI dos emuladores: http://127.0.0.1:4000
- **Emulador Android**: funciona logo (a app usa `10.0.2.2`).
- **Telemóvel Android por USB**: `npm run adb:reverse` (em `apps/mobile`) e `EMULADORES.HOST_PERSONALIZADO = 'localhost'` em `src/config/firebase.js`.
- **Telemóvel por Wi-Fi**: `HOST_PERSONALIZADO = '<IP da tua máquina>'`.
- Se os emuladores não estiverem a correr, a app avisa no log do Metro com o que fazer.
- Segredos das Functions: copia `firebase/functions/.secret.local.example` para `.secret.local` (só os que precisares; sem `CLOUDINARY_API_SECRET` não há envio de ficheiros).

### Funções agendadas
O Cloud Scheduler não existe nos emuladores. O `npm run emuladores` arranca também o **agendador local** (`firebase/functions/scripts/agendadorLocal.js`), que dispara as 15 funções `onSchedule` nas horas certas (fuso Africa/Luanda). Lê as agendas do próprio `index.js`, por isso não há nada para manter duplicado.

```bash
npm run agendador -- --lista                          # ver as funções e as agendas
npm run agendador -- --agora=pagamentosExpirar        # dispara já uma (com os emuladores a correr)
npm run agendador -- --agora=todas
```

### Back-office
`cd apps/backoffice && npm run dev:emuladores` (usa `.env.emuladores`, com `NEXT_PUBLIC_BACKEND_MODO=emuladores`).

## 2. Firebase real sem cartão (modo `spark`)

Útil para testar login com contas reais, instalar a app num telemóvel sem o PC ligado, ou ter staging/prod online.

- **App**: `backend: 'spark'` no ambiente, em `apps/mobile/src/config/ambientes.js`.
- **Back-office**: `NEXT_PUBLIC_BACKEND_MODO=spark` no `.env.<ambiente>`.
- **Deploy gratuito** (regras, índices e Hosting; **sem** Functions): `npm run firebase -- deploy:spark:dev` (ou `:staging`, `:prod`). Usa `firebase/firebase.spark.json`.
- **Páginas de partilha** (`/convite/**`, `/p/**`): sem a Function `paginaPartilha`, serve-as a página estática `firebase/hosting-partilha/partilha-spark.html` (mostra o código do convite e botões para abrir a app / loja). Com a app instalada, o link abre a app directamente.

O que **não** funciona neste modo (precisa de Functions): pontos validados no servidor, pagamentos, subscrições, rankings, convites, pesquisa, envio de ficheiros (Cloudinary), notificações push, e todas as operações do back-office (passam por Functions). A app mostra *"Esta funcionalidade precisa do servidor da Deeko, que ainda não está activo neste ambiente"* em vez de falhar às cegas.

Outras notas do plano gratuito: o SMS do login por telefone tem quota diária pequena no Spark; o Firestore tem quotas diárias (ao excedê-las o serviço pára até ao dia seguinte, **não cobra**).

## 3. Quando tiveres cartão (passar para `completo`)

1. Passa o projecto a Blaze e define **alertas de orçamento** (`firebase/CONFIGURAR_FIREBASE.md`, secção de custos).
2. Define os segredos (`SMTP_URL`, `PAGAMENTOS_API_KEY`, `PAGAMENTOS_WEBHOOK_SEGREDO`, `CLOUDINARY_API_SECRET`) como em `firebase/CONFIGURAR_FIREBASE.md`.
3. `npm run firebase -- deploy:funcoes:<ambiente>` e `deploy:partilha:<ambiente>` (volta a usar `firebase.json`, com a Function `paginaPartilha`).
4. Muda **uma palavra**: app `backend: 'completo'` (`ambientes.js`); back-office `NEXT_PUBLIC_BACKEND_MODO=completo`.

Nenhum código de funcionalidade muda: toda a app chama Functions através de `chamavel()` (`services/firebase/inicializacao.js`), e o back-office através de `chamar()` (`lib/api.js`).

## Notas técnicas
- A região das Functions passou a **`europe-west1`** em todo o lado (`functions/index.js`, app, back-office). `eur3` é uma localização do Firestore e **não** é válida para Functions (o deploy falhava).
- O `.env.dev` do back-office tinha `NEXT_PUBLIC_USAR_EMULADORES=true`, que o `com-ambiente.mjs` recusa; foi substituído por `NEXT_PUBLIC_BACKEND_MODO`.
- `firebase.json` ganhou o emulador de **Pub/Sub**, sem o qual o emulador de Functions ignora as funções agendadas.

## 4. APK para testadores (Firebase real, plano gratuito)

Para enviar um APK a outras pessoas testarem o design. Têm de ser **builds de release** (numa build de debug a app procura os emuladores do teu PC).

1. **Regras do Firestore:** `npx --prefix firebase firebase login` e `npm run firebase -- deploy:spark:dev`.
2. **Consola do Firebase** (projecto `deeko-dev`): Authentication → activa **Email/Password** e **Google**.
3. **Google no APK:** o APK é assinado com a chave de debug (sem `keystore.properties`). Obtém o SHA-1 e regista-o na app `com.deeko.dev` (Definições do projecto), depois descarrega o novo `google-services.json` para `apps/mobile/android/app/src/dev/`:
   ```bash
   cd apps/mobile/android/app
   keytool -list -v -keystore debug.keystore -alias androiddebugkey -storepass android -keypass android | grep SHA1
   ```
4. **Dados de exemplo** (parceiros, recompensas e desafios; só o back-office/Functions os criam, e sem Functions a app ficava vazia). Gera uma chave em Definições do projecto → Contas de serviço → "Gerar nova chave privada" (guarda-a fora do repositório) e:
   ```bash
   cd firebase/functions
   npm ci
   GOOGLE_CLOUD_PROJECT=deeko-dev GOOGLE_APPLICATION_CREDENTIALS=/caminho/chave.json node scripts/semearExemplo.js
   # renovar as datas dos desafios (activos 90 dias):   ... node scripts/semearExemplo.js --forcar
   # apagar os dados de exemplo:                        ... node scripts/semearExemplo.js --remover
   ```
   O mesmo script serve nos emuladores: `GOOGLE_CLOUD_PROJECT=deeko-dev FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/semearExemplo.js`.
5. **Gerar o APK:**
   ```bash
   cd apps/mobile/android
   ./gradlew assembleDevRelease
   # -> android/app/build/outputs/apk/dev/release/app-dev-release.apk
   ```

O registo já não pede código SMS (`CANAIS_VERIFICACAO.SMS = false`): o plano gratuito dá poucas mensagens por dia. Os testadores também têm o botão "Continuar sem conta (demo)".

Neste modo não há pontos, rankings, resgates, pagamentos, Matangas, amigos, publicações, convites, pesquisa nem envio de fotos: os ecrãs abrem e mostram "servidor não activo". Os desafios e as recompensas de exemplo aparecem, mas **não se pode participar nem resgatar** (precisa de Functions).
