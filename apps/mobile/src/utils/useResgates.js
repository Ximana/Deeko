import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutenticacao } from '../context/ContextoAutenticacao';
import { observarResgates, ordenarResgates } from '../services/firebase/fezada';
import { listarResgatesDemo, observarResgatesDemo } from './resgatesDemo';

/**
 * Os resgates do utilizador em TEMPO REAL: quando o parceiro valida o código, o ecrã passa a «Utilizado» sozinho.
 * Sessão demo: lista em memória (utils/resgatesDemo.js). Devolve `{ resgates, carregando, erro, daCache }`.
 * O estado «expirado» também se resolve aqui (a cada minuto), sem esperar pelo job do servidor.
 */
export default function useResgates() {
  const { utilizador, eDemo } = useAutenticacao();
  const uid = !eDemo && utilizador?.id ? utilizador.id : null;
  const [estado, setEstado] = useState({ itens: [], carregando: !!uid, erro: null, daCache: false });
  const [relogio, setRelogio] = useState(0);

  useEffect(() => {
    if (eDemo) {
      const ler = () => setEstado({ itens: ordenarResgates(listarResgatesDemo()), carregando: false, erro: null, daCache: false });
      ler();
      return observarResgatesDemo(ler);
    }
    if (!uid) { setEstado({ itens: [], carregando: false, erro: null, daCache: false }); return undefined; }
    setEstado(e => ({ ...e, carregando: true, erro: null }));
    return observarResgates(
      uid,
      ({ itens, daCache }) => setEstado({ itens, carregando: false, erro: null, daCache }),
      erro => setEstado(e => ({ ...e, carregando: false, erro })),
    );
  }, [uid, eDemo]);

  useEffect(() => {
    const t = setInterval(() => setRelogio(n => n + 1), 60000);
    return () => clearInterval(t);
  }, []);

  // `relogio` força a reavaliação do prazo (expirado por tempo) sem novo pedido ao servidor.
  const resgates = useMemo(() => estado.itens.map(r => (
    r.estado === 'ACTIVO' && r.validoAteMs != null && r.validoAteMs <= Date.now() ? { ...r, estado: 'EXPIRADO' } : r
  )), [estado.itens, relogio]); // eslint-disable-line react-hooks/exhaustive-deps

  const recarregar = useCallback(() => {}, []); // o listener já é em tempo real
  return { resgates, carregando: estado.carregando, erro: estado.erro, daCache: estado.daCache, recarregar };
}
