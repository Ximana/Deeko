import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Image, FlatList, Pressable, StyleSheet } from 'react-native';
import Video from 'react-native-video';
import Text from './Texto';
import Icone from './Icone';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';
import { formatarDuracao } from '../utils/midia';

// Proporção (largura/altura) limitada como nas outras redes: nem mais alto
// que 4:5, nem mais baixo que ~16:9.
const PROPORCAO_MIN = 0.8;
const PROPORCAO_MAX = 1.78;

function proporcaoDe(item) {
  if (!item?.largura || !item?.altura) return 1;
  return Math.max(PROPORCAO_MIN, Math.min(PROPORCAO_MAX, item.largura / item.altura));
}

function ItemVideo({ item, largura, altura, activo }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [aTocar, setATocar] = useState(false);
  return (
    <View style={{ width: largura, height: altura, backgroundColor: cores.black }}>
      <Video
        source={{ uri: item.uri }}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        paused={!aTocar || !activo}
        controls={aTocar}
        repeat={false}
        onEnd={() => setATocar(false)}
      />
      {!aTocar ? (
        <Pressable
          style={styles.sobreposicaoPlay}
          onPress={() => setATocar(true)}
          accessibilityRole="button"
          accessibilityLabel="Reproduzir vídeo">
          <View style={styles.botaoPlay}>
            <Icone name="play" size={26} color={cores.white} />
          </View>
          {item.duracaoSeg ? <Text style={[tipografia.caption, styles.duracao]}>{formatarDuracao(item.duracaoSeg)}</Text> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Fotos e vídeos de uma publicação, a sangue-vivo (edge-to-edge).
 * Um item: ocupa a largura toda. Vários: carrossel com contador "1/3" e
 * pontinhos. Os vídeos só tocam quando o utilizador carrega em "play" e param
 * ao deslizar para outro item.
 *
 * `midia`: [{ id, uri, tipo: 'imagem' | 'video', largura, altura, duracaoSeg }]
 */
export default function MidiaPublicacao({ midia = [] }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [largura, setLargura] = useState(0);
  const [indice, setIndice] = useState(0);
  const indiceRef = useRef(0);

  const altura = Math.round(largura / proporcaoDe(midia[0]));

  const aoDeslizar = useCallback(
    e => {
      if (!largura) return;
      const novo = Math.round(e.nativeEvent.contentOffset.x / largura);
      if (novo !== indiceRef.current) {
        indiceRef.current = novo;
        setIndice(novo);
      }
    },
    [largura],
  );

  if (!midia.length) return null;

  const renderItem = (item, i) =>
    item.tipo === 'video' ? (
      <ItemVideo item={item} largura={largura} altura={altura} activo={i === indice} />
    ) : (
      <Image source={{ uri: item.uri }} style={{ width: largura, height: altura }} resizeMode="cover" />
    );

  return (
    <View style={styles.raiz} onLayout={e => setLargura(e.nativeEvent.layout.width)}>
      {largura > 0 ? (
        midia.length === 1 ? (
          renderItem(midia[0], 0)
        ) : (
          <>
            <FlatList
              data={midia}
              keyExtractor={m => m.id}
              horizontal
              pagingEnabled
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              onScroll={aoDeslizar}
              scrollEventThrottle={16}
              getItemLayout={(_, i) => ({ length: largura, offset: largura * i, index: i })}
              renderItem={({ item, index }) => renderItem(item, index)}
            />
            <View style={styles.contador} pointerEvents="none">
              <Text style={[tipografia.caption, styles.contadorTexto]}>{indice + 1}/{midia.length}</Text>
            </View>
            <View style={styles.pontos} pointerEvents="none">
              {midia.map((m, i) => (
                <View key={m.id} style={[styles.ponto, i === indice && styles.pontoActivo]} />
              ))}
            </View>
          </>
        )
      ) : null}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { width: '100%', marginTop: espacamento.sm, backgroundColor: cores.surfaceAlt },
  sobreposicaoPlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  botaoPlay: {
    width: 56, height: 56, borderRadius: raio.full, backgroundColor: cores.sobreMidia,
    alignItems: 'center', justifyContent: 'center', paddingLeft: 3,
  },
  duracao: {
    position: 'absolute', right: espacamento.md, bottom: espacamento.md, color: cores.white,
    backgroundColor: cores.sobreMidia, paddingHorizontal: espacamento.sm, paddingVertical: 2, borderRadius: raio.sm,
  },
  contador: {
    position: 'absolute', top: espacamento.md, right: espacamento.md, backgroundColor: cores.sobreMidia,
    paddingHorizontal: espacamento.sm, paddingVertical: 2, borderRadius: raio.full,
  },
  contadorTexto: { color: cores.white },
  pontos: {
    position: 'absolute', bottom: espacamento.sm, left: 0, right: 0,
    flexDirection: 'row', justifyContent: 'center', gap: espacamento.xs,
  },
  ponto: { width: 6, height: 6, borderRadius: raio.full, backgroundColor: cores.white, opacity: 0.5 },
  pontoActivo: { opacity: 1 },
});
