# Fontes — Manrope

Esta pasta já contém os ficheiros reais da fonte **Manrope** (5 pesos:
Regular, Medium, Semibold, Bold, ExtraBold), licenciada em SIL Open
Font License (ver `OFL.txt`) — pode ser embutida na app livremente.

Falta só o passo de **linking nativo** (copiar a fonte para dentro do
projecto iOS/Android), que só pode ser feito depois de gerares as
pastas `ios/` e `android/` (não vêm incluídas neste zip):

```
npx react-native-asset
```

Isto lê `react-native.config.js` (já aponta para `src/assets/fonts`),
regista as fontes no `Info.plist` (iOS) e copia-as para
`android/app/src/main/assets/fonts` (Android). Depois de correr o
comando, faz `cd ios && pod install` e recompila a app.

Sem este passo a app continua a funcionar (React Native cai em
silêncio para a fonte do sistema), mas o visual não fica de acordo
com o design — por isso este passo não é opcional.
