# Mapas

A app usa **MapLibre** (`@maplibre/maplibre-react-native`) com mapas vectoriais do **OpenStreetMap**
servidos pelo **OpenFreeMap**: sem chave de API, sem registo e sem cartão.

## Onde está cada coisa

| O quê | Ficheiro |
|---|---|
| Componente do mapa (rota, marcadores, posição) | `apps/mobile/src/components/MapaPercurso.js` |
| URLs do estilo claro/escuro (**único sítio** para trocar o mapa) | `ESTILO_CLARO` e `ESTILO_ESCURO` em `MapaPercurso.js` |
| Mapas offline (pré-descarga) | `apps/mobile/src/utils/mapaOffline.js` |

Estilos actuais: `https://tiles.openfreemap.org/styles/positron` (claro) e `.../styles/dark` (escuro).

## Mapas offline

Antes de uma actividade começar, a app descarrega em segundo plano os mosaicos à volta do ponto de partida,
para o mapa continuar visível se a rede falhar a meio:

- **Zoom 13 a 17** (cobre o zoom de gravação, 17, e o da vista geral, ~15).
- **Raio** por tipo: caminhada 3 km · corrida 4 km · ciclismo 10 km. É uma estimativa fixa à volta da partida,
  não a rota real: um percurso muito longo pode sair da zona descarregada.
- Guarda no máximo **3 packs** (`MAX_PACKS_GUARDADOS`); os mais antigos são apagados.

## Permissões

- **Android:** `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` e `INTERNET` (já no `AndroidManifest.xml`).
- **iOS:** `NSLocationWhenInUseUsageDescription` (já no `Info.plist`).
Ver também [`CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md`](./CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md).

## Atribuição (obrigatória)

O mapa mostra a atribuição (`attributionEnabled` em `MapaPercurso.js`): **não a retires** — a licença do
OpenStreetMap e do OpenFreeMap exige-a.

## ⚠️ Antes de ir para produção

O OpenFreeMap é um serviço gratuito mantido por terceiros, sem garantias contratuais de disponibilidade.
Para uma app com muitos utilizadores, avalia (decisão técnica a tomar antes da Fase 15 do roadmap):
alojar os mosaicos (self-host) ou usar um fornecedor pago (ex.: MapTiler, Stadia). Basta trocar os dois URLs.

## iOS + Firebase

O Podfile usa frameworks **estáticos** (exigido pelo Firebase). Se o MapLibre der erros de compilação no
primeiro `pod install`/build no Mac, é o primeiro sítio onde olhar (ver `docs/VALIDACAO_FASE1.md`).
