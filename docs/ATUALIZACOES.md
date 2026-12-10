# Atualizações, versões e permissões nativas

## Versões fixadas (e porquê)

| Pacote / ferramenta | Versão | Razão |
|---|---|---|
| `react-native` | **0.74.5** | Base do projecto. Xcode 15, iOS 13.4+. Android: `compileSdk 35`, `targetSdk 34`, `minSdk 23`, Build-Tools 35.0.0, NDK 27.2.12479018 (valores em `apps/mobile/android/build.gradle`; `android.suppressUnsupportedCompileSdk=35` em `gradle.properties`). |
| Node.js | **22** | `.nvmrc`; `engines >=22` na raiz; Functions com `"node": "22"`. |
| JDK | **17** (compilar o Android) · **21+** (emuladores do Firebase e `test:regras`) | O Gradle do RN 0.74 não funciona com o JDK 21 como Java de compilação; o `firebase-tools` 14 exige o 21+ nos emuladores. |
| `next` / `react` (back-office e site) | 15.5.28 / 19.1.10 | Export estático (`output: 'export'`). |
| `firebase` (JS, back-office) / `firebase-tools` (CLI) | 11.10.0 / ^14 | O CLI está em `firebase/node_modules` (usa `npx firebase-tools` ou `npm run firebase -- …`). |
| `@react-native-firebase/*` | **22.4.0** (todos iguais) | Última geração compatível com RN 0.74: Firebase iOS SDK 11, iOS 13, minSdk 21. As versões 23+ pedem iOS 15/Xcode 16; a 27 pede minSdk 24. |
| `@react-native-google-signin/google-signin` | **14.0.2** | Pod `GoogleSignIn ~> 7.1` (iOS 12+). As 15+/16 usam GoogleSignIn 8/9 (iOS mais recente). |
| Gradle / AGP | 8.6 / do plugin do RN | Vem do template do RN 0.74. |
| `@invertase/react-native-apple-authentication` | **2.5.1** | Sign in with Apple (iOS). Só depende de `React-Core` (compatível com a arquitectura antiga do RN 0.74). As 2.4.x/2.5.x diferem só em processo de release e numa opção de Android. |
| `react-native-bootsplash` | **6.3.12** | Splash nativo da geração do RN 0.74. A 7.x documenta a integração para RN ≥ 0.80 (AppDelegate Swift) e assume compileSdk 35 / minSdk 24: **não a instales** sem subir o React Native. |
| `prettier` | 3.x declarado, **ESLint com a regra `prettier/prettier` desligada** | `prettier 3` rebenta o `eslint-plugin-prettier` do RN 0.74. Adoptar o Prettier = `prettier 2.8.8` + um commit de reformatação à parte. |
| `com.google.gms:google-services` | 4.4.2 | |
| `firebase-crashlytics-gradle` | 3.0.2 | |
| Cloud Functions | Node **22**, `firebase-functions` ^6, `firebase-admin` ^13 | |

**Regra:** todos os `@react-native-firebase/*` têm de ter exactamente a mesma versão.

### Subir o React Native / Firebase

É um projecto à parte (não misturar com trabalho de produto): sobe o RN, depois o RNFB para a versão que o suporta,
recompila, e volta a validar `docs/VALIDACAO_FASE1.md`. Consulta as notas de versão do RNFB e do RN antes.

## Deep links (Fase 14)

Os links `https://<dominio>/convite/<CODIGO>` e `https://<dominio>/p/<ID>` abrem a app (Universal Links / App Links) e `deeko://…` funciona
como alternativa. Configuração nativa: [`LINKS_PARTILHA.md`](./LINKS_PARTILHA.md).

| Onde | O quê |
|---|---|
| `AndroidManifest.xml` | 2 `intent-filter` na `MainActivity`: https com `autoVerify` (anfitrião `${linksHost}`, prefixos `/convite/` e `/p/`) e o esquema `deeko`. |
| `apps/mobile/android/app/build.gradle` | `manifestPlaceholders = [linksHost: …]` em cada flavor (`dev.deeko.com`, `staging.deeko.com`, `deeko.com`). |
| `apps/mobile/ios/deeko/*.entitlements` | `com.apple.developer.associated-domains` (`applinks:…`): Debug dev+staging, Release prod+staging. |
| `apps/mobile/ios/deeko/Info.plist` | `CFBundleURLTypes` com o esquema `deeko`. |
| `apps/mobile/ios/deeko/AppDelegate.mm` | `RCTLinkingManager` (`openURL` e `continueUserActivity`) para o `Linking` do React Native receber os links. |

## Permissões nativas (o que a app pede e porquê)

### Android (`apps/mobile/android/app/src/main/AndroidManifest.xml`)

| Permissão | Para quê |
|---|---|
| `INTERNET` | Tudo (Firebase, mapas). |
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | Gravar o percurso. |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `WAKE_LOCK` | Continuar a gravar em segundo plano (serviço do tipo localização, obrigatório no Android 14+). |
| `POST_NOTIFICATIONS` | Notificação da actividade em curso (Android 13+) e as notificações push (Fase 8). |
| `WRITE_EXTERNAL_STORAGE` (até Android 9) | Guardar a imagem de resumo da actividade na galeria. |

Escolher fotos/vídeos (`react-native-image-picker`) usa o selector do sistema e a câmara abre por *intent*: **não** declares
`CAMERA` no manifest (se a declarares, passas a ter de a pedir em runtime).

### iOS (`apps/mobile/ios/deeko/Info.plist`)

