'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { collection, doc, getCountFromServer, getDoc, limit, orderBy, query, where } from 'firebase/firestore';
import { api } from '@/lib/api';
import { firebase } from '@/lib/firebase';
import { useConsulta } from '@/lib/dados';
import { dataHora, kwanzas, numero } from '@/lib/formatos';
import { ESTADOS_REPASSE, TIPOS_ACTIVIDADE } from '@/lib/constantes';
import { cancelamentoPorTratar, eventoPago, podeConcluirReembolsosEmLote, resumirPagamentosDoEvento, textoBloqueios } from '@/lib/eventosPagos';
import { ROTULO_FASE_EVENTO, contadorCoerente, faseDoEvento, filtrarEventos, ocupacaoDoEvento, podeCancelarEvento } from '@/lib/comunidade';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Selo, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

/**
 * Dinheiro de um evento PAGO (só para a equipa): financeiro do evento, pagamentos por estado, reembolsos e repasse.
 * Se o evento foi cancelado, é aqui que se concluem os reembolsos em lote (a devolução em si é uma transferência bancária manual).
 */
function Dinheiro({ evento, aoConcluir }) {
  const aviso = useAviso();
  const pagamentos = useConsulta('pagamentos', col => query(col, where('origem.id', '==', evento.id), orderBy('criadoEm', 'desc'), limit(300)), [evento.id]);
  const [dinheiro, setDinheiro] = useState({ carregando: true, financeiro: null, repasse: null });
  const [accao, setAccao] = useState(null); // 'reembolsos' | 'reprocessar'
  const [referencia, setReferencia] = useState('');
  const resumo = useMemo(() => resumirPagamentosDoEvento(pagamentos.itens), [pagamentos.itens]);

  useEffect(() => {
    let cancelado = false;
    const ler = async caminho => { try { const s = await getDoc(doc(firebase().bd, ...caminho)); return s.exists() ? s.data() : null; } catch { return null; } };
    Promise.all([ler(['eventos', evento.id, 'segredos', 'financeiro']), ler(['repasses', evento.id])])
      .then(([financeiro, repasse]) => { if (!cancelado) setDinheiro({ carregando: false, financeiro, repasse }); });
    return () => { cancelado = true; };
  }, [evento.id]);

  const { financeiro: f, repasse: r } = dinheiro;
  const cancelado = evento.estado === 'CANCELADO';
  const concluir = () => { pagamentos.recarregar(); aoConcluir(); };

  return (
    <section className="cartao pilha-p">
      <div className="linha-entre"><h3>Dinheiro</h3>{r ? <Selo tom={r.estado === 'LIQUIDADO' ? 'ok' : 'aviso'}>Repasse {ESTADOS_REPASSE[r.estado]?.toLowerCase()}</Selo> : null}</div>
      {dinheiro.carregando || pagamentos.carregando ? <Carregando /> : pagamentos.erro ? <ErroLeitura erro={pagamentos.erro} aoTentar={pagamentos.recarregar} /> : (
        <>
          <table className="dif">
            <tbody>
              <tr><th>Preço</th><td>{kwanzas(evento.preco)}</td></tr>
              <tr><th>Pagamentos</th><td>{numero(resumo.pagos)} pagos · {numero(resumo.porPagar)} por pagar (vaga reservada) · {numero(resumo.expirados)} expirados{resumo.outros ? ` · ${numero(resumo.outros)} recusados/cancelados` : ''}</td></tr>
              <tr><th>Arrecadado</th><td>{f ? `${kwanzas(f.bruto)} (comissão ${kwanzas(f.comissao)} · organizador ${kwanzas(f.liquido)})` : '—'}</td></tr>
              <tr><th>Reembolsos</th><td>{resumo.reembolsosPedidos ? <Selo tom="aviso">{numero(resumo.reembolsosPedidos)} por devolver ({kwanzas(resumo.valorPorDevolver)})</Selo> : 'Nenhum por devolver'}{resumo.reembolsosConcluidos ? ` · ${numero(resumo.reembolsosConcluidos)} devolvidos (${kwanzas(resumo.valorDevolvido)})` : ''}</td></tr>
              {resumo.aRever ? <tr><th>A rever</th><td><Link href="/pagamentos/">{numero(resumo.aRever)} pagamento(s) a rever</Link></td></tr> : null}
              {r ? <tr><th>Repasse</th><td>{kwanzas(r.liquido)} {r.estado === 'LIQUIDADO' ? `· liquidado em ${dataHora(r.liquidadoEm)}` : '· por liquidar'} · <Link href="/eventos-pagos/">abrir repasses</Link></td></tr> : null}
              {!r && !cancelado ? <tr><th>Repasse</th><td>{evento.repassePendente ? `A partir de ${dataHora(evento.repasseApos)}` : '—'}{textoBloqueios(evento) ? <> · <Selo tom="aviso">{textoBloqueios(evento)}</Selo></> : null}</td></tr> : null}
            </tbody>
          </table>
          {cancelado ? (
            <div className="pilha-p">
              {cancelamentoPorTratar(evento) ? <div className="nota aviso">O sistema ainda está a cancelar referências e a pedir reembolsos deste evento (repete sozinho a cada 30 minutos).</div> : null}
              <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
                {podeConcluirReembolsosEmLote(resumo) ? <button type="button" className="botao primario" onClick={() => { setReferencia(''); setAccao('reembolsos'); }}>Concluir {numero(resumo.reembolsosPedidos)} reembolsos</button> : null}
                <button type="button" className="botao" onClick={() => setAccao('reprocessar')}>Reprocessar cancelamento</button>
              </div>
              <div className="nota">Cancelar um evento pago cancela as referências por pagar e pede o reembolso de TODOS os pagamentos. Faz primeiro as devoluções por transferência bancária e depois regista-as aqui (podes usar uma referência de lote). Não há repasse de eventos cancelados.</div>
            </div>
          ) : null}
        </>
      )}
      {accao === 'reembolsos' ? (
        <ConfirmarMotivo titulo={`Concluir ${resumo.reembolsosPedidos} reembolsos`} rotuloConfirmar="Concluir reembolsos" perigo aoFechar={() => setAccao(null)}
          descricao={`Confirma que já devolveste ${kwanzas(resumo.valorPorDevolver)} a quem pagou. Cada pessoa sai do evento e é avisada. Não se pode desfazer.`}
          aoConfirmar={async motivo => {
            if (referencia.trim().length < 4) throw new Error('Indica a referência da devolução (mínimo 4 caracteres).');
            const res = await api.concluirReembolsosEvento({ eventoId: evento.id, referenciaBancaria: referencia.trim(), motivo });
            if (res.falhas) aviso.erro(`${res.concluidos} concluídos, ${res.falhas} falharam: tenta de novo.`); else if (res.restantes) aviso.ok(`${res.concluidos} concluídos; faltam ${res.restantes}: repete a acção.`); else aviso.ok(`${res.concluidos} reembolsos concluídos.`);
            concluir();
          }}>
          <Texto rotulo="Referência da devolução (ou do lote)" valor={referencia} onMudar={setReferencia} obrigatorio />
        </ConfirmarMotivo>
      ) : null}
      {accao === 'reprocessar' ? (
        <ConfirmarMotivo titulo="Reprocessar cancelamento" rotuloConfirmar="Reprocessar" aoFechar={() => setAccao(null)}
          descricao="Volta a cancelar as referências por pagar e a pedir o reembolso dos pagamentos que ainda não o têm. É seguro repetir: não duplica pedidos."
          aoConfirmar={async () => {
            const res = await api.reprocessarCancelamentoEvento({ eventoId: evento.id });
            aviso.ok(`Feito: ${res.canceladas ?? 0} referências canceladas, ${res.reembolsosPedidos ?? 0} reembolsos pedidos.`);
            concluir();
          }} />
      ) : null}
    </section>
  );
}

