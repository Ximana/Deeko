import { navigationRef } from '../navigation/NavegadorRaiz';
import { ROTAS } from '../navigation/rotas';
import { cores } from '../theme/cores';
import { eNotificacaoDoServidor, tratarToque } from './notificacoesPush';

/**
 * Notificação persistente + serviço em primeiro plano (Android) para a
 * actividade em curso.
 *
 * O `@notifee/react-native` é um módulo nativo: só funciona depois de
 * `npm install @notifee/react-native` e de reconstruir a app nativa
 * (não chega recarregar o Metro). Ver docs/CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md
 * para os passos todos (permissões no AndroidManifest, ícone da
 * notificação, Background Modes no iOS, etc.).
 *
 * Este ficheiro protege todas as chamadas com try/catch e um require
 * opcional, para a app continuar a funcionar normalmente (só sem a
 * notificação persistente) enquanto o módulo nativo não estiver
 * instalado/ligado.
 */
let notifee = null;
let AndroidImportance = null;
let AndroidCategory = null;
let AndroidVisibility = null;
let EventType = null;

try {
  // eslint-disable-next-line global-require
  const modulo = require('@notifee/react-native');
  notifee = modulo.default;
  AndroidImportance = modulo.AndroidImportance;
  AndroidCategory = modulo.AndroidCategory;
  AndroidVisibility = modulo.AndroidVisibility;
  EventType = modulo.EventType;
} catch (erro) {
  console.warn(
    '[notificacaoActividade] @notifee/react-native não está instalado, a notificação ' +
      'de actividade em curso fica desactivada. Ver docs/CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md.',
  );
}

const ID_CANAL_ANDROID = 'actividade-em-curso';
const ID_NOTIFICACAO = 'actividade-em-curso';
const ID_ACCAO_ABRIR = 'abrir-actividade';

// Cor da identidade da app (verde-lima). No Android, sem `color` a notificação
// usa a cor de destaque do sistema (azul em muitos telemóveis) no ícone e no
// nome da app. Vem do tema, a única fonte das cores da marca (theme/cores.js).
const COR_NOTIFICACAO = cores.primary;

const LABEL_TIPO = { CORRIDA: 'Kibidi', CICLISMO: 'Pedalada', CAMINHADA: 'Matutinar' };

let canalCriado = false;
let servicoRegistado = false;

async function garantirCanal() {
  if (!notifee || canalCriado) return;
  await notifee.createChannel({
    id: ID_CANAL_ANDROID,
    name: 'Actividade em curso',
    description: 'Notificação contínua enquanto tens uma actividade a decorrer.',
    importance: AndroidImportance.DEFAULT,
    visibility: AndroidVisibility.PUBLIC,
  });
  canalCriado = true;
}

function tituloActividade(actividade) {
  return LABEL_TIPO[actividade?.tipo] ?? 'Actividade';
}

/**
 * Pede a permissão de notificações (obrigatório a partir do Android 13
 * e sempre recomendado no iOS). Chamar antes de iniciar a primeira
 * actividade - ex.: no ecrã "Nova actividade".
 */
export async function pedirPermissaoNotificacoes() {
  if (!notifee) return false;
  try {
    const resultado = await notifee.requestPermission();
    return resultado.authorizationStatus >= 1; // AUTHORIZED ou PROVISIONAL
  } catch (erro) {
    return false;
  }
}

/**
 * Regista a função que mantém o serviço Android em primeiro plano -
 * é isto que impede o sistema operativo de matar a app enquanto a
 * actividade está em curso e a app está em segundo plano. Só precisa
 * de ser chamada uma vez, o mais cedo possível (ver index.js).
 */
export function registarServicoPrimeiroPlano() {
  if (!notifee || servicoRegistado) return;
  notifee.registerForegroundService(
    () =>
      // Mantém-se pendente enquanto a notificação em primeiro plano
      // estiver visível. O Notifee pára o serviço sozinho quando
      // chamamos stopForegroundService()/cancelNotification().
      new Promise(() => {}),
  );
  servicoRegistado = true;
}

