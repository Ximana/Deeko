'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { doc, getDoc, limit, query, where } from 'firebase/firestore';
import { firebase } from '@/lib/firebase';
import { api } from '@/lib/api';
import { useColeccao, useConsulta } from '@/lib/dados';
import { dataHora, kwanzas, numero } from '@/lib/formatos';
import { ESTADOS_REPASSE, TOM_REPASSE } from '@/lib/constantes';
import {
  COMISSAO_MAX, COMISSAO_OMISSAO, ROTULO_REVISAO, filtrarRepasses, ibanEmGrupos, ibanMascarado, lerComissao, organizadorParaDados, organizadorParaForm,
  podeLiquidar, podeRecalcular, precisaRevisao, resumirRepasses, simularComissao, textoBloqueios, validarOrganizador,
} from '@/lib/eventosPagos';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Selo, Seleccao, Texto } from '@/components/Campos';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import Modal from '@/components/Modal';
import { useAviso } from '@/components/Avisos';

const SEPARADORES = [{ id: 'repasses', rotulo: 'Repasses' }, { id: 'organizadores', rotulo: 'Organizadores' }, { id: 'condicoes', rotulo: 'Comissão' }];
const estadoDoRepasse = r => (precisaRevisao(r) ? 'A_REVER' : r.estado);
const Linha = ({ rotulo, children }) => (children == null || children === '' ? null : (
  <div className="linha-entre" style={{ padding: '4px 0' }}><span className="mudo">{rotulo}</span><span style={{ textAlign: 'right' }}>{children}</span></div>
));

/**
 * Eventos pagos (Fase 13): repasses aos organizadores, organizadores aprovados e comissão da plataforma. Só administradores.
 * O painel só LÊ o Firestore; toda a acção passa por Functions auditadas. O dinheiro NUNCA se move daqui: o repasse é uma
 * transferência bancária que a equipa faz e cuja referência regista.
 */
export default function PaginaEventosPagos() {
  const [separador, setSeparador] = useState('repasses');
  return (
    <>
      <Cabecalho titulo="Eventos pagos" descricao="Repasses aos organizadores, organizadores aprovados e comissão da plataforma. A plataforma cobra, fica com a comissão e transfere o restante 3 dias depois do evento. Tudo fica na auditoria." />
      <div className="filtros" role="tablist" style={{ marginBottom: 14 }}>
        {SEPARADORES.map(s => (
          <button key={s.id} type="button" role="tab" aria-selected={separador === s.id} className={`botao${separador === s.id ? ' primario' : ''}`} onClick={() => setSeparador(s.id)}>{s.rotulo}</button>
        ))}
      </div>
      {separador === 'repasses' ? <Repasses /> : null}
      {separador === 'organizadores' ? <Organizadores /> : null}
      {separador === 'condicoes' ? <Condicoes /> : null}
    </>
  );
}

