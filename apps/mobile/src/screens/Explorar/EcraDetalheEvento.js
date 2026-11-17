import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import EcraDetalheEventoDemo from './EcraDetalheEventoDemo';
import EcraDetalheEventoReal from './EcraDetalheEventoReal';

/**
 * Fase 9: numa conta real é o ecrã de verdade (dados do servidor); o convidado (demo) continua a ver a demonstração
 * local (`EcraDetalheEventoDemo`, dados de exemplo + armazenamento no telemóvel).
 */
export default function EcraDetalheEvento(props) {
  const { eDemo } = useAutenticacao();
  return eDemo ? <EcraDetalheEventoDemo {...props} /> : <EcraDetalheEventoReal {...props} />;
}
