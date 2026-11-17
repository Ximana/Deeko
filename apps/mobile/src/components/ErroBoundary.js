import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Texto from './Texto';
import Botao from './Botao';
import { useTema } from '../context/ContextoTema';
import { espacamento, tipografia } from '../theme';
import { registarErro } from '../services/firebase/telemetria';

function EcraDeErro({ aoTentarDeNovo }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  return (
    <View style={styles.container} accessibilityRole="alert">
      <Texto style={[tipografia.h2, styles.titulo]}>Algo correu mal</Texto>
      <Texto style={[tipografia.body, styles.texto]}>
        O problema foi registado e vamos corrigi-lo. Podes tentar voltar ao ecrã onde estavas.
      </Texto>
      <Botao title="Tentar de novo" onPress={aoTentarDeNovo} />
    </View>
  );
}

/**
 * Apanha erros de renderização em qualquer ecrã: em vez de a app fechar (ecrã
 * branco / crash), mostra uma mensagem e regista o erro no Crashlytics.
 * Erros fora da renderização (promessas, eventos) são tratados pelo próprio
 * Crashlytics, que captura excepções JS não tratadas.
 */
export default class ErroBoundary extends React.Component {
  state = { erro: null };

  static getDerivedStateFromError(erro) {
    return { erro };
  }

  componentDidCatch(erro, info) {
    registarErro(erro, `render${info?.componentStack ? `:${info.componentStack.split('\n')[1]?.trim() ?? ''}` : ''}`);
  }

  reiniciar = () => this.setState({ erro: null });

  render() {
    if (this.state.erro) return <EcraDeErro aoTentarDeNovo={this.reiniciar} />;
    return this.props.children;
  }
}

const criarEstilos = cores =>
  StyleSheet.create({
    container: { flex: 1, justifyContent: 'center', padding: espacamento.xl, backgroundColor: cores.background },
    titulo: { marginBottom: espacamento.sm },
    texto: { color: cores.textSecondary, marginBottom: espacamento.xl },
  });
