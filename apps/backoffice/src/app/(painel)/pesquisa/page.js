'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { numero } from '@/lib/formatos';
import { TIPOS_PESQUISA } from '@/lib/constantes';
import { FASES, idValido, reconstruirTipo, total } from '@/lib/pesquisa';
import { Cabecalho, Carregando, ErroLeitura } from '@/components/Estado';
import { Selo, Seleccao, Texto } from '@/components/Campos';
import { useAviso } from '@/components/Avisos';

const ROTULO_FASE = { ORIGEM: 'A indexar', INDICE: 'A limpar órfãs' };

/**
 * Índice de pesquisa (Fase 14). O índice é mantido sozinho por gatilhos (cada pessoa, publicação pública, desafio, Matanga, evento e
 * item da Fezada); aqui a equipa vê quantas entradas há, confere uma entrada contra a origem e reconstrói um tipo quando um gatilho
 * se perdeu ou as regras do que se indexa mudaram. Só administradores. Reconstruir é seguro: é idempotente e não apaga o que está certo.
 */
export default function PaginaPesquisa() {
  const aviso = useAviso();
  const [estado, setEstado] = useState(null);
  const [erro, setErro] = useState(null);

  const carregar = useCallback(async () => {
    setErro(null);
    try { setEstado(await api.estadoPesquisa()); } catch (e) { setErro(e.message); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  return (
    <>
      <Cabecalho titulo="Pesquisa (índice)" descricao="Pessoas, publicações públicas, desafios, Matanga, eventos e Fezada que a pesquisa da app encontra. Só entra o que é público (perfis privados só aparecem aos amigos; publicações só para amigos e eventos só para Kamones nunca saem do telemóvel)." />
      {erro ? <ErroLeitura erro={erro} aoTentar={carregar} /> : !estado ? <Carregando /> : (
        <>
          <div className="grelha grelha-4" style={{ marginBottom: 14 }}>
            {Object.entries(TIPOS_PESQUISA).map(([t, rotulo]) => (
              <div key={t} className="cartao"><strong>{numero(estado.contagens?.[t] ?? 0)}</strong><div className="mudo pequeno">{rotulo}</div></div>
            ))}
            <div className="cartao"><strong>{numero(total(estado.contagens))}</strong><div className="mudo pequeno">Total no índice ({estado.motor === 'FIRESTORE' ? 'motor Firestore' : estado.motor})</div></div>
          </div>
          <Reconstruir aoConcluir={carregar} aviso={aviso} />
          <Inspeccionar />
        </>
      )}
    </>
  );
}

function Reconstruir({ aoConcluir, aviso }) {
  const [tipo, setTipo] = useState('PESSOA');
  const [fase, setFase] = useState(null);
  const [progresso, setProgresso] = useState(null);
  const [erro, setErro] = useState(null);
  const parar = useRef(false);
  const aCorrer = fase !== null;

  const correr = async () => {
    parar.current = false;
    setErro(null);
    setProgresso(null);
    try {
      const r = await reconstruirTipo({
        tipo,
        lote: ({ tipo: t, fase: f, depoisDe }) => { setFase(f); return api.reconstruirPesquisa({ tipo: t, fase: f, depoisDe }); },
        aoProgredir: (acumulado, f) => { setProgresso(acumulado); setFase(f); },
        parar: () => parar.current,
      });
      aviso.ok(r.interrompido ? 'Reconstrução interrompida (o que já foi feito fica feito).' : `${TIPOS_PESQUISA[tipo]}: reconstrução concluída.`);
    } catch (e) {
      setErro(e.message);
    } finally {
      setFase(null);
      aoConcluir();
    }
  };

  return (
    <div className="cartao" style={{ marginBottom: 14 }}>
      <h3 style={{ marginTop: 0 }}>Reconstruir um tipo</h3>
      <p className="mudo pequeno">Percorre a origem e indexa o que deve estar indexado, depois apaga as entradas que já não deviam existir. Em lotes de 200: pode demorar em tipos grandes. Fica na auditoria.</p>
      <div className="linha" style={{ gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
        <Seleccao rotulo="Tipo" valor={tipo} onMudar={setTipo} opcoes={TIPOS_PESQUISA} disabled={aCorrer} />
        {aCorrer
          ? <button type="button" className="botao" onClick={() => { parar.current = true; }}>Parar</button>
          : <button type="button" className="botao primario" onClick={correr}>Reconstruir</button>}
        {aCorrer ? <Selo tom="aviso">{ROTULO_FASE[fase] ?? fase}…</Selo> : null}
      </div>
      {progresso ? (
        <p className="pequeno" style={{ marginTop: 12 }}>
          {numero(progresso.lotes)} lotes · {numero(progresso.processados)} lidos · <strong>{numero(progresso.indexados)}</strong> novos · {numero(progresso.actualizados)} actualizados · {numero(progresso.removidos)} removidos · {numero(progresso.semAlteracoes)} já certos
          {progresso.falhas ? <> · <Selo tom="perigo">{numero(progresso.falhas)} falhas</Selo></> : null}
        </p>
      ) : null}
      {erro ? <p style={{ color: 'var(--perigo, #c0392b)' }} role="alert">{erro}</p> : null}
      <p className="mudo pequeno" style={{ marginTop: 8 }}>Fases: {FASES.map(f => ROTULO_FASE[f]).join(' → ')}.</p>
    </div>
  );
}

function Inspeccionar() {
  const [tipo, setTipo] = useState('PESSOA');
  const [id, setId] = useState('');
  const [r, setR] = useState(null);
  const [erro, setErro] = useState(null);
  const [aVer, setAVer] = useState(false);

  const ver = async () => {
    setErro(null);
    setR(null);
    setAVer(true);
    try { setR(await api.inspeccionarPesquisa({ tipo, id: id.trim() })); } catch (e) { setErro(e.message); } finally { setAVer(false); }
  };
  const Bloco = ({ titulo, e }) => (
    <div className="cartao" style={{ flex: 1, minWidth: 240 }}>
      <strong>{titulo}</strong>
      {e ? (
        <>
          <div>{e.titulo}</div>
          <div className="mudo pequeno">{e.subtitulo || '—'}</div>
          <div className="pequeno" style={{ marginTop: 6 }}>Visibilidade: <strong>{e.visibilidade}</strong>{e.donoId ? <> · dono <code>{e.donoId}</code></> : null}</div>
          <div className="mudo pequeno">{numero(e.numPrefixos)} prefixos · ordem {numero(e.ordem)}{e.validoAte ? ` · válido até ${new Date(e.validoAte).toLocaleString('pt-PT')}` : ''}</div>
        </>
      ) : <div className="mudo pequeno">Nada</div>}
    </div>
  );

  return (
    <div className="cartao">
      <h3 style={{ marginTop: 0 }}>Inspeccionar uma entrada</h3>
      <p className="mudo pequeno">Compara o que está indexado com o que devia estar segundo a origem (útil para perceber porque algo aparece, ou não, na pesquisa).</p>
      <div className="linha" style={{ gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
        <Seleccao rotulo="Tipo" valor={tipo} onMudar={setTipo} opcoes={TIPOS_PESQUISA} />
        <Texto rotulo="Id" valor={id} onMudar={setId} placeholder="uid, id da publicação, do evento…" />
        <button type="button" className="botao" onClick={ver} disabled={!idValido(id) || aVer}>{aVer ? 'A ver…' : 'Inspeccionar'}</button>
      </div>
      {erro ? <p style={{ color: 'var(--perigo, #c0392b)' }} role="alert">{erro}</p> : null}
      {r ? (
        <div style={{ marginTop: 12 }}>
          <p>
            {r.coerente ? <Selo tom="ok">Coerente</Selo> : <Selo tom="perigo">Desactualizado</Selo>}{' '}
            <span className="mudo pequeno">{r.origemExiste ? 'A origem existe.' : 'A origem não existe.'} {r.deviaEstarIndexado ? 'Devia estar indexado.' : 'Não devia estar indexado (não é público ou não está activo).'}</span>
          </p>
          <div className="linha" style={{ gap: 12, flexWrap: 'wrap' }}>
            <Bloco titulo="No índice" e={r.guardado} />
            <Bloco titulo="Devia estar" e={r.esperado} />
          </div>
          {!r.coerente ? <p className="mudo pequeno" style={{ marginTop: 8 }}>Reconstruir o tipo acima corrige-o.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
