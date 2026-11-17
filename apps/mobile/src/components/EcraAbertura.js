import React, { useEffect, useRef, useMemo } from 'react';
import { View, Image, Animated, StyleSheet, Easing } from 'react-native';
import BootSplash from 'react-native-bootsplash';
import Text from './Texto';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';

// Logótipo real da Deeko (traçado a partir da arte fornecida). Existem duas
// cores prontas - o componente escolhe sozinho consoante o tema activo:
// preto da marca sobre fundo claro, branco sobre fundo escuro.
// Para actualizar o desenho no futuro, ver docs/INSTRUCOES_IMAGENS.md.
// Logótipo completo "deeko sport" (o mesmo do splash nativo).
const logoPreto = require('../assets/images/logo-deeko-app-preto.png');
const logoBranco = require('../assets/images/logo-deeko-app-branco.png');
// Proporção real do ficheiro (altura ÷ largura = 1053 ÷ 2837) - mantém o
// logótipo sempre nítido e sem distorção, seja qual for a largura escolhida.
const PROPORCAO_LOGO = 0.3712;

/**
 * Splash screen funcional da app - mostrado enquanto a sessão é verificada
 * (ver NavegadorRaiz) e sempre pelo menos durante um curto período mínimo,
 * para a marca ser sempre visível mesmo quando a verificação é instantânea.
 *
 * Este é o splash ao nível de JavaScript. Antes dele, e para não haver um ecrã em branco
 * enquanto o bundle de JS arranca, existe um splash NATIVO (react-native-bootsplash) com o
 * mesmo logótipo; este componente esconde-o assim que aparece. Ver docs/CONFIGURAR_SPLASH.md.
 */
export default function EcraAbertura() {
  const { cores, escuro } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.85)).current;
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    // O splash JS já está desenhado: esconde o splash nativo com um fade (sem "salto").
    BootSplash.hide({ fade: true }).catch(() => {});

    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 480, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }),
    ]).start();

    const pulsar = (valor, atraso) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(valor, {
            toValue: 1,
            duration: 420,
            delay: atraso,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(valor, {
            toValue: 0.3,
            duration: 420,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      );

    const animacoes = [pulsar(dot1, 0), pulsar(dot2, 140), pulsar(dot3, 280)];
    animacoes.forEach(a => a.start());
    return () => animacoes.forEach(a => a.stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.logoWrap, { opacity, transform: [{ scale }] }]}>
        <Image
          source={escuro ? logoBranco : logoPreto}
          style={styles.logoImagem}
          resizeMode="contain"
          accessibilityLabel="Deeko"
        />
        <Text style={[tipografia.bodySmall, styles.tagline]}>Cada passo conta</Text>
      </Animated.View>

      <View style={styles.dotsRow}>
        <Animated.View style={[styles.dot, { opacity: dot1 }]} />
        <Animated.View style={[styles.dot, { opacity: dot2 }]} />
        <Animated.View style={[styles.dot, { opacity: dot3 }]} />
      </View>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: cores.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoWrap: { alignItems: 'center', justifyContent: 'center' },
  logoImagem: { width: 240, height: 240 * PROPORCAO_LOGO },
  tagline: { color: cores.textSecondary, marginTop: espacamento.md },
  dotsRow: { flexDirection: 'row', position: 'absolute', bottom: espacamento.xxxl },
  dot: { width: 8, height: 8, borderRadius: raio.full, backgroundColor: cores.primary, marginHorizontal: 4 },
});
