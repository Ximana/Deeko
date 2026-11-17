import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import Text from './Texto';
import { tipografia, espacamento } from '../theme';
import { useTema } from '../context/ContextoTema';

/** Rodapé das listas paginadas: rodinha a carregar ou o erro (com toque para repetir). */
export default function RodapeLista({ aCarregar, erro, onRepetir }) {
  const { cores } = useTema();
  if (!aCarregar && !erro) return null;
  return (
    <View style={{ paddingVertical: espacamento.lg, alignItems: 'center' }}>
      {aCarregar ? <ActivityIndicator color={cores.primaryText} /> : null}
      {erro ? (
        <Text onPress={onRepetir} style={[tipografia.bodySmall, { color: cores.error ?? cores.primaryText, textAlign: 'center' }]}>
          {erro} Toca para repetir.
        </Text>
      ) : null}
    </View>
  );
}
