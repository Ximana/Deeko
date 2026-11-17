'use client';
import { useState } from 'react';
import Modal from './Modal';
import { Motivo } from './Campos';

/**
 * Pede confirmação + motivo (obrigatório, mínimo 5 caracteres) para uma operação sensível.
 * `aoConfirmar(motivo)` pode lançar: a mensagem aparece aqui e a janela fica aberta.
 */
export default function ConfirmarMotivo({ titulo, descricao, rotuloConfirmar = 'Confirmar', perigo = false, aoConfirmar, aoFechar, children }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(null);
  const [a_enviar, setEnviar] = useState(false);
  const valido = motivo.trim().length >= 5;

  const confirmar = async () => {
    setEnviar(true);
    setErro(null);
    try {
      await aoConfirmar(motivo.trim());
      aoFechar();
    } catch (e) {
      setErro(e.message);
      setEnviar(false);
    }
  };

  return (
    <Modal
      titulo={titulo}
      onFechar={a_enviar ? undefined : aoFechar}
      fechavel={!a_enviar}
      rodape={(
        <>
          <button type="button" className="botao" onClick={aoFechar} disabled={a_enviar}>Cancelar</button>
          <button type="button" className={`botao ${perigo ? 'perigo-cheio' : 'primario'}`} onClick={confirmar} disabled={!valido || a_enviar}>
            {a_enviar ? 'A guardar…' : rotuloConfirmar}
          </button>
        </>
      )}
    >
      {descricao ? <p>{descricao}</p> : null}
      {children}
      <Motivo valor={motivo} onMudar={setMotivo} obrigatorio />
      {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
    </Modal>
  );
}
