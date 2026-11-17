import { Platform } from 'react-native';

/**
 * Canais de notificação do Android (8+): o utilizador pode silenciar cada tipo nas definições do telemóvel.
 *
 * Os ids TÊM de coincidir com `CANAL` em functions/notificacoes/catalogo.js (o servidor indica o canal no push)
 * e com o canal por omissão do AndroidManifest (`novidades`). Criam-se no arranque da app, ANTES de chegar
 * qualquer push: se o canal não existir, o Android usa um genérico e o utilizador perde o controlo.
 * Criar um canal que já existe não faz nada (a importância só o utilizador a muda).
 * No iOS não há canais: o servidor usa `thread-id` para agrupar.
 */
// Importância do Notifee (AndroidImportance): DEFAULT = 3, HIGH = 4. Em número para este ficheiro não depender do módulo nativo.
const IMPORTANCIA = { DEFAULT: 3, HIGH: 4 };

export const CANAIS_NOTIFICACAO = [
  { id: 'amigos', name: 'Amigos', description: 'Pedidos de amizade, pedidos aceites e actividade dos teus amigos.', importance: IMPORTANCIA.HIGH },
  { id: 'interaccoes', name: 'Kules e dicas', description: 'Quando reagem ou comentam as tuas publicações.', importance: IMPORTANCIA.DEFAULT },
  { id: 'desafios', name: 'Desafios e conquistas', description: 'Desafios concluídos e conquistas novas.', importance: IMPORTANCIA.HIGH },
  { id: 'comunidade', name: 'Matanga e eventos', description: 'Convites, pedidos de entrada, lembretes e avisos dos teus eventos.', importance: IMPORTANCIA.HIGH },
  { id: 'conta', name: 'Avisos da conta', description: 'Actividades sinalizadas ou aprovadas pela equipa.', importance: IMPORTANCIA.HIGH },
  { id: 'novidades', name: 'Novidades e benefícios', description: 'Comunicados da equipa e novos benefícios dos parceiros.', importance: IMPORTANCIA.DEFAULT },
];

export const CANAL_OMISSAO = 'novidades';

/** Id do canal de um push (o servidor envia-o em `notification.android.channelId`). */
export function canalDe(mensagem) {
  const id = mensagem?.notification?.android?.channelId ?? mensagem?.data?.canal;
  return CANAIS_NOTIFICACAO.some(c => c.id === id) ? id : CANAL_OMISSAO;
}

export async function criarCanaisNotificacao() {
  if (Platform.OS !== 'android') {return;}
  try {
    const notifee = require('@notifee/react-native').default;
    await Promise.all(CANAIS_NOTIFICACAO.map(({ id, name, description, importance }) => notifee.createChannel({ id, name, description, importance })));
  } catch {
    // Sem canais o Android usa o genérico: pior, mas as notificações continuam a chegar.
  }
}
