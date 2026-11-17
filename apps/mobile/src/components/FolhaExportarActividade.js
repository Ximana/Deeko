import React, { useMemo, useRef, useState } from 'react';
import { View, Modal, Pressable, Image, StyleSheet, Alert, ActivityIndicator, useWindowDimensions } from 'react-native';
import Svg, { Polyline, Circle } from 'react-native-svg';
import Text from './Texto';
import Botao from './Botao';
import Icone from './Icone';
import MapaPercurso from './MapaPercurso';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';
import { formatarTempo, formatarDistancia, formatarPaceCurto, regiaoDoPercurso } from '../utils/formatosActividade';
import { capturarVista, guardarNaGaleria, partilharImagem, comoUriFicheiro } from '../utils/exportarImagemActividade';

// Logo preto da app (proporção 2837x1053).
const logoDeeko = require('../assets/images/logo-deeko-app-preto.png');
const PROPORCAO_LOGO = 2837 / 1053;
const LARGURA_LOGO = 0.24; // fração da largura da imagem: visível mas discreto

const MODO = { SEM_FUNDO: 'SEM_FUNDO', COM_MAPA: 'COM_MAPA' };
const PROPORCAO = 4 / 5; // largura / altura (formato de post/story)
const ESPERA_MAX_IMAGEM_MS = 4000;

