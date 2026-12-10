import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, FlatList, StyleSheet, Pressable } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Carrossel do resumo semanal da Mbanje: cada página é um cartão-faixa (ícone
 * redondo + destaque + legenda) e o utilizador desliza para a esquerda/direita
 * para ver a seguinte. Os pontinhos por baixo acompanham o dedo em tempo real.
 *
 * `paginas`: ver `construirPaginasResumo` (utils/resumoSemanal.js).
 */
export default function CarrosselResumoSemanal({ paginas = [], onAbrirDesafio }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [largura, setLargura] = useState(0);
  const [indice, setIndice] = useState(0);
  const indiceRef = useRef(0);

  // Actualiza o ponto activo assim que o dedo passa o meio da página (e não só
  // quando o scroll pára), para os pontos nunca ficarem "atrasados".
  const aoDeslizar = useCallback(
    e => {
      if (!largura) return;
      const novo = Math.max(0, Math.min(paginas.length - 1, Math.round(e.nativeEvent.contentOffset.x / largura)));
      if (novo !== indiceRef.current) {
        indiceRef.current = novo;
        setIndice(novo);
      }
    },
    [largura, paginas.length],
  );

  if (!paginas.length) return null;

  return (
    <View style={styles.raiz} onLayout={e => setLargura(e.nativeEvent.layout.width)}>
      {largura > 0 ? (
        <FlatList
          data={paginas}
          keyExtractor={p => p.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={aoDeslizar}
          scrollEventThrottle={16}
          getItemLayout={(_, i) => ({ length: largura, offset: largura * i, index: i })}
          // Dentro de um ScrollView vertical (a Mbanje): só captura gestos horizontais.
          nestedScrollEnabled
          decelerationRate="fast"
          renderItem={({ item }) => (
            <Pressable
              style={[styles.pagina, { width: largura }]}
              disabled={!item.desafioId || !onAbrirDesafio}
              onPress={() => onAbrirDesafio?.(item.desafioId)}
              accessible
              accessibilityRole={item.desafioId ? 'button' : undefined}
              accessibilityLabel={`${item.destaque} ${item.legenda}`}>
              <View style={styles.iconeWrap}>
                <Icone set={item.iconeSet} name={item.icone} size={item.iconeSet ? 30 : 26} color={cores.primaryText} />
              </View>
              <View style={styles.textos}>
                <Text style={tipografia.h3} numberOfLines={1}>{item.destaque}</Text>
                <Text style={[tipografia.bodySmall, styles.legenda]} numberOfLines={2}>{item.legenda}</Text>
                {item.progresso != null ? (
                  <View style={styles.barraFundo}>
                    <View style={[styles.barraPreenchida, { width: `${Math.round(item.progresso * 100)}%` }]} />
                  </View>
                ) : null}
              </View>
            </Pressable>
          )}
        />
      ) : null}

      <View style={styles.paginacao}>
        {paginas.map((p, i) => (
          <View key={p.id} style={[styles.ponto, i === indice && styles.pontoActivo]} />
        ))}
      </View>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { backgroundColor: cores.promoSoft },
  pagina: {
    paddingHorizontal: espacamento.lg,
    paddingVertical: espacamento.xs,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
  },
  iconeWrap: {
    width: 60, height: 60, borderRadius: raio.full, borderWidth: 2, borderColor: cores.primaryText, backgroundColor: cores.primaryText + '1F',
    alignItems: 'center', justifyContent: 'center', marginRight: espacamento.md,
  },
  textos: { flex: 1 },
  legenda: { color: cores.textSecondary, marginTop: 1 },
  barraFundo: {
    height: 6, borderRadius: raio.full, backgroundColor: cores.primaryLight,
    marginTop: espacamento.sm, overflow: 'hidden',
  },
  barraPreenchida: { height: 6, borderRadius: raio.full, backgroundColor: cores.primary },
  paginacao: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    paddingBottom: espacamento.md, gap: espacamento.xs,
  },
  ponto: { width: 7, height: 7, borderRadius: raio.full, backgroundColor: cores.primaryLight },
  pontoActivo: { backgroundColor: cores.primary },
});