const FILTROS = [{ chave: 'TODOS', rotulo: 'Todos' }, ...Object.entries(ROTULO_FASE_EVENTO).filter(([c]) => c !== 'ACTIVO').map(([chave, rotulo]) => ({ chave, rotulo }))];
const tomDaFase = f => (f === 'CANCELADO' ? 'perigo' : f === 'TERMINADO' ? '' : 'ok');

/** Conferência dos contadores com os documentos de inscrição (só leitura). */
function useContagens(eventoId) {
  const [c, setC] = useState({ carregando: true, inscritos: null, pendentes: null, presentes: null, erro: null });
  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const col = collection(firebase().bd, 'eventos', eventoId, 'inscritos');
        const [t, p, pr] = await Promise.all([
          getCountFromServer(col),
          getCountFromServer(query(col, where('estado', '==', 'PENDENTE'))),
          getCountFromServer(query(col, where('presente', '==', true))),
        ]);
        if (!cancelado) setC({ carregando: false, inscritos: t.data().count, pendentes: p.data().count, presentes: pr.data().count, erro: null });
      } catch (e) {
        if (!cancelado) setC(s => ({ ...s, carregando: false, erro: e?.message ?? 'Erro a carregar.' }));
      }
    })();
    return () => { cancelado = true; };
  }, [eventoId]);
  return c;
}

