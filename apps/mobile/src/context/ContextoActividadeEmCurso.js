import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAutenticacao } from './ContextoAutenticacao';
import { criarPersistidor } from '../services/actividades/emCursoArmazenamento';
import { lerActividadeLocal } from '../services/actividades/armazenamentoLocal';
import { gerarIdActividade } from '../utils/actividadeModelo';
import * as servicoNotificacao from '../services/notificacaoActividade';
import { pontoAceitavel } from '../utils/geolocalizacao';
import { registarEvento, EVENTOS } from '../services/firebase/telemetria';

// Se ao reabrir a app o último sinal de vida da gravação for mais antigo que isto, a
// gravação esteve parada (app morta pelo sistema): fica em pausa a partir desse
// instante e pede-se ao utilizador que decida (ver `recuperada`).
const LIMITE_LACUNA_RECUPERACAO_MS = 2 * 60 * 1000;

// Opções do painel de "Pra cima deles" (folha que sobe por cima da barra
// inferior). São preferências do utilizador - sobrevivem entre actividades.
// Só `pausaAutomatica` e `segmentacao` (tabela de splits no resumo) têm efeito
// hoje; as restantes ficam guardadas para quando as funcionalidades existirem.
const CHAVE_PREFERENCIAS = '@deeko/preferenciasActividade';
export const PREFERENCIAS_INICIAIS = {
  pausaAutomatica: true,
  dicasAudio: true,
  bloqueioEcra: true,
  segmentacao: true,
  segmentacaoRotas: false,
};

// Se não chegar nenhum ponto de GPS aceite durante isto (com o GPS já a
// funcionar), a actividade entra em pausa automática - tal como o
// "auto-pause" de apps de fitness como a Strava/Garmin. Isto evita duas
// coisas: 1) pagar pontos por tempo enquanto o utilizador está parado
// (café, semáforo, ou telemóvel esquecido em cima de uma mesa a "render"
// pontos/minuto), e 2) o mesmo `distanceFilter` do GPS (5 m) já implica
// que, parado, praticamente não chegam pontos novos - por isso a mera
// ausência de pontos, sem precisar de calcular distância, já é um sinal
// fiável de imobilidade.
// Não se aplica quando não há GPS de todo (permissão negada, sem sinal):
// nesse caso `ultimoPontoAceiteMs` nunca chega a ser definido, e a
// actividade continua a valer só pela base por minuto, como já acontecia.
const TEMPO_INACTIVIDADE_PAUSA_MS = 3 * 60 * 1000;
const INTERVALO_VERIFICACAO_INACTIVIDADE_MS = 15 * 1000;

const ContextoActividadeEmCurso = createContext(null);

/**
 * Estado global de "actividade em curso" (corrida/ciclismo/caminhada).
 *
 * Fica fora do ecrã de acompanhamento de propósito: assim a actividade
 * continua a contar tempo e a guardar pontos do percurso mesmo que o
 * utilizador mude de separador, e a app consegue mostrar um indicador
 * (ver <BarraActividadeEmCurso>) em qualquer ecrã.
 *
 * O tempo decorrido nunca é um contador que vai somando - é sempre
 * calculado a partir de marcas temporais (`Date.now()` vs `inicioMs`).
 * Isso é essencial para tudo isto funcionar correctamente quando a app
 * está em segundo plano (o React Native pode pausar/atrasar
 * `setInterval` nessa altura) ou é mesmo fechada e reaberta: assim que
 * há uma nova renderização, o tempo mostrado volta a estar certo.
 *
 * O próprio estado é persistido no AsyncStorage a cada alteração (por blocos), para
 * sobreviver a um encerramento total da app pelo sistema operativo -
 * ao reabrir, a actividade em curso é reposta a partir do que estava
 * guardado, incluindo a notificação persistente.
 */
