import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { notificacoes as notificacoesDemo } from '../utils/dadosSimulados';
import { useAutenticacao } from './ContextoAutenticacao';
import {
  LIMITE_NAO_LIDAS, TAMANHO_PAGINA_NOTIFICACOES, apagarNotificacao, estadoPermissaoNotificacoes, marcarNotificacaoLida,
  marcarTodasNotificacoesLidas, observarNaoLidas, observarNotificacoes, pedirPermissaoNotificacoes, registarDispositivo,
} from '../services/firebase';
import { registarErro } from '../services/firebase/telemetria';
import { definirContadorIcone, limparNotificacoesMostradas } from '../services/notificacoesPush';
import { abrirDestino, descartarLigacaoPendente } from '../utils/notificacoesLigacao';

/**
 * Notificações da app (Fase 8).
 *
 * A LISTA vive em Firestore (utilizadores/{uid}/notificacoes): criada pelas Cloud Functions, lida aqui em tempo
 * real - o mesmo conteúdo em todos os dispositivos da conta, e o que chega com a app fechada está lá quando se abre.
 * O CONTADOR de não lidas é uma consulta própria (`lida == false`), não uma soma da lista paginada.
 * A conta de DEMONSTRAÇÃO usa a lista de exemplo em memória (não tem Firestore).
 *
 * Também trata da PERMISSÃO de notificações: pergunta uma vez, depois do arranque, com uma explicação antes do
 * pedido do sistema; e regista de novo o dispositivo quando a permissão muda fora da app (definições do telemóvel).
 */
// Sem provedor (ecrãs montados isoladamente, ex.: nos testes) o contexto é "vazio": lista vazia, nada por ler e
// acções que não fazem nada - em vez de rebentar o ecrã que só quer mostrar o sino.
const VALOR_VAZIO = {
  notificacoes: [], naoLidas: 0, aCarregar: false, erro: null, temMais: false, estadoPermissao: 'indefinida',
  carregarMais: () => {}, marcarLida: async () => {}, marcarTodasLidas: async () => {}, apagar: async () => {}, abrir: () => {},
  sincronizarPermissao: async () => 'indefinida',
};
const ContextoNotificacoes = createContext(VALOR_VAZIO);

const chavePerguntado = uid => `@deeko/pushPerguntado/${uid}`;
const ATRASO_PEDIDO_MS = 1500;

/** "3", "99+" - para o distintivo do sino. */
export const rotuloNaoLidas = n => (n > LIMITE_NAO_LIDAS ? `${LIMITE_NAO_LIDAS}+` : String(n));

const SEM_NOTIFICACOES = [];
const demoComDestino = notificacoesDemo.map(n => ({ ...n, params: {}, ecra: null }));

