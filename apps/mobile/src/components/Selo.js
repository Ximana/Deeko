import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Texto';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/** tone: 'primary' | 'neutral' | 'error' */
export default function Selo({ label, tone = 'primary' }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  return (
    <View style={[styles.base, styles[tone]]}>
      <Text style={[tipografia.caption, styles[`text_${tone}`]]}>{label}</Text>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  base: {
    paddingHorizontal: espacamento.sm,
    paddingVertical: 4,
    borderRadius: raio.full,
    alignSelf: 'flex-start',
  },
  primary: { backgroundColor: cores.primarySoft },
  neutral: { backgroundColor: cores.surfaceAlt },
  error: { backgroundColor: cores.errorSoft },
  text_primary: { color: cores.primaryDark },
  text_neutral: { color: cores.textSecondary },
  text_error: { color: cores.error },
});
