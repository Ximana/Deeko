# Exportar imagem da actividade — configuração nativa

Novas dependências (já no `package.json`): `react-native-view-shot`,
`react-native-svg`, `@react-native-camera-roll/camera-roll`.

1. `npm install` e reconstruir a app nativa (`npx react-native run-android` / `run-ios`; `cd ios && pod install`).
2. **iOS** — `apps/mobile/ios/<app>/Info.plist`:
   ```xml
   <key>NSPhotoLibraryAddUsageDescription</key>
   <string>Para guardares a imagem da tua actividade na galeria.</string>
   ```
3. **Android** — `AndroidManifest.xml` (só necessário para Android 9 ou inferior):
   ```xml
   <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />
   ```

Sem o camera-roll instalado, a app abre a folha de partilha do sistema em vez de guardar directamente.

## Notificação à rede (backend)
Ao concluir, a app chama a callable `publicarActividade` (`publicarActividadeNoFeed` em `apps/mobile/src/services/firebase/social.js`), que cria o documento `publicacoes/{id}` no servidor.
Depois, o gatilho `notificacoesAoCriarPublicacao` (`firebase/functions/notificacoes/gatilhos.js`) envia a amigos/seguidores `"<Nome> acabou de concluir uma kibidi|matutino|pedalada"` (texto em `firebase/functions/notificacoes/catalogo.js`).
O push chega à app por FCM e abre o ecrã certo por *deep link* (`apps/mobile/src/utils/notificacoesLigacao.js`).

> Esta secção substitui a anterior, que descrevia o cliente REST antigo (`POST /social/actividades/:id/publicar`, `services/api/social.api.js`), já removido.
