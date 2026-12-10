# Deeko no iOS — sem Mac, com soluções gratuitas

> ⚠️ Nada disto foi compilado num Mac por quem o preparou (este ambiente não tem Xcode). Foi verificado estaticamente
> (plists, YAML, sintaxe de shell/Ruby). A **primeira build na nuvem pode falhar** por algum detalhe; os erros aparecem no log e
> a secção 6 diz como agir.

## 1. O que o projecto já tinha e o que foi alterado

O código JavaScript já tratava o iOS (login Apple, permissões, teclado, partilha, GPS). Faltavam pormenores nativos e, sobretudo,
**um caminho para compilar sem Mac**. Alterações:

| Ficheiro | Alteração |
|---|---|
| `ios/scripts/configurar-firebase.sh` | **Bug corrigido:** apagava o esquema `deeko://` do Info.plist (o botão «Abrir na app» e os convites nunca abririam no iOS). Agora mantém-no e avisa se o `BUNDLE_ID` do plist do Firebase não coincide com o da app. |
| `ios/deeko/AppDelegate.mm` | Regresso do Google Sign-In (`GIDSignIn handleURL`) antes do `Linking` do RN. |
| `ios/deeko/Info.plist` | `ITSAppUsesNonExemptEncryption=false` (TestFlight sem a pergunta de criptografia) e `NSLocalNetworkUsageDescription` (iOS 14+, ligar ao Metro/emuladores numa build de desenvolvimento). |
| `ios/Podfile` | Pods com iOS < 13.4 sobem para 13.4; `fmt` em C++17 (Xcode 16.3+ não compila o `fmt` do RN 0.74 em C++20). |
| `Gemfile` | `concurrent-ruby < 1.3.4`, `xcodeproj < 1.26.0` e gems de Ruby 3.4 (correcções oficiais do template do RN para o CocoaPods 1.14). |
| `ios/deeko.xcodeproj` | Bundle ID e entitlements passam a ser sobreponíveis (`DEEKO_BUNDLE_ID`, `DEEKO_ENTITLEMENTS`, valores por omissão iguais aos de antes); app **só iPhone** (`TARGETED_DEVICE_FAMILY=1`, o layout para iPad nunca foi testado — apaga essa linha para voltar ao universal). |
| `ios/deeko/deekoSideload.entitlements` | **Novo.** Entitlements vazios para Apple ID gratuito (ver §4). |
| `apps/mobile/scripts/ios-build-sem-assinatura.sh` | **Novo.** Compila `.ipa` sem assinatura ou `.zip` de simulador. |
| `.github/workflows/ios-build.yml`, `codemagic.yaml` | **Novos.** Chamam o script num Mac da nuvem. |

## 2. Passo 0 — Firebase para iOS (5 min)

O `ios/Firebase/dev/GoogleService-Info.plist` já existe (bundle `com.deeko`, projecto `deeko-dev`). Para `staging`/`prod`,
descarrega o plist de cada projecto e grava-o em `ios/Firebase/<ambiente>/GoogleService-Info.plist` (há `.example`).

Se mais tarde precisares de **outro bundle ID** (ver §4), consola Firebase → Definições do projecto → *Adicionar app* → iOS → esse
bundle → descarrega o plist novo e substitui o do ambiente.

Login Google: o `REVERSED_CLIENT_ID` do plist é usado automaticamente (o script de build trata do URL scheme).

## 3. Compilar sem Mac (grátis)

**Opção A — Codemagic (recomendada para repositório privado): 500 min/mês de Mac M2 grátis.**
1. Põe o projecto num repositório Git (GitHub/GitLab/Bitbucket) e liga-o em codemagic.io (conta pessoal).
2. Escolhe o workflow `ios-dispositivo` e *Start new build*. Demora ~15–30 min.
3. Descarrega o `Deeko-dev-sem-assinatura.ipa` nos *Artifacts* (ficam 30 dias).

**Opção B — GitHub Actions:** separador *Actions → iOS build → Run workflow* (ambiente, destino, bundle ID). Grátis em repositório
público; em privado os minutos de macOS contam 10× (~200 min/mês grátis ≈ 6 builds). O `.ipa` fica em *Artifacts*.

Notas: o plist do Firebase vai no repositório (não é segredo; está no `.gitignore` do projecto como versionável). Na Actions podes
alternativamente guardá-lo em base64 no segredo `GOOGLE_SERVICE_INFO_PLIST_B64`.
A build é **Release** (JavaScript embebido, não precisa de Metro). Por isso o modo `emuladores` do `dev` **não funciona**: em Release
a app cai para `spark` (Firebase real, plano gratuito, sem Cloud Functions) — comportamento definido em `src/config/firebase.js`.

