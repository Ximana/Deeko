import React, { useMemo, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable, Animated, Easing, PanResponder } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Texto as Text, Icone, CabecalhoMarca } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { estiloFolha } from '../../theme/folha';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { trofeus as trofeusDemo, totalTrofeus as totalDemo } from '../../utils/dadosSimulados';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import useConquistas from '../../utils/useConquistas';

// Alturas (fechada/aberta) da folha de acções rápidas ancorada ao fundo do
// ecrã. Fixas em vez de calculadas a partir da altura do ecrã - simples e
// previsível para uma grelha 2x2 que não muda de tamanho.
const ALTURA_FECHADA = 44;
const ALTURA_ABERTA = 330;
const CURSO = ALTURA_ABERTA - ALTURA_FECHADA; // distância total que a folha percorre

// Acções rápidas da folha - "Babulo" é o nome da opção que abre os desafios.
// "Matanga" é a gíria local para um convívio
// entre amigos, e é o nome usado na app para os clubes de treino (grupos
// que se juntam para treinar juntos, não a lista de amigos individual,
// que continua acessível a partir da aba Social).
const ACCOES = [
  { id: 'desafios', label: 'Babulo', icon: 'target', iconSet: 'materialCommunity' },
  { id: 'matanga', label: 'Matanga', icon: 'account-group', iconSet: 'materialCommunity' },
  { id: 'classificacoes', label: 'Classificações', icon: 'podium', iconSet: 'materialCommunity' },
  { id: 'eventos', label: 'Eventos', icon: 'ticket-confirmation-outline', iconSet: 'materialCommunity' },
];

