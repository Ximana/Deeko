import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAutenticacao } from '../ContextoAutenticacao';
import { ContextoPublicacoes, avisoRapido } from './contexto';
import { observarFila } from '../../services/actividades/sincronizacao';
import { criarFilaPublicacao } from '../../services/social/filaPublicacao';
import {
  carregarFeed, obterPublicacao as lerPublicacao, darKule, tirarKule, guardarPublicacao, desguardarPublicacao, ocultarPublicacao, listarOcultas,
  listarBloqueados, listarComentarios, enviarComentario, eliminarComentario as apagarComentario, eliminarPublicacao, partilharNoFeed,
  publicarDicaNoFeed, publicarActividadeNoFeed, enviarMidiaPublicacao, novoIdPublicacao, denunciar,
} from '../../services/firebase/social';
import { LIMITES_SOCIAL, mensagemDoErro } from '../../utils/social';

/**
 * Motor REAL das publicações (Fase 7): o feed, os kules, as dicas, guardadas, ocultas, partilhas e
 * denúncias vêm e vão para o Firestore (ver services/firebase/social.js e firestore.rules).
 *
 *  - FEED paginado: `feeds/{uid}/itens` (fan-out on write feito pelo servidor) + cursor `startAfter`.
 *    Nunca se carrega tudo: 15 por página, a seguinte ao chegar ao fim.
 *  - Publicações num `cache` por id: a MESMA publicação mostra os mesmos números onde quer que apareça
 *    (feed, perfil, pesquisa, detalhe).
 *  - Kule/guardar: optimistas (a interface responde logo; se o servidor recusar, desfaz-se).
 *    Os contadores oficiais são recalculados pelo servidor; aqui só se ajusta ±1 localmente.
 *  - Actividades concluídas: publicam-se pela fila de publicação (só depois de o servidor as validar).
 */
const TEMPO_REPETIR_FILA_MS = 45 * 1000;

const fundirConjunto = (conjunto, id, activo) => {
  const novo = new Set(conjunto);
  if (activo) novo.add(id);
  else novo.delete(id);
  return novo;
};

