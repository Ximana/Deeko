import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getAnalytics,
  logEvent,
  setAnalyticsCollectionEnabled,
  setUserId as definirUtilizadorAnalytics,
} from '@react-native-firebase/analytics';
import {
  getCrashlytics,
  log as registarLogCrashlytics,
  recordError,
  setAttributes,
  setCrashlyticsCollectionEnabled,
  setUserId as definirUtilizadorCrashlytics,
} from '@react-native-firebase/crashlytics';

/**
 * Telemetria: Analytics (o que os utilizadores fazem) + Crashlytics (o que
 * rebenta). Regras de ouro:
 *
 *  1. NUNCA enviar dados pessoais (email, NIF, nome, contacto, localização
 *     exacta). Só eventos da lista `EVENTOS` e só os parâmetros permitidos;
 *     tudo o resto é descartado (ver `sanear`).
 *  2. O utilizador é identificado só pelo `uid` do Firebase (opaco).
 *  3. Nunca lança erro nem bloqueia a app: telemetria é secundária.
 *  4. Respeita a escolha do utilizador (Definições) e o valor por omissão do
 *     ambiente (`telemetria` em src/config/ambientes.js).
 */

const CHAVE_PREFERENCIA = '@deeko/telemetria';

// Nome do evento -> parâmetros permitidos. Para medir algo novo, acrescenta-o
// aqui (e pensa se o parâmetro pode identificar alguém: se pode, não o ponhas).
export const EVENTOS = {
  REGISTO_INICIADO: 'registo_iniciado',
  VERIFICACAO_ENVIADA: 'verificacao_enviada', // canal
  VERIFICACAO_CONCLUIDA: 'verificacao_concluida', // canal
  REGISTO_CONCLUIDO: 'registo_concluido', // metodo, canal_verificacao
  LOGIN: 'login', // metodo
  LOGOUT: 'logout',
  CONTA_ELIMINADA: 'conta_eliminada',
  PERFIL_ACTUALIZADO: 'perfil_actualizado', // campos (nº), foto
  SENHA_ALTERADA: 'senha_alterada',
  ERRO_AUTENTICACAO: 'erro_autenticacao', // codigo, accao
  ACTIVIDADE_INICIADA: 'actividade_iniciada', // tipo
  ACTIVIDADE_CONCLUIDA: 'actividade_concluida', // tipo, distancia_km, duracao_min, valida
  ACTIVIDADE_SINCRONIZADA: 'actividade_sincronizada', // tentativas, pontos
  ACTIVIDADE_ELIMINADA: 'actividade_eliminada', // sincronizada
  ACTIVIDADE_RECUPERADA: 'actividade_recuperada', // opcao
};

const PARAMETROS_PERMITIDOS = {
  [EVENTOS.REGISTO_INICIADO]: [],
  [EVENTOS.VERIFICACAO_ENVIADA]: ['canal'],
  [EVENTOS.VERIFICACAO_CONCLUIDA]: ['canal'],
  [EVENTOS.REGISTO_CONCLUIDO]: ['metodo', 'canal_verificacao'],
  [EVENTOS.LOGIN]: ['metodo'],
  [EVENTOS.LOGOUT]: [],
  [EVENTOS.CONTA_ELIMINADA]: [],
  [EVENTOS.PERFIL_ACTUALIZADO]: ['campos', 'foto'],
  [EVENTOS.SENHA_ALTERADA]: [],
  [EVENTOS.ERRO_AUTENTICACAO]: ['codigo', 'accao'],
  [EVENTOS.ACTIVIDADE_INICIADA]: ['tipo'],
  [EVENTOS.ACTIVIDADE_CONCLUIDA]: ['tipo', 'distancia_km', 'duracao_min', 'valida'],
  [EVENTOS.ACTIVIDADE_SINCRONIZADA]: ['tentativas', 'pontos'],
  [EVENTOS.ACTIVIDADE_ELIMINADA]: ['sincronizada'],
  [EVENTOS.ACTIVIDADE_RECUPERADA]: ['opcao'],
};

const MAX_TEXTO = 40;

// Parece um email ou um número longo (NIF, telemóvel, cartão)? Então é dado
// pessoal e não sai da app, mesmo que alguém o passe por engano.
const parecerDadoPessoal = valor =>
  typeof valor === 'string' && (valor.includes('@') || /\d{7,}/.test(valor.replace(/[\s.-]/g, '')));

