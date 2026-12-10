# Renomeação RZN App → Deeko

Resumo do que mudou e do que **tens de fazer fora do código**.

## O que mudou no código
| Antes | Depois |
|---|---|
| Nome visível «RZN App», «RZN», «RZN Dev/Staging» | «Deeko», «Deeko Dev», «Deeko Staging» |
| `rznapp` (npm, módulo RN, Gradle, Xcode, Podfile, esquema, `AppRegistry`) | `deeko` |
| Android `com.rznapp` (+ `.dev` / `.staging`), pasta `java/com/rznapp` | `com.deeko`, `java/com/deeko` |
| iOS `rznapp.xcodeproj`, `rznapp/`, `rznappTests/`, entitlements, scheme | `deeko.*` |
| Esquema de deep link `rznapp://` | `deeko://` |
| Domínios `rznapp.com`, `dev.`/`staging.` | `deeko.com`, `dev.deeko.com`, `staging.deeko.com` |
| Chaves AsyncStorage `@rznapp/...` | `@deeko/...` |
| Variáveis `RZN_ENV`, `RZN_STORE_*`, `RZN_KEY_*`, `NEXT_PUBLIC_RZN_AMBIENTE` | `DEEKO_*` |
| Prefixo dos códigos `RZN-XXXXXX` (convites, resgates, transferências, balcão) | `DEEKO-XXXXXX` (ajustados `maxLength`, `slice` e validações) |
| Logos `logo-rzn-app-*.png` | `logo-deeko-app-preto/branco.png` com a **arte nova** (SVG oficiais em `design/marca/`) |
| `package.json` das 3 partes: `rznapp`, `rznapp-backoffice`, `rznapp-functions` | `deeko`, `deeko-backoffice`, `deeko-functions` |

## Firebase e sal dos códigos (também renomeados)
- `apps/mobile/android/app/google-services.json` e `apps/mobile/ios/deeko/GoogleService-Info.plist` já **não contêm** o projecto antigo `rznapp` (nem as suas chaves/IDs): são **ficheiros modelo** com marcadores `COLOCA-AQUI-O-ID-DO-PROJECTO-DEV` / `SUBSTITUIR-...`. Têm de ser substituídos pelos ficheiros descarregados do novo projecto Firebase (ver abaixo). Até lá a app compila, mas não liga ao Firebase.
- O sal das transferências passou de `rzn-transferencia:` para `deeko-transferencia:` em `firebase/functions/pagamentos/modelo.js`. Os códigos `DEEKO-XXXXXX` derivados de um mesmo id **são diferentes dos gerados antes**: como o Firebase vai ser recriado de raiz (sem pagamentos antigos), não há impacto; se algum dia migrares dados, não reutilizes referências de transferência antigas.
- Já não resta nenhuma referência a `rzn`/`rznapp` no código, configuração nativa ou ficheiros de ambiente (as únicas menções são históricas, neste ficheiro).

## A fazer fora do código
1. **Firebase (novo projecto de raiz):** criar os projectos `deeko-dev`, `deeko-staging`, `deeko-prod` (ou os IDs que a consola aceitar), registar as apps Android/iOS com `com.deeko` (+ `.dev`/`.staging`) e:
   - substituir `apps/mobile/android/app/google-services.json` e `apps/mobile/ios/deeko/GoogleService-Info.plist` (modelos) e colocar os de cada ambiente em `apps/mobile/android/app/src/<ambiente>/google-services.json` e `apps/mobile/ios/Firebase/<ambiente>/GoogleService-Info.plist` (há `.example` em cada pasta);
   - preencher `projectId` e `googleWebClientId` em `apps/mobile/src/config/ambientes.js` e os 3 IDs em `firebase/.firebaserc`;
   - o `REVERSED_CLIENT_ID` (URL scheme do login Google) e o *Encoded App ID* (SMS) **não se copiam à mão**: o *Run Script* `apps/mobile/ios/scripts/configurar-firebase.sh` escreve-os no `Info.plist` a partir do `GoogleService-Info.plist` do ambiente;
   - registar as impressões digitais SHA-1/SHA-256 da app Android no novo projecto;
   - voltar a fazer deploy de regras, índices e functions (`firebase deploy`) e voltar a configurar Auth, App Check e segredos de CI (`GOOGLE_SERVICES_JSON`, `GOOGLE_SERVICE_INFO_PLIST`).
2. **Domínio:** registar/ligar `deeko.com` (ou ajustar `apps/mobile/src/config/ambientes.js`, `apps/mobile/android/app/build.gradle`, entitlements, `DOMINIO_PARTILHA` das functions) e preencher o Team ID em `firebase/hosting-partilha/.well-known/apple-app-site-association` e o SHA-256 em `assetlinks.json`.
3. **Variáveis de ambiente / CI:** renomear `RZN_*` → `DEEKO_*`; `EMAIL_REMETENTE` e `PAGAMENTOS_TITULAR` nas functions.
4. **Lojas:** o novo `applicationId`/Bundle ID conta como uma app nova.
5. **Logótipo, ícones e splash:** já gerados (ver `docs/IDENTIDADE_VISUAL.md`). Se alterares os SVG, volta a correr `scripts/gerar-identidade.py` e `apps/mobile/scripts/gerar-icones.py`.
6. **Dados locais:** como as chaves AsyncStorage mudaram, dados locais antigos (`@rznapp/*`) não são lidos; só afecta instalações de desenvolvimento.

---
## Identidade visual (vermelho)
Ver `docs/IDENTIDADE_VISUAL.md`: paleta nova em `packages/marca/marca.json` (vermelho #FF073A + preto #191919), logos/ícones/ilustrações/splash gerados a partir dos SVG em `design/marca/`, back-office, Functions (notificações e página de partilha) e `colors.xml` alinhados.
