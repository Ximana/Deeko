import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { useTema } from '../context/ContextoTema';

const LARGURA = 54;
const ALTURA = 28;
const BORDA = 3;
const BOLA = ALTURA - BORDA * 2 - 6;

/**
 * Interruptor da marca: pílula com contorno vermelho e uma bola que desliza.
 * Ligado: bola à direita. Segue o tema - a bola é branca no escuro e vermelha
 * no claro (fica sempre visível sobre o fundo).
 */
export default function InterruptorMarca({ valor, onChange, accessibilityLabel }) {
  const { cores, escuro } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const posicao = useRef(new Animated.Value(valor ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(posicao, { toValue: valor ? 1 : 0, duration: 160, useNativeDriver: true }).start();
  }, [valor, posicao]);

  const deslocamento = LARGURA - BORDA * 2 - BOLA - 6;

  return (
    <Pressable
      onPress={() => onChange?.(!valor)}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityState={{ checked: !!valor }}
      accessibilityLabel={accessibilityLabel}
      style={styles.pista}>
      <Animated.View
        style={[
          styles.bola,
          { backgroundColor: escuro ? cores.white : cores.primary, opacity: valor ? 1 : 0.55 },
          { transform: [{ translateX: posicao.interpolate({ inputRange: [0, 1], outputRange: [0, deslocamento] }) }] },
        ]}
      />
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  pista: {
    width: LARGURA, height: ALTURA, borderRadius: ALTURA / 2, borderWidth: BORDA, borderColor: cores.primaryText,
    backgroundColor: cores.background, justifyContent: 'center', paddingHorizontal: 3,
  },
  bola: { width: BOLA, height: BOLA, borderRadius: BOLA / 2 },
});
