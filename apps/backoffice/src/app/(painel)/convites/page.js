'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dataHora, numero } from '@/lib/formatos';
import { ESTADOS_INDICACAO, MOTIVOS_REVISAO, TOM_INDICACAO } from '@/lib/constantes';
import {
  LIMITES_CONFIG, configParaForm, custoMaximoPorConvidante, filtrarIndicacoes, podeAprovar, podeRecusar, resumirIndicacoes, validarConfig,
} from '@/lib/convites';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Selo, Seleccao, Texto } from '@/components/Campos';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import Modal from '@/components/Modal';
import { useAviso } from '@/components/Avisos';

const Linha = ({ rotulo, children }) => (children == null || children === '' ? null : (
  <div className="linha-entre" style={{ padding: '4px 0' }}><span className="mudo">{rotulo}</span><span style={{ textAlign: 'right' }}>{children}</span></div>
));

/**
 * Convites (Fase 14): indicações de quem entrou com um código e a recompensa de indicação. Administradores e moderadores revêem as
 * indicações suspeitas; só administradores alteram os pontos e os limites. O painel só mostra: toda a acção passa por Functions
 * auditadas e o servidor é quem paga (aprovar paga os DOIS, uma só vez).
 */
export default function PaginaConvites() {
  const { eu } = useAuth();
  const [separador, setSeparador] = useState('indicacoes');
  const eAdmin = eu?.papeis?.admin === true;
  const separadores = [{ id: 'indicacoes', rotulo: 'Indicações' }, ...(eAdmin ? [{ id: 'regras', rotulo: 'Recompensa e limites' }] : [])];
  return (
    <>
      <Cabecalho titulo="Convites" descricao="Quem entrou com o código de um amigo. A recompensa só é paga quando o convidado faz a 1.ª actividade válida; os casos suspeitos ficam à espera da equipa. Tudo fica na auditoria." />
      <div className="filtros" role="tablist" style={{ marginBottom: 14 }}>
        {separadores.map(s => (
          <button key={s.id} type="button" role="tab" aria-selected={separador === s.id} className={`botao${separador === s.id ? ' primario' : ''}`} onClick={() => setSeparador(s.id)}>{s.rotulo}</button>
        ))}
      </div>
      {separador === 'indicacoes' ? <Indicacoes /> : <Regras />}
    </>
  );
}

