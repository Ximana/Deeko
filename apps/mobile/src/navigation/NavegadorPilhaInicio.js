import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROTAS } from './rotas';

import EcraInicio from '../screens/Inicio/EcraInicio';
import EcraNotificacoes from '../screens/Notificacoes/EcraNotificacoes';
import EcraDetalheActividade from '../screens/Actividades/EcraDetalheActividade';
import EcraDetalheDesafio from '../screens/Desafios/EcraDetalheDesafio';
import EcraLoja from '../screens/Fezada/EcraLoja';
import EcraDetalheRecompensa from '../screens/Fezada/EcraDetalheRecompensa';
import EcraMeusResgates from '../screens/Fezada/EcraMeusResgates';
import EcraDetalheResgate from '../screens/Fezada/EcraDetalheResgate';
import EcraPesquisa from '../screens/Pesquisa/EcraPesquisa';
import EcraPublicacao from '../screens/Inicio/EcraPublicacao';
import EcraPerfilUtilizador from '../screens/Explorar/EcraPerfilUtilizador';
import EcraListaAmigos from '../screens/Explorar/EcraListaAmigos';
import EcraListaSeguidores from '../screens/Explorar/EcraListaSeguidores';
import EcraDetalhePublicacaoActividade from '../screens/Inicio/EcraDetalhePublicacaoActividade';
import EcraPedidosAmizade from '../screens/Explorar/EcraPedidosAmizade';
import EcraEncontrarPessoas from '../screens/Explorar/EcraEncontrarPessoas';
import EcraDetalheClube from '../screens/Explorar/EcraDetalheClube';
import EcraDetalheEvento from '../screens/Explorar/EcraDetalheEvento';
import EcraDetalheParceiro from '../screens/Fezada/EcraDetalheParceiro';
import EcraCriarMatanga from '../screens/Explorar/EcraCriarMatanga';
import EcraConvidarKamones from '../screens/Explorar/EcraConvidarKamones';
import EcraCriarEvento from '../screens/Explorar/EcraCriarEvento';
import EcraListaInscritos from '../screens/Explorar/EcraListaInscritos';
import EcraCheckinEvento from '../screens/Explorar/EcraCheckinEvento';

const Stack = createNativeStackNavigator();

export default function NavegadorPilhaInicio() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={ROTAS.INICIO} component={EcraInicio} />
      <Stack.Screen name={ROTAS.NOTIFICACOES} component={EcraNotificacoes} />
      <Stack.Screen name={ROTAS.DETALHE_ACTIVIDADE} component={EcraDetalheActividade} />
      <Stack.Screen name={ROTAS.DETALHE_DESAFIO} component={EcraDetalheDesafio} />
      <Stack.Screen name={ROTAS.LOJA} component={EcraLoja} />
      <Stack.Screen name={ROTAS.DETALHE_RECOMPENSA} component={EcraDetalheRecompensa} />
      <Stack.Screen name={ROTAS.MEUS_RESGATES} component={EcraMeusResgates} />
      <Stack.Screen name={ROTAS.DETALHE_RESGATE} component={EcraDetalheResgate} />
      {/* Pesquisa (lupa da Mbanje) e os destinos dos seus resultados - ficam
          nesta pilha para o "voltar" regressar sempre à pesquisa. */}
      <Stack.Screen name={ROTAS.PESQUISA} component={EcraPesquisa} />
      <Stack.Screen name={ROTAS.PUBLICACAO} component={EcraPublicacao} />
      <Stack.Screen name={ROTAS.PERFIL_UTILIZADOR} component={EcraPerfilUtilizador} />
      <Stack.Screen name={ROTAS.LISTA_AMIGOS} component={EcraListaAmigos} />
      <Stack.Screen name={ROTAS.LISTA_SEGUIDORES} component={EcraListaSeguidores} />
      <Stack.Screen name={ROTAS.DETALHE_PUBLICACAO_ACTIVIDADE} component={EcraDetalhePublicacaoActividade} />
      <Stack.Screen name={ROTAS.PEDIDOS_AMIZADE} component={EcraPedidosAmizade} />
      <Stack.Screen name={ROTAS.ENCONTRAR_PESSOAS} component={EcraEncontrarPessoas} />
      <Stack.Screen name={ROTAS.DETALHE_CLUBE} component={EcraDetalheClube} />
      <Stack.Screen name={ROTAS.DETALHE_EVENTO} component={EcraDetalheEvento} />
      {/* Fase 9: destinos a partir do detalhe da Matanga / do evento (também abertos por notificações). */}
      <Stack.Screen name={ROTAS.CRIAR_CLUBE} component={EcraCriarMatanga} />
      <Stack.Screen name={ROTAS.CONVIDAR_KAMONES} component={EcraConvidarKamones} />
      <Stack.Screen name={ROTAS.CRIAR_EVENTO} component={EcraCriarEvento} />
      <Stack.Screen name={ROTAS.LISTA_INSCRITOS} component={EcraListaInscritos} />
      <Stack.Screen name={ROTAS.CHECKIN_EVENTO} component={EcraCheckinEvento} />
      <Stack.Screen name={ROTAS.DETALHE_PARCEIRO} component={EcraDetalheParceiro} />
    </Stack.Navigator>
  );
}
