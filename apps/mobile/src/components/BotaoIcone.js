import React, { useMemo } from 'react';
import { raio } from '../theme';
import { Pressable, View, StyleSheet } from 'react-native';
import Icone from './Icone';
import { useTema } from '../context/ContextoTema';

/**
 * Botão circular de ícone - usado para acções secundárias no cabeçalho
 * (voltar, notificações, partilhar, etc.). Mantém o mesmo tratamento visual
 * em toda a app: fundo neutro suave, sem borda, totalmente arredondado.
 */
export default function BotaoIcone({
  name,
  onPress,
  size = 40,
  iconSize = 20,
  color,
  badge = false,
  style,
  accessibilityLabel,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const corFinal = color ?? cores.textPrimary;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      // Botão só com ícone: sem accessibilityLabel, um leitor de ecrã não
      // consegue anunciar para que serve. Se quem chama não indicar um
      // rótulo, cai no nome do ícone (Feather) em vez de ficar mudo.
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? name}
      style={[styles.base, { width: size, height: size, borderRadius: size / 2 }, style]}>
      <Icone name={name} size={iconSize} color={corFinal} />
      {badge ? <View style={styles.badge} /> : null}
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  base: {
    backgroundColor: cores.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: raio.full,
    backgroundColor: cores.primary,
  },
});