export default function MotorReal({ children }) {
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id ?? null;
  const perfil = useMemo(() => ({ nome: utilizador?.nome ?? 'Atleta', avatarUrl: utilizador?.avatarUrl ?? null }), [utilizador?.nome, utilizador?.avatarUrl]);
  const perfilRef = useRef(perfil);
  perfilRef.current = perfil;

  const [cache, setCache] = useState({});
  const cacheRef = useRef({});
  cacheRef.current = cache;
  const [idsFeed, setIdsFeed] = useState([]);
  const cursorFeed = useRef(null);
  const [temMaisFeed, setTemMaisFeed] = useState(false);
  const [aCarregarFeed, setACarregarFeed] = useState(false);
  const [aActualizarFeed, setAActualizarFeed] = useState(false);
  const [erroFeed, setErroFeed] = useState(null);
  const [gostadas, setGostadas] = useState(() => new Set());
  const [guardadas, setGuardadas] = useState(() => new Set());
  const [ocultas, setOcultas] = useState(() => new Set());
  const [removidas, setRemovidas] = useState(() => new Set());
  const [bloqueados, setBloqueados] = useState(() => new Set());
  const [comentarios, setComentarios] = useState({});
  const cursoresComentarios = useRef({});
  const ocupado = useRef(false);

  const fila = useMemo(
    () => criarFilaPublicacao({ armazem: AsyncStorage, servico: { enviarMidiaPublicacao, publicarActividadeNoFeed } }),
    [],
  );

  // ------------------------------------------------------------------ cache
  const guardarNaCache = useCallback(itens => {
    if (!itens.length) return;
    setCache(actual => {
      const novo = { ...actual };
      itens.forEach(({ publicacao }) => { novo[publicacao.id] = publicacao; });
      return novo;
    });
    setGostadas(actual => {
      const novo = new Set(actual);
      itens.forEach(({ publicacao, gostou }) => (gostou ? novo.add(publicacao.id) : novo.delete(publicacao.id)));
      return novo;
    });
    setGuardadas(actual => {
      const novo = new Set(actual);
      itens.forEach(({ publicacao, guardada }) => (guardada ? novo.add(publicacao.id) : novo.delete(publicacao.id)));
      return novo;
    });
  }, []);

  const alterarNaCache = useCallback((id, alteracoes) => {
    setCache(actual => (actual[id] ? { ...actual, [id]: { ...actual[id], ...alteracoes(actual[id]) } } : actual));
  }, []);

  /** Uma partilha mostra a publicação ORIGINAL por baixo: vai buscá-la se ainda não a temos. */
  const completarOriginais = useCallback(async itens => {
    const emFalta = [...new Set(itens.map(i => i.publicacao).filter(p => p.originalId && !cacheRef.current[p.originalId]).map(p => p.originalId))];
    if (!emFalta.length) return;
    const lidas = (await Promise.all(emFalta.map(id => lerPublicacao(id, uid).catch(() => null)))).filter(Boolean);
    guardarNaCache(lidas);
  }, [uid, guardarNaCache]);

  const carregarPublicacao = useCallback(
    async id => {
      if (cacheRef.current[id]) return cacheRef.current[id];
      const r = await lerPublicacao(id, uid);
      if (!r) return null;
      guardarNaCache([r]);
      await completarOriginais([r]);
      return r.publicacao;
    },
    [uid, guardarNaCache, completarOriginais],
  );

  // ------------------------------------------------------------------- feed
  const acrescentarAoFeed = useCallback((itens, { noTopo = false } = {}) => {
    setIdsFeed(actual => {
      const novos = itens.map(i => i.publicacao.id).filter(id => !actual.includes(id));
      return noTopo ? [...novos, ...actual] : [...actual, ...novos];
    });
  }, []);

  const carregarPagina = useCallback(
    async ({ recomecar }) => {
      if (!uid || ocupado.current) return;
      ocupado.current = true;
      if (recomecar) setAActualizarFeed(true);
      else setACarregarFeed(true);
      setErroFeed(null);
      try {
        const pagina = await carregarFeed(uid, { cursor: recomecar ? null : cursorFeed.current, tamanho: LIMITES_SOCIAL.TAMANHO_PAGINA_FEED });
        guardarNaCache(pagina.itens);
        await completarOriginais(pagina.itens);
        cursorFeed.current = pagina.cursor ?? (recomecar ? null : cursorFeed.current);
        setTemMaisFeed(!pagina.fim);
        if (recomecar) setIdsFeed(pagina.itens.map(i => i.publicacao.id));
        else acrescentarAoFeed(pagina.itens);
      } catch (erro) {
        setErroFeed(mensagemDoErro(erro, 'Não foi possível carregar o feed.'));
      } finally {
        ocupado.current = false;
        setACarregarFeed(false);
        setAActualizarFeed(false);
      }
    },
    [uid, guardarNaCache, completarOriginais, acrescentarAoFeed],
  );

  const recarregarFeed = useCallback(() => carregarPagina({ recomecar: true }), [carregarPagina]);
  const carregarMaisFeed = useCallback(() => { if (temMaisFeed) carregarPagina({ recomecar: false }); }, [temMaisFeed, carregarPagina]);

  // --------------------------------------------------------- fila de actividades
  const processarPublicacoesPendentes = useCallback(async () => {
    if (!uid) return;
    const r = await fila.processar(uid).catch(() => null);
    if (!r) return;
    if (r.publicadas.length) {
      const lidas = (await Promise.all(r.publicadas.map(id => lerPublicacao(id, uid).catch(() => null)))).filter(Boolean);
      guardarNaCache(lidas);
      acrescentarAoFeed(lidas, { noTopo: true });
      avisoRapido(lidas.length > 1 ? 'Actividades publicadas no feed.' : 'Actividade publicada no feed.');
    }
    if (r.descartadas.length) avisoRapido(r.descartadas[0].motivo);
  }, [uid, fila, guardarNaCache, acrescentarAoFeed]);

  // Arranque da sessão: bloqueados, ocultas, feed e fila.
  useEffect(() => {
    if (!uid) return undefined;
    let activo = true;
    Promise.all([listarBloqueados(uid).catch(() => []), listarOcultas(uid).catch(() => new Set())]).then(([bloq, oc]) => {
      if (!activo) return;
      setBloqueados(new Set(bloq.map(b => b.uid)));
      setOcultas(oc);
    });
    recarregarFeed();
    processarPublicacoesPendentes();
    return () => { activo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // Publica quando a sincronização acaba, ao voltar à app e, enquanto houver pendentes, de 45 em 45 s.
  useEffect(() => {
    if (!uid) return undefined;
    const parar = observarFila(() => { processarPublicacoesPendentes(); });
    const sub = AppState.addEventListener('change', estado => { if (estado === 'active') processarPublicacoesPendentes(); });
    const temporizador = setInterval(() => { processarPublicacoesPendentes(); }, TEMPO_REPETIR_FILA_MS);
    return () => { parar?.(); sub?.remove?.(); clearInterval(temporizador); };
  }, [uid, processarPublicacoesPendentes]);

  // ------------------------------------------------------------- kule, guardar...
  const alternarGosto = useCallback(
    async id => {
      if (!uid) return;
      const dava = gostadas.has(id);
      setGostadas(a => fundirConjunto(a, id, !dava));
      alterarNaCache(id, p => ({ kule: Math.max(0, (p.kule ?? 0) + (dava ? -1 : 1)) }));
      try {
        if (dava) await tirarKule(id, uid);
        else await darKule(id, uid, perfilRef.current);
      } catch (erro) {
        setGostadas(a => fundirConjunto(a, id, dava));
        alterarNaCache(id, p => ({ kule: Math.max(0, (p.kule ?? 0) + (dava ? 1 : -1)) }));
        avisoRapido(mensagemDoErro(erro, 'Não foi possível dar kule.'));
      }
    },
    [uid, gostadas, alterarNaCache],
  );

  const alternarGuardada = useCallback(
    async id => {
      if (!uid) return;
      const estava = guardadas.has(id);
      setGuardadas(a => fundirConjunto(a, id, !estava));
      try {
        if (estava) await desguardarPublicacao(uid, id);
        else await guardarPublicacao(uid, id);
      } catch (erro) {
        setGuardadas(a => fundirConjunto(a, id, estava));
        avisoRapido(mensagemDoErro(erro, 'Não foi possível guardar.'));
      }
    },
    [uid, guardadas],
  );

  const ocultar = useCallback(
    async id => {
      setOcultas(a => fundirConjunto(a, id, true));
      try {
        await ocultarPublicacao(uid, id);
      } catch (erro) {
        setOcultas(a => fundirConjunto(a, id, false));
        avisoRapido(mensagemDoErro(erro, 'Não foi possível ocultar.'));
      }
    },
    [uid],
  );

  const eliminar = useCallback(
    async id => {
      setRemovidas(a => fundirConjunto(a, id, true));
      try {
        await eliminarPublicacao(id);
      } catch (erro) {
        setRemovidas(a => fundirConjunto(a, id, false));
        avisoRapido(mensagemDoErro(erro, 'Não foi possível eliminar.'));
      }
    },
    [],
  );

  // ----------------------------------------------------------------- dicas
  const abrirComentarios = useCallback(
    async id => {
      if (cursoresComentarios.current[id] !== undefined) return;
      cursoresComentarios.current[id] = null;
      setComentarios(a => ({ ...a, [id]: { itens: [], aCarregar: true, temMais: false } }));
      try {
        const p = await listarComentarios(id, { tamanho: LIMITES_SOCIAL.TAMANHO_PAGINA_COMENTARIOS });
        cursoresComentarios.current[id] = p.cursor;
        setComentarios(a => ({ ...a, [id]: { itens: [...p.itens].reverse(), aCarregar: false, temMais: !p.fim } }));
      } catch (erro) {
        delete cursoresComentarios.current[id];
        setComentarios(a => ({ ...a, [id]: { itens: [], aCarregar: false, temMais: false, erro: mensagemDoErro(erro, 'Não foi possível carregar as dicas.') } }));
      }
    },
    [],
  );

  const carregarMaisComentarios = useCallback(
    async id => {
      const actual = comentarios[id];
      if (!actual?.temMais || actual.aCarregar) return;
      setComentarios(a => ({ ...a, [id]: { ...a[id], aCarregar: true } }));
      try {
        const p = await listarComentarios(id, { cursor: cursoresComentarios.current[id], tamanho: LIMITES_SOCIAL.TAMANHO_PAGINA_COMENTARIOS });
        cursoresComentarios.current[id] = p.cursor ?? cursoresComentarios.current[id];
        setComentarios(a => ({ ...a, [id]: { itens: [...[...p.itens].reverse(), ...a[id].itens], aCarregar: false, temMais: !p.fim } }));
      } catch {
        setComentarios(a => ({ ...a, [id]: { ...a[id], aCarregar: false } }));
      }
    },
    [comentarios],
  );

  const comentariosDe = useCallback(id => comentarios[id] ?? { itens: [], aCarregar: false, temMais: false }, [comentarios]);

  const enviarDica = useCallback(
    async (id, texto) => {
      const nova = await enviarComentario(id, uid, perfilRef.current, texto); // lança se falhar: o campo de texto fica como está
      setComentarios(a => ({ ...a, [id]: { itens: [...(a[id]?.itens ?? []), nova], aCarregar: false, temMais: a[id]?.temMais ?? false } }));
      if (cursoresComentarios.current[id] === undefined) cursoresComentarios.current[id] = null;
      alterarNaCache(id, p => ({ dicas: (p.dicas ?? 0) + 1 }));
    },
    [uid, alterarNaCache],
  );

  const eliminarComentario = useCallback(
    async (id, comentario) => {
      await apagarComentario(id, comentario.id);
      setComentarios(a => ({ ...a, [id]: { ...a[id], itens: (a[id]?.itens ?? []).filter(c => c.id !== comentario.id) } }));
      alterarNaCache(id, p => ({ dicas: Math.max(0, (p.dicas ?? 0) - 1) }));
    },
    [alterarNaCache],
  );

  // -------------------------------------------------------------- publicar
  /** Dica nova. Lança se falhar (a folha fica aberta e mostra o motivo). */
  const publicarDica = useCallback(
    async (texto, midia = [], visibilidade = 'AMIGOS') => {
      const id = novoIdPublicacao(uid);
      const enviada = midia.length ? await enviarMidiaPublicacao(id, midia) : [];
      await publicarDicaNoFeed({ id, texto, visibilidade, midia: enviada });
      const r = await lerPublicacao(id, uid);
      if (r) {
        guardarNaCache([r]);
        acrescentarAoFeed([r], { noTopo: true });
      }
    },
    [uid, guardarNaCache, acrescentarAoFeed],
  );

  /** "Concluir" uma actividade: fica na fila e publica-se assim que o servidor a validar. */
  const publicarActividade = useCallback(
    async (actividade, { texto = null, visibilidade = 'AMIGOS', midia = [], detalhes = null, publicar = true } = {}) => {
      if (!uid || !publicar || !actividade || actividade.valida === false) return null;
      await fila.pedir(uid, { actividadeId: actividade.id, texto, visibilidade, midia, detalhes });
      processarPublicacoesPendentes();
      return actividade.id;
    },
    [uid, fila, processarPublicacoesPendentes],
  );

  const motivoNaoPartilhar = useCallback(
    original => {
      if (!original) return 'Publicação indisponível.';
      if (original.propria || original.utilizador?.id === uid) return 'Esta publicação já é tua.';
      if (original.visibilidade !== 'PUBLICA') return 'Só se partilham publicações públicas.';
      if (original.tipoPublicacao === 'PARTILHA') return 'Partilha a publicação original.';
      if (cacheRef.current[`${uid}-partilha-${original.id}`]) return 'Já partilhaste esta publicação.';
      return null;
    },
    [uid],
  );

  const partilharPublicacao = useCallback(
    async (original, texto = '') => {
      const motivo = motivoNaoPartilhar(original);
      if (motivo) { avisoRapido(motivo); return; }
      try {
        const r = await partilharNoFeed({ originalId: original.id, texto: texto.trim() || null });
        const lida = await lerPublicacao(r.id, uid);
        if (lida) {
          guardarNaCache([lida]);
          acrescentarAoFeed([lida], { noTopo: true });
        }
        avisoRapido(r.resultado === 'JA_PARTILHADA' ? 'Já partilhaste esta publicação.' : 'Publicação partilhada no teu feed.');
      } catch (erro) {
        avisoRapido(mensagemDoErro(erro, 'Não foi possível partilhar.'));
      }
    },
    [uid, motivoNaoPartilhar, guardarNaCache, acrescentarAoFeed],
  );

  const removerPartilha = useCallback(id => eliminar(id), [eliminar]);

  // -------------------------------------------------------------- denúncias
  const denunciarPublicacao = useCallback(
    async (publicacao, motivo, detalhe = null) => {
      await denunciar({ alvoTipo: 'PUBLICACAO', alvoId: publicacao.id, motivo, detalhe });
      await ocultar(publicacao.id); // quem denuncia deixa de a ver
    },
    [ocultar],
  );
  const denunciarComentario = useCallback(
    async (publicacaoId, comentario, motivo, detalhe = null) => {
      await denunciar({ alvoTipo: 'COMENTARIO', publicacaoId, comentarioId: comentario.id, motivo, detalhe });
      setComentarios(a => ({ ...a, [publicacaoId]: { ...a[publicacaoId], itens: (a[publicacaoId]?.itens ?? []).filter(c => c.id !== comentario.id) } }));
    },
    [],
  );

  // --------------------------------------------------------------- bloqueios
  const registarBloqueio = useCallback(outro => setBloqueados(a => fundirConjunto(a, outro, true)), []);
  const registarDesbloqueio = useCallback(outro => { setBloqueados(a => fundirConjunto(a, outro, false)); recarregarFeed(); }, [recarregarFeed]);

  // ----------------------------------------------------------------- derivados
  const escondida = useCallback(
    p => !p || ocultas.has(p.id) || removidas.has(p.id) || bloqueados.has(p.utilizador?.id) || p.estado === 'REMOVIDA',
    [ocultas, removidas, bloqueados],
  );

  const feed = useMemo(
    () =>
      idsFeed
        .map(id => cache[id])
        .filter(p => p && !escondida(p))
        .map(p => {
          if (p.tipoPublicacao !== 'PARTILHA') return p;
          const original = cache[p.originalId];
          if (!original || escondida(original)) return null;
          return { id: p.id, originalId: p.originalId, propria: p.propria, utilizador: p.utilizador, data: p.data, texto: p.descricao ?? '', partilhaDe: original };
        })
        .filter(Boolean),
    [idsFeed, cache, escondida],
  );

  const publicacoes = useMemo(() => Object.values(cache).filter(p => !escondida(p)), [cache, escondida]);
  const obterPublicacao = useCallback(id => (cache[id] && !escondida(cache[id]) ? cache[id] : null), [cache, escondida]);
  const ajustar = useCallback(p => p, []);

  const valor = useMemo(
    () => ({
      real: true, publicacoes, feed, obterPublicacao, carregarPublicacao, gostadas, guardadas, bloqueados, ajustar,
      comentariosDe, abrirComentarios, carregarMaisComentarios,
      alternarGosto, alternarGuardada, ocultar, eliminar, remover: ocultar,
      enviarDica, eliminarComentario, publicarDica, publicarActividade, partilharPublicacao, motivoNaoPartilhar, removerPartilha,
      denunciarPublicacao, denunciarComentario,
      aCarregarFeed, aActualizarFeed, temMaisFeed, erroFeed, carregarMaisFeed, recarregarFeed,
      registarBloqueio, registarDesbloqueio, processarPublicacoesPendentes, registarItens: guardarNaCache,
    }),
    [publicacoes, feed, obterPublicacao, carregarPublicacao, gostadas, guardadas, bloqueados, ajustar, comentariosDe, abrirComentarios, carregarMaisComentarios, alternarGosto, alternarGuardada, ocultar, eliminar, enviarDica, eliminarComentario, publicarDica, publicarActividade, partilharPublicacao, motivoNaoPartilhar, removerPartilha, denunciarPublicacao, denunciarComentario, aCarregarFeed, aActualizarFeed, temMaisFeed, erroFeed, carregarMaisFeed, recarregarFeed, registarBloqueio, registarDesbloqueio, processarPublicacoesPendentes, guardarNaCache],
  );

  return <ContextoPublicacoes.Provider value={valor}>{children}</ContextoPublicacoes.Provider>;
}
