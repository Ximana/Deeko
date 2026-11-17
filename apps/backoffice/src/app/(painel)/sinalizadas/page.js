'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { limit, orderBy, query, where } from 'firebase/firestore';
import { api } from '@/lib/api';
import { useConsulta } from '@/lib/dados';
import { dataHora, numero } from '@/lib/formatos';
import { TIPOS_ACTIVIDADE } from '@/lib/constantes';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { AreaTexto, Selo } from '@/components/Campos';
import Modal from '@/components/Modal';
import { useAviso } from '@/components/Avisos';

/** polilinha plana [lat*1e6, lon*1e6, ...] -> pontos "x,y" para SVG (sem mapa: só a forma do percurso). */
function Percurso({ plana }) {
  if (!Array.isArray(plana) || plana.length < 4) return <div className="percurso mudo centrado" style={{ display: 'grid', placeItems: 'center' }}>Sem percurso guardado</div>;
  const pts = [];
  for (let i = 0; i + 1 < plana.length; i += 2) pts.push([plana[i + 1] / 1e6, plana[i] / 1e6]);
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.max(x1 - x0, 1e-5);
  const h = Math.max(y1 - y0, 1e-5);
  const escala = 180 / Math.max(w, h);
  const pontos = pts.map(([x, y]) => `${10 + (x - x0) * escala},${190 - (y - y0) * escala}`).join(' ');
  return (
    <svg className="percurso" viewBox={`0 0 ${Math.max(20 + w * escala, 40)} 200`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Forma do percurso">
      <polyline points={pontos} />
    </svg>
  );
}

function Revisao({ a, aoFechar, aoConcluir }) {
  const aviso = useAviso();
  const [nota, setNota] = useState('');
  const [a_enviar, setEnviar] = useState(false);
  const [erro, setErro] = useState(null);
  const notaOk = nota.trim().length >= 5;
  const c = a.contadoresGps ?? {};

  const decidir = async decisao => {
    setEnviar(true);
    setErro(null);
    try {
      const r = await api.reavaliarActividade({ actividadeId: a.id, decisao, nota: nota.trim() || null });
      aviso.ok(`Decisão registada (${r.resultado ?? decisao}).`);
      aoConcluir();
      aoFechar();
    } catch (e) { setErro(e.message); setEnviar(false); }
  };

  return (
    <Modal titulo={`Rever: ${a.titulo ?? 'Actividade'}`} onFechar={aoFechar} fechavel={!a_enviar} largo
      rodape={(
        <>
          <button type="button" className="botao" onClick={aoFechar} disabled={a_enviar}>Fechar</button>
          <button type="button" className="botao" onClick={() => decidir('RECALCULAR')} disabled={a_enviar} title="Volta a aplicar as regras actuais">Recalcular</button>
          <button type="button" className="botao perigo" onClick={() => decidir('REJEITAR')} disabled={a_enviar || !notaOk}>Rejeitar</button>
          <button type="button" className="botao primario" onClick={() => decidir('APROVAR')} disabled={a_enviar || !notaOk}>Aprovar</button>
        </>
      )}>
      <div className="grelha grelha-2">
        <div className="pilha-p">
          <Percurso plana={a.resumoPercurso?.polilinha} />
          <span className="pequeno mudo">Forma do percurso (simplificado).</span>
        </div>
        <table className="dif">
          <tbody>
            <tr><th>Utilizador</th><td><Link href={`/utilizadores/?uid=${a.utilizadorId}`}>{a.utilizadorId}</Link></td></tr>
            <tr><th>Tipo</th><td>{TIPOS_ACTIVIDADE[a.tipo] ?? a.tipo}</td></tr>
            <tr><th>Início</th><td>{dataHora(a.inicio)}</td></tr>
            <tr><th>Duração</th><td>{numero(a.duracaoMin)} min</td></tr>
            <tr><th>Distância declarada</th><td>{numero(a.distanciaKm, 2)} km</td></tr>
            <tr><th>Velocidade média</th><td>{a.velocidadeMediaKmH != null ? `${numero(a.velocidadeMediaKmH, 1)} km/h` : '—'}</td></tr>
            <tr><th>Pontos GPS</th><td>{numero(c.recebidos)} (fictícios: {numero(c.ficticios ?? 0)})</td></tr>
            <tr><th>Origem</th><td>{a.origem ?? '—'} · {a.plataforma ?? '—'} · app {a.versaoApp ?? '—'}</td></tr>
            <tr><th>Pontos pagos</th><td>{numero(a.pontosGanhos ?? 0)}</td></tr>
          </tbody>
        </table>
      </div>
      <div>
        <strong>Motivos da sinalização</strong>
        <div className="linha" style={{ marginTop: 6 }}>{(a.motivosValidacao ?? []).length ? a.motivosValidacao.map(m => <Selo key={m} tom="aviso">{m}</Selo>) : <span className="mudo">—</span>}</div>
      </div>
      {a.revisaoAdmin ? <div className="nota">Já revista: {a.revisaoAdmin.decisao} em {dataHora(a.revisaoAdmin.em)}{a.revisaoAdmin.nota ? ` — “${a.revisaoAdmin.nota}”` : ''}</div> : null}
      <AreaTexto rotulo="Nota da decisão" valor={nota} onMudar={setNota} rows={2} maxLength={500}
        ajuda="Obrigatória (mín. 5 caracteres) para aprovar ou rejeitar. Fica na auditoria. Aprovar paga os pontos completos; rejeitar mantém só o que a regra das sinalizadas paga." />
      {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
    </Modal>
  );
}

export default function PaginaSinalizadas() {
  const { itens, carregando, erro, recarregar } = useConsulta(
    'actividades',
    col => query(col, where('estadoValidacao', '==', 'SINALIZADA'), orderBy('criadoEm', 'desc'), limit(100)),
  );
  const [aba, setAba] = useState('por_rever');
  const [aRever, setARever] = useState(null);
  const porRever = useMemo(() => itens.filter(a => !a.revisaoAdmin && a.eliminada !== true), [itens]);
  const revistas = useMemo(() => itens.filter(a => a.revisaoAdmin && a.eliminada !== true), [itens]);
  const lista = aba === 'por_rever' ? porRever : revistas;

  return (
    <>
      <Cabecalho titulo="Actividades sinalizadas" descricao="Actividades que o servidor marcou como suspeitas. Aprova se for legítima, rejeita se for batota. Toda a decisão fica na auditoria.">
        <button type="button" className="botao" onClick={recarregar}>Actualizar</button>
      </Cabecalho>
      <div className="filtros">
        <button type="button" className={`botao${aba === 'por_rever' ? ' primario' : ''}`} onClick={() => setAba('por_rever')}>Por rever ({porRever.length})</button>
        <button type="button" className={`botao${aba === 'revistas' ? ' primario' : ''}`} onClick={() => setAba('revistas')}>Já revistas ({revistas.length})</button>
      </div>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !lista.length ? <div className="tabela-caixa"><Vazio>{aba === 'por_rever' ? 'Nada por rever. 🎉' : 'Ainda não reviste nenhuma.'}</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Actividade</th><th>Utilizador</th><th className="direita">Distância</th><th className="direita">Duração</th><th>Motivos</th><th /></tr></thead>
            <tbody>
              {lista.map(a => (
                <tr key={a.id}>
                  <td><strong>{a.titulo ?? '—'}</strong><div className="mudo pequeno">{TIPOS_ACTIVIDADE[a.tipo] ?? a.tipo} · {dataHora(a.inicio)}</div></td>
                  <td className="pequeno"><code>{String(a.utilizadorId).slice(0, 10)}…</code></td>
                  <td className="direita">{numero(a.distanciaKm, 2)} km</td>
                  <td className="direita">{numero(a.duracaoMin)} min</td>
                  <td>{(a.motivosValidacao ?? []).slice(0, 3).map(m => <Selo key={m} tom="aviso">{m}</Selo>)}</td>
                  <td className="acoes"><button type="button" className="botao pequeno primario" onClick={() => setARever(a)}>{a.revisaoAdmin ? 'Ver' : 'Rever'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aRever ? <Revisao a={aRever} aoFechar={() => setARever(null)} aoConcluir={recarregar} /> : null}
    </>
  );
}
