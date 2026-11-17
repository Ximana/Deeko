import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Texto';
import Cartao from './Cartao';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { formatarPace } from '../utils/metricasActividade';

/**
 * Tabela de splits (1 km, 2 km, 3 km...) com tempo, pace e velocidade de
 * cada quilómetro - ver utils/splitsActividade.js para o cálculo. Sem
 * splits (percurso sem timestamps, actividade muito curta) o componente
 * não renderiza nada, para o ecrã não mostrar uma secção "SPLITS" vazia.
 */
export default function TabelaSplits({ splits = [], style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  if (!splits.length) return null;

  return (
    <Cartao style={[styles.cartao, style]}>
      <View style={[styles.linha, styles.cabecalho]}>
        <Text style={[tipografia.caption, styles.colKm, styles.cabecalhoTexto]}>KM</Text>
        <Text style={[tipografia.caption, styles.col, styles.cabecalhoTexto]}>TEMPO</Text>
        <Text style={[tipografia.caption, styles.col, styles.cabecalhoTexto]}>PACE</Text>
        <Text style={[tipografia.caption, styles.col, styles.cabecalhoTexto]}>VELOCIDADE</Text>
      </View>
      {splits.map((split, indice) => (
        <View
          key={split.km}
          style={[styles.linha, indice < splits.length - 1 && styles.linhaComDivisor]}>
          <Text style={[tipografia.subtitle, styles.colKm]}>
            {split.km} km{split.parcial ? ` (${split.distanciaKm.toFixed(2)})` : ''}
          </Text>
          <Text style={[tipografia.body, styles.col]}>
            {String(Math.floor(split.tempoSeg / 60)).padStart(2, '0')}:
            {String(split.tempoSeg % 60).padStart(2, '0')}
          </Text>
          <Text style={[tipografia.body, styles.col]}>{formatarPace(split.paceMinKm)}</Text>
          <Text style={[tipografia.body, styles.col]}>
            {split.velocidadeKmH != null ? `${split.velocidadeKmH.toFixed(1)} km/h` : '--'}
          </Text>
        </View>
      ))}
    </Cartao>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  cartao: { paddingVertical: espacamento.xs },
  linha: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.sm,
    paddingHorizontal: espacamento.md,
  },
  linhaComDivisor: { borderBottomWidth: 1, borderBottomColor: cores.divider },
  cabecalho: { paddingTop: espacamento.xs, paddingBottom: espacamento.xs },
  cabecalhoTexto: { color: cores.textMuted },
  colKm: { flex: 1.1 },
  col: { flex: 1, textAlign: 'right' },
});
