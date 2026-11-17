import React, { useMemo } from 'react';
import { Pressable, StyleSheet, ActivityIndicator, View } from 'react-native';
import Text from './Texto';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Botão base da app.
 * variant: 'primary' | 'secondary' | 'ghost' | 'danger'
 * size: 'md' | 'sm'
 */
export default function Botao({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  icon = null,
  style,
  fullWidth = true,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        size === 'sm' && styles.sm,
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}>
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator color={variant === 'primary' ? cores.textOnPrimary : cores.primaryText} />
        ) : (
          <>
            {icon}
            <Text
              style={[
                styles.label,
                variant === 'primary' && styles.labelOnPrimary,
                variant === 'secondary' && styles.labelSecondary,
                variant === 'ghost' && styles.labelGhost,
                variant === 'danger' && styles.labelDanger,
                icon && { marginLeft: espacamento.sm },
              ]}>
              {title}
            </Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  base: {
    height: 52,
    borderRadius: raio.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espacamento.lg,
  },
  sm: {
    height: 40,
    borderRadius: raio.sm,
    paddingHorizontal: espacamento.md,
  },
  fullWidth: { alignSelf: 'stretch' },
  content: { flexDirection: 'row', alignItems: 'center' },
  primary: { backgroundColor: cores.primary },
  secondary: { backgroundColor: cores.primarySoft },
  ghost: { backgroundColor: cores.transparent },
  danger: { backgroundColor: cores.errorSoft },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
  label: { ...tipografia.button },
  labelOnPrimary: { color: cores.textOnPrimary },
  labelSecondary: { color: cores.primaryDark },
  labelGhost: { color: cores.textSecondary },
  labelDanger: { color: cores.error },
});
