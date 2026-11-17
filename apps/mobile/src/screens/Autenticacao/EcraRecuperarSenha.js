import React, { useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Texto as Text, Botao, CampoTexto, VistaFade, BotaoIcone } from '../../components';
import { recuperarSenha, descreverErro } from '../../services/firebase';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { validarEmailRecuperacao } from '../../utils/validacao';

const ilustracaoEmailEnviado = require('../../assets/images/ilustracao-email-enviado.png');
// Mesmo padrão decorativo de quadrados usado no ecrã de login.
const padraoQuadrados = require('../../assets/images/padrao-quadrados-login.png');

export default function EcraRecuperarSenha({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [aCarregar, setACarregar] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erroEmail, setErroEmail] = useState(null);

  const alterarEmail = texto => {
    setEmail(texto);
    if (erroEmail) setErroEmail(null);
  };

  const submeter = async () => {
    const erros = validarEmailRecuperacao({ email });
    if (erros.email) {
      setErroEmail(erros.email);
      return;
    }
    setACarregar(true);
    try {
      await recuperarSenha(email);
      setEnviado(true);
    } catch (erro) {
      Alert.alert('Não foi possível enviar', descreverErro(erro).mensagem);
    } finally {
      setACarregar(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.topBar, { paddingTop: insets.top + espacamento.sm }]}>
        <BotaoIcone name="chevron-left" onPress={() => navigation.goBack()} accessibilityLabel="Voltar" />
        <Image source={padraoQuadrados} style={styles.padrao} resizeMode="contain" accessibilityLabel="" />
      </View>

      <View style={styles.container}>
        {enviado ? (
          <VistaFade style={styles.centerState}>
            <Image source={ilustracaoEmailEnviado} style={styles.ilustracaoEnviado} resizeMode="contain" />
            <Text style={[tipografia.h2, styles.centerTitle]}>Verifica o teu email</Text>
            <Text style={[tipografia.body, styles.centerDescription]}>
              Enviámos um link de recuperação para {email || 'o teu email'}.
            </Text>
            <Botao title="Voltar ao login" variant="secondary" onPress={() => navigation.goBack()} style={{ marginTop: espacamento.xl }} />
          </VistaFade>
        ) : (
          <VistaFade>
            {/* 
            <View style={styles.iconWrap}>
              <Icone name="lock" size={26} color={cores.primaryDark} />
            </View>
             */}
            <Text style={[tipografia.h1, styles.title]}>Esqueceste-te da senha?</Text>
            <Text style={[tipografia.body, styles.subtitle]}>
              Sem problema. Introduz o teu email e enviamos-te um link para a redefinires.
            </Text>

            <CampoTexto
              label="Email"
              icon="mail"
              value={email}
              onChangeText={alterarEmail}
              placeholder="tu@email.com"
              keyboardType="email-address"
              error={erroEmail}
            />
            <Botao title="Enviar link" onPress={submeter} loading={aCarregar} style={{ marginTop: espacamento.sm }} />
          </VistaFade>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingLeft: espacamento.xl, paddingRight: 0, marginBottom: espacamento.sm,
  },
  padrao: { width: 56, height: 56 },
  container: { flex: 1, paddingHorizontal: espacamento.xl, paddingTop: espacamento.lg },
  iconWrap: {
    width: 56, height: 56, borderRadius: raio.lg, backgroundColor: cores.primarySoft,
    alignItems: 'center', justifyContent: 'center', marginBottom: espacamento.lg,
  },
  ilustracaoEnviado: { width: 170, height: 170, marginBottom: espacamento.md },
  title: { marginBottom: espacamento.xs },
  subtitle: { color: cores.textSecondary, marginBottom: espacamento.xl },
  centerState: { alignItems: 'center', marginTop: espacamento.xxl },
  centerTitle: { marginTop: espacamento.md, textAlign: 'center' },
  centerDescription: { color: cores.textSecondary, textAlign: 'center', marginTop: espacamento.xs },
});
