import React, { useMemo, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import Avatar from './Avatar';
import Icone from './Icone';
import MenuOpcoes from './MenuOpcoes';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { formatarDataHora } from '../utils/formatosActividade';

/**
 * Publicação partilhada no feed (como o "partilhar" das outras redes): uma
 * linha por cima - "<quem partilhou> partilhou" + data - e, por baixo, a
 * publicação ORIGINAL tal como ela aparece (autor, data, conteúdo, mapa...).
 *
 *   <CartaoPartilha partilha={item} onAnular={() => ...}>
 *     <CartaoPublicacao {...propsDe(item.partilhaDe)} />
 *   </CartaoPartilha>
 */
export default function CartaoPartilha({ partilha, onAnular, onAbrirPerfil, children }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [menuAberto, setMenuAberto] = useState(false);
  const { utilizador, data, texto } = partilha;

  return (
    <View style={styles.wrapper}>
      <MenuOpcoes
        visivel={menuAberto}
        onFechar={() => setMenuAberto(false)}
        titulo="Publicação partilhada"
        opcoes={[{ icon: 'trash-2', label: 'Anular partilha', onPress: onAnular, perigo: true }]}
      />
      <View style={styles.topo}>
        <Pressable style={styles.autor} onPress={onAbrirPerfil} hitSlop={4}>
          <Avatar uri={utilizador?.avatarUrl} nome={utilizador?.nome} size={28} iconeSemFoto />
          <View style={styles.textos}>
            <View style={styles.linhaTexto}>
              <Icone name="repeat" size={13} color={cores.textMuted} />
              <Text style={[tipografia.bodySmall, styles.legenda]} numberOfLines={1}>
                <Text style={[tipografia.bodySmall, styles.nome]}>{utilizador?.nome ?? 'Tu'}</Text> partilhou
              </Text>
            </View>
            <Text style={[tipografia.caption, styles.data]}>{formatarDataHora(data)}</Text>
          </View>
        </Pressable>
        <Pressable onPress={() => setMenuAberto(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Mais opções">
          <Icone name="more-horizontal" size={20} color={cores.primaryText} />
        </Pressable>
      </View>
      {texto ? <Text style={[tipografia.body, styles.texto]}>{texto}</Text> : null}
      {children}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  wrapper: { backgroundColor: cores.background, marginBottom: espacamento.sm },
  topo: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: espacamento.lg, paddingTop: espacamento.md,
  },
  autor: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: espacamento.sm },
  textos: { marginLeft: espacamento.sm, flex: 1 },
  linhaTexto: { flexDirection: 'row', alignItems: 'center' },
  legenda: { color: cores.textSecondary, marginLeft: espacamento.xs, flexShrink: 1 },
  nome: { color: cores.textPrimary, fontFamily: tipografia.fontFamily.bold },
  data: { color: cores.textMuted },
  texto: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md },
});
