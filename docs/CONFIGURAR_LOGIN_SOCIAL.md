# Login social (Google + Apple)

## Estado actual

O login com **Google** e com **Apple** está **implementado** sobre o Firebase Authentication. O que falta é **configuração**
(consola Firebase, Google Cloud e conta Apple Developer) e **validação em dispositivo real** — ver
[`2. VALIDACAO_FASE1.md`](./2.%20VALIDACAO_FASE1.md) e [`4. LOGIN_APPLE.md`](./4.%20LOGIN_APPLE.md).

> Este documento substitui a versão anterior, que descrevia os botões como «Em breve», sem SDK, e mandava ligar o login a
> `apiAutenticacao.loginGoogle/loginApple` (o cliente REST antigo, já removido do código).

| | Google | Apple |
|---|---|---|
| Plataformas | Android e iOS | **só iOS 13+** (não há «Sign in with Apple» nativo em Android; o botão só aparece em iOS) |
| Biblioteca | `@react-native-google-signin/google-signin` 14.0.2 | `@invertase/react-native-apple-authentication` 2.5.1 |
| Código | `apps/mobile/src/services/firebase/autenticacao.js` (`GoogleSignin.signIn()` → `GoogleAuthProvider.credential`) | o mesmo ficheiro (`appleAuth.performRequest` → `AppleAuthProvider.credential`) |
| Inicialização | `apps/mobile/src/services/firebase/inicializacao.js` → `GoogleSignin.configure({ webClientId })` | — |
| Ecrãs | `EcraLogin.js`, `EcraRegisto.js` | idem |
| Configuração | Parte A abaixo | [`4. LOGIN_APPLE.md`](./4.%20LOGIN_APPLE.md) |

A validação do token é feita pelo **Firebase Auth** (`signInWithCredential`): **não há backend próprio** a validar `idToken` nem `identityToken`.

## Comportamento (igual para Google e Apple)

- Conta **já registada** (existe perfil no Firestore) → entra directamente.
- Conta **nova** → modo «completar registo»: o nome (e email) já vêm preenchidos e a pessoa só indica NIF, contacto, género, país,
  cidade, actividade e objectivo. O perfil guarda `metodoRegisto: "google"` ou `"apple"`.
- Eliminar conta: a app volta a pedir a autenticação ao fornecedor e apaga os dados (na Apple, também revoga o token).

## Parte A — Configurar o Google Sign-In (por ambiente)

1. **Firebase → Authentication → Método de início de sessão → Google → Activar** (escolhe o email de suporte).
2. Em *Configuração do SDK Web*, copia o **ID de cliente Web** (termina em `.apps.googleusercontent.com`) e coloca-o em
   `googleWebClientId` do ambiente, em `apps/mobile/src/config/ambientes.js`. Tem de ser o cliente **Web** (tipo 3), senão o Google não devolve o `idToken`.
3. **Android:** regista o **SHA-1 e SHA-256** de cada variante na app Android do projecto Firebase (debug, release e, se usares
   Play App Signing, a chave de assinatura da Play Console):
   ```bash
   cd apps/mobile/android && ./gradlew signingReport
   ```
4. **Só depois** disto, descarrega os ficheiros de configuração (senão vêm sem o cliente OAuth):
   - `google-services.json` → `apps/mobile/android/app/src/<ambiente>/`
   - `GoogleService-Info.plist` → `apps/mobile/ios/Firebase/<ambiente>/`
5. **iOS:** o `REVERSED_CLIENT_ID` (URL scheme do Google) é escrito **automaticamente** pelo *Run Script*
   `apps/mobile/ios/scripts/configurar-firebase.sh`. **Não o copies à mão** para o `Info.plist`.
6. Verifica:
   ```bash
   npm run mobile -- firebase:verificar -- dev
   ```
   Confirma: cliente Web presente e igual ao de `ambientes.js`, SHA-1 registado, `REVERSED_CLIENT_ID` no iOS.

## Parte B — Configurar a Apple

Passo a passo completo (App ID, capability, chave `.p8`, Team ID, configuração no Firebase): [`4. LOGIN_APPLE.md`](./4.%20LOGIN_APPLE.md).
A App Store exige «Sign in with Apple» sempre que a app oferece outro login de terceiros (Google).

## Contas já criadas por outro método

Quando o email do Google/Apple já pertence a uma conta criada com outro método (por exemplo, email e palavra-passe), o Firebase
Authentication pode recusar o início de sessão com `auth/account-exists-with-different-credential`. A app trata esse erro e mostra
«Já existe uma conta com este email, criada com outro método. Entra com ela.» (`apps/mobile/src/services/firebase/erros.js`); **não
associa os métodos automaticamente**.

O comportamento exacto depende do ajuste **«Uma conta por endereço de email»** do Firebase Authentication (*Definições → Acções do
utilizador*) e **não foi validado em dispositivo**: testa este caso durante a validação da Fase 1. Se o produto exigir outra regra
(por exemplo, pedir confirmação e associar as contas), é uma decisão de produto a tomar e a implementar em `autenticacao.js`.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Google: `DEVELOPER_ERROR` / código `10` | SHA-1/SHA-256 em falta na consola, ou `google-services.json` descarregado antes de os registares. Volta a descarregar. |
| Google: não devolve `idToken` | `googleWebClientId` errado (tem de ser o cliente **Web**) ou diferente do que está no `google-services.json`. |
| Google no emulador Android: falha logo | A imagem do emulador não tem **Google Play Services** (usa uma imagem «Google Play»). |
| iOS: o Google/SMS não volta à app | O Run Script não correu, ou `DEEKO_ENV` aponta para o `.plist` errado. |
| `auth/operation-not-allowed` | O método não está activado em Authentication nesse projecto. |
| Apple: o botão não aparece | Só aparece em iOS 13+ (`loginAppleDisponivel`). |
| Apple: eliminar conta falha na revogação | Falta a configuração *OAuth code flow* da Apple no Firebase (Parte C de `4. LOGIN_APPLE.md`). |