/**
 * Valida e limpa um evento. Devolve `{ nome, params }` ou `null` se o evento
 * não existir. Parâmetros fora da lista, inválidos ou pessoais são descartados.
 */
export function sanear(nome, params = {}) {
  const permitidos = PARAMETROS_PERMITIDOS[nome];
  if (!permitidos) return null;

  const limpos = {};
  permitidos.forEach(chave => {
    const valor = params?.[chave];
    if (typeof valor === 'number' && Number.isFinite(valor)) {
      limpos[chave] = Math.round(valor * 100) / 100;
    } else if (typeof valor === 'boolean') {
      limpos[chave] = valor ? 1 : 0;
    } else if (typeof valor === 'string' && valor.length > 0 && !parecerDadoPessoal(valor)) {
      limpos[chave] = valor.slice(0, MAX_TEXTO);
    }
  });
  return { nome, params: limpos };
}

let activa = true; // estado actual da recolha (espelha o que foi aplicado)

const seguro = fn => {
  try {
    const resultado = fn();
    if (resultado && typeof resultado.catch === 'function') resultado.catch(() => {});
  } catch {
    // telemetria nunca pode partir a app
  }
};

/** Preferência guardada pelo utilizador (`true`/`false`) ou `null` se nunca escolheu. */
export async function preferenciaTelemetria() {
  try {
    const valor = await AsyncStorage.getItem(CHAVE_PREFERENCIA);
    return valor === null ? null : valor === 'true';
  } catch {
    return null;
  }
}

function aplicarRecolha(analytics, crashlytics) {
  seguro(() => setAnalyticsCollectionEnabled(getAnalytics(), analytics));
  seguro(() => setCrashlyticsCollectionEnabled(getCrashlytics(), crashlytics));
  activa = analytics || crashlytics;
}

/**
 * Arranque: aplica a escolha do utilizador; se nunca escolheu, o valor por
 * omissão do ambiente (`ambiente.telemetria`).
 */
export async function iniciarTelemetria(ambiente) {
  const escolha = await preferenciaTelemetria();
  const analytics = escolha ?? !!ambiente?.telemetria?.analytics;
  const crashlytics = escolha ?? !!ambiente?.telemetria?.crashlytics;
  aplicarRecolha(analytics, crashlytics);
  seguro(() => setAttributes(getCrashlytics(), { ambiente: String(ambiente?.nome ?? 'desconhecido') }));
  return { analytics, crashlytics };
}

/** Ligar/desligar pelo utilizador (Definições). Fica guardado. */
export async function definirTelemetriaActiva(valor) {
  await AsyncStorage.setItem(CHAVE_PREFERENCIA, valor ? 'true' : 'false').catch(() => {});
  aplicarRecolha(!!valor, !!valor);
}

export async function telemetriaActiva() {
  const escolha = await preferenciaTelemetria();
  return escolha ?? activa;
}

export function registarEvento(nome, params) {
  const evento = sanear(nome, params);
  if (!evento) {
    if (__DEV__) console.warn(`[telemetria] Evento desconhecido ignorado: "${nome}". Acrescenta-o a EVENTOS.`);
    return;
  }
  seguro(() => logEvent(getAnalytics(), evento.nome, evento.params));
}

export function registarEcra(nome) {
  if (!nome) return;
  // `logScreenView` está obsoleto no RNFirebase v22 (avisava em cada ecrã); é só um atalho para este evento padrão do GA4.
  seguro(() => logEvent(getAnalytics(), 'screen_view', { screen_name: String(nome), screen_class: String(nome) }));
}

/** Associa (ou, com `null`, desassocia) a sessão ao uid do Firebase. */
export function definirUtilizadorTelemetria(uid) {
  seguro(() => definirUtilizadorAnalytics(getAnalytics(), uid ?? null));
  seguro(() => definirUtilizadorCrashlytics(getCrashlytics(), uid ?? ''));
}

/** Regista um erro NÃO fatal (que a app tratou) no Crashlytics. */
export function registarErro(erro, contexto) {
  const excepcao = erro instanceof Error ? erro : new Error(String(erro?.message ?? erro));
  if (__DEV__) console.warn(`[erro${contexto ? `:${contexto}` : ''}]`, excepcao.message);
  seguro(() => {
    if (contexto) registarLogCrashlytics(getCrashlytics(), `contexto: ${contexto}`);
    recordError(getCrashlytics(), excepcao);
  });
}
