import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Texto';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

export default function Separador({ label }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  if (!label) return <View style={styles.line} />;
  return (
    <View style={styles.row}>
      <View style={styles.line} />
      <Text style={[tipografia.caption, styles.label]}>{label}</Text>
      <View style={styles.line} />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginVertical: espacamento.lg },
  line: { flex: 1, height: 1, backgroundColor: cores.divider },
  label: { color: cores.textMuted, marginHorizontal: espacamento.md },
});
