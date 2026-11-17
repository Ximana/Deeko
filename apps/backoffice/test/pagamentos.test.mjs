import test from 'node:test';
import assert from 'node:assert';
import {
  emAnalise, estadoEfectivo, expiradoPorPrazo, filtrarPagamentos, lerValorRecebido, podeAprovarComprovativo, podeReconciliar, podeReembolsar,
  podeRejeitarReembolso, precisaDeAccao, resumirPagamentos, telefoneMascarado, valorConfere,
} from '../src/lib/pagamentos.js';
import { podeVer, seccaoDaRota, seccoesDe } from '../src/lib/permissoes.js';
import { ACCOES, ESTADOS_PAGAMENTO, METODOS_PAGAMENTO, ROTULO_PAPEL, TIPOS_ENTIDADE_AUDITORIA } from '../src/lib/constantes.js';
import { readFileSync } from 'node:fs';

const AGORA = Date.UTC(2026, 10, 7, 12, 0, 0);
const DIA = 86400e3;
const p = (extra = {}) => ({
  id: 'ana-pedido0001', utilizadorId: 'ana', titulo: 'Subscrição Mensal', valor: 1500, moeda: 'AOA', metodo: 'REFERENCIA', origem: { tipo: 'SUBSCRICAO', id: 'mensal' },
  estado: 'PENDENTE', expiraEm: new Date(AGORA + DIA), referenciaFornecedor: 'F-1', ...extra,
});
const emAnaliseP = (extra = {}) => p({ metodo: 'TRANSFERENCIA', referenciaFornecedor: null, comprovativo: { estado: 'EM_ANALISE', numeroOperacao: 'OP-1234' }, ...extra });

test('estado a mostrar: em validação, expirado por prazo, e os cinco do servidor', () => {
  assert.strictEqual(estadoEfectivo(p(), AGORA), 'PENDENTE');
  assert.strictEqual(estadoEfectivo(emAnaliseP(), AGORA), 'EM_ANALISE');
  assert.strictEqual(estadoEfectivo(p({ expiraEm: new Date(AGORA - 1000) }), AGORA), 'EXPIRADO');
  // Transferência em análise não expira (depende da equipa), mesmo fora de prazo.
  assert.strictEqual(estadoEfectivo(emAnaliseP({ expiraEm: new Date(AGORA - 5 * DIA) }), AGORA), 'EM_ANALISE');
  assert.strictEqual(expiradoPorPrazo(emAnaliseP({ expiraEm: new Date(AGORA - DIA) }), AGORA), false);
  for (const e of ['PAGO', 'RECUSADO', 'EXPIRADO', 'CANCELADO']) assert.strictEqual(estadoEfectivo(p({ estado: e }), AGORA), e);
  assert.strictEqual(estadoEfectivo(p({ estado: 'PAGO', expiraEm: new Date(AGORA - DIA) }), AGORA), 'PAGO');
  for (const e of ['PENDENTE', 'EM_ANALISE', 'PAGO', 'RECUSADO', 'EXPIRADO', 'CANCELADO']) assert.ok(ESTADOS_PAGAMENTO[e]);
  assert.strictEqual(emAnalise(p({ comprovativo: { estado: 'REJEITADO' } })), false);
});

test('o que espera uma decisão da equipa', () => {
  assert.strictEqual(precisaDeAccao(p()), false);
  assert.strictEqual(precisaDeAccao(emAnaliseP()), true);
  assert.strictEqual(precisaDeAccao(p({ estado: 'PAGO', requerRevisao: true })), true);
  assert.strictEqual(precisaDeAccao(p({ estado: 'PAGO', reembolso: { estado: 'SOLICITADO' } })), true);
  assert.strictEqual(precisaDeAccao(p({ estado: 'PAGO', reembolso: { estado: 'CONCLUIDO' } })), false);

  assert.strictEqual(podeAprovarComprovativo(emAnaliseP()), true);
  assert.strictEqual(podeAprovarComprovativo(p()), false);
  assert.strictEqual(podeReembolsar(p({ estado: 'PAGO' })), true);
  assert.strictEqual(podeReembolsar(p({ estado: 'PAGO', reembolso: { estado: 'CONCLUIDO' } })), false);
  assert.strictEqual(podeReembolsar(p()), false);
  assert.strictEqual(podeRejeitarReembolso(p({ estado: 'PAGO', reembolso: { estado: 'SOLICITADO' } })), true);
  assert.strictEqual(podeRejeitarReembolso(p({ estado: 'PAGO' })), false);
  assert.strictEqual(podeReconciliar(p()), true);
  assert.strictEqual(podeReconciliar(p({ referenciaFornecedor: null })), false);
  assert.strictEqual(podeReconciliar(emAnaliseP()), false);
  assert.strictEqual(podeReconciliar(p({ estado: 'PAGO' })), false);
});

