import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { espacamento, raio } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Indicador de página minimalista - o ponto activo estica em pílula.
 */
export default function PontosPaginacao({ total, indiceActivo }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  return (
    <View style={styles.row}>
      {Array.from({ length: total }).map((_, i) => (
        <View key={i} style={[styles.dot, i === indiceActivo && styles.dotActivo]} />
      ))}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: {
    width: 8,
    height: 8,
    borderRadius: raio.full,
    backgroundColor: cores.primaryLight,
    marginRight: espacamento.xs,
  },
  dotActivo: {
    width: 22,
    backgroundColor: cores.primary,
  },
});
