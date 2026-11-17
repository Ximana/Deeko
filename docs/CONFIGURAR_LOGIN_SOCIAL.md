# Login social (Google + Apple)

## Estado actual

Os ecrãs de login e registo (`EcraLogin.js`, `EcraRegisto.js`) têm botões
para **Google** e **Apple**. Tal como acontecia antes com o Facebook,
estes botões ainda **não estão ligados a nenhum SDK nativo** — ao tocar,
mostram um aviso "Em breve". Isto é intencional nesta fase: ligar OAuth a
sério exige contas de programador (Google Cloud, Apple Developer),
credenciais, e pastas nativas `apps/mobile/android/`/`apps/mobile/ios/` que este projecto ainda
não tem (ver `CONFIGURAR_MAPS.md`, secção 1).

O que já existe, pronto a usar quando ligares os SDKs:

- **UI**: botões de Google e Apple em `EcraLogin.js` e `EcraRegisto.js`.
  O botão da Apple só aparece em **iOS** (`Platform.OS === 'ios'`) — ver
  nota mais abaixo sobre porquê.
- **Contrato da API**: `apps/mobile/src/services/api/autenticacao.api.js` já expõe
  `loginGoogle` (`POST /auth/google`) e `loginApple` (`POST /auth/apple`).
  Falta só chamá-los com o token que cada SDK devolve, em vez do aviso
  "Em breve".
- **Ícone da Apple**: como o Feather (conjunto de ícones por omissão da
  app, ver `apps/mobile/src/components/Icone.js`) não tem o logótipo da Apple, o
  componente `Icone` passou a aceitar um `set` alternativo
  (`<Icone name="apple" set="materialCommunity" />`) que usa o
  MaterialCommunityIcons — já incluído no mesmo pacote
  `react-native-vector-icons` que a app já usa, sem dependência nova.

## Porque é que o Facebook saiu

Substituído por Apple a pedido: a app passa a oferecer **Google + Apple**,
sem Facebook. Isto também evita uma exigência da App Store: se uma app
oferece login de terceiros (Google, Facebook, etc.), a Apple obriga a
também oferecer "Sign in with Apple" — com Facebook fora, essa obrigação
deixa de se aplicar, mas de qualquer forma já é isso que está a ser
pedido.

## Para ligar o Google a sério

1. Instalar `@react-native-google-signin/google-signin`.
2. Criar um projecto/credenciais OAuth na
   [Google Cloud Console](https://console.cloud.google.com/) — precisas
   de um **Web Client ID** (usado em ambas as plataformas para obter o
   `idToken`) e, para Android, do SHA-1 de assinatura da app registado
   nas credenciais.
3. **Android**: colocar o `google-services.json` gerado em
   `apps/mobile/android/app/`. **iOS**: colocar o `GoogleService-Info.plist` gerado em
   `apps/mobile/ios/Deeko/` e registar o `REVERSED_CLIENT_ID` no `Info.plist` (URL
   scheme), conforme a documentação do pacote.
4. Em `EcraLogin.js`/`EcraRegisto.js`, trocar `loginSocialIndisponivel`/
   `registoSocialIndisponivel` (no botão do Google) por uma chamada a
   `GoogleSignin.signIn()`, seguida de `apiAutenticacao.loginGoogle({ idToken })`.
5. No backend, validar o `idToken` recebido junto da Google antes de criar
   a sessão — nunca confiar no token só porque veio do cliente.

## Para ligar a Apple a sério

1. Instalar `@invertase/react-native-apple-authentication` (só funciona em
   **iOS** — não há "Sign in with Apple" nativo em Android; por isso o
   botão está condicionado a `Platform.OS === 'ios'` na UI. Um fluxo
   equivalente em Android exigiria OAuth via browser à parte, com uma
   experiência diferente do botão nativo — não incluído aqui).
2. Na [Apple Developer Console](https://developer.apple.com/account/),
   activar a capacidade "Sign In with Apple" no *App ID* da app.
3. No Xcode (depois de gerar a pasta `apps/mobile/ios/`, ver `CONFIGURAR_MAPS.md`),
   adicionar a *capability* "Sign In with Apple" ao target da app.
4. Em `EcraLogin.js`/`EcraRegisto.js`, trocar o handler do botão da Apple
   por uma chamada a `appleAuth.performRequest(...)`, seguida de
   `apiAutenticacao.loginApple({ identityToken, ... })`.
5. No backend, validar o `identityToken` (JWT assinado pela Apple) antes
   de criar a sessão, tal como no Google.

## Nota sobre contas já criadas por email/senha

Nem o Google nem a Apple sabem nada sobre contas que já existem na app
criadas por email/senha. Quando ligares isto a sério, o backend precisa de
decidir a política de "conta já existe com este email" (associar
automaticamente pelo email verificado, ou pedir confirmação à pessoa) —
isto é uma decisão de produto a tomar nessa altura, não algo que a app
consiga adivinhar sozinha.
