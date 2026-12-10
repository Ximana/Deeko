import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, Keyboard, Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROTAS } from './rotas';
import { Icone, BarraActividadeEmCurso, Texto as Text } from '../components';
import { espacamento, raio, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { insetInferior } from '../config/publicidade';

import NavegadorPilhaInicio from './NavegadorPilhaInicio';
import NavegadorPilhaExplorar from './NavegadorPilhaExplorar';
import NavegadorPilhaDesafios from './NavegadorPilhaDesafios';
import NavegadorPilhaFezada from './NavegadorPilhaFezada';
import NavegadorPilhaPerfil from './NavegadorPilhaPerfil';

const Tab = createBottomTabNavigator();

// Ícone de cada separador do menu inferior, conforme o design de referência
// (tudo em traço fino, na cor da marca):
// - Mbanje: casa com porta.
// - Explorar: lupa.
// - Pra cima deles: círculo vazio (é assim no design).
// - Fezada: selo/medalha com fitas e um visto ao centro - não existe como
//   ícone único, por isso é o selo `certificate-outline` (MaterialCommunity)
//   com um `check` (Feather) sobreposto, ver `sobreposicao` e TabBarBotao.
// - Perfil: utilizador (cabeça + ombros).
// `set` omitido = Feather (o conjunto por omissão de <Icone>).
const TAMANHO_ICONE = 23;
const ALTURA_BARRA = 78; // sem a área segura inferior
const ICONE_TAB = {
  [ROTAS.TAB_INICIO]: { name: 'home' },
  [ROTAS.TAB_ACTIVIDADES]: { name: 'search' },
  [ROTAS.TAB_DESAFIOS]: { name: 'circle' },
  [ROTAS.TAB_FEZADA]: { set: 'materialCommunity', name: 'certificate-outline', sobreposicao: 'check' },
  [ROTAS.TAB_PERFIL]: { name: 'user' },
};

// Rótulos do menu inferior - "Mbanje" é o novo nome do separador Início,
// e "Pra cima deles" usa a mesma contracção informal do design de
// referência (em vez de "Para cima deles").
const LABEL_TAB = {
  [ROTAS.TAB_INICIO]: 'Mbanje',
  [ROTAS.TAB_ACTIVIDADES]: 'Explorar',
  // Quebra de linha manual: "PRA CIMA DELES" numa só linha não cabe na largura de um separador.
  [ROTAS.TAB_DESAFIOS]: 'Pra cima\ndeles',
  [ROTAS.TAB_FEZADA]: 'Fezada',
  [ROTAS.TAB_PERFIL]: 'Perfil',
};

// Ícone + rótulo em "pílula" vermelha, tudo desenhado à mão aqui (em vez
// de usar `tabBarLabel` por omissão) para reproduzir o menu do design de
// referência: ícone a solo por cima, nome sempre em maiúsculas dentro de
// uma pílula vermelha por baixo. O separador activo é indicado por um bloco
// arredondado translúcido por trás do ícone + rótulo (ver `tabActivaFundo`
// em theme/cores.js, com valores próprios para o tema claro e o escuro). Os
// inactivos têm o mesmo espaçamento, só sem fundo, para nada "saltar".
function TabBarBotao({ route, focused }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilosBotao(cores), [cores]);
  const icone = ICONE_TAB[route.name];
  return (
    <View style={[styles.wrap, focused && styles.wrapActivo]}>
      <View style={styles.iconeCirculo}>
        <View style={styles.iconeBase}>
          <Icone set={icone.set} name={icone.name} size={TAMANHO_ICONE} color={cores.primary} />
          {icone.sobreposicao ? (
            <View style={styles.iconeSobreposicao} pointerEvents="none">
              <Icone name={icone.sobreposicao} size={Math.round(TAMANHO_ICONE * 0.42)} color={cores.primary} />
            </View>
          ) : null}
        </View>
      </View>
      <View style={styles.pilula}>
        <Text style={styles.pilulaTexto} numberOfLines={2} allowFontScaling={false}>{LABEL_TAB[route.name]}</Text>
      </View>
    </View>
  );
}

// true enquanto o teclado está aberto.
function useTecladoVisivel() {
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const aoMostrar = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setVisivel(true));
    const aoEsconder = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setVisivel(false));
    return () => {
      aoMostrar.remove();
      aoEsconder.remove();
    };
  }, []);
  return visivel;
}

