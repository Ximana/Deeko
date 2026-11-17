import React, {
  useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback,
} from 'react';
import {
  View,
  Image,
  StyleSheet,
  ScrollView,
  Alert,
  Pressable,
  Animated,
  Easing,
  Keyboard,
  BackHandler,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Texto as Text,
  Botao,
  CampoTexto,
  CampoSelecao,
  CampoCodigo,
  Icone,
  BotaoIcone,
  BarraProgresso,
  OpcaoSeleccionavel,
  BotaoSocial,
  BotaoApple,
  Separador,
} from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { CANAIS_VERIFICACAO } from '../../config/firebase';
import { descreverErro, foiCancelado, loginAppleDisponivel, registarEvento, EVENTOS } from '../../services/firebase';
import { raio, espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { PAISES, PAIS_PADRAO, PROVINCIAS_ANGOLA, obterPais } from '../../utils/localizacao';
import { GENEROS } from '../../utils/opcoesPerfil';
import {
  validarNomePasso,
  validarNif,
  validarEmailPasso,
  validarContacto,
  validarIndicativo,
  validarCidade,
  validarCodigoVerificacao,
  validarPalavraPasse,
  validarRepetirPalavraPasse,
} from '../../utils/validacao';
import { insetInferior } from '../../config/publicidade';
import Clipboard from '@react-native-clipboard/clipboard';
import { normalizarCodigoConvite, formatarEntradaCodigo, pareceCodigoConvite } from '../../utils/convites';
import { lerConvitePendente } from '../../utils/ligacoes';

// Mesmo padrão decorativo de quadrados usado no ecrã de login.
const padraoQuadrados = require('../../assets/images/padrao-quadrados-login.png');

/**
 * Onboarding de criação de conta - UM passo por ecrã, com transição
 * animada, barra de progresso e botão voltar que recua passo a passo.
 *
 * Passos: nome → NIF → email → contacto → género → país → cidade/província
 * → verificação (email/SMS) → palavra passe → repetir palavra passe.
 * No fim segue para o mini-fluxo de preferências (EcraActividadePrincipal →
 * EcraObjectivo), que é quem cria a conta de facto com `registar()`.
 *
 * MODO "COMPLETAR" (`contaPendente` no contexto): quando o utilizador entrou
 * com Google (ou interrompeu um registo), a conta Firebase já existe - só faltam
 * os dados do perfil. Saltam-se o email, a verificação e as palavras passe.
 *
 * NOTA: a ordem é a pedida, com uma única troca: o país vem ANTES da
 * cidade, porque a lista de cidades/províncias depende do país escolhido.
 */
// Fase 14: o passo `convite` (código de quem te convidou) é OPCIONAL - fica em branco e segue-se. A atribuição é feita pelo servidor
// depois de a conta existir (`aplicarCodigoConvite`); a recompensa só chega com a 1.ª actividade válida.
const PASSOS_REGISTO = [
  'nome', 'nif', 'email', 'contacto', 'genero', 'pais', 'cidade', 'convite',
  'verificacao', 'senha', 'repetir',
];
const PASSOS_COMPLETAR = ['nome', 'nif', 'contacto', 'genero', 'pais', 'cidade', 'convite'];
const HA_VERIFICACAO = CANAIS_VERIFICACAO.EMAIL || CANAIS_VERIFICACAO.SMS;
const PASSOS_DE_TEXTO = new Set(['nome', 'nif', 'email', 'contacto', 'cidade', 'convite', 'senha', 'repetir']);

const OPCOES_PAIS = PAISES.map(p => ({ valor: p.iso, label: p.nome, prefixo: p.bandeira }));
const OPCOES_PROVINCIA = PROVINCIAS_ANGOLA.map(p => ({ valor: p, label: p }));

const SEGUNDOS_REENVIO = 60;

const formatarTempo = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function EcraRegisto({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const {
    contaPendente, loginGoogle, loginApple, cancelarRegisto, enviarCodigoVerificacao, confirmarCodigoVerificacao,
  } = useAutenticacao();
  const modoCompletar = !!contaPendente;
  const PASSOS = useMemo(
    () => (modoCompletar
      ? PASSOS_COMPLETAR
      : PASSOS_REGISTO.filter(p => p !== 'verificacao' || HA_VERIFICACAO)),
    [modoCompletar],
  );
  const ultimoPasso = PASSOS[PASSOS.length - 1];

  const [passo, setPasso] = useState(0);
  const [erro, setErro] = useState(null);
  const [dados, setDados] = useState({
    nome: contaPendente?.nome ?? '', nif: '', email: contaPendente?.email ?? '', ddi: '+244', contacto: '',
    genero: null, pais: PAIS_PADRAO, cidade: '', codigoConvite: '',
  });
  const [senha, setSenha] = useState('');
  const [repetida, setRepetida] = useState('');
  const [aceitouTermos, setAceitouTermos] = useState(false);

  // Verificação de contacto
  const [canal, setCanal] = useState(CANAIS_VERIFICACAO.EMAIL ? 'EMAIL' : 'SMS');
  const [fase, setFase] = useState('escolha'); // 'escolha' | 'codigo'
  const [codigo, setCodigo] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const [aVerificar, setAVerificar] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [verificado, setVerificado] = useState(null); // { canal, destino }
  const [aEntrarGoogle, setAEntrarGoogle] = useState(false);
  const [aEntrarApple, setAEntrarApple] = useState(false);

  // Fase 14: um link de convite aberto antes do registo deixou o código guardado - já vem preenchido.
  useEffect(() => {
    let activo = true;
    lerConvitePendente().then(c => { if (activo && c) setDados(d => (d.codigoConvite ? d : { ...d, codigoConvite: c })); });
    return () => { activo = false; };
  }, []);

  // Funil de registo (Analytics): só conta quem começa o registo normal.
  useEffect(() => {
    if (!modoCompletar) registarEvento(EVENTOS.REGISTO_INICIADO);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pré-preenche com os dados da conta Google se só chegarem depois do 1.º render.
  useEffect(() => {
    if (!contaPendente) return;
    setDados(d => ({ ...d, nome: d.nome || contaPendente.nome, email: d.email || contaPendente.email }));
  }, [contaPendente]);

  const idPasso = PASSOS[passo];
  const pais = obterPais(dados.pais);
  const emAngola = dados.pais === PAIS_PADRAO;

  const destinoDe = useCallback(
    c => (c === 'EMAIL'
      ? dados.email.trim().toLowerCase()
      : `${dados.ddi.trim()}${dados.contacto.replace(/\s/g, '')}`),
    [dados.email, dados.ddi, dados.contacto],
  );
  const jaVerificado = !!verificado && verificado.destino === destinoDe(verificado.canal);

  const definir = campo => valor => {
    setDados(d => ({ ...d, [campo]: valor }));
    if (erro) setErro(null);
  };

  // ---------- Animação de transição entre passos ----------
  const opacidade = useRef(new Animated.Value(1)).current;
  const deslocamento = useRef(new Animated.Value(0)).current;
  const direccao = useRef(1);

  useLayoutEffect(() => {
    opacidade.setValue(0);
    deslocamento.setValue(direccao.current * 36);
    Animated.parallel([
      Animated.timing(opacidade, { toValue: 1, duration: 260, useNativeDriver: true }),
      Animated.timing(deslocamento, {
        toValue: 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true,
      }),
    ]).start();
  }, [passo, opacidade, deslocamento]);

  // ---------- Contagem para reenviar o código ----------
  useEffect(() => {
    if (segundos <= 0) return undefined;
    const t = setTimeout(() => setSegundos(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [segundos]);

  // ---------- Navegação entre passos ----------
  const irPara = useCallback((novo, dir) => {
    direccao.current = dir;
    setErro(null);
    if (!PASSOS_DE_TEXTO.has(PASSOS[novo])) Keyboard.dismiss();
    if (PASSOS[novo] !== 'verificacao') {
      setFase('escolha');
      setCodigo('');
    }
    setPasso(novo);
  }, [PASSOS]);

  // O EcraObjectivo manda-nos de volta ao passo onde está o problema (NIF ou
  // email já usados, verificação expirada...).
  const passoPedido = route?.params?.voltarAoPasso;
  useEffect(() => {
    if (!passoPedido) return;
    if (passoPedido === 'verificacao') setVerificado(null);
    const indice = PASSOS.indexOf(passoPedido);
    irPara(indice >= 0 ? indice : 0, -1);
    navigation.setParams({ voltarAoPasso: undefined });
  }, [passoPedido, PASSOS, irPara, navigation]);

  // Sair do registo a partir do primeiro passo: termina qualquer sessão
  // incompleta (conta Google sem perfil, utilizador de telefone).
  const sairDoRegisto = useCallback(async () => {
    await cancelarRegisto();
    if (navigation.canGoBack()) navigation.goBack();
  }, [cancelarRegisto, navigation]);

  const voltar = useCallback(() => {
    if (idPasso === 'verificacao' && fase === 'codigo' && !jaVerificado) {
      setFase('escolha');
      setCodigo('');
      setErro(null);
      return;
    }
    if (passo > 0) irPara(passo - 1, -1);
    else sairDoRegisto();
  }, [idPasso, fase, jaVerificado, passo, irPara, sairDoRegisto]);

  // Botão "voltar" do Android e gesto de voltar do iOS recuam UM passo, em
  // vez de saírem do onboarding de uma vez.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        // Em modo completar este é o único ecrã: o "voltar" tem de cancelar.
        if (passo === 0 && !modoCompletar) return false;
        voltar();
        return true;
      });
      return () => sub.remove();
    }, [passo, voltar, modoCompletar]),
  );
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: passo === 0 });
  }, [navigation, passo]);

  // ---------- Registar-se / entrar com Google ----------
  const continuarComGoogle = async () => {
    setAEntrarGoogle(true);
    try {
      // Conta nova -> o contexto passa a modo "completar" e este ecrã é
      // substituído pela versão reduzida. Conta já registada -> entra na app.
      await loginGoogle();
    } catch (e) {
      if (!foiCancelado(e)) Alert.alert('Não foi possível entrar com Google', descreverErro(e).mensagem);
    } finally {
      setAEntrarGoogle(false);
    }
  };

  // Igual, com a Apple (iOS 13+).
  const continuarComApple = async () => {
    setAEntrarApple(true);
    try {
      await loginApple();
    } catch (e) {
      if (!foiCancelado(e)) Alert.alert('Não foi possível entrar com a Apple', descreverErro(e).mensagem);
    } finally {
      setAEntrarApple(false);
    }
  };

  // ---------- Verificação ----------
  // A leitura automática do SMS (Android) pode chegar depois do envio.
  const verificarRef = useRef(null);

  const enviarCodigo = async () => {
    const destino = destinoDe(canal);
    setAEnviar(true);
    setErro(null);
    try {
      const { automatico } = await enviarCodigoVerificacao({
        canal,
        destino,
        reenviar: fase === 'codigo',
        aoVerificarAutomaticamente: () => verificarRef.current?.(null),
      });
      setAEnviar(false);
      if (automatico) {
        // Android verificou sem precisar de código.
        verificarRef.current?.(null);
        return;
      }
    } catch (e) {
      setErro(descreverErro(e).mensagem);
      setAEnviar(false);
      return;
    }
    setCodigo('');
    setFase('codigo');
    setSegundos(SEGUNDOS_REENVIO);
  };

  // `valor === null` -> verificação automática (sem código escrito).
  const verificarCodigo = async (valor = codigo) => {
    if (valor !== null) {
      const msg = validarCodigoVerificacao(valor);
      if (msg) {
        setErro(msg);
        return;
      }
    }
    const destino = destinoDe(canal);
    setAVerificar(true);
    setErro(null);
    try {
      await confirmarCodigoVerificacao({ canal, destino, codigo: valor });
      setVerificado({ canal, destino });
      Keyboard.dismiss();
      irPara(passo + 1, 1);
    } catch (e) {
      setErro(descreverErro(e).mensagem);
      setCodigo('');
    } finally {
      setAVerificar(false);
    }
  };
  verificarRef.current = verificarCodigo;

  const aoAlterarCodigo = texto => {
    setCodigo(texto);
    if (erro) setErro(null);
    if (texto.length === 6) verificarCodigo(texto);
  };

  // ---------- Botão principal ----------
  const validarPassoActual = () => {
    switch (idPasso) {
      case 'nome': return validarNomePasso(dados.nome);
      case 'nif': return validarNif(dados.nif);
      case 'email': return validarEmailPasso(dados.email);
      case 'contacto': return validarIndicativo(dados.ddi) || validarContacto(dados.contacto, dados.ddi.trim());
      case 'genero': return dados.genero ? null : 'Escolhe uma opção.';
      case 'pais': return dados.pais ? null : 'Escolhe o teu país.';
      case 'cidade': return emAngola
        ? (dados.cidade ? null : 'Escolhe a tua província.')
        : validarCidade(dados.cidade);
      case 'convite': return !dados.codigoConvite.trim() || normalizarCodigoConvite(dados.codigoConvite)
        ? null
        : 'Código inválido. Tem 6 letras ou números (ex.: DEEKO-8F3K2A). Podes deixar em branco.';
      case 'senha': return validarPalavraPasse(senha);
      case 'repetir': return validarRepetirPalavraPasse(senha, repetida);
      default: return null;
    }
  };

  const concluir = () => {
    navigation.navigate(ROTAS.ACTIVIDADE_PRINCIPAL, {
      dadosRegisto: {
        nome: dados.nome.trim(),
        nif: dados.nif.replace(/\s/g, '').toUpperCase(),
        email: dados.email.trim().toLowerCase(),
        contacto: `${dados.ddi.trim()}${dados.contacto.replace(/\s/g, '')}`,
        genero: dados.genero,
        pais: dados.pais, // código ISO (ex.: 'AO')
        cidade: dados.cidade.trim(), // em Angola, o nome da província
        // Opcional (Fase 14): o servidor valida e atribui depois de a conta existir.
        ...(normalizarCodigoConvite(dados.codigoConvite) ? { codigoConvite: normalizarCodigoConvite(dados.codigoConvite) } : {}),
        // Em modo completar não há palavra passe (a conta já existe).
        ...(modoCompletar ? {} : { senha }),
      },
    });
  };

  const continuar = () => {
    if (idPasso === 'verificacao') {
      if (jaVerificado) irPara(passo + 1, 1);
      else if (fase === 'escolha') enviarCodigo();
      else verificarCodigo();
      return;
    }
    const msg = validarPassoActual();
    if (msg) {
      setErro(msg);
      return;
    }
    if (idPasso === ultimoPasso) {
      if (!aceitouTermos) {
        Alert.alert('Falta um passo', 'Confirma que aceitas os termos e a política de privacidade.');
        return;
      }
      concluir();
      return;
    }
    irPara(passo + 1, 1);
  };

  const rotuloBotao = (() => {
    if (idPasso === 'verificacao') {
      if (jaVerificado) return 'Continuar';
      return fase === 'escolha' ? 'Enviar código' : 'Verificar';
    }
    return 'Continuar';
  })();
  const botaoDesactivado = idPasso === 'verificacao' && !jaVerificado && fase === 'codigo' && codigo.length < 6;

  // ---------- Conteúdo de cada passo ----------
  const cabecalhoPasso = (titulo, subtitulo) => (
    <View style={styles.hero}>
      <Text style={tipografia.h1}>{titulo}</Text>
      {subtitulo ? <Text style={[tipografia.body, styles.subtitle]}>{subtitulo}</Text> : null}
    </View>
  );

  const blocoTermos = (
    <Pressable
      style={styles.termsRow}
      onPress={() => setAceitouTermos(v => !v)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: aceitouTermos }}>
      <View style={[styles.checkbox, aceitouTermos && styles.checkboxActivo]}>
        {aceitouTermos ? <Icone name="check" size={13} color={cores.textOnPrimary} /> : null}
      </View>
      <Text style={[tipografia.bodySmall, styles.termsText]}>
        Aceito os Termos e a Política de Privacidade
      </Text>
    </Pressable>
  );

  const entradaTexto = { returnKeyType: 'next', onSubmitEditing: continuar, autoFocus: true };

  const renderPasso = () => {
    switch (idPasso) {
      case 'nome':
        return (
          <>
            {cabecalhoPasso('Como te chamas?', 'Usa o teu nome completo.')}
            <CampoTexto
              icon="user"
              value={dados.nome}
              onChangeText={definir('nome')}
              placeholder="O teu nome"
              autoCapitalize="words"
              error={erro}
              {...entradaTexto}
            />
            {modoCompletar ? (
              <>
                <Text style={[tipografia.bodySmall, styles.ajuda]}>
                  Entraste com {contaPendente.email || 'a tua conta'}. Faltam só mais alguns dados.
                </Text>
                <View style={styles.footerLink}>
                  <Pressable onPress={sairDoRegisto} hitSlop={8}>
                    <Text style={[tipografia.body, styles.link]}>Usar outra conta</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Separador label="Ou" />
                <View style={styles.googleRow}>
                  <BotaoSocial
                    label="Google"
                    icone="chrome"
                    onPress={continuarComGoogle}
                    loading={aEntrarGoogle}
                    disabled={aEntrarApple}
                    style={loginAppleDisponivel() ? styles.socialEspaco : undefined}
                  />
                  <BotaoApple onPress={continuarComApple} loading={aEntrarApple} disabled={aEntrarGoogle} />
                </View>
                <View style={styles.footerLink}>
                  <Text style={tipografia.body}>Já tens conta? </Text>
                  <Pressable onPress={sairDoRegisto} hitSlop={8}>
                    <Text style={[tipografia.body, styles.link]}>Entra</Text>
                  </Pressable>
                </View>
              </>
            )}
          </>
        );
      case 'nif':
        return (
          <>
            {cabecalhoPasso('Qual o teu NIF?', 'Número de Identificação Fiscal.')}
            <CampoTexto
              icon="hash"
              value={dados.nif}
              onChangeText={definir('nif')}
              placeholder="Ex.: 000123456LA041"
              autoCapitalize="characters"
              autoCorrect={false}
              error={erro}
              {...entradaTexto}
            />
          </>
        );
      case 'email':
        return (
          <>
            {cabecalhoPasso('Qual o teu email?', 'Vamos usá-lo na tua conta e para verificar que és tu.')}
            <CampoTexto
              icon="mail"
              value={dados.email}
              onChangeText={definir('email')}
              placeholder="tu@email.com"
              keyboardType="email-address"
              autoCorrect={false}
              error={erro}
              {...entradaTexto}
            />
          </>
        );
      case 'contacto':
        return (
          <>
            {cabecalhoPasso('Qual o teu contacto?', 'O teu número de telemóvel.')}
            <View style={styles.telRow}>
              <View style={[styles.telCaixa, styles.telDdi, erro && styles.telCaixaErro]}>
                <TextInput
                  value={dados.ddi}
                  onChangeText={t => definir('ddi')(`+${t.replace(/\D/g, '').slice(0, 4)}`)}
                  keyboardType="phone-pad"
                  style={[tipografia.body, styles.telInput]}
                  accessibilityLabel="Indicativo do país"
                />
              </View>
              <View style={[styles.telCaixa, { flex: 1 }, erro && styles.telCaixaErro]}>
                <TextInput
                  value={dados.contacto}
                  onChangeText={t => definir('contacto')(t.replace(/[^\d\s]/g, ''))}
                  placeholder="9XX XXX XXX"
                  placeholderTextColor={cores.textMuted}
                  keyboardType="phone-pad"
                  autoFocus
                  returnKeyType="next"
                  onSubmitEditing={continuar}
                  style={[tipografia.body, styles.telInput]}
                  accessibilityLabel="Número de telemóvel"
                />
              </View>
            </View>
            {erro ? <Text style={[tipografia.caption, styles.erroTexto]}>{erro}</Text> : null}
          </>
        );
      case 'genero':
        return (
          <>
            {cabecalhoPasso('Como te identificas?', 'Ajuda-nos a personalizar a tua experiência.')}
            {GENEROS.map(g => (
              <OpcaoSeleccionavel
                key={g.valor}
                icon={g.icon}
                label={g.label}
                seleccionado={dados.genero === g.valor}
                onPress={() => definir('genero')(g.valor)}
              />
            ))}
            {erro ? <Text style={[tipografia.caption, styles.erroTexto]}>{erro}</Text> : null}
          </>
        );
      case 'pais':
        return (
          <>
            {cabecalhoPasso('Em que país vives?', 'Por omissão, Angola.')}
            <CampoSelecao
              valor={dados.pais}
              opcoes={OPCOES_PAIS}
              titulo="Escolhe o país"
              onChange={iso => {
                if (iso !== dados.pais) setDados(d => ({ ...d, pais: iso, cidade: '' }));
                setErro(null);
              }}
              error={erro}
            />
          </>
        );
      case 'cidade':
        return emAngola ? (
          <>
            {cabecalhoPasso('Em que província vives?', 'Escolhe a província onde moras.')}
            <CampoSelecao
              icon="map-pin"
              valor={dados.cidade}
              opcoes={OPCOES_PROVINCIA}
              placeholder="Escolhe a província"
              titulo="Província"
              onChange={definir('cidade')}
              error={erro}
            />
          </>
        ) : (
          <>
            {cabecalhoPasso('Em que cidade vives?', `Escreve a tua cidade em ${pais.nome}.`)}
            <CampoTexto
              icon="map-pin"
              value={dados.cidade}
              onChangeText={definir('cidade')}
              placeholder="A tua cidade"
              autoCapitalize="words"
              error={erro}
              {...entradaTexto}
            />
          </>
        );
      case 'convite':
        return (
          <>
            {cabecalhoPasso('Tens um código de convite?', 'Se um amigo te convidou, escreve o código dele. Quando fizeres a tua primeira actividade, vocês os dois ganham pontos. Podes saltar este passo.')}
            <CampoTexto
              icon="gift"
              value={dados.codigoConvite}
              onChangeText={t => definir('codigoConvite')(formatarEntradaCodigo(t))}
              placeholder="DEEKO-XXXXXX (opcional)"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={12}
              error={erro}
              {...entradaTexto}
            />
            <Botao
              title="Colar da área de transferência"
              variant="ghost"
              size="sm"
              fullWidth={false}
              onPress={async () => {
                try {
                  const t = (await Clipboard.getString()) ?? '';
                  if (pareceCodigoConvite(t)) {
                    definir('codigoConvite')(normalizarCodigoConvite(t.trim()));
                  } else {
                    setErro('Não encontrámos um código de convite na área de transferência.');
                  }
                } catch {
                  setErro('Não foi possível colar. Escreve o código.');
                }
              }}
              style={{ marginTop: espacamento.sm, alignSelf: 'flex-start' }}
            />
          </>
        );
      case 'verificacao':
        if (jaVerificado) {
          return (
            <>
              {cabecalhoPasso('Contacto verificado', 'Já confirmámos o teu contacto.')}
              <View style={styles.selo}>
                <Icone name="check-circle" size={22} color={cores.success} />
                <Text style={[tipografia.subtitle, { marginLeft: espacamento.sm, flex: 1 }]}>{verificado.destino}</Text>
              </View>
            </>
          );
        }
        if (fase === 'escolha') {
          return (
            <>
              {cabecalhoPasso('Vamos verificar a tua conta', 'Escolhe onde queres receber o código de 6 dígitos.')}
              {CANAIS_VERIFICACAO.EMAIL ? (
                <OpcaoSeleccionavel
                  icon="mail"
                  label={`Email · ${destinoDe('EMAIL')}`}
                  seleccionado={canal === 'EMAIL'}
                  onPress={() => setCanal('EMAIL')}
                />
              ) : null}
              {CANAIS_VERIFICACAO.SMS ? (
                <OpcaoSeleccionavel
                  icon="message-square"
                  label={`SMS · ${destinoDe('SMS')}`}
                  seleccionado={canal === 'SMS'}
                  onPress={() => setCanal('SMS')}
                />
              ) : null}
              {erro ? <Text style={[tipografia.caption, styles.erroTexto]}>{erro}</Text> : null}
            </>
          );
        }
        return (
          <>
            {cabecalhoPasso('Introduz o código', `Enviámos um código de 6 dígitos para ${destinoDe(canal)}.`)}
            <CampoCodigo value={codigo} onChangeText={aoAlterarCodigo} error={erro} />
            {aVerificar ? <Text style={[tipografia.bodySmall, styles.ajuda]}>A verificar…</Text> : null}
            <View style={styles.acoesCodigo}>
              <Pressable
                onPress={enviarCodigo}
                disabled={segundos > 0 || aEnviar}
                hitSlop={8}
                accessibilityRole="button">
                <Text style={[tipografia.subtitle, { color: segundos > 0 ? cores.textMuted : cores.primaryDark }]}>
                  {segundos > 0 ? `Reenviar código em ${formatarTempo(segundos)}` : 'Reenviar código'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => { setFase('escolha'); setCodigo(''); setErro(null); }}
                hitSlop={8}
                style={{ marginTop: espacamento.md }}
                accessibilityRole="button">
                <Text style={[tipografia.subtitle, { color: cores.textSecondary }]}>Usar outro método</Text>
              </Pressable>
            </View>
          </>
        );
      case 'senha':
        return (
          <>
            {cabecalhoPasso('Cria a tua palavra passe', 'Mínimo de 8 caracteres.')}
            <CampoTexto
              icon="lock"
              value={senha}
              onChangeText={t => { setSenha(t); if (erro) setErro(null); }}
              placeholder="Palavra passe"
              secureTextEntry
              error={erro}
              {...entradaTexto}
            />
          </>
        );
      case 'repetir':
        return (
          <>
            {cabecalhoPasso('Repete a palavra passe', 'Só para termos a certeza de que a escreveste bem.')}
            <CampoTexto
              icon="lock"
              value={repetida}
              onChangeText={t => { setRepetida(t); if (erro) setErro(null); }}
              placeholder="Repete a palavra passe"
              secureTextEntry
              error={erro}
              {...entradaTexto}
            />
          </>
        );
      default:
        return null;
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Sem padding à direita: o padrão fica colado à margem do ecrã. */}
      <View style={[styles.topBar, { paddingTop: insets.top + espacamento.sm }]}>
        <BotaoIcone name="chevron-left" onPress={voltar} accessibilityLabel="Voltar" />
        <Image source={padraoQuadrados} style={styles.padrao} resizeMode="contain" accessibilityLabel="" />
      </View>

      <View style={styles.progresso}>
        <BarraProgresso progress={(passo + 1) / PASSOS.length} height={6} />
        <Text style={[tipografia.caption, styles.progressoTexto]}>
          Passo {passo + 1} de {PASSOS.length}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <Animated.View style={{ opacity: opacidade, transform: [{ translateX: deslocamento }] }}>
          {renderPasso()}
          {idPasso === ultimoPasso ? blocoTermos : null}
        </Animated.View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insetInferior(insets) + espacamento.lg }]}>
        <Botao
          title={rotuloBotao}
          onPress={continuar}
          loading={aEnviar || aVerificar}
          disabled={botaoDesactivado}
        />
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
  progresso: { paddingHorizontal: espacamento.xl, marginBottom: espacamento.lg },
  progressoTexto: { color: cores.textSecondary, marginTop: espacamento.xs },
  scroll: { flexGrow: 1, paddingHorizontal: espacamento.xl, paddingBottom: espacamento.lg },
  hero: { marginBottom: espacamento.xl },
  subtitle: { color: cores.textSecondary, marginTop: espacamento.xs },
  footer: { paddingHorizontal: espacamento.xl, paddingTop: espacamento.sm },
  footerLink: { flexDirection: 'row', justifyContent: 'center', marginTop: espacamento.lg },
  link: { color: cores.primaryDark, fontFamily: tipografia.fontFamily.semiBold },
  erroTexto: { color: cores.error, marginTop: espacamento.xs },
  ajuda: { color: cores.textSecondary, textAlign: 'center', marginTop: espacamento.md },
  acoesCodigo: { alignItems: 'center', marginTop: espacamento.xl },
  selo: {
    flexDirection: 'row', alignItems: 'center', padding: espacamento.md,
    borderRadius: raio.md, backgroundColor: cores.successSoft,
  },

  // Contacto (indicativo + número)
  telRow: { flexDirection: 'row', marginBottom: espacamento.xs },
  telCaixa: {
    height: 52, borderRadius: raio.md, backgroundColor: cores.surfaceAlt,
    paddingHorizontal: espacamento.md, justifyContent: 'center',
  },
  telCaixaErro: { backgroundColor: cores.errorSoft },
  telDdi: { width: 84, marginRight: espacamento.sm },
  telInput: { color: cores.textPrimary, height: '100%' },

  googleRow: { flexDirection: 'row' },
  socialEspaco: { marginRight: espacamento.sm },
  termsRow: { flexDirection: 'row', alignItems: 'center', marginTop: espacamento.lg },
  checkbox: {
    width: 22, height: 22, borderRadius: raio.sm, backgroundColor: cores.surfaceAlt,
    alignItems: 'center', justifyContent: 'center', marginRight: espacamento.sm,
  },
  checkboxActivo: { backgroundColor: cores.primary },
  termsText: { flex: 1, color: cores.textSecondary },
});
