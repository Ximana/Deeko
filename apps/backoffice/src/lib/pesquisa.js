/**
 * Índice de pesquisa (Fase 14) no back-office: funções PURAS. O índice é mantido por gatilhos no servidor (functions/pesquisa/); o painel
 * só mostra o estado, inspecciona uma entrada e reconstrói em lotes. Espelha functions/pesquisa/modelo.js (TIPOS).
 */
export const TIPOS = ['PESSOA', 'PUBLICACAO', 'DESAFIO', 'MATANGA', 'EVENTO', 'PARCEIRO', 'RECOMPENSA'];

/** Cada reconstrução tem duas fases: indexar a origem e depois apagar as entradas órfãs. */
export const FASES = ['ORIGEM', 'INDICE'];

export const total = contagens => TIPOS.reduce((s, t) => s + (Number.isFinite(contagens?.[t]) ? contagens[t] : 0), 0);

/** Soma o resultado de um lote ao acumulado da reconstrução (o painel mostra-o a crescer). */
export function somarLote(acumulado, lote) {
  const a = acumulado ?? { lotes: 0, processados: 0, indexados: 0, actualizados: 0, removidos: 0, semAlteracoes: 0, falhas: 0 };
  return {
    lotes: a.lotes + 1,
    processados: a.processados + (lote?.processados ?? 0),
    indexados: a.indexados + (lote?.indexados ?? 0),
    actualizados: a.actualizados + (lote?.actualizados ?? 0),
    removidos: a.removidos + (lote?.removidos ?? 0),
    semAlteracoes: a.semAlteracoes + (lote?.semAlteracoes ?? 0),
    falhas: a.falhas + (lote?.falhas ?? 0),
  };
}

/** Verdadeiro se o tipo/id escritos têm o formato aceite pelo servidor. */
export const idValido = id => typeof id === 'string' && id.trim().length > 0 && id.length <= 200 && !id.includes('/');

/**
 * Percorre as duas fases de um tipo chamando `lote({ tipo, fase, depoisDe })` até `proximo` ser nulo. `aoProgredir(acumulado, fase)` é
 * chamado depois de cada lote; `parar()` permite ao utilizador interromper (o que já foi feito fica feito: tudo é idempotente).
 */
export async function reconstruirTipo({ tipo, lote, aoProgredir = () => {}, parar = () => false, maxLotes = 500 }) {
  let acumulado = null;
  for (const fase of FASES) {
    let depoisDe = null;
    for (let i = 0; i < maxLotes; i += 1) {
      if (parar()) return { acumulado, interrompido: true };
      const r = await lote({ tipo, fase, depoisDe });
      acumulado = somarLote(acumulado, r);
      aoProgredir(acumulado, fase);
      if (!r?.proximo) break;
      depoisDe = r.proximo;
    }
  }
  return { acumulado, interrompido: false };
}
