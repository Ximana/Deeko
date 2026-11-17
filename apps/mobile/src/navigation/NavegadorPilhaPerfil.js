import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROTAS } from './rotas';

import EcraPerfil from '../screens/Perfil/EcraPerfil';
import EcraActividades from '../screens/Perfil/EcraActividades';
import EcraPerfilUtilizador from '../screens/Explorar/EcraPerfilUtilizador';
import EcraPublicacao from '../screens/Inicio/EcraPublicacao';
import EcraListaAmigos from '../screens/Explorar/EcraListaAmigos';
import EcraListaSeguidores from '../screens/Explorar/EcraListaSeguidores';
import EcraDetalhePublicacaoActividade from '../screens/Inicio/EcraDetalhePublicacaoActividade';
import EcraPedidosAmizade from '../screens/Explorar/EcraPedidosAmizade';
import EcraEncontrarPessoas from '../screens/Explorar/EcraEncontrarPessoas';
import EcraGuardadas from '../screens/Perfil/EcraGuardadas';
import EcraBloqueados from '../screens/Perfil/EcraBloqueados';
import EcraEditarPerfil from '../screens/Perfil/EcraEditarPerfil';
import EcraDefinicoes from '../screens/Perfil/EcraDefinicoes';
import EcraSessoes from '../screens/Perfil/EcraSessoes';
import EcraAlterarSenha from '../screens/Perfil/EcraAlterarSenha';
import EcraConquistas from '../screens/Desafios/EcraConquistas';
import EcraNiveis from '../screens/Desafios/EcraNiveis';
import EcraDetalheActividade from '../screens/Actividades/EcraDetalheActividade';

const Stack = createNativeStackNavigator();

export default function NavegadorPilhaPerfil() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={ROTAS.PERFIL} component={EcraPerfil} />
      <Stack.Screen name={ROTAS.ACTIVIDADES} component={EcraActividades} />
      <Stack.Screen name={ROTAS.DETALHE_ACTIVIDADE} component={EcraDetalheActividade} />
      {/* "O meu perfil": o mesmo ecrã de perfil público que os outros vêem. */}
      <Stack.Screen name={ROTAS.PERFIL_UTILIZADOR} component={EcraPerfilUtilizador} />
      <Stack.Screen name={ROTAS.PUBLICACAO} component={EcraPublicacao} />
      <Stack.Screen name={ROTAS.LISTA_AMIGOS} component={EcraListaAmigos} />
      <Stack.Screen name={ROTAS.LISTA_SEGUIDORES} component={EcraListaSeguidores} />
      <Stack.Screen name={ROTAS.DETALHE_PUBLICACAO_ACTIVIDADE} component={EcraDetalhePublicacaoActividade} />
      <Stack.Screen name={ROTAS.PEDIDOS_AMIZADE} component={EcraPedidosAmizade} />
      <Stack.Screen name={ROTAS.ENCONTRAR_PESSOAS} component={EcraEncontrarPessoas} />
      <Stack.Screen name={ROTAS.GUARDADAS} component={EcraGuardadas} />
      <Stack.Screen name={ROTAS.BLOQUEADOS} component={EcraBloqueados} />
      <Stack.Screen name={ROTAS.EDITAR_PERFIL} component={EcraEditarPerfil} />
      <Stack.Screen name={ROTAS.DEFINICOES} component={EcraDefinicoes} />
      <Stack.Screen name={ROTAS.SESSOES} component={EcraSessoes} />
      <Stack.Screen name={ROTAS.ALTERAR_SENHA} component={EcraAlterarSenha} />
      <Stack.Screen name={ROTAS.CONQUISTAS} component={EcraConquistas} />
      <Stack.Screen name={ROTAS.NIVEIS} component={EcraNiveis} />
    </Stack.Navigator>
  );
}
