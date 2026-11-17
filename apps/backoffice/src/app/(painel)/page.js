'use client';
import Link from 'next/link';
import { limit, orderBy, query, where } from 'firebase/firestore';
import { useAuth } from '@/lib/auth';
import { useColeccao, useConsulta, useConsultaGrupo } from '@/lib/dados';
import { ACCOES } from '@/lib/constantes';
import { dataHora, numero } from '@/lib/formatos';
import { situacaoPeriodo } from '@/lib/entidades';
import { expiradoPorPrazo } from '@/lib/fezada';
import { precisaDeAccao, resumirPagamentos } from '@/lib/pagamentos';
import { resumirSubscricoes } from '@/lib/subscricoes';
import { Cabecalho } from '@/components/Estado';
import { Selo } from '@/components/Campos';

function Metrica({ valor, rotulo, href, tom }) {
  const corpo = (<div className="cartao metrica"><span className="valor" style={tom ? { color: tom } : undefined}>{valor ?? '…'}</span><span className="rotulo">{rotulo}</span></div>);
  return href ? <Link href={href} style={{ textDecoration: 'none', color: 'inherit' }}>{corpo}</Link> : corpo;
}

const Contagem = ({ itens, carregando, erro, filtro }) => (carregando ? null : erro ? '—' : numero(itens.filter(filtro).length));

function BlocoCatalogo({ papeis }) {
  const verDesafios = papeis.admin;
  const verCatalogo = papeis.admin || papeis.parceiros;
  const desafios = useColeccao('desafios', { activo: !!verDesafios });
  const parceiros = useColeccao('parceiros', { activo: !!verCatalogo });
  const recompensas = useColeccao('recompensas', { activo: !!verCatalogo });
  const naApp = d => d.estado === 'ACTIVO' && situacaoPeriodo(d)?.tom !== 'aviso';
  return (
    <div className="grelha grelha-4">
      {verDesafios ? <Metrica href="/desafios/" rotulo="Desafios na app" valor={Contagem({ ...desafios, filtro: naApp })} /> : null}
      {verCatalogo ? <Metrica href="/parceiros/" rotulo="Parceiros activos" valor={Contagem({ ...parceiros, filtro: p => p.estado === 'ACTIVO' })} /> : null}
      {verCatalogo ? <Metrica href="/recompensas/" rotulo="Recompensas na Loja" valor={Contagem({ ...recompensas, filtro: r => r.estado === 'ACTIVO' })} /> : null}
      {verCatalogo ? <Metrica href="/recompensas/" rotulo="Rascunhos de recompensas" valor={Contagem({ ...recompensas, filtro: r => r.estado === 'RASCUNHO' })} /> : null}
    </div>
  );
}

function BlocoModeracao() {
  const { itens, carregando, erro } = useConsulta('actividades', col => query(col, where('estadoValidacao', '==', 'SINALIZADA'), orderBy('criadoEm', 'desc'), limit(100)));
  const n = itens.filter(a => !a.revisaoAdmin && a.eliminada !== true).length;
  return <Metrica href="/sinalizadas/" rotulo="Actividades por rever" valor={carregando ? null : erro ? '—' : numero(n)} tom={n > 0 ? 'var(--marca)' : undefined} />;
}

function BlocoDenuncias() {
  const { itens, carregando, erro } = useConsulta('denuncias', col => query(col, where('estado', '==', 'PENDENTE'), orderBy('criadoEm', 'desc'), limit(100)));
  const alvos = new Set(itens.map(d => `${d.alvoTipo}:${d.alvoId}`)).size;
  return <Metrica href="/moderacao/" rotulo="Denúncias por decidir" valor={carregando ? null : erro ? '—' : numero(alvos)} tom={alvos > 0 ? 'var(--marca)' : undefined} />;
}

/** Fezada (Fase 10): resgates por usar e as recompensas esgotadas (que a Loja da app já esconde dos botões de trocar). */
function BlocoFezada() {
  const resgates = useConsulta('resgates', col => query(col, where('estado', '==', 'ACTIVO'), limit(300)));
  const recompensas = useColeccao('recompensas');
  const agora = Date.now();
  const porUsar = resgates.itens.filter(r => !expiradoPorPrazo(r, agora)).length;
  const esgotadas = recompensas.itens.filter(r => r.estado === 'ACTIVO' && r.stock === 0).length;
  return (
    <>
      <Metrica href="/resgates/" rotulo="Resgates por usar" valor={resgates.carregando ? null : resgates.erro ? '—' : numero(porUsar)} />
      <Metrica href="/recompensas/" rotulo="Recompensas esgotadas" valor={recompensas.carregando ? null : recompensas.erro ? '—' : numero(esgotadas)} tom={esgotadas > 0 ? 'var(--marca)' : undefined} />
    </>
  );
}

