'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PAPEIS, ROTULO_PAPEL } from '@/lib/constantes';
import { Cabecalho, Carregando, ErroLeitura } from '@/components/Estado';
import { Selo, Texto } from '@/components/Campos';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

function Papeis({ valor, onMudar, desactivar = [] }) {
  return (
    <div className="pilha-p" role="group" aria-label="Papéis">
      {Object.entries(PAPEIS).map(([k, p]) => (
        <label key={k} className="linha" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={valor[k] === true} disabled={desactivar.includes(k)} onChange={e => onMudar({ ...valor, [k]: e.target.checked })} />
          <span><strong>{p.rotulo}</strong><br /><span className="mudo pequeno">{p.ajuda}</span></span>
        </label>
      ))}
    </div>
  );
}

export default function PaginaEquipa() {
  const { eu } = useAuth();
  const aviso = useAviso();
  const [equipa, setEquipa] = useState(null);
  const [erro, setErro] = useState(null);
  const [edicao, setEdicao] = useState(null); // { email, papeis, novo }

  const carregar = useCallback(async () => {
    setErro(null);
    try { setEquipa((await api.listarEquipa()).equipa); } catch (e) { setErro(e.message); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  return (
    <>
      <Cabecalho titulo="Equipa e papéis" descricao="Quem pode entrar neste painel e o que pode fazer. A pessoa tem de ter conta na app (com o email verificado) e terminar sessão e entrar de novo para os papéis valerem.">
        <button type="button" className="botao primario" onClick={() => setEdicao({ email: '', papeis: {}, novo: true })}>+ Dar acesso</button>
      </Cabecalho>
      {erro ? <ErroLeitura erro={erro} aoTentar={carregar} /> : !equipa ? <Carregando /> : (
        <div className="tabela-caixa">
          <table>
            <thead><tr><th>Pessoa</th><th>Papéis</th><th /></tr></thead>
            <tbody>
              {equipa.map(m => (
                <tr key={m.uid}>
                  <td><strong>{m.email}</strong>{m.uid === eu.uid ? <span className="mudo pequeno"> (tu)</span> : null}{m.desactivada ? <> <Selo tom="perigo">conta desactivada</Selo></> : null}</td>
                  <td>{Object.keys(m.papeis).map(p => <Selo key={p} tom={p === 'admin' ? 'marca' : 'info'}>{ROTULO_PAPEL[p] ?? p}</Selo>)}</td>
                  <td className="acoes"><button type="button" className="botao pequeno" onClick={() => setEdicao({ email: m.email, papeis: m.papeis, novo: false, proprio: m.uid === eu.uid })}>Alterar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edicao ? (
        <ConfirmarMotivo
          titulo={edicao.novo ? 'Dar acesso ao painel' : `Papéis de ${edicao.email}`}
          rotuloConfirmar="Guardar papéis"
          aoFechar={() => setEdicao(null)}
          aoConfirmar={async motivo => {
            await api.definirPapeis({ email: edicao.email, papeis: edicao.papeis, motivo });
            aviso.ok('Papéis actualizados. A pessoa tem de entrar de novo.');
            await carregar();
          }}
        >
          {edicao.novo ? <Texto rotulo="Email da conta" tipo="email" valor={edicao.email} onMudar={v => setEdicao(e => ({ ...e, email: v }))} obrigatorio ajuda="Tem de ser uma conta existente com o email verificado." /> : null}
          <Papeis valor={edicao.papeis} onMudar={p => setEdicao(e => ({ ...e, papeis: p }))} desactivar={edicao.proprio ? ['admin'] : []} />
          {edicao.proprio ? <div className="nota">Não podes retirar o teu próprio papel de administrador.</div> : null}
          <div className="nota aviso">Sem nenhum papel marcado, a pessoa perde o acesso ao painel.</div>
        </ConfirmarMotivo>
      ) : null}
    </>
  );
}
