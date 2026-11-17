import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import EcraConvidarKamonesDemo from './EcraConvidarKamonesDemo';
import EcraConvidarKamonesReal from './EcraConvidarKamonesReal';

/**
 * Fase 9: numa conta real é o ecrã de verdade (dados do servidor); o convidado (demo) continua a ver a demonstração
 * local (`EcraConvidarKamonesDemo`, dados de exemplo + armazenamento no telemóvel).
 */
export default function EcraConvidarKamones(props) {
  const { eDemo } = useAutenticacao();
  return eDemo ? <EcraConvidarKamonesDemo {...props} /> : <EcraConvidarKamonesReal {...props} />;
}
