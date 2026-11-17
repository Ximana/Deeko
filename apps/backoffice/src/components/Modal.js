'use client';
import { useEffect, useRef } from 'react';

/** Janela modal acessível: Esc fecha, foco entra e volta, clique fora fecha (se `fechavel`). */
export default function Modal({ titulo, onFechar, largo = false, fechavel = true, children, rodape }) {
  const ref = useRef(null);

  useEffect(() => {
    const anterior = document.activeElement;
    ref.current?.querySelector('input, select, textarea, button')?.focus();
    const aoTeclar = e => { if (e.key === 'Escape' && fechavel) onFechar?.(); };
    document.addEventListener('keydown', aoTeclar);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.body.style.overflow = '';
      anterior?.focus?.();
    };
  }, [fechavel, onFechar]);

  return (
    <div className="fundo-modal" onMouseDown={e => { if (e.target === e.currentTarget && fechavel) onFechar?.(); }}>
      <div className={`modal${largo ? ' largo' : ''}`} role="dialog" aria-modal="true" aria-label={titulo} ref={ref}>
        <div className="modal-cab">
          <h2>{titulo}</h2>
          {fechavel ? <button type="button" className="botao texto" onClick={onFechar} aria-label="Fechar">✕</button> : null}
        </div>
        <div className="modal-corpo">{children}</div>
        {rodape ? <div className="modal-rodape">{rodape}</div> : null}
      </div>
    </div>
  );
}