test('filtros: filas de trabalho, estado, método, texto (sem acentos)', () => {
  const lista = [
    p({ id: 'a' }),
    emAnaliseP({ id: 'b', transferencia: { descricao: 'DEEKO-ABC234' } }),
    p({ id: 'c', estado: 'PAGO', requerRevisao: true, metodo: 'MULTICAIXA_EXPRESS', telefone: '923456789' }),
    p({ id: 'd', estado: 'PAGO', reembolso: { estado: 'SOLICITADO' }, titulo: 'Inscrição Corrida Açúcar' }),
    p({ id: 'e', estado: 'RECUSADO' }),
  ];
  const ids = o => filtrarPagamentos(lista, o, AGORA).map(x => x.id);
  assert.deepStrictEqual(ids({}), ['a', 'b', 'c', 'd', 'e']);
  assert.deepStrictEqual(ids({ fila: 'COMPROVATIVOS' }), ['b']);
  assert.deepStrictEqual(ids({ fila: 'A_REVER' }), ['c']);
  assert.deepStrictEqual(ids({ fila: 'REEMBOLSOS' }), ['d']);
  assert.deepStrictEqual(ids({ estado: 'PAGO' }), ['c', 'd']);
  assert.deepStrictEqual(ids({ estado: 'EM_ANALISE' }), ['b']);
  assert.deepStrictEqual(ids({ metodo: 'MULTICAIXA_EXPRESS' }), ['c']);
  assert.deepStrictEqual(ids({ termo: 'acucar' }), ['d']);
  assert.deepStrictEqual(ids({ termo: 'deeko-abc234' }), ['b']);
  assert.deepStrictEqual(ids({ termo: 'op-1234' }), ['b']);
  assert.deepStrictEqual(ids({ termo: '923456789' }), ['c']);
  assert.deepStrictEqual(ids({ termo: 'nada disto' }), []);
  assert.deepStrictEqual(ids({ origem: 'EVENTO' }), []);
});

test('resumo: contagens, filas e total recebido (sem reembolsos)', () => {
  const lista = [
    p(), emAnaliseP(),
    p({ estado: 'PAGO', valor: 1500 }),
    p({ estado: 'PAGO', valor: 14000, requerRevisao: true }),
    p({ estado: 'PAGO', valor: 1500, reembolso: { estado: 'CONCLUIDO' } }),
    p({ estado: 'PAGO', valor: 1500, reembolso: { estado: 'SOLICITADO' } }),
    p({ estado: 'RECUSADO' }), p({ estado: 'CANCELADO' }), p({ expiraEm: new Date(AGORA - 1) }),
  ];
  const r = resumirPagamentos(lista, AGORA);
  assert.strictEqual(r.total, 9);
  assert.strictEqual(r.PAGO, 4);
  assert.strictEqual(r.EM_ANALISE, 1);
  assert.strictEqual(r.PENDENTE, 1);
  assert.strictEqual(r.EXPIRADO, 1);
  assert.strictEqual(r.comprovativos, 1);
  assert.strictEqual(r.aRever, 1);
  assert.strictEqual(r.reembolsos, 1);
  assert.strictEqual(r.recebido, 1500 + 14000 + 1500); // o reembolsado não conta
});

test('valor recebido: formatos habituais; só inteiros positivos; confere com o pagamento', () => {
  assert.strictEqual(lerValorRecebido('1500'), 1500);
  assert.strictEqual(lerValorRecebido('1 500'), 1500);
  assert.strictEqual(lerValorRecebido('1.500'), 1500);
  assert.strictEqual(lerValorRecebido('1,500'), 1500);
  assert.strictEqual(lerValorRecebido('1 500 Kz'), 1500);
  assert.strictEqual(lerValorRecebido('1500,00'), 1500);
  assert.strictEqual(lerValorRecebido('14.000,00 Kz'), 14000);
  assert.strictEqual(lerValorRecebido(1500), 1500);
  for (const mau of ['', null, undefined, 'abc', '0', '-5', '1500,50', '12x', 1.5, 0]) assert.strictEqual(lerValorRecebido(mau), null, String(mau));
  assert.strictEqual(valorConfere('1 500', p()), true);
  assert.strictEqual(valorConfere('1000', p()), false);
  assert.strictEqual(valorConfere('', p()), false);
});

test('telefone mascarado', () => {
  assert.strictEqual(telefoneMascarado('923456789'), '923 ••• 789');
  assert.strictEqual(telefoneMascarado('+244 923 456 789'), null);
  assert.strictEqual(telefoneMascarado(null), null);
});

test('secção Pagamentos: só administradores (como no servidor); constantes e API coerentes', () => {
  assert.ok(podeVer({ admin: true }, seccaoDaRota('/pagamentos/')));
  for (const papel of ['moderador', 'parceiros', 'balcao']) assert.ok(!podeVer({ [papel]: true }, seccaoDaRota('/pagamentos/')));
  assert.ok(seccoesDe({ admin: true }).some(s => s.id === 'pagamentos'));
  for (const a of ['PAGAMENTO_APROVAR_COMPROVATIVO', 'PAGAMENTO_REJEITAR_COMPROVATIVO', 'PAGAMENTO_VER_COMPROVATIVO', 'PAGAMENTO_REVISTO', 'PAGAMENTO_RECONCILIAR', 'REEMBOLSO_CONCLUIR', 'REEMBOLSO_REJEITAR']) assert.ok(ACCOES[a], a);
  assert.ok(TIPOS_ENTIDADE_AUDITORIA.pagamento);
  assert.deepStrictEqual(Object.keys(METODOS_PAGAMENTO), ['MULTICAIXA_EXPRESS', 'REFERENCIA', 'TRANSFERENCIA']);
  assert.ok(ROTULO_PAPEL.admin);
  // api.js depende do SDK do browser (não importável aqui): confere-se o texto — cada chamada aponta à Function certa.
  const api = readFileSync(new URL('../src/lib/api.js', import.meta.url), 'utf8');
  const chamadas = { revisarComprovativo: 'adminRevisarComprovativo', comprovativoUrl: 'adminComprovativoUrl', decidirReembolso: 'adminDecidirReembolso', marcarPagamentoRevisto: 'adminMarcarPagamentoRevisto', reconciliarPagamento: 'adminReconciliarPagamento' };
  for (const [nome, funcao] of Object.entries(chamadas)) assert.match(api, new RegExp(`${nome}:.*chamar\\('${funcao}'`), nome);
});
