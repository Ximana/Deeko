'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useColeccao } from '@/lib/dados';
import { CATEGORIAS_CONQUISTA, ESTADOS_CONQUISTA, ICONES_CONQUISTA, TIPOS_CONQUISTA } from '@/lib/constantes';
import { conquistaParaDados, conquistaParaForm, conquistaVazia } from '@/lib/entidades';
import { numero } from '@/lib/formatos';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { AreaTexto, Motivo, Selo, Seleccao, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

const TOM_ESTADO = { ACTIVO: 'ok', RASCUNHO: '', INACTIVO: 'aviso' };

function FormularioConquista({ inicial, id, aoFechar, aoGuardar }) {
  const [f, setF] = useState(inicial);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(null);
  const [a_enviar, setEnviar] = useState(false);
  const mudar = campo => v => setF(x => ({ ...x, [campo]: v }));
  const tipo = TIPOS_CONQUISTA[f.tipo];

  const submeter = async e => {
    e.preventDefault();
    setErro(null);
    if (f.titulo.trim().length < 3) return setErro('Escreve o título (mínimo 3 letras).');
    if (!f.limiar || Number(f.limiar) <= 0) return setErro('O valor a atingir tem de ser maior do que zero.');
    if (f.cor.trim() && !/^#[0-9A-Fa-f]{6}$/.test(f.cor.trim())) return setErro('A cor tem o formato #RRGGBB (ex.: #E0A800).');
    if (f.imagemUrl.trim() && !/^https:\/\//.test(f.imagemUrl.trim())) return setErro('O endereço da imagem tem de começar por https://');
    setEnviar(true);
    try {
      await aoGuardar({ id, dados: conquistaParaDados(f), motivo: motivo.trim() || null });
      aoFechar();
    } catch (x) {
      setErro(x.message);
      setEnviar(false);
    }
  };

  return (
    <Modal
      titulo={id ? 'Editar conquista' : 'Nova conquista'}
      onFechar={aoFechar}
      fechavel={!a_enviar}
      largo
      rodape={(
        <>
          <button type="button" className="botao" onClick={aoFechar} disabled={a_enviar}>Cancelar</button>
          <button type="submit" form="form-conquista" className="botao primario" disabled={a_enviar}>{a_enviar ? 'A guardar…' : 'Guardar'}</button>
        </>
      )}
    >
      <form id="form-conquista" className="pilha" onSubmit={submeter} noValidate>
        <Texto rotulo="Título" valor={f.titulo} onMudar={mudar('titulo')} obrigatorio maxLength={60} placeholder="Ex.: 7 dias seguidos" />
        <AreaTexto rotulo="Descrição" valor={f.descricao} onMudar={mudar('descricao')} maxLength={200} rows={2} ajuda="Diz ao utilizador como a ganhar." />
        <div className="grelha grelha-2">
          <Seleccao rotulo="O que se mede" valor={f.tipo} onMudar={mudar('tipo')} opcoes={Object.fromEntries(Object.entries(TIPOS_CONQUISTA).map(([k, v]) => [k, v.rotulo]))} />
          <Texto rotulo={`Valor a atingir (${tipo.unidade})`} tipo="number" valor={f.limiar} onMudar={mudar('limiar')} obrigatorio min="0" step={tipo.inteiro ? '1' : '0.1'} />
          <Seleccao rotulo="Ícone" valor={f.icone} onMudar={mudar('icone')} opcoes={Object.fromEntries(ICONES_CONQUISTA.map(i => [i, i]))} />
          <Texto rotulo="Ordem na lista" tipo="number" valor={f.ordem} onMudar={mudar('ordem')} min="0" step="1" ajuda="Menor = primeiro." />
        </div>
        <div className="grelha grelha-2">
          <Seleccao rotulo="Categoria do troféu" valor={f.categoria} onMudar={mudar('categoria')} opcoes={CATEGORIAS_CONQUISTA} ajuda="Define a cor do aro por omissão: bronze, prata, ouro ou especial." />
          <Texto rotulo="Cor personalizada" valor={f.cor} onMudar={mudar('cor')} maxLength={7} placeholder="#E0A800" ajuda="Opcional. Substitui a cor da categoria." />
        </div>
        <Texto rotulo="Imagem (https)" valor={f.imagemUrl} onMudar={mudar('imagemUrl')} maxLength={2048} placeholder="https://…" ajuda="Opcional. Substitui o ícone na app." />
        <AreaTexto rotulo="Mensagem de parabéns" valor={f.mensagem} onMudar={mudar('mensagem')} maxLength={160} rows={2} ajuda="Opcional. Aparece no detalhe quando a pessoa a ganha." />
        <label className="linha"><input type="checkbox" checked={f.oculta} onChange={e => mudar('oculta')(e.target.checked)} /> Conquista surpresa: só aparece na lista depois de ganha</label>
        <Seleccao rotulo="Estado" valor={f.estado} onMudar={mudar('estado')} opcoes={ESTADOS_CONQUISTA} ajuda="Só as ACTIVAS são atribuídas e mostradas. Quem já ganhou uma conquista mantém-na mesmo que a desactives." />
        <div className="nota">
          O servidor atribui a conquista sozinho, na próxima actividade validada de cada utilizador. Os marcos acumulados
          (actividades, km, sequência, desafios) também valem para quem já os tinha; “distância numa só actividade” só avalia actividades novas.
        </div>
        <Motivo valor={motivo} onMudar={setMotivo} />
        {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
      </form>
    </Modal>
  );
}

export default function PaginaConquistas() {
  const { itens, carregando, erro, recarregar } = useColeccao('conquistas', { ordenarPor: 'ordem', sentido: 'asc' });
  const aviso = useAviso();
  const [edicao, setEdicao] = useState(null);
  const [eliminar, setEliminar] = useState(null);

  const guardar = async ({ id, dados, motivo }) => {
    const r = await api.guardarEntidade({ tipo: 'conquista', id, dados, motivo });
    aviso.ok(r.resultado === 'SEM_ALTERACOES' ? 'Sem alterações.' : id ? 'Conquista actualizada.' : 'Conquista criada.');
    recarregar();
  };
  const mudarEstado = async (c, estado) => {
    try {
      await guardar({ id: c.id, dados: { ...conquistaParaDados(conquistaParaForm(c)), estado }, motivo: `Estado → ${ESTADOS_CONQUISTA[estado]}` });
    } catch (e) { aviso.erro(e.message); }
  };

  return (
    <>
      <Cabecalho titulo="Conquistas" descricao="Medalhas que o servidor atribui quando o utilizador atinge um marco. Só as ACTIVAS são atribuídas e mostradas na app.">
        <button type="button" className="botao primario" onClick={() => setEdicao({ id: null, inicial: conquistaVazia() })}>+ Nova conquista</button>
      </Cabecalho>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !itens.length ? <div className="tabela-caixa"><Vazio>Ainda não há conquistas. Cria a primeira (ou corre o script semearConquistas).</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Conquista</th><th>Marco</th><th>Categoria / ícone</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {itens.map(c => (
                <tr key={c.id}>
                  <td><strong>{c.titulo}</strong><div className="mudo pequeno">{c.descricao}</div></td>
                  <td>{TIPOS_CONQUISTA[c.tipo]?.rotulo ?? c.tipo}<div className="mudo pequeno">{numero(c.limiar, 1)} {c.unidade}</div></td>
                  <td className="pequeno">{CATEGORIAS_CONQUISTA[c.categoria] ?? 'Bronze'} · {c.icone}{c.oculta ? ' · surpresa' : ''}</td>
                  <td><Selo tom={TOM_ESTADO[c.estado]}>{ESTADOS_CONQUISTA[c.estado] ?? c.estado}</Selo></td>
                  <td className="acoes">
                    <button type="button" className="botao pequeno" onClick={() => setEdicao({ id: c.id, inicial: conquistaParaForm(c) })}>Editar</button>{' '}
                    {c.estado === 'ACTIVO'
                      ? <button type="button" className="botao pequeno" onClick={() => mudarEstado(c, 'INACTIVO')}>Desactivar</button>
                      : <button type="button" className="botao pequeno" onClick={() => mudarEstado(c, 'ACTIVO')}>Activar</button>}{' '}
                    {c.estado !== 'ACTIVO' ? <button type="button" className="botao pequeno perigo" onClick={() => setEliminar(c)}>Eliminar</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edicao ? <FormularioConquista inicial={edicao.inicial} id={edicao.id} aoFechar={() => setEdicao(null)} aoGuardar={guardar} /> : null}
      {eliminar ? (
        <ConfirmarMotivo
          titulo={`Eliminar “${eliminar.titulo}”`}
          descricao="Quem já ganhou esta conquista continua a vê-la (guarda uma cópia). Esta acção não se desfaz."
          rotuloConfirmar="Eliminar"
          perigo
          aoFechar={() => setEliminar(null)}
          aoConfirmar={async motivo => { await api.eliminarEntidade({ tipo: 'conquista', id: eliminar.id, motivo }); aviso.ok('Conquista eliminada.'); recarregar(); }}
        />
      ) : null}
    </>
  );
}
