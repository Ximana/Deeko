'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { doc, getDoc } from 'firebase/firestore';
import { api } from '@/lib/api';
import { firebase } from '@/lib/firebase';
import { dataHora, numero } from '@/lib/formatos';
import { PERIODOS_RANKING } from '@/lib/constantes';
import { textoDoPeriodo } from '@/lib/moderacao';
import { Cabecalho, Carregando, ErroLeitura, Vazio } from '@/components/Estado';
import { Texto, Selo } from '@/components/Campos';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';

/**
 * Ranking (Fase 7, D9): o que a Function agendada escreveu em `rankings/{periodo}`, com "Recalcular agora" e a
 * CONFERÊNCIA com o livro de pontos de um utilizador - a prova de que o ranking bate com os pontos do livro.
 */
export default function PaginaRanking() {
  const aviso = useAviso();
  const [periodo, setPeriodo] = useState('semanal');
  const [estado, setEstado] = useState({ carregando: true, erro: null, dados: null });
  const [recalcular, setRecalcular] = useState(false);
  const [uid, setUid] = useState('');
  const [conferencia, setConferencia] = useState(null);
  const [aConferir, setAConferir] = useState(false);
  const [erroConferencia, setErroConferencia] = useState(null);

  const carregar = useCallback(async () => {
    setEstado(e => ({ ...e, carregando: true, erro: null }));
    try {
      const s = await getDoc(doc(firebase().bd, 'rankings', periodo));
      setEstado({ carregando: false, erro: null, dados: s.exists() ? s.data() : null });
    } catch (e) {
      setEstado({ carregando: false, erro: e?.code === 'permission-denied' ? 'Sem permissão para ler o ranking.' : e?.message ?? 'Erro a carregar.', dados: null });
    }
  }, [periodo]);
  useEffect(() => { carregar(); setConferencia(null); }, [carregar]);

  const conferir = async linhaUid => {
    const alvo = (linhaUid ?? uid).trim();
    if (!alvo) return;
    setAConferir(true);
    setErroConferencia(null);
    setConferencia(null);
    try {
      setConferencia(await api.conferirRanking({ periodo, uid: alvo }));
    } catch (e) {
      setErroConferencia(e.message);
    } finally {
      setAConferir(false);
    }
  };

  const { dados } = estado;
  return (
    <>
      <Cabecalho titulo="Ranking" descricao="Calculado a partir do livro de pontos: semanal e mensal de hora a hora, geral uma vez por dia. Perfis privados e contas suspensas ficam de fora.">
        <button type="button" className="botao" onClick={carregar}>Actualizar</button>
        <button type="button" className="botao primario" onClick={() => setRecalcular(true)}>Recalcular agora</button>
      </Cabecalho>

      <div className="filtros">
        {Object.entries(PERIODOS_RANKING).map(([k, rotulo]) => (
          <button key={k} type="button" className={`botao${periodo === k ? ' primario' : ''}`} onClick={() => setPeriodo(k)}>{rotulo}</button>
        ))}
      </div>

      {estado.erro ? <ErroLeitura erro={estado.erro} aoTentar={carregar} /> : estado.carregando ? <Carregando /> : !dados ? (
        <div className="tabela-caixa"><Vazio>Ainda não há ranking {PERIODOS_RANKING[periodo].toLowerCase()}. Carrega em “Recalcular agora”.</Vazio></div>
      ) : (
        <div className="pilha">
          <section className="cartao">
            <div className="grelha grelha-4">
              <div><div className="mudo pequeno">Período</div><strong>{textoDoPeriodo(periodo, dados.inicio)}</strong></div>
              <div><div className="mudo pequeno">Classificados</div><strong>{numero(dados.total)}</strong></div>
              <div><div className="mudo pequeno">Actualizado</div><strong>{dataHora(dados.actualizadoEm)}</strong></div>
              <div><div className="mudo pequeno">No top</div><strong>{numero(dados.top?.length ?? 0)}</strong></div>
            </div>
          </section>

          <div className="tabela-caixa">
            <table>
              <thead><tr><th>#</th><th>Atleta</th><th className="direita">Pontos</th><th /></tr></thead>
              <tbody>
                {(dados.top ?? []).slice(0, 50).map(e => (
                  <tr key={e.uid}>
                    <td><strong>{e.posicao}</strong></td>
                    <td><Link href={`/utilizadores/?uid=${e.uid}`}>{e.nome ?? e.uid}</Link></td>
                    <td className="direita">{numero(e.pontos)}</td>
                    <td className="acoes"><button type="button" className="botao pequeno" onClick={() => { setUid(e.uid); conferir(e.uid); }}>Conferir</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <section className="cartao" style={{ marginTop: 16 }}>
        <h2>Conferir com o livro de pontos</h2>
        <p className="mudo">Soma os movimentos do utilizador neste período (sem gastos na Fezada) e compara com o que o ranking guardou.</p>
        <div className="linha" style={{ alignItems: 'flex-end' }}>
          <Texto rotulo="UID do utilizador" valor={uid} onMudar={setUid} placeholder="ex.: 7Hh3k…" />
          <button type="button" className="botao primario" onClick={() => conferir()} disabled={aConferir || !uid.trim()}>{aConferir ? 'A conferir…' : 'Conferir'}</button>
        </div>
        {erroConferencia ? <div className="nota perigo" role="alert">{erroConferencia}</div> : null}
        {conferencia ? (
          <table className="dif" style={{ marginTop: 12 }}>
            <tbody>
              <tr><th>Movimentos no período</th><td>{numero(conferencia.movimentos)}</td></tr>
              <tr><th>Pontos no livro</th><td><strong>{numero(conferencia.pontosLivro)}</strong></td></tr>
              <tr><th>Pontos no ranking</th><td><strong>{conferencia.pontosRanking == null ? '— (sem entrada neste período)' : numero(conferencia.pontosRanking)}</strong></td></tr>
              <tr><th>Posição</th><td>{conferencia.posicao ?? '—'}</td></tr>
              <tr><th>Resultado</th><td>{conferencia.coincide ? <Selo tom="ok">Bate com o livro</Selo> : <Selo tom="perigo">Diferença — o livro mexeu depois do último cálculo? Recalcula e confere de novo.</Selo>}</td></tr>
            </tbody>
          </table>
        ) : null}
      </section>

      {recalcular ? (
        <ConfirmarMotivo
          titulo={`Recalcular o ranking ${PERIODOS_RANKING[periodo].toLowerCase()}`}
          descricao="Volta a somar o livro de pontos e substitui o ranking guardado. Não altera pontos de ninguém."
          rotuloConfirmar="Recalcular"
          aoFechar={() => setRecalcular(false)}
          aoConfirmar={async motivo => {
            const r = await api.recalcularRanking({ periodo, motivo });
            aviso.ok(`Recalculado: ${r.resumo?.[0]?.classificados ?? 0} classificados.`);
            await carregar();
          }}
        />
      ) : null}
    </>
  );
}