function Detalhe({ evento, aoFechar, aoConcluir }) {
  const aviso = useAviso();
  const c = useContagens(evento.id);
  const [aCancelar, setACancelar] = useState(false);
  const fase = faseDoEvento(evento);
  const bate = c.inscritos != null && contadorCoerente(evento.numInscritos, c.inscritos)
    && contadorCoerente(evento.numPendentes ?? 0, c.pendentes) && contadorCoerente(evento.numPresentes ?? 0, c.presentes);

  return (
    <Modal titulo={evento.titulo ?? 'Evento'} onFechar={aoFechar} largo
      rodape={(
        <>
          <button type="button" className="botao" onClick={aoFechar}>Fechar</button>
          {podeCancelarEvento(evento) ? <button type="button" className="botao perigo" onClick={() => setACancelar(true)}>Cancelar evento</button> : null}
        </>
      )}>
      <div className="pilha-p">
        <div className="linha" style={{ flexWrap: 'wrap', gap: 8 }}>
          <Selo tom={tomDaFase(fase)}>{ROTULO_FASE_EVENTO[fase]}</Selo>
          <Selo>{TIPOS_ACTIVIDADE[evento.tipo] ?? evento.tipo}</Selo>
          <Selo tom="ok">{eventoPago(evento) ? kwanzas(evento.preco) : 'Gratuito'}</Selo>
          {evento.visibilidade === 'KAMONES' ? <Selo tom="aviso">Só Kamones</Selo> : null}
          {evento.aprovacao ? <Selo>Com aprovação</Selo> : null}
        </div>
        <table className="dif">
          <tbody>
            <tr><th>Quando</th><td>{dataHora(evento.data)}{evento.fim ? ` → ${dataHora(evento.fim)}` : ''}</td></tr>
            <tr><th>Local</th><td>{evento.local}{evento.latitude != null ? ` · GPS ${evento.latitude}, ${evento.longitude}` : ' · sem ponto GPS (check-in só por código)'}</td></tr>
            <tr><th>Organizador</th><td>{evento.organizadorNome ?? '—'} {evento.organizadorId ? <Link href={`/utilizadores/?uid=${evento.organizadorId}`}>ver ficha</Link> : null}</td></tr>
            {evento.matangaId ? <tr><th>Matanga</th><td><Link href={`/matangas/?id=${evento.matangaId}`}>{evento.matangaNome ?? evento.matangaId}</Link></td></tr> : null}
            <tr><th>Vagas</th><td>{ocupacaoDoEvento(evento)}</td></tr>
            <tr><th>Pendentes / presentes</th><td>{numero(evento.numPendentes ?? 0)} / {numero(evento.numPresentes ?? 0)}</td></tr>
            <tr><th>Conferência</th><td>
              {c.carregando ? 'A contar…' : c.erro ? <span className="nota perigo">{c.erro}</span> : (
                <>
                  {numero(c.inscritos)} inscrições · {numero(c.pendentes)} pendentes · {numero(c.presentes)} presentes{' '}
                  <Selo tom={bate ? 'ok' : 'aviso'}>{bate ? 'contadores certos' : 'contadores diferentes'}</Selo>
                </>
              )}
            </td></tr>
            {evento.estado === 'CANCELADO' ? <tr><th>Cancelamento</th><td>{dataHora(evento.canceladoEm)}{evento.motivoCancelamento ? ` — “${evento.motivoCancelamento}”` : ''}</td></tr> : null}
          </tbody>
        </table>
        {eventoPago(evento) ? <Dinheiro evento={evento} aoConcluir={aoConcluir} /> : null}
        {evento.descricao ? <div style={{ whiteSpace: 'pre-wrap' }}>{evento.descricao}</div> : null}
        <div className="nota">Cancelar avisa todos os inscritos (notificação) e fica na auditoria com o motivo. Num evento pago, também cancela as referências por pagar e pede o reembolso de tudo o que foi pago. Os pontos já creditados por presença não são retirados: usa «Ajustar pontos» na ficha do utilizador se for caso disso.</div>
      </div>
      {aCancelar ? (
        <ConfirmarMotivo titulo={`Cancelar «${evento.titulo}»`} rotuloConfirmar="Cancelar evento" perigo aoFechar={() => setACancelar(false)}
          aoConfirmar={async motivo => {
            await api.cancelarEvento({ eventoId: evento.id, motivo });
            aviso.ok('Evento cancelado. Os inscritos vão ser avisados.');
            aoConcluir();
            aoFechar();
          }} />
      ) : null}
    </Modal>
  );
}

