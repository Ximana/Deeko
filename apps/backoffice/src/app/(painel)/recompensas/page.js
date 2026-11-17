'use client';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useColeccao } from '@/lib/dados';
import { CATEGORIAS_RECOMPENSA, ESTADOS_RECOMPENSA } from '@/lib/constantes';
import { recompensaParaDados, recompensaParaForm, recompensaVazia } from '@/lib/entidades';
import { numero, soData } from '@/lib/formatos';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { AreaTexto, Motivo, Selo, Seleccao, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

const TOM = { ACTIVO: 'ok', RASCUNHO: '', INACTIVO: 'aviso' };

function Formulario({ inicial, id, parceiros, aoFechar, aoGuardar }) {
  const [f, setF] = useState(inicial);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(null);
  const [a_enviar, setEnviar] = useState(false);
  const mudar = c => v => setF(x => ({ ...x, [c]: v }));
  const opcoesParceiro = Object.fromEntries(parceiros.map(p => [p.id, `${p.nome}${p.estado === 'ACTIVO' ? '' : ' (inactivo)'}`]));

  const submeter = async e => {
    e.preventDefault();
    setErro(null);
    if (!f.titulo.trim()) return setErro('Escreve o título.');
    if (!f.parceiroId) return setErro('Escolhe o parceiro.');
    if (!f.pontosNecessarios || Number(f.pontosNecessarios) < 1) return setErro('Indica os pontos necessários (mínimo 1).');
    setEnviar(true);
    try {
      await aoGuardar({ id, dados: recompensaParaDados(f), motivo: motivo.trim() || null });
      aoFechar();
    } catch (x) { setErro(x.message); setEnviar(false); }
  };

  return (
    <Modal titulo={id ? 'Editar recompensa' : 'Nova recompensa'} onFechar={aoFechar} fechavel={!a_enviar} largo
      rodape={(<><button type="button" className="botao" onClick={aoFechar} disabled={a_enviar}>Cancelar</button><button type="submit" form="form-recompensa" className="botao primario" disabled={a_enviar}>{a_enviar ? 'A guardar…' : 'Guardar'}</button></>)}>
      <form id="form-recompensa" className="pilha" onSubmit={submeter} noValidate>
        <Texto rotulo="Título" valor={f.titulo} onMudar={mudar('titulo')} obrigatorio maxLength={80} placeholder="Ex.: 10% desconto na FitStore" />
        <AreaTexto rotulo="Descrição" valor={f.descricao} onMudar={mudar('descricao')} maxLength={400} rows={3} />
        <AreaTexto rotulo="Condições de utilização" valor={f.condicoes} onMudar={mudar('condicoes')} maxLength={300} rows={2} ajuda="Ex.: válido uma vez por pessoa, em loja." />
        <div className="grelha grelha-2">
          <Seleccao rotulo="Parceiro" valor={f.parceiroId} onMudar={mudar('parceiroId')} opcoes={opcoesParceiro} vazio="Escolhe…" obrigatorio />
          <Seleccao rotulo="Categoria" valor={f.categoria} onMudar={mudar('categoria')} opcoes={CATEGORIAS_RECOMPENSA} />
          <Texto rotulo="Pontos necessários" tipo="number" valor={f.pontosNecessarios} onMudar={mudar('pontosNecessarios')} obrigatorio min="1" step="1" />
          <Texto rotulo="Unidades disponíveis" tipo="number" valor={f.stock} onMudar={mudar('stock')} min="0" step="1"
            ajuda={f.stockBase !== '' ? `Vazio = sem limite. Desce com cada resgate e sobe com cada cancelamento; se alguém resgatar enquanto editas, o servidor soma só a tua diferença (lido: ${f.stockBase}).` : 'Vazio = sem limite.'} />
          <Texto rotulo="Máx. resgates por pessoa" tipo="number" valor={f.limitePorUtilizador} onMudar={mudar('limitePorUtilizador')} min="1" max="100" step="1" ajuda="Vazio = sem limite. Conta os resgates por usar e os já usados." />
          <Texto rotulo="Validade do código (dias)" tipo="number" valor={f.validadeResgateDias} onMudar={mudar('validadeResgateDias')} min="1" max="365" step="1" obrigatorio ajuda="Dias que o cliente tem para usar o código depois de resgatar. Depois expira (sem devolver pontos)." />
          <Texto rotulo="Válida até" tipo="datetime-local" valor={f.validaAte} onMudar={mudar('validaAte')} ajuda="Opcional. Hora de Luanda." />
          <Seleccao rotulo="Estado" valor={f.estado} onMudar={mudar('estado')} opcoes={ESTADOS_RECOMPENSA} ajuda="Só as ACTIVAS aparecem na Loja da app." />
        </div>
        <Motivo valor={motivo} onMudar={setMotivo} />
        {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
      </form>
    </Modal>
  );
}

export default function PaginaRecompensas() {
  const rec = useColeccao('recompensas', { ordenarPor: 'actualizadoEm' });
  const par = useColeccao('parceiros');
  const aviso = useAviso();
  const [edicao, setEdicao] = useState(null);
  const [eliminar, setEliminar] = useState(null);
  const nomes = useMemo(() => Object.fromEntries(par.itens.map(p => [p.id, p])), [par.itens]);

  const guardar = async ({ id, dados, motivo }) => {
    const r = await api.guardarEntidade({ tipo: 'recompensa', id, dados, motivo });
    aviso.ok(r.resultado === 'SEM_ALTERACOES' ? 'Sem alterações.' : id ? 'Recompensa actualizada.' : 'Recompensa criada.');
    rec.recarregar();
  };
  const carregando = rec.carregando || par.carregando;
  const erro = rec.erro || par.erro;

  return (
    <>
      <Cabecalho titulo="Recompensas" descricao="O que os utilizadores podem trocar por pontos na Loja da Fezada.">
        <button type="button" className="botao primario" disabled={!par.itens.length} onClick={() => setEdicao({ id: null, inicial: recompensaVazia() })}>+ Nova recompensa</button>
      </Cabecalho>
      {!carregando && !par.itens.length ? <div className="nota aviso" style={{ marginBottom: 14 }}>Cria primeiro um parceiro: cada recompensa pertence a um parceiro.</div> : null}
      {erro ? <ErroLeitura erro={erro} aoTentar={() => { rec.recarregar(); par.recarregar(); }} /> : carregando ? <Carregando /> : !rec.itens.length ? <div className="tabela-caixa"><Vazio>Ainda não há recompensas.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Recompensa</th><th>Parceiro</th><th className="direita">Pontos</th><th className="direita">Stock</th><th className="direita">Resgates</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {rec.itens.map(r => {
                const p = nomes[r.parceiroId];
                const escondida = r.estado === 'ACTIVO' && p && p.estado !== 'ACTIVO';
                return (
                  <tr key={r.id}>
                    <td><strong>{r.titulo}</strong><div className="mudo pequeno">{CATEGORIAS_RECOMPENSA[r.categoria]}{r.validaAte ? ` · até ${soData(r.validaAte)}` : ''}</div></td>
                    <td>{p?.nome ?? <span className="mudo">(parceiro em falta)</span>}</td>
                    <td className="direita">{numero(r.pontosNecessarios)}</td>
                    <td className="direita">{r.stock == null ? '∞' : r.stock === 0 ? <Selo tom="aviso">Esgotada</Selo> : numero(r.stock)}</td>
                    <td className="direita">{numero(r.numResgates ?? 0)}</td>
                    <td><Selo tom={TOM[r.estado]}>{ESTADOS_RECOMPENSA[r.estado] ?? r.estado}</Selo>{escondida ? <div className="pequeno mudo" style={{ marginTop: 4 }}>Escondida: parceiro inactivo</div> : null}</td>
                    <td className="acoes">
                      <button type="button" className="botao pequeno" onClick={() => setEdicao({ id: r.id, inicial: recompensaParaForm(r) })}>Editar</button>{' '}
                      <button type="button" className="botao pequeno" onClick={async () => { try { await guardar({ id: r.id, dados: { ...recompensaParaDados(recompensaParaForm(r)), estado: r.estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO' }, motivo: r.estado === 'ACTIVO' ? 'Recompensa desactivada' : 'Recompensa activada' }); } catch (e) { aviso.erro(e.message); } }}>
                        {r.estado === 'ACTIVO' ? 'Desactivar' : 'Activar'}
                      </button>{' '}
                      {r.estado !== 'ACTIVO' ? <button type="button" className="botao pequeno perigo" onClick={() => setEliminar(r)}>Eliminar</button> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {edicao ? <Formulario inicial={edicao.inicial} id={edicao.id} parceiros={par.itens} aoFechar={() => setEdicao(null)} aoGuardar={guardar} /> : null}
      {eliminar ? (
        <ConfirmarMotivo titulo={`Eliminar “${eliminar.titulo}”`} descricao="Esta acção não se desfaz." rotuloConfirmar="Eliminar" perigo
          aoFechar={() => setEliminar(null)}
          aoConfirmar={async motivo => { await api.eliminarEntidade({ tipo: 'recompensa', id: eliminar.id, motivo }); aviso.ok('Recompensa eliminada.'); rec.recarregar(); }} />
      ) : null}
    </>
  );
}
