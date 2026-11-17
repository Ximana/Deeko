import React from 'react';
import { Text } from 'react-native';
import { useTema } from '../context/ContextoTema';

/**
 * Substituto do <Text> nativo que garante que TODO o texto da app
 * tem sempre uma cor consciente do tema activo.
 *
 * Porquê este componente existe:
 * Sem uma cor definida, o <Text> do React Native cai para preto por
 * omissão. Isso passa despercebido no tema claro (preto sobre branco
 * funciona), mas torna o texto invisível no tema escuro (preto sobre
 * fundo escuro). Ao centralizar o valor por omissão aqui - em vez de
 * obrigar cada ecrã a lembrar-se de aplicar `color: cores.textPrimary`
 * - nenhum texto novo ou esquecido consegue voltar a ficar invisível
 * quando o tema muda.
 *
 * A cor por omissão (`cores.textPrimary`) é sempre aplicada primeiro,
 * pelo que qualquer `color` definido no `style` recebido (ex: para
 * texto secundário, sobre um fundo de cor, erros, etc.) continua a
 * sobrepor-se normalmente - este componente só preenche o que faltar.
 */
export default function Texto({ style, ...rest }) {
  const { cores } = useTema();
  return <Text style={[{ color: cores.textPrimary }, style]} {...rest} />;
}
