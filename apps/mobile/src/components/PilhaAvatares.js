import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Avatar from './Avatar';
import { useTema } from '../context/ContextoTema';

/**
 * Pilha de avatares sobrepostos ("quem deu kule", "quem meteu dica") - o
 * truque das outras redes para dar a sensação de acumulo de gente.
 * Mostra no máximo `max` pessoas; o primeiro fica à frente (z-index maior)
 * e os seguintes "escondem-se" atrás dele.
 *
 * `pessoas`: [{ id, nome, avatarUrl }]
 */
export default function PilhaAvatares({ pessoas = [], max = 3, tamanho = 20 }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores, tamanho), [cores, tamanho]);
  const visiveis = pessoas.slice(0, max);
  if (!visiveis.length) return null;

  return (
    <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {visiveis.map((pessoa, i) => (
        <View key={pessoa.id ?? i} style={[styles.item, i > 0 && styles.sobreposto, { zIndex: visiveis.length - i }]}>
          <Avatar uri={pessoa.avatarUrl} nome={pessoa.nome} size={tamanho} iconeSemFoto />
        </View>
      ))}
    </View>
  );
}

const criarEstilos = (cores, tamanho) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  // Anel na cor do fundo, para separar visualmente cada cara da vizinha.
  item: {
    width: tamanho + 4, height: tamanho + 4, borderRadius: (tamanho + 4) / 2,
    backgroundColor: cores.background, alignItems: 'center', justifyContent: 'center',
  },
  sobreposto: { marginLeft: -Math.round(tamanho * 0.4) },
});
