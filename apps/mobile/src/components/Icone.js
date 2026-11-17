import React from 'react';
import Feather from 'react-native-vector-icons/Feather';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTema } from '../context/ContextoTema';

// Conjunto de ícones por omissão: Feather (traço fino, moderno), usado em
// quase toda a app. Alguns logótipos de marcas (ex.: Apple) não existem no
// Feather - para esses casos aceitamos um `set` alternativo, em vez de
// duplicar wrappers de ícones por cada ecrã que precise de um logótipo.
const CONJUNTOS = {
  feather: Feather,
  materialCommunity: MaterialCommunityIcons,
};

/**
 * Wrapper único para os ícones da app. Se um dia quiseres trocar o pacote
 * de ícones por omissão, muda só aqui.
 */
export default function Icone({ name, size = 22, color, style, set = 'feather' }) {
  const { cores } = useTema();
  const corFinal = color ?? cores.textPrimary;
  const ComponenteIcone = CONJUNTOS[set] ?? Feather;
  return <ComponenteIcone name={name} size={size} color={corFinal} style={style} />;
}
