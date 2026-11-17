import { offlineManager } from '@maplibre/maplibre-react-native';

// Nº de packs offline guardados em simultâneo. Cada actividade nova pode
// começar numa zona diferente da anterior, por isso cria-se sempre um pack
// novo - sem limite, o armazenamento do telemóvel cresceria pack a pack
// para sempre. Percursos antigos já foram vistos e gravados; não precisam
// de continuar com o mapa em cache, por isso só guardamos os mais recentes.
const MAX_PACKS_GUARDADOS = 3;

const PREFIXO_NOME_PACK = 'deeko-percurso-';

// Zoom mínimo/máximo a pré-descarregar: cobre o zoom usado durante o registo
// em directo (`followZoomLevel={17}`, em MapaPercurso.js) e o zoom da vista
// geral no detalhe da actividade (~15, calculado a partir do primeiro ponto
// do percurso - ver `deltaParaZoom` em MapaPercurso.js). Não descarregamos
// níveis mais baixos (mapa-múndi) nem mais altos (não usados nesta app) -
// mantém o download pequeno e rápido mesmo em rede móvel fraca.
const ZOOM_MINIMO = 13;
const ZOOM_MAXIMO = 17;

// Raio (em km) da zona pré-descarregada à volta do ponto de partida, por
// tipo de actividade - segue a mesma lógica de `CONFIG_GPS_POR_TIPO` em
// EcraAcompanhamentoActividade.js: ciclismo cobre muito mais terreno no
// mesmo tempo do que caminhada/corrida, por isso precisa de uma zona maior
// para continuar a ter mapa visível se a rede falhar a meio do percurso.
// É uma estimativa fixa, não um cálculo da rota real (isso exigiria uma
// rota pré-planeada - ver nota sobre pesquisa/planeamento de rotas em
// docs/CONFIGURAR_MAPS.md); serve para cobrir a maioria das actividades comuns,
// não para garantir 100% do percurso em casos extremos (ex.: ciclismo de
// estrada de longa distância).
const RAIO_KM_POR_TIPO = { CAMINHADA: 3, CORRIDA: 4, CICLISMO: 10 };

const KM_POR_GRAU_LATITUDE = 111;

function calcularBounds(latitude, longitude, raioKm) {
  const deltaLat = raioKm / KM_POR_GRAU_LATITUDE;
  const kmPorGrauLongitude = KM_POR_GRAU_LATITUDE * Math.cos((latitude * Math.PI) / 180);
  const deltaLon = raioKm / (kmPorGrauLongitude || KM_POR_GRAU_LATITUDE);

  // MapLibre espera [[nordeste], [sudoeste]], cada canto como [longitude,
  // latitude] - a mesma convenção (lng, lat) já usada no resto da app,
  // ver `paraLinhaGeoJSON` em MapaPercurso.js.
  const nordeste = [longitude + deltaLon, latitude + deltaLat];
  const sudoeste = [longitude - deltaLon, latitude - deltaLat];
  return [nordeste, sudoeste];
}

function nomeParaTimestamp(nome) {
  return Number(nome?.slice(PREFIXO_NOME_PACK.length)) || 0;
}

async function limitarPacksGuardados() {
  try {
    const packs = await offlineManager.getPacks();
    const packsDaApp = (packs ?? [])
      .filter(pack => pack?.name?.startsWith(PREFIXO_NOME_PACK))
      .sort((a, b) => nomeParaTimestamp(a.name) - nomeParaTimestamp(b.name));

    // -1 porque o pack desta actividade ainda vai ser criado a seguir.
    const excedente = packsDaApp.length - (MAX_PACKS_GUARDADOS - 1);
    if (excedente <= 0) return;

    await Promise.all(
      packsDaApp.slice(0, excedente).map(pack => offlineManager.deletePack(pack.name)),
    );
  } catch (erro) {
    // Se não conseguirmos limpar packs antigos, não vale a pena impedir o
    // download novo por causa disso - só significa que o armazenamento
    // cresce um pouco mais do que o previsto desta vez.
    console.warn('Não foi possível limpar tiles offline antigos:', erro?.message);
  }
}

/**
 * Descarrega em segundo plano os tiles do mapa à volta do ponto de partida
 * de uma actividade, para o percurso continuar visível mesmo que a rede
 * falhe a meio (parques, trilhos fora da cidade, zonas rurais sem rede
 * estável) - ver secção "Mapa e tiles" do audit.
 *
 * "Melhor esforço": nunca bloqueia nem interrompe visivelmente a
 * actividade. Se o download falhar (sem rede logo no arranque, SO a
 * recusar trabalho em segundo plano, etc.), a app continua a funcionar
 * exactamente como antes desta função existir - só sem o reforço extra de
 * cache. Chamar sem `await` a partir do ecrã de acompanhamento.
 *
 * Nota de fiabilidade: há relatos na comunidade de `createPack` a
 * comportar-se de forma inconsistente no Android em certas versões do
 * motor nativo do MapLibre/Mapbox (packs a aparecer sem nome ou "fundidos"
 * entre si). Vale a pena testar isto num Android real (não só emulador)
 * antes de confiar nele para uma zona sem rede nenhuma - no pior caso, o
 * comportamento cai para o que já existia antes (sem cache extra, mas
 * nunca pior do que isso).
 */
export async function prepararTilesOffline({ latitude, longitude, tipo, estilo }) {
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !estilo) return;

  try {
    await limitarPacksGuardados();

    const raioKm = RAIO_KM_POR_TIPO[tipo] ?? RAIO_KM_POR_TIPO.CORRIDA;
    const bounds = calcularBounds(latitude, longitude, raioKm);

    await offlineManager.createPack({
      name: `${PREFIXO_NOME_PACK}${Date.now()}`,
      styleURL: estilo,
      bounds,
      minZoom: ZOOM_MINIMO,
      maxZoom: ZOOM_MAXIMO,
    });
  } catch (erro) {
    console.warn('Não foi possível pré-descarregar tiles offline:', erro?.message);
  }
}
