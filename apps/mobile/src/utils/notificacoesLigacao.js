import { ROTAS } from '../navigation/rotas';

/**
 * Deep link das notificações (Fase 8): ao tocar - no push com a app fechada, em segundo plano ou aberta, ou na
 * lista - abre-se o ecrã certo.
 *
 * O servidor não conhece as rotas da app: envia um identificador lógico (`ecra`) e parâmetros
 * (functions/notificacoes/catalogo.js, `ECRA`). É AQUI que se traduz em navegação - mudar a navegação não
 * obriga a mexer no servidor. Um `ecra` desconhecido ou sem os parâmetros necessários abre a lista de
 * notificações (nunca um ecrã partido nem nada).
 *
 * Sem navegador pronto (app a arrancar, sessão por restaurar) o destino fica PENDENTE e abre-se assim que
 * houver sessão e navegação (`executarLigacaoPendente`, chamado pelo NavegadorRaiz).
 */

/** Dados de um push (FCM `data`, tudo texto) ou de uma notificação da lista -> { ecra, params }. */
export function normalizarDados(dados) {
  if (!dados || typeof dados !== 'object') {return { ecra: null, params: {} };}
  const { ecra = null, params, notificacaoId, tipo, ...resto } = dados;
  const parametros = params && typeof params === 'object' ? params : resto;
  return { ecra: typeof ecra === 'string' ? ecra : null, params: parametros, notificacaoId: notificacaoId ?? null, tipo: tipo ?? null };
}

const texto = v => (typeof v === 'string' && v.trim() ? v.trim() : null);

const DESTINO_LISTA = { tab: ROTAS.TAB_INICIO, ecra: ROTAS.NOTIFICACOES, params: undefined };

/**
 * { tab, ecra, params } para o navegador. Todos os destinos com detalhe abrem na pilha do Início (o
 * "Voltar" leva ao Início), excepto as conquistas (Perfil) e a Fezada.
 */
export function destinoDe(dados) {
  const { ecra, params } = normalizarDados(dados);
  switch (ecra) {
    case 'PEDIDOS_AMIZADE':
      return { tab: ROTAS.TAB_INICIO, ecra: ROTAS.PEDIDOS_AMIZADE, params: undefined };
    case 'PERFIL_UTILIZADOR': {
      const id = texto(params.utilizadorId);
      return id ? { tab: ROTAS.TAB_INICIO, ecra: ROTAS.PERFIL_UTILIZADOR, params: { id } } : DESTINO_LISTA;
    }
    case 'PUBLICACAO': {
      const id = texto(params.publicacaoId);
      return id ? { tab: ROTAS.TAB_INICIO, ecra: ROTAS.PUBLICACAO, params: { id } } : DESTINO_LISTA;
    }
    case 'DETALHE_DESAFIO': {
      const id = texto(params.desafioId);
      return id ? { tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_DESAFIO, params: { id } } : DESTINO_LISTA;
    }
    case 'DETALHE_ACTIVIDADE': {
      const id = texto(params.actividadeId);
      return id ? { tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_ACTIVIDADE, params: { id } } : DESTINO_LISTA;
    }
    case 'DETALHE_CLUBE': {
      const id = texto(params.matangaId);
      return id ? { tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_CLUBE, params: { id } } : DESTINO_LISTA;
    }
    case 'DETALHE_EVENTO': {
      const id = texto(params.eventoId);
      return id ? { tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_EVENTO, params: { id } } : DESTINO_LISTA;
    }
    case 'DETALHE_RECOMPENSA': {
      const id = texto(params.recompensaId);
      return id ? { tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_RECOMPENSA, params: { id } } : { tab: ROTAS.TAB_FEZADA, ecra: ROTAS.FEZADA, params: undefined };
    }
    case 'DETALHE_RESGATE': {
      const id = texto(params.resgateId);
      return id ? { tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_RESGATE, params: { id } } : { tab: ROTAS.TAB_INICIO, ecra: ROTAS.MEUS_RESGATES, params: undefined };
    }
    case 'MEUS_RESGATES':
      return { tab: ROTAS.TAB_INICIO, ecra: ROTAS.MEUS_RESGATES, params: undefined };
    // Pagamentos (Fase 11): o ecrã vive na pilha RAIZ (como a Subscrição), não nas abas: `raiz: true`.
    case 'ESTADO_PAGAMENTO': {
      const id = texto(params.pagamentoId);
      return id ? { raiz: true, ecra: ROTAS.SUBSCRICAO_ESTADO, params: { pagamentoId: id } } : { raiz: true, ecra: ROTAS.SUBSCRICAO, params: undefined };
    }
    // Subscrição (Fase 12): também na pilha RAIZ. Lembrete, expirada e cancelada abrem o ecrã onde se renova.
    case 'SUBSCRICAO':
      return { raiz: true, ecra: ROTAS.SUBSCRICAO, params: undefined };
    // Convites (Fase 14): o ecrã Convidar amigos vive na pilha das Actividades (Explorar).
    case 'CONVIDAR_AMIGOS':
      return { tab: ROTAS.TAB_ACTIVIDADES, ecra: ROTAS.CONVIDAR_AMIGOS, params: undefined };
    case 'CONQUISTAS':
      return { tab: ROTAS.TAB_PERFIL, ecra: ROTAS.CONQUISTAS, params: undefined };
    case 'FEZADA':
      return { tab: ROTAS.TAB_FEZADA, ecra: ROTAS.FEZADA, params: undefined };
    case 'INICIO':
      return { tab: ROTAS.TAB_INICIO, ecra: ROTAS.INICIO, params: undefined };
    case 'NOTIFICACOES':
    default:
      return DESTINO_LISTA;
  }
}

let navegador = null;
let pendente = null;

/** O NavegadorRaiz regista aqui a referência de navegação (evita importar a navegação daqui: sem ciclos). */
export function registarNavegador(referencia) {
  navegador = referencia;
}

/** O navegador está montado com a área autenticada (as abas)? */
function areaPrincipalPronta() {
  if (!navegador?.isReady?.()) {return false;}
  const rotas = navegador.getRootState?.()?.routes ?? [];
  return rotas.some(r => r.name === ROTAS.ABAS_PRINCIPAIS);
}

function navegar(destino) {
  if (destino.raiz) {
    navegador.navigate(destino.ecra, destino.params);
    return;
  }
  // `initial: false` mantém o Início por baixo: "Voltar" regressa a ele em vez de ficar no ecrã aberto.
  navegador.navigate(ROTAS.ABAS_PRINCIPAIS, {
    screen: destino.tab,
    params: { screen: destino.ecra, params: destino.params, initial: false },
  });
}

/** Abre o destino já, ou guarda-o até haver navegador e sessão. Devolve true se abriu já. */
export function abrirDestino(dados) {
  const destino = destinoDe(dados);
  if (areaPrincipalPronta()) {
    pendente = null;
    navegar(destino);
    return true;
  }
  pendente = destino;
  return false;
}

/** Abre o destino guardado, se houver e já for possível. Devolve true se abriu. */
export function executarLigacaoPendente() {
  if (!pendente || !areaPrincipalPronta()) {return false;}
  const destino = pendente;
  pendente = null;
  navegar(destino);
  return true;
}

export const temLigacaoPendente = () => pendente !== null;
/** Sessão terminada: um destino pendente era da conta anterior. */
export const descartarLigacaoPendente = () => {
  pendente = null;
};
