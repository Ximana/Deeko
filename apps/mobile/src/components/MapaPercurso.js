import React, { forwardRef, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { MapView, Camera, ShapeSource, LineLayer, PointAnnotation, UserLocation } from '@maplibre/maplibre-react-native';
import { raio } from '../theme';
import { useTema } from '../context/ContextoTema';

// Coordenadas por omissão (Luanda) - usadas só enquanto não há percurso/posição real.
const REGIAO_OMISSAO = { latitude: -8.8368, longitude: 13.2343, latitudeDelta: 0.03 };

/**
 * Mapa base gratuito, sem chave de API e sem cartão de crédito: tiles
 * vectoriais do OpenStreetMap servidos pelo OpenFreeMap (openfreemap.org).
 * "positron" é o estilo claro minimalista (sem POIs, tons neutros - o mais
 * próximo do estilo Google Maps customizado que a app tinha antes); "dark"
 * é o equivalente para o tema escuro. A rota percorrida e os marcadores
 * continuam a usar sempre a cor da marca (ver src/theme/cores.js), tal como
 * antes - é o único sítio onde a identidade visual do mapa é definida.
 *
 * Sem limite de pedidos, sem registo, sem chave - ver docs/CONFIGURAR_MAPS.md.
 */
// Exportados (e não só `const` locais) para poderem ser reutilizados fora
// deste componente - nomeadamente por `utils/mapaOffline.js`, que precisa
// do mesmo URL de estilo para pré-descarregar os tiles certos antes de uma
// actividade começar. Continua a ser este ficheiro o único sítio a editar
// para trocar o estilo do mapa em toda a app.
export const ESTILO_CLARO = 'https://tiles.openfreemap.org/styles/positron';
export const ESTILO_ESCURO = 'https://tiles.openfreemap.org/styles/dark';

// Conversão aproximada do "latitudeDelta" (conceito do Google Maps) para um
// nível de zoom do MapLibre, só para manter o mesmo enquadramento visual
// que a app já tinha.
const deltaParaZoom = (delta) => Math.min(19, Math.max(2, Math.log2(360 / delta)));

// Margem (px) entre a linha e a borda do mapa quando o percurso é enquadrado por inteiro.
const MARGEM_ENQUADRAMENTO = 28;

/**
 * Limites (sudoeste/nordeste) que contêm TODOS os pontos do percurso, no formato do MapLibre.
 * Antes o enquadramento era só um centro + zoom aproximado a partir da altura do percurso
 * (`regiaoInicial`), que ignora a largura e a proporção do mapa: percursos largos saíam cortados.
 * Ciclo em vez de Math.min(...array): com milhares de pontos o spread rebenta.
 */
export function limitesParaCamera(coordenadas) {
  if (!coordenadas || coordenadas.length < 2) return null;
  let sul = Infinity;
  let norte = -Infinity;
  let oeste = Infinity;
  let este = -Infinity;
  coordenadas.forEach(p => {
    if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) return;
    if (p.latitude < sul) sul = p.latitude;
    if (p.latitude > norte) norte = p.latitude;
    if (p.longitude < oeste) oeste = p.longitude;
    if (p.longitude > este) este = p.longitude;
  });
  if (!Number.isFinite(sul) || !Number.isFinite(oeste)) return null;
  // Percurso quase parado (ou muito curto): dá um mínimo de ~220 m para não fazer zoom extremo.
  const MIN = 0.001;
  if (norte - sul < MIN) { const m = (norte + sul) / 2; sul = m - MIN / 2; norte = m + MIN / 2; }
  if (este - oeste < MIN) { const m = (este + oeste) / 2; oeste = m - MIN / 2; este = m + MIN / 2; }
  return { sw: [oeste, sul], ne: [este, norte] };
}

const paraLinhaGeoJSON = (coordenadas) => ({
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'LineString',
    coordinates: coordenadas.map((ponto) => [ponto.longitude, ponto.latitude]),
  },
});

/**
 * Mapa usado em toda a app (detalhe da actividade + tracking em directo).
 * Não precisa de nenhuma configuração nativa de chaves - ver docs/CONFIGURAR_MAPS.md.
 * O `ref` aponta para o `MapView` (ex.: `ref.current.takeSnap()` na exportação de imagem).
 */
