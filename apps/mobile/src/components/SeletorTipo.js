import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';

export const TIPOS_ACTIVIDADE = [
  { chave: 'CORRIDA', label: 'Kibidi', icon: 'trending-up' },
  { chave: 'CICLISMO', label: 'Pedalada', icon: 'wind' },
  { chave: 'CAMINHADA', label: 'Matutinar', icon: 'map-pin' },
];

/**
 * Selector do tipo de actividade (Kibidi / Pedalada / Matutinar). É partilhado
 * pelos formulários de Evento e de Matanga para ficarem sempre iguais.
 */
export default function SeletorTipo({ valor, onChange, style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  return (
    <View style={[styles.linha, style]}>
      {TIPOS_ACTIVIDADE.map(item => {
        const activo = valor === item.chave;
        return (
          <Pressable
            key={item.chave}
            onPress={() => onChange(item.chave)}
            style={[styles.chip, activo && styles.chipActivo]}
            accessibilityRole="button"
            accessibilityState={{ selected: activo }}>
            <Icone name={item.icon} size={16} color={activo ? cores.textOnPrimary : cores.textPrimary} />
            <Text style={[tipografia.bodySmall, styles.label, activo && { color: cores.textOnPrimary }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  linha: { flexDirection: 'row', flexWrap: 'wrap', gap: espacamento.sm, marginBottom: espacamento.lg },
  chip: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: espacamento.md, paddingVertical: espacamento.sm,
    borderRadius: raio.full, backgroundColor: cores.surfaceAlt,
  },
  chipActivo: { backgroundColor: cores.primary },
  label: { marginLeft: espacamento.xs },
});
