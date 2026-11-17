import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { raio } from '../theme';
import { useTema } from '../context/ContextoTema';

export default function BarraProgresso({ progress = 0, height = 8, style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const pct = Math.max(0, Math.min(1, progress));
  return (
    <View style={[styles.track, { height, borderRadius: height / 2 }, style]}>
      <View
        style={[
          styles.fill,
          { width: `${pct * 100}%`, height, borderRadius: height / 2 },
        ]}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  track: {
    backgroundColor: cores.primaryLight,
    overflow: 'hidden',
    width: '100%',
  },
  fill: {
    backgroundColor: cores.primary,
  },
});
