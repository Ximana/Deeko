import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROTAS } from './rotas';

import NavegadorAbasPrincipal from './NavegadorAbasPrincipal';
import EcraSubscricao from '../screens/Subscricao/EcraSubscricao';
import EcraPagamentoSubscricao from '../screens/Subscricao/EcraPagamentoSubscricao';
import EcraEstadoPagamento from '../screens/Subscricao/EcraEstadoPagamento';
import EcraPagamentoEvento from '../screens/Explorar/EcraPagamentoEvento';
import EcraPoliticaSubscricao from '../screens/Subscricao/EcraPoliticaSubscricao';

const Stack = createNativeStackNavigator();

// Pilha RAIZ da app autenticada: as 5 abas + os ecrãs que abrem POR CIMA do
// menu inferior, a partir de qualquer aba (ex.: Subscrição, aberta pelo botão
// do cabeçalho de marca, que existe em todas as abas).
//
// `navigation.navigate(ROTAS.SUBSCRICAO)` funciona de qualquer ecrã dentro das
// abas: o React Navigation sobe pelos navegadores pais até encontrar este.
export default function NavegadorPilhaRaiz() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={ROTAS.ABAS_PRINCIPAIS} component={NavegadorAbasPrincipal} />
      <Stack.Screen name={ROTAS.SUBSCRICAO} component={EcraSubscricao} />
      <Stack.Screen name={ROTAS.SUBSCRICAO_PAGAMENTO} component={EcraPagamentoSubscricao} />
      <Stack.Screen name={ROTAS.SUBSCRICAO_ESTADO} component={EcraEstadoPagamento} />
      <Stack.Screen name={ROTAS.PAGAMENTO_EVENTO} component={EcraPagamentoEvento} />
      <Stack.Screen name={ROTAS.SUBSCRICAO_POLITICA} component={EcraPoliticaSubscricao} />
    </Stack.Navigator>
  );
}
