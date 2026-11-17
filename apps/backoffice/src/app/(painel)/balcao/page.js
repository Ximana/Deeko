'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { dataHora, numero } from '@/lib/formatos';
import { ESTADOS_RESGATE, TOM_RESGATE } from '@/lib/constantes';
import { normalizarCodigo, veredictoDoBalcao } from '@/lib/fezada';
import { Cabecalho, Carregando, Vazio } from '@/components/Estado';
import { Selo } from '@/components/Campos';
import LeitorQr, { leitorQrDisponivel } from '@/components/LeitorQr';
import { useAviso } from '@/components/Avisos';

/**
 * Balcão do parceiro (Fase 10): lê o QR (ou digita o código) do cliente, confere o que ele resgatou e confirma.
 * Só o servidor decide (`adminConsultarResgate` / `adminValidarResgate`): um operador só vê códigos do SEU parceiro e
 * falhas seguidas bloqueiam a conta uns minutos. Aqui não há nada para falsificar.
 */
function Ficha({ resgate }) {
  return (
    <dl className="ficha">
      <div><dt>Recompensa</dt><dd><strong>{resgate.titulo}</strong></dd></div>
      <div><dt>Parceiro</dt><dd>{resgate.parceiroNome ?? '—'}</dd></div>
      <div><dt>Cliente</dt><dd>{resgate.utilizadorNome ?? '—'}</dd></div>
      <div><dt>Código</dt><dd><code>{resgate.codigo}</code></dd></div>
      <div><dt>Pontos</dt><dd>{numero(resgate.pontos)}</dd></div>
      <div><dt>Válido até</dt><dd>{dataHora(resgate.validoAteMs)}</dd></div>
      {resgate.utilizadoEmMs ? <div><dt>Utilizado em</dt><dd>{dataHora(resgate.utilizadoEmMs)}</dd></div> : null}
      {resgate.condicoes ? <div><dt>Condições</dt><dd>{resgate.condicoes}</dd></div> : null}
      <div><dt>Estado</dt><dd><Selo tom={TOM_RESGATE[resgate.estado]}>{ESTADOS_RESGATE[resgate.estado] ?? resgate.estado}</Selo></dd></div>
    </dl>
  );
}

export default function PaginaBalcao() {
  const aviso = useAviso();
  const [texto, setTexto] = useState('');
  const [camara, setCamara] = useState(false);
  const [metodo, setMetodo] = useState('CODIGO');
  const [consulta, setConsulta] = useState(null); // { resgate }
  const [validado, setValidado] = useState(null); // 'VALIDADO' | 'JA_UTILIZADO'
  const [erro, setErro] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [recentes, setRecentes] = useState({ itens: [], carregando: true });
  const entrada = useRef(null);

  const carregarRecentes = useCallback(() => {
    api.balcaoRecentes()
      .then(r => setRecentes({ itens: r.resgates, carregando: false }))
      .catch(() => setRecentes({ itens: [], carregando: false }));
  }, []);
  useEffect(() => { carregarRecentes(); }, [carregarRecentes]);

  const limpar = () => { setTexto(''); setConsulta(null); setValidado(null); setErro(null); setMetodo('CODIGO'); setTimeout(() => entrada.current?.focus(), 0); };

  const consultar = async (bruto, via = 'CODIGO') => {
    setErro(null); setConsulta(null); setValidado(null);
    const codigo = normalizarCodigo(bruto);
    if (!codigo) return setErro('Código inválido: são 10 letras e números (DEEKO-XXXXX-XXXXX).');
    setTexto(codigo); setMetodo(via); setOcupado(true);
    try { setConsulta(await api.consultarResgate({ codigo })); } catch (e) { setErro(e.message); }
    setOcupado(false);
  };

  const confirmar = async () => {
    setOcupado(true); setErro(null);
    try {
      const r = await api.validarResgate({ codigo: consulta.resgate.codigo, metodo });
      setConsulta({ resgate: r.resgate }); setValidado(r.resultado);
      if (r.resultado === 'VALIDADO') aviso.ok('Resgate validado.');
      carregarRecentes();
    } catch (e) { setErro(e.message); }
    setOcupado(false);
  };

  const veredicto = validado === 'VALIDADO'
    ? { pode: false, tom: 'ok', texto: 'VALIDADO. Pode entregar o benefício.' }
    : validado === 'JA_UTILIZADO' ? { pode: false, tom: 'aviso', texto: 'Este código JÁ FOI USADO. Não entregues nada.' } : veredictoDoBalcao(consulta?.resgate);

  return (
    <>
      <Cabecalho titulo="Balcão" descricao="Valida o código ou o QR que o cliente mostra na app (Fezada › Meus resgates)." />
      <div className="grelha grelha-2" style={{ alignItems: 'start' }}>
        <section className="cartao pilha">
          <form className="pilha" onSubmit={e => { e.preventDefault(); consultar(texto); }}>
            <label htmlFor="codigo-balcao"><strong>Código do resgate</strong></label>
            <input id="codigo-balcao" ref={entrada} value={texto} onChange={e => setTexto(e.target.value)} placeholder="DEEKO-XXXXX-XXXXX" autoCapitalize="characters" autoComplete="off" autoFocus
              style={{ fontSize: 20, letterSpacing: 1 }} />
            <div className="linha" style={{ gap: 8 }}>
              <button type="submit" className="botao primario" disabled={ocupado || !texto.trim()}>Verificar</button>
              {leitorQrDisponivel() ? <button type="button" className="botao" onClick={() => setCamara(c => !c)}>{camara ? 'Fechar câmara' : 'Ler QR'}</button> : null}
              {(consulta || erro || texto) ? <button type="button" className="botao" onClick={limpar}>Limpar</button> : null}
            </div>
            {!leitorQrDisponivel() ? <div className="mudo pequeno">Este browser não lê QR: digita o código que aparece por baixo do QR do cliente.</div> : null}
          </form>
          {camara ? <LeitorQr aoFechar={() => setCamara(false)} aoLer={t => { setCamara(false); consultar(t, 'QR'); }} /> : null}
          {ocupado ? <Carregando texto="A verificar…" /> : null}
          {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
          {consulta ? (
            <div className="pilha" aria-live="polite">
              {veredicto ? <div className={`nota ${veredicto.tom}`} role="status" style={{ fontWeight: 700 }}>{veredicto.texto}</div> : null}
              <Ficha resgate={consulta.resgate} />
              {veredicto?.pode && !validado ? <button type="button" className="botao primario" disabled={ocupado} onClick={confirmar}>Confirmar entrega</button> : null}
              {validado ? <button type="button" className="botao" onClick={limpar}>Próximo cliente</button> : null}
            </div>
          ) : null}
        </section>

        <section className="cartao pilha">
          <h2 style={{ margin: 0, fontSize: 16 }}>As minhas últimas validações</h2>
          {recentes.carregando ? <Carregando /> : !recentes.itens.length ? <Vazio>Ainda não validaste nenhum resgate.</Vazio> : (
            <div className="tabela-caixa"><table>
              <thead><tr><th>Quando</th><th>Recompensa</th><th>Cliente</th></tr></thead>
              <tbody>{recentes.itens.map(r => (
                <tr key={r.id}><td>{dataHora(r.utilizadoEmMs)}</td><td>{r.titulo}</td><td>{r.utilizadorNome ?? '—'}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      </div>
    </>
  );
}