export default function EcraExplorar({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [aberto, setAberto] = useState(false);
  const { eDemo } = useAutenticacao();
  // Troféus/medalhas REAIS (Fase 6): as conquistas atribuídas pelo servidor. A sessão demo mantém a vitrine de exemplo.
  const { conquistas, obtidas } = useConquistas();
  const totalTrofeus = eDemo ? totalDemo : obtidas;
  const trofeus = eDemo
    ? trofeusDemo.map(t => ({ ...t, obtida: true }))
    : conquistas.map(c => ({ id: c.id, nome: c.titulo, icon: c.icon, iconSet: 'feather', obtida: c.obtida }));

  // 0 = folha fechada (só o puxador), 1 = folha aberta com as acções.
  // Um único valor anima altura, opacidade das acções e rotação da seta, para
  // que o toque e o deslize se comportem exactamente da mesma maneira.
  const progresso = useRef(new Animated.Value(0)).current;
  const abertoRef = useRef(false);

  const animar = (abrir) => {
    abertoRef.current = abrir;
    setAberto(abrir);
    Animated.timing(progresso, {
      toValue: abrir ? 1 : 0,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // a animar "height", que o driver nativo não suporta
    }).start();
  };

  const alternar = () => animar(!abertoRef.current);

  // Gesto (igual ao de "Pra cima deles"): deslizar para cima abre a folha e,
  // com ela aberta, deslizar para baixo fecha. A folha acompanha o dedo e, ao
  // soltar, abre/fecha conforme a velocidade ou a metade por onde passou.
  const gesto = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        const vertical = Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5;
        if (!vertical) return false;
        return abertoRef.current ? g.dy > 0 : g.dy < 0;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        progresso.stopAnimation();
      },
      onPanResponderMove: (_, g) => {
        const inicio = abertoRef.current ? 1 : 0;
        progresso.setValue(Math.min(1, Math.max(0, inicio - g.dy / CURSO)));
      },
      onPanResponderRelease: (_, g) => {
        const inicio = abertoRef.current ? 1 : 0;
        const p = Math.min(1, Math.max(0, inicio - g.dy / CURSO));
        animar(g.vy < -0.5 ? true : g.vy > 0.5 ? false : p > 0.5);
      },
      onPanResponderTerminate: () => animar(abertoRef.current),
    }),
  ).current;

  const irParaAccao = (id) => {
    if (id === 'desafios') return navigation.navigate(ROTAS.LISTA_DESAFIOS);
    if (id === 'matanga') return navigation.navigate(ROTAS.LISTA_CLUBES);
    if (id === 'classificacoes') return navigation.navigate(ROTAS.RANKING);
    return navigation.navigate(ROTAS.LISTA_EVENTOS);
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <CabecalhoMarca navigation={navigation} />

      <View style={styles.tituloRow}>
        <Text style={tipografia.h3}>Troféus/medalhas</Text>
        <Text style={tipografia.h3}>{totalTrofeus}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollConteudo} showsVerticalScrollIndicator={false}>
        <View style={styles.moldura}>
          <View style={styles.grelha}>
            {trofeus.map((item) => (
              <View key={item.id} style={[styles.celula, !item.obtida && { opacity: 0.25 }]} accessibilityLabel={item.obtida ? item.nome : `${item.nome} (por desbloquear)`}>
                <Icone set={item.iconSet} name={item.icon} size={56} color={cores.primaryText} />
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* Folha de acções rápidas - começa fechada (só o puxador) e
          levanta-se ao tocar na seta ou ao deslizar para cima, tapando a
          parte de baixo da grelha, tal como no design de referência. */}
      <Animated.View
        style={[
          styles.folha,
          {
            height: progresso.interpolate({ inputRange: [0, 1], outputRange: [ALTURA_FECHADA, ALTURA_ABERTA] }),
            paddingBottom: insets.bottom,
          },
        ]}
        {...gesto.panHandlers}>
        <Pressable
          onPress={alternar}
          style={styles.puxador}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={aberto ? 'Fechar acções rápidas' : 'Abrir acções rápidas'}>
          <View style={styles.pontinhos}>
            <View style={styles.pontinho} />
            <View style={styles.pontinho} />
            <View style={styles.pontinho} />
          </View>
          <Animated.View
            style={{
              transform: [{ rotate: progresso.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }],
            }}>
            <Icone name="chevron-up" size={20} color={cores.textPrimary} />
          </Animated.View>
        </Pressable>

        {/* As acções existem sempre; ao deslizar vão aparecendo com a folha. */}
        <Animated.View
          style={[
            styles.grelhaAccoes,
            { opacity: progresso.interpolate({ inputRange: [0.3, 1], outputRange: [0, 1], extrapolate: 'clamp' }) },
          ]}
          pointerEvents={aberto ? 'auto' : 'none'}>
          {ACCOES.map((item) => (
            <Pressable key={item.id} style={styles.pilula} onPress={() => irParaAccao(item.id)}>
              <Text style={[tipografia.h3, styles.pilulaLabel]} numberOfLines={1}>{item.label}</Text>
              <Icone set={item.iconSet} name={item.icon} size={24} color={cores.textPrimary} />
            </Pressable>
          ))}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  tituloRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: espacamento.lg, marginBottom: espacamento.md,
  },
  scrollConteudo: { paddingHorizontal: espacamento.lg, paddingBottom: ALTURA_ABERTA + espacamento.lg },
  moldura: {
    borderWidth: 1.5,
    borderColor: cores.primaryText,
    borderRadius: raio.lg,
    padding: espacamento.lg,
  },
  grelha: { flexDirection: 'row', flexWrap: 'wrap' },
  celula: {
    width: '33.33%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: espacamento.lg,
  },

  folha: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    ...estiloFolha(cores), // mesmo fundo/cantos de "Pra cima deles" e das outras folhas
    overflow: 'hidden',
  },
  puxador: { alignItems: 'center', paddingTop: espacamento.sm },
  pontinhos: { alignItems: 'center', marginBottom: 2 },
  pontinho: { width: 3, height: 3, borderRadius: raio.full, backgroundColor: cores.textPrimary, marginVertical: 1, opacity: 0.85 },
  grelhaAccoes: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between',
    paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg, gap: espacamento.md,
  },
  pilula: {
    width: '47%',
    backgroundColor: cores.surfaceAlt,
    borderWidth: 1,
    borderColor: cores.border,
    borderRadius: raio.md,
    paddingHorizontal: espacamento.md,
    paddingVertical: espacamento.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: espacamento.md,
  },
  pilulaLabel: { flexShrink: 1, marginRight: espacamento.xs },
});