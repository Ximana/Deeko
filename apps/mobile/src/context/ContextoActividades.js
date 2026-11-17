import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAutenticacao } from './ContextoAutenticacao';
import {
  mesclarNaCache,
  removerActividadeLocal,
  removerDaCache,
} from '../services/actividades/armazenamentoLocal';
import { migrarHistoricoLegado } from '../services/actividades/migracao';
import {
  aSincronizar,
  eliminarActividade,
  estadoDaFila,
  observarFila,
  processarFila,
  registarConcluida,
  tentarNovamente,
} from '../services/actividades/sincronizacao';
import { resumoParaCache, converterActividade } from '../utils/actividadeModelo';
import { carregarRegrasPontuacao } from '../services/firebase';

/**
 * Estado das actividades concluídas (Fase 3): fila de sincronização, concluir e eliminar.
 * A gravação EM CURSO continua em ContextoActividadeEmCurso.
 *
 * Contas reais: grava no telemóvel e sincroniza com o Firestore.
 * Sessão demo: só guarda no telemóvel (uid 'demo'), nunca vai ao servidor.
 */
const UID_DEMO = 'demo';
const Contexto = createContext(null);

export function ProvedorActividades({ children }) {
  const { utilizador, eDemo, actualizarUtilizador } = useAutenticacao();
  const uid = !eDemo && utilizador?.id ? utilizador.id : null;
  const [versao, setVersao] = useState(0);
  const [fila, setFila] = useState({ pendentes: 0, rejeitadas: 0, proximaTentativaMs: null });
  const [aSincronizarAgora, setASincronizarAgora] = useState(false);
  const utilizadorRef = useRef(utilizador);
  utilizadorRef.current = utilizador;

  const atualizarFila = useCallback(async () => {
    if (!uid) return;
    const estado = await estadoDaFila(uid);
    setFila(estado);
    setASincronizarAgora(aSincronizar(uid));
  }, [uid]);

  const sincronizarAgora = useCallback(
    async (opcoes = {}) => {
      if (!uid) return null;
      setASincronizarAgora(true);
      try {
        return await processarFila(uid, opcoes);
      } finally {
        atualizarFila();
      }
    },
    [uid, atualizarFila],
  );

  // Fila mudou (concluir, enviar, eliminar...): as listas recarregam.
  useEffect(() => {
    const parar = observarFila(() => {
      setVersao(v => v + 1);
      atualizarFila();
    });
    return parar;
  }, [atualizarFila]);

  // Regras de pontuação (configuracao/regrasPontuacao): aquece a cache para a estimativa ao concluir.
  useEffect(() => {
    if (uid) carregarRegrasPontuacao();
  }, [uid]);

  // Ao entrar numa conta real: migra o histórico antigo e envia o que estiver pendente.
  useEffect(() => {
    if (!uid) {
      setFila({ pendentes: 0, rejeitadas: 0, proximaTentativaMs: null });
      return undefined;
    }
    let activo = true;
    (async () => {
      try {
        await migrarHistoricoLegado(uid);
      } catch {
        // sem espaço no telemóvel: o histórico antigo fica onde está e tenta-se no próximo arranque
      }
      if (!activo) return;
      await atualizarFila();
      await sincronizarAgora();
    })();
    return () => {
      activo = false;
    };
  }, [uid, atualizarFila, sincronizarAgora]);

  // Voltar ao 1.º plano (a rede pode ter voltado enquanto a app estava parada).
  useEffect(() => {
    if (!uid) return undefined;
    const sub = AppState.addEventListener('change', estado => {
      if (estado === 'active') sincronizarAgora();
    });
    return () => sub.remove();
  }, [uid, sincronizarAgora]);

  // Repetição com espera crescente enquanto houver pendentes (sem biblioteca de rede).
  useEffect(() => {
    if (!uid || !fila.pendentes || fila.proximaTentativaMs == null) return undefined;
    const espera = Math.max(5000, fila.proximaTentativaMs - Date.now());
    const id = setTimeout(() => sincronizarAgora(), espera);
    return () => clearTimeout(id);
  }, [uid, fila, versao, sincronizarAgora]);

  /**
   * Guarda a actividade concluída NO TELEMÓVEL (lança se não conseguir) e arranca a
   * sincronização sem esperar por ela. Numa conta real NÃO soma pontos: o servidor valida o
   * percurso e credita (o saldo muda sozinho no perfil quando isso acontecer). Só a sessão demo
   * (convidado, sem servidor) soma neste telemóvel.
   */
  const concluir = useCallback(
    async ({ actividade, segmentos }) => {
      const dono = uid ?? UID_DEMO;
      await registarConcluida(dono, actividade, segmentos, { semSincronizar: !uid });
      if (!uid) {
        await mesclarNaCache(UID_DEMO, [resumoParaCache(converterActividade(actividade.id, actividade, { sincronizada: false }))]);
        const atual = utilizadorRef.current;
        actualizarUtilizador({
          saldoPontos: (atual?.saldoPontos ?? 0) + actividade.pontosEstimados,
          totalActividades: (atual?.totalActividades ?? 0) + 1,
          distanciaTotalKm: Math.round(((atual?.distanciaTotalKm ?? 0) + (actividade.distanciaKm ?? 0)) * 1000) / 1000,
        });
      }
      if (uid) sincronizarAgora();
      return actividade;
    },
    [uid, actualizarUtilizador, sincronizarAgora],
  );

  /**
   * Elimina uma actividade. Conta real: marca-a `eliminada` e o servidor estorna os pontos e os
   * quilómetros no livro (Cloud Function `aoActualizarActividade`). Demo: desfaz o que somou.
   */
  const eliminar = useCallback(
    async item => {
      if (!uid) {
        await removerActividadeLocal(item.id);
        await removerDaCache(UID_DEMO, item.id);
        setVersao(v => v + 1);
      } else {
        await eliminarActividade(uid, item.id);
      }
      if (!uid) {
        const atual = utilizadorRef.current;
        actualizarUtilizador({
          saldoPontos: Math.max(0, (atual?.saldoPontos ?? 0) - (item.pontosGanhos ?? 0)),
          totalActividades: Math.max(0, (atual?.totalActividades ?? 0) - 1),
          distanciaTotalKm: Math.max(0, Math.round(((atual?.distanciaTotalKm ?? 0) - (item.distanciaKm ?? 0)) * 1000) / 1000),
        });
      }
      if (uid) sincronizarAgora();
    },
    [uid, actualizarUtilizador, sincronizarAgora],
  );

  const repetirRejeitadas = useCallback(async () => {
    if (!uid) return;
    await tentarNovamente(uid);
    await sincronizarAgora({ forcar: true });
  }, [uid, sincronizarAgora]);

  const valor = useMemo(
    () => ({
      uid,
      eDemo: !!eDemo,
      versao,
      fila: { ...fila, aSincronizar: aSincronizarAgora },
      concluir,
      eliminar,
      sincronizarAgora: () => sincronizarAgora({ forcar: true }),
      repetirRejeitadas,
    }),
    [uid, eDemo, versao, fila, aSincronizarAgora, concluir, eliminar, sincronizarAgora, repetirRejeitadas],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useActividades() {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useActividades deve ser usado dentro de um <ProvedorActividades>');
  return ctx;
}

export default Contexto;
