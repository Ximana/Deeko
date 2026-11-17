import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import EcraListaInscritosDemo from './EcraListaInscritosDemo';
import EcraListaInscritosReal from './EcraListaInscritosReal';

/**
 * Fase 9: numa conta real é o ecrã de verdade (dados do servidor); o convidado (demo) continua a ver a demonstração
 * local (`EcraListaInscritosDemo`, dados de exemplo + armazenamento no telemóvel).
 */
export default function EcraListaInscritos(props) {
  const { eDemo } = useAutenticacao();
  return eDemo ? <EcraListaInscritosDemo {...props} /> : <EcraListaInscritosReal {...props} />;
}
