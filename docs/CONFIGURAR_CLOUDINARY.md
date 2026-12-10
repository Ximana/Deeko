# Configurar o Cloudinary (ficheiros multimédia)

O Deeko guarda **todas** as imagens, vídeos e comprovativos no **Cloudinary** (já não no Firebase Storage).

## Como funciona

A app **nunca** tem o segredo do Cloudinary. Cada envio faz 3 passos:

1. **`assinarUploadMidia`** (Cloud Function): o servidor confere se aquele utilizador pode enviar aquele ficheiro (as regras que estavam em `storage.rules`) e devolve uma assinatura de uso único para **um** `public_id`, sem substituir ficheiros e só com os formatos permitidos.
2. A app envia o ficheiro **directamente** ao Cloudinary (os vídeos não passam pelas Functions).
3. **`confirmarUploadMidia`** (Cloud Function): o servidor pergunta ao Cloudinary o tamanho e o formato reais. Se passarem os limites, apaga o ficheiro e recusa. Devolve o URL e o caminho canónicos, que são os que ficam no Firestore.

Remoção: **`apagarMidia`** (mesmas permissões do envio). Os comprovativos nunca se apagam a partir da app.

| Tipo | Caminho | Quem envia | Limite | Entrega |
|---|---|---|---|---|
| `AVATAR` | `avatares/{uid}/avatar_<ts>.jpg` | o dono | 2 MB | pública |
| `PUBLICACAO` | `publicacoes/{pubId}/{foto\|video}_x.ext` | o autor (`pubId` começa por `uid-`) | foto 5 MB · vídeo 50 MB | pública |
| `MATANGA_CAPA` | `matangas/{id}/capa_<ts>.jpg` | dono/admin da Matanga (ou o criador, antes de existir) | 3 MB | pública |
| `EVENTO_BANNER` | `eventos/{id}/banner_<ts>.jpg` | o organizador | 3 MB | pública |
| `COMPROVATIVO` | `comprovativos/{pagamentoId}/comprovativo_<ts>.ext` | o pagador (transferência por pagar) | 5 MB | **privada** (`authenticated`); a equipa vê por URL temporário de 5 min (`adminComprovativoUrl`, auditado) |

> O Cloudinary não permite limitar o tamanho de um envio assinado. Por isso os limites são conferidos **depois** do envio (passo 3), que apaga o que os ultrapassa. Os limites do próprio plano do Cloudinary (imagem 10 MB, vídeo 100 MB no plano gratuito) são a rede de segurança.

## 1. Criar os ambientes no Cloudinary

Um **product environment** por ambiente (`dev`, `staging`, `prod`), cada um com o seu *cloud name* e as suas chaves (Console → Settings → API Keys). Assim os ficheiros de dev nunca se misturam com os de produção.

Em *Settings → Security*, confirma:

- **Restricted media types:** deixa o **PDF** permitido para entrega se quiseres comprovativos em PDF (os comprovativos são lidos por URL de download assinado, mas convém testar com um PDF real).
- Não actives *Strict transformations* sem antes dares uma olhada em `urlOptimizado` (`f_auto,q_auto,w_*`) em `apps/mobile/src/services/firebase/midia.js`, que usa transformações no URL.

## 2. Configurar as Functions (por ambiente)

```bash
# 1) variáveis (não secretas): functions/.env.<ambiente>
CLOUDINARY_CLOUD_NAME=o-teu-cloud-name
CLOUDINARY_API_KEY=123456789012345

# 2) segredo (Secret Manager):
firebase functions:secrets:set CLOUDINARY_API_SECRET --project dev      # repete para staging e prod
```

Nos emuladores: `functions/.env.local` com as duas variáveis e `functions/.secret.local` com `CLOUDINARY_API_SECRET=...`.

Depois publica as Functions: `npm run deploy:funcoes:dev` (em `firebase/`).

> Todas as Functions que falam com o Cloudinary declaram o segredo (`comCloudinary` em `functions/index.js`): as 3 chamadas novas, os pagamentos (comprovativos), a eliminação de Matangas e de contas e a limpeza de publicações. Se criares uma Function nova que apague ficheiros, usa `comCloudinary(...)` também.

## 3. App

Não há nada a configurar na app: **não tem chaves do Cloudinary**. Foi removida a dependência `@react-native-firebase/storage` (corre `npm install --legacy-peer-deps` em `apps/mobile` e, no iOS, `pod install`). Faz um *rebuild* nativo.

## 4. Migrar os ficheiros que já estão no Firebase Storage

Só é preciso se já tens fotos/publicações/comprovativos reais:

```bash
cd firebase/functions
export GOOGLE_CLOUD_PROJECT=<id> GOOGLE_APPLICATION_CREDENTIALS=chave.json
export CLOUDINARY_CLOUD_NAME=... CLOUDINARY_API_KEY=... CLOUDINARY_API_SECRET=...
export FIREBASE_STORAGE_BUCKET=<id>.firebasestorage.app
node scripts/migrarStorageParaCloudinary.js            # ensaio (não escreve nada)
node scripts/migrarStorageParaCloudinary.js --aplicar
```

Copia os ficheiros, actualiza `avatarUrl`, `midia[]`, `capaUrl`, `bannerUrl` e `comprovativo.caminho`, e **não apaga** nada do Storage (apaga-o à mão depois de confirmares). Corre primeiro em `dev`.

## 5. Entregar imagens mais leves (dados móveis)

`urlOptimizado(url, { largura })` (em `midia.js`) devolve o URL com `f_auto,q_auto` e largura máxima opcional, só para **mostrar**. No Firestore guarda-se sempre o URL canónico.

## Segurança: o que mudou face ao Storage

- O que o `storage.rules` impunha (dono, nomes, tipos, tamanhos, "só se cria") está agora em `firebase/functions/cloudinary/` e é **testado** (`functions/test/cloudinary.test.js`).
- As Functions só aceitam como `midia`/`capaUrl`/`bannerUrl` URLs do Cloudinary **deste projecto** que apontem exactamente para o ficheiro certo (sem transformações nem outros hosts).
- Um envio assinado só pode criar **aquele** ficheiro; se nunca for confirmado, fica órfão. Dá-lhe uma olhada de vez em quando na consola do Cloudinary (pastas `avatares/`, `publicacoes/`...).
