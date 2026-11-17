import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { obterPessoa } from '../../utils/pesquisaDemo';
import PerfilUtilizadorDemo from './PerfilUtilizadorDemo';
import PerfilUtilizadorReal from './PerfilUtilizadorReal';

/**
 * Perfil público de uma pessoa - o mesmo ecrã para o próprio utilizador e para qualquer outra pessoa.
 *
 * FASE 7: numa conta real é o perfil de verdade (`PerfilUtilizadorReal`: dados do servidor, amizade, seguir,
 * bloquear, denunciar). O convidado (demo) e as pessoas de exemplo do feed simulado continuam a ver o perfil
 * de demonstração (`PerfilUtilizadorDemo`).
 */
export default function EcraPerfilUtilizador({ navigation, route }) {
  const { eDemo } = useAutenticacao();
  const { id } = route.params ?? {};
  const simulada = id ? obterPessoa(id) : null;
  if (eDemo || simulada) return <PerfilUtilizadorDemo navigation={navigation} route={route} />;
  return <PerfilUtilizadorReal navigation={navigation} uidPerfil={id} />;
}