/** Pagamentos (Fase 11): o que espera uma decisão (comprovativos, valores a rever, pedidos de reembolso). */
function BlocoPagamentos() {
  const { itens, carregando, erro } = useConsulta('pagamentos', col => query(col, orderBy('criadoEm', 'desc'), limit(300)));
  const r = resumirPagamentos(itens);
  const porTratar = itens.filter(precisaDeAccao).length;
  const valor = n => (carregando ? null : erro ? '—' : numero(n));
  return (
    <>
      <Metrica href="/pagamentos/" rotulo="Comprovativos por rever" valor={valor(r.comprovativos)} tom={r.comprovativos > 0 ? 'var(--marca)' : undefined} />
      <Metrica href="/pagamentos/" rotulo="Pagamentos por tratar" valor={valor(porTratar)} tom={porTratar > 0 ? 'var(--marca)' : undefined} />
    </>
  );
}

/** Subscrições (Fase 12): quem tem a subscrição activa (sem anúncios) e quem está para acabar (lembrete já enviado pelo servidor). */
function BlocoSubscricoes() {
  const { itens, carregando, erro } = useConsultaGrupo('subscricao', col => query(col, orderBy('fim', 'desc'), limit(500)));
  const r = resumirSubscricoes(itens);
  const valor = n => (carregando ? null : erro ? '—' : numero(n));
  return (
    <>
      <Metrica href="/subscricoes/" rotulo="Subscritores activos" valor={valor(r.activas)} />
      <Metrica href="/subscricoes/" rotulo="Subscrições a acabar (7 dias)" valor={valor(r.aAcabar)} tom={r.aAcabar > 0 ? 'var(--marca)' : undefined} />
    </>
  );
}

function BlocoAuditoria() {
  const { itens, carregando, erro } = useConsulta('auditoria', col => query(col, orderBy('quando', 'desc'), limit(8)));
  return (
    <section className="cartao">
      <div className="linha-entre"><h2>Últimas alterações</h2><Link href="/auditoria/">Ver tudo</Link></div>
      {erro ? <p className="mudo">{erro}</p> : carregando ? <p className="mudo">A carregar…</p> : !itens.length ? <p className="mudo">Ainda sem registos.</p> : (
        <table><tbody>
          {itens.map(e => (
            <tr key={e.id}>
              <td className="pequeno">{dataHora(e.quando)}</td>
              <td>{ACCOES[e.accao] ?? e.accao}{e.resultado !== 'CONCLUIDO' ? <> <Selo tom={e.resultado === 'FALHOU' ? 'perigo' : 'aviso'}>{e.resultado}</Selo></> : null}</td>
              <td className="pequeno mudo">{e.atorEmail ?? e.atorUid}</td>
            </tr>
          ))}
        </tbody></table>
      )}
    </section>
  );
}

export default function Painel() {
  const { eu } = useAuth();
  const p = eu.papeis;
  return (
    <>
      <Cabecalho titulo="Painel" descricao={`Olá, ${eu.email}. O que for activado aqui aparece na app deste ambiente.`} />
      <div className="pilha">
        <BlocoCatalogo papeis={p} />
        {p.admin || p.moderador ? <div className="grelha grelha-4"><BlocoModeracao /><BlocoDenuncias /></div> : null}
        {p.admin || p.parceiros ? <div className="grelha grelha-4"><BlocoFezada />{p.admin ? <BlocoPagamentos /> : null}</div> : null}
        {p.admin ? <div className="grelha grelha-4"><BlocoSubscricoes /></div> : null}
        <div className="grelha grelha-2">
          <section className="cartao">
            <h2>Atalhos</h2>
            <div className="pilha-p">
              {p.admin ? <Link href="/desafios/">Criar um desafio</Link> : null}
              {p.admin || p.parceiros ? <Link href="/recompensas/">Criar uma recompensa</Link> : null}
              {p.admin || p.parceiros ? <Link href="/balcao/">Validar um resgate no balcão</Link> : null}
              {p.admin ? <Link href="/regras/">Ajustar as regras de pontos</Link> : null}
              {p.admin ? <Link href="/planos/">Rever preços dos planos</Link> : null}
              {p.admin ? <Link href="/pagamentos/">Rever comprovativos e reembolsos</Link> : null}
              {p.admin ? <Link href="/subscricoes/">Ver subscrições</Link> : null}
              {p.admin ? <Link href="/publicidade/">Gerir a faixa de publicidade</Link> : null}
              {p.admin || p.moderador ? <Link href="/sinalizadas/">Rever actividades sinalizadas</Link> : null}
              {p.admin || p.moderador ? <Link href="/moderacao/">Rever denúncias</Link> : null}
            </div>
          </section>
          {p.admin ? <BlocoAuditoria /> : null}
        </div>
      </div>
    </>
  );
}
