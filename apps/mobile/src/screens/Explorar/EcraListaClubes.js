import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import EcraListaClubesDemo from './EcraListaClubesDemo';
import EcraListaClubesReal from './EcraListaClubesReal';

/**
 * Fase 9: numa conta real é o ecrã de verdade (dados do servidor); o convidado (demo) continua a ver a demonstração
 * local (`EcraListaClubesDemo`, dados de exemplo + armazenamento no telemóvel).
 */
export default function EcraListaClubes(props) {
  const { eDemo } = useAutenticacao();
  return eDemo ? <EcraListaClubesDemo {...props} /> : <EcraListaClubesReal {...props} />;
}
