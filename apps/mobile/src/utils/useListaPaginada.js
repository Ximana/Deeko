import { useCallback, useEffect, useRef, useState } from 'react';
import { mensagemDoErro } from './social';

/**
 * Lista com paginação por cursor (`startAfter`): nunca se carrega "tudo".
 *
 *   const lista = useListaPaginada(({ cursor }) => listarAmigos(uid, { cursor }), [uid]);
 *   lista.itens, lista.aCarregar, lista.aActualizar, lista.erro, lista.fim,
 *   lista.recarregar()   (puxar para actualizar)   lista.maisAdiante()   (onEndReached)
 *   lista.alterar(fn)    (altera os itens já carregados, ex.: tirar um que acabou de ser aceite)
 *
 * `carregar({ cursor })` devolve `{ itens, cursor, fim }`. Respostas de pedidos antigos (quando `deps`
 * muda a meio) são ignoradas.
 */
export default function useListaPaginada(carregar, deps = [], activo = true) {
  const [estado, setEstado] = useState({ itens: [], aCarregar: activo, aActualizar: false, erro: null, fim: false });
  const cursor = useRef(null);
  const ocupado = useRef(false);
  const geracao = useRef(0);
  const carregarRef = useRef(carregar);
  carregarRef.current = carregar;

  const recarregar = useCallback(async ({ silencioso = false } = {}) => {
    geracao.current += 1;
    const minha = geracao.current;
    ocupado.current = true;
    cursor.current = null;
    setEstado(e => ({ ...e, aCarregar: !silencioso && e.itens.length === 0, aActualizar: silencioso, erro: null }));
    try {
      const r = await carregarRef.current({ cursor: null });
      if (minha !== geracao.current) return;
      cursor.current = r.cursor ?? null;
      setEstado({ itens: r.itens, aCarregar: false, aActualizar: false, erro: null, fim: !!r.fim });
    } catch (erro) {
      if (minha !== geracao.current) return;
      setEstado(e => ({ ...e, aCarregar: false, aActualizar: false, erro: mensagemDoErro(erro, 'Não foi possível carregar.') }));
    } finally {
      if (minha === geracao.current) ocupado.current = false;
    }
  }, []);

  const maisAdiante = useCallback(async () => {
    if (ocupado.current || !cursor.current) return;
    const minha = geracao.current;
    ocupado.current = true;
    setEstado(e => (e.fim ? e : { ...e, aCarregar: true }));
    try {
      const r = await carregarRef.current({ cursor: cursor.current });
      if (minha !== geracao.current) return;
      cursor.current = r.cursor ?? cursor.current;
      setEstado(e => ({ ...e, itens: [...e.itens, ...r.itens], aCarregar: false, fim: !!r.fim }));
    } catch (erro) {
      if (minha !== geracao.current) return;
      setEstado(e => ({ ...e, aCarregar: false, erro: mensagemDoErro(erro, 'Não foi possível carregar mais.') }));
    } finally {
      if (minha === geracao.current) ocupado.current = false;
    }
  }, []);

  const alterar = useCallback(fn => setEstado(e => ({ ...e, itens: fn(e.itens) })), []);

  useEffect(() => {
    if (activo) recarregar();
    return () => { geracao.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, ...deps]);

  return { ...estado, recarregar, maisAdiante, alterar };
}
