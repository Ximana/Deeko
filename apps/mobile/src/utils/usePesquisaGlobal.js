import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pesquisarGlobal } from '../services/firebase/pesquisa';
import { agruparResultadosServidor, consultaValida, gruposVazios, limparConsulta, normalizar } from './pesquisa';

/** Espera depois da última tecla antes de perguntar ao servidor (cada pesquisa lê dezenas de documentos). */
export const ATRASO_PESQUISA_MS = 450;

const chaveDe = (consulta, categoria) => `${categoria}|${normalizar(limparConsulta(consulta))}`;

/**
 * Pesquisa no servidor com atraso, descarte de respostas atrasadas e memória da sessão (voltar a um separador já visto não repergunta).
 *
 * @param {{ consulta: string, categoria: string|null, activo: boolean }} args  `categoria` = categoria do SERVIDOR (null = só local)
 * @returns {{ grupos: object, estado: 'PARADO'|'A_PROCURAR'|'PRONTO'|'ERRO', mensagemErro: string|null, repetir: () => void,
 *            porCategoria: Record<string, object> }}
 *   `porCategoria` tem os grupos de cada categoria já carregada (para os números dos separadores).
 */
export function usePesquisaGlobal({ consulta, categoria, activo }) {
  const [estado, setEstado] = useState('PARADO');
  const [mensagemErro, setMensagemErro] = useState(null);
  const [resultados, setResultados] = useState({}); // chave (categoria|consulta) -> grupos
  const resultadosRef = useRef(resultados);
  resultadosRef.current = resultados;
  const pedido = useRef(0);
  const [tentativa, setTentativa] = useState(0);

  const repetir = useCallback(() => {
    setResultados({});
    setTentativa(n => n + 1);
  }, []);

  useEffect(() => {
    const valida = activo && categoria && consultaValida(consulta);
    pedido.current += 1;
    const meu = pedido.current;
    if (!valida) {
      setEstado('PARADO');
      setMensagemErro(null);
      return undefined;
    }
    if (resultadosRef.current[chaveDe(consulta, categoria)]) {
      setEstado('PRONTO');
      setMensagemErro(null);
      return undefined;
    }

    setEstado('A_PROCURAR');
    setMensagemErro(null);
    const temporizador = setTimeout(async () => {
      try {
        const r = await pesquisarGlobal({ consulta, categoria });
        if (pedido.current !== meu) {return;} // já escreveram outra coisa
        setResultados(anterior => ({ ...anterior, [chaveDe(consulta, categoria)]: agruparResultadosServidor(r.resultados) }));
        setEstado('PRONTO');
      } catch (erro) {
        if (pedido.current !== meu) {return;}
        setMensagemErro(erro?.code === 'app/servidor' && erro.message ? erro.message : 'Não foi possível pesquisar agora. Verifica a ligação e tenta de novo.');
        setEstado('ERRO');
      }
    }, ATRASO_PESQUISA_MS);
    return () => clearTimeout(temporizador);
  }, [consulta, categoria, activo, tentativa]);

  const consultaChave = normalizar(limparConsulta(consulta));
  const porCategoria = useMemo(() => {
    const sufixo = `|${consultaChave}`;
    const r = {};
    Object.entries(resultados).forEach(([chave, g]) => {
      if (chave.endsWith(sufixo)) {r[chave.slice(0, chave.length - sufixo.length)] = g;}
    });
    return r;
  }, [resultados, consultaChave]);

  const grupos = (categoria && porCategoria[categoria]) || gruposVazios();
  return { grupos, estado, mensagemErro, repetir, porCategoria };
}

export default usePesquisaGlobal;
