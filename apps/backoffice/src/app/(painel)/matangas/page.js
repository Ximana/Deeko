'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { collection, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { api } from '@/lib/api';
import { firebase } from '@/lib/firebase';
import { useConsulta } from '@/lib/dados';
import { dataHora, numero } from '@/lib/formatos';
import { ESTADOS_MATANGA, PAPEIS_KAMONE, TIPOS_ACTIVIDADE } from '@/lib/constantes';
import { filtrarMatangas, rotuloEstadoMatanga, tomEstadoMatanga, transicoesDaMatanga } from '@/lib/comunidade';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Selo, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

const FILTROS = [{ chave: 'TODOS', rotulo: 'Todas' }, ...Object.entries(ESTADOS_MATANGA).map(([chave, rotulo]) => ({ chave, rotulo }))];

/** Gestores e contadores de uma Matanga (só leitura; a lista de Kamones é lida pelo papel de moderação). */
function useGestores(matangaId) {
  const [estado, setEstado] = useState({ carregando: true, gestores: [], numKamones: null, numPedidos: null, erro: null });
  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const bd = firebase().bd;
        const [g, k, p] = await Promise.all([
          getDocs(query(collection(bd, 'matangas', matangaId, 'kamones'), where('papel', 'in', ['DONO', 'ADMIN']), limit(20))),
          getCountFromServer(collection(bd, 'matangas', matangaId, 'kamones')),
          getCountFromServer(query(collection(bd, 'matangas', matangaId, 'pedidos'), where('tipo', '==', 'PEDIDO'))),
        ]);
        if (!cancelado) setEstado({ carregando: false, gestores: g.docs.map(d => ({ id: d.id, ...d.data() })), numKamones: k.data().count, numPedidos: p.data().count, erro: null });
      } catch (e) {
        if (!cancelado) setEstado(s => ({ ...s, carregando: false, erro: e?.message ?? 'Erro a carregar.' }));
      }
    })();
    return () => { cancelado = true; };
  }, [matangaId]);
  return estado;
}

function Detalhe({ matanga, aoFechar, aoConcluir }) {
  const aviso = useAviso();
  const g = useGestores(matanga.id);
  const [accao, setAccao] = useState(null);
  const transicoes = transicoesDaMatanga(matanga.estado);
  const incoerente = g.numKamones != null && g.numKamones !== matanga.numKamones;

  return (
    <Modal titulo={matanga.nome ?? 'Matanga'} onFechar={aoFechar} largo
      rodape={(
        <>
          <button type="button" className="botao" onClick={aoFechar}>Fechar</button>
          {transicoes.map(t => (
            <button key={t.estado} type="button" className={`botao ${t.perigo ? 'perigo' : 'primario'}`} onClick={() => setAccao(t)}>{t.rotulo}</button>
          ))}
        </>
      )}>
      <div className="pilha-p">
        <div className="linha" style={{ flexWrap: 'wrap', gap: 8 }}>
          <Selo tom={tomEstadoMatanga(matanga.estado)}>{rotuloEstadoMatanga(matanga.estado)}</Selo>
          <Selo>{TIPOS_ACTIVIDADE[matanga.tipo] ?? matanga.tipo}</Selo>
          <Selo>{matanga.privada ? 'Só por convite' : 'Aberta'}</Selo>
        </div>
        {matanga.capaUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <a href={matanga.capaUrl} target="_blank" rel="noreferrer"><img src={matanga.capaUrl} alt="Capa" style={{ maxWidth: 280, maxHeight: 160, borderRadius: 8 }} /></a>
        ) : null}
        <table className="dif">
          <tbody>
            <tr><th>Local</th><td>{matanga.local || '—'}</td></tr>
            <tr><th>Descrição</th><td style={{ whiteSpace: 'pre-wrap' }}>{matanga.descricao || '—'}</td></tr>
            <tr><th>Dono</th><td>{matanga.donoNome ?? '—'} {matanga.donoId ? <Link href={`/utilizadores/?uid=${matanga.donoId}`}>ver ficha</Link> : null}</td></tr>
            <tr><th>Criada em</th><td>{dataHora(matanga.criadoEm)}</td></tr>
            <tr><th>Kamones</th><td>{numero(matanga.numKamones)}{g.numKamones != null ? ` (contados: ${numero(g.numKamones)})` : ''}{incoerente ? <> <Selo tom="aviso">contador diferente</Selo></> : null}</td></tr>
            <tr><th>Pedidos por decidir</th><td>{g.numPedidos != null ? numero(g.numPedidos) : '—'}</td></tr>
            {matanga.moderadaEm ? <tr><th>Última moderação</th><td>{dataHora(matanga.moderadaEm)}</td></tr> : null}
          </tbody>
        </table>
        <div>
          <strong>Dono e administradores</strong>
          {g.carregando ? <div className="mudo pequeno">A ler…</div> : g.erro ? <div className="nota perigo">{g.erro}</div> : (
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {g.gestores.map(k => <li key={k.id}>{k.nome ?? k.id} <span className="mudo pequeno">· {PAPEIS_KAMONE[k.papel] ?? k.papel}</span> <Link href={`/utilizadores/?uid=${k.id}`}>ficha</Link></li>)}
            </ul>
          )}
        </div>
        <div className="nota">Ocultar tira a Matanga das listas para quem não é Kamone (os Kamones continuam a vê-la). Remover esconde-a de todos. Qualquer decisão fica na auditoria, com o motivo.</div>
      </div>
      {accao ? (
        <ConfirmarMotivo titulo={`${accao.rotulo}: ${matanga.nome}`} rotuloConfirmar={accao.rotulo} perigo={accao.perigo} aoFechar={() => setAccao(null)}
          aoConfirmar={async motivo => {
            await api.moderarMatanga({ matangaId: matanga.id, estado: accao.estado, motivo });
            aviso.ok(`Matanga: ${accao.rotulo.toLowerCase()}.`);
            aoConcluir();
            aoFechar();
          }} />
      ) : null}
    </Modal>
  );
}

