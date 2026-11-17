import React from 'react';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import EcraCriarMatangaDemo from './EcraCriarMatangaDemo';
import EcraCriarMatangaReal from './EcraCriarMatangaReal';

/**
 * Fase 9: numa conta real é o ecrã de verdade (dados do servidor); o convidado (demo) continua a ver a demonstração
 * local (`EcraCriarMatangaDemo`, dados de exemplo + armazenamento no telemóvel).
 */
export default function EcraCriarMatanga(props) {
  const { eDemo } = useAutenticacao();
  return eDemo ? <EcraCriarMatangaDemo {...props} /> : <EcraCriarMatangaReal {...props} />;
}