// ============================================================================ indicações
function Indicacoes() {
  const aviso = useAviso();
  const [estado, setEstado] = useState('REVISAO');
  const [termo, setTermo] = useState('');
  const [lista, setLista] = useState(null);
  const [resumo, setResumo] = useState(null);
  const [erro, setErro] = useState(null);
  const [aberto, setAberto] = useState(null);
  const [accao, setAccao] = useState(null); // { decisao: 'APROVAR' | 'RECUSAR', indicacao }

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const [l, r] = await Promise.all([api.listarConvites({ estado: estado || null, limite: 100 }), api.resumoConvites()]);
      setLista(l.indicacoes);
      setResumo(resumirIndicacoes(r.contagens));
    } catch (e) {
      setErro(e.message);
    }
  }, [estado]);
  useEffect(() => { setLista(null); carregar(); }, [carregar]);

  const visiveis = useMemo(() => filtrarIndicacoes(lista, { termo }), [lista, termo]);
  const indicacao = aberto ? lista?.find(i => i.convidadoId === aberto) ?? null : null;

  return (
    <>
      {resumo ? (
        <div className="grelha grelha-4" style={{ marginBottom: 14 }}>
          <button type="button" className="cartao" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setEstado(estado === 'REVISAO' ? '' : 'REVISAO')}>
            <strong style={resumo.aRever ? { color: 'var(--marca)' } : undefined}>{numero(resumo.aRever)}</strong><div className="mudo pequeno">A rever (à espera da equipa)</div>
          </button>
          <button type="button" className="cartao" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setEstado(estado === 'PENDENTE' ? '' : 'PENDENTE')}>
            <strong>{numero(resumo.pendentes)}</strong><div className="mudo pequeno">À espera da 1.ª actividade</div>
          </button>
          <div className="cartao"><strong>{numero(resumo.recompensadas)}</strong><div className="mudo pequeno">Recompensadas</div></div>
          <div className="cartao"><strong>{numero(resumo.total)}</strong><div className="mudo pequeno">Indicações no total</div></div>
        </div>
      ) : null}

      <div className="linha" style={{ gap: 12, marginBottom: 14, alignItems: 'end', flexWrap: 'wrap' }}>
        <Texto rotulo="Procurar" valor={termo} onMudar={setTermo} placeholder="Nome, código ou id" />
        <Seleccao rotulo="Estado" valor={estado} onMudar={setEstado} opcoes={ESTADOS_INDICACAO} vazio="Todos" />
        <button type="button" className="botao" onClick={carregar}>Actualizar</button>
      </div>

      {erro ? <ErroLeitura erro={erro} aoTentar={carregar} /> : !lista ? <Carregando /> : !visiveis.length ? (
        <div className="tabela-caixa"><Vazio>Nenhuma indicação com este filtro.</Vazio></div>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Convidado</th><th>Convidante</th><th>Código</th><th>Registo</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {visiveis.map(i => (
                <tr key={i.convidadoId} className="clicavel" onClick={() => setAberto(i.convidadoId)}>
                  <td><strong>{i.convidadoNome ?? '—'}</strong></td>
                  <td>{i.convidanteNome ?? '—'}</td>
                  <td className="pequeno"><code>DEEKO-{i.codigo}</code></td>
                  <td className="pequeno">{dataHora(i.criadoEmMs)}</td>
                  <td><Selo tom={TOM_INDICACAO[i.estado]}>{ESTADOS_INDICACAO[i.estado] ?? i.estado}</Selo>{i.motivo && MOTIVOS_REVISAO[i.motivo] ? <div className="mudo pequeno">{MOTIVOS_REVISAO[i.motivo]}</div> : null}</td>
                  <td className="acoes"><button type="button" className="botao pequeno">Abrir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {indicacao ? (
        <Modal titulo={`Indicação · ${indicacao.convidadoNome ?? indicacao.convidadoId}`} onFechar={() => setAberto(null)}
          rodape={(
            <>
              <button type="button" className="botao" onClick={() => setAberto(null)}>Fechar</button>
              {podeRecusar(indicacao) ? <button type="button" className="botao perigo" onClick={() => setAccao({ decisao: 'RECUSAR', indicacao })}>Recusar</button> : null}
              {podeAprovar(indicacao) ? <button type="button" className="botao primario" onClick={() => setAccao({ decisao: 'APROVAR', indicacao })}>Aprovar e pagar</button> : null}
            </>
          )}>
          <Linha rotulo="Estado"><Selo tom={TOM_INDICACAO[indicacao.estado]}>{ESTADOS_INDICACAO[indicacao.estado] ?? indicacao.estado}</Selo></Linha>
          <Linha rotulo="Motivo da revisão">{MOTIVOS_REVISAO[indicacao.motivo] ?? indicacao.motivo}</Linha>
          <Linha rotulo="Convidado"><Link href={`/utilizadores/?uid=${indicacao.convidadoId}`}>{indicacao.convidadoNome ?? indicacao.convidadoId}</Link></Linha>
          <Linha rotulo="Convidante"><Link href={`/utilizadores/?uid=${indicacao.convidanteId}`}>{indicacao.convidanteNome ?? indicacao.convidanteId}</Link></Linha>
          <Linha rotulo="Código"><code>DEEKO-{indicacao.codigo}</code></Linha>
          <Linha rotulo="Registo">{dataHora(indicacao.criadoEmMs)}</Linha>
          <Linha rotulo="1.ª actividade válida">{indicacao.actividadeId ? <code>{indicacao.actividadeId}</code> : null}</Linha>
          <Linha rotulo="Recompensada em">{indicacao.recompensadaEmMs ? dataHora(indicacao.recompensadaEmMs) : null}</Linha>
          <Linha rotulo="Pontos pagos">{indicacao.estado === 'RECOMPENSADA' ? `${numero(indicacao.pontosConvidante)} ao convidante · ${numero(indicacao.pontosConvidado)} ao convidado` : null}</Linha>
          <Linha rotulo="Decidida por">{indicacao.decididaPor}</Linha>
          <Linha rotulo="Nota da decisão">{indicacao.motivoDecisao}</Linha>
          {indicacao.estado === 'REVISAO' ? <p className="mudo pequeno" style={{ marginTop: 12 }}>Ninguém recebeu pontos. Aprovar paga agora os dois (uma só vez, mesmo que se repita); recusar fecha a indicação sem pagar.</p> : null}
        </Modal>
      ) : null}

      {accao ? (
        <ConfirmarMotivo
          titulo={accao.decisao === 'APROVAR' ? 'Aprovar e pagar a recompensa' : 'Recusar a indicação'}
          descricao={accao.decisao === 'APROVAR' ? 'Os dois recebem os pontos agora. Indica porque a suspeita não procede.' : 'A indicação fecha sem pagar. Indica o que apuraste.'}
          rotuloConfirmar={accao.decisao === 'APROVAR' ? 'Aprovar e pagar' : 'Recusar'}
          perigo={accao.decisao === 'RECUSAR'}
          aoFechar={() => setAccao(null)}
          aoConfirmar={async motivo => {
            await api.decidirIndicacao({ convidadoId: accao.indicacao.convidadoId, decisao: accao.decisao, motivo });
            aviso.ok(accao.decisao === 'APROVAR' ? 'Recompensa paga aos dois.' : 'Indicação recusada.');
            setAberto(null);
            carregar();
          }}
        />
      ) : null}
    </>
  );
}

// ============================================================================ regras
function Regras() {
  const aviso = useAviso();
  const [form, setForm] = useState(null);
  const [versao, setVersao] = useState(null);
  const [erro, setErro] = useState(null);
  const [erros, setErros] = useState({});
  const [confirmar, setConfirmar] = useState(null);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const r = await api.resumoConvites();
      setForm(configParaForm(r.config));
      setVersao(r.config?.versao ?? null);
    } catch (e) {
      setErro(e.message);
    }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  if (erro) return <ErroLeitura erro={erro} aoTentar={carregar} />;
  if (!form) return <Carregando />;

  const definir = k => v => { setForm(f => ({ ...f, [k]: v })); setErros(e => ({ ...e, [k]: undefined })); };
  const guardar = () => {
    const v = validarConfig(form);
    if (v.erros) { setErros(v.erros); return; }
    setConfirmar(v.config);
  };
  const previa = validarConfig(form).config;

  return (
    <>
      <div className="cartao" style={{ marginBottom: 14 }}>
        <label className="linha" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={form.activo} onChange={e => definir('activo')(e.target.checked)} />
          <span><strong>Convites activos</strong><br /><span className="mudo pequeno">Desligado: ninguém aplica códigos nem recebe recompensas (o que já está pendente espera até ligares de novo).</span></span>
        </label>
      </div>
      <div className="grelha grelha-2" style={{ gap: 12 }}>
        {Object.entries(LIMITES_CONFIG).map(([k, l]) => (
          <Texto key={k} rotulo={l.rotulo} valor={form[k]} onMudar={definir(k)} erro={erros[k]} ajuda={`Entre ${l.min} e ${l.max}`} inputMode="decimal" />
        ))}
      </div>
      {previa ? (
        <p className="mudo pequeno" style={{ marginTop: 12 }}>
          Custo máximo por convidante: <strong>{numero(custoMaximoPorConvidante(previa))} pontos</strong> ({numero(previa.pontosConvidante + previa.pontosConvidado)} por indicação × {numero(previa.maxRecompensasConvidante)}).
          Os pontos de convite não contam para o ranking. {versao ? `Versão actual: ${versao}.` : ''}
        </p>
      ) : null}
      <div style={{ marginTop: 14 }}><button type="button" className="botao primario" onClick={guardar}>Guardar</button></div>

      {confirmar ? (
        <ConfirmarMotivo
          titulo="Guardar regras dos convites"
          descricao="Afecta as próximas recompensas (as já pagas não mudam). Indica o motivo da alteração."
          rotuloConfirmar="Guardar"
          aoFechar={() => setConfirmar(null)}
          aoConfirmar={async motivo => {
            await api.definirConfigConvites({ config: confirmar, motivo });
            aviso.ok('Regras dos convites guardadas.');
            carregar();
          }}
        />
      ) : null}
    </>
  );
}
