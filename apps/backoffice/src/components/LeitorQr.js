'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Lê um QR com a câmara, usando o `BarcodeDetector` do browser (Chrome/Edge/Android; sem dependências).
 * Onde não existe (ex.: Safari/Firefox), o balcão digita o código: é sempre o caminho garantido.
 * Chama `aoLer(texto)` UMA vez e pára a câmara.
 */
export const leitorQrDisponivel = () => typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

export default function LeitorQr({ aoLer, aoFechar }) {
  const video = useRef(null);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    let parar = false;
    let stream = null;
    let temporizador = null;
    (async () => {
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (parar) { stream.getTracks().forEach(t => t.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const ciclo = async () => {
          if (parar) return;
          try {
            const r = await detector.detect(video.current);
            const texto = r?.[0]?.rawValue;
            if (texto) { parar = true; aoLer(texto); return; }
          } catch { /* frame sem imagem: tenta o seguinte */ }
          temporizador = setTimeout(ciclo, 250);
        };
        ciclo();
      } catch (e) {
        setErro(e?.name === 'NotAllowedError' ? 'Sem permissão para usar a câmara. Autoriza-a no browser ou digita o código.' : 'Não foi possível abrir a câmara. Digita o código.');
      }
    })();
    return () => {
      parar = true;
      clearTimeout(temporizador);
      stream?.getTracks().forEach(t => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="pilha">
      {erro ? <div className="nota aviso" role="alert">{erro}</div> : <video ref={video} playsInline muted style={{ width: '100%', maxHeight: 320, borderRadius: 12, background: '#000' }} />}
      <div className="mudo pequeno">Aponta a câmara ao QR do cliente.</div>
      <button type="button" className="botao" onClick={aoFechar}>Fechar câmara</button>
    </div>
  );
}
