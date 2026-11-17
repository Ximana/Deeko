'use strict';
const E = require('./modelo');

/**
 * Condições comerciais dos eventos pagos: `configuracao/eventosPagos` = { comissaoPct, versao }. Só o servidor lê/escreve
 * (a equipa edita no back-office › Eventos pagos, por Function auditada). Em falta ou inválida vale a omissão (10 %).
 */
function criarLeitorConfig(db) {
  return async function lerConfig() {
    const s = await db.doc('configuracao/eventosPagos').get();
    const d = s.exists ? s.data() : null;
    return { comissaoPct: E.comissaoDaConfig(d), versao: Number.isInteger(d?.versao) ? d.versao : 0 };
  };
}

module.exports = { criarLeitorConfig };
