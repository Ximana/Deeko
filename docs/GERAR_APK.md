# Gerar o APK / AAB de release (Android)

**Framework:** React Native 0.74.5 (CLI pura, sem Expo) · **Pasta:** `apps/mobile/android/` · **Java:** 17

Este guia gera o instalador do **ambiente que escolheres** (`dev`, `staging` ou `prod`) para partilhar com testadores (APK) ou
enviar para a Play Store (AAB). Substitui o antigo `GERAR_APK.md.md`, que descrevia um processo anterior aos *flavors*
(`assembleRelease` e credenciais em `gradle.properties`) e **já não corresponde ao código**.

> Resumo da assinatura: `apps/mobile/android/app/build.gradle` lê as credenciais de `android/keystore.properties` **ou** das
> variáveis de ambiente `DEEKO_STORE_FILE`, `DEEKO_STORE_PASSWORD`, `DEEKO_KEY_ALIAS`, `DEEKO_KEY_PASSWORD`. Sem nenhuma delas,
> o build `release` usa a chave de **debug** (serve para testar localmente, **não** se pode publicar).

---

## Parte 1 — Configuração única

### 1.1 Pré-requisitos

- JDK **17** activo (`java -version`). Com o JDK 21 o Gradle do RN 0.74 falha.
- Android SDK Platform 35, Build-Tools 35.0.0 e NDK 27.2.12479018 instalados (ver [`COMO_CRIAR_E_CORRER.md`](./COMO_CRIAR_E_CORRER.md)).
- O `google-services.json` do ambiente em `apps/mobile/android/app/src/<ambiente>/` ([`../firebase/CONFIGURAR_FIREBASE.md`](../firebase/CONFIGURAR_FIREBASE.md)).
- `npm run instalar` já feito.

### 1.2 Criar a chave de assinatura

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore deeko-release.jks \
  -alias deeko -keyalg RSA -keysize 2048 -validity 10000
