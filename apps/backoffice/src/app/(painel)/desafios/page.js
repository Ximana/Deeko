'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useColeccao, useConsulta } from '@/lib/dados';
import { limit, orderBy, query } from 'firebase/firestore';
import { AMBITOS, ESTADOS_DESAFIO, TIPOS_ACTIVIDADE, TIPOS_DESAFIO } from '@/lib/constantes';
import { desafioBloqueado, desafioParaDados, desafioParaForm, desafioVazio, situacaoPeriodo } from '@/lib/entidades';
import { dataHora, numero } from '@/lib/formatos';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { AreaTexto, Marcas, Motivo, Selo, Seleccao, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

const TOM_ESTADO = { ACTIVO: 'ok', RASCUNHO: '', ARQUIVADO: 'aviso' };

function FormularioDesafio({ inicial, id, bloqueado = false, participantes = 0, aoFechar, aoGuardar }) {
  const [f, setF] = useState(inicial);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(null);
  const [a_enviar, setEnviar] = useState(false);
  const mudar = campo => v => setF(x => ({ ...x, [campo]: v }));
  const tipo = TIPOS_DESAFIO[f.tipo];

  const submeter = async e => {
    e.preventDefault();
    setErro(null);
    if (!f.titulo.trim()) return setErro('Escreve o título.');
    if (!f.meta || Number(f.meta) <= 0) return setErro('A meta tem de ser maior do que zero.');
    if (!f.inicio || !f.fim) return setErro('Indica o início e o fim.');
    if (!f.tiposActividade.length) return setErro('Escolhe pelo menos um tipo de actividade.');
    setEnviar(true);
    try {
      await aoGuardar({ id, dados: desafioParaDados(f), motivo: motivo.trim() || null });
      aoFechar();
    } catch (x) {
      setErro(x.message);
      setEnviar(false);
    }
  };

  return (
    <Modal
      titulo={id ? 'Editar desafio' : 'Novo desafio'}
      onFechar={aoFechar}
      fechavel={!a_enviar}
      largo
      rodape={(
        <>
          <button type="button" className="botao" onClick={aoFechar} disabled={a_enviar}>Cancelar</button>
          <button type="submit" form="form-desafio" className="botao primario" disabled={a_enviar}>{a_enviar ? 'A guardar…' : 'Guardar'}</button>
        </>
      )}
    >
      <form id="form-desafio" className="pilha" onSubmit={submeter} noValidate>
        {bloqueado ? (
          <div className="nota aviso">
            Este desafio já tem {numero(participantes)} participante(s): o que se mede, a meta, o âmbito, o início e os tipos de
            actividade já não se podem alterar (o progresso guardado deixaria de fazer sentido). Podes mudar o título, a descrição,
            o fim e o bónus. Para outra meta, arquiva este desafio e cria um novo.
          </div>
        ) : null}
        <Texto rotulo="Título" valor={f.titulo} onMudar={mudar('titulo')} obrigatorio maxLength={80} placeholder="Ex.: Corre 30 km este mês" />
        <AreaTexto rotulo="Descrição" valor={f.descricao} onMudar={mudar('descricao')} maxLength={500} rows={3} />
        <div className="grelha grelha-2">
          <Seleccao rotulo="O que se mede" valor={f.tipo} onMudar={mudar('tipo')} disabled={bloqueado} opcoes={Object.fromEntries(Object.entries(TIPOS_DESAFIO).map(([k, v]) => [k, v.rotulo]))} />
          <Texto rotulo={`Meta (${tipo.unidade})`} tipo="number" valor={f.meta} onMudar={mudar('meta')} disabled={bloqueado} obrigatorio min="0" step={tipo.inteiro ? '1' : '0.1'} />
          <Seleccao rotulo="Âmbito" valor={f.ambito} onMudar={mudar('ambito')} disabled={bloqueado} opcoes={AMBITOS} ajuda="Equipa: todos somam para a mesma meta." />
          <Texto rotulo="Pontos bónus ao concluir" tipo="number" valor={f.pontosBonus} onMudar={mudar('pontosBonus')} min="0" step="1" ajuda="Vazio = usa o valor das Regras de pontos." />
          <Texto rotulo="Início" tipo="datetime-local" valor={f.inicio} onMudar={mudar('inicio')} disabled={bloqueado} obrigatorio ajuda="Hora de Luanda." />
          <Texto rotulo="Fim" tipo="datetime-local" valor={f.fim} onMudar={mudar('fim')} obrigatorio ajuda="Máximo 366 dias." />
        </div>
        <Marcas rotulo="Tipos de actividade que contam" valor={f.tiposActividade} onMudar={bloqueado ? () => {} : mudar('tiposActividade')} opcoes={TIPOS_ACTIVIDADE} ajuda={bloqueado ? 'Bloqueado: o desafio já tem participantes.' : undefined} />
        <Seleccao rotulo="Estado" valor={f.estado} onMudar={mudar('estado')} opcoes={bloqueado ? { ACTIVO: ESTADOS_DESAFIO.ACTIVO, ARQUIVADO: ESTADOS_DESAFIO.ARQUIVADO } : ESTADOS_DESAFIO} ajuda="Só os desafios ACTIVOS aparecem na app. Rascunho = ainda a preparar." />
        <Motivo valor={motivo} onMudar={setMotivo} />
        {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
      </form>
    </Modal>
  );
}

/** Quem participa e em que ponto está (leitura directa; a escrita é toda do servidor). */
function Participantes({ desafio, aoFechar }) {
  const aviso = useAviso();
  const [aReconstruir, setAReconstruir] = useState(null);
  const { itens, carregando, erro, recarregar } = useConsulta(
    `desafios/${desafio.id}/participantes`,
    col => query(col, orderBy('progresso', 'desc'), limit(100)),
    [desafio.id],
  );
  const reconstruir = async (p, motivo) => {
    const r = await api.reconstruirParticipacao({ desafioId: desafio.id, uid: p.id, motivo });
    aviso.ok(`Reconstruído: ${numero(r.actividadesVistas)} actividade(s) revistas, progresso ${numero(r.progresso, 1)} ${desafio.unidade}.`);
    recarregar();
  };

  return (
    <Modal titulo={`Participantes · ${desafio.titulo}`} onFechar={aoFechar} largo rodape={<button type="button" className="botao" onClick={aoFechar}>Fechar</button>}>
      <div className="nota">
        {numero(desafio.numParticipantes ?? 0)} participante(s) · {numero(desafio.numConcluidos ?? 0)} concluíram
        {desafio.ambito === 'EQUIPA' ? ` · a equipa já somou ${numero(desafio.progressoEquipa ?? 0, 1)} de ${numero(desafio.meta, 1)} ${desafio.unidade}` : ''}.
        {' '}A lista mostra os 100 com mais progresso.
      </div>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !itens.length ? <Vazio>Ainda ninguém participa.</Vazio> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Utilizador</th><th className="direita">Progresso</th><th className="direita">Actividades</th><th>Estado</th><th className="direita">Pontos</th><th /></tr></thead>
            <tbody>
              {itens.map(p => (
                <tr key={p.id}>
                  <td className="pequeno"><code>{p.id}</code></td>
                  <td className="direita">{numero(p.progresso ?? 0, 1)} {desafio.unidade}</td>
                  <td className="direita">{numero(p.numActividades ?? 0)}</td>
                  <td><Selo tom={p.estado === 'CONCLUIDO' ? 'ok' : ''}>{p.estado === 'CONCLUIDO' ? 'Concluído' : 'Em curso'}</Selo><div className="pequeno mudo">{p.concluidoEm ? dataHora(p.concluidoEm) : `entrou ${dataHora(p.entrouEm)}`}</div></td>
                  <td className="direita">{p.pontosCreditados == null ? '—' : numero(p.pontosCreditados)}</td>
                  <td className="acoes"><button type="button" className="botao pequeno" onClick={() => setAReconstruir(p)}>Reconstruir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aReconstruir ? (
        <ConfirmarMotivo
          titulo="Reconstruir o progresso"
          descricao="Volta a calcular o progresso deste participante a partir das actividades reais. Usa só se o progresso na app não bater certo. Fica registado na auditoria."
          rotuloConfirmar="Reconstruir"
          aoFechar={() => setAReconstruir(null)}
          aoConfirmar={motivo => reconstruir(aReconstruir, motivo)}
        />
      ) : null}
    </Modal>
  );
}

export default function PaginaDesafios() {
  const { itens, carregando, erro, recarregar } = useColeccao('desafios', { ordenarPor: 'actualizadoEm' });
  const aviso = useAviso();
  const [edicao, setEdicao] = useState(null); // { id, inicial }
  const [eliminar, setEliminar] = useState(null);
  const [participantes, setParticipantes] = useState(null);
  const [filtro, setFiltro] = useState('');

  const guardar = async ({ id, dados, motivo }) => {
    const r = await api.guardarEntidade({ tipo: 'desafio', id, dados, motivo });
    aviso.ok(r.resultado === 'SEM_ALTERACOES' ? 'Sem alterações.' : id ? 'Desafio actualizado.' : 'Desafio criado.');
    recarregar();
  };

  const mudarEstado = async (d, estado) => {
    try {
      await guardar({ id: d.id, dados: { ...desafioParaDados(desafioParaForm(d)), estado }, motivo: `Estado → ${ESTADOS_DESAFIO[estado]}` });
    } catch (e) { aviso.erro(e.message); }
  };

  const lista = itens.filter(d => !filtro || d.estado === filtro);

  return (
    <>
      <Cabecalho titulo="Desafios" descricao="Cria e gere os desafios que aparecem na app. Só os ACTIVOS e dentro do prazo são mostrados aos utilizadores.">
        <button type="button" className="botao primario" onClick={() => setEdicao({ id: null, inicial: desafioVazio() })}>+ Novo desafio</button>
      </Cabecalho>
      <div className="filtros">
        <select value={filtro} onChange={e => setFiltro(e.target.value)} aria-label="Filtrar por estado">
          <option value="">Todos os estados</option>
          {Object.entries(ESTADOS_DESAFIO).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
      </div>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !lista.length ? <div className="tabela-caixa"><Vazio>Ainda não há desafios. Cria o primeiro.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Desafio</th><th>Meta</th><th>Período</th><th>Estado</th><th className="direita">Participantes</th><th className="direita">Concluíram</th><th /></tr></thead>
            <tbody>
              {lista.map(d => {
                const sit = situacaoPeriodo(d);
                return (
                  <tr key={d.id}>
                    <td><strong>{d.titulo}</strong><div className="mudo pequeno">{AMBITOS[d.ambito]}</div></td>
                    <td>{numero(d.meta, 1)} {d.unidade}<div className="mudo pequeno">{TIPOS_DESAFIO[d.tipo]?.rotulo}</div></td>
                    <td className="pequeno">{dataHora(d.inicio)}<br />{dataHora(d.fim)}</td>
                    <td><Selo tom={TOM_ESTADO[d.estado]}>{ESTADOS_DESAFIO[d.estado] ?? d.estado}</Selo>{sit ? <div className="pequeno mudo" style={{ marginTop: 4 }}>{sit.rotulo}</div> : null}</td>
                    <td className="direita">
                      {(d.numParticipantes ?? 0) > 0
                        ? <button type="button" className="botao pequeno" onClick={() => setParticipantes(d)}>{numero(d.numParticipantes)}</button>
                        : 0}
                    </td>
                    <td className="direita">{numero(d.numConcluidos ?? 0)}</td>
                    <td className="acoes">
                      <button type="button" className="botao pequeno" onClick={() => setEdicao({ id: d.id, inicial: desafioParaForm(d), bloqueado: desafioBloqueado(d), participantes: d.numParticipantes ?? 0 })}>Editar</button>{' '}
                      <button type="button" className="botao pequeno" onClick={() => setEdicao({ id: null, inicial: { ...desafioParaForm(d), titulo: `${d.titulo} (cópia)`, estado: 'RASCUNHO' } })}>Duplicar</button>{' '}
                      {d.estado === 'ACTIVO'
                        ? <button type="button" className="botao pequeno" onClick={() => mudarEstado(d, 'ARQUIVADO')}>Arquivar</button>
                        : <button type="button" className="botao pequeno" onClick={() => mudarEstado(d, 'ACTIVO')}>Activar</button>}{' '}
                      {d.estado !== 'ACTIVO' ? <button type="button" className="botao pequeno perigo" onClick={() => setEliminar(d)}>Eliminar</button> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {participantes ? <Participantes desafio={participantes} aoFechar={() => setParticipantes(null)} /> : null}
      {edicao ? <FormularioDesafio inicial={edicao.inicial} id={edicao.id} bloqueado={edicao.bloqueado} participantes={edicao.participantes} aoFechar={() => setEdicao(null)} aoGuardar={guardar} /> : null}
      {eliminar ? (
        <ConfirmarMotivo
          titulo={`Eliminar “${eliminar.titulo}”`}
          descricao="Esta acção não se desfaz. Se o desafio já teve participantes, arquiva-o em vez de o eliminar."
          rotuloConfirmar="Eliminar"
          perigo
          aoFechar={() => setEliminar(null)}
          aoConfirmar={async motivo => { await api.eliminarEntidade({ tipo: 'desafio', id: eliminar.id, motivo }); aviso.ok('Desafio eliminado.'); recarregar(); }}
        />
      ) : null}
    </>
  );
}
