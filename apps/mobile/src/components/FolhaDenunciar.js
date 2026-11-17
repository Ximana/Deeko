import React, { useEffect, useMemo, useState } from 'react';
import { View, Modal, Pressable, TextInput, ScrollView, KeyboardAvoidingView, Platform, StyleSheet, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import Icone from './Icone';
import Botao from './Botao';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { MOTIVOS_DENUNCIA, mensagemDoErro } from '../utils/social';

const { post } = tipografia;
const MAX_DETALHE = 500;

/**
 * Folha (a partir de baixo) para DENUNCIAR uma publicação, uma dica ou um utilizador (D7, exigido pelas lojas).
 * Escolhe-se o motivo; o detalhe é opcional (obrigatório em "Outro motivo"). `onEnviar(motivo, detalhe)` é
 * assíncrona: se falhar, a folha fica aberta e mostra o motivo.
 *
 * `titulo`: ex. "Denunciar publicação". Depois de enviar mostra um agradecimento.
 */
export default function FolhaDenunciar({ visivel, onFechar, titulo = 'Denunciar', onEnviar }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [motivo, setMotivo] = useState(null);
  const [detalhe, setDetalhe] = useState('');
  const [aEnviar, setAEnviar] = useState(false);

  useEffect(() => {
    if (visivel) {
      setMotivo(null);
      setDetalhe('');
      setAEnviar(false);
    }
  }, [visivel]);

  const exigeDetalhe = motivo === 'OUTRO';
  const podeEnviar = !!motivo && (!exigeDetalhe || detalhe.trim().length >= 5) && !aEnviar;

  const enviar = async () => {
    if (!podeEnviar) return;
    setAEnviar(true);
    try {
      await onEnviar?.(motivo, detalhe.trim() || null);
      onFechar?.();
      Alert.alert('Obrigado', 'Recebemos a tua denúncia e vamos analisá-la.');
    } catch (erro) {
      setAEnviar(false);
      Alert.alert('Não foi possível denunciar', mensagemDoErro(erro));
    }
  };

  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={onFechar}>
      <KeyboardAvoidingView style={styles.raiz} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.fundo} onPress={onFechar} accessibilityLabel="Fechar" />
        <View style={[styles.folha, { paddingBottom: insets.bottom + espacamento.md }]}>
          <View style={styles.pega} />
          <View style={styles.cabecalho}>
            <Text style={post.titulo}>{titulo}</Text>
            <Pressable onPress={onFechar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar">
              <Icone name="x" size={20} color={cores.textSecondary} />
            </Pressable>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.corpo} showsVerticalScrollIndicator={false}>
            <Text style={[post.apoio, styles.ajuda]}>Porque estás a denunciar? A pessoa não vai saber que foste tu.</Text>
            {MOTIVOS_DENUNCIA.map(m => {
              const activo = motivo === m.chave;
              return (
                <Pressable
                  key={m.chave}
                  onPress={() => setMotivo(m.chave)}
                  style={styles.linha}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: activo }}>
                  <View style={[styles.radio, activo && { borderColor: cores.primaryText }]}>{activo ? <View style={[styles.radioMiolo, { backgroundColor: cores.primary }]} /> : null}</View>
                  <Text style={[post.corpo, { flex: 1 }]}>{m.rotulo}</Text>
                </Pressable>
              );
            })}
            {motivo ? (
              <TextInput
                value={detalhe}
                onChangeText={setDetalhe}
                placeholder={exigeDetalhe ? 'Explica o motivo (obrigatório)' : 'Queres acrescentar algo? (opcional)'}
                placeholderTextColor={cores.textMuted}
                multiline
                maxLength={MAX_DETALHE}
                style={[post.corpo, styles.input]}
                accessibilityLabel="Detalhe da denúncia"
              />
            ) : null}
          </ScrollView>

          <View style={styles.rodape}>
            <Botao title={aEnviar ? 'A enviar…' : 'Enviar denúncia'} onPress={enviar} disabled={!podeEnviar} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { flex: 1, justifyContent: 'flex-end' },
  fundo: { ...StyleSheet.absoluteFillObject, backgroundColor: cores.overlay },
  folha: { maxHeight: '90%', backgroundColor: cores.background, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingTop: espacamento.sm },
  pega: { alignSelf: 'center', width: 40, height: 4, borderRadius: raio.full, backgroundColor: cores.border, marginBottom: espacamento.sm },
  cabecalho: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: espacamento.lg, paddingBottom: espacamento.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: cores.divider,
  },
  corpo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.md },
  ajuda: { color: cores.textSecondary, marginBottom: espacamento.sm },
  linha: { flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.md, columnGap: espacamento.md },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: cores.border, alignItems: 'center', justifyContent: 'center' },
  radioMiolo: { width: 10, height: 10, borderRadius: 5 },
  input: {
    minHeight: 80, maxHeight: 140, marginTop: espacamento.md, backgroundColor: cores.surfaceAlt, color: cores.textPrimary,
    borderRadius: raio.lg, paddingHorizontal: espacamento.md, paddingVertical: 10, textAlignVertical: 'top',
  },
  rodape: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md },
});
