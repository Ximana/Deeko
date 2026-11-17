'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useColeccao } from '@/lib/dados';
import { dataHora, numero } from '@/lib/formatos';
import {
  AJUDA_TIPO, COMUNICADO_VAZIO, ECRAS_COMUNICADO, ESTADOS_COMUNICADO, LIMITES_COMUNICADO, PUBLICOS_COMUNICADO, TIPOS_COMUNICADO,
  paraPedido, resumoAlcance, validarComunicado,
} from '@/lib/notificacoes';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { AreaTexto, Seleccao, Selo, Texto } from '@/components/Campos';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

/**
 * Notificações (Fase 8): comunicados da equipa para a lista in-app e o push dos utilizadores, com o registo do que
 * foi enviado e a quantos chegou. O envio é uma Function (`adminEnviarComunicado`): valida, audita e respeita as
 * preferências de cada utilizador. Este painel nunca escreve no Firestore.
 *
 * As notificações AUTOMÁTICAS (amizades, desafios, conquistas, actividades sinalizadas...) não passam por aqui: são
 * geradas pelas Functions de cada módulo e cada pessoa decide o que recebe nas Definições da app.
 */
function PreVisualizacao({ f }) {
  const titulo = f.titulo.trim() || 'Título do comunicado';
  const mensagem = f.mensagem.trim() || 'A mensagem aparece aqui, tal como no telemóvel.';
  return (
    <div className="cartao" aria-label="Pré-visualização">
      <div className="mudo pequeno">Pré-visualização no telemóvel</div>
      <strong>{titulo}</strong>
      <div>{mensagem}</div>
    </div>
  );
}

function FormularioComunicado({ f, setF, erros }) {
  const campo = nome => valor => setF(a => ({ ...a, [nome]: valor }));
  return (
    <div className="pilha">
      <Seleccao rotulo="Tipo" valor={f.tipo} onMudar={campo('tipo')} opcoes={TIPOS_COMUNICADO} ajuda={AJUDA_TIPO[f.tipo]} erro={erros.tipo} obrigatorio />
      <Seleccao rotulo="Público" valor={f.publico} onMudar={campo('publico')} opcoes={PUBLICOS_COMUNICADO} erro={erros.publico} obrigatorio />
      {f.publico === 'UTILIZADOR' ? (
        <Texto rotulo="UID do utilizador" valor={f.uid} onMudar={campo('uid')} erro={erros.uid} obrigatorio ajuda="Está na ficha do utilizador (secção Utilizadores)." />
      ) : null}
      <Texto rotulo="Título" valor={f.titulo} onMudar={campo('titulo')} erro={erros.titulo} obrigatorio maxLength={LIMITES_COMUNICADO.TITULO + 20} ajuda={`${f.titulo.trim().length}/${LIMITES_COMUNICADO.TITULO}`} />
      <AreaTexto rotulo="Mensagem" valor={f.mensagem} onMudar={campo('mensagem')} erro={erros.mensagem} obrigatorio rows={3} maxLength={LIMITES_COMUNICADO.MENSAGEM + 40} ajuda={`${f.mensagem.trim().length}/${LIMITES_COMUNICADO.MENSAGEM}`} />
      <Seleccao rotulo="Abrir ao tocar" valor={f.ecra} onMudar={campo('ecra')} opcoes={ECRAS_COMUNICADO} erro={erros.ecra} />
      <PreVisualizacao f={f} />
    </div>
  );
}

export default function PaginaNotificacoes() {
  const aviso = useAviso();
  const { itens, carregando, erro } = useColeccao('comunicados', { ordenarPor: 'criadoEm', sentido: 'desc', max: 100 });
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState(COMUNICADO_VAZIO);
  const [erros, setErros] = useState({});

  const abrir = () => { setF(COMUNICADO_VAZIO); setErros({}); setAberto(true); };

  const enviar = async motivo => {
    const e = validarComunicado(f);
    setErros(e);
    if (Object.keys(e).length) throw new Error('Corrige os campos assinalados.');
    const r = await api.enviarComunicado({ ...paraPedido(f), motivo });
    aviso.ok(`Comunicado enviado: ${numero(r.criadas)} notificação(ões) criada(s), ${numero(r.pushEnviados)} push entregue(s).`);
  };

  return (
    <>
      <Cabecalho titulo="Notificações" descricao="Comunicados para a lista de notificações e o push da app. Cada pessoa só recebe o que não desligou nas preferências.">
        <button type="button" className="botao primario" onClick={abrir}>Novo comunicado</button>
      </Cabecalho>

      {erro ? <ErroLeitura erro={erro} /> : carregando ? <Carregando /> : !itens.length ? (
        <div className="tabela-caixa"><Vazio>Ainda não enviaste nenhum comunicado.</Vazio></div>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead>
              <tr><th>Quando</th><th>Comunicado</th><th>Público</th><th>Estado</th><th>Chegou a</th><th>Push</th><th>Enviado por</th></tr>
            </thead>
            <tbody>
              {itens.map(c => {
                const a = resumoAlcance(c);
                const estado = ESTADOS_COMUNICADO[c.estado] ?? { rotulo: c.estado, tom: '' };
                return (
                  <tr key={c.id}>
                    <td className="pequeno">{dataHora(c.criadoEm)}</td>
                    <td>
                      <strong>{c.titulo}</strong> <Selo>{TIPOS_COMUNICADO[c.tipo] ?? c.tipo}</Selo>
                      <div className="mudo pequeno">{c.mensagem}</div>
                      {c.erro ? <div className="pequeno" style={{ color: 'var(--perigo, #b00020)' }}>{c.erro}</div> : null}
                    </td>
                    <td className="pequeno">{c.publico === 'UTILIZADOR' ? <>Utilizador <code>{c.uidAlvo}</code></> : PUBLICOS_COMUNICADO[c.publico] ?? c.publico}</td>
                    <td><Selo tom={estado.tom}>{estado.rotulo}</Selo></td>
                    <td className="pequeno">{numero(a.criadas)} de {numero(a.destinatarios)}{a.desligadas ? <div className="mudo">{numero(a.desligadas)} com este tipo desligado</div> : null}</td>
                    <td className="pequeno">{numero(a.pushEnviados)} entregue(s){a.pushFalhas ? <div className="mudo">{numero(a.pushFalhas)} falha(s)</div> : null}</td>
                    <td className="pequeno mudo">{c.criadoPorEmail ?? c.criadoPor}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {aberto ? (
        <ConfirmarMotivo
          titulo="Novo comunicado"
          descricao={f.publico === 'TODOS' ? 'Vai ser enviado a todos os utilizadores e não se pode desfazer. Confirma o texto antes de enviar.' : undefined}
          rotuloConfirmar="Enviar"
          perigo={f.publico === 'TODOS'}
          aoConfirmar={enviar}
          aoFechar={() => setAberto(false)}
        >
          <FormularioComunicado f={f} setF={setF} erros={erros} />
        </ConfirmarMotivo>
      ) : null}
    </>
  );
}
