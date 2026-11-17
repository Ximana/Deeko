import { useCallback, useEffect, useRef, useState } from 'react';
import { useAutenticacao } from '../context/ContextoAutenticacao';
import {
  juntarRecompensas, listarDesafios, listarParceiros, listarRecompensasBrutas,
} from '../services/firebase/catalogo';
import useParticipacoes from './useParticipacoes';
import { juntarParticipacao } from './desafios';
import { desafios as desafiosDemo, parceiros as parceirosDemo, recompensas as recompensasDemo } from './dadosSimulados';

/**
 * Catálogo para os ecrãs (Desafios e Fezada). Contas reais leem o Firestore (o que o back-office
 * activou); a sessão DEMO usa os exemplos de dadosSimulados.js, sem tocar no Firebase.
 *
 * Cache em memória (2 min): voltar a um ecrã não pisca; "puxar para actualizar" força a leitura.
 * Se a leitura falhar mas houver cache, mostra-se a cache; sem cache, `erro` fica preenchido.
 */
const VALIDADE_MS = 2 * 60 * 1000;
const caches = new Map(); // chave -> { dados, em }

export const reporCatalogo = () => caches.clear();

function useRecurso(chave, ler, demo) {
  const { eDemo } = useAutenticacao();
  const [estado, definir] = useState(() => {
    if (eDemo) return { dados: demo(), carregando: false, erro: null };
    const c = caches.get(chave);
    return { dados: c?.dados ?? null, carregando: !c, erro: null };
  });
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const carregar = useCallback(async ({ forcar = false } = {}) => {
    if (eDemo) {
      definir({ dados: demo(), carregando: false, erro: null });
      return;
    }
    const c = caches.get(chave);
    if (!forcar && c && Date.now() - c.em < VALIDADE_MS) {
      definir({ dados: c.dados, carregando: false, erro: null });
      return;
    }
    if (!c) definir(e => ({ ...e, carregando: true, erro: null }));
    try {
      const dados = await ler();
      caches.set(chave, { dados, em: Date.now() });
      if (vivo.current) definir({ dados, carregando: false, erro: null });
    } catch (e) {
      if (vivo.current) definir({ dados: c?.dados ?? null, carregando: false, erro: c ? null : e });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, eDemo]);

  useEffect(() => { carregar(); }, [carregar]);
  const recarregar = useCallback(() => carregar({ forcar: true }), [carregar]);
  return { ...estado, recarregar };
}

/**
 * { desafios, carregando, erro, recarregar } - só os activos e em curso, já com A MINHA participação
 * (Fase 6): `aInscrito`, `progresso`, `concluido`... vêm do servidor, em tempo real. O catálogo tem
 * cache de 2 min; a participação é escutada ao vivo. A sessão demo usa os exemplos tal como estão.
 */
export function useDesafios() {
  const { eDemo } = useAutenticacao();
  const r = useRecurso('desafios', () => listarDesafios(), () => desafiosDemo);
  const { participacoes, carregada, erro: erroParticipacoes } = useParticipacoes();
  const desafios = (r.dados ?? []).map(d => (eDemo ? d : juntarParticipacao(d, participacoes[d.id])));
  return {
    desafios,
    carregando: r.carregando || (!eDemo && !carregada && !erroParticipacoes),
    erro: r.erro,
    recarregar: r.recarregar,
  };
}

/** { parceiros, recompensas, ... } - recompensas já ligadas ao parceiro (`parceiro`, `marca`). */
export function useFezada() {
  const p = useRecurso('parceiros', listarParceiros, () => parceirosDemo);
  const r = useRecurso('recompensas', listarRecompensasBrutas, () => recompensasDemo);
  const { eDemo } = useAutenticacao();
  const parceiros = p.dados ?? [];
  const recompensas = eDemo
    ? (r.dados ?? []).map(x => ({ ...x, marca: parceiros.find(q => q.id === x.parceiroId) ?? { nome: x.parceiro } }))
    : juntarRecompensas(r.dados ?? [], parceiros);
  return {
    parceiros,
    recompensas,
    carregando: p.carregando || r.carregando,
    erro: p.erro || r.erro,
    recarregar: () => Promise.all([p.recarregar(), r.recarregar()]),
  };
}
