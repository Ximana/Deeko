import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import Texto from './Texto';
import Icone from './Icone';
import { useTema } from '../context/ContextoTema';
import { espacamento, raio, tipografia } from '../theme';

/** Botão de início de sessão com uma conta externa (Google, Apple). */
export default function BotaoSocial({ label, icone, conjuntoIcone, onPress, loading = false, disabled = false, style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const inactivo = disabled || loading;

  return (
    <Pressable
      style={[styles.botao, inactivo && styles.inactivo, style]}
      onPress={onPress}
      disabled={inactivo}
      accessibilityRole="button"
      accessibilityLabel={`Continuar com ${label}`}
      accessibilityState={{ disabled: inactivo, busy: loading }}>
      {loading ? (
        <ActivityIndicator size="small" color={cores.textPrimary} />
      ) : (
        <Icone name={icone} set={conjuntoIcone} size={conjuntoIcone ? 20 : 18} color={cores.textPrimary} />
      )}
      <Texto style={[tipografia.subtitle, styles.label]}>{label}</Texto>
    </Pressable>
  );
}

const criarEstilos = cores =>
  StyleSheet.create({
    botao: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      height: 52,
      borderRadius: raio.md,
      backgroundColor: cores.surfaceAlt,
    },
    inactivo: { opacity: 0.6 },
    label: { marginLeft: espacamento.sm },
  });
