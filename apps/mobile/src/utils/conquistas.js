/**
 * Conquistas - lógica pura do lado da APP (Fase 6). Quem ATRIBUI é o servidor
 * (functions/desafios/conquistas.js); aqui só se mostra o que ele atribuiu e, nas ainda por
 * obter, o caminho que falta (a partir dos contadores do servidor no perfil).
 */
export const TIPOS_CONQUISTA = {
  TOTAL_ACTIVIDADES: { contador: 'totalActividades', unidade: 'actividades' },
  DISTANCIA_TOTAL: { contador: 'distanciaTotalKm', unidade: 'km' },
  SEQUENCIA_DIAS: { contador: 'diasConsistentesSeguidos', unidade: 'dias' },
  DESAFIOS_CONCLUIDOS: { contador: 'desafiosConcluidos', unidade: 'desafios' },
  DISTANCIA_ACTIVIDADE: { contador: null, unidade: 'km' }, // numa só actividade: não há contador
};
const NOVA_ATE_MS = 48 * 3600 * 1000;

const numero = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * Definições activas + as obtidas -> lista para o ecrã.
 * As obtidas aparecem SEMPRE (mesmo que a definição tenha sido desactivada depois): têm uma cópia.
 * `progresso` (0..1) só existe nas por obter com contador; `valor` é o que falta mostrar.
 */
export function montarConquistas({ definicoes = [], obtidas = [], utilizador = null, agora = Date.now() }) {
  const obtida = new Map(obtidas.map(o => [o.id, o]));
  const itens = definicoes.map(d => {
    const o = obtida.get(d.id);
    const contador = TIPOS_CONQUISTA[d.tipo]?.contador;
    const valor = contador && utilizador ? numero(utilizador[contador]) : null;
    return {
      id: d.id,
      titulo: d.titulo,
      descricao: d.descricao,
      icon: d.icone,
      obtida: !!o,
      obtidaEmMs: o?.obtidaEmMs ?? null,
      nova: !!o && o.obtidaEmMs != null && agora - o.obtidaEmMs < NOVA_ATE_MS,
      limiar: d.limiar,
      unidade: d.unidade,
      valor,
      progresso: !o && valor != null && d.limiar > 0 ? Math.max(0, Math.min(1, valor / d.limiar)) : null,
      ordem: d.ordem ?? 0,
      tipo: d.tipo,
      categoria: d.categoria ?? 'BRONZE',
      cor: d.cor ?? null,
      imagemUrl: d.imagemUrl ?? null,
      mensagem: o?.mensagem ?? d.mensagem ?? null,
      oculta: !!d.oculta,
      kmNaConquista: o?.kmNaConquista ?? null,
      distanciaActividadeKm: o?.distanciaActividadeKm ?? null,
    };
  }).filter(i => i.obtida || !i.oculta); // as "ocultas" só aparecem depois de ganhas
  obtidas.filter(o => !definicoes.some(d => d.id === o.id)).forEach(o => {
    itens.push({
      id: o.id, titulo: o.titulo, descricao: o.descricao, icon: o.icone, obtida: true, obtidaEmMs: o.obtidaEmMs,
      nova: o.obtidaEmMs != null && agora - o.obtidaEmMs < NOVA_ATE_MS, limiar: o.limiar, unidade: o.unidade, valor: null, progresso: null, ordem: -1,
      tipo: o.tipo, categoria: o.categoria ?? 'BRONZE', cor: o.cor ?? null, imagemUrl: o.imagemUrl ?? null, mensagem: o.mensagem ?? null,
      oculta: false, kmNaConquista: o.kmNaConquista ?? null, distanciaActividadeKm: o.distanciaActividadeKm ?? null,
    });
  });
  // Obtidas primeiro (as mais recentes no topo), depois as por obter pela ordem do back-office.
  return itens.sort((a, b) => (a.obtida === b.obtida ? (a.obtida ? (b.obtidaEmMs ?? 0) - (a.obtidaEmMs ?? 0) : a.ordem - b.ordem || a.limiar - b.limiar) : a.obtida ? -1 : 1));
}

export const textoProgresso = c => (c.valor != null && c.limiar ? `${Math.min(Math.round(c.valor * 10) / 10, c.limiar)}/${c.limiar} ${c.unidade ?? ''}`.replace(/\./g, ',').trim() : '');

export default { montarConquistas, textoProgresso };
