import React, { useRef, useMemo, useState } from 'react';
import { View, TextInput, Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Campo de código de verificação (OTP): N caixas visuais alimentadas por
 * um único TextInput escondido - o que permite colar o código e funciona
 * com o preenchimento automático de SMS (iOS/Android).
 */
export default function CampoCodigo({ value, onChangeText, comprimento = 6, error, autoFocus = true }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const inputRef = useRef(null);
  const [focado, setFocado] = useState(false);

  const aoAlterar = texto => onChangeText(texto.replace(/\D/g, '').slice(0, comprimento));

  return (
    <View>
      <Pressable onPress={() => inputRef.current?.focus()} style={styles.row} accessibilityLabel="Código de verificação">
        {Array.from({ length: comprimento }).map((_, i) => {
          const activa = focado && (i === value.length || (i === comprimento - 1 && value.length === comprimento));
          return (
            <View key={i} style={[styles.caixa, activa && styles.caixaActiva, error && styles.caixaErro]}>
              <Text style={[tipografia.h2, styles.digito]}>{value[i] ?? ''}</Text>
            </View>
          );
        })}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={aoAlterar}
          keyboardType="number-pad"
          maxLength={comprimento}
          autoFocus={autoFocus}
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          onFocus={() => setFocado(true)}
          onBlur={() => setFocado(false)}
          caretHidden
          style={styles.inputEscondido}
        />
      </Pressable>
      {error ? <Text style={[tipografia.caption, styles.error]}>{error}</Text> : null}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  caixa: {
    flex: 1,
    height: 58,
    marginHorizontal: 4,
    borderRadius: raio.md,
    backgroundColor: cores.surfaceAlt,
    borderWidth: 1.5,
    borderColor: cores.transparent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caixaActiva: { borderColor: cores.primaryText, backgroundColor: cores.primarySoft },
  caixaErro: { backgroundColor: cores.errorSoft },
  digito: { textAlign: 'center' },
  // Cobre as caixas (invisível) para capturar toque/foco e o autofill.
  inputEscondido: { ...StyleSheet.absoluteFillObject, opacity: 0.02, color: 'transparent' },
  error: { color: cores.error, marginTop: espacamento.sm, textAlign: 'center' },
});
