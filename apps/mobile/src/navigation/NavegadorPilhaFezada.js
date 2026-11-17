import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROTAS } from './rotas';

import EcraFezada from '../screens/Fezada/EcraFezada';
import EcraCarteiraPontos from '../screens/Fezada/EcraCarteiraPontos';
import EcraLoja from '../screens/Fezada/EcraLoja';
import EcraDetalheRecompensa from '../screens/Fezada/EcraDetalheRecompensa';
import EcraMeusResgates from '../screens/Fezada/EcraMeusResgates';
import EcraDetalheResgate from '../screens/Fezada/EcraDetalheResgate';
import EcraParceiros from '../screens/Fezada/EcraParceiros';
import EcraDetalheParceiro from '../screens/Fezada/EcraDetalheParceiro';

const Stack = createNativeStackNavigator();

// Pilha da aba "Fezada" - mostra os benefícios que o utilizador já
// desbloqueou: saldo/carteira de pontos, loja para resgatar recompensas,
// parceiros aderentes e o histórico de trocas já feitas.
export default function NavegadorPilhaFezada() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={ROTAS.FEZADA} component={EcraFezada} />
      <Stack.Screen name={ROTAS.CARTEIRA_PONTOS} component={EcraCarteiraPontos} />
      <Stack.Screen name={ROTAS.LOJA} component={EcraLoja} />
      <Stack.Screen name={ROTAS.DETALHE_RECOMPENSA} component={EcraDetalheRecompensa} />
      <Stack.Screen name={ROTAS.MEUS_RESGATES} component={EcraMeusResgates} />
      <Stack.Screen name={ROTAS.DETALHE_RESGATE} component={EcraDetalheResgate} />
      <Stack.Screen name={ROTAS.PARCEIROS} component={EcraParceiros} />
      <Stack.Screen name={ROTAS.DETALHE_PARCEIRO} component={EcraDetalheParceiro} />
    </Stack.Navigator>
  );
}
