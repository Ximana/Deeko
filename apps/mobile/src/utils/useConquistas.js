import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutenticacao } from '../context/ContextoAutenticacao';
import { listarDefinicoesConquistas, observarConquistasObtidas } from '../services/firebase/desafios';
import { montarConquistas } from './conquistas';
import { conquistas as conquistasDemo } from './dadosSimulados';

/**
 * Conquistas do utilizador: definições activas (back-office) + as que o servidor já lhe atribuiu
 * (em tempo real). Sessão demo: exemplos. `progresso` das por obter vem dos contadores do perfil.
 */
export default function useConquistas() {
  const { utilizador, eDemo } = useAutenticacao();
  const uid = !eDemo && utilizador?.id ? utilizador.id : null;
  const [definicoes, setDefinicoes] = useState({ itens: [], carregada: false, erro: null });
  const [obtidas, setObtidas] = useState({ itens: [], carregada: false });

  const carregarDefinicoes = useCallback(async () => {
    if (!uid) return;
    try {
      setDefinicoes({ itens: await listarDefinicoesConquistas(), carregada: true, erro: null });
    } catch (erro) {
      setDefinicoes(d => ({ ...d, carregada: true, erro }));
    }
  }, [uid]);

  useEffect(() => { carregarDefinicoes(); }, [carregarDefinicoes]);
  useEffect(() => {
    if (!uid) return undefined;
    setObtidas({ itens: [], carregada: false });
    return observarConquistasObtidas(uid, itens => setObtidas({ itens, carregada: true }), () => setObtidas(o => ({ ...o, carregada: true })));
  }, [uid]);

  const itens = useMemo(
    () => (eDemo
      ? conquistasDemo.map(c => ({ ...c, nova: false, progresso: null }))
      : montarConquistas({ definicoes: definicoes.itens, obtidas: obtidas.itens, utilizador })),
    [eDemo, definicoes.itens, obtidas.itens, utilizador],
  );
  const aCarregar = !eDemo && (!definicoes.carregada || !obtidas.carregada);
  return { conquistas: itens, obtidas: itens.filter(c => c.obtida).length, aCarregar, erro: definicoes.erro, recarregar: carregarDefinicoes };
}
