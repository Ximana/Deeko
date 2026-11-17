'use client';
import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { firebase } from '@/lib/firebase';
import { api } from '@/lib/api';
import { GRUPOS_REGRAS, CAMPO_PAGA_TEMPO, REGRAS_OMISSAO, diferencas, estimar, ler, nomeCaminho, paraNumero, pôr, regrasDoDocumento, validarRegras } from '@/lib/regras';
import { dataHora } from '@/lib/formatos';
import { Cabecalho, Carregando, ErroLeitura } from '@/components/Estado';
import { Texto } from '@/components/Campos';
import ConfirmarMotivo from '@/components/ConfirmarMotivo';
import { useAviso } from '@/components/Avisos';
import { EM_PRODUCAO } from '@/lib/ambientes';

export default function PaginaRegras() {
  const aviso = useAviso();
  const [estado, setEstado] = useState({ carregando: true, erro: null });
  const [guardadas, setGuardadas] = useState(null); // regras em vigor (completas)
  const [meta, setMeta] = useState({ versao: REGRAS_OMISSAO.versao, existe: false, actualizadoEm: null });
  const [form, setForm] = useState(null); // valores como texto
  const [erros, setErros] = useState({});
  const [confirmar, setConfirmar] = useState(false);

  const carregar = async () => {
    setEstado({ carregando: true, erro: null });
    try {
      const s = await getDoc(doc(firebase().bd, 'configuracao', 'regrasPontuacao'));
      const regras = regrasDoDocumento(s.exists() ? s.data() : null);
      setGuardadas(regras);
      setMeta({ versao: s.exists() ? s.data().versao ?? 1 : REGRAS_OMISSAO.versao, existe: s.exists(), actualizadoEm: s.exists() ? s.data().actualizadoEm : null });
      const texto = {};
      GRUPOS_REGRAS.forEach(g => g.campos.forEach(c => { texto[nomeCaminho(c.caminho)] = String(ler(regras, c.caminho)); }));
      setForm({ texto, pagaTempo: ler(regras, CAMPO_PAGA_TEMPO) });
      setErros({});
      setEstado({ carregando: false, erro: null });
    } catch (e) {
      setEstado({ carregando: false, erro: e?.code === 'permission-denied' ? 'Sem permissão para ler as regras.' : e.message });
    }
  };
  useEffect(() => { carregar(); }, []);

  if (estado.carregando) return <Carregando />;
  if (estado.erro) return <ErroLeitura erro={estado.erro} aoTentar={carregar} />;

  // Regras que o formulário representa agora (números ou null).
  const actuais = (() => {
    let r = structuredClone(guardadas);
    GRUPOS_REGRAS.forEach(g => g.campos.forEach(c => { r = pôr(r, c.caminho, paraNumero(form.texto[nomeCaminho(c.caminho)])); }));
    return pôr(r, CAMPO_PAGA_TEMPO, form.pagaTempo);
  })();
  const mudancas = diferencas(guardadas, actuais);

  const rever = () => {
    const e = validarRegras(actuais);
    setErros(e);
    if (Object.keys(e).length) return aviso.erro('Corrige os campos assinalados.');
    if (!mudancas.length) return aviso.ok('Não há alterações para guardar.');
    setConfirmar(true);
  };

  const mostrar = v => (typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v));

  return (
    <>
      <Cabecalho titulo="Regras de pontuação" descricao="Quantos pontos vale cada actividade e os limites anti-abuso. A alteração vale para as actividades a partir de agora (não é retroactiva) e fica na auditoria.">
        <span className="selo info">Versão {meta.versao}</span>
        {meta.actualizadoEm ? <span className="mudo pequeno">actualizado em {dataHora(meta.actualizadoEm)}</span> : null}
      </Cabecalho>
      {!meta.existe ? <div className="nota aviso" style={{ marginBottom: 14 }}>Ainda não há regras guardadas: estão em vigor os valores por omissão. Guarda para as fixar.</div> : null}

      <div className="pilha">
        {GRUPOS_REGRAS.map(g => (
          <section key={g.titulo} className="cartao">
            <h2>{g.titulo}</h2>
            <div className="grelha grelha-2">
              {g.campos.map(c => {
                const n = nomeCaminho(c.caminho);
                return (
                  <Texto key={n} rotulo={c.rotulo} tipo="number" valor={form.texto[n]} erro={erros[n]} ajuda={c.ajuda}
                    min={c.min} max={c.max} step={c.passo}
                    onMudar={v => setForm(f => ({ ...f, texto: { ...f.texto, [n]: v } }))} />
                );
              })}
            </div>
            {g.titulo === 'Limites anti-abuso' ? (
              <label className="linha" style={{ marginTop: 14 }}>
                <input type="checkbox" checked={form.pagaTempo} onChange={e => setForm(f => ({ ...f, pagaTempo: e.target.checked }))} />
                Actividades sinalizadas continuam a pagar o tempo (sem distância nem bónus)
              </label>
            ) : null}
          </section>
        ))}

        {!Object.keys(validarRegras(actuais)).length ? (
          <section className="cartao">
            <h2>Exemplo (com estas regras)</h2>
            <p className="mudo">Uma corrida de 5 km em 30 min vale ≈ <strong>{estimar(actuais, 'CORRIDA', 5, 30)}</strong> pontos; uma volta de bicicleta de 20 km em 60 min ≈ <strong>{estimar(actuais, 'CICLISMO', 20, 60)}</strong>. Estimativa sem limites nem bónus.</p>
          </section>
        ) : null}

        <div className="linha">
          <button type="button" className="botao primario" onClick={rever} disabled={!mudancas.length}>Rever e guardar ({mudancas.length} alteraç{mudancas.length === 1 ? 'ão' : 'ões'})</button>
          <button type="button" className="botao" onClick={carregar} disabled={!mudancas.length}>Descartar</button>
        </div>
      </div>

      {confirmar ? (
        <ConfirmarMotivo
          titulo="Confirmar alteração das regras"
          descricao={EM_PRODUCAO ? 'ATENÇÃO: estás em PRODUÇÃO. Isto muda já os pontos que os utilizadores ganham.' : 'Vais alterar o que está em vigor neste ambiente:'}
          rotuloConfirmar="Guardar regras"
          aoFechar={() => setConfirmar(false)}
          aoConfirmar={async motivo => {
            const r = await api.guardarRegras({ regras: actuais, motivo });
            aviso.ok(r.resultado === 'SEM_ALTERACOES' ? 'Sem alterações.' : `Regras guardadas (versão ${r.versao}).`);
            await carregar();
          }}
        >
          <table className="dif">
            <thead><tr><th>Regra</th><th>Antes</th><th>Depois</th></tr></thead>
            <tbody>{mudancas.map(m => <tr key={m.rotulo}><td>{m.rotulo}</td><td className="antes">{mostrar(m.de)}</td><td className="depois">{mostrar(m.para)}</td></tr>)}</tbody>
          </table>
        </ConfirmarMotivo>
      ) : null}
    </>
  );
}
