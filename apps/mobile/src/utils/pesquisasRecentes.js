import AsyncStorage from '@react-native-async-storage/async-storage';

const CHAVE = '@deeko/pesquisasRecentes';
const MAX_RECENTES = 8;
const MIN_CARACTERES = 2;

/**
 * Pesquisas recentes do utilizador (mais recente primeiro), guardadas no
 * dispositivo. Não repete termos (sem distinguir maiúsculas) e mantém só
 * as últimas MAX_RECENTES.
 *
 * TODO API: se o histórico passar a ser por conta (várias sessões/dispositivos),
 * trocar por `GET/POST/DELETE /pesquisas/recentes`.
 */

export async function obterPesquisasRecentes() {
  try {
    const guardado = await AsyncStorage.getItem(CHAVE);
    const lista = guardado ? JSON.parse(guardado) : [];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

async function guardar(lista) {
  try {
    await AsyncStorage.setItem(CHAVE, JSON.stringify(lista));
  } catch {
    // Sem armazenamento disponível - o histórico só dura esta sessão.
  }
}

/** Acrescenta (ou sobe para o topo) um termo. Devolve a lista actualizada. */
export async function adicionarPesquisaRecente(termo) {
  const limpo = (termo ?? '').trim().replace(/\s+/g, ' ');
  const actuais = await obterPesquisasRecentes();
  if (limpo.length < MIN_CARACTERES) return actuais;
  const semRepetido = actuais.filter(t => t.toLowerCase() !== limpo.toLowerCase());
  const actualizados = [limpo, ...semRepetido].slice(0, MAX_RECENTES);
  await guardar(actualizados);
  return actualizados;
}

export async function removerPesquisaRecente(termo) {
  const actuais = await obterPesquisasRecentes();
  const actualizados = actuais.filter(t => t !== termo);
  await guardar(actualizados);
  return actualizados;
}

export async function limparPesquisasRecentes() {
  await guardar([]);
  return [];
}

export default { obterPesquisasRecentes, adicionarPesquisaRecente, removerPesquisaRecente, limparPesquisasRecentes };
