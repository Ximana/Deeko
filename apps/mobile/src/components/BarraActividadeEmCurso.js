import React, { useMemo } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Text from './Texto';
import Icone from './Icone';
import { raio, espacamento, tipografia, sombra } from '../theme';
import { useTema } from '../context/ContextoTema';
import { useActividadeEmCurso } from '../context/ContextoActividadeEmCurso';
import { ROTAS } from '../navigation/rotas';

const ICONE_TIPO = { CORRIDA: 'trending-up', CICLISMO: 'wind', CAMINHADA: 'map-pin' };
const LABEL_TIPO = { CORRIDA: 'Kibidi', CICLISMO: 'Pedalada', CAMINHADA: 'Matutinar' };

function formatarTempo(totalSegundos) {
  const h = Math.floor(totalSegundos / 3600);
  const m = Math.floor((totalSegundos % 3600) / 60);
  const s = totalSegundos % 60;
  const par = n => String(n).padStart(2, '0');
  return h > 0 ? `${par(h)}:${par(m)}:${par(s)}` : `${par(m)}:${par(s)}`;
}

/**
 * Indicador persistente de "actividade em curso", visível em qualquer
 * ecrã da app (fora do próprio ecrã de acompanhamento). Ao tocar, leva
 * de volta à actividade sem a interromper - ela nunca pára só por o
 * utilizador ter ido a outro separador do menu.
 */
export default function BarraActividadeEmCurso({ style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const navigation = useNavigation();
  const { actividade, emCurso, pausada, segundosDecorridos, noEcraAcompanhamento } = useActividadeEmCurso();

  if (!emCurso || noEcraAcompanhamento) return null;

  const irParaActividade = () => {
    navigation.navigate(ROTAS.TAB_DESAFIOS, { screen: ROTAS.INICIAR_ACTIVIDADE });
  };

  return (
    <Pressable
      onPress={irParaActividade}
      style={[styles.container, style]}
      accessibilityRole="button"
      accessibilityLabel="Actividade em curso, toca para continuar">
      <View style={[styles.iconWrap, pausada && styles.iconWrapPausada]}>
        <Icone name={ICONE_TIPO[actividade.tipo] ?? 'activity'} size={18} color={cores.primary} />
      </View>
      <View style={styles.texto}>
        <Text style={[tipografia.subtitle, { color: cores.textOnPrimary }]} numberOfLines={1}>
          {pausada ? `${LABEL_TIPO[actividade.tipo]} em pausa` : `${LABEL_TIPO[actividade.tipo]} em curso`}
        </Text>
        <Text style={[tipografia.caption, styles.subtexto]} numberOfLines={1}>
          Toca para continuar
        </Text>
      </View>
      <Text style={[tipografia.subtitle, { color: cores.textOnPrimary }]}>{formatarTempo(segundosDecorridos())}</Text>
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: cores.primary,
    borderRadius: raio.full,
    paddingVertical: espacamento.sm,
    paddingHorizontal: espacamento.md,
    marginHorizontal: espacamento.lg,
    ...sombra.soft,
  },
  iconWrap: {
    width: 32, height: 32, borderRadius: raio.full, backgroundColor: cores.textOnPrimary,
    alignItems: 'center', justifyContent: 'center',
  },
  iconWrapPausada: { backgroundColor: cores.textMuted },
  texto: { flex: 1, marginHorizontal: espacamento.sm },
  subtexto: { color: cores.textOnPrimary, opacity: 0.75 },
});
