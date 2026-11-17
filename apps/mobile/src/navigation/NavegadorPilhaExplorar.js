import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROTAS } from './rotas';

import EcraExplorar from '../screens/Explorar/EcraExplorar';
import EcraListaAmigos from '../screens/Explorar/EcraListaAmigos';
import EcraListaSeguidores from '../screens/Explorar/EcraListaSeguidores';
import EcraDetalhePublicacaoActividade from '../screens/Inicio/EcraDetalhePublicacaoActividade';
import EcraPedidosAmizade from '../screens/Explorar/EcraPedidosAmizade';
import EcraPerfilUtilizador from '../screens/Explorar/EcraPerfilUtilizador';
import EcraPublicacao from '../screens/Inicio/EcraPublicacao';
import EcraEncontrarPessoas from '../screens/Explorar/EcraEncontrarPessoas';
import EcraConvidarAmigos from '../screens/Explorar/EcraConvidarAmigos';
import EcraRanking from '../screens/Explorar/EcraRanking';
import EcraListaClubes from '../screens/Explorar/EcraListaClubes';
import EcraDetalheClube from '../screens/Explorar/EcraDetalheClube';
import EcraCriarMatanga from '../screens/Explorar/EcraCriarMatanga';
import EcraConvidarKamones from '../screens/Explorar/EcraConvidarKamones';
import EcraListaEventos from '../screens/Explorar/EcraListaEventos';
import EcraDetalheEvento from '../screens/Explorar/EcraDetalheEvento';
import EcraCriarEvento from '../screens/Explorar/EcraCriarEvento';
import EcraListaInscritos from '../screens/Explorar/EcraListaInscritos';
import EcraPagamentoInscricao from '../screens/Explorar/EcraPagamentoInscricao';
import EcraCheckinEvento from '../screens/Explorar/EcraCheckinEvento';
import EcraDetalheActividade from '../screens/Actividades/EcraDetalheActividade';
import EcraListaDesafios from '../screens/Desafios/EcraListaDesafios';
import EcraDetalheDesafio from '../screens/Desafios/EcraDetalheDesafio';
import EcraConquistas from '../screens/Desafios/EcraConquistas';
import EcraNiveis from '../screens/Desafios/EcraNiveis';

const Stack = createNativeStackNavigator();

// Pilha da aba "Explorar" - descoberta e comunidade (amigos, ranking,
// feed de treinos de outros utilizadores). O registo/acompanhamento de
// actividades vive agora num único ecrã, na aba "Pra cima deles"
// (ver NavegadorPilhaDesafios). Inclui também Desafios, Conquistas e Níveis,
// que se abrem a partir do atalho "Desafios" desta aba.
export default function NavegadorPilhaExplorar() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={ROTAS.EXPLORAR} component={EcraExplorar} />
      <Stack.Screen name={ROTAS.LISTA_AMIGOS} component={EcraListaAmigos} />
      <Stack.Screen name={ROTAS.LISTA_SEGUIDORES} component={EcraListaSeguidores} />
      <Stack.Screen name={ROTAS.DETALHE_PUBLICACAO_ACTIVIDADE} component={EcraDetalhePublicacaoActividade} />
      <Stack.Screen name={ROTAS.PEDIDOS_AMIZADE} component={EcraPedidosAmizade} />
      <Stack.Screen name={ROTAS.PERFIL_UTILIZADOR} component={EcraPerfilUtilizador} />
      <Stack.Screen name={ROTAS.PUBLICACAO} component={EcraPublicacao} />
      <Stack.Screen name={ROTAS.ENCONTRAR_PESSOAS} component={EcraEncontrarPessoas} />
      <Stack.Screen name={ROTAS.CONVIDAR_AMIGOS} component={EcraConvidarAmigos} />
      <Stack.Screen name={ROTAS.RANKING} component={EcraRanking} />
      <Stack.Screen name={ROTAS.LISTA_CLUBES} component={EcraListaClubes} />
      <Stack.Screen name={ROTAS.DETALHE_CLUBE} component={EcraDetalheClube} />
      {/* Folha "Criar Matanga": sobe do fundo e ocupa o ecrã todo. */}
      <Stack.Screen
        name={ROTAS.CRIAR_CLUBE}
        component={EcraCriarMatanga}
        options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
      />
      <Stack.Screen name={ROTAS.CONVIDAR_KAMONES} component={EcraConvidarKamones} />
      <Stack.Screen name={ROTAS.LISTA_EVENTOS} component={EcraListaEventos} />
      <Stack.Screen name={ROTAS.DETALHE_EVENTO} component={EcraDetalheEvento} />
      <Stack.Screen name={ROTAS.CRIAR_EVENTO} component={EcraCriarEvento} />
      <Stack.Screen name={ROTAS.LISTA_INSCRITOS} component={EcraListaInscritos} />
      <Stack.Screen name={ROTAS.PAGAMENTO_INSCRICAO} component={EcraPagamentoInscricao} />
      <Stack.Screen name={ROTAS.CHECKIN_EVENTO} component={EcraCheckinEvento} />
      <Stack.Screen name={ROTAS.DETALHE_ACTIVIDADE} component={EcraDetalheActividade} />
      <Stack.Screen name={ROTAS.LISTA_DESAFIOS} component={EcraListaDesafios} />
      <Stack.Screen name={ROTAS.DETALHE_DESAFIO} component={EcraDetalheDesafio} />
      <Stack.Screen name={ROTAS.CONQUISTAS} component={EcraConquistas} />
      <Stack.Screen name={ROTAS.NIVEIS} component={EcraNiveis} />
    </Stack.Navigator>
  );
}