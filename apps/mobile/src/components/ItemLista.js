import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

export default function ItemLista({
  left = null,
  title,
  subtitle,
  right = null,
  onPress,
  showChevron = false,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.row, pressed && onPress && styles.pressed]}>
      {left ? <View style={styles.left}>{left}</View> : null}
      <View style={styles.center}>
        <Text style={tipografia.subtitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[tipografia.bodySmall, styles.subtitle]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {showChevron ? (
        <Icone name="chevron-right" size={18} color={cores.textMuted} style={{ marginLeft: espacamento.xs }} />
      ) : null}
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: espacamento.md,
  },
  left: { marginRight: espacamento.md },
  center: { flex: 1 },
  subtitle: { color: cores.textSecondary, marginTop: 2 },
  pressed: { opacity: 0.7 },
});
