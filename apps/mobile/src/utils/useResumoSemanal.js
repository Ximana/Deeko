import { useCallback, useEffect, useRef, useState } from 'react';
import { useAutenticacao } from '../context/ContextoAutenticacao';
import { lerResumoSemana } from '../services/firebase/resumo';
import { estatisticasSemana as demo } from './dadosSimulados';

const VAZIO = { distanciaKm: 0, tempoActivoMin: 0, actividades: 0, pontosGanhos: 0 };

/**
 * Estatísticas da semana para o carrossel da Mbanje. Contas reais: lidas do servidor (ao abrir, ao
 * voltar ao ecrã e ao puxar para actualizar); a sessão demo usa os exemplos. Se a leitura falhar
 * mantém o último valor (ou zeros) - nunca inventa números.
 */
export default function useResumoSemanal(navigation) {
  const { utilizador, eDemo } = useAutenticacao();
  const uid = !eDemo && utilizador?.id ? utilizador.id : null;
  const [estado, setEstado] = useState({ estatisticas: eDemo ? demo : VAZIO, carregando: !!uid, erro: null });
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const recarregar = useCallback(async () => {
    if (!uid) return;
    try {
      const estatisticas = await lerResumoSemana(uid);
      if (vivo.current) setEstado({ estatisticas, carregando: false, erro: null });
    } catch (erro) {
      if (vivo.current) setEstado(e => ({ ...e, carregando: false, erro }));
    }
  }, [uid]);

  useEffect(() => {
    if (!uid) { setEstado({ estatisticas: eDemo ? demo : VAZIO, carregando: false, erro: null }); return undefined; }
    recarregar();
    // Ao voltar ao ecrã (ex.: depois de gravar uma actividade) volta a ler.
    return navigation?.addListener?.('focus', recarregar);
  }, [uid, eDemo, recarregar, navigation]);

  return { ...estado, recarregar };
}
