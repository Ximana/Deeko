'use strict';
/**
 * Envia um webhook de pagamento ASSINADO, como o fornecedor faria — para experimentar o motor nos emuladores ou no ambiente de testes.
 *
 *   node scripts/enviarWebhookTeste.js <pagamentoId> <PAGO|RECUSADO|EXPIRADO> [--valor 1500] [--evento id] [--url http://...]
 *
 * Variáveis: PAGAMENTOS_WEBHOOK_SEGREDO (o mesmo do segredo configurado), WEBHOOK_URL (ou --url).
 * Omissão da URL: o emulador, http://127.0.0.1:5001/<projecto>/<região>/webhookPagamentos (GCLOUD_PROJECT, REGIAO).
 * Repetir o MESMO --evento prova a idempotência: a 2.ª resposta é «DUPLICADO» e nada muda.
 *
 * Casos de teste (ver docs/13. VALIDACAO_FASE11.md): --valor diferente do pedido -> «VALOR_DIFERENTE»; assinatura errada
 * (PAGAMENTOS_WEBHOOK_SEGREDO diferente) -> 401; PAGO num pagamento já expirado -> «PAGO_TARDIO».
 */
const { montarWebhook } = require('../pagamentos/fornecedores/simulado');

const args = process.argv.slice(2);
const opcao = nome => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const [pagamentoId, estado] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));

if (!pagamentoId || !['PAGO', 'RECUSADO', 'EXPIRADO'].includes(estado)) {
  console.error('Uso: node scripts/enviarWebhookTeste.js <pagamentoId> <PAGO|RECUSADO|EXPIRADO> [--valor 1500] [--evento id] [--url http://...]');
  process.exit(1);
}
const segredo = process.env.PAGAMENTOS_WEBHOOK_SEGREDO;
if (!segredo) {
  console.error('Define PAGAMENTOS_WEBHOOK_SEGREDO (o mesmo segredo configurado nas Functions).');
  process.exit(1);
}
const url = opcao('url') ?? process.env.WEBHOOK_URL
  ?? `http://127.0.0.1:5001/${process.env.GCLOUD_PROJECT ?? 'demo-deeko'}/${process.env.REGIAO ?? 'europe-west1'}/webhookPagamentos`;
const evento = {
  eventoId: opcao('evento') ?? `teste-${pagamentoId}-${estado}-${Date.now()}`,
  pagamentoId,
  estado,
  valor: Number(opcao('valor') ?? 1500),
  moeda: 'AOA',
  ocorridoEmMs: Date.now(),
};
const { corpo, cabecalhos } = montarWebhook(evento, segredo, { comCarimbo: true });

fetch(url, { method: 'POST', headers: cabecalhos, body: corpo })
  .then(async r => {
    console.log(`${r.status} ${await r.text()}`);
    console.log(`evento: ${evento.eventoId}`);
  })
  .catch(e => {
    console.error('Falhou:', e.message);
    process.exit(1);
  });
