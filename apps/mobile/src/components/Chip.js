import React, { useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Chip de filtro (pílula). Inactivo: `surfaceAlt`; activo: vermelho da marca
 * com texto branco. É o ÚNICO sítio com este estilo - usa-o em qualquer lista
 * de filtros para não haver cópias que divirjam.
 *
 * <Chip label="Corrida" activo={filtro === 'CORRIDA'} onPress={() => ...} />
 */
export default function Chip({ label, activo = false, onPress, style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, activo && styles.chipActivo, style]}
      accessibilityRole="button"
      accessibilityState={{ selected: activo }}>
      <Text style={[tipografia.bodySmall, activo && styles.textoActivo]}>{label}</Text>
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  chip: {
    paddingHorizontal: espacamento.md,
    paddingVertical: espacamento.sm,
    borderRadius: raio.full,
    backgroundColor: cores.surfaceAlt,
    marginRight: espacamento.sm,
  },
  chipActivo: { backgroundColor: cores.primary },
  textoActivo: { color: cores.textOnPrimary },
});
