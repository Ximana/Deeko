import React, { useMemo } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

// Sigla de reserva (até 2 letras) a partir do nome - usada quando a marca não
// tem nem logótipo (`logoUrl`) nem ícone definido em `logo.icone`.
function sigla(nome = '') {
  return nome
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0].toUpperCase())
    .join('');
}

/**
 * Logótipo padrão de uma empresa / marca / parceiro.
 *
 * É o ÚNICO sítio onde a app desenha o logótipo de uma marca - todas as telas
 * (parceiros, loja, trocas, eventos patrocinados...) usam este componente, por
 * isso o aspecto é igual em todo o lado.
 *
 * Ordem de preferência:
 *   1) `marca.logoUrl`  → imagem real da marca (quando existir);
 *   2) `marca.logo`     → logótipo de exemplo: quadrado arredondado na cor da
 *                         marca com um ícone desportivo a branco;
 *   3) sigla do nome    → último recurso.
 *
 * Formato esperado de `marca` (ver `parceiros` em utils/dadosSimulados.js):
 *   { nome, logoUrl, logo: { cor: '#7CFF07', icone: 'dumbbell', iconSet: 'materialCommunity' } }
 *
 * @param {number} size  Lado do quadrado em dp (ex.: 28 listas pequenas,
 *                       44 listas, 64–88 destaques).
 */
export default function LogoMarca({ marca, size = 44, style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  if (!marca) return null;

  const dim = { width: size, height: size, borderRadius: size * 0.28 };
  const etiqueta = `Logótipo ${marca.nome ?? ''}`.trim();

  if (marca.logoUrl) {
    return (
      <View style={[styles.base, styles.imagemFundo, dim, style]} accessibilityRole="image" accessibilityLabel={etiqueta}>
        <Image source={{ uri: marca.logoUrl }} style={{ width: size * 0.76, height: size * 0.76 }} resizeMode="contain" />
      </View>
    );
  }

  const logo = marca.logo ?? {};
  // Sem cor própria da marca → fundo verde da Deeko com ícone escuro (o verde-lima é claro);
  // com cor própria → ícone branco, como sempre.
  const iconeCor = logo.cor ? '#FFFFFF' : cores.textOnPrimary;
  return (
    <View
      style={[styles.base, dim, { backgroundColor: logo.cor ?? cores.primary }, style]}
      accessibilityRole="image"
      accessibilityLabel={etiqueta}>
      {logo.icone ? (
        <Icone set={logo.iconSet ?? 'materialCommunity'} name={logo.icone} size={size * 0.56} color={iconeCor} />
      ) : (
        <Text style={[tipografia.subtitle, { color: iconeCor, fontSize: size * 0.36 }]}>{sigla(marca.nome)}</Text>
      )}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  imagemFundo: { backgroundColor: cores.surfaceAlt },
});
