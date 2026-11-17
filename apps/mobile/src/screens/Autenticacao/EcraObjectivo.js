import React, { useState, useMemo } from 'react';
import { View, Image, StyleSheet, ScrollView, Alert } from 'react-native';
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
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { insetInferior } from '../../config/publicidade';
import { OBJECTIVOS } from '../../utils/opcoesPerfil';
import { ROTAS } from '../../navigation/rotas';
import { descreverErro } from '../../services/firebase';

// Mesmo padrão decorativo de quadrados usado em Login/Registo/RecuperarSenha
// - ver nota igual em EcraActividadePrincipal.js.
const padraoQuadrados = require('../../assets/images/padrao-quadrados-login.png');

const PASSO_ACTUAL = 1;
const TOTAL_PASSOS = 2;

const OPCOES = OBJECTIVOS; // lista partilhada com o Editar perfil (utils/opcoesPerfil.js)

export default function EcraObjectivo({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const { registar } = useAutenticacao();
  const [seleccionado, setSeleccionado] = useState(null);
  const [aCarregar, setACarregar] = useState(false);

  const { dadosRegisto = {}, actividadePrincipal = null, actividadesPrincipais = [] } = route.params ?? {};

  // Último passo do fluxo de preferências - é só aqui que a conta é de
  // facto criada. Assim que `registar()` tiver sucesso, o contexto de
  // autenticação marca a sessão como activa e o NavegadorRaiz troca
  // automaticamente para a app principal (ver NavegadorRaiz.js).
  const concluir = async () => {
    setACarregar(true);
    try {
      await registar({
        ...dadosRegisto,
        actividadePrincipal,
        actividadesPrincipais,
        objectivo: seleccionado,
      });
    } catch (erro) {
      // Se o problema está num dado do registo (NIF/email já usados, verificação
      // expirada...), leva o utilizador de volta ao passo onde o pode corrigir.
      const { mensagem, passo } = descreverErro(erro);
      Alert.alert(
        'Não foi possível criar a conta',
        mensagem,
        passo ? [{ text: 'Corrigir', onPress: () => navigation.navigate(ROTAS.REGISTO, { voltarAoPasso: passo }) }] : undefined,
      );
    } finally {
      setACarregar(false);
    }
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
          <Text style={tipografia.h1}>Qual o teu objectivo?</Text>
          <Text style={[tipografia.body, styles.subtitle]}>
            Ajuda-nos a mostrar-te os desafios e conteúdos certos.
          </Text>
        </VistaFade>

        <VistaFade delay={100}>
          {OPCOES.map(opcao => (
            <OpcaoSeleccionavel
              key={opcao.valor}
              icon={opcao.icon}
              iconSet={opcao.iconSet ?? 'feather'}
              label={opcao.label}
              seleccionado={seleccionado === opcao.valor}
              onPress={() => setSeleccionado(opcao.valor)}
            />
          ))}
        </VistaFade>
      </ScrollView>

      <View style={styles.footer}>
        <Botao title="Começar" onPress={concluir} loading={aCarregar} disabled={!seleccionado} />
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
  footer: { paddingHorizontal: espacamento.xl, paddingTop: espacamento.sm },
});