```

Guarda o `.jks` e as palavras-passe num **cofre** (gestor de palavras-passe). **Se a perderes, não consegues actualizar a app.**
Mantém-no **fora do Git** (o `.gitignore` da app já exclui `android/keystore.properties`, `android/app/*.jks` e `android/app/*.keystore`, excepto o `debug.keystore`).

### 1.3 Indicar a chave ao Gradle

Cria `apps/mobile/android/keystore.properties` (já está no `.gitignore`):

```properties
storeFile=/caminho/absoluto/para/deeko-release.jks
storePassword=...
keyAlias=deeko
keyPassword=...
```

(`storeFile` pode ser um caminho absoluto ou relativo a `apps/mobile/android/app/`.)

Em alternativa, sem ficheiro (útil em CI):

```bash
export DEEKO_STORE_FILE=/caminho/para/deeko-release.jks
export DEEKO_STORE_PASSWORD=...
export DEEKO_KEY_ALIAS=deeko
export DEEKO_KEY_PASSWORD=...
```

### 1.4 Registar a impressão digital no Firebase

Obtém o SHA-1/SHA-256 da chave de release:

```bash
keytool -list -v -keystore deeko-release.jks -alias deeko
```

Regista-os na app Android do projecto Firebase respectivo (*Definições do projecto → As tuas apps → Adicionar impressão digital*).
Sem isto, o **Google Sign-In** e o **SMS** não funcionam no APK de release (`DEVELOPER_ERROR` / `auth/app-not-authorized`).
Se usares **Play App Signing**, regista também os SHA da *chave de assinatura da app* que a Play Console mostra
(*Integridade da app → Assinatura de apps*) e, para os links de partilha, o SHA-256 em
`firebase/hosting-partilha/.well-known/assetlinks.json` ([`LINKS_PARTILHA.md`](./LINKS_PARTILHA.md)).

> Depois de adicionares SHA novos, **descarrega de novo** o `google-services.json` e substitui o do flavor.

---

## Parte 2 — Para cada nova versão

### Passo 1 — Versão

A versão **não está fixa no ficheiro**: passa-se na linha de comandos (`-PversionCode`, `-PversionName`). Por omissão são `1` e `1.0.0`.

- `versionCode`: inteiro que **tem de subir** a cada versão enviada à loja (1, 2, 3…).
- `versionName`: o nome visível (`1.0.0`, `1.0.1`, `1.1.0`…).

### Passo 2 — Java 17

```bash
# Linux
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
# macOS
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
```

### Passo 3 — Limpar

```bash
cd apps/mobile/android
./gradlew clean            # Windows: gradlew.bat clean
```

### Passo 4 — Compilar o ambiente escolhido

> ⚠️ Usa o comando **com o nome do ambiente**. `./gradlew assembleRelease` (sem ambiente) compila os **3 flavors** e exige os 3 `google-services.json`.

| Ambiente | APK (partilhar com testadores) | AAB (Play Store) | Pacote |
|---|---|---|---|
| `dev` | `./gradlew assembleDevRelease` | `./gradlew bundleDevRelease` | `com.deeko.dev` |
| `staging` | `./gradlew assembleStagingRelease` | `./gradlew bundleStagingRelease` | `com.deeko.staging` |
| `prod` | `./gradlew assembleProdRelease` | `./gradlew bundleProdRelease` | `com.deeko` |

Exemplo (produção, versão 1.0.0, código 1):

```bash
./gradlew assembleProdRelease -PversionCode=1 -PversionName=1.0.0
./gradlew bundleProdRelease   -PversionCode=1 -PversionName=1.0.0
```

Espera alguns minutos até ver `BUILD SUCCESSFUL`.

### Onde fica o ficheiro

```
apps/mobile/android/app/build/outputs/apk/<ambiente>/release/app-<ambiente>-release.apk
apps/mobile/android/app/build/outputs/bundle/<ambiente>Release/app-<ambiente>-release.aab
```

Por exemplo, produção: `apps/mobile/android/app/build/outputs/apk/prod/release/app-prod-release.apk`.

### Como enviar aos testadores

1. Copia o `.apk`.
2. Envia-o por WhatsApp, Telegram, email, ou carrega-o para o Google Drive.
3. No telemóvel Android, o sistema avisa que a app vem de uma «fonte desconhecida» (normal fora da Play Store): permite a instalação.

Alternativa recomendada: **Firebase App Distribution** (grupo `equipa`), automatizado pelo workflow `distribuir-android.yml` ao marcar
uma tag `mobile-vX.Y.Z` (ver [`COMO_TRABALHAR.md`](./COMO_TRABALHAR.md) e o guia completo, §15).

---

## Resolução de problemas

| Sintoma | Causa e solução |
|---|---|
| `File google-services.json is missing` | Falta `apps/mobile/android/app/src/<ambiente>/google-services.json` do ambiente que estás a compilar. |
| `No matching client found for package name` | O `google-services.json` é de outro ambiente/pacote. Corre `npm run mobile -- firebase:verificar`. |
| `Unsupported class file major version` / `Path for java installation … does not contain a java executable` | Java errado. Define `JAVA_HOME` para o JDK **17** no terminal actual (Passo 2). |
| `Falha temporária na resolução de nome` | Sem internet ou DNS a meio do build. Verifica a rede e repete `./gradlew clean`. |
| O build `release` usa a chave de debug | Falta `keystore.properties` (ou as variáveis `DEEKO_*`). O APK instala, mas **não serve para a loja**. |
| Google Sign-In / SMS não funcionam só no APK de release | SHA-1/SHA-256 da chave de release não registados no Firebase (§1.4). |
| A app instala mas fecha ao abrir | Limpa e volta a compilar: `npm run mobile -- start -- --reset-cache`, `./gradlew clean`. Vê o log com `adb logcat`. |
| A Play Store recusa o AAB (versão repetida) | Sobe o `-PversionCode`. |

## Segurança

- **Nunca** versiones o `.jks`, o `keystore.properties` nem as palavras-passe.
- O ficheiro `apps/mobile/android/gradle.properties` do zip original continha linhas `MYAPP_UPLOAD_*` (com palavras-passe) e existia um
  `my-upload-key.keystore` em `apps/mobile/android/app/`. O `build.gradle` actual **não os usa**: apaga essas linhas e, se a chave
  chegou a ser partilhada, trata-a como comprometida e gera uma nova.
- Guarda uma cópia da keystore de release num segundo local seguro.
