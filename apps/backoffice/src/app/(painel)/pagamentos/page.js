'use client';
import { useMemo, useState } from 'react';
import { limit, orderBy, query } from 'firebase/firestore';
import { api } from '@/lib/api';
import { useConsulta } from '@/lib/dados';
import { dataHora, kwanzas, numero } from '@/lib/formatos';
import { ESTADOS_COMPROVATIVO, ESTADOS_PAGAMENTO, ESTADOS_REEMBOLSO, METODOS_PAGAMENTO, ORIGENS_PAGAMENTO, TOM_PAGAMENTO } from '@/lib/constantes';
import {
  FILAS, TEXTO_REVISAO, estadoEfectivo, filtrarPagamentos, lerValorRecebido, podeAprovarComprovativo, podeReconciliar, podeRejeitarReembolso,
  podeReembolsar, precisaDeAccao, resumirPagamentos, telefoneMascarado, valorConfere,
} from '@/lib/pagamentos';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Selo, Seleccao, Texto } from '@/components/Campos';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import Modal from '@/components/Modal';
import { useAviso } from '@/components/Avisos';

const Linha = ({ rotulo, children }) => (children == null || children === '' ? null : (
  <div className="linha-entre" style={{ padding: '4px 0' }}><span className="mudo">{rotulo}</span><span style={{ textAlign: 'right' }}>{children}</span></div>
));

/**
 * Pagamentos (Fase 11): o que os utilizadores pagaram (Multicaixa Express, referência, transferência), por estado. A equipa
 * trabalha aqui três filas: comprovativos de transferência por rever, pagamentos «a rever» (valor diferente, tardios) e pedidos de
 * reembolso. TODA a acção passa por Functions auditadas; o painel só lê.
 */
