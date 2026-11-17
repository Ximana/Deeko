'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useColeccao } from '@/lib/dados';
import { ESTADOS_SIMPLES } from '@/lib/constantes';
import { planoParaDados, planoParaForm, planoVazio } from '@/lib/entidades';
import { kwanzas, numero } from '@/lib/formatos';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { AreaTexto, Motivo, Selo, Seleccao, Texto } from '@/components/Campos';
import Modal from '@/components/Modal';
import { useAviso } from '@/components/Avisos';
import { EM_PRODUCAO } from '@/lib/ambientes';

function Formulario({ inicial, original, aoFechar, aoGuardar }) {
  const editar = !!original;
  const [f, setF] = useState(inicial);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(null);
  const [a_enviar, setEnviar] = useState(false);
  const mudar = c => v => setF(x => ({ ...x, [c]: v }));
  const precoMudou = editar && Number(f.preco) !== Number(original.preco);

  const submeter = async e => {
    e.preventDefault();
    setErro(null);
    if (!editar && !/^[a-z0-9-]{2,30}$/.test(f.id)) return setErro('O código do plano tem 2 a 30 caracteres: letras minúsculas, números e hífen.');
    if (f.nome.trim().length < 2) return setErro('Escreve o nome do plano.');
    if (!f.duracaoDias || Number(f.duracaoDias) < 1) return setErro('Indica a duração em dias.');
    if (f.preco === '' || Number(f.preco) < 0) return setErro('Indica o preço.');
    if (f.precoOriginal !== '' && Number(f.precoOriginal) <= Number(f.preco)) return setErro('O preço antigo tem de ser maior do que o preço actual.');
    if (f.beneficios.split('\n').filter(l => l.trim()).length > 8) return setErro('No máximo 8 benefícios (um por linha).');
    if (motivo.trim().length < 5) return setErro('Indica o motivo da alteração (mínimo 5 caracteres): as alterações de preços ficam sempre auditadas.');
    if (precoMudou && EM_PRODUCAO && !window.confirm(`Vais mudar o preço de ${kwanzas(original.preco)} para ${kwanzas(f.preco)} em PRODUÇÃO. Continuar?`)) return;
    setEnviar(true);
    try {
      await aoGuardar({ id: editar ? original.id : null, dados: planoParaDados(f), motivo: motivo.trim() });
      aoFechar();
    } catch (x) { setErro(x.message); setEnviar(false); }
  };

  return (
    <Modal titulo={editar ? `Editar plano “${original.nome}”` : 'Novo plano'} onFechar={aoFechar} fechavel={!a_enviar}
      rodape={(<><button type="button" className="botao" onClick={aoFechar} disabled={a_enviar}>Cancelar</button><button type="submit" form="form-plano" className="botao primario" disabled={a_enviar}>{a_enviar ? 'A guardar…' : 'Guardar'}</button></>)}>
      <form id="form-plano" className="pilha" onSubmit={submeter} noValidate>
        <Texto rotulo="Código" valor={f.id} onMudar={mudar('id')} disabled={editar} obrigatorio maxLength={30} ajuda={editar ? 'O código não se muda.' : 'Ex.: mensal, trimestral, anual. Não se pode mudar depois.'} />
        <Texto rotulo="Nome" valor={f.nome} onMudar={mudar('nome')} obrigatorio maxLength={40} />
        <div className="grelha grelha-2">
          <Texto rotulo="Duração (dias)" tipo="number" valor={f.duracaoDias} onMudar={mudar('duracaoDias')} obrigatorio min="1" step="1" />
          <Texto rotulo="Preço (Kz)" tipo="number" valor={f.preco} onMudar={mudar('preco')} obrigatorio min="0" step="1" ajuda="Kwanzas, número inteiro." />
          <Texto rotulo="Ordem na lista" tipo="number" valor={f.ordem} onMudar={mudar('ordem')} min="0" max="99" step="1" />
          <Seleccao rotulo="Estado" valor={f.estado} onMudar={mudar('estado')} opcoes={ESTADOS_SIMPLES} ajuda="Inactivo: deixa de ser oferecido a novos subscritores." />
        </div>
        <AreaTexto rotulo="Descrição" valor={f.descricao} onMudar={mudar('descricao')} maxLength={160} rows={2} ajuda="Opcional. Texto de apoio mostrado no cartão do plano." />
        <div className="grelha grelha-2">
          <Texto rotulo="Selo" valor={f.etiqueta} onMudar={mudar('etiqueta')} maxLength={24} placeholder="Mais popular" ajuda="Opcional. Etiqueta no canto do plano." />
          <Texto rotulo="Preço antigo (Kz)" tipo="number" valor={f.precoOriginal} onMudar={mudar('precoOriginal')} min="1" step="1" ajuda="Opcional. Aparece riscado; só visual, cobra-se sempre o preço actual." />
        </div>
        <AreaTexto rotulo="Benefícios (um por linha)" valor={f.beneficios} onMudar={mudar('beneficios')} rows={4} ajuda="Opcional. Até 8 linhas, cada uma até 80 caracteres." />
        <label className="linha"><input type="checkbox" checked={f.destaque} onChange={e => mudar('destaque')(e.target.checked)} /> Destacar este plano na app</label>
        {precoMudou ? <div className="nota aviso">Preço: {kwanzas(original.preco)} → <strong>{kwanzas(f.preco)}</strong>. Quem já subscreveu mantém o que pagou; os novos pagamentos usam o novo preço.</div> : null}
        <Motivo valor={motivo} onMudar={setMotivo} obrigatorio />
        {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
      </form>
    </Modal>
  );
}

export default function PaginaPlanos() {
  const { itens, carregando, erro, recarregar } = useColeccao('planosSubscricao', { ordenarPor: 'ordem', sentido: 'asc' });
  const aviso = useAviso();
  const [edicao, setEdicao] = useState(null);

  const guardar = async ({ id, dados, motivo }) => {
    const r = await api.guardarEntidade({ tipo: 'plano', id, dados, motivo });
    aviso.ok(r.resultado === 'SEM_ALTERACOES' ? 'Sem alterações.' : 'Plano guardado.');
    recarregar();
  };

  return (
    <>
      <Cabecalho titulo="Planos e preços" descricao="Os planos de subscrição mostrados na app. Qualquer alteração exige um motivo e fica na auditoria.">
        <button type="button" className="botao primario" onClick={() => setEdicao({ inicial: planoVazio(), original: null })}>+ Novo plano</button>
      </Cabecalho>
      {erro ? <ErroLeitura erro={erro} aoTentar={recarregar} /> : carregando ? <Carregando /> : !itens.length ? <div className="tabela-caixa"><Vazio>Ainda não há planos. Cria-os aqui (ou corre <code>functions/scripts/semearCatalogo.js</code>). Enquanto não existirem, a app usa os valores de reserva.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Plano</th><th className="direita">Duração</th><th className="direita">Preço</th><th className="direita">Preço/mês</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {itens.map(p => (
                <tr key={p.id}>
                  <td><strong>{p.nome}</strong> {p.destaque ? <Selo tom="marca">Destaque</Selo> : null}<div className="mudo pequeno"><code>{p.id}</code></div></td>
                  <td className="direita">{numero(p.duracaoDias)} dias</td>
                  <td className="direita"><strong>{kwanzas(p.preco)}</strong></td>
                  <td className="direita mudo">{kwanzas(Math.round(p.preco / (p.duracaoDias / 30)))}</td>
                  <td><Selo tom={p.estado === 'ACTIVO' ? 'ok' : 'aviso'}>{ESTADOS_SIMPLES[p.estado] ?? p.estado}</Selo></td>
                  <td className="acoes"><button type="button" className="botao pequeno" onClick={() => setEdicao({ inicial: planoParaForm(p), original: p })}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edicao ? <Formulario inicial={edicao.inicial} original={edicao.original} aoFechar={() => setEdicao(null)} aoGuardar={guardar} /> : null}
    </>
  );
}
