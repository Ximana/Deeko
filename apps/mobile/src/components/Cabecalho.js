import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BotaoIcone from './BotaoIcone';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Cabeçalho dos ecrãs INTERNOS (detalhes, listas, definições...) - título ao
 * centro e botão de voltar. Regra dos cabeçalhos da app:
 *   - ecrãs raiz das 5 abas  → <CabecalhoMarca />
 *   - todos os outros ecrãs  → <Cabecalho />
 * (`CabecalhoEcra` está obsoleto - ver nota nesse ficheiro.)
 */
export default function Cabecalho({ title, onBack, right = null, subtitle }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + espacamento.sm }]}>
      <View style={styles.row}>
        <View style={styles.side}>
          {onBack ? <BotaoIcone name="chevron-left" onPress={onBack} accessibilityLabel="Voltar" /> : null}
        </View>

        <View style={styles.center}>
          <Text style={tipografia.h3} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[tipografia.caption, { color: cores.textSecondary }]}>{subtitle}</Text>
          ) : null}
        </View>

        <View style={[styles.side, styles.sideRight]}>{right}</View>
      </View>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: {
    backgroundColor: cores.background,
    paddingHorizontal: espacamento.lg,
    paddingBottom: espacamento.md,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  side: { width: 40, alignItems: 'flex-start' },
  sideRight: { alignItems: 'flex-end' },
  center: { flex: 1, alignItems: 'center' },
});
