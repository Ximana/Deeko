import AsyncStorage from '@react-native-async-storage/async-storage';

export { tituloAutomatico } from './actividadeModelo';

/**
 * HISTÓRICO LEGADO (anterior à Fase 3).
 *
 * Até à Fase 3 as actividades concluídas viviam aqui, no AsyncStorage (até 200, com o
 * percurso reduzido a 300 pontos). A partir da Fase 3 vivem no Firestore (percurso
 * completo em segmentos) com cópia local e fila de sincronização - ver
 * `services/actividades/`.
 *
 * Este ficheiro só LÊ e APAGA essa chave antiga, para a migração única
 * (`services/actividades/migracao.js`). Nada novo é escrito aqui.
 *
 * Nota: a chave sempre foi do TELEMÓVEL, não de uma conta - por isso o histórico
 * antigo é entregue à primeira conta real que iniciar sessão depois da actualização
 * (e a sessão demo continua a vê-lo).
 */
const CHAVE = '@deeko/historicoActividades';

export async function obterHistoricoLegado() {
  try {
    const guardado = await AsyncStorage.getItem(CHAVE);
    const lido = guardado ? JSON.parse(guardado) : [];
    return Array.isArray(lido) ? lido : [];
  } catch (erro) {
    return [];
  }
}

export async function removerHistoricoLegado() {
  try {
    await AsyncStorage.removeItem(CHAVE);
  } catch (erro) {
    // sem armazenamento: nada a fazer
  }
}

export default { obterHistoricoLegado, removerHistoricoLegado };
