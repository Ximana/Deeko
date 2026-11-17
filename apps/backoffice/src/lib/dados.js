'use client';
import { useCallback, useEffect, useState } from 'react';
import { collection, collectionGroup, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { firebase } from './firebase';

const mensagemLeitura = e =>
  e?.code === 'permission-denied' ? 'Sem permissão para ler estes dados.' : e?.code === 'unavailable' ? 'Sem ligação ao servidor.' : e?.message ?? 'Erro a carregar.';

/** Lê uma colecção completa (catálogos pequenos). Devolve [{ id, ...dados }]. */
export function useColeccao(nome, { ordenarPor = null, sentido = 'desc', max = 500, activo = true } = {}) {
  const [estado, setEstado] = useState({ itens: [], carregando: activo, erro: null });
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!activo) {
      setEstado({ itens: [], carregando: false, erro: null });
      return undefined;
    }
    let cancelado = false;
    setEstado(e => ({ ...e, carregando: true, erro: null }));
    const base = collection(firebase().bd, nome);
    const consulta = ordenarPor ? query(base, orderBy(ordenarPor, sentido), limit(max)) : query(base, limit(max));
    getDocs(consulta)
      .then(snap => { if (!cancelado) setEstado({ itens: snap.docs.map(d => ({ id: d.id, ...d.data() })), carregando: false, erro: null }); })
      .catch(e => { if (!cancelado) setEstado({ itens: [], carregando: false, erro: mensagemLeitura(e) }); });
    return () => { cancelado = true; };
  }, [nome, ordenarPor, sentido, max, activo, n]);

  const recarregar = useCallback(() => setN(x => x + 1), []);
  return { ...estado, recarregar };
}

/** Consulta arbitrária (auditoria, sinalizadas...). `construir(colRef)` devolve a Query. */
export function useConsulta(nome, construir, dependencias = []) {
  const [estado, setEstado] = useState({ itens: [], carregando: true, erro: null });
  const [n, setN] = useState(0);

  useEffect(() => {
    let cancelado = false;
    setEstado(e => ({ ...e, carregando: true, erro: null }));
    getDocs(construir(collection(firebase().bd, nome)))
      .then(snap => { if (!cancelado) setEstado({ itens: snap.docs.map(d => ({ id: d.id, ...d.data() })), carregando: false, erro: null }); })
      .catch(e => { if (!cancelado) setEstado({ itens: [], carregando: false, erro: mensagemLeitura(e) }); });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nome, n, ...dependencias]);

  const recarregar = useCallback(() => setN(x => x + 1), []);
  return { ...estado, recarregar };
}

/**
 * Consulta de GRUPO (todas as subcolecções com este nome), p. ex. `subscricao` de todos os utilizadores (Fase 12; regra
 * `{path=**}/subscricao` no Firestore, só admin; índices em firestore.indexes.json). Cada item traz `uid` = o dono do documento
 * (o avô na árvore: utilizadores/{uid}/subscricao/{id}). `construir(groupRef)` devolve a Query.
 */
export function useConsultaGrupo(nome, construir, dependencias = []) {
  const [estado, setEstado] = useState({ itens: [], carregando: true, erro: null });
  const [n, setN] = useState(0);

  useEffect(() => {
    let cancelado = false;
    setEstado(e => ({ ...e, carregando: true, erro: null }));
    getDocs(construir(collectionGroup(firebase().bd, nome)))
      .then(snap => { if (!cancelado) setEstado({ itens: snap.docs.map(d => ({ id: d.id, uid: d.ref.parent?.parent?.id ?? null, ...d.data() })), carregando: false, erro: null }); })
      .catch(e => { if (!cancelado) setEstado({ itens: [], carregando: false, erro: mensagemLeitura(e) }); });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nome, n, ...dependencias]);

  const recarregar = useCallback(() => setN(x => x + 1), []);
  return { ...estado, recarregar };
}
