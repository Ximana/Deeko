import React, { useMemo } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Linha de opção seleccionável (rádio) - usada nos ecrãs de preferências
 * do onboarding (ver EcraActividadePrincipal e EcraObjectivo), onde o
 * utilizador escolhe uma única opção de uma lista curta.
 */
export default function OpcaoSeleccionavel({
  icon,
  iconSet = 'feather',
  label,
  seleccionado = false,
  onPress,
  // `multiplo`: mostra uma caixa (checkbox) em vez do círculo (rádio) -
  // para listas onde se pode escolher mais do que uma opção.
  multiplo = false,
  // `desactivado`: opção indisponível (ex.: limite de escolhas atingido).
  desactivado = false,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);

  return (
    <Pressable
      onPress={onPress}
      disabled={desactivado}
      style={({ pressed }) => [
        styles.row,
        seleccionado && styles.rowActiva,
        desactivado && styles.rowDesactivada,
        pressed && styles.pressed,
      ]}
      accessibilityRole={multiplo ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: seleccionado, disabled: desactivado }}
      accessibilityLabel={label}>
      {icon ? (
        <View style={[styles.iconeWrap, seleccionado && styles.iconeWrapActivo]}>
          <Icone
            name={icon}
            set={iconSet}
            size={20}
            color={seleccionado ? cores.textOnPrimary : cores.textPrimary}
          />
        </View>
      ) : null}
      <Text style={[tipografia.subtitle, styles.label, seleccionado && styles.labelActivo]}>
        {label}
      </Text>
      {multiplo ? (
        <View style={[styles.caixa, seleccionado && styles.caixaActiva]}>
          {seleccionado ? <Icone name="check" size={14} color={cores.textOnPrimary} /> : null}
        </View>
      ) : (
        <View style={[styles.radio, seleccionado && styles.radioActivo]}>
          {seleccionado ? <View style={styles.radioMiolo} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: espacamento.sm + 2,
    paddingHorizontal: espacamento.md,
    borderRadius: raio.md,
    backgroundColor: cores.surfaceAlt,
    borderWidth: 1.5,
    borderColor: cores.transparent,
    marginBottom: espacamento.sm,
  },
  rowActiva: {
    backgroundColor: cores.primarySoft,
    borderColor: cores.primaryText,
  },
  rowDesactivada: { opacity: 0.4 },
  pressed: { opacity: 0.85 },
  iconeWrap: {
    width: 40,
    height: 40,
    borderRadius: raio.full,
    backgroundColor: cores.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: espacamento.md,
  },
  iconeWrapActivo: { backgroundColor: cores.primary },
  label: { flex: 1, color: cores.textPrimary },
  labelActivo: { fontFamily: tipografia.fontFamily.semiBold, color: cores.primaryDark },
  radio: {
    width: 22,
    height: 22,
    borderRadius: raio.full,
    borderWidth: 2,
    borderColor: cores.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caixa: {
    width: 22,
    height: 22,
    borderRadius: raio.sm,
    borderWidth: 2,
    borderColor: cores.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caixaActiva: { borderColor: cores.primaryText, backgroundColor: cores.primary },
  radioActivo: { borderColor: cores.primaryText },
  radioMiolo: { width: 11, height: 11, borderRadius: raio.full, backgroundColor: cores.primary },
});