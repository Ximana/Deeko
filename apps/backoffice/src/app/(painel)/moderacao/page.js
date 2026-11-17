'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { doc, getDoc, limit, orderBy, query, where } from 'firebase/firestore';
import { api } from '@/lib/api';
import { firebase } from '@/lib/firebase';
import { useConsulta } from '@/lib/dados';
import { dataHora } from '@/lib/formatos';
import { ALVOS_DENUNCIA, DECISOES_DENUNCIA, MOTIVOS_DENUNCIA } from '@/lib/constantes';
import { ESTADO_DO_ALVO, agruparPorAlvo, caminhoDoAlvo, decisoesPossiveis, resumoDeMotivos, rotuloDoAlvo } from '@/lib/moderacao';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { AreaTexto, Selo } from '@/components/Campos';
import Modal from '@/components/Modal';
import { useAviso } from '@/components/Avisos';

/** Estado actual do alvo (no ar / oculto à espera / removido). `undefined` = a ler, `null` = já não existe. */
function useEstadoDoAlvo(grupo) {
  const [estado, setEstado] = useState(undefined);
  useEffect(() => {
    const caminho = caminhoDoAlvo(grupo);
    if (!caminho) { setEstado(null); return undefined; }
    let cancelado = false;
    getDoc(doc(firebase().bd, caminho))
      .then(s => { if (!cancelado) setEstado(s.exists() ? s.data() : null); })
      .catch(() => { if (!cancelado) setEstado(null); });
    return () => { cancelado = true; };
  }, [grupo.chave]); // eslint-disable-line react-hooks/exhaustive-deps
  return estado;
}

function Conteudo({ grupo, alvo }) {
  const c = grupo.copia ?? {};
  if (grupo.alvoTipo === 'UTILIZADOR') {
    return (
      <div className="pilha-p">
        <div><strong>{c.nome ?? 'Utilizador'}</strong></div>
        <Link href={`/utilizadores/?uid=${grupo.alvoId}`}>Abrir a ficha do utilizador (para desactivar a conta, se for caso disso)</Link>
      </div>
    );
  }
  if (grupo.alvoTipo === 'MATANGA') {
    return (
      <div className="pilha-p">
        <div><strong>{c.nome ?? 'Matanga'}</strong> <span className="mudo pequeno">· {c.tipoMatanga ?? '—'}{c.local ? ` · ${c.local}` : ''}</span></div>
        <div className="mudo pequeno">Cópia guardada no momento da denúncia (dono: {c.autorNome ?? '—'}):</div>
        <blockquote style={{ margin: 0, padding: '8px 12px', borderLeft: '3px solid var(--marca, #E63946)', whiteSpace: 'pre-wrap' }}>
          {c.texto ?? <em className="mudo">(sem descrição)</em>}
        </blockquote>
        {c.capaUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <a href={c.capaUrl} target="_blank" rel="noreferrer"><img src={c.capaUrl} alt="Capa da Matanga" style={{ maxWidth: 240, maxHeight: 140, borderRadius: 8 }} /></a>
        ) : null}
        {alvo === undefined ? <span className="mudo pequeno">A ver o estado actual…</span>
          : alvo === null ? <Selo tom="aviso">Já não existe (eliminada pelo dono)</Selo>
            : <span>Estado actual: <Selo tom={alvo.estado === 'ACTIVA' ? 'ok' : 'aviso'}>{ESTADO_DO_ALVO[alvo.estado] ?? alvo.estado}</Selo> · {alvo.numKamones ?? 0} kamones</span>}
        <Link href={`/matangas/?id=${grupo.alvoId}`}>Abrir a Matanga (ver estado e moderar sem denúncia)</Link>
        {grupo.alvoUtilizadorId ? <Link href={`/utilizadores/?uid=${grupo.alvoUtilizadorId}`}>Ver o dono</Link> : null}
      </div>
    );
  }
  return (
    <div className="pilha-p">
      <div className="mudo pequeno">Cópia guardada no momento da denúncia (autor: {c.autorNome ?? '—'}):</div>
      <blockquote style={{ margin: 0, padding: '8px 12px', borderLeft: '3px solid var(--marca, #E63946)', whiteSpace: 'pre-wrap' }}>
        {c.texto ?? <em className="mudo">(sem texto)</em>}
      </blockquote>
      {(c.midia ?? []).length ? (
        <div className="linha" style={{ flexWrap: 'wrap', gap: 8 }}>
          {c.midia.map((m, i) => (m.tipo === 'video'
            ? <video key={i} src={m.url} controls style={{ maxWidth: 220, maxHeight: 160, borderRadius: 8 }} />
            // eslint-disable-next-line @next/next/no-img-element
            : <a key={i} href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt={`Anexo ${i + 1}`} style={{ maxWidth: 160, maxHeight: 160, borderRadius: 8 }} /></a>))}
        </div>
      ) : null}
      {alvo === undefined ? <span className="mudo pequeno">A ver o estado actual…</span>
        : alvo === null ? <Selo tom="aviso">Já não existe (apagado pelo autor)</Selo>
          : <span>Estado actual: <Selo tom={alvo.estado === 'ACTIVA' || alvo.estado === 'ACTIVO' ? 'ok' : 'aviso'}>{ESTADO_DO_ALVO[alvo.estado] ?? alvo.estado}</Selo></span>}
      {grupo.alvoUtilizadorId ? <Link href={`/utilizadores/?uid=${grupo.alvoUtilizadorId}`}>Ver o autor</Link> : null}
    </div>
  );
}

