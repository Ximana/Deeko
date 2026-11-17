import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import EcraListaEventosDemo from './EcraListaEventosDemo';
import EcraListaEventosReal from './EcraListaEventosReal';

/**
 * Fase 9: numa conta real é o ecrã de verdade (dados do servidor); o convidado (demo) continua a ver a demonstração
 * local (`EcraListaEventosDemo`, dados de exemplo + armazenamento no telemóvel).
 */
export default function EcraListaEventos(props) {
  const { eDemo } = useAutenticacao();
  return eDemo ? <EcraListaEventosDemo {...props} /> : <EcraListaEventosReal {...props} />;
}
