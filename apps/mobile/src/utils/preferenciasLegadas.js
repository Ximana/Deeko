import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Preferências que, antes da Fase 2, viviam só neste telemóvel (AsyncStorage).
 * Agora vivem no perfil (`utilizadores/{uid}.preferencias`); isto só serve para as MIGRAR uma vez
 * (ver ContextoAutenticacao) e depois apagar. Pode ser removido quando já ninguém tiver versões antigas.
 */

const CHAVE_BENEFICIOS = '@deeko/notificarBeneficios';

/** `true`/`false` se o utilizador tinha escolhido algo, `null` se nunca escolheu (ou se já foi migrada). */
export async function lerPreferenciaBeneficiosLegada() {
  try {
    const guardado = await AsyncStorage.getItem(CHAVE_BENEFICIOS);
    return guardado == null ? null : guardado === 'true';
  } catch {
    return null;
  }
}

export async function limparPreferenciaBeneficiosLegada() {
  try {
    await AsyncStorage.removeItem(CHAVE_BENEFICIOS);
  } catch {
    // tenta-se de novo na próxima vez
  }
}