export function ProvedorActividadeEmCurso({ children }) {
  const { utilizador, eDemo } = useAutenticacao();
  const uidRef = useRef(null);
  uidRef.current = !eDemo && utilizador?.id ? utilizador.id : 'demo';
  const persistidor = useRef(null);
  if (!persistidor.current) persistidor.current = criarPersistidor();
  const [actividade, setActividade] = useState(null);
  const [aCarregar, setACarregar] = useState(true);
  const [noEcraAcompanhamento, setNoEcraAcompanhamento] = useState(false);
  const [preferencias, setPreferencias] = useState(PREFERENCIAS_INICIAIS);
  // A verificação periódica de inactividade corre dentro de um setInterval
  // com [] de dependências, por isso lê a preferência por ref.
  const preferenciasRef = useRef(PREFERENCIAS_INICIAIS);
  // Não é lido directamente - existe só para forçar uma nova
  // renderização a cada segundo enquanto há uma actividade a decorrer,
  // para o tempo apresentado (calculado a partir de Date.now()) se
  // manter actualizado nos ecrãs/indicadores que o mostram.
  const [marcaTempo, forcarActualizacao] = useState(0);

  // Repõe a actividade em curso ao abrir a app (sobrevive a a app ter
  // sido fechada pelo sistema operativo enquanto a actividade decorria).
  useEffect(() => {
    (async () => {
      try {
        const lida = await persistidor.current.carregar();
        if (lida) {
          let dados = lida.actividade;
          // Já foi concluída e guardada antes de a app morrer (entre guardar e limpar): descarta.
          if (dados.id && (await lerActividadeLocal(dados.id))) {
            await persistidor.current.limpar();
            return;
          }
          if (!dados.id) dados = { ...dados, id: gerarIdActividade(uidRef.current) }; // gravação de antes da Fase 3
          if (!dados.pausadaDesdeMs) {
            const ultimoSinal = Math.max(dados.ultimoPontoAceiteMs ?? 0, lida.guardadoMs ?? 0, dados.inicioMs);
            if (Date.now() - ultimoSinal > LIMITE_LACUNA_RECUPERACAO_MS) {
              dados = { ...dados, pausadaDesdeMs: ultimoSinal, pausaAutomatica: false, recuperada: true };
            }
          }
          setActividade(dados);
          servicoNotificacao.mostrarNotificacaoActividade(dados);
        }
      } catch (erro) {
        // Nada guardado ou corrompido - começa sem actividade em curso.
      } finally {
        setACarregar(false);
      }
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const guardadas = await AsyncStorage.getItem(CHAVE_PREFERENCIAS);
        if (guardadas) {
          const dados = { ...PREFERENCIAS_INICIAIS, ...JSON.parse(guardadas) };
          preferenciasRef.current = dados;
          setPreferencias(dados);
        }
      } catch (erro) {
        // Sem preferências guardadas - ficam os valores por omissão.
      }
    })();
  }, []);

  const alternarPreferencia = useCallback(chave => {
    const novas = { ...preferenciasRef.current, [chave]: !preferenciasRef.current[chave] };
    preferenciasRef.current = novas;
    setPreferencias(novas);
    AsyncStorage.setItem(CHAVE_PREFERENCIAS, JSON.stringify(novas)).catch(() => {});
  }, []);

  // Persiste a cada alteração (estado + só o bloco de pontos aberto - ver
  // emCursoArmazenamento.js) - se a app for morta pelo SO a meio de uma
  // actividade, ao reabrir ela continua de onde ficou. Só depois de a
  // restauração terminar, para não apagar o que ainda não foi lido.
  useEffect(() => {
    if (aCarregar) return;
    if (actividade) persistidor.current.guardar(actividade);
    else persistidor.current.limpar();
  }, [actividade, aCarregar]);

  useEffect(() => {
    if (!actividade || actividade.pausadaDesdeMs) return undefined;
    const id = setInterval(() => forcarActualizacao(n => n + 1), 1000);
    return () => clearInterval(id);
  }, [actividade]);

  // Verifica periodicamente se a actividade ficou parada tempo demais com
  // o GPS já a funcionar, e nesse caso põe-na em pausa automática (ver
  // constantes acima e `adicionarPonto`, que a retoma sozinha assim que
  // chegar um ponto de movimento real).
  useEffect(() => {
    const id = setInterval(() => {
      if (!preferenciasRef.current.pausaAutomatica) return;
      setActividade(actual => {
        if (!actual || actual.pausadaDesdeMs || !actual.ultimoPontoAceiteMs) return actual;
        const inactivoMs = Date.now() - actual.ultimoPontoAceiteMs;
        if (inactivoMs <= TEMPO_INACTIVIDADE_PAUSA_MS) return actual;

        const nova = {
          ...actual,
          pausadaDesdeMs: actual.ultimoPontoAceiteMs + TEMPO_INACTIVIDADE_PAUSA_MS,
          pausaAutomatica: true,
        };
        servicoNotificacao.actualizarNotificacaoActividade(nova);
        return nova;
      });
    }, INTERVALO_VERIFICACAO_INACTIVIDADE_MS);
    return () => clearInterval(id);
  }, []);

  const segundosDecorridos = useCallback(() => {
    if (!actividade) return 0;
    const fim = actividade.pausadaDesdeMs ?? Date.now();
    return Math.max(0, Math.floor((fim - actividade.inicioMs - actividade.totalPausadoMs) / 1000));
  }, [actividade]);

  const iniciar = useCallback(async tipo => {
    const agora = Date.now();
    const nova = {
      // Gerado aqui, no início: é o id definitivo da actividade no servidor, por isso
      // reenviar nunca a duplica - nem depois de a app ser recuperada.
      id: gerarIdActividade(uidRef.current, agora),
      tipo,
      inicioMs: agora,
      pausadaDesdeMs: null,
      totalPausadoMs: 0,
      pontos: [],
      // Contadores para detecção de fraude de GPS (ver adicionarPonto):
      // contam TODOS os pontos recebidos do GPS, mesmo os descartados,
      // para se poder avaliar no fim que fracção do percurso foi simulada.
      totalPontosRecebidos: 0,
      totalPontosFicticios: 0,
      // Usados só para a pausa automática por inactividade (ver acima).
      ultimoPontoAceiteMs: null,
      pausaAutomatica: false,
    };
    setActividade(nova);
    registarEvento(EVENTOS.ACTIVIDADE_INICIADA, { tipo });
    await servicoNotificacao.pedirPermissaoNotificacoes();
    servicoNotificacao.mostrarNotificacaoActividade(nova);
  }, []);

  const pausar = useCallback(() => {
    setActividade(actual => {
      if (!actual || actual.pausadaDesdeMs) return actual;
      const nova = { ...actual, pausadaDesdeMs: Date.now(), pausaAutomatica: false };
      servicoNotificacao.actualizarNotificacaoActividade(nova);
      return nova;
    });
  }, []);

  const retomar = useCallback(() => {
    setActividade(actual => {
      if (!actual || !actual.pausadaDesdeMs) return actual;
      const pausadoNestaVez = Date.now() - actual.pausadaDesdeMs;
      const nova = {
        ...actual,
        pausadaDesdeMs: null,
        pausaAutomatica: false,
        totalPausadoMs: actual.totalPausadoMs + pausadoNestaVez,
        // Evita que a pausa automática dispare logo ao retomar (conta a inactividade a partir de agora).
        ultimoPontoAceiteMs: Date.now(),
      };
      servicoNotificacao.actualizarNotificacaoActividade(nova);
      return nova;
    });
  }, []);

  const adicionarPonto = useCallback(ponto => {
    setActividade(actual => {
      if (!actual) return actual;

      // PAUSA MANUAL ("Pausar"): o GPS continua a entregar pontos, mas enquanto está pausada NADA conta -
      // nem distância, nem rota. (Antes só o tempo parava e a distância continuava a subir.) Na pausa
      // AUTOMÁTICA os pontos continuam a servir para detectar movimento e retomar sozinha.
      if (actual.pausadaDesdeMs && !actual.pausaAutomatica) {
        return { ...actual, totalPontosRecebidos: (actual.totalPontosRecebidos ?? actual.pontos.length) + 1 };
      }

      const pontoAnterior = actual.pontos[actual.pontos.length - 1] ?? null;
      const { aceite, motivo } = pontoAceitavel({ pontoAnterior, pontoNovo: ponto, tipo: actual.tipo });

      const totalPontosRecebidos = (actual.totalPontosRecebidos ?? actual.pontos.length) + 1;
      const totalPontosFicticios =
        (actual.totalPontosFicticios ?? 0) + (motivo === 'localizacao_ficticia' ? 1 : 0);

      if (!aceite) {
        // Ponto descartado (precisão fraca, salto de velocidade ou
        // localização simulada): não entra na rota nem conta para a
        // distância, mas os contadores acima seguem actualizados para
        // se poder invalidar os pontos no fim caso haja "fake GPS" (ver
        // concluir() em EcraAcompanhamentoActividade.js). Não conta como
        // "movimento" para efeitos de pausa automática - um ponto mau
        // não prova que o utilizador se mexeu.
        return { ...actual, totalPontosRecebidos, totalPontosFicticios };
      }

      const agora = Date.now();
      let pausadaDesdeMs = actual.pausadaDesdeMs;
      let totalPausadoMs = actual.totalPausadoMs;

      // Chegou um ponto de GPS válido, ou seja, movimento real - se a
      // actividade estava parada só por pausa automática (não por o
      // utilizador ter carregado em "Pausar"), retoma-se sozinha, tal
      // como o "auto-pause" de outras apps de fitness: ninguém devia ter
      // de carregar em "Retomar" só porque o semáforo ficou verde.
      if (actual.pausaAutomatica && pausadaDesdeMs) {
        totalPausadoMs += agora - pausadaDesdeMs;
        pausadaDesdeMs = null;
      }

      const nova = {
        ...actual,
        pontos: [...actual.pontos, ponto],
        totalPontosRecebidos,
        totalPontosFicticios,
        ultimoPontoAceiteMs: agora,
        pausadaDesdeMs,
        totalPausadoMs,
        pausaAutomatica: pausadaDesdeMs ? actual.pausaAutomatica : false,
      };
      if (actual.pausaAutomatica) {
        servicoNotificacao.actualizarNotificacaoActividade(nova);
      }
      return nova;
    });
  }, []);

  // O utilizador decidiu o que fazer com uma gravação recuperada (ver `recuperada`).
  const confirmarRecuperacao = useCallback(() => {
    setActividade(actual => (actual?.recuperada ? { ...actual, recuperada: false } : actual));
  }, []);

  const terminar = useCallback(() => {
    setActividade(null);
    servicoNotificacao.pararNotificacaoActividade();
  }, []);

  const value = useMemo(
    () => ({
      actividade,
      aCarregar,
      emCurso: !!actividade,
      pausada: !!actividade?.pausadaDesdeMs,
      segundosDecorridos,
      noEcraAcompanhamento,
      definirNoEcraAcompanhamento: setNoEcraAcompanhamento,
      preferencias,
      alternarPreferencia,
      iniciar,
      pausar,
      retomar,
      adicionarPonto,
      terminar,
      descartar: terminar,
      confirmarRecuperacao,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actividade, aCarregar, noEcraAcompanhamento, preferencias, alternarPreferencia, marcaTempo, iniciar, pausar, retomar, adicionarPonto, terminar, confirmarRecuperacao],
  );

  return <ContextoActividadeEmCurso.Provider value={value}>{children}</ContextoActividadeEmCurso.Provider>;
}

export function useActividadeEmCurso() {
  const ctx = useContext(ContextoActividadeEmCurso);
  if (!ctx) {
    throw new Error('useActividadeEmCurso deve ser usado dentro de um <ProvedorActividadeEmCurso>');
  }
  return ctx;
}

export default ContextoActividadeEmCurso;
