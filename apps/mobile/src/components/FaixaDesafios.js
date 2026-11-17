import React, { useMemo } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import Text from './Texto';
import BarraProgresso from './BarraProgresso';
import Icone from './Icone';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';
import { formatarValor, fraccao, rotuloPrazo } from '../utils/desafios';

const MAX = 3;

/**
 * Desafios activos na Mbanje (Fase 6). Mostra os desafios em que o utilizador participa (progresso
 * calculado pelo servidor); se ainda não participa em nenhum, mostra os disponíveis. Sem desafios
 * em curso não desenha nada.
 */
export default function FaixaDesafios({ desafios = [], onAbrir, onVerTodos }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const meus = desafios.filter(d => d.aInscrito && !d.concluido);
  const mostrar = (meus.length ? meus : desafios.filter(d => !d.aInscrito)).slice(0, MAX);
  if (!mostrar.length) return null;

  return (
    <View style={styles.raiz}>
      <View style={styles.cabecalho}>
        <Text style={tipografia.subtitle}>{meus.length ? 'Os teus desafios' : 'Desafios para ti'}</Text>
        <Pressable onPress={onVerTodos} hitSlop={8} accessibilityRole="button" accessibilityLabel="Ver todos os desafios">
          <Text style={[tipografia.caption, { color: cores.primaryText }]}>Ver todos</Text>
        </Pressable>
      </View>
      {mostrar.map(d => (
        <Pressable key={d.id} style={styles.cartao} onPress={() => onAbrir?.(d.id)} accessibilityRole="button" accessibilityLabel={d.titulo}>
          <View style={styles.linha}>
            <Icone name="target" size={16} color={cores.primaryText} />
            <Text style={[tipografia.bodySmall, styles.titulo]} numberOfLines={1}>{d.titulo}</Text>
            <Text style={[tipografia.caption, { color: cores.textSecondary }]}>{rotuloPrazo(d)}</Text>
          </View>
          {d.aInscrito ? (
            <>
              <BarraProgresso progress={fraccao(d)} height={6} style={{ marginTop: espacamento.sm }} />
              <Text style={[tipografia.caption, styles.valores]}>
                {formatarValor(d.progresso, d.unidade)}/{formatarValor(d.meta, d.unidade)} {d.unidade}
              </Text>
            </>
          ) : (
            <Text style={[tipografia.caption, styles.valores]}>Meta: {formatarValor(d.meta, d.unidade)} {d.unidade} · toca para participar</Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md },
  cabecalho: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: espacamento.sm },
  cartao: { backgroundColor: cores.surface, borderRadius: raio.md, padding: espacamento.md, marginBottom: espacamento.sm },
  linha: { flexDirection: 'row', alignItems: 'center' },
  titulo: { flex: 1, marginHorizontal: espacamento.sm },
  valores: { color: cores.textSecondary, marginTop: espacamento.xs },
});
