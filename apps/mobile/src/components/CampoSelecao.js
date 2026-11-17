import React, { useState, useMemo } from 'react';
import {
  View,
  Modal,
  Pressable,
  FlatList,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import Icone from './Icone';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { normalizar } from '../utils/localizacao';

/**
 * Campo de selecção (dropdown) - mostra o valor escolhido e, ao tocar,
 * abre uma folha a partir de baixo com a lista de opções e pesquisa.
 *
 * `opcoes`: [{ valor, label, prefixo? }]  (`prefixo` = ex.: emoji da bandeira)
 */
export default function CampoSelecao({
  label,
  valor,
  opcoes,
  onChange,
  placeholder = 'Seleccionar',
  titulo,
  icon,
  pesquisavel = true,
  error,
  style,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [aberto, setAberto] = useState(false);
  const [pesquisa, setPesquisa] = useState('');

  const seleccionada = opcoes.find(o => o.valor === valor);

  const filtradas = useMemo(() => {
    const termo = normalizar(pesquisa);
    if (!termo) return opcoes;
    return opcoes.filter(o => normalizar(o.label).includes(termo));
  }, [opcoes, pesquisa]);

  const fechar = () => {
    setAberto(false);
    setPesquisa('');
  };

  const escolher = opcao => {
    onChange(opcao.valor);
    fechar();
  };

  return (
    <View style={[styles.wrapper, style]}>
      {label ? <Text style={[tipografia.subtitle, styles.label]}>{label}</Text> : null}

      <Pressable
        onPress={() => setAberto(true)}
        style={[styles.campo, error && styles.campoErro]}
        accessibilityRole="button"
        accessibilityLabel={`${label ?? titulo ?? 'Seleccionar'}: ${seleccionada?.label ?? placeholder}`}>
        {icon ? <Icone name={icon} size={18} color={cores.textMuted} style={styles.icon} /> : null}
        {seleccionada?.prefixo ? <Text style={styles.prefixo}>{seleccionada.prefixo}</Text> : null}
        <Text
          numberOfLines={1}
          style={[tipografia.body, styles.valor, !seleccionada && { color: cores.textMuted }]}>
          {seleccionada?.label ?? placeholder}
        </Text>
        <Icone name="chevron-down" size={18} color={cores.textMuted} />
      </Pressable>
      {error ? <Text style={[tipografia.caption, styles.error]}>{error}</Text> : null}

      <Modal visible={aberto} transparent animationType="slide" onRequestClose={fechar}>
        <KeyboardAvoidingView
          style={styles.modalRaiz}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.fundo} onPress={fechar} accessibilityLabel="Fechar" />
          <View style={[styles.folha, { paddingBottom: insets.bottom + espacamento.md }]}>
            <View style={styles.folhaTopo}>
              <Text style={[tipografia.h3, { flex: 1 }]}>{titulo ?? label ?? 'Seleccionar'}</Text>
              <Pressable onPress={fechar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar">
                <Icone name="x" size={22} color={cores.textSecondary} />
              </Pressable>
            </View>

            {pesquisavel ? (
              <View style={styles.pesquisaRow}>
                <Icone name="search" size={16} color={cores.textMuted} style={styles.icon} />
                <TextInput
                  value={pesquisa}
                  onChangeText={setPesquisa}
                  placeholder="Pesquisar"
                  placeholderTextColor={cores.textMuted}
                  autoCorrect={false}
                  style={[tipografia.body, styles.pesquisaInput]}
                />
              </View>
            ) : null}

            <FlatList
              data={filtradas}
              keyExtractor={item => String(item.valor)}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <Text style={[tipografia.body, styles.vazio]}>Nenhum resultado.</Text>
              }
              renderItem={({ item }) => {
                const activa = item.valor === valor;
                return (
                  <Pressable
                    onPress={() => escolher(item)}
                    style={({ pressed }) => [styles.opcao, activa && styles.opcaoActiva, pressed && { opacity: 0.85 }]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: activa }}>
                    {item.prefixo ? <Text style={styles.prefixo}>{item.prefixo}</Text> : null}
                    <Text
                      style={[
                        tipografia.subtitle,
                        { flex: 1 },
                        activa && { fontFamily: tipografia.fontFamily.semiBold, color: cores.primaryDark },
                      ]}>
                      {item.label}
                    </Text>
                    {activa ? <Icone name="check" size={18} color={cores.primaryText} /> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  wrapper: { marginBottom: espacamento.lg },
  label: { marginBottom: espacamento.sm },
  campo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: cores.surfaceAlt,
    borderRadius: raio.md,
    paddingHorizontal: espacamento.md,
    height: 52,
  },
  campoErro: { backgroundColor: cores.errorSoft },
  icon: { marginRight: espacamento.sm },
  prefixo: { fontSize: 20, marginRight: espacamento.sm },
  valor: { flex: 1 },
  error: { color: cores.error, marginTop: espacamento.xs },

  modalRaiz: { flex: 1, justifyContent: 'flex-end' },
  fundo: { ...StyleSheet.absoluteFillObject, backgroundColor: cores.overlay },
  folha: {
    maxHeight: '80%',
    backgroundColor: cores.background,
    borderTopLeftRadius: raio.xl,
    borderTopRightRadius: raio.xl,
    paddingTop: espacamento.lg,
    paddingHorizontal: espacamento.lg,
  },
  folhaTopo: { flexDirection: 'row', alignItems: 'center', marginBottom: espacamento.md },
  pesquisaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: cores.surfaceAlt,
    borderRadius: raio.md,
    paddingHorizontal: espacamento.md,
    height: 46,
    marginBottom: espacamento.sm,
  },
  pesquisaInput: { flex: 1, color: cores.textPrimary, height: '100%' },
  opcao: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: espacamento.md,
    paddingHorizontal: espacamento.sm,
    borderRadius: raio.md,
  },
  opcaoActiva: { backgroundColor: cores.primarySoft },
  vazio: { color: cores.textSecondary, textAlign: 'center', paddingVertical: espacamento.xl },
});