## 4. Instalar num iPhone real (grátis, a partir de Windows)

Precisas de: o `.ipa` da §3, um **Apple ID gratuito** (cria um só para testes), cabo USB.

1. Windows: instala **iTunes e iCloud descarregados do site da Apple** (não da Microsoft Store) e **Sideloadly** (sideloadly.io).
   Alternativa: AltStore (AltServer) ou SideStore — mesma ideia.
2. iPhone (iOS 16+): *Definições → Privacidade e segurança → Modo de programador* → activar e reiniciar.
3. Liga o iPhone, abre o Sideloadly, arrasta o `.ipa`, mete o Apple ID e clica *Start*.
4. iPhone: *Definições → Geral → Gestão de VPN e dispositivos* → confiar no teu Apple ID. Abre a Deeko.

Limites do Apple ID gratuito (regras da Apple): a app **expira em 7 dias** (reinstalas), máx. 3 apps activas, ~10 App IDs por semana,
e **sem** Push, Sign in with Apple, App Attest e Universal Links. Por isso o build usa `deekoSideload.entitlements`:

| Funciona | Não funciona nesta build |
|---|---|
| Email/palavra-passe, Google, Firestore, GPS (incl. 2.º plano), câmara/galeria, partilha, `deeko://` | Notificações push, botão da Apple, links `https://…deeko.com/convite/…` a abrir a app, App Check real (App Attest) |

**Bundle ID:** se o Sideloadly recusar `com.deeko` (já registado por outra conta) ou o mudar sozinho, o Google Sign-In/SMS podem
falhar porque o bundle deixa de coincidir com o plist. Solução: escolhe um id teu (ex.: `com.deeko.dev`, o mesmo do Android dev),
regista-o no Firebase (§2), e compila de novo passando-o em `bundle_id` / `BUNDLE_ID`; no Sideloadly deixa o id inalterado.
Se o App Check estiver obrigatório na consola, desliga a imposição em *dev* ou usa o token de debug (`forcarDebug`).

## 5. Testar sem iPhone

Corre o workflow com destino `simulador` → `.zip` com o `.app`. Sobe-o a um simulador no browser, por ex. **Appetize.io** (tem
plano gratuito com minutos limitados — confirma as condições actuais). Serve para ver o interface; GPS/push reais não.
Testes de JavaScript (`npm test`) correm em qualquer sistema.

## 6. Se a build falhar

- *«Falta ios/Firebase/<amb>/GoogleService-Info.plist»* → coloca o ficheiro (§2).
- Erros de `fmt`/`consteval` ou C++ → Xcode demasiado recente; no Codemagic muda `xcode:` para 15.4 ou 16.2; na Actions o passo «Escolher Xcode» já prefere estas.
- `pod install` falha → copia-me o erro; costuma ser versão de Ruby/CocoaPods (Gemfile já fixa o essencial).
- Erro de assinatura no `xcodebuild` → confirma que o comando leva `CODE_SIGNING_ALLOWED=NO` (já está no script).
- A imagem `macos-14` da GitHub foi retirada em 2/11/2026; o workflow usa `macos-15`.

## 7. Quando tiveres Mac e/ou conta Apple Developer (99 USD/ano)

1. `cd apps/mobile && bundle install && cd ios && bundle exec pod install`, abre `ios/deeko.xcworkspace`, escolhe a tua *Team* e corre.
2. No App ID activa Push, Sign in with Apple, App Attest e Associated Domains (`docs/4. LOGIN_APPLE.md`, `docs/LINKS_PARTILHA.md`), carrega a chave APNs no Firebase e publica o `apple-app-site-association` nos domínios.
3. Builds normais usam `deeko.entitlements` (dev) / `deekoRelease.entitlements` (loja) — não passes `DEEKO_ENTITLEMENTS`.
4. Loja/TestFlight: a Apple exige o SDK de Xcode mais recente para novos envios. O RN 0.74 é antigo; se a Apple recusar o Xcode que a app suporta, será preciso **actualizar o React Native** (trabalho à parte).
5. iPhone por cabo: `npm run mobile -- start`, `npm run ios:dev -- --device`; em modo `emuladores` põe o IP do computador em `EMULADORES.HOST_PERSONALIZADO` (`src/config/firebase.js`).
