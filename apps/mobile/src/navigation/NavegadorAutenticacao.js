import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROTAS } from './rotas';
import { useAutenticacao } from '../context/ContextoAutenticacao';

import EcraIntroducao from '../screens/Autenticacao/EcraIntroducao';
import EcraLogin from '../screens/Autenticacao/EcraLogin';
import EcraRegisto from '../screens/Autenticacao/EcraRegisto';
import EcraActividadePrincipal from '../screens/Autenticacao/EcraActividadePrincipal';
import EcraObjectivo from '../screens/Autenticacao/EcraObjectivo';
import EcraRecuperarSenha from '../screens/Autenticacao/EcraRecuperarSenha';

const Stack = createNativeStackNavigator();

export default function NavegadorAutenticacao() {
  // Conta Firebase que ainda não tem perfil (entrou com Google, ou interrompeu
  // o registo): só pode completar o registo. Trocar o conjunto de ecrãs (em vez
  // de navegar à mão) é o padrão recomendado do React Navigation - funciona
  // igual quando isto acontece a meio da sessão ou ao reabrir a app.
  const { contaPendente } = useAutenticacao();

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {contaPendente ? (
        <>
          {/* O EcraRegisto detecta `contaPendente` e mostra só os passos em falta. */}
          <Stack.Screen name={ROTAS.REGISTO} component={EcraRegisto} />
          <Stack.Screen name={ROTAS.ACTIVIDADE_PRINCIPAL} component={EcraActividadePrincipal} />
          <Stack.Screen name={ROTAS.OBJECTIVO} component={EcraObjectivo} />
        </>
      ) : (
        <>
          <Stack.Screen name={ROTAS.INTRODUCAO} component={EcraIntroducao} />
          <Stack.Screen name={ROTAS.LOGIN} component={EcraLogin} />
          <Stack.Screen name={ROTAS.REGISTO} component={EcraRegisto} />
          {/* Mini-fluxo de preferências, logo após os dados de conta e antes
              da conta ser criada de facto (ver EcraObjectivo, que chama
              `registar()` no fim), completa o onboarding. */}
          <Stack.Screen name={ROTAS.ACTIVIDADE_PRINCIPAL} component={EcraActividadePrincipal} />
          <Stack.Screen name={ROTAS.OBJECTIVO} component={EcraObjectivo} />
          <Stack.Screen name={ROTAS.RECUPERAR_SENHA} component={EcraRecuperarSenha} />
        </>
      )}
    </Stack.Navigator>
  );
}