// ================================================================================ repasses
function Repasses() {
  const aviso = useAviso();
  const r = useColeccao('repasses', { ordenarPor: 'criadoEm', sentido: 'desc', max: 300 });
  const organizadores = useColeccao('organizadores', { max: 500 });
  const espera = useConsulta('eventos', col => query(col, where('repassePendente', '==', true), limit(100)), []);
  const [estado, setEstado] = useState('');
  const [termo, setTermo] = useState('');
  const [aberto, setAberto] = useState(null);
  const [accao, setAccao] = useState(null); // { tipo: 'liquidar' | 'recalcular', repasse }
  const [referencia, setReferencia] = useState('');

  const lista = useMemo(() => filtrarRepasses(r.itens.map(x => ({ ...x, estado: x.estado })), { estado, termo }), [r.itens, estado, termo]);
  const resumo = useMemo(() => resumirRepasses(r.itens), [r.itens]);
  const repasse = aberto ? r.itens.find(x => x.id === aberto) ?? null : null;
  const organizador = repasse ? organizadores.itens.find(o => o.id === repasse.organizadorId) ?? null : null;
  const concluida = msg => { aviso.ok(msg); r.recarregar(); setAberto(null); };
  const iniciar = (tipo, rep) => { setReferencia(''); setAccao({ tipo, repasse: rep }); };

  return (
    <>
      <div className="grelha grelha-4" style={{ marginBottom: 14 }}>
        <button type="button" className="cartao" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setEstado(estado === 'POR_LIQUIDAR' ? '' : 'POR_LIQUIDAR')}>
          <strong style={resumo.porLiquidar ? { color: 'var(--marca)' } : undefined}>{kwanzas(resumo.valorPorLiquidar)}</strong>
          <div className="mudo pequeno">{numero(resumo.porLiquidar)} repasses por liquidar</div>
        </button>
        <button type="button" className="cartao" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setEstado(estado === 'A_REVER' ? '' : 'A_REVER')}>
          <strong style={resumo.aRever ? { color: 'var(--marca)' } : undefined}>{numero(resumo.aRever)}</strong><div className="mudo pequeno">A rever (reembolso posterior)</div>
        </button>
        <div className="cartao"><strong>{kwanzas(resumo.valorLiquidado)}</strong><div className="mudo pequeno">{numero(resumo.liquidados)} repasses liquidados</div></div>
        <div className="cartao"><strong>{kwanzas(resumo.comissaoTotal)}</strong><div className="mudo pequeno">Comissão da plataforma (repasses calculados)</div></div>
      </div>

      <div className="linha" style={{ gap: 12, marginBottom: 14, alignItems: 'end', flexWrap: 'wrap' }}>
        <Texto rotulo="Procurar" valor={termo} onMudar={setTermo} placeholder="Evento ou organizador" />
        <Seleccao rotulo="Estado" valor={estado} onMudar={setEstado} opcoes={ESTADOS_REPASSE} vazio="Todos" />
        <button type="button" className="botao" onClick={() => { r.recarregar(); espera.recarregar(); }}>Actualizar</button>
      </div>

      {r.erro ? <ErroLeitura erro={r.erro} aoTentar={r.recarregar} /> : r.carregando ? <Carregando /> : !lista.length ? <div className="tabela-caixa"><Vazio>Nenhum repasse com este filtro. Os repasses geram-se sozinhos 3 dias depois do fim de cada evento pago.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Evento</th><th>Organizador</th><th className="direita">Inscrições</th><th className="direita">Arrecadado</th><th className="direita">Comissão</th><th className="direita">A transferir</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {lista.map(x => {
                const e = estadoDoRepasse(x);
                return (
                  <tr key={x.id} className="clicavel" onClick={() => setAberto(x.id)}>
                    <td><strong>{x.eventoTitulo ?? x.eventoId}</strong></td>
                    <td className="pequeno">{x.organizadorNome ?? x.organizadorId}</td>
                    <td className="direita">{numero(x.numPagamentos)}</td>
                    <td className="direita">{kwanzas(x.bruto)}</td>
                    <td className="direita">{kwanzas(x.comissao)}</td>
                    <td className="direita"><strong>{kwanzas(x.liquido)}</strong></td>
                    <td><Selo tom={TOM_REPASSE[e]}>{ESTADOS_REPASSE[e]}</Selo></td>
                    <td className="acoes"><button type="button" className="botao pequeno">Abrir</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h3 style={{ marginTop: 24 }}>À espera de repasse</h3>
      <p className="mudo pequeno">Eventos pagos que ainda não geraram repasse: o cálculo corre todos os dias, 3 dias depois do fim. Fica bloqueado enquanto houver reembolsos ou pagamentos por decidir.</p>
      {espera.erro ? <ErroLeitura erro={espera.erro} aoTentar={espera.recarregar} /> : espera.carregando ? <Carregando /> : !espera.itens.length ? <div className="tabela-caixa"><Vazio>Nenhum evento à espera.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Evento</th><th>Organizador</th><th>Repasse a partir de</th><th>Bloqueio</th><th /></tr></thead>
            <tbody>
              {espera.itens.filter(e => e.estado === 'ACTIVO').map(e => (
                <tr key={e.id}>
                  <td><strong>{e.titulo}</strong></td>
                  <td className="pequeno">{e.organizadorNome ?? '—'}</td>
                  <td className="pequeno">{dataHora(e.repasseApos)}</td>
                  <td className="pequeno">{textoBloqueios(e) ? <Selo tom="aviso">{textoBloqueios(e)}</Selo> : '—'}</td>
                  <td className="acoes"><Link className="botao pequeno" href={`/eventos/?id=${e.id}`}>Abrir evento</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {repasse ? (
        <Modal titulo={`Repasse · ${repasse.eventoTitulo ?? repasse.eventoId}`} onFechar={() => setAberto(null)} largo
          rodape={(
            <>
              <button type="button" className="botao" onClick={() => setAberto(null)}>Fechar</button>
              {podeRecalcular(repasse) ? <button type="button" className="botao" onClick={() => iniciar('recalcular', repasse)}>Recalcular</button> : null}
              {podeLiquidar(repasse) ? <button type="button" className="botao primario" onClick={() => iniciar('liquidar', repasse)}>Marcar como liquidado</button> : null}
            </>
          )}>
          <div className="pilha-p">
            <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
              <Selo tom={TOM_REPASSE[estadoDoRepasse(repasse)]}>{ESTADOS_REPASSE[estadoDoRepasse(repasse)]}</Selo>
              {repasse.conferido === false ? <Selo tom="aviso">não bate com o financeiro do evento</Selo> : <Selo tom="ok">conferido</Selo>}
            </div>
            {repasse.requerRevisao ? <div className="nota perigo">{ROTULO_REVISAO[repasse.revisaoMotivo] ?? 'Este repasse precisa de revisão.'}</div> : null}
            <section className="cartao">
              <Linha rotulo="Inscrições pagas">{numero(repasse.numPagamentos)}</Linha>
              <Linha rotulo="Arrecadado (bruto)">{kwanzas(repasse.bruto)}</Linha>
              <Linha rotulo="Comissão da plataforma">− {kwanzas(repasse.comissao)}</Linha>
              <Linha rotulo="A transferir ao organizador"><strong>{kwanzas(repasse.liquido)}</strong></Linha>
              {repasse.reembolsado ? <Linha rotulo="Já reembolsado (fora deste valor)">{kwanzas(repasse.reembolsado)}</Linha> : null}
              <Linha rotulo="Calculado em">{dataHora(repasse.criadoEm)}</Linha>
            </section>
            <section className="cartao">
              <h3>Conta do organizador</h3>
              {organizador ? (
                <>
                  <Linha rotulo="Titular">{organizador.titular}</Linha>
                  <Linha rotulo="Banco">{organizador.banco}</Linha>
                  <Linha rotulo="IBAN"><code>{ibanEmGrupos(organizador.iban)}</code></Linha>
                  {!organizador.activo ? <div className="nota aviso">Este organizador foi retirado: confirma os dados antes de transferir.</div> : null}
                </>
              ) : <div className="nota perigo">Sem dados bancários: aprova o organizador na aba «Organizadores» antes de transferir.</div>}
            </section>
            {repasse.estado === 'LIQUIDADO' ? (
              <section className="cartao">
                <Linha rotulo="Liquidado em">{dataHora(repasse.liquidadoEm)}</Linha>
                <Linha rotulo="Referência da transferência"><code>{repasse.referenciaBancaria}</code></Linha>
              </section>
            ) : null}
            <Link href={`/eventos/?id=${repasse.eventoId}`}>Abrir o evento e os seus pagamentos</Link>
            <div className="nota">Faz PRIMEIRO a transferência bancária ao organizador e depois regista aqui a referência. O organizador é avisado na app.</div>
          </div>
        </Modal>
      ) : null}

      {accao?.tipo === 'liquidar' ? (
        <ConfirmarMotivo titulo={`Liquidar ${kwanzas(accao.repasse.liquido)}`} rotuloConfirmar="Marcar como liquidado" aoFechar={() => setAccao(null)}
          descricao="Confirma que já transferiste este valor para a conta do organizador. Não se pode desfazer."
          aoConfirmar={async motivo => {
            if (referencia.trim().length < 4) throw new Error('Indica a referência da transferência (mínimo 4 caracteres).');
            await api.liquidarRepasse({ eventoId: accao.repasse.eventoId ?? accao.repasse.id, referenciaBancaria: referencia.trim(), motivo });
            concluida('Repasse liquidado. O organizador foi avisado.');
          }}>
          <Texto rotulo="Referência da transferência" valor={referencia} onMudar={setReferencia} obrigatorio />
        </ConfirmarMotivo>
      ) : null}
      {accao?.tipo === 'recalcular' ? (
        <ConfirmarMotivo titulo="Recalcular repasse" rotuloConfirmar="Recalcular" aoFechar={() => setAccao(null)}
          descricao="Volta a somar os pagamentos pagos e não reembolsados deste evento. Só é possível quando não há reembolsos ou pagamentos por decidir."
          aoConfirmar={async motivo => {
            const res = await api.recalcularRepasse({ eventoId: accao.repasse.eventoId ?? accao.repasse.id, motivo });
            concluida(`Repasse recalculado: ${kwanzas(res.antes?.liquido)} → ${kwanzas(res.depois?.liquido)}.`);
          }} />
      ) : null}
    </>
  );
}

// ================================================================================ organizadores
const FORM_VAZIO = { uid: '', nome: '', activo: true, banco: '', titular: '', iban: '', comissao: '' };

function Organizadores() {
  const aviso = useAviso();
  const r = useColeccao('organizadores', { max: 500 });
  const [form, setForm] = useState(null);
  const [erros, setErros] = useState({});
  const [termo, setTermo] = useState('');
  const [achados, setAchados] = useState(null);
  const [aProcurar, setAProcurar] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  const campo = k => v => { setForm(f => ({ ...f, [k]: v })); setErros(e => ({ ...e, [k]: undefined })); };
  const abrir = o => { setErros({}); setAchados(null); setTermo(''); setForm(o ? { ...organizadorParaForm(o), nome: o.nome ?? '' } : { ...FORM_VAZIO }); };
  const procurar = async () => {
    setAProcurar(true);
    try { setAchados((await api.consultarUtilizadores({ termo, limite: 8 })).utilizadores ?? []); } catch (e) { aviso.erro(e.message); } finally { setAProcurar(false); }
  };
  const seguinte = () => {
    const e = validarOrganizador(form);
    setErros(e);
    if (!Object.keys(e).length) setConfirmar(true);
  };

  const comissaoGlobal = COMISSAO_OMISSAO;
  const pct = form ? lerComissao(form.comissao) : null;
  const exemplo = simularComissao(2500, Number.isFinite(pct) ? pct : comissaoGlobal);

  return (
    <>
      <div className="linha" style={{ gap: 12, marginBottom: 14 }}>
        <button type="button" className="botao primario" onClick={() => abrir(null)}>Aprovar organizador</button>
        <span className="mudo pequeno">Só organizadores aprovados criam eventos pagos. O IBAN serve para o repasse e nunca sai daqui (só a equipa o lê).</span>
      </div>
      {r.erro ? <ErroLeitura erro={r.erro} aoTentar={r.recarregar} /> : r.carregando ? <Carregando /> : !r.itens.length ? <div className="tabela-caixa"><Vazio>Ainda não há organizadores aprovados.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Organizador</th><th>Conta</th><th className="direita">Comissão</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {r.itens.map(o => (
                <tr key={o.id}>
                  <td><strong>{o.nome ?? o.id}</strong><div className="mudo pequeno"><Link href={`/utilizadores/?uid=${o.id}`}>ver ficha</Link></div></td>
                  <td className="pequeno">{o.banco}<div className="mudo">{o.titular} · {ibanMascarado(o.iban)}</div></td>
                  <td className="direita">{o.comissaoPct == null ? `${comissaoGlobal} % (geral)` : `${o.comissaoPct} %`}</td>
                  <td><Selo tom={o.activo ? 'ok' : ''}>{o.activo ? 'Aprovado' : 'Retirado'}</Selo></td>
                  <td className="acoes"><button type="button" className="botao pequeno" onClick={() => abrir(o)}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form ? (
        <Modal titulo={form.nome || form.uid ? `Organizador · ${form.nome || form.uid}` : 'Aprovar organizador'} onFechar={() => setForm(null)}
          rodape={(
            <>
              <button type="button" className="botao" onClick={() => setForm(null)}>Cancelar</button>
              <button type="button" className="botao primario" onClick={seguinte}>Guardar</button>
            </>
          )}>
          <div className="pilha-p">
            {!form.uid ? (
              <>
                <form className="filtros" onSubmit={e => { e.preventDefault(); procurar(); }}>
                  <input type="search" placeholder="Nome, email ou uid do utilizador…" value={termo} onChange={e => setTermo(e.target.value)} aria-label="Procurar utilizador" />
                  <button type="submit" className="botao" disabled={aProcurar}>Procurar</button>
                </form>
                {erros.uid ? <div className="nota perigo" role="alert">{erros.uid}</div> : null}
                {achados ? (!achados.length ? <div className="mudo pequeno">Ninguém encontrado.</div> : (
                  <div className="pilha-p">
                    {achados.map(u => (
                      <button key={u.uid} type="button" className="cartao" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setForm(f => ({ ...f, uid: u.uid, nome: u.nome ?? '' }))}>
                        <strong>{u.nome ?? '—'}</strong><div className="mudo pequeno">{u.email ?? u.uid}</div>
                      </button>
                    ))}
                  </div>
                )) : null}
              </>
            ) : null}
            {form.uid ? (
              <>
                <Seleccao rotulo="Estado" valor={form.activo ? 'SIM' : 'NAO'} onMudar={v => campo('activo')(v === 'SIM')} opcoes={{ SIM: 'Aprovado (pode criar eventos pagos)', NAO: 'Retirado (não cria novos eventos pagos)' }} />
                <Texto rotulo="Banco" valor={form.banco} onMudar={campo('banco')} erro={erros.banco} obrigatorio={form.activo} />
                <Texto rotulo="Titular da conta" valor={form.titular} onMudar={campo('titular')} erro={erros.titular} obrigatorio={form.activo} />
                <Texto rotulo="IBAN" valor={form.iban} onMudar={campo('iban')} erro={erros.iban} obrigatorio={form.activo} placeholder="AO06 0000 0000 0000 0000 0000 0" />
                <Texto rotulo={`Comissão própria (%) — vazio = comissão geral (${comissaoGlobal} %)`} valor={form.comissao} onMudar={campo('comissao')} erro={erros.comissao} inputMode="decimal"
                  ajuda={`Num bilhete de 2 500 Kz: comissão ${kwanzas(exemplo.comissao)}, o organizador recebe ${kwanzas(exemplo.liquido)}. Só vale para vendas novas.`} />
              </>
            ) : null}
          </div>
        </Modal>
      ) : null}
      {form && confirmar ? (
        <ConfirmarMotivo titulo={form.activo ? 'Guardar organizador' : 'Retirar organizador'} rotuloConfirmar="Guardar" aoFechar={() => setConfirmar(false)}
          descricao={form.activo ? 'O organizador passa a poder criar eventos pagos. Confirma o IBAN: o repasse vai para esta conta.' : 'Deixa de poder criar eventos pagos. Os eventos que já tem continuam e o repasse mantém-se.'}
          aoConfirmar={async motivo => {
            await api.definirOrganizador({ ...organizadorParaDados(form), motivo });
            aviso.ok(form.activo ? 'Organizador guardado.' : 'Organizador retirado.');
            setForm(null);
            r.recarregar();
          }} />
      ) : null}
    </>
  );
}

// ================================================================================ comissão
function Condicoes() {
  const aviso = useAviso();
  // Lê-se SÓ este documento (as regras só deixam a equipa ler `configuracao/eventosPagos`, não a colecção inteira).
  const [r, setR] = useState({ config: null, carregando: true, erro: null });
  const carregar = useCallback(() => {
    setR(x => ({ ...x, carregando: true, erro: null }));
    getDoc(doc(firebase().bd, 'configuracao', 'eventosPagos'))
      .then(s => setR({ config: s.exists() ? s.data() : null, carregando: false, erro: null }))
      .catch(e => setR({ config: null, carregando: false, erro: e?.code === 'permission-denied' ? 'Sem permissão para ler estes dados.' : e?.message ?? 'Erro a carregar.' }));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const config = r.config;
  const actual = Number.isFinite(config?.comissaoPct) ? config.comissaoPct : COMISSAO_OMISSAO;
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState(null);
  const [confirmar, setConfirmar] = useState(false);
  const novo = lerComissao(texto);
  const exemplo = simularComissao(2500, Number.isFinite(novo) ? novo : actual);

  const guardar = () => {
    if (texto.trim() === '' || Number.isNaN(novo)) { setErro(`Indica um valor entre 0 e ${COMISSAO_MAX} (até 2 casas).`); return; }
    setErro(null);
    setConfirmar(true);
  };

  return (
    <div style={{ maxWidth: 560 }}>
      {r.erro ? <ErroLeitura erro={r.erro} aoTentar={carregar} /> : r.carregando ? <Carregando /> : (
        <section className="cartao pilha-p">
          <div><strong style={{ fontSize: '1.6em' }}>{actual} %</strong> <span className="mudo">comissão geral da plataforma {config ? '' : '(valor por omissão: ainda não foi alterada)'}</span></div>
          {config?.actualizadoEm ? <div className="mudo pequeno">Alterada em {dataHora(config.actualizadoEm)} (versão {config.versao}).</div> : null}
          <Texto rotulo="Nova comissão (%)" valor={texto} onMudar={v => { setTexto(v); setErro(null); }} erro={erro} inputMode="decimal"
            ajuda={`Num bilhete de 2 500 Kz: comissão ${kwanzas(exemplo.comissao)}, o organizador recebe ${kwanzas(exemplo.liquido)}.`} />
          <div className="nota">A comissão fica CONGELADA em cada pagamento no momento da compra: alterar aqui só vale para inscrições novas. Um organizador pode ter uma comissão própria (aba «Organizadores»).</div>
          <div><button type="button" className="botao primario" onClick={guardar}>Guardar</button></div>
        </section>
      )}
      {confirmar ? (
        <ConfirmarMotivo titulo={`Comissão de ${novo} %`} rotuloConfirmar="Alterar comissão" aoFechar={() => setConfirmar(false)}
          descricao="Vale para as inscrições feitas a partir de agora. Fica na auditoria."
          aoConfirmar={async motivo => {
            await api.definirComissao({ comissaoPct: novo, motivo });
            aviso.ok('Comissão alterada.');
            setTexto('');
            carregar();
          }} />
      ) : null}
    </div>
  );
}
