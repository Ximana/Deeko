import React, { useEffect, useRef, useState, useMemo } from 'react';
import { NavigationContainer, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native';
import { View, Animated, StyleSheet } from 'react-native';
import { useAutenticacao } from '../context/ContextoAutenticacao';
import { useTema } from '../context/ContextoTema';
import { EcraAbertura, BannerPublicidade } from '../components';
import NavegadorAutenticacao from './NavegadorAutenticacao';
import NavegadorPilhaRaiz from './NavegadorPilhaRaiz';
import { configurarListenerNotificacoes } from '../services/notificacaoActividade';
import { registarEcra } from '../services/firebase/telemetria';
import { iniciarPush } from '../services/notificacoesPush';
import { iniciarLigacoes } from '../services/ligacoes';
import { dominioLinks } from '../services/firebase/inicializacao';
import { executarLigacaoPendente, registarNavegador } from '../utils/notificacoesLigacao';

// Referência global de navegação - permite navegar a partir de sítios
// fora da árvore de componentes (ex.: ao tocar na notificação persistente
// da actividade em curso). Ver src/services/notificacaoActividade.js.
export const navigationRef = createNavigationContainerRef();

// Tempo mínimo (ms) que o splash fica visível, mesmo que a sessão seja
// verificada instantaneamente - garante que a marca é sempre vista.
const TEMPO_MINIMO_SPLASH = 1100;
const DURACAO_FADE_SAIDA = 280;

// Tema de navegação: acompanha as cores do tema activo (claro/escuro).
// A chave "colors" tem de se chamar assim - é a forma exigida pelo
// react-navigation, não é a nossa paleta.
const criarTemaNavegacao = cores => ({
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: cores.background,
    primary: cores.primary,
    card: cores.background,
    border: cores.border,
    text: cores.textPrimary,
  },
});

export default function NavegadorRaiz() {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const temaNavegacao = useMemo(() => criarTemaNavegacao(cores), [cores]);
  const { aVerificarSessao, autenticado } = useAutenticacao();
  const [tempoMinimoPassou, setTempoMinimoPassou] = useState(false);
  const [splashMontado, setSplashMontado] = useState(true);
  const opacidadeSplash = useRef(new Animated.Value(1)).current;
  const ecraAnterior = useRef(null);

  // Analytics: regista a mudança de ecrã (só o NOME da rota, nunca parâmetros).
  const aoMudarEcra = () => {
    // Fase 8: um toque numa notificação com a app fechada chega antes da navegação e da sessão estarem prontas;
    // o destino fica pendente e abre-se logo que as abas existam.
    executarLigacaoPendente();
    const nome = navigationRef.getCurrentRoute()?.name;
    if (nome && nome !== ecraAnterior.current) {
      ecraAnterior.current = nome;
      registarEcra(nome);
    }
  };

  useEffect(() => {
    const id = setTimeout(() => setTempoMinimoPassou(true), TEMPO_MINIMO_SPLASH);
    return () => clearTimeout(id);
  }, []);

  // Liga os toques na notificação da actividade em curso à navegação -
  // ver src/services/notificacaoActividade.js.
  useEffect(() => configurarListenerNotificacoes(), []);

  // Fase 8 - push (FCM): mostra os avisos com a app aberta e leva o toque ao ecrã certo. Ver
  // src/services/notificacoesPush.js e src/utils/notificacoesLigacao.js.
  const autenticadoRef = useRef(autenticado);
  autenticadoRef.current = autenticado;
  useEffect(() => {
    registarNavegador(navigationRef);
    return iniciarPush({ estaAutenticado: () => autenticadoRef.current });
  }, []);
  useEffect(() => {
    if (autenticado) executarLigacaoPendente();
  }, [autenticado]);

  // Fase 14 - deep links (convites e publicações partilhadas): Universal Links / App Links do domínio do ambiente e deeko://.
  useEffect(() => iniciarLigacoes({ dominios: [dominioLinks()], estaAutenticado: () => autenticadoRef.current }), []);

  const prontoParaEsconder = !aVerificarSessao && tempoMinimoPassou;

  useEffect(() => {
    if (prontoParaEsconder && splashMontado) {
      Animated.timing(opacidadeSplash, {
        toValue: 0,
        duration: DURACAO_FADE_SAIDA,
        useNativeDriver: true,
      }).start(() => setSplashMontado(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prontoParaEsconder]);

  return (
    <View style={styles.container}>
      {/* A navegação já monta por baixo do splash, para não haver "flash"
          de conteúdo nem perda de estado quando o splash desaparece. */}
      <View style={styles.container}>
        <NavigationContainer
          ref={navigationRef}
          theme={temaNavegacao}
          onReady={aoMudarEcra}
          onStateChange={aoMudarEcra}>
          {autenticado ? <NavegadorPilhaRaiz /> : <NavegadorAutenticacao />}
        </NavigationContainer>
      </View>

      {/* Espaço de publicidade - por baixo de tudo (menu inferior incluído),
          em todas as telas. Liga/desliga em src/config/publicidade.js. */}
      <BannerPublicidade />

      {splashMontado ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: opacidadeSplash }]} pointerEvents="none">
          <EcraAbertura />
        </Animated.View>
      ) : null}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { flex: 1 },
});
