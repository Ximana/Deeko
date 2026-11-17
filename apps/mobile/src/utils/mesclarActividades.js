/**
 * Junta as fontes da lista de actividades (Fase 3):
 *   servidor  - páginas já carregadas do Firestore (a verdade, quando há rede)
 *   cache     - últimas vistas, para quando o servidor não responde
 *   pendentes - concluídas neste telemóvel e ainda por enviar (aparecem sempre)
 *   ocultos   - ids com pedido de eliminação na fila (nunca aparecem)
 *
 * Ordem: início mais recente primeiro. Sem duplicados (o servidor ganha sobre a cache e
 * sobre um pendente com o mesmo id).
 */
export function mesclarActividades({ servidor = null, cache = [], pendentes = [], ocultos = new Set(), tipo = null }) {
  const passa = i => !ocultos.has(i.id) && (!tipo || tipo === 'TODAS' || i.tipo === tipo);
  const base = servidor ?? cache;
  const porId = new Map();
  pendentes.filter(passa).forEach(i => porId.set(i.id, i));
  base.filter(passa).forEach(i => porId.set(i.id, i));
  return [...porId.values()].sort((a, b) => (b.inicioMs ?? 0) - (a.inicioMs ?? 0));
}

export default { mesclarActividades };
