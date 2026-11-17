'use client';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

/** Mensagens flutuantes (sucesso / erro). `const aviso = useAviso(); aviso.ok('Guardado')`. */
const Contexto = createContext({ ok() {}, erro() {} });

export function ProvedorAvisos({ children }) {
  const [lista, setLista] = useState([]);
  const n = useRef(0);

  const mostrar = useCallback((tipo, texto) => {
    n.current += 1;
    const id = n.current;
    setLista(l => [...l, { id, tipo, texto }]);
    setTimeout(() => setLista(l => l.filter(x => x.id !== id)), tipo === 'erro' ? 8000 : 4000);
  }, []);

  const valor = useMemo(() => ({ ok: t => mostrar('ok', t), erro: t => mostrar('erro', t) }), [mostrar]);
  return (
    <Contexto.Provider value={valor}>
      {children}
      <div className="avisos" role="status" aria-live="polite">
        {lista.map(a => <div key={a.id} className={`aviso-flutuante ${a.tipo}`}>{a.texto}</div>)}
      </div>
    </Contexto.Provider>
  );
}

export const useAviso = () => useContext(Contexto);
