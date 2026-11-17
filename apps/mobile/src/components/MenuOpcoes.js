import React, { useMemo } from 'react';
import { View, Modal, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import Icone from './Icone';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Menu de opções (folha a partir de baixo) - usado pelos "três pontos"
 * das publicações. `opcoes`: [{ icon, label, onPress, perigo? }].
 * Fecha sozinho depois de tocar numa opção.
 */
export default function MenuOpcoes({ visivel, onFechar, opcoes = [], titulo }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={onFechar}>
      <View style={styles.raiz}>
        <Pressable style={styles.fundo} onPress={onFechar} accessibilityLabel="Fechar menu" />
        <View style={[styles.folha, { paddingBottom: insets.bottom + espacamento.md }]}>
          <View style={styles.pega} />
          {titulo ? <Text style={[tipografia.caption, styles.titulo]}>{titulo}</Text> : null}
          {opcoes.map(o => (
            <Pressable
              key={o.label}
              onPress={() => {
                onFechar();
                // Deixa o modal fechar antes de abrir alertas/partilha.
                setTimeout(() => o.onPress?.(), 250);
              }}
              style={({ pressed }) => [styles.opcao, pressed && { opacity: 0.7 }]}
              accessibilityRole="button">
              <Icone name={o.icon} size={20} color={o.perigo ? cores.error : cores.textPrimary} />
              <Text style={[tipografia.subtitle, styles.label, o.perigo && { color: cores.error }]}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { flex: 1, justifyContent: 'flex-end' },
  fundo: { ...StyleSheet.absoluteFillObject, backgroundColor: cores.overlay },
  folha: {
    backgroundColor: cores.background,
    borderTopLeftRadius: raio.xl,
    borderTopRightRadius: raio.xl,
    paddingTop: espacamento.sm,
    paddingHorizontal: espacamento.lg,
  },
  pega: {
    alignSelf: 'center', width: 40, height: 4, borderRadius: raio.full,
    backgroundColor: cores.border, marginBottom: espacamento.sm,
  },
  titulo: { color: cores.textSecondary, marginBottom: espacamento.xs },
  opcao: { flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.md },
  label: { marginLeft: espacamento.md },
});
