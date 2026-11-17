import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import Text from './Texto';
import Icone from './Icone';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Linha "rótulo + valor" com botão para copiar o valor (IBAN, referência,
 * entidade...). `valor` é o que vai para a área de transferência (sem
 * espaços); `valorExibido` (opcional) é o que se lê no ecrã.
 */
export default function LinhaCopiavel({ label, valor, valorExibido, copiavel = true }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [copiado, setCopiado] = useState(false);
  const temporizador = useRef(null);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  const copiar = () => {
    Clipboard.setString(String(valor));
    setCopiado(true);
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setCopiado(false), 1500);
  };

  return (
    <View style={styles.linha}>
      <View style={{ flex: 1 }}>
        <Text style={[tipografia.caption, { color: cores.textSecondary }]}>{label}</Text>
        <Text style={tipografia.subtitle} selectable>{valorExibido ?? valor}</Text>
      </View>
      {copiavel ? (
        <Pressable
          onPress={copiar}
          hitSlop={10}
          style={styles.botao}
          accessibilityRole="button"
          accessibilityLabel={copiado ? `${label} copiado` : `Copiar ${label}`}>
          <Icone name={copiado ? 'check' : 'copy'} size={18} color={copiado ? cores.primaryText : cores.textPrimary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.sm },
  botao: { padding: espacamento.sm, marginLeft: espacamento.sm },
});
