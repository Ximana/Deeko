import React, { useMemo, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Linha com título que expande/recolhe o texto por baixo (ex.: cada ponto do
 * regulamento de um evento). `inicialAberta` define o estado de partida.
 */
export default function SeccaoRecolhivel({ titulo, children, inicialAberta = false, ultima = false }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [aberta, setAberta] = useState(inicialAberta);

  return (
    <View style={[styles.raiz, !ultima && styles.separador]}>
      <Pressable
        onPress={() => setAberta(a => !a)}
        style={styles.cabecalho}
        accessibilityRole="button"
        accessibilityState={{ expanded: aberta }}>
        <Text style={[tipografia.subtitle, { flex: 1 }]}>{titulo}</Text>
        <Icone name={aberta ? 'chevron-up' : 'chevron-down'} size={18} color={cores.textMuted} />
      </Pressable>
      {aberta ? <View style={styles.corpo}>{children}</View> : null}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { paddingVertical: espacamento.sm },
  separador: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: cores.divider },
  cabecalho: { flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.xs },
  corpo: { paddingTop: espacamento.xs, paddingBottom: espacamento.xs },
});
