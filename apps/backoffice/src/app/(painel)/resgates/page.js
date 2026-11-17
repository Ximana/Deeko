'use client';
import { useMemo, useState } from 'react';
import { limit, orderBy, query, where } from 'firebase/firestore';
import { api } from '@/lib/api';
import { useConsulta } from '@/lib/dados';
import { dataHora, numero } from '@/lib/formatos';
import { ESTADOS_RESGATE, TOM_RESGATE } from '@/lib/constantes';
import { estadoEfectivo, filtrarResgates, podeCancelarResgate, resumirResgates } from '@/lib/fezada';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Selo, Seleccao, Texto } from '@/components/Campos';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

/** Resgates da Fezada: o que os utilizadores trocaram, o que já foi usado e o que expirou. Cancelar devolve os pontos (Function + auditoria). */
export default function PaginaResgates() {
  const aviso = useAviso();
  const [estado, setEstado] = useState('');
  const [termo, setTermo] = useState('');
  const [cancelar, setCancelar] = useState(null);
  const r = useConsulta('resgates', col => query(col, orderBy('criadoEm', 'desc'), limit(300)));
  const agora = Date.now();
  const visiveis = useMemo(() => filtrarResgates(r.itens, { estado, termo }, agora), [r.itens, estado, termo]); // eslint-disable-line react-hooks/exhaustive-deps
  const resumo = useMemo(() => resumirResgates(r.itens, agora), [r.itens]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <Cabecalho titulo="Resgates" descricao="O que foi trocado na Fezada: por usar, utilizado, cancelado e expirado. Os 300 mais recentes." />
      <div className="grelha grelha-4" style={{ marginBottom: 14 }}>
        <div className="cartao"><strong>{numero(resumo.ACTIVO)}</strong><div className="mudo pequeno">Por usar ({numero(resumo.pontosActivos)} pontos)</div></div>
        <div className="cartao"><strong>{numero(resumo.UTILIZADO)}</strong><div className="mudo pequeno">Utilizados</div></div>
        <div className="cartao"><strong>{numero(resumo.CANCELADO)}</strong><div className="mudo pequeno">Cancelados</div></div>
        <div className="cartao"><strong>{numero(resumo.EXPIRADO)}</strong><div className="mudo pequeno">Expirados</div></div>
      </div>
      <div className="linha" style={{ gap: 12, marginBottom: 14, alignItems: 'end' }}>
        <Texto rotulo="Procurar" valor={termo} onMudar={setTermo} placeholder="Código, recompensa, parceiro ou cliente" />
        <Seleccao rotulo="Estado" valor={estado} onMudar={setEstado} opcoes={ESTADOS_RESGATE} vazio="Todos" />
      </div>
      {r.erro ? <ErroLeitura erro={r.erro} aoTentar={r.recarregar} /> : r.carregando ? <Carregando /> : !visiveis.length ? <div className="tabela-caixa"><Vazio>Nenhum resgate encontrado.</Vazio></div> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Quando</th><th>Recompensa</th><th>Cliente</th><th className="direita">Pontos</th><th>Código</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {visiveis.map(x => {
                const e = estadoEfectivo(x, agora);
                return (
                  <tr key={x.id}>
                    <td>{dataHora(x.criadoEm)}<div className="mudo pequeno">válido até {dataHora(x.validoAte)}</div></td>
                    <td><strong>{x.titulo}</strong><div className="mudo pequeno">{x.parceiro?.nome ?? '—'}</div></td>
                    <td>{x.utilizadorNome ?? '—'}</td>
                    <td className="direita">{numero(x.pontos)}</td>
                    <td><code>{x.codigo}</code></td>
                    <td>
                      <Selo tom={TOM_RESGATE[e]}>{ESTADOS_RESGATE[e] ?? e}</Selo>
                      {x.estado === 'UTILIZADO' ? <div className="mudo pequeno">{dataHora(x.utilizadoEm)}</div> : null}
                      {x.estado === 'CANCELADO' ? <div className="mudo pequeno">{x.canceladoPor === 'ADMIN' ? `Equipa: ${x.motivoCancelamento ?? ''}` : 'Pelo utilizador'}</div> : null}
                    </td>
                    <td className="acoes">{podeCancelarResgate(x, agora) ? <button type="button" className="botao pequeno perigo" onClick={() => setCancelar(x)}>Cancelar e devolver pontos</button> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {cancelar ? (
        <ConfirmarMotivo titulo={`Cancelar “${cancelar.titulo}”`} descricao={`Devolve ${numero(cancelar.pontos)} pontos a ${cancelar.utilizadorNome ?? 'o utilizador'}, repõe a unidade na loja e avisa-o. Fica registado na auditoria.`}
          rotuloConfirmar="Cancelar resgate" perigo aoFechar={() => setCancelar(null)}
          aoConfirmar={async motivo => { await api.cancelarResgate({ resgateId: cancelar.id, motivo }); aviso.ok('Resgate cancelado e pontos devolvidos.'); r.recarregar(); }} />
      ) : null}
    </>
  );
}
