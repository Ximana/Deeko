'use strict';
const { HttpsError } = require('firebase-functions/v2/https');

/**
 * Papéis do back-office (Fase 5), guardados como CUSTOM CLAIMS do Firebase Auth:
 *
 *   admin       tudo: regras de pontos, planos (preços), subscrições, publicidade, desafios, papéis, utilizadores, pontos, pagamentos (comprovativos e reembolsos), eventos pagos (organizadores, comissão, repasses), pesquisa (índice) e convites (recompensa e limites)
 *   moderador   actividades sinalizadas + consultar/desactivar utilizadores
 *   parceiros   parceiros e recompensas (+ resgates da Fezada e operadores do balcão)
 *   balcao      (Fase 10) operador de um parceiro: SÓ valida códigos de resgate do(s) seu(s) parceiro(s). A claim não se
 *               atribui na «Equipa»: é consequência de ser operador activo de um parceiro (functions/fezada/operadores.js)
 *
 * As claims vão no token do utilizador (as regras do Firestore leem-nas), mas um token vale até 1 h
 * depois de a claim ser retirada. Por isso, TODA a Function de administração confirma os papéis
 * AO VIVO no Firebase Auth (`obterPapeis`) e recusa contas desactivadas.
 */
const PAPEL = { ADMIN: 'admin', MODERADOR: 'moderador', PARCEIROS: 'parceiros', BALCAO: 'balcao' };
const TODOS_OS_PAPEIS = Object.values(PAPEL);
/** Os que se atribuem em «Equipa e papéis» (o `balcao` vem de ser operador de um parceiro). */
const PAPEIS_EQUIPA = [PAPEL.ADMIN, PAPEL.MODERADOR, PAPEL.PARCEIROS];

/** Que papéis (além de `admin`, que pode tudo) podem fazer cada coisa. */
const PERMISSOES = {
  desafio: [],
  conquista: [],
  plano: [],
  regras: [],
  papeis: [],
  ajustarPontos: [],
  parceiro: [PAPEL.PARCEIROS],
  recompensa: [PAPEL.PARCEIROS],
  actividades: [PAPEL.MODERADOR],
  utilizadores: [PAPEL.MODERADOR],
  moderacao: [PAPEL.MODERADOR], // denúncias de publicações, comentários e utilizadores (Fase 7)
  ranking: [],
  notificacoes: [], // comunicados push/in-app para os utilizadores (Fase 8)
  balcao: [PAPEL.BALCAO, PAPEL.PARCEIROS], // Fase 10: validar códigos de resgate (o operador só os do seu parceiro)
  resgates: [PAPEL.PARCEIROS], // Fase 10: cancelar/estornar resgates
  pagamentos: [], // Fase 11: rever comprovativos, reembolsos e pagamentos a rever (dinheiro: só administradores)
  subscricoes: [], // Fase 12: cancelar subscrições (afecta o serviço que o cliente pagou: só administradores)
  anuncio: [], // Fase 12: campanhas da faixa de publicidade (receita: só administradores)
  eventosPagos: [], // Fase 13: organizadores de eventos pagos, comissão, repasses e reembolsos em lote (dinheiro: só administradores)
  pesquisa: [], // Fase 14: estado e reconstrução do índice de pesquisa
  convites: [PAPEL.MODERADOR], // Fase 14: rever indicações suspeitas (aprovar paga pontos aos dois; recusar fecha)
  convitesConfig: [], // Fase 14: pontos e limites da recompensa de indicação (afecta o saldo dos utilizadores: só administradores)
};

const soPapeis = claims => {
  const papeis = {};
  TODOS_OS_PAPEIS.forEach(p => {
    if (claims?.[p] === true) papeis[p] = true;
  });
  return papeis;
};

/**
 * Lê os papéis ACTUAIS da conta no Firebase Auth. Lança se não houver sessão, se a conta estiver
 * desactivada ou se não tiver nenhum papel.
 */
async function obterPapeis(auth, request) {
  if (!request?.auth?.uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
  let conta;
  try {
    conta = await auth.getUser(request.auth.uid);
  } catch {
    throw new HttpsError('unauthenticated', 'Conta inexistente.');
  }
  if (conta.disabled) throw new HttpsError('permission-denied', 'Conta desactivada.');
  const papeis = soPapeis(conta.customClaims);
  if (!Object.keys(papeis).length) throw new HttpsError('permission-denied', 'Sem permissões de administração.');
  return { uid: conta.uid, email: conta.email ?? null, papeis };
}

const podeFazer = (papeis, accao) =>
  papeis.admin === true || (PERMISSOES[accao] ?? []).some(p => papeis[p] === true);

function exigirPermissao(ator, accao) {
  if (!podeFazer(ator.papeis, accao)) throw new HttpsError('permission-denied', 'Sem permissão para esta operação.');
}

module.exports = { PAPEL, TODOS_OS_PAPEIS, PAPEIS_EQUIPA, PERMISSOES, soPapeis, obterPapeis, podeFazer, exigirPermissao };
