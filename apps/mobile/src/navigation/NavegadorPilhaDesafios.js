import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROTAS } from './rotas';

import EcraIniciarActividade from '../screens/Actividades/EcraIniciarActividade';

const Stack = createNativeStackNavigator();

// Pilha da aba "Pra cima deles" - um único ecrã (EcraIniciarActividade)
// trata de todas as fases da actividade: pronto, em curso e concluída.
//
// IMPORTANTE: esta pilha deve conter APENAS esse ecrã. Os ecrãs de Desafios,
// Conquistas, Níveis e Ranking vivem na pilha do Explorar (ver
// NavegadorPilhaExplorar). Se estivessem aqui, abri-los a partir do Explorar
// deixava esta aba "presa" nessa tela e tocar em "Pra cima deles" voltava a
// mostrar os Desafios em vez da actividade.
export default function NavegadorPilhaDesafios() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={ROTAS.INICIAR_ACTIVIDADE} component={EcraIniciarActividade} />
    </Stack.Navigator>
  );
}