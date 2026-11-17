import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAutenticacao } from '../context/ContextoAutenticacao';
import { listarTransaccoes, observarTransaccoes } from '../services/firebase';
import { transaccoesPontos } from './dadosSimulados';

/**
 * Extracto de pontos = o LIVRO do servidor (utilizadores/{uid}/transaccoes), por ordem inversa.
 *
 * - A 1.ª página escuta-se em TEMPO REAL: quando a Cloud Function valida uma actividade (ou
 *   estorna uma eliminada), o movimento aparece sozinho.
 * - "Ver mais" acrescenta páginas mais antigas. Se chegar um movimento novo, as páginas extra
 *   descartam-se (a 1.ª página desloca-se e ficaria um buraco) e volta a pedir-se "Ver mais".
 * - Sessão demo (convidado): não há livro; mostram-se os exemplos.
 *
 * O saldo NÃO se calcula aqui: lê-se de `utilizador.saldoPontos`, que o servidor actualiza na
 * mesma transacção que acrescenta ao livro - por isso o extracto e o saldo batem sempre.
 */
export default function useExtracto() {
  const { utilizador, eDemo } = useAutenticacao();
  const uid = !eDemo && utilizador?.id ? utilizador.id : null;
  const [primeira, setPrimeira] = useState({ itens: [], fim: false, carregada: false });
  const [extra, setExtra] = useState({ itens: [], fim: null });
  const [aCarregarMais, setACarregarMais] = useState(false);
  const [erro, setErro] = useState(null);
  const activo = useRef(true);

  useEffect(() => {
    activo.current = true;
    return () => {
      activo.current = false;
    };
  }, []);

  useEffect(() => {
    if (!uid) return undefined;
    setPrimeira({ itens: [], fim: false, carregada: false });
    setExtra({ itens: [], fim: null });
    setErro(null);
    return observarTransaccoes(
      uid,
      ({ itens, fim }) => {
        setPrimeira({ itens, fim, carregada: true });
        setExtra({ itens: [], fim: null });
      },
      e => {
        setErro(e);
        setPrimeira(p => ({ ...p, carregada: true }));
      },
    );
  }, [uid]);

  // Só a sessão demo vê exemplos; uma conta real ainda sem perfil carregado vê a lista vazia.
  const itens = useMemo(
    () => (uid ? [...primeira.itens, ...extra.itens] : eDemo ? transaccoesPontos : []),
    [uid, eDemo, primeira.itens, extra.itens],
  );
  const fim = !uid ? true : extra.fim ?? primeira.fim;

  const carregarMais = useCallback(async () => {
    if (!uid || fim || aCarregarMais) return;
    const ultimo = itens[itens.length - 1];
    if (!ultimo) return;
    setACarregarMais(true);
    try {
      const pagina = await listarTransaccoes({ uid, depoisDe: ultimo });
      if (!activo.current) return;
      setExtra(e => ({ itens: [...e.itens, ...pagina.itens.filter(n => !itens.some(i => i.id === n.id))], fim: pagina.fim }));
    } catch (e) {
      if (activo.current) setErro(e);
    } finally {
      if (activo.current) setACarregarMais(false);
    }
  }, [uid, fim, aCarregarMais, itens]);

  return { itens, fim, aCarregarMais, carregarMais, aCarregar: (!!uid && !primeira.carregada) || (!uid && !eDemo), erro, eDemo };
}
