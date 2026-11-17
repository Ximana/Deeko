import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppleButton } from '@invertase/react-native-apple-authentication';
import { useTema } from '../context/ContextoTema';
import { raio } from '../theme';
import { loginAppleDisponivel } from '../services/firebase/autenticacao';

/**
 * Botão "Continuar com a Apple" (só iOS 13+; noutros sítios não desenha nada).
 *
 * Usa o botão NATIVO da Apple (`ASAuthorizationAppleIDButton`) e não um botão próprio: as regras da App Store
 * (HIG) exigem o logótipo e o estilo oficiais, e o texto vem traduzido pelo sistema. Preto no tema claro e
 * branco no escuro, como a Apple recomenda. A altura (52) iguala a dos botões Google/Email.
 */
export default function BotaoApple({ onPress, loading = false, disabled = false, style }) {
  const { escuro, cores } = useTema();
  const styles = useMemo(() => criarEstilos(), []);

  if (!loginAppleDisponivel()) return null;

  const inactivo = loading || disabled;
  return (
    <View style={[styles.contentor, inactivo && styles.inactivo, style]} pointerEvents={inactivo ? 'none' : 'auto'}>
      <AppleButton
        buttonStyle={escuro ? AppleButton.Style.WHITE : AppleButton.Style.BLACK}
        buttonType={AppleButton.Type.CONTINUE}
        cornerRadius={raio.md}
        style={styles.botao}
        onPress={onPress}
      />
      {loading ? (
        <View style={styles.sobreposicao} pointerEvents="none">
          <ActivityIndicator size="small" color={escuro ? cores.background : cores.white} />
        </View>
      ) : null}
    </View>
  );
}

const criarEstilos = () =>
  StyleSheet.create({
    contentor: { flex: 1, height: 52 },
    inactivo: { opacity: 0.6 },
    botao: { flex: 1, height: 52 },
    sobreposicao: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  });