/**
 * Matanga (Fase 9): todas as Matangas (as mais recentes primeiro), com filtro por estado e pesquisa. Ocultar / repor /
 * remover passa pela Function `adminModerarMatanga` (moderador ou admin + motivo + auditoria). Abre directamente uma
 * Matanga com `?id=` (vem da fila de denúncias).
 */
export default function PaginaMatangas() {
  const parametros = useSearchParams();
  const idPedido = parametros?.get('id') ?? null;
  const { itens, carregando, erro, recarregar } = useConsulta('matangas', col => query(col, orderBy('criadoEm', 'desc'), limit(300)), []);
  const [estado, setEstado] = useState('TODOS');
  const [termo, setTermo] = useState('');
  const [aberta, setAberta] = useState(null);
  const lista = useMemo(() => filtrarMatangas(itens, { estado, termo }), [itens, estado, termo]);

  useEffect(() => {
    if (!idPedido) return;
    getDoc(doc(firebase().bd, 'matangas', idPedido)).then(s => { if (s.exists()) setAberta({ id: s.id, ...s.data() }); }).catch(() => {});
  }, [idPedido]);

  return (
    <>
      <Cabecalho titulo="Matangas" descricao="Clubes da comunidade. Ocultar, repor ou remover; cada decisão leva um motivo e fica na auditoria.">
        <button type="button" className="botao" onClick={recarregar}>Actualizar</button>
      </Cabecalho>
      <div className="filtros">
        {FILTROS.map(f => <button key={f.chave} type="button" className={`botao${estado === f.chave ? ' primario' : ''}`} onClick={() => setEstado(f.chave)}>{f.rotulo}</button>)}
        <Texto rotulo="" valor={termo} onMudar={setTermo} placeholder="Procurar por nome, local ou dono" aria-label="Procurar Matanga" />
      </div>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !lista.length ? (
        <div className="tabela-caixa"><Vazio>Nenhuma Matanga com este filtro.</Vazio></div>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Nome</th><th>Tipo</th><th>Acesso</th><th className="direita">Kamones</th><th>Dono</th><th>Estado</th><th>Criada</th><th /></tr></thead>
            <tbody>
              {lista.map(m => (
                <tr key={m.id}>
                  <td><strong>{m.nome}</strong><div className="mudo pequeno">{m.local}</div></td>
                  <td>{TIPOS_ACTIVIDADE[m.tipo] ?? m.tipo}</td>
                  <td>{m.privada ? 'Só por convite' : 'Aberta'}</td>
                  <td className="direita">{numero(m.numKamones)}</td>
                  <td className="pequeno">{m.donoNome ?? '—'}</td>
                  <td><Selo tom={tomEstadoMatanga(m.estado)}>{rotuloEstadoMatanga(m.estado)}</Selo></td>
                  <td className="pequeno">{dataHora(m.criadoEm)}</td>
                  <td className="acoes"><button type="button" className="botao pequeno" onClick={() => setAberta(m)}>Abrir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aberta ? <Detalhe matanga={aberta} aoFechar={() => setAberta(null)} aoConcluir={recarregar} /> : null}
    </>
  );
}
