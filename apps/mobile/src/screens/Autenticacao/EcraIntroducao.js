import React, { useMemo } from 'react';
import { View, StyleSheet, Dimensions, Pressable, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Texto as Text, MarcaApp, VistaFade } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { insetInferior } from '../../config/publicidade';

const { width } = Dimensions.get('window');

// Mesmo padrão decorativo de quadrados usado no cabeçalho de marca e nos
// outros ecrãs de autenticação (ver src/components/CabecalhoMarca.js).
const padraoQuadrados = require('../../assets/images/padrao-quadrados-login.png');

/**
 * Ecrã inicial do onboarding: só o ecrã de marca (logótipo + "Join the
 * movement"). "COMEÇAR" leva directamente ao Login, que já tem a opção de
 * criar conta. (Os antigos slides "Treina do teu jeito", "Cada treino tem
 * valor" e "Melhor com amigos" foram removidos.)
 */
export default function EcraIntroducao({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insetInferior(insets) + espacamento.lg }]}>
      <View style={styles.topo}>
        <Image source={padraoQuadrados} style={styles.padrao} resizeMode="contain" accessibilityLabel="" />
      </View>

      <VistaFade style={styles.centro}>
        <MarcaApp width={width * 0.72} corFixa="preto" />
        <Text style={[tipografia.h3, styles.tagline]}>JOIN THE MOVEMENT</Text>
      </VistaFade>

      <View style={styles.footer}>
        <Pressable
          onPress={() => navigation.navigate(ROTAS.LOGIN)}
          style={styles.comecarPill}
          accessibilityRole="button"
          accessibilityLabel="Começar">
          <Text style={[tipografia.button, styles.comecarTexto]}>COMEÇAR</Text>
        </Pressable>
      </View>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.background },
  // Sem padding à direita: o padrão fica colado à margem do ecrã.
  topo: { alignItems: 'flex-end' },
  padrao: { width: width * 0.34, height: width * 0.34 },
  centro: { flex: 1, justifyContent: 'center', paddingHorizontal: espacamento.xl },
  tagline: {
    marginTop: espacamento.md,
    color: cores.textPrimary,
    fontFamily: tipografia.fontFamily.extraBold,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  footer: { paddingHorizontal: espacamento.xl, alignItems: 'flex-end' },
  comecarPill: {
    backgroundColor: cores.primary,
    borderRadius: raio.full,
    paddingHorizontal: espacamento.xl,
    paddingVertical: espacamento.md,
    marginTop: espacamento.xxl,
  },
  comecarTexto: { color: cores.textOnPrimary, letterSpacing: 0.5 },
});