/**
 * Eventos (Fase 9 gratuitos; Fase 13 pagos): os mais recentes primeiro, com filtro por fase e pesquisa, contadores de vagas e a
 * conferência com as inscrições. Cancelar um evento passa pela Function `adminCancelarEvento` (motivo + auditoria).
 */
export default function PaginaEventos() {
  const parametros = useSearchParams();
  const idPedido = parametros?.get('id') ?? null;
  const { itens, carregando, erro, recarregar } = useConsulta('eventos', col => query(col, orderBy('data', 'desc'), limit(300)), []);
  const [fase, setFase] = useState('TODOS');
  const [termo, setTermo] = useState('');
  const [aberto, setAberto] = useState(null);
  const lista = useMemo(() => filtrarEventos(itens, { fase, termo }), [itens, fase, termo]);

  useEffect(() => {
    if (!idPedido) return;
    getDoc(doc(firebase().bd, 'eventos', idPedido)).then(s => { if (s.exists()) setAberto({ id: s.id, ...s.data() }); }).catch(() => {});
  }, [idPedido]);

  return (
    <>
      <Cabecalho titulo="Eventos" descricao="Eventos da comunidade, gratuitos e pagos. Cancela um evento se for preciso: os inscritos são avisados e, nos pagos, os pagamentos são reembolsados.">
        <button type="button" className="botao" onClick={recarregar}>Actualizar</button>
      </Cabecalho>
      <div className="filtros">
        {FILTROS.map(f => <button key={f.chave} type="button" className={`botao${fase === f.chave ? ' primario' : ''}`} onClick={() => setFase(f.chave)}>{f.rotulo}</button>)}
        <Texto rotulo="" valor={termo} onMudar={setTermo} placeholder="Procurar por título, local ou organizador" aria-label="Procurar evento" />
      </div>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !lista.length ? (
        <div className="tabela-caixa"><Vazio>Nenhum evento com este filtro.</Vazio></div>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Evento</th><th>Quando</th><th>Organizador</th><th className="direita">Preço</th><th className="direita">Vagas</th><th className="direita">Presentes</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {lista.map(e => {
                const f = faseDoEvento(e);
                return (
                  <tr key={e.id}>
                    <td><strong>{e.titulo}</strong><div className="mudo pequeno">{e.local}{e.matangaNome ? ` · ${e.matangaNome}` : ''}</div></td>
                    <td className="pequeno">{dataHora(e.data)}</td>
                    <td className="pequeno">{e.organizadorNome ?? '—'}</td>
                    <td className="direita">{eventoPago(e) ? kwanzas(e.preco) : 'Grátis'}</td>
                    <td className="direita">{ocupacaoDoEvento(e)}</td>
                    <td className="direita">{numero(e.numPresentes ?? 0)}</td>
                    <td><Selo tom={tomDaFase(f)}>{ROTULO_FASE_EVENTO[f]}</Selo></td>
                    <td className="acoes"><button type="button" className="botao pequeno" onClick={() => setAberto(e)}>Abrir</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {aberto ? <Detalhe evento={aberto} aoFechar={() => setAberto(null)} aoConcluir={recarregar} /> : null}
    </>
  );
}