/**
 * Mostra (ou actualiza) a notificação persistente da actividade em
 * curso. No Android usa "showChronometer" - é o próprio sistema
 * operativo a fazer o relógio andar na notificação, sem a app precisar
 * de a estar sempre a reescrever (poupa bateria).
 */
export async function mostrarNotificacaoActividade(actividade) {
  if (!notifee || !actividade) return;
  try {
    await garantirCanal();
    const pausada = !!actividade.pausadaDesdeMs;
    const corpo = !pausada
      ? 'A decorrer · toca para ver'
      : actividade.pausaAutomatica
        ? 'Em pausa · sem movimento detectado'
        : 'Em pausa · toca para retomar';
    await notifee.displayNotification({
      id: ID_NOTIFICACAO,
      title: `Deeko · ${tituloActividade(actividade)} em curso`,
      body: corpo,
      android: {
        channelId: ID_CANAL_ANDROID,
        asForegroundService: true,
        ongoing: true,
        autoCancel: false,
        category: AndroidCategory.STATUS,
        smallIcon: 'ic_notification', // ver docs/CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md
        color: COR_NOTIFICACAO,
        showChronometer: !pausada,
        chronometerDirection: 'up',
        timestamp: actividade.inicioMs,
        pressAction: { id: ID_ACCAO_ABRIR, launchActivity: 'default' },
      },
      ios: {
        categoryId: ID_ACCAO_ABRIR,
      },
      data: { rota: ROTAS.INICIAR_ACTIVIDADE },
    });
  } catch (erro) {
    console.warn('[notificacaoActividade] Não foi possível mostrar a notificação:', erro?.message);
  }
}

// Actualizar é mostrar de novo com os dados mais recentes (mesmo id → o
// sistema substitui a notificação existente em vez de duplicar).
export const actualizarNotificacaoActividade = mostrarNotificacaoActividade;

/**
 * Remove a notificação e pára o serviço em primeiro plano - chamar ao
 * concluir ou descartar a actividade.
 */
export async function pararNotificacaoActividade() {
  if (!notifee) return;
  try {
    await notifee.stopForegroundService();
  } catch (erro) {
    // Sem serviço activo - nada a fazer.
  }
  try {
    await notifee.cancelNotification(ID_NOTIFICACAO);
  } catch (erro) {
    // Notificação já não existia.
  }
}

function irParaEcraDaActividade() {
  if (!navigationRef.isReady()) return;
  navigationRef.navigate(ROTAS.TAB_DESAFIOS, { screen: ROTAS.INICIAR_ACTIVIDADE });
}

/**
 * Liga os toques na notificação - com a app aberta, em segundo plano,
 * ou totalmente fechada - à navegação para o ecrã de acompanhamento.
 * Chamar uma única vez, perto da raiz da app (ver App.js).
 */
export function configurarListenerNotificacoes() {
  if (!notifee) return () => {};

  const foiPressionada = (type, detail) =>
    type === EventType.PRESS || detail?.pressAction?.id === ID_ACCAO_ABRIR;

  // As notificações do Notifee são de dois tipos: a da actividade em curso (abre o acompanhamento) e as do
  // servidor mostradas com a app aberta (Fase 8: levam `ecra` + parâmetros e abrem o seu destino).
  const aoTocar = (type, detail) => {
    if (eNotificacaoDoServidor(detail?.notification)) {
      if (type === EventType.PRESS) tratarToque(detail.notification.data);
      return;
    }
    if (foiPressionada(type, detail)) irParaEcraDaActividade();
  };

  const cancelarPrimeiroPlano = notifee.onForegroundEvent(({ type, detail }) => aoTocar(type, detail));

  notifee.onBackgroundEvent(async ({ type, detail }) => aoTocar(type, detail));

  // A app estava totalmente fechada e foi aberta a partir da notificação.
  notifee
    .getInitialNotification()
    .then(inicial => {
      if (!inicial) return;
      if (eNotificacaoDoServidor(inicial.notification)) tratarToque(inicial.notification.data);
      else irParaEcraDaActividade();
    })
    .catch(() => {});

  return () => cancelarPrimeiroPlano?.();
}