export function ProvedorNotificacoes({ children }) {
  const { utilizador, eDemo, preferencias } = useAutenticacao();
  const uid = utilizador?.id ?? null;
  const real = !!uid && !eDemo;
  const demoActiva = !!uid && !!eDemo;

  const [lista, setLista] = useState([]);
  const [tamanho, setTamanho] = useState(TAMANHO_PAGINA_NOTIFICACOES);
  const [temMais, setTemMais] = useState(false);
  const [aCarregar, setACarregar] = useState(false);
  const [erro, setErro] = useState(null);
  const [naoLidasReal, setNaoLidasReal] = useState(0);
  const [demo, setDemo] = useState(demoComDestino);
  const [estadoPermissao, setEstadoPermissao] = useState('indefinida');

  // ----------------------------------------------------------------- dados (Firestore)
  useEffect(() => {
    setTamanho(TAMANHO_PAGINA_NOTIFICACOES);
    setLista([]);
    setTemMais(false);
    setErro(null);
    setNaoLidasReal(0);
    if (!real) {
      setACarregar(false);
      return undefined;
    }
    setACarregar(true);
    return observarNaoLidas(uid, setNaoLidasReal, e => registarErro(e, 'notificacoes-nao-lidas'));
  }, [uid, real]);

  useEffect(() => {
    if (!real) {return undefined;}
    return observarNotificacoes(
      uid,
      tamanho,
      (itens, { temMais: mais }) => {
        setLista(itens);
        setTemMais(mais);
        setErro(null);
        setACarregar(false);
      },
      e => {
        registarErro(e, 'notificacoes-lista');
        setErro(e);
        setACarregar(false);
      },
    );
  }, [uid, real, tamanho]);

  const carregarMais = useCallback(() => {
    if (temMais) {setTamanho(t => t + TAMANHO_PAGINA_NOTIFICACOES);}
  }, [temMais]);

  // Sem sessão não há lista (a de exemplo é só da conta de demonstração).
  const notificacoes = useMemo(() => {
    if (real) {
      return lista;
    }
    return demoActiva ? demo : SEM_NOTIFICACOES;
  }, [real, demoActiva, lista, demo]);
  const naoLidas = real ? naoLidasReal : demoActiva ? demo.filter(n => !n.lida).length : 0;

  // ----------------------------------------------------------------- acções
  const marcarLida = useCallback(
    id => {
      if (!real) {
        setDemo(a => a.map(n => (n.id === id ? { ...n, lida: true } : n)));
        return Promise.resolve();
      }
      return marcarNotificacaoLida(uid, id).catch(e => registarErro(e, 'notificacao-marcar-lida'));
    },
    [real, uid],
  );

  const marcarTodasLidas = useCallback(() => {
    if (!real) {
      setDemo(a => a.map(n => ({ ...n, lida: true })));
      return Promise.resolve();
    }
    return marcarTodasNotificacoesLidas(uid).catch(e => registarErro(e, 'notificacoes-marcar-todas'));
  }, [real, uid]);

  const apagar = useCallback(
    id => {
      if (!real) {
        setDemo(a => a.filter(n => n.id !== id));
        return Promise.resolve();
      }
      return apagarNotificacao(uid, id).catch(e => registarErro(e, 'notificacao-apagar'));
    },
    [real, uid],
  );

  /** Toque numa notificação da lista: marca como lida e abre o destino (a demo só marca). */
  const abrir = useCallback(
    notificacao => {
      if (!notificacao.lida) {marcarLida(notificacao.id);}
      if (real) {abrirDestino({ ecra: notificacao.ecra, params: notificacao.params });}
    },
    [marcarLida, real],
  );

  // ----------------------------------------------------------------- número no ícone da app
  useEffect(() => {
    if (real) {definirContadorIcone(naoLidas);}
  }, [real, naoLidas]);

  // Sessão terminada: o que o sistema ainda mostra, e o destino pendente, eram da conta anterior.
  const tinhaSessao = useRef(false);
  useEffect(() => {
    if (uid) {
      tinhaSessao.current = true;
    } else if (tinhaSessao.current) {
      tinhaSessao.current = false;
      descartarLigacaoPendente();
      limparNotificacoesMostradas();
    }
  }, [uid]);

  // ----------------------------------------------------------------- permissão do sistema
  const pushQuerido = preferencias?.notificacoesPush !== false;

  /** Relê a permissão e, se mudou (ex.: activada nas definições do telemóvel), regista o dispositivo de novo. */
  const permissaoConhecida = useRef(null);
  useEffect(() => {
    permissaoConhecida.current = null; // outra conta: recomeça
  }, [uid]);
  const sincronizarPermissao = useCallback(async () => {
    const estado = await estadoPermissaoNotificacoes();
    const anterior = permissaoConhecida.current;
    permissaoConhecida.current = estado;
    setEstadoPermissao(estado);
    // A 1.ª leitura não regista (o contexto de autenticação já registou o dispositivo ao abrir a app).
    if (uid && anterior !== null && anterior !== estado) {registarDispositivo(uid).catch(e => registarErro(e, 'registar-dispositivo-permissao'));}
    return estado;
  }, [uid]);

  // Pergunta UMA vez por conta e telemóvel (depois, é em Definições).
  useEffect(() => {
    if (!real) {return undefined;}
    let cancelado = false;
    let temporizador;
    (async () => {
      const estado = await sincronizarPermissao();
      const jaPerguntado = (await AsyncStorage.getItem(chavePerguntado(uid)).catch(() => null)) === '1';
      if (cancelado || estado !== 'indefinida' || jaPerguntado || !pushQuerido) {return;}
      temporizador = setTimeout(() => {
        if (cancelado) {return;}
        AsyncStorage.setItem(chavePerguntado(uid), '1').catch(() => {});
        Alert.alert(
          'Receber notificações?',
          'Avisamos-te quando um amigo aceita o teu pedido, quando concluis um desafio ou ganhas uma conquista. Podes escolher o que queres receber em Definições.',
          [
            { text: 'Agora não', style: 'cancel' },
            {
              text: 'Activar',
              onPress: async () => {
                await pedirPermissaoNotificacoes();
                await sincronizarPermissao(); // a permissão mudou: regista o dispositivo com `pushActivo`
              },
            },
          ],
        );
      }, ATRASO_PEDIDO_MS);
    })();
    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, real]);

  // Ao voltar à app (ex.: depois das definições do telemóvel) a permissão pode ter mudado.
  useEffect(() => {
    if (!real) {return undefined;}
    const subscricao = AppState.addEventListener('change', estado => {
      if (estado === 'active') {sincronizarPermissao();}
    });
    return () => subscricao.remove();
  }, [real, sincronizarPermissao]);

  const valor = useMemo(
    () => ({
      notificacoes, naoLidas, aCarregar, erro, temMais, carregarMais, estadoPermissao,
      marcarLida, marcarTodasLidas, apagar, abrir, sincronizarPermissao,
    }),
    [notificacoes, naoLidas, aCarregar, erro, temMais, carregarMais, estadoPermissao, marcarLida, marcarTodasLidas, apagar, abrir, sincronizarPermissao],
  );
  return <ContextoNotificacoes.Provider value={valor}>{children}</ContextoNotificacoes.Provider>;
}

export function useNotificacoes() {
  return useContext(ContextoNotificacoes);
}

export default ContextoNotificacoes;