export default function PaginaPagamentos() {
  const aviso = useAviso();
  const [fila, setFila] = useState('');
  const [estado, setEstado] = useState('');
  const [metodo, setMetodo] = useState('');
  const [origem, setOrigem] = useState('');
  const [termo, setTermo] = useState('');
  const [aberto, setAberto] = useState(null); // id do pagamento aberto no detalhe
  const [accao, setAccao] = useState(null); // { tipo, pagamento }
  const [extra, setExtra] = useState('');
  const r = useConsulta('pagamentos', col => query(col, orderBy('criadoEm', 'desc'), limit(300)));
  const agora = Date.now();
  const visiveis = useMemo(() => filtrarPagamentos(r.itens, { fila, estado, metodo, origem, termo }, agora), [r.itens, fila, estado, metodo, origem, termo]); // eslint-disable-line react-hooks/exhaustive-deps
  const resumo = useMemo(() => resumirPagamentos(r.itens, agora), [r.itens]); // eslint-disable-line react-hooks/exhaustive-deps
  const pagamento = aberto ? r.itens.find(x => x.id === aberto) ?? null : null;

  const iniciar = (tipo, p) => { setExtra(''); setAccao({ tipo, pagamento: p }); };
  const concluida = mensagem => { aviso.ok(mensagem); r.recarregar(); };

  const verComprovativo = async p => {
    try {
      const { url } = await api.comprovativoUrl({ pagamentoId: p.id });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      aviso.erro(e.message);
    }
  };
  const reconciliar = async p => {
    try {
      const res = await api.reconciliarPagamento({ pagamentoId: p.id });
      concluida(res?.estado && res.estado !== 'PENDENTE' ? `Pagamento actualizado: ${ESTADOS_PAGAMENTO[res.estado] ?? res.estado}.` : 'Consultado: o fornecedor ainda não confirmou.');
    } catch (e) {
      aviso.erro(e.message);
    }
  };

  const f = accao?.pagamento;
  return (
    <>
      <Cabecalho titulo="Pagamentos" descricao="Multicaixa Express, referências e transferências. Os 300 mais recentes. Comprovativos, reembolsos e o que o fornecedor confirmou com valor diferente decidem-se aqui (tudo fica na auditoria)." />
      <div className="grelha grelha-4" style={{ marginBottom: 14 }}>
        <button type="button" className="cartao" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setFila(fila === 'COMPROVATIVOS' ? '' : 'COMPROVATIVOS')}>
          <strong style={resumo.comprovativos ? { color: 'var(--marca)' } : undefined}>{numero(resumo.comprovativos)}</strong><div className="mudo pequeno">Comprovativos por rever</div>
        </button>
        <button type="button" className="cartao" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setFila(fila === 'A_REVER' ? '' : 'A_REVER')}>
          <strong style={resumo.aRever ? { color: 'var(--marca)' } : undefined}>{numero(resumo.aRever)}</strong><div className="mudo pequeno">Pagamentos a rever</div>
        </button>
        <button type="button" className="cartao" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setFila(fila === 'REEMBOLSOS' ? '' : 'REEMBOLSOS')}>
          <strong style={resumo.reembolsos ? { color: 'var(--marca)' } : undefined}>{numero(resumo.reembolsos)}</strong><div className="mudo pequeno">Pedidos de reembolso</div>
        </button>
        <div className="cartao"><strong>{kwanzas(resumo.recebido)}</strong><div className="mudo pequeno">Recebido ({numero(resumo.PAGO)} pagos, sem reembolsos)</div></div>
      </div>
      <div className="linha" style={{ gap: 12, marginBottom: 14, alignItems: 'end', flexWrap: 'wrap' }}>
        <Texto rotulo="Procurar" valor={termo} onMudar={setTermo} placeholder="Id, utilizador, referência, operação, título" />
        <Seleccao rotulo="Fila" valor={fila} onMudar={setFila} opcoes={FILAS} vazio="Todos" />
        <Seleccao rotulo="Estado" valor={estado} onMudar={setEstado} opcoes={ESTADOS_PAGAMENTO} vazio="Todos" />
        <Seleccao rotulo="Método" valor={metodo} onMudar={setMetodo} opcoes={METODOS_PAGAMENTO} vazio="Todos" />
        <Seleccao rotulo="Origem" valor={origem} onMudar={setOrigem} opcoes={ORIGENS_PAGAMENTO} vazio="Todas" />
      </div>
      {r.erro ? <ErroLeitura erro={r.erro} aoTentar={r.recarregar} /> : r.carregando ? <Carregando /> : !visiveis.length ? <div className="tabela-caixa"><Vazio>Nenhum pagamento encontrado.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Quando</th><th>O quê</th><th>Utilizador</th><th>Método</th><th className="direita">Valor</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {visiveis.map(p => {
                const e = estadoEfectivo(p, agora);
                return (
                  <tr key={p.id}>
                    <td>{dataHora(p.criadoEm)}</td>
                    <td><strong>{p.titulo}</strong><div className="mudo pequeno">{ORIGENS_PAGAMENTO[p.origem?.tipo] ?? p.origem?.tipo}</div></td>
                    <td className="pequeno"><code>{p.utilizadorId}</code></td>
                    <td>{METODOS_PAGAMENTO[p.metodo] ?? p.metodo}</td>
                    <td className="direita">{kwanzas(p.valor)}</td>
                    <td>
                      <Selo tom={TOM_PAGAMENTO[e]}>{ESTADOS_PAGAMENTO[e] ?? e}</Selo>
                      {p.requerRevisao ? <> <Selo tom="perigo">A rever</Selo></> : null}
                      {p.reembolso ? <> <Selo tom={p.reembolso.estado === 'SOLICITADO' ? 'aviso' : ''}>Reembolso: {ESTADOS_REEMBOLSO[p.reembolso.estado] ?? p.reembolso.estado}</Selo></> : null}
                    </td>
                    <td className="acoes"><button type="button" className={`botao pequeno${precisaDeAccao(p) ? ' primario' : ''}`} onClick={() => setAberto(p.id)}>{precisaDeAccao(p) ? 'Tratar' : 'Ver'}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pagamento ? (
        <Modal titulo={pagamento.titulo} onFechar={() => setAberto(null)} largo
          rodape={(
            <>
              {podeReconciliar(pagamento) ? <button type="button" className="botao" onClick={() => reconciliar(pagamento)}>Perguntar ao fornecedor</button> : null}
              {podeReembolsar(pagamento) ? <button type="button" className="botao perigo" onClick={() => iniciar('reembolsar', pagamento)}>Reembolsar</button> : null}
              <button type="button" className="botao" onClick={() => setAberto(null)}>Fechar</button>
            </>
          )}>
          <div className="pilha-p">
            <section>
              <Linha rotulo="Estado"><Selo tom={TOM_PAGAMENTO[estadoEfectivo(pagamento, agora)]}>{ESTADOS_PAGAMENTO[estadoEfectivo(pagamento, agora)]}</Selo></Linha>
              <Linha rotulo="Valor">{kwanzas(pagamento.valor)} ({pagamento.moeda})</Linha>
              <Linha rotulo="Método">{METODOS_PAGAMENTO[pagamento.metodo] ?? pagamento.metodo}</Linha>
              <Linha rotulo="Origem">{ORIGENS_PAGAMENTO[pagamento.origem?.tipo]} · <code>{pagamento.origem?.id}</code>{pagamento.origem?.tipo === 'EVENTO' ? <> · <a href={`/eventos/?id=${pagamento.origem.id}`}>abrir evento</a></> : null}</Linha>
              <Linha rotulo="Utilizador"><code>{pagamento.utilizadorId}</code></Linha>
              <Linha rotulo="Criado">{dataHora(pagamento.criadoEm)}</Linha>
              <Linha rotulo="Prazo">{dataHora(pagamento.expiraEm)}</Linha>
              {pagamento.pagoEm ? <Linha rotulo="Pago em">{dataHora(pagamento.pagoEm)}{pagamento.tardio ? ' (tardio)' : ''}</Linha> : null}
              {pagamento.motivo ? <Linha rotulo="Motivo">{pagamento.motivo}</Linha> : null}
              <Linha rotulo="Telemóvel Express">{telefoneMascarado(pagamento.telefone)}</Linha>
              {pagamento.referencia ? <Linha rotulo="Referência">{pagamento.referencia.entidade} · {pagamento.referencia.numero}</Linha> : null}
              {pagamento.transferencia ? <Linha rotulo="Descrição da transferência"><code>{pagamento.transferencia.descricao}</code></Linha> : null}
              {pagamento.referenciaFornecedor ? <Linha rotulo={`Fornecedor (${pagamento.fornecedor ?? '—'})`}><code>{pagamento.referenciaFornecedor}</code></Linha> : null}
              <Linha rotulo="Origem aplicada">{pagamento.estado === 'PAGO' ? (pagamento.origemAplicada ? 'Sim' : 'NÃO') : null}</Linha>
            </section>

            {pagamento.requerRevisao ? (
              <section className="nota perigo" role="note">
                <strong>A rever: {TEXTO_REVISAO[pagamento.revisao?.motivo] ?? pagamento.revisao?.motivo}</strong>
                <div className="pequeno">{pagamento.revisao?.detalhe}</div>
                <div style={{ marginTop: 8 }}><button type="button" className="botao pequeno" onClick={() => iniciar('revisto', pagamento)}>Dar por tratado</button></div>
              </section>
            ) : pagamento.revisao?.resolvidoEm ? <p className="mudo pequeno">Tratado por {pagamento.revisao.resolvidoPor?.email ?? '—'} em {dataHora(pagamento.revisao.resolvidoEm)}: {pagamento.revisao.nota}</p> : null}

            {pagamento.comprovativo ? (
              <section className="cartao">
                <div className="linha-entre"><h3>Comprovativo</h3><Selo tom={pagamento.comprovativo.estado === 'EM_ANALISE' ? 'aviso' : pagamento.comprovativo.estado === 'APROVADO' ? 'ok' : 'perigo'}>{ESTADOS_COMPROVATIVO[pagamento.comprovativo.estado]}</Selo></div>
                <Linha rotulo="N.º da operação"><code>{pagamento.comprovativo.numeroOperacao}</code></Linha>
                <Linha rotulo="Ordenante">{pagamento.comprovativo.ordenante}</Linha>
                <Linha rotulo="Enviado">{dataHora(pagamento.comprovativo.enviadoEm)} (envio {pagamento.comprovativo.tentativas} de 3)</Linha>
                {pagamento.comprovativo.revistoPor ? <Linha rotulo="Decidido por">{pagamento.comprovativo.revistoPor.email} · {dataHora(pagamento.comprovativo.revistoEm)}</Linha> : null}
                {pagamento.comprovativo.motivo ? <Linha rotulo="Nota">{pagamento.comprovativo.motivo}</Linha> : null}
                <div className="linha" style={{ gap: 8, marginTop: 8 }}>
                  {pagamento.comprovativo.caminho ? <button type="button" className="botao" onClick={() => verComprovativo(pagamento)}>Abrir comprovativo</button> : <span className="mudo pequeno">Ficheiro removido (conta eliminada).</span>}
                  {podeAprovarComprovativo(pagamento) ? (
                    <>
                      <button type="button" className="botao primario" onClick={() => iniciar('aprovar', pagamento)}>Aprovar</button>
                      <button type="button" className="botao perigo" onClick={() => iniciar('rejeitar', pagamento)}>Rejeitar</button>
                    </>
                  ) : null}
                </div>
                {pagamento.transferencia && podeAprovarComprovativo(pagamento) ? <p className="mudo pequeno">Confere no extracto da conta Deeko: valor {kwanzas(pagamento.valor)} e a descrição <code>{pagamento.transferencia.descricao}</code>.</p> : null}
              </section>
            ) : null}

            {pagamento.reembolso ? (
              <section className="cartao">
                <div className="linha-entre"><h3>Reembolso</h3><Selo tom={pagamento.reembolso.estado === 'SOLICITADO' ? 'aviso' : pagamento.reembolso.estado === 'CONCLUIDO' ? 'ok' : ''}>{ESTADOS_REEMBOLSO[pagamento.reembolso.estado]}</Selo></div>
                <Linha rotulo="Pedido por">{pagamento.reembolso.pedidoPor === 'EQUIPA' ? 'A equipa' : pagamento.reembolso.pedidoPor === 'SISTEMA' ? 'O sistema (automático)' : 'O utilizador'} · {dataHora(pagamento.reembolso.pedidoEm)}</Linha>
                <Linha rotulo="Motivo">{pagamento.reembolso.motivo}</Linha>
                {pagamento.reembolso.motivoDecisao ? <Linha rotulo="Decisão">{pagamento.reembolso.motivoDecisao} · {pagamento.reembolso.revistoPor?.email}</Linha> : null}
                {pagamento.reembolso.referenciaBancaria ? <Linha rotulo="Referência da devolução"><code>{pagamento.reembolso.referenciaBancaria}</code></Linha> : null}
                {podeRejeitarReembolso(pagamento) ? (
                  <div className="linha" style={{ gap: 8, marginTop: 8 }}>
                    <button type="button" className="botao primario" onClick={() => iniciar('reembolsar', pagamento)}>Concluir reembolso</button>
                    <button type="button" className="botao perigo" onClick={() => iniciar('recusar-reembolso', pagamento)}>Recusar pedido</button>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {accao?.tipo === 'aprovar' ? (
        <ConfirmarMotivo titulo="Aprovar comprovativo" rotuloConfirmar="Confirmar pagamento" aoFechar={() => setAccao(null)}
          descricao={`Confirma que recebeste ${kwanzas(f.valor)} na conta Deeko. O pagamento passa a PAGO e a subscrição/o que foi comprado fica activo já.`}
          aoConfirmar={async motivo => {
            if (!valorConfere(extra, f)) throw new Error(`Escreve o valor recebido: tem de ser exactamente ${f.valor} (Kz).`);
            await api.revisarComprovativo({ pagamentoId: f.id, decisao: 'APROVAR', motivo, valorRecebido: lerValorRecebido(extra) });
            concluida('Comprovativo aprovado: pagamento confirmado.');
          }}>
          <Texto rotulo="Valor recebido (Kz)" valor={extra} onMudar={setExtra} inputMode="numeric" obrigatorio ajuda="Para evitar enganos, escreve o valor que viste no extracto." />
        </ConfirmarMotivo>
      ) : null}

      {accao?.tipo === 'rejeitar' ? (
        <ConfirmarMotivo titulo="Rejeitar comprovativo" rotuloConfirmar="Rejeitar" perigo aoFechar={() => setAccao(null)}
          descricao="O utilizador é avisado e pode enviar outro comprovativo (até 3). O motivo é mostrado a ele: escreve-o de forma clara."
          aoConfirmar={async motivo => { await api.revisarComprovativo({ pagamentoId: f.id, decisao: 'REJEITAR', motivo }); concluida('Comprovativo rejeitado.'); }} />
      ) : null}

      {accao?.tipo === 'reembolsar' ? (
        <ConfirmarMotivo titulo={`Reembolsar ${kwanzas(f.valor)}`} rotuloConfirmar="Concluir reembolso" perigo aoFechar={() => setAccao(null)}
          descricao="Faz PRIMEIRO a devolução por transferência bancária e regista aqui a referência. O reembolso é total e desfaz o que o pagamento deu (subscrição: tira os dias; evento: a pessoa sai e a vaga fica livre). Não se pode desfazer."
          aoConfirmar={async motivo => {
            if (extra.trim().length < 4) throw new Error('Indica a referência da transferência de devolução (mínimo 4 caracteres).');
            await api.decidirReembolso({ pagamentoId: f.id, decisao: 'CONCLUIR', motivo, referenciaBancaria: extra.trim() });
            concluida('Reembolso registado.');
          }}>
          <Texto rotulo="Referência da transferência de devolução" valor={extra} onMudar={setExtra} obrigatorio />
        </ConfirmarMotivo>
      ) : null}

      {accao?.tipo === 'recusar-reembolso' ? (
        <ConfirmarMotivo titulo="Recusar pedido de reembolso" rotuloConfirmar="Recusar pedido" perigo aoFechar={() => setAccao(null)}
          descricao="O utilizador é avisado com o motivo que escreveres."
          aoConfirmar={async motivo => { await api.decidirReembolso({ pagamentoId: f.id, decisao: 'REJEITAR', motivo }); concluida('Pedido de reembolso recusado.'); }} />
      ) : null}

      {accao?.tipo === 'revisto' ? (
        <ConfirmarMotivo titulo="Dar por tratado" rotuloConfirmar="Dar por tratado" aoFechar={() => setAccao(null)}
          descricao="Escreve o que fizeste (ex.: «Reembolsado por transferência», «Falei com o cliente: o valor está certo»)."
          aoConfirmar={async nota => { await api.marcarPagamentoRevisto({ pagamentoId: f.id, nota }); concluida('Pagamento dado por tratado.'); }} />
      ) : null}
    </>
  );
}
