import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import EcraCriarEventoDemo from './EcraCriarEventoDemo';
import EcraCriarEventoReal from './EcraCriarEventoReal';

/**
 * Fase 9: numa conta real é o ecrã de verdade (dados do servidor); o convidado (demo) continua a ver a demonstração
 * local (`EcraCriarEventoDemo`, dados de exemplo + armazenamento no telemóvel).
 */
export default function EcraCriarEvento(props) {
  const { eDemo } = useAutenticacao();
  return eDemo ? <EcraCriarEventoDemo {...props} /> : <EcraCriarEventoReal {...props} />;
}
