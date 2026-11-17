import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import EcraDetalheClubeDemo from './EcraDetalheClubeDemo';
import EcraDetalheClubeReal from './EcraDetalheClubeReal';

/**
 * Fase 9: numa conta real é o ecrã de verdade (dados do servidor); o convidado (demo) continua a ver a demonstração
 * local (`EcraDetalheClubeDemo`, dados de exemplo + armazenamento no telemóvel).
 */
export default function EcraDetalheClube(props) {
  const { eDemo } = useAutenticacao();
  return eDemo ? <EcraDetalheClubeDemo {...props} /> : <EcraDetalheClubeReal {...props} />;
}
