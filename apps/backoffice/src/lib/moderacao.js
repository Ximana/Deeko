import { ALVOS_DENUNCIA, MOTIVOS_DENUNCIA } from './constantes.js';
import { paraData } from './formatos.js';

/**
 * Fila de moderação (Fase 7): várias denúncias sobre o MESMO alvo (publicação, dica ou utilizador) juntam-se
 * numa só entrada para o moderador decidir uma vez. Puro - testa-se sem browser.
 */
export const chaveDoAlvo = d => `${d.alvoTipo}:${d.alvoId}`;

/** Denúncias (lista plana, como vêm do Firestore) -> entradas por alvo, as mais denunciadas/antigas primeiro. */
export function agruparPorAlvo(denuncias) {
  const mapa = new Map();
  for (const d of denuncias ?? []) {
    const k = chaveDoAlvo(d);
    if (!mapa.has(k)) mapa.set(k, { chave: k, alvoTipo: d.alvoTipo, alvoId: d.alvoId, alvoUtilizadorId: d.alvoUtilizadorId ?? null, denuncias: [] });
    mapa.get(k).denuncias.push(d);
  }
  return [...mapa.values()].map(g => {
    const ordenadas = [...g.denuncias].sort((a, b) => (paraData(a.criadoEm)?.getTime() ?? 0) - (paraData(b.criadoEm)?.getTime() ?? 0));
    const motivos = {};
    ordenadas.forEach(d => { motivos[d.motivo] = (motivos[d.motivo] ?? 0) + 1; });
    return {
      ...g,
      denuncias: ordenadas,
      total: ordenadas.length,
      motivos,
      copia: ordenadas[ordenadas.length - 1]?.copia ?? null,
      primeiraEm: ordenadas[0]?.criadoEm ?? null,
      ultimaEm: ordenadas[ordenadas.length - 1]?.criadoEm ?? null,
      resolvida: ordenadas.every(d => d.estado === 'RESOLVIDA'),
    };
  }).sort((a, b) => b.total - a.total || (paraData(a.primeiraEm)?.getTime() ?? 0) - (paraData(b.primeiraEm)?.getTime() ?? 0));
}

/** "Spam (2), Assédio (1)" */
export const resumoDeMotivos = motivos =>
  Object.entries(motivos ?? {}).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${MOTIVOS_DENUNCIA[m] ?? m}${n > 1 ? ` (${n})` : ''}`).join(', ');

export const rotuloDoAlvo = tipo => ALVOS_DENUNCIA[tipo] ?? tipo;

/** Que decisões fazem sentido para cada tipo de alvo. */
export const decisoesPossiveis = alvoTipo =>
  alvoTipo === 'UTILIZADOR' ? ['MANTER'] : ['MANTER', 'REMOVER'];

/** Caminho do documento do alvo (para ver o estado actual). `null` para utilizadores. */
export function caminhoDoAlvo(g) {
  if (g.alvoTipo === 'PUBLICACAO') return `publicacoes/${g.alvoId}`;
  if (g.alvoTipo === 'MATANGA') return `matangas/${g.alvoId}`; // Fase 9
  if (g.alvoTipo === 'COMENTARIO') {
    const [pub, com] = String(g.alvoId).split('~');
    return pub && com ? `publicacoes/${pub}/comentarios/${com}` : null;
  }
  return null;
}

export const ESTADO_DO_ALVO = {
  ACTIVA: 'No ar', ACTIVO: 'No ar', EM_REVISAO: 'Oculto (à espera de decisão)', REMOVIDA: 'Removida', REMOVIDO: 'Removido',
};

/** Período do ranking: dá ao back-office o texto "Semana de 2 nov.". */
export const textoDoPeriodo = (periodo, inicio) => {
  const d = paraData(inicio);
  if (!d || periodo === 'geral') return periodo === 'geral' ? 'Desde sempre' : '—';
  return `${periodo === 'mensal' ? 'Mês de' : 'Semana de'} ${d.toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', timeZone: 'Africa/Luanda' })}`;
};
