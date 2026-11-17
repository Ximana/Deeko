'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ACCOES, ESTADOS_SUBSCRICAO, TIPOS_ACTIVIDADE, TOM_SUBSCRICAO } from '@/lib/constantes';
import { estadoEfectivo } from '@/lib/subscricoes';
import { dataHora, numero } from '@/lib/formatos';
import { Cabecalho, Carregando } from '@/components/Estado';
import { Selo, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

function Ficha({ uid, aoFechar, aoMudar }) {
  const { eu } = useAuth();
  const aviso = useAviso();
  const [u, setU] = useState(null);
  const [erro, setErro] = useState(null);
  const [acao, setAcao] = useState(null); // 'estado' | 'pontos'
  const [pontos, setPontos] = useState('');
  const eAdmin = eu.papeis.admin === true;

  const carregar = useCallback(async () => {
    setErro(null);
    try { setU(await api.detalheUtilizador(uid)); } catch (e) { setErro(e.message); }
  }, [uid]);
  useEffect(() => { carregar(); }, [carregar]);

  const maxDia = Math.max(1, ...(u?.diasActivos ?? []).map(d => d.pontos));
  const dias = [...(u?.diasActivos ?? [])].reverse();
  const equipa = u?.conta && Object.keys(u.conta.papeis).length > 0;
  const desactivada = u?.conta?.desactivada ?? u?.desactivada;

  return (
    <Modal titulo={u ? (u.nome ?? 'Utilizador') : 'Utilizador'} onFechar={aoFechar} largo>
      {erro ? <div className="nota perigo" role="alert">{erro}</div> : !u ? <Carregando /> : (
        <>
          <div className="linha">
            {desactivada ? <Selo tom="perigo">Conta desactivada</Selo> : <Selo tom="ok">Conta activa</Selo>}
            {equipa ? <Selo tom="info">Equipa</Selo> : null}
            <span className="mudo pequeno">Dados pessoais mascarados. A consulta desta ficha fica na auditoria.</span>
          </div>
          <div className="grelha grelha-2">
            <table className="dif"><tbody>
              <tr><th>Email</th><td>{u.email ?? '—'}</td></tr>
              <tr><th>Cidade / país</th><td>{[u.cidade, u.pais].filter(Boolean).join(' · ') || '—'}</td></tr>
              <tr><th>NIF</th><td><code>{u.nifMascarado ?? '—'}</code></td></tr>
              <tr><th>Contacto</th><td><code>{u.contactoMascarado ?? '—'}</code></td></tr>
              <tr><th>Registo</th><td>{u.metodoRegisto ?? '—'} · email {u.emailVerificado ? 'verificado' : 'por verificar'}</td></tr>
              <tr><th>Último acesso</th><td>{dataHora(u.conta?.ultimoLogin)}</td></tr>
              <tr><th>Conta criada</th><td>{dataHora(u.conta?.criadaEm ?? u.criadoEm)}</td></tr>
              <tr><th>Subscrição</th><td>{u.subscricao ? (
                <>
                  <Selo tom={TOM_SUBSCRICAO[estadoEfectivo(u.subscricao)] ?? ''}>{ESTADOS_SUBSCRICAO[estadoEfectivo(u.subscricao)] ?? '—'}</Selo>{' '}
                  {u.subscricao.planoNome} · até {dataHora(u.subscricao.fim)}
                </>
              ) : 'Nunca subscreveu'}</td></tr>
            </tbody></table>
            <table className="dif"><tbody>
              <tr><th>Saldo</th><td><strong>{numero(u.saldoPontos)}</strong> pontos</td></tr>
              <tr><th>Distância total</th><td>{numero(u.distanciaTotalKm, 1)} km</td></tr>
              <tr><th>Actividades</th><td>{numero(u.totalActividades)}</td></tr>
              <tr><th>Dias seguidos</th><td>{numero(u.diasConsistentesSeguidos)}</td></tr>
              <tr><th>Desafios concluídos</th><td>{numero(u.desafiosConcluidos)}</td></tr>
            </tbody></table>
          </div>

          <div>
            <h3>Pontos por dia (últimos 14 dias com actividade)</h3>
            {dias.length ? (
              <div className="barras" style={{ marginTop: 18 }} role="img" aria-label="Pontos por dia">
                {dias.map(d => (
                  <div key={d.dia} className={`barra${d.pontos >= maxDia * 0.9 && d.pontos > 1000 ? ' pico' : ''}`} style={{ height: `${Math.max(6, (d.pontos / maxDia) * 100)}%` }} title={`${d.dia}: ${d.pontos} pts, ${d.km} km, ${d.n} actividades`}>
                    <span>{numero(d.pontos)}</span>
                  </div>
                ))}
              </div>
            ) : <p className="mudo">Sem actividade registada.</p>}
          </div>

          <div className="grelha grelha-2">
            <div>
              <h3>Últimos movimentos de pontos</h3>
              <table className="dif"><tbody>
                {u.movimentos.length ? u.movimentos.map(m => (
                  <tr key={m.id}><td className="pequeno">{dataHora(m.quando)}</td><td>{m.descricao ?? m.tipo}</td><td className="direita"><strong style={{ color: m.pontos < 0 ? 'var(--perigo)' : 'var(--ok)' }}>{m.pontos > 0 ? '+' : ''}{numero(m.pontos)}</strong></td></tr>
                )) : <tr><td className="mudo">Sem movimentos.</td></tr>}
              </tbody></table>
            </div>
            <div>
              <h3>Actividades recentes</h3>
              <table className="dif"><tbody>
                {u.actividades.length ? u.actividades.map(a => (
                  <tr key={a.id}><td className="pequeno">{dataHora(a.inicio)}</td><td>{TIPOS_ACTIVIDADE[a.tipo] ?? a.tipo} · {numero(a.distanciaKm, 2)} km</td><td><Selo tom={a.estadoValidacao === 'VALIDA' ? 'ok' : a.estadoValidacao === 'SINALIZADA' ? 'aviso' : ''}>{a.estadoValidacao}</Selo></td></tr>
                )) : <tr><td className="mudo">Sem actividades.</td></tr>}
              </tbody></table>
            </div>
          </div>

          <div className="linha bloco-motivo">
            {!equipa && u.uid !== eu.uid ? (
              <button type="button" className={`botao ${desactivada ? '' : 'perigo'}`} onClick={() => setAcao('estado')}>{desactivada ? 'Reactivar conta' : 'Desactivar conta'}</button>
            ) : <span className="mudo pequeno">Contas da equipa gerem-se em “Equipa e papéis”.</span>}
            {eAdmin ? <button type="button" className="botao" onClick={() => { setPontos(''); setAcao('pontos'); }}>Ajustar pontos…</button> : null}
            {eAdmin ? (
              <button type="button" className="botao" onClick={async () => {
                try {
                  const r = await api.auditarSaldo({ uid: u.uid });
                  aviso.ok(r.coerente === false ? `Saldo incoerente: livro ${r.saldoLivro}, perfil ${r.saldoPerfil}.` : 'Saldo coerente com o livro de pontos.');
                } catch (e) { aviso.erro(e.message); }
              }}>Verificar saldo</button>
            ) : null}
          </div>
        </>
      )}

      {acao === 'estado' && u ? (
        <ConfirmarMotivo
          titulo={desactivada ? 'Reactivar conta' : 'Desactivar conta'}
          descricao={desactivada ? 'A pessoa volta a poder entrar na app.' : 'A pessoa deixa de poder entrar e as sessões abertas são terminadas.'}
          rotuloConfirmar={desactivada ? 'Reactivar' : 'Desactivar'} perigo={!desactivada}
          aoFechar={() => setAcao(null)}
          aoConfirmar={async motivo => { await api.definirUtilizadorActivo({ uid: u.uid, activo: !!desactivada, motivo }); aviso.ok(desactivada ? 'Conta reactivada.' : 'Conta desactivada.'); aoMudar(); await carregar(); }}
        />
      ) : null}
      {acao === 'pontos' && u ? (
        <ConfirmarMotivo
          titulo="Ajustar pontos"
          descricao="Entra no livro de pontos como “Ajuste” (positivo ou negativo) e fica na auditoria."
          rotuloConfirmar="Aplicar ajuste"
          aoFechar={() => setAcao(null)}
          aoConfirmar={async motivo => {
            const n = Number(pontos);
            if (!Number.isInteger(n) || n === 0) throw new Error('Indica um número inteiro diferente de zero (ex.: 100 ou -50).');
            await api.ajustarPontos({ uid: u.uid, pontos: n, motivo });
            aviso.ok('Ajuste aplicado.');
            aoMudar();
            await carregar();
          }}
        >
          <Texto rotulo="Pontos (+ ou −)" tipo="number" valor={pontos} onMudar={setPontos} step="1" ajuda={`Saldo actual: ${numero(u.saldoPontos)}`} />
        </ConfirmarMotivo>
      ) : null}
    </Modal>
  );
}

export default function PaginaUtilizadores() {
  const aviso = useAviso();
  const [termo, setTermo] = useState('');
  const [lista, setLista] = useState(null);
  const [a_procurar, setProcurar] = useState(false);
  const [aberta, setAberta] = useState(null);

  const procurar = useCallback(async t => {
    setProcurar(true);
    try { setLista((await api.consultarUtilizadores({ termo: t })).utilizadores); } catch (e) { aviso.erro(e.message); } finally { setProcurar(false); }
  }, [aviso]);

  useEffect(() => {
    const uid = new URLSearchParams(window.location.search).get('uid');
    if (uid) setAberta(uid);
    procurar('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <Cabecalho titulo="Utilizadores" descricao="Procura por nome, email ou identificador. Os dados pessoais aparecem mascarados." />
      <form className="filtros" onSubmit={e => { e.preventDefault(); procurar(termo); }}>
        <input type="search" placeholder="Nome, email ou uid…" value={termo} onChange={e => setTermo(e.target.value)} aria-label="Procurar utilizador" />
        <button type="submit" className="botao primario" disabled={a_procurar}>Procurar</button>
        <span className="mudo pequeno">Sem texto: mostra os mais recentes. A pesquisa por nome é pelo início do nome.</span>
      </form>
      {!lista ? <Carregando /> : !lista.length ? <div className="tabela-caixa"><div className="vazio">Ninguém encontrado.</div></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Utilizador</th><th>Cidade</th><th className="direita">Pontos</th><th className="direita">Actividades</th><th>Conta</th><th /></tr></thead>
            <tbody>
              {lista.map(u => (
                <tr key={u.uid} className="clicavel" onClick={() => setAberta(u.uid)}>
                  <td><strong>{u.nome ?? '—'}</strong><div className="mudo pequeno">{u.email ?? u.uid}</div></td>
                  <td>{u.cidade ?? '—'}</td>
                  <td className="direita">{numero(u.saldoPontos)}</td>
                  <td className="direita">{numero(u.totalActividades)}</td>
                  <td>{u.desactivada ? <Selo tom="perigo">Desactivada</Selo> : <Selo tom="ok">Activa</Selo>}</td>
                  <td className="acoes"><button type="button" className="botao pequeno">Abrir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aberta ? <Ficha uid={aberta} aoFechar={() => setAberta(null)} aoMudar={() => procurar(termo)} /> : null}
    </>
  );
}
