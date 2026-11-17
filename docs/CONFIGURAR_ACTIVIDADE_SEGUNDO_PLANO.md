# Actividade em segundo plano

Para uma actividade continuar a ser gravada com o ecrã bloqueado ou com a app minimizada.

## Como funciona

- **Android:** um **serviço em primeiro plano** (Notifee, `asForegroundService`) do tipo `location`, com uma
  notificação persistente (`ongoing`) no canal da actividade. Tocar na notificação reabre a actividade.
  Código: `apps/mobile/src/services/notificacaoActividade.js`. A posição vem de `@react-native-community/geolocation`.
- **iOS:** modo de fundo `location` e permissão de localização "Sempre" (a app mostra uma dica ao utilizador
  — chave `@deeko/dicaLocalizacaoSempreIOSVista`).

## O que já está configurado nas pastas nativas

| Plataforma | Item | Onde |
|---|---|---|
| Android | `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | `apps/mobile/android/app/src/main/AndroidManifest.xml` |
| Android | `FOREGROUND_SERVICE` + **`FOREGROUND_SERVICE_LOCATION`** (obrigatória no Android 14+) | idem |
| Android | `POST_NOTIFICATIONS` (Android 13+) | idem |
| Android | `app.notifee.core.ForegroundService` com `foregroundServiceType="location"` | idem |
| Android | Ícone da notificação `ic_notification` (silhueta branca) | `apps/mobile/android/app/src/main/res/drawable/ic_notification.xml` |
| iOS | `UIBackgroundModes`: `location`, `remote-notification` | `apps/mobile/ios/deeko/Info.plist` |
| iOS | `NSLocationWhenInUse…`, `NSLocationAlwaysAndWhenInUse…`, `NSLocationAlways…` | idem |

**Trocar o ícone da notificação:** substitui `ic_notification.xml` (tem de ser branco sobre transparente; o
Android só usa a silhueta). O Android Studio tem *File > New > Image Asset* para isto.

## Pontos a validar em dispositivos reais (Fase 3 do roadmap)

Ainda não foram testados em campo — **não os dês como garantidos**:

1. **Android 14:** iniciar uma actividade sem a permissão do tipo faz a app fechar. Testar num Android 14+ real.
2. **Poupança de bateria agressiva** (Xiaomi/MIUI, Huawei, Samsung, Oppo): matam serviços em segundo plano.
   Testar e, se preciso, mostrar ao utilizador como excluir a app da optimização de bateria.
3. **iOS:** o `Info.plist` tem o modo de fundo e as descrições, mas a biblioteca de localização só mantém
   actualizações em segundo plano com a configuração própria (`enableBackgroundLocationUpdates`); o código
   actual não a define. Confirmar em campo se a gravação continua com o ecrã bloqueado e, se não, ajustar.
4. Actividades de 1–3 horas, túneis, GPS fraco.
