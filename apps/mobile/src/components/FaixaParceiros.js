import React, { useMemo } from 'react';
import { View, Image, Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import LogoMarca from './LogoMarca';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Faixa de logótipos dos parceiros (fundo da Fezada). Fica creme nos dois
 * temas porque os logótipos reais são desenhados para fundo claro.
 * Sem `parceiros`, mostra só o espaço reservado (faixa vazia). Cada logótipo abre o parceiro (`onAbrirParceiro(parceiro)`).
 *
 * Parceiro com `logoUrl` mostra a imagem real; sem ela, o logótipo de exemplo
 * (<LogoMarca>) + nome - ver LOGOTIPOS.md.
 */
export default function FaixaParceiros({ parceiros = [], onAbrirParceiro }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);

  return (
    <View style={styles.faixa}>
      {parceiros.map(p => (
        <Pressable
          key={p.id}
          onPress={() => onAbrirParceiro?.(p)}
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel={`Parceiro ${p.nome}`}>
          {p.logoUrl ? (
            <Image source={{ uri: p.logoUrl }} style={styles.imagem} resizeMode="contain" />
          ) : (
            <>
              <LogoMarca marca={p} size={30} />
              <Text style={[tipografia.caption, styles.nome]} numberOfLines={1}>{p.nome}</Text>
            </>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  faixa: {
    backgroundColor: cores.faixaParceiros,
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', alignItems: 'center',
    paddingHorizontal: espacamento.md, paddingVertical: espacamento.sm, rowGap: espacamento.sm,
    minHeight: 88,
  },
  item: { flexDirection: 'row', alignItems: 'center', height: 36, maxWidth: '46%' },
  imagem: { width: 86, height: 34 },
  nome: { color: cores.textoSobreFaixa, marginLeft: espacamento.xs, fontFamily: tipografia.fontFamily.bold, flexShrink: 1 },
});