`NSLocationWhenInUse…`, `NSLocationAlwaysAndWhenInUse…`, `NSLocationAlways…` (percurso) · `NSPhotoLibraryUsage…` e
`NSPhotoLibraryAddUsage…` (escolher e guardar imagens) · `NSCameraUsage…` e `NSMicrophoneUsage…` (foto e **vídeo**) ·
`UIBackgroundModes`: `location`, `remote-notification` · `UIAppFonts` (ícones Feather e MaterialCommunityIcons).
As descrições estão em português e **são o texto que a App Store revê**: mantém-nas verdadeiras e específicas.

## Registo de alterações

### Fase 4 — Pontos, níveis e anti-fraude no servidor
- **Quem credita pontos é o servidor.** Cloud Functions `aoCriarActividade` (valida o percurso bruto e credita), `aoActualizarActividade` (estorna ao eliminar), `varrerActividades` (rede de segurança, 10 em 10 min), `aoEliminarUtilizador`, e callables de administrador `reavaliarActividade` e `auditarSaldoUtilizador`. Código em `firebase/functions/pontuacao/`.
- **Livro de pontos** imutável (`utilizadores/{uid}/transaccoes`) e saldo/km/contadores só escritos pelas Functions, numa transacção; idempotente (a mesma actividade, mesmo reenviada 5 vezes ou em simultâneo, paga uma só).
- **Níveis por quilómetros** (`distanciaTotalKm`), não por pontos: gastar pontos não faz descer. Limiares em `utils/niveis.js`.
- **Regras de pontuação em `configuracao/regrasPontuacao`**, com tectos anti-abuso; `firebase/functions/scripts/semearRegrasPontuacao.js`.
- **App:** removida a sobreposição local de pontos; “pontos estimados · a validar”; Carteira/Histórico/Níveis a lerem do servidor; sequência de dias calculada pelo servidor.
- **Regras do Firestore:** `transaccoes` e `diasActivos` só de leitura; `configuracao/regrasPontuacao` só admin; `distanciaTotalKm` no registo. ⚠️ **Publicar regras e índices em cada ambiente** (há um índice novo) e **fazer deploy das Functions**.
- **Correcções ao plano:** ver tabela na Fase 4 do roadmap (bónus fixo nunca somado, patrocínio decidido pelo telemóvel, bónus de sequência repetível, pagamento sem tecto, duplicadas offline, etc.).
- ⚠️ Os pontos que as contas de teste tinham **no telemóvel** perdem-se (decisão: pré-lançamento).

### Login com a Apple
- **iOS:** botão nativo no Login e no Registo; conta nova → "completar registo" com o nome da Apple (que só chega na 1.ª autorização);
  revogação pelo utilizador termina a sessão; eliminar conta revoga o token da Apple (exigência da App Store). Entitlement `com.apple.developer.applesignin`.
- **Regras do Firestore:** `metodoRegisto` aceita `apple` (⚠️ publicar em cada ambiente).
- **Correcção no contexto:** `aguardarDecisao` ficava pendurado até 10 s se a sessão terminasse antes de a espera ser registada.
- **API clássica do RNFB** só para `revokeToken` (a modular `revokeAccessToken` do RNFB 22.4.0 só funciona na web).
- Instruções completas: [`LOGIN_APPLE.md`](./4.%20LOGIN_APPLE.md).

### Fase 1 — Plataforma Firebase operacional
- **Nativo:** geradas as pastas `apps/mobile/android/` e `apps/mobile/ios/` (template RN 0.74.5) e configuradas: Firebase, Crashlytics, Google Sign-In,
  permissões, serviço em primeiro plano, ícones, entitlements (Push, App Attest), Run Scripts do iOS.
- **Ambientes:** 3 projectos Firebase (`dev`, `staging`, `prod`) — flavors Android (`com.deeko.dev`, `.staging`, `com.deeko`) e
  `DEEKO_ENV` no iOS; `apps/mobile/src/config/ambientes.js`; `npm run mobile -- firebase:verificar`.
- **App Check** (Play Integrity / App Attest) + obrigatoriedade nas Functions por ambiente.
- **Telemetria:** Analytics + Crashlytics com lista branca de eventos, filtro de dados pessoais, opção em Definições e `ErroBoundary`.
- **Qualidade:** testes das regras do Firestore (emulador), das Functions (refactor com injecção de dependências), da plataforma e do verificador.
- **CI/CD:** GitHub Actions — CI, build Android, distribuição (App Distribution), verificação iOS, deploy das regras/Functions.
- **Marca e recursos nativos:** fontes **Manrope** ligadas (Android `assets/fonts`, iOS `UIAppFonts` + Resources), **ícones** de lançamento gerados do `icone-app.png` (`apps/mobile/scripts/gerar-icones.py`), **splash nativo** (`react-native-bootsplash`, logótipo de 180 dp) escondido pelo `EcraAbertura`.
- **Correcções feitas durante a implementação (para não se repetirem):** `flavorDimensions` tem de estar em `android {}`, não em `defaultConfig`; o grupo `deeko` do Xcode não tem `path`, por isso as referências levam `deeko/…`; ferramentas que editam o `project.pbxproj` (react-native-asset, bootsplash `generate`) escrevem `fileEncoding = undefined`, que o Xcode não aceita — `apps/mobile/__tests__/nativo.test.js` detecta-o.
- **Lint:** `.eslintrc.js` com *overrides* para testes/Node e a regra `prettier/prettier` desligada (ver tabela de versões). `npm run lint` passa com 0 erros (restam avisos de estilo do código existente).
- **Documentação recuperada:** este conjunto de ficheiros em `docs/`.

### Autenticação e registo
- Registo e login com Firebase (email, Google, SMS, email por código), perfil no Firestore, NIF único, eliminação de conta.
