import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, KeyboardAvoidingView, Platform } from 'react-native';
import Texto from './Texto';
import Botao from './Botao';
import CampoTexto from './CampoTexto';
import { useTema } from '../context/ContextoTema';
import { espacamento, raio, tipografia } from '../theme';

/**
 * Pede a palavra passe actual antes de uma acção sensível (eliminar conta).
 * O Firebase exige uma autenticação recente para estas operações.
 */
export default function FolhaConfirmarSenha({
  visivel, titulo, descricao, rotuloConfirmar = 'Confirmar', erro, aCarregar, aoConfirmar, aoCancelar,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [senha, setSenha] = useState('');

  useEffect(() => {
    if (!visivel) setSenha('');
  }, [visivel]);

  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={aoCancelar} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.fundo} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={aCarregar ? undefined : aoCancelar} accessibilityLabel="Fechar" />
        <View style={styles.cartao}>
          <Texto style={tipografia.h2}>{titulo}</Texto>
          {descricao ? <Texto style={[tipografia.body, styles.descricao]}>{descricao}</Texto> : null}
          <CampoTexto
            value={senha}
            onChangeText={setSenha}
            placeholder="Palavra passe"
            secureTextEntry
            autoFocus
            error={erro}
            returnKeyType="done"
            onSubmitEditing={() => senha && aoConfirmar(senha)}
          />
          <View style={styles.acoes}>
            <Botao title="Cancelar" variant="secondary" onPress={aoCancelar} disabled={aCarregar} style={styles.acao} />
            <Botao
              title={rotuloConfirmar}
              variant="danger"
              onPress={() => aoConfirmar(senha)}
              loading={aCarregar}
              disabled={!senha}
              style={styles.acao}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const criarEstilos = cores =>
  StyleSheet.create({
    fundo: { flex: 1, justifyContent: 'center', padding: espacamento.xl, backgroundColor: 'rgba(0,0,0,0.5)' },
    cartao: { backgroundColor: cores.surface, borderRadius: raio.lg, padding: espacamento.xl },
    descricao: { color: cores.textSecondary, marginTop: espacamento.xs, marginBottom: espacamento.lg },
    acoes: { flexDirection: 'row', marginTop: espacamento.lg },
    acao: { flex: 1, marginHorizontal: espacamento.xs },
  });
