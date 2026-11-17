'use client';
import { useId } from 'react';

/** Envolve um controlo com rótulo, ajuda e erro (liga-os por id para leitores de ecrã). */
export function Campo({ rotulo, ajuda, erro, obrigatorio = false, children }) {
  const id = useId();
  const filho = typeof children === 'function' ? children(id) : children;
  return (
    <div className="campo">
      <label htmlFor={id} className={obrigatorio ? 'obrigatorio' : undefined}>{rotulo}</label>
      {filho}
      {ajuda ? <span className="ajuda">{ajuda}</span> : null}
      {erro ? <span className="erro" role="alert">{erro}</span> : null}
    </div>
  );
}

export function Texto({ rotulo, valor, onMudar, tipo = 'text', ajuda, erro, obrigatorio, ...resto }) {
  return (
    <Campo rotulo={rotulo} ajuda={ajuda} erro={erro} obrigatorio={obrigatorio}>
      {id => <input id={id} type={tipo} value={valor ?? ''} onChange={e => onMudar(e.target.value)} aria-invalid={!!erro} {...resto} />}
    </Campo>
  );
}

export function AreaTexto({ rotulo, valor, onMudar, ajuda, erro, obrigatorio, ...resto }) {
  return (
    <Campo rotulo={rotulo} ajuda={ajuda} erro={erro} obrigatorio={obrigatorio}>
      {id => <textarea id={id} value={valor ?? ''} onChange={e => onMudar(e.target.value)} aria-invalid={!!erro} {...resto} />}
    </Campo>
  );
}

export function Seleccao({ rotulo, valor, onMudar, opcoes, ajuda, erro, obrigatorio, vazio, ...resto }) {
  const lista = Array.isArray(opcoes) ? opcoes : Object.entries(opcoes).map(([v, r]) => ({ valor: v, rotulo: r }));
  return (
    <Campo rotulo={rotulo} ajuda={ajuda} erro={erro} obrigatorio={obrigatorio}>
      {id => (
        <select id={id} value={valor ?? ''} onChange={e => onMudar(e.target.value)} aria-invalid={!!erro} {...resto}>
          {vazio ? <option value="">{vazio}</option> : null}
          {lista.map(o => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
        </select>
      )}
    </Campo>
  );
}

/** Grupo de caixas de marcar (ex.: tipos de actividade). `valor` é um array. */
export function Marcas({ rotulo, valor, onMudar, opcoes, ajuda, erro }) {
  const alternar = k => onMudar(valor.includes(k) ? valor.filter(x => x !== k) : [...valor, k]);
  return (
    <div className="campo" role="group" aria-label={rotulo}>
      <span className="rotulo">{rotulo}</span>
      <div className="marcas">
        {Object.entries(opcoes).map(([k, r]) => (
          <label key={k}><input type="checkbox" checked={valor.includes(k)} onChange={() => alternar(k)} /> {r}</label>
        ))}
      </div>
      {ajuda ? <span className="ajuda">{ajuda}</span> : null}
      {erro ? <span className="erro" role="alert">{erro}</span> : null}
    </div>
  );
}

/** Motivo da alteração (vai para a auditoria). */
export function Motivo({ valor, onMudar, obrigatorio = false, erro }) {
  return (
    <div className="bloco-motivo">
      <AreaTexto
        rotulo={obrigatorio ? 'Motivo da alteração' : 'Motivo (opcional)'}
        valor={valor}
        onMudar={onMudar}
        obrigatorio={obrigatorio}
        erro={erro}
        ajuda="Fica registado na auditoria, com o teu nome e a data."
        rows={2}
        maxLength={500}
      />
    </div>
  );
}

export const Selo = ({ tom = '', children }) => <span className={`selo ${tom}`}>{children}</span>;
