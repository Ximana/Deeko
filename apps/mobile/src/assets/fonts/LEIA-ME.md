# Fontes - Manrope

Esta pasta contém os ficheiros reais da fonte **Manrope** (5 pesos: Regular, Medium, Semibold, Bold,
ExtraBold), licenciada em SIL Open Font License (ver `OFL.txt`) - pode ser embutida na app livremente.

## Ligação nativa — JÁ FEITA

As pastas `android/` e `ios/` existem e as fontes já estão ligadas:

| Plataforma | Onde |
|---|---|
| Android | cópias em `android/app/src/main/assets/fonts/` (o React Native procura aí, pelo nome do ficheiro sem extensão) |
| iOS | `UIAppFonts` em `ios/deeko/Info.plist` + grupo "Fontes" nos *Resources* do alvo `deeko` no Xcode |

O código usa o nome **PostScript** da fonte (`Manrope-Regular`, `Manrope-Semibold`…), que no iOS tem de ser exactamente esse e
não o nome do ficheiro — está conferido. `__tests__/nativo.test.js` falha se uma família usada em `src/theme/tipografia.js`
deixar de estar ligada numa das plataformas.

## Acrescentar ou trocar uma fonte

1. Põe o `.otf`/`.ttf` aqui e usa o seu nome PostScript em `src/theme/tipografia.js`
   (`fc-scan ficheiro.otf | grep postscriptname`, ou o Font Book no macOS).
2. Android: copia o ficheiro para `android/app/src/main/assets/fonts/`.
3. iOS: acrescenta-o a `UIAppFonts` no `Info.plist` e arrasta-o para os *Resources* do alvo no Xcode (grupo "Fontes").
4. **Não uses o `npx react-native-asset`** como atalho: escreve atributos inválidos no `project.pbxproj`, duplica entradas para o
   alvo de testes e mete o `LEIA-ME.md` e a licença dentro da app (ver `docs/ATUALIZACOES.md`).

Sem a ligação o React Native cai **em silêncio** para a fonte do sistema: a app funciona, mas o visual não fica de acordo com o design.
