import React, { useMemo, useState } from 'react';
import { View, TextInput, Pressable, StyleSheet } from 'react-native';
import Icone from './Icone';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Campo de pesquisa (pílula): lupa à esquerda, texto, e um "x" para limpar
 * quando há texto. Mesmo tratamento visual dos outros campos da app
 * (fundo `surfaceAlt`, passa a `primarySoft` quando focado).
 *
 * <CampoPesquisa value={q} onChangeText={setQ} onSubmit={guardar} autoFocus />
 */
export default function CampoPesquisa({
  value,
  onChangeText,
  onSubmit,
  onClear,
  placeholder = 'Pesquisar',
  autoFocus = false,
  style,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [focado, setFocado] = useState(false);

  return (
    <View style={[styles.linha, focado && styles.linhaFocada, style]}>
      <Icone name="search" size={18} color={cores.textMuted} style={styles.lupa} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={cores.textMuted}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        selectionColor={cores.primaryText}
        onFocus={() => setFocado(true)}
        onBlur={() => setFocado(false)}
        accessibilityLabel="Campo de pesquisa"
        style={[tipografia.body, styles.input]}
      />
      {value?.length > 0 ? (
        <Pressable
          onPress={onClear ?? (() => onChangeText?.(''))}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Limpar pesquisa">
          <Icone name="x-circle" size={18} color={cores.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  linha: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingHorizontal: espacamento.md,
    borderRadius: raio.full,
    backgroundColor: cores.surfaceAlt,
  },
  linhaFocada: { backgroundColor: cores.primarySoft },
  lupa: { marginRight: espacamento.sm },
  input: { flex: 1, color: cores.textPrimary, paddingVertical: 0, height: '100%' },
});