export default function NavegadorAbasPrincipal() {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  // Com publicidade activa, a área segura inferior é tratada por ela (ver config/publicidade.js).
  const inferior = insetInferior(insets);
  const tecladoVisivel = useTecladoVisivel();

  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          // Menu inferior escondido enquanto o teclado está aberto (ex.: ao
          // escrever na pesquisa) - no Android o teclado encolhe a janela e o
          // menu ficava empoleirado por cima dele.
          tabBarHideOnKeyboard: true,
          tabBarShowLabel: false,
          tabBarIcon: ({ focused }) => <TabBarBotao route={route} focused={focused} />,
          tabBarStyle: [
            styles.tabBar,
            { height: ALTURA_BARRA + inferior, paddingBottom: inferior + espacamento.xs },
          ],
          tabBarItemStyle: styles.tabItem,
        })}>
        <Tab.Screen name={ROTAS.TAB_INICIO} component={NavegadorPilhaInicio} options={{ tabBarLabel: LABEL_TAB[ROTAS.TAB_INICIO] }} />
        <Tab.Screen name={ROTAS.TAB_ACTIVIDADES} component={NavegadorPilhaExplorar} options={{ tabBarLabel: LABEL_TAB[ROTAS.TAB_ACTIVIDADES] }} />
        <Tab.Screen name={ROTAS.TAB_DESAFIOS} component={NavegadorPilhaDesafios} options={{ tabBarLabel: LABEL_TAB[ROTAS.TAB_DESAFIOS] }} />
        <Tab.Screen name={ROTAS.TAB_FEZADA} component={NavegadorPilhaFezada} options={{ tabBarLabel: LABEL_TAB[ROTAS.TAB_FEZADA] }} />
        <Tab.Screen name={ROTAS.TAB_PERFIL} component={NavegadorPilhaPerfil} options={{ tabBarLabel: LABEL_TAB[ROTAS.TAB_PERFIL] }} />
      </Tab.Navigator>

      {/* Indicador flutuante de actividade em curso - visível por cima de
          qualquer separador, mesmo quando a actividade não está no ecrã.
          Fica pousado mesmo em cima da tab bar. */}
      {/* Também se esconde com o teclado aberto, tal como o menu sobre o qual está pousado. */}
      {tecladoVisivel ? null : (
        <BarraActividadeEmCurso style={{ position: 'absolute', left: 0, right: 0, bottom: ALTURA_BARRA + inferior + espacamento.sm }} />
      )}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  tabBar: {
    // Barra escura (tal como no design de referência), consistente nos
    // dois temas - ao contrário do resto da app, que segue `cores.surface`.
    backgroundColor: cores.black,
    borderTopWidth: 0, // design flat - sem borda no topo da tab bar
    paddingTop: espacamento.xs,
  },
  tabItem: { paddingTop: 0, paddingHorizontal: 1 },
});

const criarEstilosBotao = (cores) => StyleSheet.create({
  // `borderWidth` sempre presente (transparente nos inactivos) para o
  // tamanho não mudar quando o separador fica activo.
  wrap: {
    alignItems: 'center', justifyContent: 'center', width: '100%',
    paddingVertical: 6, paddingHorizontal: 4, borderRadius: raio.lg,
    borderWidth: 1, borderColor: 'transparent',
  },
  wrapActivo: { backgroundColor: cores.tabActivaFundo, borderColor: cores.tabActivaBorda },
  iconeCirculo: { alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  iconeBase: { width: TAMANHO_ICONE, height: TAMANHO_ICONE, alignItems: 'center', justifyContent: 'center' },
  // Visto centrado na parte redonda do selo (as fitas ficam por baixo).
  iconeSobreposicao: { position: 'absolute', top: Math.round(TAMANHO_ICONE * 0.2), left: 0, right: 0, alignItems: 'center' },
  pilula: {
    backgroundColor: cores.primary,
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 3,
    minHeight: 26, // mesma altura em todos os separadores (1 ou 2 linhas)
    justifyContent: 'center',
    maxWidth: '100%',
  },
  pilulaTexto: {
    color: cores.textOnPrimary,
    fontFamily: tipografia.fontFamily.bold,
    fontSize: 8.5,
    lineHeight: 11,
    textTransform: 'uppercase',
    letterSpacing: 0,
    textAlign: 'center',
  },
});