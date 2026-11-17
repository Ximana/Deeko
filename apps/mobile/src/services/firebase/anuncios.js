import { collection, onSnapshot, query, where } from '@react-native-firebase/firestore';
import { bd } from './inicializacao';

/**
 * Campanhas da faixa de publicidade PRÓPRIA (Fase 12), geridas no back-office › Publicidade. SÓ LEITURA:
 *   anuncios/{id}   anunciante, texto, link (https|mailto|null), inicio, fim (opcionais), ordem, estado (ACTIVO|INACTIVO)
 * A app só pede (e as regras só deixam ler) os ACTIVOS; a janela de datas filtra-se aqui (`escolherAnuncio`).
 */
const paraMs = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : null);

/** https://… ou mailto:… — nunca outro esquema (o link abre-se no telemóvel). */
export const ligacaoSegura = v => (typeof v === 'string' && /^(https:\/\/[^\s]+|mailto:[^\s@]+@[^\s@]+\.[^\s@]+)$/i.test(v.trim()) ? v.trim() : null);

export function converterAnuncio(id, d) {
  if (!d || d.estado !== 'ACTIVO' || typeof d.texto !== 'string' || !d.texto.trim()) return null;
  return {
    id,
    texto: d.texto.trim(),
    link: ligacaoSegura(d.link),
    inicioMs: paraMs(d.inicio),
    fimMs: paraMs(d.fim),
    ordem: typeof d.ordem === 'number' ? d.ordem : 0,
  };
}

/** A campanha a mostrar agora: a primeira por `ordem` (depois pelo id) dentro da janela. Sem nenhuma -> null (vale o texto da casa). */
export function escolherAnuncio(anuncios, agora = Date.now()) {
  return [...(anuncios ?? [])]
    .filter(a => a && (a.inicioMs == null || a.inicioMs <= agora) && (a.fimMs == null || a.fimMs > agora))
    .sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id))[0] ?? null;
}

/** Em tempo real: `aoReceber(lista)`. Devolve a função que pára. */
export function observarAnuncios(aoReceber, aoErro) {
  return onSnapshot(
    query(collection(bd(), 'anuncios'), where('estado', '==', 'ACTIVO')),
    snap => aoReceber(snap.docs.map(s => converterAnuncio(s.id, s.data())).filter(Boolean)),
    aoErro,
  );
}
