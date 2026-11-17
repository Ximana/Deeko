import { useCallback, useEffect, useRef, useState } from 'react';
import { useActividades } from '../context/ContextoActividades';
import { listarActividades, TAMANHO_PAGINA } from '../services/firebase/actividades';
import { lerCache, reconciliarCache } from '../services/actividades/armazenamentoLocal';
import { historicoLegadoParaApp, lerLocais } from '../services/actividades/consultas';
import { resumoParaCache } from './actividadeModelo';
import { mesclarActividades } from './mesclarActividades';

/**
 * Lista de actividades do utilizador, com paginação no servidor (Fase 3).
 *
 *  1. Mostra logo o que está no telemóvel (por enviar + cache) - funciona sem rede.
 *  2. Pede a 1.ª página ao Firestore e passa a mostrar o servidor.
 *  3. `carregarMais` pede a página seguinte (cursor do último documento).
 *
 * Recarrega sozinha quando a fila de sincronização muda (`versao`).
 * Sessão demo: cache local + histórico antigo (sem servidor).
 */
export default function useListaActividades({ tipo = 'TODAS' } = {}) {
  const { uid, eDemo, versao } = useActividades();
  const [locais, setLocais] = useState({ pendentes: [], cache: [], ocultos: new Set() });
  const [servidor, setServidor] = useState(null); // null = ainda sem resposta do servidor
  const [fim, setFim] = useState(false);
  const [aCarregar, setACarregar] = useState(true);
  const [aCarregarMais, setACarregarMais] = useState(false);
  const [erro, setErro] = useState(null);
  const cursor = useRef(null);
  const pedido = useRef(0); // ignora respostas de pedidos antigos (mudou o filtro / recarregou)

  const recarregar = useCallback(async () => {
    const meu = ++pedido.current;
    setACarregar(true);
    setErro(null);

    try {
      if (!uid) {
        // demo: tudo local
        const [cache, legado] = await Promise.all([lerCache('demo'), historicoLegadoParaApp('demo')]);
        if (meu !== pedido.current) return;
        setLocais({ pendentes: [], cache: [...cache, ...legado], ocultos: new Set() });
        setServidor(null);
        setFim(true);
        return;
      }

      const l = await lerLocais(uid);
      if (meu !== pedido.current) return;
      setLocais(l);

      try {
        const pagina = await listarActividades({ uid, tipo });
        if (meu !== pedido.current) return;
        setServidor(pagina.itens);
        cursor.current = pagina.ultimo;
        setFim(pagina.fim);
        if (!pagina.daCache && (!tipo || tipo === 'TODAS')) {
          reconciliarCache(uid, pagina.itens.map(resumoParaCache), pagina.fim);
        }
      } catch (e) {
        if (meu !== pedido.current) return;
        setServidor(null); // sem servidor: fica a cache
        setFim(true);
        setErro(e);
      }
    } finally {
      if (meu === pedido.current) setACarregar(false);
    }
  }, [uid, tipo]);

  useEffect(() => {
    recarregar();
  }, [recarregar, versao]);

  const carregarMais = useCallback(async () => {
    if (!uid || fim || aCarregarMais || aCarregar || !cursor.current || servidor == null) return;
    const meu = pedido.current;
    setACarregarMais(true);
    try {
      const pagina = await listarActividades({ uid, tipo, depoisDe: cursor.current });
      if (meu !== pedido.current) return;
      setServidor(actual => [...(actual ?? []), ...pagina.itens]);
      cursor.current = pagina.ultimo ?? cursor.current;
      setFim(pagina.fim);
    } catch (e) {
      if (meu === pedido.current) setErro(e);
    } finally {
      setACarregarMais(false);
    }
  }, [uid, tipo, fim, aCarregarMais, aCarregar, servidor]);

  const itens = mesclarActividades({ servidor, cache: locais.cache, pendentes: locais.pendentes, ocultos: locais.ocultos, tipo });

  return {
    itens,
    aCarregar,
    aCarregarMais,
    temMais: !fim,
    carregarMais,
    recarregar,
    // true quando o servidor não respondeu e a lista vem só do telemóvel
    offline: !!uid && servidor == null && !aCarregar,
    erro,
    eDemo,
  };
}

export { TAMANHO_PAGINA };
