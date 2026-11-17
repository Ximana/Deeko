import React, { useState, useMemo } from 'react';
import { View, Image, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Texto as Text,
  Botao,
  BotaoIcone,
  VistaFade,
  PontosPaginacao,
  OpcaoSeleccionavel,
} from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { insetInferior } from '../../config/publicidade';
import { ACTIVIDADES_PRINCIPAIS, MAX_ACTIVIDADES_PRINCIPAIS } from '../../utils/opcoesPerfil';

// Mesmo padrão decorativo de quadrados usado em Login/Registo/RecuperarSenha
// - sem isto, este mini-fluxo destoava visualmente a meio do próprio fluxo
// de criação de conta.
const padraoQuadrados = require('../../assets/images/padrao-quadrados-login.png');

// Mesma numeração de passos usada em EcraObjectivo - os dois ecrãs fazem
// parte do mesmo mini-fluxo de preferências, encaixado entre o registo
// (dados de conta) e a criação efectiva da conta (ver EcraObjectivo, que
// é quem chama `registar()` no fim).
const PASSO_ACTUAL = 0;
const TOTAL_PASSOS = 2;

const MAX_SELECCOES = MAX_ACTIVIDADES_PRINCIPAIS;
const OPCOES = ACTIVIDADES_PRINCIPAIS;

export default function EcraActividadePrincipal({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  // Até MAX_SELECCOES chaves, pela ordem em que foram escolhidas - a primeira
  // é tratada como a actividade "principal" (ver `continuar`).
  const [seleccionadas, setSeleccionadas] = useState([]);
  const limiteAtingido = seleccionadas.length >= MAX_SELECCOES;

  const alternar = valor => {
    setSeleccionadas(actuais => {
      if (actuais.includes(valor)) return actuais.filter(v => v !== valor);
      if (actuais.length >= MAX_SELECCOES) return actuais; // limite atingido
      return [...actuais, valor];
    });
  };

  // Dados de conta já preenchidos no ecrã anterior (nome/email/senha) -
  // seguem em frente, de ecrã em ecrã, até ao fim do fluxo de
  // preferências, onde a conta é finalmente criada.
  const dadosRegisto = route.params?.dadosRegisto ?? {};

  const continuar = () => {
    navigation.navigate(ROTAS.OBJECTIVO, {
      dadosRegisto,
      // `actividadePrincipal` (a 1.ª escolhida) mantém-se por compatibilidade
      // com o registo existente; `actividadesPrincipais` leva a lista toda.
      actividadePrincipal: seleccionadas[0] ?? null,
      actividadesPrincipais: seleccionadas,
    });
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + espacamento.sm, paddingBottom: insetInferior(insets) + espacamento.lg }]}>
      <View style={styles.topBar}>
        <BotaoIcone name="chevron-left" onPress={() => navigation.goBack()} accessibilityLabel="Voltar" />
        <PontosPaginacao total={TOTAL_PASSOS} indiceActivo={PASSO_ACTUAL} />
        <Image source={padraoQuadrados} style={styles.padrao} resizeMode="contain" accessibilityLabel="" />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <VistaFade style={styles.hero}>
          <Text style={tipografia.h1}>Quais as tuas principais actividades?</Text>
          <Text style={[tipografia.body, styles.subtitle]}>
            Escolhe até {MAX_SELECCOES}. Usamos isto para personalizar as tuas sugestões e desafios.
          </Text>
          <Text style={[tipografia.caption, styles.contador]} accessibilityLiveRegion="polite">
            {seleccionadas.length}/{MAX_SELECCOES} seleccionadas
          </Text>
        </VistaFade>

        <VistaFade delay={100}>
          {OPCOES.map(opcao => {
            const seleccionado = seleccionadas.includes(opcao.valor);
            return (
              <OpcaoSeleccionavel
                key={opcao.valor}
                icon={opcao.icon}
                iconSet={opcao.iconSet}
                label={opcao.label}
                multiplo
                seleccionado={seleccionado}
                desactivado={limiteAtingido && !seleccionado}
                onPress={() => alternar(opcao.valor)}
              />
            );
          })}
        </VistaFade>
      </ScrollView>

      <View style={styles.footer}>
        <Botao title="Continuar" onPress={continuar} disabled={seleccionadas.length === 0} />
      </View>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: espacamento.xl,
    paddingRight: 0,
    marginBottom: espacamento.md,
  },
  scroll: { paddingHorizontal: espacamento.xl, paddingBottom: espacamento.lg },
  padrao: { width: 40, height: 40 },
  hero: { marginBottom: espacamento.xl },
  subtitle: { color: cores.textSecondary, marginTop: espacamento.xs },
  contador: { color: cores.primaryDark, marginTop: espacamento.sm },
  footer: { paddingHorizontal: espacamento.xl, paddingTop: espacamento.sm },
});