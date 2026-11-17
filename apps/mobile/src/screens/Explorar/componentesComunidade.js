import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Avatar, Selo, Texto as Text } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { mensagemDoErro } from '../../utils/social';

/**
 * Peças partilhadas pelos ecrãs reais de Matanga e eventos (Fase 9).
 */

/**
 * Corre uma acção do servidor com estado de "a trabalhar" e erro em português (`Alert`).
 *   const { aTrabalhar, executar } = useAccao();
 *   await executar(() => sairDaMatanga(id), { erro: 'Não foi possível sair', aoConcluir: r => ... });
 * Devolve `true` se correu bem. Duas acções ao mesmo tempo não se atropelam (a segunda é ignorada).
 */
export function useAccao() {
  const [aTrabalhar, setATrabalhar] = useState(false);
  const ocupado = useRef(false);
  const executar = useCallback(async (fn, { erro = 'Não foi possível concluir', aoConcluir } = {}) => {
    if (ocupado.current) return false;
    ocupado.current = true;
    setATrabalhar(true);
    try {
      const r = await fn();
      await aoConcluir?.(r);
      return true;
    } catch (e) {
      Alert.alert(erro, mensagemDoErro(e));
      return false;
    } finally {
      ocupado.current = false;
      setATrabalhar(false);
    }
  }, []);
  return { aTrabalhar, executar };
}

/** Pede confirmação antes de uma acção destrutiva. */
export const confirmar = (titulo, mensagem, textoAccao, aoConfirmar) =>
  Alert.alert(titulo, mensagem, [
    { text: 'Voltar', style: 'cancel' },
    { text: textoAccao, style: 'destructive', onPress: aoConfirmar },
  ]);

/** Uma pessoa numa lista (Kamone, inscrito, pedido): avatar, nome, subtítulo, selo e acções à direita. */
export function LinhaPessoa({ nome, avatarUrl, subtitulo, selo, tomSelo = 'neutral', children, onPress }) {
  const { cores } = useTema();
  return (
    <Pressable style={estilos.linha} accessibilityLabel={nome} onPress={onPress} disabled={!onPress}>
      <Avatar uri={avatarUrl} nome={nome} size={44} iconeSemFoto />
      <View style={estilos.textos}>
        <Text style={tipografia.subtitle} numberOfLines={1}>{nome}</Text>
        {subtitulo ? <Text style={[tipografia.caption, { color: cores.textSecondary }]} numberOfLines={1}>{subtitulo}</Text> : null}
      </View>
      {selo ? <Selo label={selo} tone={tomSelo} /> : null}
      {children}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.sm },
  textos: { flex: 1, minWidth: 0, marginLeft: espacamento.md, marginRight: espacamento.sm },
});
