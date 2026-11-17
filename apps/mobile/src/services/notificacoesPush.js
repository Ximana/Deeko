import {
  getInitialNotification, onMessage, onNotificationOpenedApp, setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import { mensagens } from './firebase/inicializacao';
import { registarErro } from './firebase/telemetria';
import { abrirDestino } from '../utils/notificacoesLigacao';
import { canalDe } from './notificacoesCanais';
import { cores } from '../theme/cores';

/**
 * Push (FCM) em execução na app (Fase 8). O token e a permissão estão em firebase/dispositivos.js; o servidor
 * (functions/notificacoes/) decide QUEM recebe, segundo as preferências. Aqui trata-se do que acontece ao chegar
 * e ao tocar:
 *
 *   app FECHADA        o sistema mostra a notificação (a mensagem tem `notification`); ao tocar, `getInitialNotification`
 *   app em 2.º PLANO   idem; ao tocar, `onNotificationOpenedApp`
 *   app ABERTA         o FCM não mostra nada: mostramos nós, com o Notifee, e o toque chega por `onForegroundEvent`
 *
 * Em qualquer dos casos o toque acaba em `abrirDestino(data)` (utils/notificacoesLigacao.js), que abre o ecrã certo
 * - ou guarda o destino até a navegação e a sessão estarem prontas (arranque a frio).
 *
 * O Notifee é um módulo nativo: carrega-se com `require` protegido, como em notificacaoActividade.js.
 */
let notifee = null;
try {
  notifee = require('@notifee/react-native').default;
} catch {
  // Sem Notifee não se mostram avisos com a app aberta (a lista in-app continua a actualizar-se).
}

const COR_NOTIFICACAO = cores.primary;
const ID_ACCAO_ABRIR = 'abrir-notificacao';

/** O Notifee/FCM entrega `data` com valores em texto; ignora o que não for um objecto. */
const dadosDe = mensagem => (mensagem?.data && typeof mensagem.data === 'object' ? mensagem.data : null);

/** Um toque numa notificação (FCM ou Notifee): abre o destino. */
export function tratarToque(dados) {
  if (!dados) {return false;}
  return abrirDestino(dados);
}

/** Esta notificação do Notifee é uma das do servidor (e não a da actividade em curso)? */
export const eNotificacaoDoServidor = notificacao => typeof notificacao?.data?.ecra === 'string';

async function mostrarEmPrimeiroPlano(mensagem) {
  if (!notifee) {return;}
  const titulo = mensagem?.notification?.title;
  const corpo = mensagem?.notification?.body;
  if (!titulo && !corpo) {return;}
  const dados = dadosDe(mensagem) ?? {};
  try {
    await notifee.displayNotification({
      id: dados.notificacaoId,
      title: titulo,
      body: corpo,
      data: dados,
      android: {
        channelId: canalDe(mensagem),
        smallIcon: 'ic_notification',
        color: COR_NOTIFICACAO,
        pressAction: { id: ID_ACCAO_ABRIR, launchActivity: 'default' },
      },
      ios: { foregroundPresentationOptions: { banner: true, list: true, sound: true, badge: true } },
    });
  } catch (erro) {
    registarErro(erro, 'mostrar-push-primeiro-plano');
  }
}

/**
 * Liga as escutas do FCM (chamar UMA vez por arranque: a mensagem inicial só é entregue uma vez). `estaAutenticado()` impede mostrar avisos sem sessão. Devolve a função que as desliga.
 * Chamar uma vez, perto da raiz (NavegadorRaiz).
 */
export function iniciarPush({ estaAutenticado = () => true } = {}) {
  const cancelarMensagens = onMessage(mensagens(), async mensagem => {
    if (estaAutenticado()) {await mostrarEmPrimeiroPlano(mensagem);}
  });
  const cancelarToque = onNotificationOpenedApp(mensagens(), mensagem => tratarToque(dadosDe(mensagem)));

  // App fechada e aberta pelo toque: o FCM entrega essa mensagem uma só vez por arranque.
  getInitialNotification(mensagens())
    .then(mensagem => tratarToque(dadosDe(mensagem)))
    .catch(erro => registarErro(erro, 'push-inicial'));
  return () => {
    cancelarMensagens?.();
    cancelarToque?.();
  };
}

/**
 * Obrigatório no Android para o FCM acordar a app em segundo plano; como o servidor envia mensagens com `notification`,
 * é o sistema que as mostra e aqui não há nada a fazer. Chamar em index.js, FORA de qualquer componente.
 */
export function registarTratadorSegundoPlano() {
  try {
    setBackgroundMessageHandler(mensagens(), async () => {});
  } catch (erro) {
    registarErro(erro, 'push-segundo-plano');
  }
}

/** Número no ícone da app (iOS; em alguns launchers Android). Melhor esforço. */
export async function definirContadorIcone(n) {
  if (!notifee) {return;}
  try {
    await notifee.setBadgeCount(Math.max(0, Math.min(n, 99)));
  } catch {
    // não é essencial
  }
}

/** Limpa as notificações já mostradas pelo sistema (ao terminar sessão: eram da conta anterior). */
export async function limparNotificacoesMostradas() {
  if (!notifee) {return;}
  try {
    await notifee.cancelAllNotifications();
    await notifee.setBadgeCount(0);
  } catch {
    // não é essencial
  }
}

