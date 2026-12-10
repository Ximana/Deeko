import React, { useCallback, useMemo, useState } from 'react';
import { feedInicio, comentariosSimulados } from '../../utils/dadosSimulados';
import { useAutenticacao } from '../ContextoAutenticacao';
import { formatarPaceCurto } from '../../utils/formatosActividade';
import { ContextoPublicacoes, avisoRapido } from './contexto';

/**
 * Motor de DEMONSTRAÇÃO (sessão de convidado): tudo vive em memória e perde-se ao fechar a app. É o
 * comportamento de antes da Fase 7, com a mesma interface do motor real (MotorReal.js) para os ecrãs não
 * saberem a diferença. O convidado não toca no Firebase: nada daqui chega ao servidor.
 */
const alternarEm = (setter, id) =>
  setter(actual => {
    const novo = new Set(actual);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    return novo;
  });

const VAZIO = { itens: [], aCarregar: false, temMais: false };

export default function MotorDemo({ children }) {
  const { utilizador } = useAutenticacao();
  const [gostadas, setGostadas] = useState(() => new Set());
  const [guardadas, setGuardadas] = useState(() => new Set());
  const [removidas, setRemovidas] = useState(() => new Set());
  const [novasDicas, setNovasDicas] = useState({});
  const [minhasDicas, setMinhasDicas] = useState([]);
  const [partilhas, setPartilhas] = useState([]);
  const [bloqueados] = useState(() => new Set());

  const autorActual = useMemo(
    () => ({ id: utilizador?.id, nome: utilizador?.nome ?? 'Eu', avatarUrl: utilizador?.avatarUrl ?? null }),
    [utilizador],
  );

  const alternarGosto = useCallback(id => alternarEm(setGostadas, id), []);
  const alternarGuardada = useCallback(id => alternarEm(setGuardadas, id), []);
  const remover = useCallback(id => setRemovidas(actual => new Set(actual).add(id)), []);

  const enviarDica = useCallback(
    async (publicacaoId, texto) =>
      setNovasDicas(actual => ({
        ...actual,
        [publicacaoId]: [...(actual[publicacaoId] ?? []), { id: `local-${Date.now()}`, utilizador: autorActual, texto, data: new Date().toISOString() }],
      })),
    [autorActual],
  );

  const publicarDica = useCallback(
    async (texto, midia = []) =>
      setMinhasDicas(actual => [
        { id: `dica-${Date.now()}`, propria: true, utilizador: autorActual, data: new Date().toISOString(), descricao: texto, midia, kule: 0, dicas: 0 },
        ...actual,
      ]),
    [autorActual],
  );

  const publicarActividade = useCallback(
    (actividade, opcoes = {}) => {
      if (!actividade || actividade.valida === false) return null;
      const id = `act-${actividade.id}`;
      const percurso = (actividade.pontosPercurso ?? [])
        .filter(p => p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
        .map(p => ({ latitude: p.latitude, longitude: p.longitude }));
      const publicacao = {
        id, actividadeId: actividade.id, propria: true, utilizador: autorActual, data: actividade.data ?? new Date().toISOString(),
        // Título (escrito ao terminar, ou o automático) em destaque; a legenda da pessoa fica na descrição.
        desafioTitulo: actividade.titulo, descricao: opcoes.texto ?? null, tipo: actividade.tipo, distanciaKm: actividade.distanciaKm, duracaoSeg: actividade.segundos,
        calorias: actividade.calorias, pontosGanhos: actividade.pontosGanhos,
        ritmo: formatarPaceCurto(actividade.segundos, actividade.distanciaKm).replace(',', ':'), percurso, kule: 0, dicas: 0,
      };
      setMinhasDicas(actual => (actual.some(p => p.id === id) ? actual : [publicacao, ...actual]));
      return publicacao;
    },
    [autorActual],
  );

  const motivoNaoPartilhar = useCallback(
    original => {
      if (!original) return 'Publicação indisponível.';
      if (original.propria || original.utilizador?.id === autorActual.id) return 'Esta publicação já é tua.';
      if (partilhas.some(p => p.originalId === original.id)) return 'Já partilhaste esta publicação.';
      return null;
    },
    [autorActual, partilhas],
  );

  const partilharPublicacao = useCallback(
    async (original, texto = '') => {
      const motivo = motivoNaoPartilhar(original);
      if (motivo) {
        avisoRapido(motivo);
        return;
      }
      setPartilhas(actual => [{ id: `partilha-${original.id}`, originalId: original.id, utilizador: autorActual, data: new Date().toISOString(), texto: texto.trim() }, ...actual]);
      avisoRapido('Publicação partilhada no teu feed.');
    },
    [autorActual, motivoNaoPartilhar],
  );

  const removerPartilha = useCallback(async id => setPartilhas(actual => actual.filter(p => p.id !== id)), []);

  const publicacoes = useMemo(() => [...minhasDicas, ...feedInicio].filter(p => !removidas.has(p.id)), [minhasDicas, removidas]);

  const feed = useMemo(() => {
    const partilhasVisiveis = partilhas.map(p => ({ ...p, partilhaDe: publicacoes.find(o => o.id === p.originalId) })).filter(p => p.partilhaDe);
    const proprias = [...minhasDicas.filter(p => !removidas.has(p.id)), ...partilhasVisiveis].sort((a, b) => new Date(b.data) - new Date(a.data));
    return [...proprias, ...feedInicio.filter(p => !removidas.has(p.id))];
  }, [minhasDicas, partilhas, publicacoes, removidas]);

  const obterPublicacao = useCallback(id => publicacoes.find(p => p.id === id) ?? null, [publicacoes]);
  const carregarPublicacao = useCallback(async id => obterPublicacao(id), [obterPublicacao]);

  const comentariosDe = useCallback(
    id => ({ ...VAZIO, itens: [...(comentariosSimulados[id] ?? []), ...(novasDicas[id] ?? [])] }),
    [novasDicas],
  );

  // Contadores finais (sem o servidor, somam-se os gestos feitos nesta sessão).
  const ajustar = useCallback(
    p => ({ ...p, kule: (p.kule ?? 0) + (gostadas.has(p.id) ? 1 : 0), dicas: (p.dicas ?? 0) + (novasDicas[p.id]?.length ?? 0) }),
    [gostadas, novasDicas],
  );

  const semServidor = useCallback(async () => avisoRapido('Entra na tua conta para denunciar.'), []);

  const valor = useMemo(
    () => ({
      real: false, publicacoes, feed, obterPublicacao, carregarPublicacao, gostadas, guardadas, bloqueados, ajustar,
      comentariosDe, abrirComentarios: () => {}, carregarMaisComentarios: () => {},
      alternarGosto, alternarGuardada, ocultar: remover, eliminar: remover, remover,
      enviarDica, eliminarComentario: async () => {}, publicarDica, publicarActividade, partilharPublicacao, motivoNaoPartilhar, removerPartilha,
      denunciarPublicacao: semServidor, denunciarComentario: semServidor,
      aCarregarFeed: false, aActualizarFeed: false, temMaisFeed: false, erroFeed: null, carregarMaisFeed: () => {}, recarregarFeed: async () => {},
      registarBloqueio: () => {}, registarDesbloqueio: () => {}, processarPublicacoesPendentes: async () => {}, registarItens: () => {},
    }),
    [publicacoes, feed, obterPublicacao, carregarPublicacao, gostadas, guardadas, bloqueados, ajustar, comentariosDe, alternarGosto, alternarGuardada, remover, enviarDica, publicarDica, publicarActividade, partilharPublicacao, motivoNaoPartilhar, removerPartilha, semServidor],
  );

  return <ContextoPublicacoes.Provider value={valor}>{children}</ContextoPublicacoes.Provider>;
}
