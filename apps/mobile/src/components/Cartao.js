import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { raio, espacamento } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Cartão base - design flat: sem sombra, sem borda. A separação do
 * fundo vem só do tom subtil de `cores.surface`, que é sempre um
 * pouco diferente de `cores.background` (ver theme/cores.js).
 */
export default function Cartao({ children, onPress, style, padded = true, accessibilityLabel, accessibilityHint }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const content = (
    <View style={[styles.base, padded && styles.padded, style]}>
      {children}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}>
      {content}
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  base: {
    backgroundColor: cores.surface,
    borderRadius: raio.lg,
  },
  padded: { padding: espacamento.lg },
  pressed: { opacity: 0.9 },
});
