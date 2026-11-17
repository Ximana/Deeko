import { useEffect, useState } from 'react';
import { useAutenticacao } from '../context/ContextoAutenticacao';
import { observarParticipacoes } from '../services/firebase/desafios';

/**
 * As participações do utilizador em desafios, em TEMPO REAL (mapa desafioId -> participação).
 * O servidor actualiza o progresso quando valida uma actividade; este hook limita-se a escutar.
 * Sessão demo ou sem sessão: mapa vazio.
 */
export default function useParticipacoes() {
  const { utilizador, eDemo } = useAutenticacao();
  const uid = !eDemo && utilizador?.id ? utilizador.id : null;
  const [estado, setEstado] = useState({ participacoes: {}, carregada: false, erro: null });

  useEffect(() => {
    if (!uid) {
      setEstado({ participacoes: {}, carregada: true, erro: null });
      return undefined;
    }
    setEstado({ participacoes: {}, carregada: false, erro: null });
    return observarParticipacoes(
      uid,
      ({ itens }) => setEstado({ participacoes: Object.fromEntries(itens.map(p => [p.desafioId, p])), carregada: true, erro: null }),
      erro => setEstado(e => ({ ...e, carregada: true, erro })),
    );
  }, [uid]);

  return estado;
}
