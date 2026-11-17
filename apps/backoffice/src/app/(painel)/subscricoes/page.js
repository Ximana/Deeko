'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { limit, orderBy, query } from 'firebase/firestore';
import { api } from '@/lib/api';
import { useConsultaGrupo } from '@/lib/dados';
import { ESTADOS_SUBSCRICAO, TOM_SUBSCRICAO } from '@/lib/constantes';
import { dataHora, soData, numero } from '@/lib/formatos';
import {
  activasPorPlano, diasParaOFim, estadoEfectivo, FILAS_SUBSCRICAO, filtrarSubscricoes, MOTIVO_FIM, podeCancelar, resumirSubscricoes,
} from '@/lib/subscricoes';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Selo, Seleccao, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

const LIMITE = 500;

function Metrica({ valor, rotulo, tom }) {
  return <div className="cartao metrica"><span className="valor" style={tom ? { color: tom } : undefined}>{valor}</span><span className="rotulo">{rotulo}</span></div>;
}

/** Ficha de uma subscrição: o utilizador (consulta auditada), o prazo e a acção «Cancelar». */
function Ficha({ s, aoFechar, aoMudar }) {
  const aviso = useAviso();
  const [u, setU] = useState(null);
  const [erro, setErro] = useState(null);
  const [cancelar, setCancelar] = useState(false);
  const estado = estadoEfectivo(s);

  useEffect(() => {
    let vivo = true;
    api.detalheUtilizador(s.uid).then(d => { if (vivo) setU(d); }).catch(e => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [s.uid]);

  const confirmar = async motivo => {
    await api.cancelarSubscricao({ uid: s.uid, motivo });
    aviso.ok('Subscrição cancelada. O utilizador foi avisado e os anúncios voltam na app.');
    aoMudar();
  };

  return (
    <Modal titulo={`Subscrição ${s.planoNome ?? ''}`} onFechar={aoFechar} largo
      rodape={<button type="button" className="botao" onClick={aoFechar}>Fechar</button>}>
      <div className="linha">
        <Selo tom={TOM_SUBSCRICAO[estado]}>{ESTADOS_SUBSCRICAO[estado]}</Selo>
        <span className="mudo pequeno">A consulta dos dados do utilizador fica na auditoria.</span>
      </div>
      <table className="dif"><tbody>
        <tr><th>Utilizador</th><td>{erro ? <span className="mudo">{erro}</span> : !u ? 'A carregar…' : <>{u.nome ?? '—'} · {u.email ?? '—'}</>}<div className="mudo pequeno"><code>{s.uid}</code></div></td></tr>
        <tr><th>Plano</th><td>{s.planoNome ?? '—'} <span className="mudo pequeno"><code>{s.planoId}</code></span></td></tr>
        <tr><th>Início do período</th><td>{dataHora(s.inicio)}</td></tr>
        <tr><th>Fim</th><td>{dataHora(s.fim)}{estado === 'ACTIVA' ? <span className="mudo"> · faltam {numero(diasParaOFim(s))} dias</span> : null}</td></tr>
        {s.motivoFim ? <tr><th>Terminou por</th><td>{MOTIVO_FIM[s.motivoFim] ?? s.motivoFim}</td></tr> : null}
        {s.canceladaEm ? <tr><th>Cancelada em</th><td>{dataHora(s.canceladaEm)}</td></tr> : null}
        {s.expiradaEm ? <tr><th>Marcada como expirada</th><td>{dataHora(s.expiradaEm)}</td></tr> : null}
      </tbody></table>
      <p className="mudo pequeno">Os pagamentos deste utilizador estão em <Link href="/pagamentos/">Pagamentos</Link>. Para devolver dinheiro usa «Reembolsar» lá: a subscrição perde os dias desse pagamento. Cancelar aqui <strong>não devolve dinheiro</strong>.</p>
      {podeCancelar(s) ? (
        <div><button type="button" className="botao perigo" onClick={() => setCancelar(true)}>Cancelar subscrição…</button></div>
      ) : null}
      {cancelar ? (
        <ConfirmarMotivo
          titulo="Cancelar subscrição"
          descricao="A subscrição termina já, os anúncios voltam e o utilizador recebe um aviso (o motivo que escreveres NÃO lhe é mostrado: fica só na auditoria). Não devolve dinheiro."
          rotuloConfirmar="Cancelar subscrição"
          perigo
          aoConfirmar={confirmar}
          aoFechar={() => setCancelar(false)}
        />
      ) : null}
    </Modal>
  );
}

export default function PaginaSubscricoes() {
  const { itens, carregando, erro, recarregar } = useConsultaGrupo('subscricao', col => query(col, orderBy('fim', 'desc'), limit(LIMITE)));
  const [filtros, setFiltros] = useState({ estado: '', plano: '', fila: '', termo: '' });
  const [aberta, setAberta] = useState(null);
  const agora = Date.now();

  const resumo = useMemo(() => resumirSubscricoes(itens, agora), [itens]); // eslint-disable-line react-hooks/exhaustive-deps
  const porPlano = useMemo(() => activasPorPlano(itens, agora), [itens]); // eslint-disable-line react-hooks/exhaustive-deps
  const lista = useMemo(() => filtrarSubscricoes(itens, filtros, agora), [itens, filtros]); // eslint-disable-line react-hooks/exhaustive-deps
  const planos = [...new Map(itens.map(s => [s.planoId, s.planoNome ?? s.planoId])).entries()];
  const mudar = c => v => setFiltros(f => ({ ...f, [c]: v }));
  const valor = n => (carregando ? '…' : erro ? '—' : numero(n));

  return (
    <>
      <Cabecalho titulo="Subscrições" descricao="Quem tem (ou teve) subscrição. Quem a tem activa não vê anúncios. A subscrição é criada pelo pagamento e passa a «Expirada» sozinha no fim do prazo." />
      <div className="pilha">
        <div className="grelha grelha-4">
          <Metrica rotulo="Subscritores activos" valor={valor(resumo.activas)} />
          <Metrica rotulo="A acabar em 7 dias" valor={valor(resumo.aAcabar)} tom={resumo.aAcabar > 0 ? 'var(--marca)' : undefined} />
          <Metrica rotulo="Expiradas" valor={valor(resumo.expiradas)} />
          <Metrica rotulo="Canceladas" valor={valor(resumo.canceladas)} />
        </div>
        {porPlano.length ? <p className="mudo pequeno">Activas por plano: {porPlano.map(p => `${p.planoNome} ${numero(p.n)}`).join(' · ')}</p> : null}

        <div className="filtros">
          <Texto rotulo="Procurar" valor={filtros.termo} onMudar={mudar('termo')} placeholder="Código do utilizador ou plano" />
          <Seleccao rotulo="Estado" valor={filtros.estado} onMudar={mudar('estado')} opcoes={ESTADOS_SUBSCRICAO} vazio="Todos" />
          <Seleccao rotulo="Plano" valor={filtros.plano} onMudar={mudar('plano')} opcoes={Object.fromEntries(planos)} vazio="Todos" />
          <Seleccao rotulo="Fila" valor={filtros.fila} onMudar={mudar('fila')} opcoes={FILAS_SUBSCRICAO} vazio="Todas" />
        </div>

        {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !lista.length ? (
          <div className="tabela-caixa"><Vazio>{itens.length ? 'Nenhuma subscrição com estes filtros.' : 'Ainda ninguém subscreveu.'}</Vazio></div>
        ) : (
          <div className="tabela-caixa">
            <table>
              <thead><tr><th>Utilizador</th><th>Plano</th><th>Estado</th><th>Fim</th><th /></tr></thead>
              <tbody>
                {lista.map(s => {
                  const e = estadoEfectivo(s, agora);
                  return (
                    <tr key={s.uid}>
                      <td><code>{s.uid}</code></td>
                      <td>{s.planoNome ?? '—'}</td>
                      <td><Selo tom={TOM_SUBSCRICAO[e]}>{ESTADOS_SUBSCRICAO[e]}</Selo>{s.motivoFim ? <span className="mudo pequeno"> {MOTIVO_FIM[s.motivoFim]}</span> : null}</td>
                      <td>{soData(s.fim)}{e === 'ACTIVA' ? <span className="mudo pequeno"> · {numero(diasParaOFim(s, agora))} d</span> : null}</td>
                      <td className="acoes"><button type="button" className="botao pequeno" onClick={() => setAberta(s)}>Abrir</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {itens.length >= LIMITE ? <p className="mudo pequeno">Mostram-se as {LIMITE} subscrições com o fim mais recente.</p> : null}
      </div>
      {aberta ? <Ficha s={aberta} aoFechar={() => setAberta(null)} aoMudar={() => { setAberta(null); recarregar(); }} /> : null}
    </>
  );
}
