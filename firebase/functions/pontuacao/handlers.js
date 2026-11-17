'use strict';
const { HttpsError } = require('firebase-functions/v2/https');

/**
 * Ligação entre os eventos do Firebase (triggers e chamadas) e o serviço de pontos.
 * Sem dependências do Firebase além do `HttpsError` - testa-se com um serviço de verdade
 * sobre um Firestore em memória (ver test/pontos.test.js).
 *
 *   aoCriarActividade        trigger: actividade criada -> valida e credita
 *   aoActualizarActividade   trigger: actividade marcada `eliminada` -> estorna e apaga o percurso
 *   varrerActividades        agendada: processa o que ficou PENDENTE (rede de segurança)
 *   reavaliarActividade      chamada de administrador: recurso do utilizador / rever uma actividade
 *   auditarSaldoUtilizador   chamada de administrador: saldo vs livro
 *   aoEliminarUtilizador     trigger: conta apagada -> apaga o livro e os dias
 */

const DECISOES = ['RECALCULAR', 'APROVAR', 'REJEITAR'];
const MODO_DA_DECISAO = { RECALCULAR: 'REPROCESSAR', APROVAR: 'APROVAR', REJEITAR: 'REJEITAR' };

// `admin` é uma custom claim (atribuída no back-office, Fase 5). Sem ela, ninguém passa.
function exigirAdministrador(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sem sessão.');
  if (request.auth.token?.admin !== true) throw new HttpsError('permission-denied', 'Só administradores.');
}

// Rever actividades sinalizadas: administradores e moderadores.
function exigirModeracao(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sem sessão.');
  if (request.auth.token?.admin !== true && request.auth.token?.moderador !== true) {
    throw new HttpsError('permission-denied', 'Só administradores e moderadores.');
  }
}

/**
 * `autorizar(request, nivel)`: nivel 'admin' | 'moderar'. Por omissão confia nas claims do token
 * (testes); em produção o index.js injecta a versão que confirma os papéis AO VIVO no Firebase Auth
 * e devolve o `ator` (uid, email, papéis) para a auditoria.
 * `auditar({ ator, accao, entidadeTipo, entidadeId, motivo }, efeito)`: regista a tentativa ANTES do efeito
 * (e fecha-a com o resultado); por omissão limita-se a executar o efeito.
 */
const autorizarPorToken = async (request, nivel) => {
  if (nivel === 'admin') exigirAdministrador(request);
  else exigirModeracao(request);
  return { uid: request.auth.uid, email: request.auth.token?.email ?? null, papeis: {} };
};

function criarHandlersPontos({
  servico, agora = Date.now, log = console, autorizar = autorizarPorToken, auditar = (_base, efeito) => efeito(),
}) {
  async function aoCriarActividade(event) {
    const resultado = await servico.processarActividade(event.params.id);
    log.info?.(`[pontos] actividade ${event.params.id}: ${resultado.resultado}`, resultado.pontos ?? '');
    return resultado;
  }

  async function aoActualizarActividade(event) {
    const antes = event.data?.before?.data();
    const depois = event.data?.after?.data();
    if (!antes || !depois) return { resultado: 'IGNORADO' };
    // Só interessa a passagem a eliminada. As escritas do próprio servidor também chegam aqui.
    if (antes.eliminada === true || depois.eliminada !== true) return { resultado: 'IGNORADO' };
    const resultado = await servico.estornarActividade(event.params.id);
    log.info?.(`[pontos] actividade ${event.params.id} eliminada: ${resultado.resultado}`);
    return resultado;
  }

  async function varrerActividades() {
    const resumo = await servico.varrerPendentes();
    if (resumo.encontradas > 0) log.info?.('[pontos] varredura', resumo);
    return resumo;
  }

  async function reavaliarActividade(request) {
    const ator = await autorizar(request, 'moderar');
    const { actividadeId, decisao = 'RECALCULAR', nota = null } = request.data ?? {};
    if (typeof actividadeId !== 'string' || !actividadeId || actividadeId.includes('/')) {
      throw new HttpsError('invalid-argument', 'actividadeId inválido.');
    }
    if (!DECISOES.includes(decisao)) throw new HttpsError('invalid-argument', `decisao tem de ser uma de: ${DECISOES.join(', ')}.`);
    if (nota != null && (typeof nota !== 'string' || nota.length > 500)) throw new HttpsError('invalid-argument', 'nota inválida (máx. 500 caracteres).');
    // Aprovar ou rejeitar à mão tem de ficar justificado.
    if (decisao !== 'RECALCULAR' && !nota?.trim()) throw new HttpsError('invalid-argument', 'Indica o motivo na nota.');

    const resultado = await auditar({
      ator, accao: `ACTIVIDADE_${decisao}`, entidadeTipo: 'actividade', entidadeId: actividadeId, motivo: nota?.trim() ?? null,
    }, async () => {
      const r = await servico.processarActividade(actividadeId, {
        modo: MODO_DA_DECISAO[decisao],
        revisao: { por: request.auth.uid, em: new Date(agora()), decisao, nota: nota?.trim() ?? null },
      });
      // Dentro do efeito: uma decisão que não se aplicou fica na auditoria como FALHOU.
      if (r.resultado === 'INEXISTENTE') throw new HttpsError('not-found', 'Actividade inexistente.');
      if (r.resultado === 'ELIMINADA') throw new HttpsError('failed-precondition', 'A actividade foi eliminada.');
      if (r.resultado === 'SEM_UTILIZADOR') throw new HttpsError('failed-precondition', 'A conta já não existe.');
      if (r.resultado === 'INVALIDA') throw new HttpsError('failed-precondition', 'Actividade com dados inválidos.');
      return r;
    });
    return resultado;
  }

  async function auditarSaldoUtilizador(request) {
    const ator = await autorizar(request, 'admin');
    const { uid, corrigir = false } = request.data ?? {};
    if (typeof uid !== 'string' || !uid || uid.includes('/')) throw new HttpsError('invalid-argument', 'uid inválido.');
    // Só ver: não altera nada. Corrigir mexe no saldo: fica auditado.
    if (corrigir !== true) return servico.auditarSaldo(uid, { corrigir: false });
    return auditar({
      ator, accao: 'SALDO_CORRIGIR', entidadeTipo: 'utilizador', entidadeId: uid, motivo: 'Correcção do saldo pelo livro',
    }, () => servico.auditarSaldo(uid, { corrigir: true }));
  }

  async function aoEliminarUtilizador(event) {
    const resultado = await servico.apagarDadosDoUtilizador(event.params.uid);
    log.info?.(`[pontos] conta ${event.params.uid} eliminada: ${resultado.apagados} documentos de pontos apagados`);
    return resultado;
  }

  return {
    aoCriarActividade,
    aoActualizarActividade,
    varrerActividades,
    reavaliarActividade,
    auditarSaldoUtilizador,
    aoEliminarUtilizador,
  };
}

module.exports = { criarHandlersPontos, exigirAdministrador, exigirModeracao, DECISOES };
