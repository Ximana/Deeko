'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const V = require('../admin/validacao');

/**
 * Ligação entre os eventos do Firebase e o serviço da subscrição (Fase 12). Só depende do `HttpsError`.
 *
 * BACK-OFFICE (papel `subscricoes` — só administradores — confirmado ao vivo; sem App Check; tudo auditado):
 *   adminCancelarSubscricao({ uid, motivo })   termina já uma subscrição activa. NÃO reembolsa (isso é em Pagamentos).
 * AGENDADA: expirarSubscricoes · TRIGGER: aoEliminarUtilizador
 * (os lembretes e os avisos ao utilizador estão em notificacoes/gatilhos.js, como os dos outros módulos)
 */
function criarHandlersSubscricoes({ servico, autorizar, auditar = (_base, efeito) => efeito(), log = console }) {
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});

  const gestao = {
    adminCancelarSubscricao: async r => {
      const ator = await autorizar(r, 'subscricoes');
      const d = dados(r);
      if (typeof d.uid !== 'string' || !d.uid) throw new HttpsError('invalid-argument', 'Utilizador inválido.');
      const motivo = V.motivo(d.motivo, { obrigatorio: true });
      return auditar(
        { ator, accao: 'SUBSCRICAO_CANCELAR', entidadeTipo: 'subscricao', entidadeId: d.uid, motivo },
        () => servico.cancelar(ator, { uid: d.uid }),
      );
    },
  };

  const agendadas = {
    expirarSubscricoes: async () => {
      const r = await servico.expirar();
      if (r.encontradas) log.info?.(`[subscricao] expiração: ${r.encontradas} vencida(s), ${r.expiradas} marcada(s), ${r.falhas} falha(s)`);
      return r;
    },
  };

  const triggers = {
    aoEliminarUtilizador: async event => {
      try {
        const r = await servico.apagarDoUtilizador(event.params.uid);
        if (r.apagadas) log.info?.(`[subscricao] conta ${event.params.uid} eliminada: subscrição apagada`);
        return r;
      } catch (erro) {
        log.error?.('[subscricao] aoEliminarUtilizador falhou', erro);
        throw erro;
      }
    },
  };

  return { ...gestao, ...agendadas, ...triggers };
}

module.exports = { criarHandlersSubscricoes };
