'use client';
import { useId, useMemo, useState } from 'react';
import { ACTIVIDADES, estimarPontos } from '@/lib/pontos';
import { formatarInteiro } from '@/lib/formatos';

/** Calculadora de pontos com as regras reais (lib/pontos.js). É o elemento central da página inicial. */
export default function Calculadora() {
  const id = useId();
  const [tipo, setTipo] = useState('CORRIDA');
  const [km, setKm] = useState(5);
  const [minutos, setMinutos] = useState(30);
  const [dias, setDias] = useState(1);

  const r = useMemo(() => estimarPontos({ tipo, km, minutos, diasSeguidos: dias }), [tipo, km, minutos, dias]);
  const nome = ACTIVIDADES.find(a => a.chave === tipo);
  const linhas = [
    [`Distância (${km} km)`, r.distancia],
    [`Tempo (${minutos} min)`, r.tempo],
    ['Actividade concluída', r.concluida],
    ...(r.bonus ? [[`Consistência (${dias} dias seguidos)`, r.bonus]] : []),
  ];

  return (
    <section className="calc" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="calc-titulo">Quanto vale a tua próxima actividade?</h2>

      <div role="radiogroup" aria-label="Tipo de actividade" className="calc-tipos">
        {ACTIVIDADES.map(a => (
          <button key={a.chave} type="button" role="radio" aria-checked={tipo === a.chave}
            className={`calc-tipo${tipo === a.chave ? ' activo' : ''}`} onClick={() => setTipo(a.chave)}>{a.nome}</button>
        ))}
      </div>

      <div className="calc-campo">
        <label htmlFor={`${id}-km`}>Distância <output>{km} km</output></label>
        <input id={`${id}-km`} type="range" min="1" max="42" step="1" value={km} onChange={e => setKm(Number(e.target.value))} />
      </div>
      <div className="calc-campo">
        <label htmlFor={`${id}-min`}>Tempo <output>{minutos} min</output></label>
        <input id={`${id}-min`} type="range" min="5" max="180" step="5" value={minutos} onChange={e => setMinutos(Number(e.target.value))} />
      </div>
      <div className="calc-campo">
        <label htmlFor={`${id}-dias`}>Dias seguidos a treinar <output>{dias}</output></label>
        <input id={`${id}-dias`} type="range" min="1" max="7" step="1" value={dias} onChange={e => setDias(Number(e.target.value))} />
      </div>

      <div className="calc-resultado" aria-live="polite">
        <p className="calc-total"><strong>{formatarInteiro(r.total)}</strong> pontos</p>
        <p className="calc-frase">Se {nome.verbo} {km} km em {minutos} minutos.</p>
        <ul className="sem-lista calc-linhas">
          {linhas.map(([rotulo, v]) => <li key={rotulo}><span>{rotulo}</span><span>+{formatarInteiro(v)}</span></li>)}
        </ul>
      </div>
      <p className="calc-rodape">Valores actuais para uma actividade validada, a primeira do dia. A equipa pode ajustá-los; a app mostra sempre o valor final.</p>
    </section>
  );
}