// Desenha o percurso numa caixa `w` x `h`, mantendo a forma real (corrige a
// distorção da longitude com a latitude).
function pontosSvg(percurso, w, h, margem = 12) {
  const lats = percurso.map(p => p.latitude);
  const lngs = percurso.map(p => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const larguraGeo = Math.max((maxLng - minLng) * k, 1e-9);
  const alturaGeo = Math.max(maxLat - minLat, 1e-9);
  const escala = Math.min((w - margem * 2) / larguraGeo, (h - margem * 2) / alturaGeo);
  const dx = (w - larguraGeo * escala) / 2;
  const dy = (h - alturaGeo * escala) / 2;
  return percurso.map(p => [dx + (p.longitude - minLng) * k * escala, dy + (maxLat - p.latitude) * escala]);
}

/**
 * Folha para partilhar a actividade como imagem (PNG) - abre a folha de
 * partilha do telemóvel (WhatsApp, Instagram, guardar imagem...):
 *   - "Sem fundo": PNG transparente só com o percurso e as estatísticas
 *     (para pôr por cima de uma foto, num story ou num post);
 *   - "Com mapa": o mapa do percurso como fundo.
 */
export default function FolhaExportarActividade({
  visivel,
  onFechar,
  distanciaKm,
  segundos,
  percurso,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { width: larguraEcra, height: alturaEcra } = useWindowDimensions();
  const [modo, setModo] = useState(MODO.SEM_FUNDO);
  const [aGuardar, setAGuardar] = useState(false);
  const [fundoMapa, setFundoMapa] = useState(null); // imagem estática do mapa durante a captura
  const cartaoRef = useRef(null);
  const mapaRef = useRef(null);
  const aoCarregarFundo = useRef(null);

  const temPercurso = percurso?.length > 1;
  const larguraCartao = Math.min(larguraEcra - espacamento.xl * 2, (alturaEcra * 0.55) * PROPORCAO);
  const alturaCartao = larguraCartao / PROPORCAO;
  const comMapa = modo === MODO.COM_MAPA && temPercurso;

  const linha = useMemo(
    () => (temPercurso ? pontosSvg(percurso, larguraCartao * 0.8, alturaCartao * 0.38) : []),
    [percurso, temPercurso, larguraCartao, alturaCartao],
  );

  const aguardarFundo = () =>
    new Promise(resolve => {
      const t = setTimeout(resolve, ESPERA_MAX_IMAGEM_MS);
      aoCarregarFundo.current = () => {
        clearTimeout(t);
        resolve();
      };
    });

  // Gera o PNG (com o mapa como fundo, se for o caso) e devolve o caminho.
  const gerarImagem = async () => {
    if (comMapa) {
      // Vistas nativas de mapa não saem bem num screenshot de View: pede-se
      // ao próprio mapa uma imagem e usa-se como fundo estático.
      const snap = await mapaRef.current.takeSnap(true);
      const espera = aguardarFundo();
      setFundoMapa(comoUriFicheiro(snap));
      await espera;
    }
    const ficheiro = await capturarVista(cartaoRef);
    return comoUriFicheiro(ficheiro);
  };

  const executar = async accao => {
    if (aGuardar) return;
    setAGuardar(true);
    try {
      await accao(await gerarImagem());
    } catch (erro) {
      Alert.alert(
        'Não foi possível concluir',
        erro?.message === 'permissao_negada'
          ? 'Dá permissão de acesso à galeria nas definições do telemóvel.'
          : 'Tenta outra vez dentro de instantes.',
      );
    } finally {
      setFundoMapa(null);
      setAGuardar(false);
    }
  };

  // Abre as opções de partilha do telemóvel (WhatsApp, Instagram, guardar...).
  const partilhar = () => executar(uri => partilharImagem(uri));

  // Guarda directamente na galeria.
  const guardar = () =>
    executar(async uri => {
      const guardou = await guardarNaGaleria(uri);
      if (guardou) Alert.alert('Imagem guardada', 'Já está na tua galeria.');
    });

  const Opcao = ({ valor, rotulo }) => {
    const activa = modo === valor;
    return (
      <Pressable
        onPress={() => setModo(valor)}
        style={[styles.opcao, activa && styles.opcaoActiva]}
        accessibilityRole="button"
        accessibilityState={{ selected: activa }}>
        <Text style={[tipografia.bodySmall, { color: activa ? cores.textOnPrimary : cores.textPrimary }]}>
          {rotulo}
        </Text>
      </Pressable>
    );
  };

  return (
    <Modal visible={visivel} animationType="slide" transparent onRequestClose={onFechar}>
      <View style={styles.fundo}>
        <View style={styles.folha}>
          <View style={styles.topo}>
            <Text style={tipografia.h3}>Partilhar imagem</Text>
            <Pressable onPress={onFechar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar">
              <Icone name="x" size={22} color={cores.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.opcoes}>
            <Opcao valor={MODO.SEM_FUNDO} rotulo="Sem fundo" />
            <Opcao valor={MODO.COM_MAPA} rotulo="Com mapa" />
          </View>

          {/* Pré-visualização. O fundo escuro só existe aqui (para se ver o
              branco do PNG transparente), não entra na imagem exportada. */}
          <View style={[styles.previa, { width: larguraCartao, height: alturaCartao }, !comMapa && styles.previaEscura]}>
            <View ref={cartaoRef} collapsable={false} style={{ width: larguraCartao, height: alturaCartao, backgroundColor: 'transparent' }}>
              {comMapa ? (
                fundoMapa ? (
                  <Image
                    source={{ uri: fundoMapa }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                    onLoad={() => aoCarregarFundo.current?.()}
                    onError={() => aoCarregarFundo.current?.()}
                  />
                ) : (
                  <MapaPercurso
                    ref={mapaRef}
                    coordenadas={percurso}
                    regiaoInicial={regiaoDoPercurso(percurso)}
                    mostrarMarcadores={false}
                    scrollEnabled={false}
                    zoomEnabled={false}
                    pitchEnabled={false}
                    style={[StyleSheet.absoluteFill, { borderRadius: 0 }]}
                    pointerEvents="none"
                  />
                )
              ) : null}
              {comMapa ? <View style={[StyleSheet.absoluteFill, styles.veu]} pointerEvents="none" /> : null}

              <View style={styles.conteudo} pointerEvents="none">
                {/* Topo: só o logo da app, no canto superior direito. */}
                <View style={styles.topoCartao}>
                  <View style={comMapa ? styles.logoPilula : null}>
                    <Image
                      source={logoDeeko}
                      resizeMode="contain"
                      accessibilityLabel="Deeko"
                      style={{ width: larguraCartao * LARGURA_LOGO, height: (larguraCartao * LARGURA_LOGO) / PROPORCAO_LOGO }}
                    />
                  </View>
                </View>

                {/* Sem fundo: o percurso desenhado em branco. Com mapa: já vem no mapa. */}
                <View style={styles.zonaPercurso}>
                  {!comMapa && temPercurso ? (
                    <Svg width={larguraCartao * 0.8} height={alturaCartao * 0.38}>
                      <Polyline
                        points={linha.map(p => p.join(',')).join(' ')}
                        fill="none"
                        stroke={cores.white}
                        strokeWidth={4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <Circle cx={linha[0][0]} cy={linha[0][1]} r={6} fill={cores.white} />
                      <Circle cx={linha[linha.length - 1][0]} cy={linha[linha.length - 1][1]} r={6} fill={cores.primary} stroke={cores.white} strokeWidth={2} />
                    </Svg>
                  ) : null}
                </View>

                <View>
                  <Text style={[styles.textoSombra, styles.distancia]}>{formatarDistancia(distanciaKm ?? 0)}</Text>
                  <Text style={[styles.textoSombra, tipografia.caption, { marginBottom: espacamento.sm }]}>QUILÓMETROS</Text>
                  <View style={styles.linhaStats}>
                    <View style={styles.stat}>
                      <Text style={[styles.textoSombra, tipografia.h3]}>{formatarTempo(segundos ?? 0)}</Text>
                      <Text style={[styles.textoSombra, tipografia.caption]}>TEMPO</Text>
                    </View>
                    <View style={styles.stat}>
                      <Text style={[styles.textoSombra, tipografia.h3]}>{formatarPaceCurto(segundos, distanciaKm)}</Text>
                      <Text style={[styles.textoSombra, tipografia.caption]}>PACE /KM</Text>
                    </View>
                  </View>
                </View>
              </View>
            </View>
          </View>

          {!temPercurso ? (
            <Text style={[tipografia.caption, styles.aviso]}>Sem percurso registado, a imagem leva só as estatísticas.</Text>
          ) : null}

          <Botao
            title={aGuardar ? 'A preparar…' : 'Partilhar'}
            onPress={partilhar}
            disabled={aGuardar}
            icon={aGuardar ? <ActivityIndicator color={cores.textOnPrimary} /> : <Icone name="share-2" size={18} color={cores.textOnPrimary} />}
            style={{ marginTop: espacamento.md }}
          />
          <Botao
            title="Guardar na galeria"
            variant="ghost"
            onPress={guardar}
            disabled={aGuardar}
            style={{ marginTop: espacamento.xs }}
          />
        </View>
      </View>
    </Modal>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  fundo: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  folha: {
    backgroundColor: cores.background,
    borderTopLeftRadius: raio.lg,
    borderTopRightRadius: raio.lg,
    padding: espacamento.xl,
    alignItems: 'center',
  },
  topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' },
  opcoes: { flexDirection: 'row', gap: espacamento.sm, marginVertical: espacamento.md },
  opcao: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: espacamento.lg,
    paddingVertical: espacamento.sm,
    borderRadius: raio.full,
    backgroundColor: cores.surfaceAlt,
  },
  opcaoActiva: { backgroundColor: cores.primary },
  previa: { borderRadius: raio.md, overflow: 'hidden' },
  previaEscura: { backgroundColor: cores.textPrimary },
  veu: { backgroundColor: 'rgba(0,0,0,0.35)' },
  conteudo: { flex: 1, justifyContent: 'space-between', padding: espacamento.lg, backgroundColor: 'transparent' },
  zonaPercurso: { alignItems: 'center', justifyContent: 'center' },
  textoSombra: {
    color: cores.white,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  distancia: { fontSize: 56, lineHeight: 60, fontWeight: '800' },
  linhaStats: { flexDirection: 'row', alignItems: 'flex-end' },
  stat: { marginRight: espacamento.xl },
  topoCartao: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'flex-end' },
  // Com mapa (fundo escurecido) o logo preto ganha uma pílula branca para contrastar.
  logoPilula: { backgroundColor: cores.white, borderRadius: raio.sm, paddingHorizontal: 6, paddingVertical: 4 },
  aviso: { color: cores.textMuted, marginTop: espacamento.sm, textAlign: 'center' },
});
