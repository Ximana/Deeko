# Deeko: passo a passo (plano gratuito do Firebase, sem cartão)

Dois caminhos. Escolhe um:

| | **Caminho A: emuladores** | **Caminho B: Firebase real + APK** |
|---|---|---|
| Para quê | Testar a app **completa** (pontos, rankings, resgates, comunidade...) | Enviar um APK a testadores para verem o **design** |
| Backend | Na tua máquina (PC ligado) | Na nuvem do Firebase (PC desligado) |
| Funcionalidades | Todas | Só login, perfil e actividades. O resto mostra "servidor não activo" |
| Telefone | Ligado ao PC por USB | Qualquer telefone com o APK |

Todos os comandos partem da **raiz do projecto** (`~/Projects/Deeko/deeko`), salvo indicação em contrário.

---

## Requisitos (uma vez)

```bash
node -v          # 22 ou superior
java -version    # 21 ou superior (só Caminho A)
adb devices      # o telefone aparece como "device" (só com o telefone ligado)
npm run instalar # instala as dependências de tudo
```

Telefone Android: Definições → Sobre o telefone → toca 7x em "Número da versão" → Opções de programador → activa **Depuração USB** → liga o cabo e aceita o pedido no ecrã.

---

# CAMINHO A: app completa nos emuladores

Precisas de **4 terminais**, todos abertos ao mesmo tempo.

### Terminal 1: backend (deixa a correr)
```bash
npm run emuladores
```
Espera por `All emulators ready`. Painel: http://127.0.0.1:4000
Para começar do zero (sem os dados guardados): `npm run emuladores -- --limpo`

### Terminal 2: dados de arranque (só na 1.ª vez)
```bash
cd firebase/functions
export GOOGLE_CLOUD_PROJECT=deeko-dev
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
node scripts/semearCatalogo.js
node scripts/semearConquistas.js
node scripts/semearRegrasPontuacao.js
node scripts/semearExemplo.js
```

### Terminal 3: Metro (deixa a correr)
Confirma que em `apps/mobile/src/config/firebase.js` está:
```js
HOST_PERSONALIZADO: 'localhost',
```
Depois:
```bash
cd apps/mobile
npm run adb:reverse
npm start
```
**Não carregues em `a`** no Metro (dá erro). Quem instala a app é o terminal 4.

### Terminal 4: instalar e abrir no telefone
```bash
cd apps/mobile
npm run android:dev
```

### Back-office (opcional)
Regista-te primeiro na app. Depois, no terminal 2 (com as 3 variáveis `export` activas):
```bash
node scripts/definirAdmin.js o-teu-email@exemplo.com
cd ../../apps/backoffice
npm run dev:emuladores
```
Abre http://localhost:3100. Se o `definirAdmin` disser que o email não está verificado, corrige-o no painel dos emuladores (Authentication).

### Dia a dia
- **Parar:** `Ctrl+C` no terminal 1. Os dados ficam guardados.
- **Voltar a trabalhar:** repete o terminal 1, o terminal 3 e o terminal 4. O terminal 2 já não é preciso.
- **Telefone desligado e ligado outra vez:** corre de novo `npm run adb:reverse` (em `apps/mobile`).
- **Testar as tarefas agendadas:**
  ```bash
  npm run agendador -- --lista
  npm run agendador -- --agora=todas
  ```
- **Só alteraste código JS?** Não precisas de reinstalar: abre o menu da app (agitar o telefone) → Reload.

---

# CAMINHO B: Firebase real + APK de release

Não precisa dos emuladores nem de PC ligado depois de instalado.

### 1. Entrar no Firebase e publicar as regras
```bash
cd firebase
npx firebase login
npx firebase deploy --only firestore:rules,firestore:indexes --project dev
```

### 2. Consola do Firebase (projecto `deeko-dev`)
Authentication → Sign-in method → activa **Email/Password** e **Google**.

### 3. SHA-1 para o login com Google
```bash
cd ../apps/mobile/android/app
keytool -list -v -keystore debug.keystore -alias androiddebugkey -storepass android -keypass android | grep SHA1
```
Consola → Definições do projecto → app `com.deeko.dev` → "Adicionar impressão digital" → cola o SHA-1.
Descarrega o novo `google-services.json` e substitui `apps/mobile/android/app/src/dev/google-services.json`.

### 4. Dados de exemplo no Firebase real
Consola → Definições do projecto → Contas de serviço → "Gerar nova chave privada". Guarda o `.json` **fora do projecto** e não o partilhes.
```bash
cd ../../../../firebase/functions
GOOGLE_CLOUD_PROJECT=deeko-dev GOOGLE_APPLICATION_CREDENTIALS=/caminho/para/chave.json node scripts/semearExemplo.js
```
Os desafios ficam activos 90 dias. Para renovar: acrescenta `--forcar`. Para apagar os dados de exemplo: `--remover`.

### 5. Gerar o APK e instalar no telefone
```bash
cd ../../apps/mobile/android
./gradlew assembleDevRelease
adb install -r app/build/outputs/apk/dev/release/app-dev-release.apk
```
O ficheiro a enviar aos testadores é:
`apps/mobile/android/app/build/outputs/apk/dev/release/app-dev-release.apk`
Eles têm de permitir "instalar de fontes desconhecidas".

### 6. Teste antes de enviar
No telefone: cria uma conta nova e faz login com Google. Se os dois funcionarem, podes enviar.

### Notas do Caminho B
- Tem de ser a build **release** (`assembleDevRelease`). A build debug procura os emuladores do teu PC e falha nos outros telefones.
- Não há pontos, rankings, resgates, pagamentos, comunidade, amigos, convites, pesquisa nem envio de fotos. Os ecrãs abrem e mostram "servidor não activo".
- Os desafios e as recompensas de exemplo aparecem, mas não se pode participar nem resgatar.
- O registo não pede código SMS (`CANAIS_VERIFICACAO.SMS = false`).

---

# Problemas conhecidos

| Sintoma | Causa | Solução |
|---|---|---|
| `Duplicate resources ... ic_notification` | PNG e XML com o mesmo nome | Já corrigido. Se voltar: `mv apps/mobile/android/app/src/main/res/drawable/ic_notification.png ~/ic_notification.png.bak` |
| `Manifest merger failed ... is also present at [...]` | Conflito entre o nosso manifesto e o de um módulo | Acrescenta `tools:replace="android:<atributo>"` ao elemento indicado, em `android/app/src/main/AndroidManifest.xml` |
| `installDebug is ambiguous` | Carregaste em `a` no Metro | Não uses o `a`. Usa `npm run android:dev` |
| Aviso "Os emuladores não respondem" no Metro | Emuladores parados ou `adb reverse` por fazer | Confirma o terminal 1 e corre `npm run adb:reverse` |
| `adb devices` não mostra o telefone | Depuração USB desligada ou cabo só de carga | Reactiva a depuração, troca o cabo, aceita o pedido no telefone |
| Avisos `Path for java installation ...` e `Build Tools 33.0.0` | Ruído do Gradle | Ignora |
| `Port 8080 already in use` | Outro processo usa a porta | Fecha-o (`lsof -i :8080`) ou pára os emuladores antigos |
| Login com Google falha no APK | SHA-1 não registado | Repete o passo 3 do Caminho B |
