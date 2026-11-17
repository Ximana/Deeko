import AsyncStorage from '@react-native-async-storage/async-storage';

const CHAVE_CRIADOS = '@deeko/eventosCriados';
const CHAVE_INSCRICOES = '@deeko/eventosInscricoes';
const MAX_EVENTOS_CRIADOS = 100;

/**
 * Eventos - dois tipos de dado guardados localmente, à parte da lista de
 * exemplo em dadosSimulados.js:
 *   1) eventos CRIADOS pelo próprio utilizador ("criar eventos");
 *   2) desvios ao estado de inscrição de QUALQUER evento, criado ou de
 *      exemplo ("inscrição") - mesmo princípio de "só guardar o que
 *      mudou" usado em utils/clubes.js.
 *
 * TODO API: `criarEvento` passa a ser um `POST /eventos`; `alternarInscricao`
 * um `POST/DELETE /eventos/:id/inscricoes`; e a lista final deixa de
 * precisar de juntar nada localmente - vem já pronta do `GET /eventos`.
 */

export async function obterEventosCriados() {
  try {
    const guardado = await AsyncStorage.getItem(CHAVE_CRIADOS);
    return guardado ? JSON.parse(guardado) : [];
  } catch {
    return [];
  }
}

export async function criarEvento({
  titulo, tipo, dataISO, local, capacidade, descricao, bannerUri, preco, regulamento, rota,
}) {
  const actuais = await obterEventosCriados();
  const novo = {
    id: `evento-local-${Date.now()}`,
    titulo: titulo.trim(),
    tipo,
    data: dataISO,
    local: local.trim(),
    descricao: descricao?.trim() || '',
    // Banner/imagem do evento (URI local). TODO API: enviar para o armazenamento.
    bannerUrl: bannerUri ?? null,
    // Preço da inscrição em Kz (0 = gratuita). Pago ⇒ referência Multicaixa.
    preco: Math.max(0, Math.round(Number(preco) || 0)),
    // Regulamento escrito pelo organizador → uma secção única.
    regulamento: regulamento?.trim() ? [{ titulo: 'Regulamento', texto: regulamento.trim() }] : [],
    // Percurso da prova: o de uma rota guardada escolhida (ou nenhum).
    percurso: rota?.pontos ?? null,
    distanciaKm: rota?.distanciaKm ?? null,
    organizador: 'Ti', // quem cria fica, para já, identificado de forma simples - sem perfis de organizador ainda
    patrocinado: false,
    capacidade: Math.max(1, Number(capacidade) || 1),
    // Quem cria um evento fica logo inscrito nele.
    participantes: 1,
    criadoPeloUtilizador: true,
  };
  const actualizados = [novo, ...actuais].slice(0, MAX_EVENTOS_CRIADOS);
  await AsyncStorage.setItem(CHAVE_CRIADOS, JSON.stringify(actualizados));
  return novo;
}

async function obterDesviosInscricao() {
  try {
    const guardado = await AsyncStorage.getItem(CHAVE_INSCRICOES);
    return guardado ? JSON.parse(guardado) : {};
  } catch {
    return {};
  }
}

/**
 * Aplica os eventos criados localmente + os desvios de inscrição sobre a
 * lista de exemplo (`eventos` de dadosSimulados.js) - pronto a mostrar
 * nas listas/detalhe.
 */
export async function obterEventosComEstado(eventosBase) {
  const [criados, desviosInscricao] = await Promise.all([obterEventosCriados(), obterDesviosInscricao()]);
  const todos = [...criados, ...eventosBase];
  return todos.map(evento => {
    if (!(evento.id in desviosInscricao)) return evento;
    const inscritoAgora = desviosInscricao[evento.id];
    // Ajusta a contagem de participantes ao mesmo tempo que a inscrição,
    // para o número mostrado na lista/detalhe nunca ficar dessincronizado.
    const participantesBase = evento.participantes ?? 0;
    const inscritoOrigem = evento.inscrito ?? false;
    let participantes = participantesBase;
    if (inscritoAgora && !inscritoOrigem) participantes += 1;
    if (!inscritoAgora && inscritoOrigem) participantes = Math.max(0, participantes - 1);
    return { ...evento, inscrito: inscritoAgora, participantes };
  });
}

export async function definirInscricaoEvento(id, inscrito, valorOrigem) {
  const desvios = await obterDesviosInscricao();
  const actualizados = { ...desvios };
  if (inscrito === valorOrigem) {
    delete actualizados[id];
  } else {
    actualizados[id] = inscrito;
  }
  await AsyncStorage.setItem(CHAVE_INSCRICOES, JSON.stringify(actualizados));
}

export default { obterEventosCriados, criarEvento, obterEventosComEstado, definirInscricaoEvento };
