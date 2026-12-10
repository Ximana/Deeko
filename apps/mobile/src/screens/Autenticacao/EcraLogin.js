import React, { useState, useMemo } from 'react';
import {
  View,
  Image,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Texto as Text, Botao, BotaoSocial, BotaoApple, CampoTexto, MarcaApp, Separador, VistaFade } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { validarLogin } from '../../utils/validacao';
import { insetInferior } from '../../config/publicidade';
import { MODO_DEMO_ACTIVO } from '../../config/firebase';
import { descreverErro, foiCancelado, loginAppleDisponivel } from '../../services/firebase';

// Padrão decorativo de quadrados (tons de vermelho da marca), usado como
// elemento gráfico no canto superior direito do ecrã de login/registo.
const padraoQuadrados = require('../../assets/images/padrao-quadrados-login.png');
const PROPORCAO_PADRAO = 1; // imagem quadrada (209x209)

export default function EcraLogin({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const { login, loginGoogle, loginApple, entrarComoDemo } = useAutenticacao();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [aCarregar, setACarregar] = useState(false);
  const [aEntrarGoogle, setAEntrarGoogle] = useState(false);
  const [aEntrarApple, setAEntrarApple] = useState(false);
  const [erros, setErros] = useState({});

  const alterarEmail = texto => {
    setEmail(texto);
    if (erros.email) setErros(({ email: _omitido, ...resto }) => resto);
  };

  const alterarSenha = texto => {
    setSenha(texto);
    if (erros.senha) setErros(({ senha: _omitido, ...resto }) => resto);
  };

  const submeter = async () => {
    const errosValidacao = validarLogin({ email, senha });
    if (Object.keys(errosValidacao).length > 0) {
      setErros(errosValidacao);
      return;
    }
    setACarregar(true);
    try {
      await login(email, senha);
    } catch (erro) {
      Alert.alert('Não foi possível iniciar sessão', descreverErro(erro).mensagem);
    } finally {
      setACarregar(false);
    }
  };

  // Entrar (ou registar-se) com Google. Conta nova -> o contexto encaminha
  // automaticamente para completar o registo (ver NavegadorAutenticacao).
  const entrarComGoogle = async () => {
    setAEntrarGoogle(true);
    try {
      await loginGoogle();
    } catch (erro) {
      if (!foiCancelado(erro)) Alert.alert('Não foi possível entrar com Google', descreverErro(erro).mensagem);
    } finally {
      setAEntrarGoogle(false);
    }
  };

  // Entrar (ou registar-se) com a Apple (iOS 13+). Conta nova -> completar registo, como no Google.
  const entrarComApple = async () => {
    setAEntrarApple(true);
    try {
      await loginApple();
    } catch (erro) {
      if (!foiCancelado(erro)) Alert.alert('Não foi possível entrar com a Apple', descreverErro(erro).mensagem);
    } finally {
      setAEntrarApple(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + espacamento.xl, paddingBottom: insetInferior(insets) + espacamento.lg },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <VistaFade style={styles.header}>
          <View style={styles.headerRow}>
            <View style={styles.brandBlock}>
              <MarcaApp width={130} style={styles.marca} />
              <Text style={[tipografia.caption, styles.tagline]}>Join the movement</Text>
            </View>
            <Image source={padraoQuadrados} style={styles.padrao} resizeMode="contain" accessibilityLabel="" />
          </View>
        </VistaFade>

        <VistaFade delay={100} style={styles.form}>
          <CampoTexto
            value={email}
            onChangeText={alterarEmail}
            placeholder="Utilizador/email"
            keyboardType="email-address"
            error={erros.email}
          />
          <CampoTexto
            value={senha}
            onChangeText={alterarSenha}
            placeholder="Palavra passe"
            secureTextEntry
            error={erros.senha}
          />

          <Separador label="Ou" />

          {/* O botão da Apple só aparece em iOS 13+ (Sign in with Apple nativo). Em Android exigiria um fluxo
              OAuth via browser com servidor próprio - não está implementado, ver docs/LOGIN_APPLE.md. */}
          <View style={styles.socialRow}>
            <BotaoSocial
              label="Google"
              icone="chrome"
              onPress={entrarComGoogle}
              loading={aEntrarGoogle}
              disabled={aCarregar || aEntrarApple}
              style={loginAppleDisponivel() ? styles.socialButtonEspaco : undefined}
            />
            <BotaoApple onPress={entrarComApple} loading={aEntrarApple} disabled={aCarregar || aEntrarGoogle} />
          </View>

          <Botao title="Mbora" onPress={submeter} loading={aCarregar} disabled={aEntrarGoogle || aEntrarApple} style={styles.botaoMbora} />

          <Pressable
            onPress={() => navigation.navigate(ROTAS.RECUPERAR_SENHA)}
            style={styles.recuperar}
            hitSlop={8}
            accessibilityRole="button">
            <Text style={[tipografia.subtitle, { color: cores.primaryDark }]}>Recuperar palavra passe</Text>
          </Pressable>

          {MODO_DEMO_ACTIVO ? (
            <Botao
              title="Continuar sem conta (demo)"
              variant="ghost"
              onPress={entrarComoDemo}
              style={{ marginTop: espacamento.sm }}
            />
          ) : null}
        </VistaFade>

        <View style={styles.footer}>
          <Text style={tipografia.body}>Ainda não tens conta? </Text>
          <Pressable onPress={() => navigation.navigate(ROTAS.REGISTO)} hitSlop={8}>
            <Text style={[tipografia.body, styles.link]}>Regista-te</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  // Sem padding horizontal no contentor: o padrão do cabeçalho fica colado à
  // margem direita; o resto do conteúdo recebe o seu próprio padding.
  container: { flexGrow: 1 },
  header: { marginBottom: espacamento.xxl, paddingLeft: espacamento.xl },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  brandBlock: { alignItems: 'flex-start' },
  marca: { alignItems: 'flex-start', justifyContent: 'flex-start' },
  tagline: {
    color: cores.textPrimary,
    fontFamily: tipografia.fontFamily.extraBold,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: espacamento.xs,
    textTransform: 'uppercase',
  },
  padrao: { width: 84, height: 84 * PROPORCAO_PADRAO, marginTop: -espacamento.sm },
  form: { paddingHorizontal: espacamento.xl },
  socialRow: { flexDirection: 'row', marginBottom: espacamento.xl },
  // Só aplicado ao botão do Google quando o da Apple também aparece (iOS) -
  // em Android, com um único botão a ocupar a linha toda, não faz sentido
  // ter uma margem à direita sem nada a seguir.
  socialButtonEspaco: { marginRight: espacamento.sm },
  botaoMbora: { borderRadius: raio.lg },
  recuperar: { alignItems: 'center', justifyContent: 'center', height: 52, marginTop: espacamento.lg },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: espacamento.xl, paddingHorizontal: espacamento.xl },
  link: { color: cores.primaryDark, fontFamily: tipografia.fontFamily.semiBold },
});
