'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const V = require('../admin/validacao');
const M = require('./modelo');

/**
 * Ligação entre os eventos do Firebase e a Fezada (Fase 10). Só depende do `HttpsError`.
 *
 * CHAMADAS DO UTILIZADOR (com App Check, como as restantes):
 *   resgatarRecompensa({ recompensaId, pedidoId })   débito + stock + código, numa transacção (substitui /loja/recompensas/{id}/trocar)
 *   cancelarResgate({ resgateId })                   estorna os pontos exactos (substitui /loja/trocas/{id}/cancelar)
 * BALCÃO / ADMINISTRAÇÃO (papel confirmado ao vivo; sem App Check):
 *   adminConsultarResgate({ codigo })                só leitura: o que o parceiro vê ao ler o QR/código
 *   adminValidarResgate({ codigo, metodo })          marca UTILIZADO (substitui /loja/trocas/{id}/utilizar)
 *   adminBalcaoRecentes()                            as últimas validações deste operador
 *   adminCancelarResgate({ resgateId, motivo })      a equipa cancela e estorna (auditado)
 *   adminDefinirOperador({ parceiroId, email, activo, motivo }) / adminListarOperadores({ parceiroId })
 * AGENDADA: expirarResgates · TRIGGER: aoEliminarUtilizador
 *
 * `autorizar(request, accao)` devolve o `ator` e confirma o papel AO VIVO; `auditar(base, efeito)` regista a tentativa antes do efeito.
 */
function criarHandlersFezada({ servico, operadores, autorizar, auditar = (_b, efeito) => efeito(), log = console }) {
  const sessao = request => {
    const uid = request?.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    return uid;
  };
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});

  const chamadas = {
    resgatarRecompensa: async r => servico.resgatar(sessao(r), dados(r).recompensaId, dados(r).pedidoId),
    cancelarResgate: async r => servico.cancelar(dados(r).resgateId, { uid: sessao(r), por: M.CANCELADO_POR.UTILIZADOR }),
  };

  const balcao = {
    adminConsultarResgate: async r => servico.consultar(dados(r).codigo, await autorizar(r, 'balcao')),
    adminValidarResgate: async r => servico.validar(dados(r).codigo, await autorizar(r, 'balcao'), { metodo: dados(r).metodo }),
    adminBalcaoRecentes: async r => servico.validacoesRecentes(await autorizar(r, 'balcao')),
  };

  const gestao = {
    adminCancelarResgate: async r => {
      const ator = await autorizar(r, 'resgates');
      const { resgateId } = dados(r);
      const motivo = V.motivo(dados(r).motivo, { obrigatorio: true });
      return auditar({
        ator, accao: 'RESGATE_CANCELAR', entidadeTipo: 'resgate', entidadeId: typeof resgateId === 'string' ? resgateId : null, motivo,
      }, () => servico.cancelar(resgateId, { por: M.CANCELADO_POR.ADMIN, motivo }));
    },
    adminDefinirOperador: async r => {
      const ator = await autorizar(r, 'parceiro');
      const { parceiroId, email, activo } = dados(r);
      const motivo = V.motivo(dados(r).motivo, { obrigatorio: true });
      return auditar({
        ator, accao: activo === false ? 'OPERADOR_REMOVER' : 'OPERADOR_ADICIONAR', entidadeTipo: 'parceiro',
        entidadeId: typeof parceiroId === 'string' ? parceiroId : null, motivo, extra: { operadorEmail: typeof email === 'string' ? email.trim().toLowerCase() : null },
      }, () => operadores.definir({ parceiroId, email, activo }));
    },
    adminListarOperadores: async r => {
      await autorizar(r, 'parceiro');
      return operadores.listar({ parceiroId: dados(r).parceiroId });
    },
  };

  const agendadas = {
    expirarResgates: async () => {
      const resumo = await servico.expirarResgates();
      if (resumo.encontrados) log.info?.(`[fezada] expiração: ${resumo.expirados} expirado(s), ${resumo.ignorados} ignorado(s), ${resumo.falhas} falha(s)`);
      return resumo;
    },
  };

  const triggers = {
    aoEliminarUtilizador: async event => {
      try {
        const r = await servico.apagarDadosDoUtilizador(event.params.uid);
        log.info?.(`[fezada] conta ${event.params.uid} eliminada: ${r.apagados} resgate(s) apagado(s), ${r.devolvidas} unidade(s) devolvida(s) à loja`);
        return r;
      } catch (erro) {
        log.error?.('[fezada] aoEliminarUtilizador falhou', erro);
        throw erro; // o trigger repete (tudo é idempotente)
      }
    },
  };

  return { ...chamadas, ...balcao, ...gestao, ...agendadas, ...triggers };
}

module.exports = { criarHandlersFezada };
