'use client';
import { useMemo, useState } from 'react';
import { limit, orderBy, query, where } from 'firebase/firestore';
import { useConsulta } from '@/lib/dados';
import { ACCOES, TIPOS_ENTIDADE_AUDITORIA } from '@/lib/constantes';
import { dataHora, valorCurto } from '@/lib/formatos';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Selo } from '@/components/Campos';
import Modal from '@/components/Modal';

const TOM = { CONCLUIDO: 'ok', PENDENTE: 'aviso', FALHOU: 'perigo' };
const CHAVES_OCULTAS = ['versao', 'criadoEm', 'actualizadoEm', 'actualizadoPor'];

function Detalhe({ e, aoFechar }) {
  const campos = useMemo(() => {
    const chaves = new Set([...Object.keys(e.antes ?? {}), ...Object.keys(e.depois ?? {})]);
    return [...chaves].filter(k => !CHAVES_OCULTAS.includes(k) && (!e.alterados || e.alterados.includes(k))).sort();
  }, [e]);
  return (
    <Modal titulo={ACCOES[e.accao] ?? e.accao} onFechar={aoFechar} largo>
      <table className="dif">
        <tbody>
          <tr><th>Quando</th><td>{dataHora(e.quando)}</td></tr>
          <tr><th>Quem</th><td>{e.atorEmail ?? e.atorUid} <span className="mudo pequeno">({(e.atorPapeis ?? []).join(', ') || e.atorUid})</span></td></tr>
          <tr><th>O quê</th><td>{TIPOS_ENTIDADE_AUDITORIA[e.entidadeTipo] ?? e.entidadeTipo} · <code>{e.entidadeId}</code></td></tr>
          <tr><th>Motivo</th><td>{e.motivo ?? <span className="mudo">—</span>}</td></tr>
          <tr><th>Ambiente</th><td>{e.ambiente ?? '—'}</td></tr>
          <tr><th>Resultado</th><td><Selo tom={TOM[e.resultado]}>{e.resultado}</Selo>{e.erro ? ` — ${e.erro}` : ''}</td></tr>
          {e.extra ? <tr><th>Extra</th><td><code>{JSON.stringify(e.extra)}</code></td></tr> : null}
        </tbody>
      </table>
      {campos.length ? (
        <table className="dif">
          <thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
          <tbody>
            {campos.map(k => (
              <tr key={k}>
                <td><code>{k}</code></td>
                <td className="antes">{valorCurto(e.antes?.[k])}</td>
                <td className="depois">{valorCurto(e.depois?.[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="mudo">Sem diferenças de campos para mostrar.</p>}
    </Modal>
  );
}

export default function PaginaAuditoria() {
  const [tipo, setTipo] = useState('');
  const [texto, setTexto] = useState('');
  const [aberta, setAberta] = useState(null);
  const { itens, carregando, erro, recarregar } = useConsulta(
    'auditoria',
    col => (tipo ? query(col, where('entidadeTipo', '==', tipo), orderBy('quando', 'desc'), limit(200)) : query(col, orderBy('quando', 'desc'), limit(200))),
    [tipo],
  );
  const lista = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return t ? itens.filter(e => [e.atorEmail, e.entidadeId, e.motivo, ACCOES[e.accao]].some(v => String(v ?? '').toLowerCase().includes(t))) : itens;
  }, [itens, texto]);

  return (
    <>
      <Cabecalho titulo="Auditoria" descricao="Quem mudou o quê e quando. O registo é imutável: nem os administradores o podem alterar. Mostra as últimas 200 entradas.">
        <button type="button" className="botao" onClick={recarregar}>Actualizar</button>
      </Cabecalho>
      <div className="filtros">
        <select value={tipo} onChange={e => setTipo(e.target.value)} aria-label="Filtrar por tipo">
          <option value="">Tudo</option>
          {Object.entries(TIPOS_ENTIDADE_AUDITORIA).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
        <input type="search" placeholder="Procurar por pessoa, id ou motivo…" value={texto} onChange={e => setTexto(e.target.value)} aria-label="Procurar" />
      </div>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !lista.length ? <div className="tabela-caixa"><Vazio>Sem registos.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Alterou</th><th>Motivo</th><th /></tr></thead>
            <tbody>
              {lista.map(e => (
                <tr key={e.id} className="clicavel" onClick={() => setAberta(e)}>
                  <td className="pequeno">{dataHora(e.quando)}</td>
                  <td className="pequeno">{e.atorEmail ?? e.atorUid}</td>
                  <td><strong>{ACCOES[e.accao] ?? e.accao}</strong> <Selo tom={TOM[e.resultado]}>{e.resultado === 'CONCLUIDO' ? 'ok' : e.resultado}</Selo><div className="mudo pequeno"><code>{e.entidadeId}</code></div></td>
                  <td className="pequeno">{(e.alterados ?? []).filter(k => !CHAVES_OCULTAS.includes(k)).join(', ') || '—'}</td>
                  <td className="pequeno">{(e.motivo ?? '').slice(0, 60)}</td>
                  <td className="acoes"><button type="button" className="botao pequeno" onClick={ev => { ev.stopPropagation(); setAberta(e); }}>Ver</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aberta ? <Detalhe e={aberta} aoFechar={() => setAberta(null)} /> : null}
    </>
  );
}
