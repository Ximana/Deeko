import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { VISIBILIDADE, ROTULO_VISIBILIDADE } from '../utils/social';

/**
 * "Quem pode ver": só amigos ou público. Quem tem o perfil privado (Definições) fica sempre em "Só amigos"
 * (o servidor também o impõe) - nesse caso passa `bloqueado`.
 */
export default function SeletorVisibilidade({ valor, onMudar, bloqueado = false }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const opcoes = [
    { chave: VISIBILIDADE.AMIGOS, icone: 'users' },
    { chave: VISIBILIDADE.PUBLICA, icone: 'globe' },
  ];
  return (
    <View style={styles.linha} accessibilityRole="radiogroup">
      {opcoes.map(o => {
        const activo = (bloqueado ? VISIBILIDADE.AMIGOS : valor) === o.chave;
        const desligado = bloqueado && o.chave === VISIBILIDADE.PUBLICA;
        return (
          <Pressable
            key={o.chave}
            disabled={desligado}
            onPress={() => onMudar?.(o.chave)}
            style={[styles.pilula, activo && { backgroundColor: cores.primary }, desligado && { opacity: 0.4 }]}
            accessibilityRole="radio"
            accessibilityLabel={ROTULO_VISIBILIDADE[o.chave]}
            accessibilityState={{ selected: activo, disabled: desligado }}>
            <Icone name={o.icone} size={13} color={activo ? cores.textOnPrimary : cores.primaryText} />
            <Text style={[tipografia.caption, { color: activo ? cores.textOnPrimary : cores.primaryText, marginLeft: 4 }]}>{ROTULO_VISIBILIDADE[o.chave]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  linha: { flexDirection: 'row', columnGap: espacamento.sm },
  pilula: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: cores.primaryText, borderRadius: raio.full,
    paddingHorizontal: espacamento.md, paddingVertical: 4,
  },
});
