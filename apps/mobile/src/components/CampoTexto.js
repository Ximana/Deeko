import React, { useState, useMemo } from 'react';
import { View, TextInput, StyleSheet, Pressable } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

export default function CampoTexto({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  error,
  icon,
  keyboardType = 'default',
  autoCapitalize = 'none',
  style,
  inputStyle,
  ...rest
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [focado, setFocado] = useState(false);
  const isPassword = secureTextEntry;

  return (
    <View style={[styles.wrapper, style]}>
      {label ? <Text style={[tipografia.subtitle, styles.label]}>{label}</Text> : null}
      <View
        style={[
          styles.inputRow,
          rest.multiline && styles.inputRowMultiline,
          focado && styles.inputRowFocado,
          error && styles.inputRowErro,
        ]}>
        {icon ? <Icone name={icon} size={18} color={cores.textMuted} style={styles.icon} /> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={cores.textMuted}
          secureTextEntry={isPassword && !mostrarSenha}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          onFocus={() => setFocado(true)}
          onBlur={() => setFocado(false)}
          textAlignVertical={rest.multiline ? 'top' : 'center'}
          style={[tipografia.body, styles.input, rest.multiline && styles.inputMultiline, inputStyle]}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setMostrarSenha(v => !v)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}>
            <Icone name={mostrarSenha ? 'eye-off' : 'eye'} size={18} color={cores.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={[tipografia.caption, styles.error]}>{error}</Text> : null}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  wrapper: { marginBottom: espacamento.lg },
  label: { marginBottom: espacamento.sm },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: cores.surfaceAlt,
    borderRadius: raio.md,
    paddingHorizontal: espacamento.md,
    height: 52,
  },
  inputRowFocado: { backgroundColor: cores.primarySoft },
  inputRowErro: { backgroundColor: cores.errorSoft },
  inputRowMultiline: { height: undefined, minHeight: 96, alignItems: 'flex-start', paddingVertical: espacamento.sm },
  icon: { marginRight: espacamento.sm },
  input: { flex: 1, color: cores.textPrimary, height: '100%' },
  inputMultiline: { height: undefined, flex: 1 },
  error: { color: cores.error, marginTop: espacamento.xs },
});
