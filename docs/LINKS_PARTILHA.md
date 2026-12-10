# Links de partilha, convites e pré-visualização (Fase 14)

O Firebase Dynamic Links foi descontinuado (D10), por isso os links são **próprios**: um domínio por ambiente servido pelo **Firebase Hosting**, que
(1) prova ao iOS e ao Android que o domínio pertence à app (Universal Links / App Links) e (2) mostra, a quem não tem a app, uma página com a
**pré-visualização Open Graph** (o cartão que o WhatsApp, o iMessage, o Facebook ou o Telegram mostram ao colar o link).

```
https://deeko.com/convite/DEEKO-8F3K2A      convite com código            -> app: «Convidar amigos» / registo com o código preenchido
https://deeko.com/p/<id>                  publicação ou actividade pública -> app: ecrã da publicação
deeko://convite/8F3K2A · deeko://p/<id>  esquema próprio (botão «Abrir na app» da página)
```

## 1. Como funciona

| Peça | Onde |
|---|---|
| Site estático: o **site público** (`apps/landing`, ADR 0004) + `.well-known/*` e `og-padrao.png`, cuja fonte é `firebase/hosting-partilha/` (copiados para o site em cada build) |
| Hosting + reescritas `/convite/**` e `/p/**` → Function | `firebase.json` (target `partilha`) |
| Function HTTP pública `paginaPartilha` (HTML + metadados) | `firebase/functions/partilha/` |
| Domínio e links das lojas | `firebase/functions/.env.<ambiente>` (`DOMINIO_PARTILHA`, `LINK_PLAY_STORE`, `LINK_APP_STORE`) |
| Domínio na app | `dominioLinks` em `apps/mobile/src/config/ambientes.js` |
| Android: App Links + esquema | `AndroidManifest.xml` + `manifestPlaceholders` por flavor |
| iOS: Universal Links + esquema | `*.entitlements` (`applinks:`), `Info.plist`, `AppDelegate.mm` |
| Receber o link na app | `apps/mobile/src/utils/ligacoes.js` (interpreta) · `apps/mobile/src/services/ligacoes.js` (navega) · `NavegadorRaiz` |

**Privacidade da pré-visualização.** Só mostra o que é público: uma publicação com visibilidade `PUBLICA`, estado `ACTIVA`, autor não suspenso e com
perfil público. Qualquer outro caso (amigos, em revisão, removida, autor suspenso ou privado, id inexistente) devolve o **mesmo cartão genérico**
da Deeko, para a resposta não revelar se a publicação existe. O convite mostra só o **1.º nome** de quem convida, e só se o perfil dele for público.
A resposta fica na CDN até 5 minutos (`s-maxage=300`): uma publicação tornada privada deixa de aparecer na pré-visualização nesse prazo.

**Sem deep link diferido.** Se a app não estava instalada, o código **não sobrevive** à instalação. A página mostra o código com «Copiar código»
(e a ligação da Play Store leva `referrer=convite=<codigo>`), e o registo tem um passo opcional com «Colar da área de transferência». Ler o
*Install Referrer* do Google Play (ou usar um serviço de atribuição) é um melhoramento possível; exige uma dependência nativa e não foi feito.

## 2. Configurar (por ambiente)

1. **Site do Hosting.** O site por omissão do projecto (`<projecto>.web.app`) fica para o **back-office**; este usa um **site extra**. Crias um por ambiente (consola do Firebase → Hosting → *Adicionar outro site*,
   ou `npx firebase-tools hosting:sites:create deeko-partilha-prod --project <alias>`, a partir de `firebase/`), ligas o domínio (`deeko.com`,
   `staging.deeko.com`, `dev.deeko.com`) e aplicas o alvo (grava em `firebase/.firebaserc`: faz commit):
   ```
   firebase target:apply hosting partilha <id-do-site> --project <alias>
   npm run firebase -- deploy:partilha:<ambiente>      # constrói apps/landing e publica hosting:partilha + functions:paginaPartilha
   ```
2. **`firebase/functions/.env.<ambiente>`:** `DOMINIO_PARTILHA=<dominio>` (tem de ser o mesmo de `apps/mobile/src/config/ambientes.js` → `dominioLinks`), `LINK_PLAY_STORE`,
   `LINK_APP_STORE` (em branco = o botão não aparece).
3. **Android — `firebase/hosting-partilha/.well-known/assetlinks.json`:** substitui os 3 `COLOCA:AQUI…` pelo **SHA-256** do certificado de cada pacote
   (`com.deeko` = a chave de assinatura da Play App Signing; `.staging` e `.dev` = as que usas nesses builds). Sem isto o Android não verifica o
   domínio e o link abre no navegador. Verifica com `adb shell pm get-app-links com.deeko` e a ferramenta *Digital Asset Links* da Google.
4. **iOS — `firebase/hosting-partilha/.well-known/apple-app-site-association`:** substitui `COLOCA_AQUI_O_TEAM_ID` pelo **Team ID** da Apple. Liga a capability
   **Associated Domains** ao App ID (`com.deeko`) no portal da Apple e regenera os perfis de provisionamento. O ficheiro **não** tem extensão e é
   servido como `application/json` (`firebase.json` já o garante).
5. **`.well-known` no Hosting:** o `firebase.json` não ignora ficheiros com ponto (a omissão do Firebase ignoraria a pasta `.well-known`).

## 3. Verificar

- `curl -I https://<dominio>/.well-known/apple-app-site-association` → `200`, `content-type: application/json`, sem redirecções.
- `curl https://<dominio>/convite/DEEKO-XXXXXX` com um código real → HTML com `og:title` «<Nome> convida-te para a Deeko».
- `curl https://<dominio>/p/<id-de-uma-publicacao-para-amigos>` → o cartão genérico («Deeko»), **igual** ao de `/p/id-que-nao-existe`.
- Colar o link no WhatsApp/Telegram: aparece o cartão (a imagem das publicações é a 1.ª imagem `https` da própria publicação; senão `og-padrao.png`).
- Com a app instalada, tocar num link no Notas/Mensagens abre **directamente a app** (iOS: pressão longa → «Abrir»; se abrir sempre o Safari, o ficheiro AASA ou o Team ID estão errados).