const MapaPercurso = forwardRef(function MapaPercurso({
  coordenadas = [],
  coordenadasReferencia = [],
  regiaoInicial,
  seguirUtilizador = false,
  // Enquadra o percurso INTEIRO (por omissão sempre que não se segue o utilizador em directo).
  ajustarAoPercurso = !seguirUtilizador,
  mostrarMarcadores = true,
  style,
  children,
  ...rest
}, mapaRef) {
  const { cores, escuro } = useTema();
  const styles = useMemo(() => criarEstilos(), []);

  const regiao =
    regiaoInicial ??
    (coordenadas.length ? { ...coordenadas[0], latitudeDelta: 0.01 } : REGIAO_OMISSAO);
  const centro = [regiao.longitude, regiao.latitude];
  const zoom = deltaParaZoom(regiao.latitudeDelta ?? 0.03);

  // Recalcula só quando o percurso muda de facto (extremos), não a cada render.
  const chaveLimites = coordenadas.length > 1
    ? `${coordenadas.length}|${coordenadas[0].latitude}|${coordenadas[0].longitude}|${coordenadas[coordenadas.length - 1].latitude}|${coordenadas[coordenadas.length - 1].longitude}`
    : '';
  const limites = useMemo(
    () => (ajustarAoPercurso && !seguirUtilizador ? limitesParaCamera(coordenadas) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ajustarAoPercurso, seguirUtilizador, chaveLimites],
  );

  const primeiroPonto = coordenadas[0];
  const ultimoPonto = coordenadas.length > 1 ? coordenadas[coordenadas.length - 1] : null;

  return (
    <View style={[styles.wrapper, style]}>
      <MapView
        ref={mapaRef}
        style={styles.map}
        mapStyle={escuro ? ESTILO_ESCURO : ESTILO_CLARO}
        logoEnabled={false}
        attributionEnabled
        attributionPosition={{ bottom: 6, right: 6 }}
        compassEnabled={false}
        rotateEnabled={false}
        {...rest}>
        <Camera
          defaultSettings={{ centerCoordinate: centro, zoomLevel: zoom }}
          bounds={limites ? {
            ne: limites.ne,
            sw: limites.sw,
            paddingTop: MARGEM_ENQUADRAMENTO,
            paddingBottom: MARGEM_ENQUADRAMENTO,
            paddingLeft: MARGEM_ENQUADRAMENTO,
            paddingRight: MARGEM_ENQUADRAMENTO,
          } : undefined}
          animationDuration={0}
          followUserLocation={seguirUtilizador}
          followUserMode="normal"
          followZoomLevel={17}
        />

        {seguirUtilizador ? <UserLocation visible androidRenderMode="normal" /> : null}

        {/* Rota de referência (ex.: um percurso guardado escolhido em
            "Adicionar rota", antes de começar a gravar), tracejada e
            neutra, para não se confundir com o percurso realmente
            percorrido (`coordenadas`, a cor da marca, por cima desta). */}
        {coordenadasReferencia.length > 1 ? (
          <ShapeSource id="fonte-rota-referencia" shape={paraLinhaGeoJSON(coordenadasReferencia)}>
            <LineLayer
              id="linha-rota-referencia"
              style={{
                lineColor: cores.textMuted,
                lineWidth: 3,
                lineDasharray: [2, 2],
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          </ShapeSource>
        ) : null}

        {coordenadas.length > 1 ? (
          <ShapeSource id="fonte-percurso" shape={paraLinhaGeoJSON(coordenadas)}>
            <LineLayer
              id="linha-percurso"
              style={{ lineColor: cores.primaryText, lineWidth: 3.5, lineCap: 'round', lineJoin: 'round' }}
            />
          </ShapeSource>
        ) : null}

        {mostrarMarcadores && primeiroPonto ? (
          <PointAnnotation
            id="marcador-partida"
            coordinate={[primeiroPonto.longitude, primeiroPonto.latitude]}>
            <View style={[styles.marcador, { backgroundColor: cores.primaryDark }]} />
          </PointAnnotation>
        ) : null}
        {mostrarMarcadores && ultimoPonto ? (
          <PointAnnotation
            id="marcador-chegada"
            coordinate={[ultimoPonto.longitude, ultimoPonto.latitude]}>
            <View style={[styles.marcador, { backgroundColor: cores.primary }]} />
          </PointAnnotation>
        ) : null}

        {children}
      </MapView>
    </View>
  );
});

export default MapaPercurso;

const criarEstilos = () => StyleSheet.create({
  wrapper: { overflow: 'hidden', borderRadius: raio.lg },
  map: { width: '100%', height: '100%' },
  marcador: {
    width: 16,
    height: 16,
    borderRadius: raio.full,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});