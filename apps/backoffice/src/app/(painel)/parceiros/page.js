'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useColeccao } from '@/lib/dados';
import { CATEGORIAS_PARCEIRO, ESTADOS_SIMPLES } from '@/lib/constantes';
import { TIPOS_PATROCINIO, parceiroParaDados, parceiroParaForm, parceiroVazio, situacaoPatrocinio } from '@/lib/entidades';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { AreaTexto, Campo, Marcas, Motivo, Selo, Seleccao, Texto } from '@/components/Campos';
import { dataHora } from '@/lib/formatos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

function Logo({ nome, cor, url }) {
  return url
    ? <img src={url} alt="" width={36} height={36} style={{ borderRadius: 8, objectFit: 'cover' }} />
    : <span aria-hidden style={{ width: 36, height: 36, borderRadius: 8, background: cor, color: '#fff', display: 'inline-grid', placeItems: 'center', fontWeight: 800 }}>{(nome ?? '?').slice(0, 1).toUpperCase()}</span>;
}

/** Quem, do lado do parceiro, valida códigos no Balcão. Dá a esta pessoa acesso SÓ a esse ecrã e só aos códigos deste parceiro. */
function Operadores({ parceiro, aoFechar }) {
  const aviso = useAviso();
  const [lista, setLista] = useState({ itens: [], carregando: true, erro: null });
  const [email, setEmail] = useState('');
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState(null);

  const carregar = useCallback(() => {
    api.listarOperadores({ parceiroId: parceiro.id })
      .then(r => setLista({ itens: r.operadores, carregando: false, erro: null }))
      .catch(e => setLista({ itens: [], carregando: false, erro: e.message }));
  }, [parceiro.id]);
  useEffect(() => { carregar(); }, [carregar]);

  const definir = async (mail, activo) => {
    setErro(null); setOcupado(true);
    try {
      await api.definirOperador({ parceiroId: parceiro.id, email: mail, activo, motivo: motivo.trim() });
      aviso.ok(activo ? 'Operador activado.' : 'Operador desactivado.');
      if (activo) setEmail('');
      carregar();
    } catch (x) { setErro(x.message); }
    setOcupado(false);
  };

  return (
    <Modal titulo={`Operadores de balcão · ${parceiro.nome}`} onFechar={aoFechar} fechavel={!ocupado} rodape={<button type="button" className="botao" onClick={aoFechar}>Fechar</button>}>
      <div className="pilha">
        <div className="nota">A pessoa tem de ter conta na app com o email verificado. Depois de a acrescentares, entra neste back-office com a mesma conta e vê só o «Balcão».</div>
        {lista.carregando ? <Carregando /> : lista.erro ? <div className="nota perigo" role="alert">{lista.erro}</div> : !lista.itens.length ? <Vazio>Ainda não há operadores.</Vazio> : (
          <div className="tabela-caixa"><table>
            <thead><tr><th>Operador</th><th>Desde</th><th>Estado</th><th /></tr></thead>
            <tbody>{lista.itens.map(o => (
              <tr key={o.uid}>
                <td><strong>{o.email ?? o.uid}</strong>{o.nome ? <div className="mudo pequeno">{o.nome}</div> : null}</td>
                <td>{dataHora(o.desdeEmMs)}</td>
                <td><Selo tom={o.activo ? 'ok' : 'aviso'}>{o.activo ? 'Activo' : 'Desactivado'}</Selo></td>
                <td className="acoes"><button type="button" className="botao pequeno" disabled={ocupado || !motivo.trim()} title={motivo.trim() ? '' : 'Escreve o motivo abaixo'} onClick={() => definir(o.email, !o.activo)}>{o.activo ? 'Desactivar' : 'Reactivar'}</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Texto rotulo="Email do novo operador" tipo="email" valor={email} onMudar={setEmail} placeholder="balcao@parceiro.ao" />
        <Motivo valor={motivo} onMudar={setMotivo} obrigatorio />
        {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
        <button type="button" className="botao primario" disabled={ocupado || !email.includes('@') || motivo.trim().length < 3} onClick={() => definir(email.trim(), true)}>Adicionar operador</button>
      </div>
    </Modal>
  );
}

function Formulario({ inicial, id, aoFechar, aoGuardar }) {
  const [f, setF] = useState(inicial);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(null);
  const [a_enviar, setEnviar] = useState(false);
  const mudar = c => v => setF(x => ({ ...x, [c]: v }));

  const submeter = async e => {
    e.preventDefault();
    setErro(null);
    if (f.nome.trim().length < 2) return setErro('Escreve o nome do parceiro.');
    setEnviar(true);
    try {
      await aoGuardar({ id, dados: parceiroParaDados(f), motivo: motivo.trim() || null });
      aoFechar();
    } catch (x) { setErro(x.message); setEnviar(false); }
  };

  return (
    <Modal titulo={id ? 'Editar parceiro' : 'Novo parceiro'} onFechar={aoFechar} fechavel={!a_enviar}
      rodape={(<><button type="button" className="botao" onClick={aoFechar} disabled={a_enviar}>Cancelar</button><button type="submit" form="form-parceiro" className="botao primario" disabled={a_enviar}>{a_enviar ? 'A guardar…' : 'Guardar'}</button></>)}>
      <form id="form-parceiro" className="pilha" onSubmit={submeter} noValidate>
        <Texto rotulo="Nome" valor={f.nome} onMudar={mudar('nome')} obrigatorio maxLength={60} />
        <Seleccao rotulo="Categoria" valor={f.categoria} onMudar={mudar('categoria')} opcoes={CATEGORIAS_PARCEIRO} />
        <AreaTexto rotulo="Descrição" valor={f.descricao} onMudar={mudar('descricao')} maxLength={400} rows={3} />
        <Texto rotulo="Logótipo (endereço https)" tipo="url" valor={f.logoUrl} onMudar={mudar('logoUrl')} placeholder="https://…" ajuda="Opcional. Sem logótipo, a app desenha um com a cor e o ícone abaixo." />
        <div className="grelha grelha-2">
          <Campo rotulo="Cor da marca">{id => <input id={id} type="color" value={f.cor} onChange={e => mudar('cor')(e.target.value.toUpperCase())} />}</Campo>
          <Texto rotulo="Ícone (nome MaterialCommunityIcons)" valor={f.icone} onMudar={mudar('icone')} maxLength={40} ajuda="Ex.: dumbbell, bike, shoe-sneaker, heart-pulse" />
        </div>
        <Seleccao rotulo="Estado" valor={f.estado} onMudar={mudar('estado')} opcoes={ESTADOS_SIMPLES} ajuda="Inactivo: o parceiro e as suas recompensas deixam de aparecer na app (e o patrocínio pára)." />
        <fieldset className="pilha" style={{ border: '1px solid var(--borda)', borderRadius: 10, padding: 12 }}>
          <legend><strong>Actividades patrocinadas</strong></legend>
          <label className="linha" style={{ gap: 8 }}>
            <input type="checkbox" checked={f.patrocinioActivo} onChange={e => mudar('patrocinioActivo')(e.target.checked)} />
            Este parceiro patrocina actividades: quem treina no período recebe o bónus (por omissão ×1,5, ver «Regras de pontos»)
          </label>
          {f.patrocinioActivo ? (
            <>
              <div className="grelha grelha-2">
                <Texto rotulo="Desde" tipo="datetime-local" valor={f.patrocinioInicio} onMudar={mudar('patrocinioInicio')} ajuda="Opcional. Hora de Luanda." />
                <Texto rotulo="Até" tipo="datetime-local" valor={f.patrocinioFim} onMudar={mudar('patrocinioFim')} ajuda="Opcional (máx. 366 dias). Sem data, vale até desligares." />
              </div>
              <Marcas rotulo="Tipos de actividade" valor={f.patrocinioTipos} onMudar={mudar('patrocinioTipos')} opcoes={Object.fromEntries(TIPOS_PATROCINIO.map(t => [t, { CORRIDA: 'Corrida', CICLISMO: 'Ciclismo', CAMINHADA: 'Caminhada' }[t]]))} ajuda="Todos marcados = qualquer actividade. Conta o momento em que a actividade terminou." />
            </>
          ) : null}
        </fieldset>
        <Motivo valor={motivo} onMudar={setMotivo} />
        {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
      </form>
    </Modal>
  );
}

export default function PaginaParceiros() {
  const { itens, carregando, erro, recarregar } = useColeccao('parceiros', { ordenarPor: 'actualizadoEm' });
  const aviso = useAviso();
  const [edicao, setEdicao] = useState(null);
  const [eliminar, setEliminar] = useState(null);
  const [operadores, setOperadores] = useState(null);

  const guardar = async ({ id, dados, motivo }) => {
    const r = await api.guardarEntidade({ tipo: 'parceiro', id, dados, motivo });
    aviso.ok(r.resultado === 'SEM_ALTERACOES' ? 'Sem alterações.' : id ? 'Parceiro actualizado.' : 'Parceiro criado.');
    recarregar();
  };

  return (
    <>
      <Cabecalho titulo="Parceiros" descricao="As marcas que oferecem recompensas na Fezada.">
        <button type="button" className="botao primario" onClick={() => setEdicao({ id: null, inicial: parceiroVazio() })}>+ Novo parceiro</button>
      </Cabecalho>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !itens.length ? <div className="tabela-caixa"><Vazio>Ainda não há parceiros.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Parceiro</th><th>Categoria</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {itens.map(p => (
                <tr key={p.id}>
                  <td><div className="linha"><Logo nome={p.nome} cor={p.logo?.cor} url={p.logoUrl} /><div><strong>{p.nome}</strong><div className="mudo pequeno">{(p.descricao ?? '').slice(0, 70)}</div></div></div></td>
                  <td>{CATEGORIAS_PARCEIRO[p.categoria] ?? p.categoria}</td>
                  <td>
                    <Selo tom={p.estado === 'ACTIVO' ? 'ok' : 'aviso'}>{ESTADOS_SIMPLES[p.estado] ?? p.estado}</Selo>
                    {situacaoPatrocinio(p) ? <div style={{ marginTop: 4 }}><Selo tom={situacaoPatrocinio(p).tom}>{situacaoPatrocinio(p).rotulo}</Selo></div> : null}
                  </td>
                  <td className="acoes">
                    <button type="button" className="botao pequeno" onClick={() => setEdicao({ id: p.id, inicial: parceiroParaForm(p) })}>Editar</button>{' '}
                    <button type="button" className="botao pequeno" onClick={() => setOperadores(p)}>Operadores</button>{' '}
                    <button type="button" className="botao pequeno" onClick={async () => { try { await guardar({ id: p.id, dados: { ...parceiroParaDados(parceiroParaForm(p)), estado: p.estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO' }, motivo: p.estado === 'ACTIVO' ? 'Parceiro desactivado' : 'Parceiro reactivado' }); } catch (e) { aviso.erro(e.message); } }}>
                      {p.estado === 'ACTIVO' ? 'Desactivar' : 'Activar'}
                    </button>{' '}
                    {p.estado !== 'ACTIVO' ? <button type="button" className="botao pequeno perigo" onClick={() => setEliminar(p)}>Eliminar</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edicao ? <Formulario inicial={edicao.inicial} id={edicao.id} aoFechar={() => setEdicao(null)} aoGuardar={guardar} /> : null}
      {operadores ? <Operadores parceiro={operadores} aoFechar={() => setOperadores(null)} /> : null}
      {eliminar ? (
        <ConfirmarMotivo titulo={`Eliminar “${eliminar.nome}”`} descricao="Só é possível se o parceiro já não tiver recompensas nem operadores." rotuloConfirmar="Eliminar" perigo
          aoFechar={() => setEliminar(null)}
          aoConfirmar={async motivo => { await api.eliminarEntidade({ tipo: 'parceiro', id: eliminar.id, motivo }); aviso.ok('Parceiro eliminado.'); recarregar(); }} />
      ) : null}
    </>
  );
}
