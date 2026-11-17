import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { listarPlanosCatalogo } from '../services/firebase/catalogo';
import {
  ORIGEM_PAGAMENTO, cancelarPagamentoServidor, criarPagamentoServidor, enviarComprovativoServidor, enviarFicheiroComprovativo, novoPedidoPagamento,
  observarPagamento, observarPagamentos, observarSubscricao, pedirReembolsoServidor, verificarPagamentoServidor,
} from '../services/firebase/pagamentos';
import { codigoDoErro } from '../services/firebase/erros';
import { subscricaoSimulada } from '../utils/subscricaoSimulada';
import { useAutenticacao } from './ContextoAutenticacao';
import { BENEFICIOS, INTERVALO_VERIFICACAO_MS, PLANOS_PADRAO, USAR_PLANOS_PADRAO_SE_API_FALHAR } from '../config/subscricao';
import {
  estadoDaSubscricao,
  estadoFinal,
  extrairDados,
  msAteAoFim,
  normalizarPagamento,
  normalizarPlano,
  normalizarSubscricao,
  pagamentoEmCurso,
} from '../utils/subscricao';

/**
 * Estado da subscrição do utilizador: planos, subscrição actual, pagamentos e as acções do fluxo de pagamento
 * (Multicaixa Express, referência e transferência). Vive aqui - e não nos ecrãs - para que o resto da app
 * (ex.: o espaço de publicidade) saiba se há subscrição activa.
 *
 * CONTAS REAIS (Fase 11): tudo em TEMPO REAL pelo Firestore (a subscrição e os pagamentos); as acções (criar, cancelar,
 * verificar, comprovativo, reembolso) são Cloud Functions. O PREÇO é decidido no servidor: a app só diz que plano e que método.
 * SESSÃO DEMO (convidado): o "servidor" simulado (utils/subscricaoSimulada.js), sem Firebase.
 *
 * A última subscrição conhecida fica em cache no dispositivo, para os benefícios continuarem a valer sem rede.
 *
 * FASE 12 - coerência: «activa» decide-se pela DATA (`estadoDaSubscricao`), e um temporizador re-avalia no instante do `fim`
 * (e quando a app volta ao 1.º plano), por isso os anúncios voltam à hora certa sem esperar pelo servidor. Depois de reinstalar,
 * a subscrição volta do Firestore: até chegar (`subscricaoPronta`) a faixa não mostra anúncios a quem pode ser subscritor.
 */
const MAX_TEMPORIZADOR_MS = 2 ** 31 - 1; // acima disto o setTimeout dispara logo
const ESPERA_MAX_PRONTA_MS = 8000;
const ContextoSubscricao = createContext(null);

const chaveCache = idUtilizador => `@deeko/subscricao:${idUtilizador}`;

const listaDe = resposta => {
  const dados = extrairDados(resposta);
  return Array.isArray(dados) ? dados : dados?.itens ?? [];
};

// Erros em que o servidor DISSE que não (o pedido nunca vai dar certo tal como está): o próximo toque cria um pedido novo.
const ERROS_DEFINITIVOS = ['app/servidor'];

