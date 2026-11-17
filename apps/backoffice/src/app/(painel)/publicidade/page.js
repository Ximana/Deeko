'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useColeccao } from '@/lib/dados';
import { ESTADOS_SIMPLES } from '@/lib/constantes';
import { anuncioParaDados, anuncioParaForm, anuncioVazio, primeiroAnuncio, situacaoAnuncio } from '@/lib/entidades';
import { soData } from '@/lib/formatos';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Motivo, Selo, Seleccao, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

function Formulario({ inicial, original, aoFechar, aoGuardar }) {
  const editar = !!original;
  const [f, setF] = useState(inicial);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(null);
  const [a_enviar, setEnviar] = useState(false);
  const mudar = c => v => setF(x => ({ ...x, [c]: v }));

  const submeter = async e => {
    e.preventDefault();
    setErro(null);
    if (f.anunciante.trim().length < 2) return setErro('Indica o anunciante.');
    if (f.texto.trim().length < 3) return setErro('Escreve o texto do anúncio.');
    if (f.link.trim() && !/^(https:\/\/\S+|mailto:\S+@\S+\.\S+)$/i.test(f.link.trim())) return setErro('O link tem de começar por https:// ou mailto:.');
    if (f.inicio && f.fim && f.fim <= f.inicio) return setErro('O fim tem de ser depois do início.');
    if (editar && motivo.trim().length < 5) return setErro('Indica o motivo da alteração (mínimo 5 caracteres).');
    setEnviar(true);
    try {
      await aoGuardar({ id: editar ? original.id : null, dados: anuncioParaDados(f), motivo: motivo.trim() || null });
      aoFechar();
    } catch (x) { setErro(x.message); setEnviar(false); }
  };

  return (
    <Modal titulo={editar ? `Editar anúncio de ${original.anunciante}` : 'Novo anúncio'} onFechar={aoFechar} fechavel={!a_enviar}
      rodape={(<><button type="button" className="botao" onClick={aoFechar} disabled={a_enviar}>Cancelar</button><button type="submit" form="form-anuncio" className="botao primario" disabled={a_enviar}>{a_enviar ? 'A guardar…' : 'Guardar'}</button></>)}>
      <form id="form-anuncio" className="pilha" onSubmit={submeter} noValidate>
        <Texto rotulo="Anunciante" valor={f.anunciante} onMudar={mudar('anunciante')} obrigatorio maxLength={60} ajuda="Só para ti (não aparece na app)." />
        <Texto rotulo="Texto da faixa" valor={f.texto} onMudar={mudar('texto')} obrigatorio maxLength={80} ajuda="Uma linha, até 80 caracteres: é o que aparece abaixo do menu da app." />
        <Texto rotulo="Link (opcional)" valor={f.link} onMudar={mudar('link')} maxLength={2048} placeholder="https://… ou mailto:…" ajuda="Abre ao tocar na faixa. Só https:// ou mailto:. Vazio = a faixa não leva a lado nenhum." />
        <div className="grelha grelha-2">
          <Texto rotulo="Começa em (opcional)" tipo="datetime-local" valor={f.inicio} onMudar={mudar('inicio')} ajuda="Hora de Luanda." />
          <Texto rotulo="Termina em (opcional)" tipo="datetime-local" valor={f.fim} onMudar={mudar('fim')} />
          <Texto rotulo="Ordem" tipo="number" valor={f.ordem} onMudar={mudar('ordem')} min="0" max="99" step="1" ajuda="A app mostra UM anúncio de cada vez: o de menor ordem que esteja a decorrer." />
          <Seleccao rotulo="Estado" valor={f.estado} onMudar={mudar('estado')} opcoes={ESTADOS_SIMPLES} />
        </div>
        {editar ? <Motivo valor={motivo} onMudar={setMotivo} obrigatorio /> : null}
        {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
      </form>
    </Modal>
  );
}

export default function PaginaPublicidade() {
  const { itens, carregando, erro, recarregar } = useColeccao('anuncios', { ordenarPor: 'ordem', sentido: 'asc' });
  const aviso = useAviso();
  const [edicao, setEdicao] = useState(null);
  const [apagar, setApagar] = useState(null);
  const agora = Date.now();
  const primeiro = primeiroAnuncio(itens, agora);

  const guardar = async ({ id, dados, motivo }) => {
    const r = await api.guardarEntidade({ tipo: 'anuncio', id, dados, motivo });
    aviso.ok(r.resultado === 'SEM_ALTERACOES' ? 'Sem alterações.' : 'Anúncio guardado.');
    recarregar();
  };

  return (
    <>
      <Cabecalho titulo="Publicidade" descricao="Faixa «Publicite aqui!» da app. Quem tem subscrição activa não a vê. A app mostra um anúncio de cada vez; sem nenhum a decorrer, aparece o texto da casa.">
        <button type="button" className="botao primario" onClick={() => setEdicao({ inicial: anuncioVazio(), original: null })}>+ Novo anúncio</button>
      </Cabecalho>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !itens.length ? (
        <div className="tabela-caixa"><Vazio>Ainda não há anúncios: a app mostra o texto da casa («Publicite aqui!»).</Vazio></div>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Anunciante</th><th>Texto</th><th>Período</th><th className="direita">Ordem</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {itens.map(a => {
                const s = situacaoAnuncio(a, agora, primeiro?.id);
                return (
                  <tr key={a.id}>
                    <td><strong>{a.anunciante}</strong>{a.link ? <div className="mudo pequeno">{a.link}</div> : null}</td>
                    <td>{a.texto}</td>
                    <td className="pequeno">{a.inicio ? soData(a.inicio) : '—'} → {a.fim ? soData(a.fim) : 'sem fim'}</td>
                    <td className="direita">{a.ordem ?? 0}</td>
                    <td><Selo tom={s.tom}>{s.rotulo}</Selo></td>
                    <td className="acoes">
                      <button type="button" className="botao pequeno" onClick={() => setEdicao({ inicial: anuncioParaForm(a), original: a })}>Editar</button>{' '}
                      {a.estado !== 'ACTIVO' ? <button type="button" className="botao pequeno perigo" onClick={() => setApagar(a)}>Eliminar</button> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {edicao ? <Formulario inicial={edicao.inicial} original={edicao.original} aoFechar={() => setEdicao(null)} aoGuardar={guardar} /> : null}
      {apagar ? (
        <ConfirmarMotivo titulo={`Eliminar o anúncio de ${apagar.anunciante}`} descricao="Só se eliminam anúncios inactivos. Isto não se desfaz." rotuloConfirmar="Eliminar" perigo
          aoConfirmar={async motivo => { await api.eliminarEntidade({ tipo: 'anuncio', id: apagar.id, motivo }); aviso.ok('Anúncio eliminado.'); recarregar(); }}
          aoFechar={() => setApagar(null)} />
      ) : null}
    </>
  );
}
