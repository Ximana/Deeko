/**
 * Níveis do utilizador - evocativos, não numerados. Em vez de "Nível 4",
 * a pessoa está "Duro" ou "Casca grossa".
 *
 * O NÍVEL DEPENDE SÓ DOS QUILÓMETROS PERCORRIDOS (Fase 4).
 * Antes era uma fórmula com actividades, dias seguidos, desafios e SALDO de pontos. O saldo
 * tem de sair: os pontos gastam-se (Fezada) e quem trocasse pontos por recompensas
 * desceria de nível. Os quilómetros não: só sobem.
 *
 * `distanciaTotalKm` é calculado e guardado pelo SERVIDOR (Cloud Function, ao validar cada
 * actividade; conta só actividades válidas e a distância medida a partir do percurso). O
 * telemóvel só lê - não há maneira de subir de nível com um cliente alterado.
 * Eliminar uma actividade (ou o administrador rejeitá-la num recurso) retira os seus
 * quilómetros; gastar pontos nunca.
 *
 * Limiares: valores de arranque (uma pessoa que corra 15 km por semana chega a Kota em
 * cerca de 3 semanas e a Duro em cerca de 6 meses). Ajustar aqui, é o único sítio.
 */

// Ordem do mais baixo ao mais alto - usada tanto para decidir o nível atingido
// como para desenhar a lista em `EcraNiveis`.
export const NIVEIS = [
  { chave: 'MONAMI', nome: 'Monami', kmMinimos: 0 },
  { chave: 'KOTA', nome: 'Kota', kmMinimos: 50 },
  { chave: 'MAU', nome: 'Mau', kmMinimos: 150 },
  { chave: 'DURO', nome: 'Duro', kmMinimos: 400 },
  { chave: 'EXTREMAMENTE_DURO', nome: 'Extremamente duro', kmMinimos: 900 },
  { chave: 'CASCA_GROSSA', nome: 'Casca grossa', kmMinimos: 2000 },
];

const numeroSeguro = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Nível correspondente a uma distância total (km), com o necessário para uma barra de
 * progresso até ao seguinte:
 *   - `indice`: posição em NIVEIS (para comparar "já alcançado" na lista)
 *   - `proximo`: o nível seguinte, ou `null` se já for o Casca grossa
 *   - `progresso`: 0 a 1, progresso dentro do escalão actual
 *   - `kmParaProximo`: quantos km faltam (0 no último nível)
 */
export function obterNivel(distanciaTotalKm) {
  const km = numeroSeguro(distanciaTotalKm);
  let indice = 0;
  for (let i = 0; i < NIVEIS.length; i += 1) {
    if (km >= NIVEIS[i].kmMinimos) indice = i;
  }
  const actual = NIVEIS[indice];
  const proximo = NIVEIS[indice + 1] ?? null;
  const progresso = proximo ? Math.min(1, Math.max(0, (km - actual.kmMinimos) / (proximo.kmMinimos - actual.kmMinimos))) : 1;
  const kmParaProximo = proximo ? Math.max(0, Math.round((proximo.kmMinimos - km) * 10) / 10) : 0;
  return { ...actual, indice, proximo, progresso, kmParaProximo, distanciaTotalKm: km };
}

/** Atalho: nível do utilizador directamente a partir dos seus dados (`distanciaTotalKm`). */
export function calcularNivelUtilizador(utilizador) {
  return obterNivel(utilizador?.distanciaTotalKm);
}

export default { NIVEIS, obterNivel, calcularNivelUtilizador };
