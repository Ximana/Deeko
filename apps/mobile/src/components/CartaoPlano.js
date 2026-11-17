import React, { useMemo } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import Text from './Texto';
import Selo from './Selo';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { duracaoTexto, formatarKz, precoMensal } from '../utils/subscricao';

/**
 * Opção de plano de subscrição (rádio): nome e duração à esquerda, preço à
 * direita e, se o plano for mais barato por mês que o mais curto, o selo
 * "Poupas X%".
 */
export default function CartaoPlano({ plano, seleccionado = false, poupanca = 0, onPress }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const porMes = plano.duracaoDias > 30 ? `${formatarKz(precoMensal(plano))} por mês` : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.linha, seleccionado && styles.linhaActiva, pressed && styles.pressed]}
      accessibilityRole="radio"
      accessibilityState={{ checked: seleccionado }}
      accessibilityLabel={`${plano.nome}, ${duracaoTexto(plano.duracaoDias)}, ${formatarKz(plano.preco)}${plano.etiqueta ? `, ${plano.etiqueta}` : ''}`}>
      <View style={[styles.radio, seleccionado && styles.radioActivo]}>
        {seleccionado ? <View style={styles.radioMiolo} /> : null}
      </View>

      <View style={styles.centro}>
        <Text style={[tipografia.subtitle, seleccionado && styles.nomeActivo]}>{plano.nome}</Text>
        <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{duracaoTexto(plano.duracaoDias)}</Text>
        {plano.descricao ? <Text style={[tipografia.caption, { color: cores.textSecondary, marginTop: 2 }]}>{plano.descricao}</Text> : null}
        {plano.beneficios?.length ? (
          <View style={{ marginTop: espacamento.xs }}>
            {plano.beneficios.map(b => (
              <Text key={b} style={[tipografia.caption, { color: cores.textPrimary }]}>{`• ${b}`}</Text>
            ))}
          </View>
        ) : null}
        {poupanca > 0 || plano.etiqueta ? (
          <View style={styles.selo}>
            {plano.etiqueta ? <Selo label={plano.etiqueta} tone="primary" /> : <Selo label={`Poupas ${poupanca}%`} tone="primary" />}
          </View>
        ) : null}
      </View>

      <View style={styles.direita}>
        {plano.precoOriginal ? <Text style={[tipografia.caption, { color: cores.textMuted, textDecorationLine: 'line-through' }]}>{formatarKz(plano.precoOriginal)}</Text> : null}
        <Text style={tipografia.h3}>{formatarKz(plano.preco)}</Text>
        {porMes ? <Text style={[tipografia.caption, { color: cores.textSecondary }]}>{porMes}</Text> : null}
      </View>
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: espacamento.md,
    borderRadius: raio.md,
    backgroundColor: cores.surfaceAlt,
    borderWidth: 1.5,
    borderColor: cores.transparent,
    marginBottom: espacamento.sm,
  },
  linhaActiva: { backgroundColor: cores.primarySoft, borderColor: cores.primaryText },
  pressed: { opacity: 0.85 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: raio.full,
    borderWidth: 2,
    borderColor: cores.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: espacamento.md,
  },
  radioActivo: { borderColor: cores.primaryText },
  radioMiolo: { width: 11, height: 11, borderRadius: raio.full, backgroundColor: cores.primary },
  centro: { flex: 1 },
  nomeActivo: { color: cores.primaryDark },
  selo: { marginTop: espacamento.xs },
  direita: { alignItems: 'flex-end', marginLeft: espacamento.sm },
});
