# Ecrã de abertura (splash)

São **dois ecrãs seguidos**, com o mesmo logótipo, para nunca haver um ecrã em branco:

1. **Splash nativo** (`react-native-bootsplash`): aparece no instante em que tocas no ícone, antes de o JavaScript arrancar.
2. **Splash JS** (`EcraAbertura`): animado, mostrado enquanto a sessão Firebase e o perfil se resolvem.

Quando o splash JS aparece, chama `BootSplash.hide({ fade: true })` e o nativo desvanece-se por baixo dele.

## Splash JS

`apps/mobile/src/components/EcraAbertura.js`, montado por `apps/mobile/src/navigation/NavegadorRaiz.js`:

- Fica visível pelo menos **1100 ms** (`TEMPO_MINIMO_SPLASH`) para a marca ser sempre vista.
- Só desaparece quando `aVerificarSessao` (contexto de autenticação) termina, com *fade* de 280 ms (`DURACAO_FADE_SAIDA`).
- Muda de logótipo e de fundo conforme o tema claro/escuro.

## Splash nativo

Gerado a partir de `logo-deeko-app-preto.png` (lockup «deeko sport»), fundo branco, logótipo com 160 dp de largura
(já gerado por `python3 scripts/gerar-identidade.py`; o comando abaixo só é preciso para regenerar os ficheiros nativos):

```bash
npx react-native-bootsplash generate apps/mobile/src/assets/images/logo-deeko-app-preto.png \
  --platforms=android,ios --background=FFFFFF --logo-width=160 --assets-output=apps/mobile/src/assets/bootsplash
```

| Plataforma | O que o comando gera | Ligação manual (já feita) |
|---|---|---|
| Android | `res/drawable-*/bootsplash_logo.png`, `values/colors.xml`, tema `BootTheme` em `values/styles.xml` | `AndroidManifest.xml` (tema da `MainActivity`) e `MainActivity.kt` (`RNBootSplash.init`) |
| iOS | `BootSplash.storyboard`, `Colors.xcassets`, imageset do logótipo | `AppDelegate.mm` (`customizeRootView:`) e `UILaunchStoryboardName = BootSplash` no `Info.plist` |

### ⚠️ Cuidados

- **Versão:** está fixado o `react-native-bootsplash` **6.3.12**, da geração do RN 0.74. A 7.x documenta a integração para RN ≥ 0.80
  (AppDelegate em Swift, Android com minSdk 24): **não a instales** sem subir o React Native.
- **Largura do logótipo:** o Android 12+ recorta o ícone do splash num círculo de 192 dp; o gerador recusa logótipos mais largos
  que 192 dp. Com o nosso logótipo (≈ 2,7:1), 160 dp cabe confortavelmente no círculo. Se mudares de logótipo, confirma num Android 12+.
- **Modo escuro:** o splash nativo é **só claro** (fundo branco). O modo escuro do gerador exige uma licença paga do autor
  (`--license-key`). Em utilizadores com tema escuro, o splash nativo branco dura uma fracção de segundo e o JS entra a seguir em escuro.
- **Assets gerados** em `apps/mobile/src/assets/bootsplash/` são só de referência/regeneração; o que a app usa são os ficheiros nativos.
- O `generate` **reescreve** o manifest e o `pbxproj` com formatação própria (apaga comentários e escreve atributos inválidos no Xcode).
  Se o voltares a correr, revê o `git diff` e **não aceites** essas reescritas às cegas — foi o que se fez aqui.

## Validar (ver `VALIDACAO_FASE1.md`)

- Android: sem ecrã branco entre o toque e o splash; logótipo centrado; sem recorte no Android 12+.
- iOS: o `LaunchScreen.storyboard` do template continua no projecto mas já não é usado (`UILaunchStoryboardName` aponta para `BootSplash`).
