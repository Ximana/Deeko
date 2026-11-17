import React, { useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Atalho horizontal (ícone + rótulo) usado em linhas de acções rápidas,
 * ex.: Conquistas / Níveis / Ranking, ou Amigos / Ranking.
 */
export default function AtalhoCartao({ icon, label, onPress, style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  return (
    <Pressable onPress={onPress} style={[styles.tile, style]}>
      <Icone name={icon} size={16} color={cores.primaryDark} />
      <Text style={[tipografia.bodySmall, styles.label]}>{label}</Text>
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  tile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: espacamento.md,
    borderRadius: raio.md,
    backgroundColor: cores.primarySoft,
    marginRight: espacamento.sm,
  },
  label: { marginLeft: espacamento.xs, color: cores.primaryDark, fontFamily: tipografia.fontFamily.medium },
});
