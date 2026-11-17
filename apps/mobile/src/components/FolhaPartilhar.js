import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Modal,
  Pressable,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import Avatar from './Avatar';
import Icone from './Icone';
import Botao from './Botao';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

const MAX_CARACTERES = 300;
const { post } = tipografia;

/**
 * Folha (a partir de baixo) para partilhar a publicação de outra pessoa no
 * próprio feed: campo para escrever algo (opcional) e, por baixo, um resumo
 * da publicação que vai ser partilhada. Mesmo padrão visual de
 * `FolhaComentarios` / `MenuOpcoes`.
 *
 * `publicacao`: a publicação original.
 * `utilizador`: quem partilha (avatar do campo de texto).
 * `onConfirmar(texto)`: texto já sem espaços nas pontas ('' se não escreveu nada).
 */
export default function FolhaPartilhar({ visivel, onFechar, publicacao, utilizador, onConfirmar }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [texto, setTexto] = useState('');

  // Cada vez que a folha abre começa em branco.
  useEffect(() => {
    if (visivel) setTexto('');
  }, [visivel]);

  const autor = publicacao?.utilizador;
  const resumo = [publicacao?.local, publicacao?.desafioTitulo, publicacao?.descricao].filter(Boolean).join(' · ');

  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={onFechar}>
      <KeyboardAvoidingView style={styles.raiz} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.fundo} onPress={onFechar} accessibilityLabel="Fechar" />

        <View style={[styles.folha, { paddingBottom: insets.bottom + espacamento.md }]}>
          <View style={styles.pega} />
          <View style={styles.cabecalho}>
            <Text style={post.titulo}>Partilhar</Text>
            <Pressable onPress={onFechar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar">
              <Icone name="x" size={20} color={cores.textSecondary} />
            </Pressable>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.corpo} showsVerticalScrollIndicator={false}>
            <View style={styles.escrever}>
              <Avatar uri={utilizador?.avatarUrl} nome={utilizador?.nome} size={36} />
              <TextInput
                value={texto}
                onChangeText={setTexto}
                placeholder="Escreve alguma coisa..."
                placeholderTextColor={cores.textMuted}
                multiline
                autoFocus
                maxLength={MAX_CARACTERES}
                style={[post.corpo, styles.input]}
                accessibilityLabel="Escrever sobre a publicação"
              />
            </View>

            {/* Resumo da publicação original. */}
            <View style={styles.original}>
              <Avatar uri={autor?.avatarUrl} nome={autor?.nome} size={32} />
              <View style={styles.originalTextos}>
                <Text style={post.titulo} numberOfLines={1}>{autor?.nome}</Text>
                {resumo ? <Text style={[post.apoio, styles.apoio]} numberOfLines={2}>{resumo}</Text> : null}
                {publicacao?.distanciaKm != null ? (
                  <Text style={[post.apoio, styles.apoio]}>
                    {publicacao.distanciaKm.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km
                    {publicacao.ritmo ? ` · ${publicacao.ritmo} /km` : ''}
                  </Text>
                ) : null}
              </View>
            </View>
          </ScrollView>

          <View style={styles.rodape}>
            <Botao title="Partilhar" onPress={() => onConfirmar?.(texto.trim())} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { flex: 1, justifyContent: 'flex-end' },
  fundo: { ...StyleSheet.absoluteFillObject, backgroundColor: cores.overlay },
  folha: {
    maxHeight: '85%',
    backgroundColor: cores.background,
    borderTopLeftRadius: raio.xl,
    borderTopRightRadius: raio.xl,
    paddingTop: espacamento.sm,
  },
  pega: {
    alignSelf: 'center', width: 40, height: 4, borderRadius: raio.full,
    backgroundColor: cores.border, marginBottom: espacamento.sm,
  },
  cabecalho: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: espacamento.lg, paddingBottom: espacamento.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: cores.divider,
  },
  corpo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md },
  escrever: { flexDirection: 'row', alignItems: 'flex-start' },
  input: {
    flex: 1, minHeight: 80, maxHeight: 160, marginLeft: espacamento.md,
    backgroundColor: cores.surfaceAlt, color: cores.textPrimary,
    borderRadius: raio.lg, paddingHorizontal: espacamento.md,
    paddingTop: Platform.OS === 'ios' ? 10 : 8, paddingBottom: Platform.OS === 'ios' ? 10 : 8,
    textAlignVertical: 'top',
  },
  original: {
    flexDirection: 'row', alignItems: 'flex-start', marginTop: espacamento.lg,
    padding: espacamento.md, borderRadius: raio.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: cores.border,
  },
  originalTextos: { flex: 1, marginLeft: espacamento.md },
  apoio: { color: cores.textSecondary, marginTop: 2 },
  rodape: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md },
});