export function ProvedorSubscricao({ children }) {
  const { utilizador } = useAutenticacao();
  const idUtilizador = utilizador?.id ?? null;
  const simulado = !!idUtilizador && String(idUtilizador).startsWith('demo');

  const [planos, setPlanos] = useState([]);
  const [estadoPlanos, setEstadoPlanos] = useState('idle'); // idle | a_carregar | ok | erro
  const [subscricao, setSubscricao] = useState(null);
  const [pagamentos, setPagamentos] = useState([]);
  const [aCarregar, setACarregar] = useState(false);
  const [subscricaoPronta, setPronta] = useState(false);
  const [relogio, setRelogio] = useState(() => Date.now()); // muda quando uma subscrição activa chega ao fim

  // Evita que uma resposta atrasada de outro utilizador (logout/login) altere o estado.
  const idActual = useRef(idUtilizador);
  idActual.current = idUtilizador;
  // Um «pedidoId» por tentativa: se a rede falhar a meio e o utilizador tocar de novo no mesmo plano/método, repete-se o MESMO
  // pedido e o servidor devolve o mesmo pagamento (nunca dois).
  const pedidoRef = useRef(null);

  const guardarCache = useCallback((id, valor) => {
    if (!id) return;
    AsyncStorage.setItem(chaveCache(id), JSON.stringify(valor)).catch(() => {});
  }, []);

  const carregarPlanos = useCallback(async () => {
    setEstadoPlanos('a_carregar');
    try {
      // Planos e preços: do Firestore (geridos no back-office, Fase 5). O valor cobrado é sempre o que o servidor decide ao criar o pagamento.
      const bruto = simulado ? listaDe(await subscricaoSimulada.listarPlanos()) : await listarPlanosCatalogo();
      const lista = bruto.map(normalizarPlano).filter(Boolean);
      if (!lista.length) throw new Error('Sem planos');
      setPlanos(lista);
      setEstadoPlanos('ok');
    } catch {
      if (USAR_PLANOS_PADRAO_SE_API_FALHAR) {
        setPlanos(PLANOS_PADRAO.map(normalizarPlano));
        setEstadoPlanos('ok');
      } else {
        setEstadoPlanos('erro');
      }
    }
  }, [simulado]);

  // ---------------------------------------------------------------- demo: lê o simulador
  const actualizarDemo = useCallback(async () => {
    const id = idActual.current;
    try {
      const [sub, lista] = await Promise.all([subscricaoSimulada.obterMinha(), subscricaoSimulada.listarPagamentos()]);
      if (idActual.current !== id) return;
      setSubscricao(normalizarSubscricao(extrairDados(sub)));
      setPagamentos(listaDe(lista).map(normalizarPagamento).filter(Boolean));
    } catch {
      // Mantém o que já temos.
    }
  }, []);

  const actualizar = useCallback(async () => {
    if (!simulado) return; // contas reais: já está tudo em tempo real
    setACarregar(true);
    await actualizarDemo();
    setACarregar(false);
  }, [simulado, actualizarDemo]);

  // Ao mudar de utilizador: limpa, lê a cache e (re)liga ao estado actual.
  useEffect(() => {
    setSubscricao(null);
    setPagamentos([]);
    pedidoRef.current = null;
    setPronta(!idUtilizador); // sem sessão não há subscrição à espera
    if (!idUtilizador) return undefined;
    let activo = true;
    const marcarPronta = () => { if (activo) setPronta(true); };
    AsyncStorage.getItem(chaveCache(idUtilizador))
      .then(texto => {
        if (activo && texto) setSubscricao(prev => prev ?? normalizarSubscricao(JSON.parse(texto)));
        if (texto) marcarPronta(); // com cache sabe-se já se é subscritor; sem cache espera-se pelo servidor
      })
      .catch(() => {});
    // Offline e sem cache nenhuma resposta chega: passado um tempo trata-se como «sem subscrição».
    const espera = setTimeout(marcarPronta, ESPERA_MAX_PRONTA_MS);

    if (simulado) {
      actualizarDemo().finally(marcarPronta);
      return () => { activo = false; clearTimeout(espera); };
    }

    // Contas reais: a subscrição e os pagamentos em tempo real. Sem rede, o Firestore serve a cache; os erros mantêm o que há.
    const parar = [
      observarSubscricao(idUtilizador, nova => {
        if (!activo || idActual.current !== idUtilizador) return;
        setSubscricao(nova);
        guardarCache(idUtilizador, nova);
        setPronta(true);
      }, () => {}),
      observarPagamentos(idUtilizador, lista => {
        if (activo && idActual.current === idUtilizador) setPagamentos(lista);
      }, () => {}),
    ];
    return () => {
      activo = false;
      clearTimeout(espera);
      parar.forEach(p => p());
    };
  }, [idUtilizador, simulado, actualizarDemo, guardarCache]);

  const juntarPagamento = useCallback(pagamento => {
    if (pagamento) setPagamentos(actual => [pagamento, ...actual.filter(p => p.id !== pagamento.id)]);
    return pagamento;
  }, []);

  // ---------------------------------------------------------------- acções
  const iniciarPagamento = useCallback(
    // `origem`: SUBSCRICAO (omissão; `origemId` = o plano, `planoId` mantém-se por compatibilidade) ou EVENTO (`origemId` = o evento, Fase 13).
    async ({ origem = ORIGEM_PAGAMENTO.SUBSCRICAO, origemId, planoId, metodo, telefone }) => {
      const alvo = origemId ?? planoId;
      if (simulado) {
        // Só a subscrição tem demo: as inscrições em eventos de exemplo usam o fluxo de demonstração dos próprios ecrãs.
        if (origem !== ORIGEM_PAGAMENTO.SUBSCRICAO) throw new Error('Os pagamentos de eventos só existem em contas reais.');
        const resp = await subscricaoSimulada.criarPagamento({ planoId: alvo, metodo, telefone });
        return juntarPagamento(normalizarPagamento(extrairDados(resp)));
      }
      const chave = `${origem}|${alvo}|${metodo}|${metodo === 'MULTICAIXA_EXPRESS' ? telefone : ''}`;
      if (pedidoRef.current?.chave !== chave) pedidoRef.current = { chave, pedidoId: novoPedidoPagamento() };
      try {
        const r = await criarPagamentoServidor({ origem, origemId: alvo, metodo, telefone, pedidoId: pedidoRef.current.pedidoId });
        pedidoRef.current = null;
        return { id: r.pagamentoId, estado: r.estado };
      } catch (erro) {
        if (ERROS_DEFINITIVOS.includes(codigoDoErro(erro))) pedidoRef.current = null;
        throw erro;
      }
    },
    [simulado, juntarPagamento],
  );

  /**
   * Ouve UM pagamento até ao fim (`aoReceber(pagamento|null)`). Devolve a função que pára.
   * Contas reais: o Firestore avisa no instante em que o webhook o confirma. Demo: pergunta ao simulador periodicamente.
   */
  const ouvirPagamento = useCallback(
    (id, aoReceber, aoErro) => {
      if (!simulado) return observarPagamento(id, aoReceber, aoErro);
      let activo = true;
      const ler = async () => {
        try {
          const p = normalizarPagamento(extrairDados(await subscricaoSimulada.obterPagamento(id)));
          if (!activo) return;
          aoReceber(p);
          if (p && estadoFinal(p.estado)) actualizarDemo();
        } catch (erro) {
          if (activo) aoErro?.(erro);
        }
      };
      ler();
      const intervalo = setInterval(ler, INTERVALO_VERIFICACAO_MS);
      const ap = AppState.addEventListener('change', e => { if (e === 'active') ler(); });
      return () => { activo = false; clearInterval(intervalo); ap.remove(); };
    },
    [simulado, actualizarDemo],
  );

  /** «Já paguei»: pede ao servidor que pergunte ao fornecedor já (o ecrã actualiza sozinho com o resultado). */
  const verificarPagamento = useCallback(
    async id => {
      if (simulado) return juntarPagamento(normalizarPagamento(extrairDados(await subscricaoSimulada.verificarPagamento(id))));
      return verificarPagamentoServidor(id);
    },
    [simulado, juntarPagamento],
  );

  const cancelarPagamento = useCallback(
    async id => {
      if (simulado) return juntarPagamento(normalizarPagamento(extrairDados(await subscricaoSimulada.cancelarPagamento(id))));
      return cancelarPagamentoServidor(id);
    },
    [simulado, juntarPagamento],
  );

  /** Transferência: `dados` = { numeroOperacao, ordenante?, uriFoto? }. Em contas reais a foto do comprovativo é obrigatória. */
  const enviarComprovativo = useCallback(
    async (id, { numeroOperacao, ordenante, uriFoto }) => {
      if (simulado) return juntarPagamento(normalizarPagamento(extrairDados(await subscricaoSimulada.enviarComprovativo(id, { numeroOperacao, ordenante }))));
      const ficheiro = await enviarFicheiroComprovativo(id, uriFoto);
      return enviarComprovativoServidor({ pagamentoId: id, numeroOperacao, ordenante, ficheiro });
    },
    [simulado, juntarPagamento],
  );

  const pedirReembolso = useCallback(
    async (id, motivo) => {
      if (simulado) return juntarPagamento(normalizarPagamento(extrairDados(await subscricaoSimulada.pedirReembolso(id, { motivo }))));
      return pedirReembolsoServidor({ pagamentoId: id, motivo });
    },
    [simulado, juntarPagamento],
  );

  // Re-avalia no instante do fim (uma subscrição de 365 dias excede o máximo de um temporizador: volta a armar-se) e ao voltar à app.
  useEffect(() => {
    const ms = msAteAoFim(subscricao);
    if (ms == null) return undefined;
    const t = setTimeout(() => setRelogio(Date.now()), Math.min(ms + 500, MAX_TEMPORIZADOR_MS));
    return () => clearTimeout(t);
  }, [subscricao, relogio]);
  useEffect(() => {
    const ap = AppState.addEventListener('change', e => { if (e === 'active') setRelogio(Date.now()); });
    return () => ap.remove();
  }, []);

  // `relogio` só entra para forçar o recálculo; o valor é sempre o instante actual.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const estadoSubscricao = useMemo(() => estadoDaSubscricao(subscricao, Date.now()), [subscricao, relogio]);
  const activa = estadoSubscricao === 'ACTIVA';
  /** Só quem tem subscrição ACTIVA tem os benefícios, e só os que existem de facto (`ACTIVO` em BENEFICIOS). */
  const temBeneficio = useCallback(id => activa && BENEFICIOS.some(b => b.id === id && b.estado === 'ACTIVO'), [activa]);
  // `pagamentoPendente` é o da SUBSCRIÇÃO (é o que os ecrãs de planos esperam); os de eventos têm o seu seletor (Fase 13).
  const pagamentoPendente = useMemo(() => pagamentos.find(p => p.origem !== ORIGEM_PAGAMENTO.EVENTO && pagamentoEmCurso(p)) ?? null, [pagamentos]);
  const pagamentoEventoPendente = useCallback(
    eventoId => pagamentos.find(p => p.origem === ORIGEM_PAGAMENTO.EVENTO && p.origemId === eventoId && pagamentoEmCurso(p)) ?? null,
    [pagamentos],
  );

  const value = useMemo(
    () => ({
      simulado,
      planos,
      estadoPlanos,
      subscricao,
      estadoSubscricao,
      subscricaoPronta,
      subscricaoActiva: activa,
      temBeneficio,
      pagamentos,
      pagamentoPendente,
      pagamentoEventoPendente,
      aCarregar,
      carregarPlanos,
      actualizar,
      iniciarPagamento,
      ouvirPagamento,
      verificarPagamento,
      cancelarPagamento,
      enviarComprovativo,
      pedirReembolso,
    }),
    [
      simulado, planos, estadoPlanos, subscricao, estadoSubscricao, subscricaoPronta, activa, temBeneficio, pagamentos, pagamentoPendente, pagamentoEventoPendente, aCarregar,
      carregarPlanos, actualizar, iniciarPagamento, ouvirPagamento, verificarPagamento, cancelarPagamento, enviarComprovativo, pedirReembolso,
    ],
  );

  return <ContextoSubscricao.Provider value={value}>{children}</ContextoSubscricao.Provider>;
}

export function useSubscricao() {
  const ctx = useContext(ContextoSubscricao);
  if (!ctx) throw new Error('useSubscricao deve ser usado dentro de um <ProvedorSubscricao>');
  return ctx;
}

export default ContextoSubscricao;
