# 📑 Manual Técnico: Como Gerar o APK de Instalação (Release) no Android

**Framework:** React Native (CLI Pura — Sem Expo)  
**Versão de Referência:** 0.74+ | **Ambiente:** Ubuntu Linux

Este documento serve como um guia definitivo passo a passo. Sempre que precisar de gerar uma nova versão do seu aplicativo para partilhar com os seus testadores ou clientes, basta seguir as instruções abaixo.

---

## 🏗️ Parte 1: Configuração Única (Já Realizada)

_Nota: Se já configurou as chaves e os ficheiros do Android no seu computador, não precisa de repetir esta Parte 1 para as próximas versões. Salte diretamente para a **Parte 2**._

1. **Gerar a Chave Digital (`.keystore`):**
   Executado uma única vez na raiz do projeto para criar a identidade do programador:
   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore my-upload-key.keystore -alias my-key-alias -keyalg RSA -keysize 2048 -validity 10000
   ```
2. **Mover para a Pasta Nativa:**
   ```bash
   mv my-upload-key.keystore apps/mobile/android/app/
   ```
3. **Mapear as Credenciais no `apps/mobile/android/gradle.properties`:**
   ```properties
   MYAPP_UPLOAD_STORE_FILE=my-upload-key.keystore
   MYAPP_UPLOAD_KEY_ALIAS=my-key-alias
   MYAPP_UPLOAD_STORE_PASSWORD=SUA_SENHA_AQUI
   MYAPP_UPLOAD_KEY_PASSWORD=SUA_SENHA_AQUI
   ```

---

## 🚀 Parte 2: O Processo Padrão (Para Cada Nova Versão)

Sempre que fizer alterações no código JavaScript/TypeScript, adicionar imagens, mudar ícones ou instalar pacotes e quiser gerar um novo ficheiro de instalação, execute estes **4 passos obrigatórios**:

### Passo 1: Atualizar o Número da Versão (Se necessário)

Antes de compilar, é uma boa prática mudar o número da versão para que os testadores saibam que estão a instalar a atualização mais recente.

1. Abra o ficheiro **`apps/mobile/android/app/build.gradle`**.
2. Procure pelo bloco `defaultConfig` e localize estas duas linhas:
   - **`versionCode`**: Deve ser sempre um número inteiro (Ex: `1`, `2`, `3`). Aumente +1 a cada nova compilação.
   - **`versionName`**: É o nome visível da versão (Ex: `"1.0.0"`, `"1.0.1"`, `"1.1.0"`).

### Passo 2: Garantir o Ambiente Java Correto no Terminal

Como o Ubuntu pode alternar os caminhos do compilador em novas sessões do terminal, execute sempre este comando para trancar o Java 17 antes de iniciar:

```bash
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
```

### Passo 3: Limpeza Profunda do Cache (Evita Erros e Conflitos)

Ficheiros temporários de compilações antigas costumam corromper o novo APK. Entre na pasta nativa e limpe tudo:

```bash
cd android && ./gradlew clean
```

### Passo 4: Compilar o APK Final 🎉

Agora, ordene ao motor do Android que junte todo o JavaScript empacotado com o código nativo num único ficheiro de produção:

```bash
./gradlew assembleRelease
```

_Aguarde alguns minutos até o terminal exibir a mensagem a verde: **`BUILD SUCCESSFUL`**._

---

## 📁 Onde Encontrar o Ficheiro para Partilhar?

Assim que a compilação terminar com sucesso, o seu instalador estará pronto. Partindo da raiz do seu projeto, o caminho exato é:

```text
apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

### 📲 Como enviar aos testadores:

1. Copie o ficheiro **`app-release.apk`**.
2. Envie-o diretamente via **WhatsApp**, **Telegram**, **E-mail** ou faça o upload para o **Google Drive / Dropbox**.
3. Quando o testador descarregar o ficheiro no telemóvel Android, basta clicar nele. O sistema do telemóvel irá alertar que o app vem de uma "fonte desconhecida" (o que é normal para apps fora da Play Store). Basta permitirem a instalação e o app abrirá perfeitamente.

---

## 🔍 Resolução de Problemas Frequentes (Cheat Sheet)

- **Erro: `Falha temporária na resolução de nome`**
  - _Causa:_ O computador ficou sem internet ou o DNS falhou a meio do build enquanto descarregava as dependências do Maven.
  - _Solução:_ Verifique a rede e corra `./gradlew clean` antes de tentar novamente.
- **Erro: `Path for java installation ... does not contain a java executable`**
  - _Causa:_ O Gradle tentou usar uma versão antiga ou inexistente do Java no Ubuntu.
  - _Solução:_ Certifique-se de que correu o comando `export JAVA_HOME=...` do _Passo 2_ na aba atual do terminal.
- **O app instalou mas fecha sozinho imediatamente (Crash na abertura)**
  - _Causa:_ Esquecimento de atualizar o pacote JavaScript (Bundle) ou permissões conflitantes no `AndroidManifest.xml`.
  - _Solução:_ Execute `npx react-native start --reset-cache` numa aba, faça o `./gradlew clean` e gere o APK novamente mantendo a internet ativa para validar as assinaturas dos pacotes.