function Decisao({ grupo, aoFechar, aoConcluir }) {
  const aviso = useAviso();
  const alvo = useEstadoDoAlvo(grupo);
  const [nota, setNota] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState(null);
  const notaOk = nota.trim().length >= 5;
  const decisoes = decisoesPossiveis(grupo.alvoTipo);

  const decidir = async decisao => {
    setAEnviar(true);
    setErro(null);
    try {
      const r = await api.moderarDenuncia({ denunciaId: grupo.denuncias[0].id, decisao, nota: nota.trim() });
      aviso.ok(`${r.denuncias} denúncia(s) resolvida(s): ${DECISOES_DENUNCIA[decisao]}.`);
      aoConcluir();
      aoFechar();
    } catch (e) { setErro(e.message); setAEnviar(false); }
  };

  return (
    <Modal titulo={`${rotuloDoAlvo(grupo.alvoTipo)} denunciado${grupo.total > 1 ? ` (${grupo.total}×)` : ''}`} onFechar={aoFechar} fechavel={!aEnviar} largo
      rodape={(
        <>
          <button type="button" className="botao" onClick={aoFechar} disabled={aEnviar}>Fechar</button>
          {!grupo.resolvida ? decisoes.map(d => (
            <button key={d} type="button" className={`botao ${d === 'REMOVER' ? 'perigo' : 'primario'}`} onClick={() => decidir(d)} disabled={aEnviar || !notaOk}>
              {d === 'REMOVER' ? 'Remover conteúdo' : grupo.alvoTipo === 'UTILIZADOR' ? 'Sem infracção (arquivar)' : 'Manter no ar'}
            </button>
          )) : null}
        </>
      )}>
      <Conteudo grupo={grupo} alvo={alvo} />
      <div>
        <strong>Motivos</strong>
        <div className="linha" style={{ marginTop: 6 }}>{resumoDeMotivos(grupo.motivos)}</div>
      </div>
      <table className="dif">
        <tbody>
          {grupo.denuncias.map(d => (
            <tr key={d.id}>
              <th className="pequeno">{dataHora(d.criadoEm)}</th>
              <td className="pequeno"><code>{String(d.denuncianteId).slice(0, 8)}…</code> · {MOTIVOS_DENUNCIA[d.motivo] ?? d.motivo}{d.detalhe ? ` — “${d.detalhe}”` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {grupo.resolvida ? (
        <div className="nota">Resolvida: {DECISOES_DENUNCIA[grupo.denuncias[0].decisao] ?? grupo.denuncias[0].decisao} em {dataHora(grupo.denuncias[0].resolvidaEm)}{grupo.denuncias[0].notaModeracao ? ` — “${grupo.denuncias[0].notaModeracao}”` : ''}</div>
      ) : (
        <>
          <AreaTexto rotulo="Nota da decisão" valor={nota} onMudar={setNota} rows={2} maxLength={500}
            ajuda="Obrigatória (mín. 5 caracteres). Fica na auditoria. A decisão aplica-se a TODAS as denúncias deste alvo. Com 3 denunciantes diferentes o conteúdo já saiu do ar automaticamente: “Manter” volta a pô-lo no ar." />
          {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
        </>
      )}
    </Modal>
  );
}

/**
 * Fila de moderação (Fase 7, D7): denúncias de publicações, dicas e utilizadores feitas na app, agrupadas por
 * alvo. Quem decide é a Function `adminModerarDenuncia` (papel moderador/admin + auditoria): este painel só lê.
 */
export default function PaginaModeracao() {
  const [aba, setAba] = useState('PENDENTE');
  const { itens, carregando, erro, recarregar } = useConsulta(
    'denuncias',
    col => query(col, where('estado', '==', aba), orderBy('criadoEm', 'desc'), limit(200)),
    [aba],
  );
  const [aRever, setARever] = useState(null);
  const grupos = useMemo(() => agruparPorAlvo(itens), [itens]);

  return (
    <>
      <Cabecalho titulo="Denúncias" descricao="Conteúdo e utilizadores denunciados na app. Decide uma vez por alvo: manter ou remover. Toda a decisão fica na auditoria.">
        <button type="button" className="botao" onClick={recarregar}>Actualizar</button>
      </Cabecalho>
      <div className="filtros">
        <button type="button" className={`botao${aba === 'PENDENTE' ? ' primario' : ''}`} onClick={() => setAba('PENDENTE')}>Por decidir</button>
        <button type="button" className={`botao${aba === 'RESOLVIDA' ? ' primario' : ''}`} onClick={() => setAba('RESOLVIDA')}>Resolvidas</button>
      </div>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !grupos.length ? (
        <div className="tabela-caixa"><Vazio>{aba === 'PENDENTE' ? 'Nenhuma denúncia por decidir. 🎉' : 'Ainda não resolveste nenhuma.'}</Vazio></div>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Alvo</th><th>Conteúdo</th><th>Motivos</th><th className="direita">Denúncias</th><th>Desde</th><th /></tr></thead>
            <tbody>
              {grupos.map(g => (
                <tr key={g.chave}>
                  <td><Selo tom={g.alvoTipo === 'UTILIZADOR' ? 'aviso' : undefined}>{ALVOS_DENUNCIA[g.alvoTipo] ?? g.alvoTipo}</Selo></td>
                  <td className="pequeno" style={{ maxWidth: 280 }}>{g.alvoTipo === 'UTILIZADOR' || g.alvoTipo === 'MATANGA' ? g.copia?.nome : (g.copia?.texto ?? '(só média)')?.slice(0, 90)}</td>
                  <td className="pequeno">{resumoDeMotivos(g.motivos)}</td>
                  <td className="direita"><strong style={g.total >= 3 ? { color: 'var(--marca, #E63946)' } : undefined}>{g.total}</strong></td>
                  <td className="pequeno">{dataHora(g.primeiraEm)}</td>
                  <td className="acoes"><button type="button" className="botao pequeno primario" onClick={() => setARever(g)}>{g.resolvida ? 'Ver' : 'Rever'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aRever ? <Decisao grupo={aRever} aoFechar={() => setARever(null)} aoConcluir={recarregar} /> : null}
    </>
  );
}
