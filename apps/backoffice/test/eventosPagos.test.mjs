import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  cancelamentoPorTratar, eventoPago, filtrarRepasses, ibanEmGrupos, ibanMascarado, ibanValido, lerComissao, normalizarIban, organizadorParaDados,
  organizadorParaForm, podeConcluirReembolsosEmLote, podeLiquidar, podeRecalcular, precisaRevisao, resumirPagamentosDoEvento, resumirRepasses,
  simularComissao, textoBloqueios, validarOrganizador,
} from '../src/lib/eventosPagos.js';
import { SECCOES, podeVer, seccaoDaRota, seccoesDe } from '../src/lib/permissoes.js';
import { ACCOES, ESTADOS_REPASSE, TIPOS_ENTIDADE_AUDITORIA, TOM_REPASSE } from '../src/lib/constantes.js';

const r = (extra = {}) => ({ id: 'e1', eventoId: 'e1', eventoTitulo: 'Corrida da Marginal', organizadorNome: 'Ana Costa', organizadorId: 'ana', bruto: 5000, comissao: 500, liquido: 4500, numPagamentos: 2, estado: 'POR_LIQUIDAR', requerRevisao: false, conferido: true, ...extra });

test('evento pago e cancelamento por tratar', () => {
  assert.strictEqual(eventoPago({ preco: 2500 }), true);
  assert.strictEqual(eventoPago({ preco: 0 }), false);
  assert.strictEqual(eventoPago({}), false);
  assert.strictEqual(cancelamentoPorTratar({ estado: 'CANCELADO', reembolsosPorTratar: true }), true);
  assert.strictEqual(cancelamentoPorTratar({ estado: 'CANCELADO', reembolsosPorTratar: false }), false);
  assert.strictEqual(cancelamentoPorTratar({ estado: 'ACTIVO', reembolsosPorTratar: true }), false);
  assert.strictEqual(textoBloqueios({ repasseBloqueadoPor: ['REEMBOLSO_POR_DECIDIR', 'PAGAMENTO_A_REVER'] }), 'há reembolsos por decidir; há pagamentos a rever');
  assert.strictEqual(textoBloqueios({}), '');
});

test('pagamentos de um evento: contagens, dinheiro recebido e reembolsos por devolver', () => {
  const pag = (estado, extra = {}) => ({ estado, valor: 2500, origem: { tipo: 'EVENTO', id: 'e1' }, ...extra });
  const s = resumirPagamentosDoEvento([
    pag('PAGO'), pag('PAGO', { reembolso: { estado: 'SOLICITADO' } }), pag('PAGO', { reembolso: { estado: 'CONCLUIDO' } }), pag('PAGO', { requerRevisao: true }),
    pag('PENDENTE'), pag('EXPIRADO'), pag('RECUSADO'), { estado: 'PAGO', valor: 999, origem: { tipo: 'SUBSCRICAO' } },
  ]);
  assert.deepStrictEqual(s, { total: 7, pagos: 4, porPagar: 1, expirados: 1, outros: 1, recebido: 7500, reembolsosPedidos: 1, reembolsosConcluidos: 1, valorPorDevolver: 2500, valorDevolvido: 2500, aRever: 1 });
  assert.strictEqual(podeConcluirReembolsosEmLote(s), true);
  assert.strictEqual(podeConcluirReembolsosEmLote(resumirPagamentosDoEvento([])), false);
});

test('repasses: acções permitidas, revisão, filtros e totais', () => {
  assert.strictEqual(podeLiquidar(r()), true);
  assert.strictEqual(podeLiquidar(r({ requerRevisao: true })), false); // recalcular primeiro
  assert.strictEqual(podeLiquidar(r({ estado: 'LIQUIDADO' })), false);
  assert.strictEqual(podeRecalcular(r({ requerRevisao: true })), true);
  assert.strictEqual(podeRecalcular(r({ estado: 'LIQUIDADO' })), false);
  assert.strictEqual(precisaRevisao(r({ conferido: false })), true);
  assert.strictEqual(precisaRevisao(r({ estado: 'LIQUIDADO', requerRevisao: true })), false);

  const lista = [r(), r({ id: 'e2', eventoTitulo: 'Caminhada', organizadorNome: 'Rui', estado: 'LIQUIDADO', liquido: 2250, comissao: 250 }), r({ id: 'e3', eventoTitulo: 'Passeio', requerRevisao: true, liquido: 1000, comissao: 100 })];
  assert.deepStrictEqual(filtrarRepasses(lista, { estado: 'LIQUIDADO' }).map(x => x.id), ['e2']);
  assert.deepStrictEqual(filtrarRepasses(lista, { estado: 'A_REVER' }).map(x => x.id), ['e3']);
  assert.deepStrictEqual(filtrarRepasses(lista, { termo: 'marginal' }).map(x => x.id), ['e1']);
  assert.deepStrictEqual(filtrarRepasses(lista, { termo: 'rui' }).map(x => x.id), ['e2']);
  assert.deepStrictEqual(resumirRepasses(lista), { porLiquidar: 2, valorPorLiquidar: 5500, aRever: 1, liquidados: 1, valorLiquidado: 2250, comissaoTotal: 850 });
});

test('IBAN angolano, comissão e formulário de organizador', () => {
  assert.strictEqual(ibanValido('AO06 0000 0000 0000 0000 0000 0'), true);
  assert.strictEqual(ibanValido('ao06000000000000000000000'), true);
  assert.strictEqual(ibanValido('PT50000201231234567890154'), false);
  assert.strictEqual(ibanValido('AO0600000000000000000000'), false); // 1 dígito a menos
  assert.strictEqual(normalizarIban(' ao06 0000 '), 'AO060000');
  assert.strictEqual(ibanMascarado('AO06000000000000000000000'), 'AO06 •••• 0000');
  assert.strictEqual(ibanMascarado(''), '—');
  assert.strictEqual(ibanEmGrupos('AO06000000000000000000000'), 'AO06 0000 0000 0000 0000 0000 0');

  assert.strictEqual(lerComissao(''), null);
  assert.strictEqual(lerComissao('12,5'), 12.5);
  assert.strictEqual(lerComissao('0'), 0);
  for (const mau of ['51', '-1', 'abc', '10.123']) assert.ok(Number.isNaN(lerComissao(mau)), mau);

  const ok = { uid: 'ana', activo: true, banco: 'BAI', titular: 'Ana Costa', iban: 'AO06 0000 0000 0000 0000 0000 0', comissao: '' };
  assert.deepStrictEqual(validarOrganizador(ok), {});
  assert.deepStrictEqual(Object.keys(validarOrganizador({ ...ok, uid: '', banco: '', titular: '', iban: 'x', comissao: '99' })).sort(), ['banco', 'comissao', 'iban', 'titular', 'uid']);
  assert.deepStrictEqual(validarOrganizador({ uid: 'ana', activo: false, banco: '', titular: '', iban: '' }), {}); // retirar não exige dados
  assert.deepStrictEqual(organizadorParaDados(ok), { uid: 'ana', activo: true, comissaoPct: null, banco: 'BAI', titular: 'Ana Costa', iban: 'AO06000000000000000000000' });
  assert.strictEqual(organizadorParaDados({ ...ok, comissao: '7,5' }).comissaoPct, 7.5);
  assert.deepStrictEqual(organizadorParaForm({ id: 'ana', uid: 'ana', activo: true, banco: 'BAI', titular: 'Ana', iban: 'AO06000000000000000000000', comissaoPct: 5 }),
    { uid: 'ana', activo: true, banco: 'BAI', titular: 'Ana', iban: 'AO06 0000 0000 0000 0000 0000 0', comissao: '5' });
  assert.deepStrictEqual(simularComissao(2500, 10), { comissao: 250, liquido: 2250 });
  assert.deepStrictEqual(simularComissao(1999, 10), { comissao: 200, liquido: 1799 });
  assert.deepStrictEqual(simularComissao(2500, null), { comissao: 250, liquido: 2250 });
});

test('a secção «Eventos pagos» é só dos administradores e tem a sua rota', () => {
  const s = SECCOES.find(x => x.id === 'eventosPagos');
  assert.ok(s);
  assert.deepStrictEqual(s.papeis, ['admin']);
  assert.strictEqual(podeVer({ admin: true }, s), true);
  for (const papel of ['moderador', 'parceiros', 'balcao']) assert.strictEqual(podeVer({ [papel]: true }, s), false);
  assert.strictEqual(seccaoDaRota('/eventos-pagos/').id, 'eventosPagos');
  assert.strictEqual(seccaoDaRota('/eventos/').id, 'eventos'); // não se confundem
  assert.ok(seccoesDe({ admin: true }).some(x => x.id === 'eventosPagos'));
  assert.ok(!seccoesDe({ moderador: true }).some(x => x.id === 'eventosPagos'));
});

test('auditoria: as acções e entidades da Fase 13 têm rótulo e o estado do repasse tem tom', () => {
  for (const a of ['ORGANIZADOR_DEFINIR', 'EVENTOS_PAGOS_CONFIGURAR', 'REPASSE_LIQUIDAR', 'REPASSE_RECALCULAR', 'EVENTO_REEMBOLSOS_CONCLUIR', 'EVENTO_REEMBOLSOS_REPROCESSAR']) assert.ok(ACCOES[a], a);
  for (const t of ['organizador', 'repasse', 'configuracao']) assert.ok(TIPOS_ENTIDADE_AUDITORIA[t], t);
  for (const e of ['POR_LIQUIDAR', 'LIQUIDADO', 'A_REVER']) assert.ok(ESTADOS_REPASSE[e] && TOM_REPASSE[e], e);
});

test('as acções do painel existem no servidor e a API chama as Functions certas (paridade)', () => {
  const api = readFileSync(new URL('../src/lib/api.js', import.meta.url), 'utf8');
  const index = readFileSync(new URL('../../../firebase/functions/index.js', import.meta.url), 'utf8');
  const handlers = readFileSync(new URL('../../../firebase/functions/eventospagos/handlers.js', import.meta.url), 'utf8');
  for (const f of ['adminDefinirOrganizador', 'adminDefinirConfigEventosPagos', 'adminLiquidarRepasse', 'adminRecalcularRepasse', 'adminConcluirReembolsosEvento', 'adminReprocessarCancelamentoEvento']) {
    assert.ok(api.includes(`'${f}'`), `api.js chama ${f}`);
    assert.ok(index.includes(`'${f}'`), `index.js exporta ${f}`);
    assert.ok(handlers.includes(`${f}:`), `handlers.js define ${f}`);
  }
});

test('as regras do Firestore protegem organizadores, repasses e o financeiro', () => {
  const regras = readFileSync(new URL('../../../firebase/firestore.rules', import.meta.url), 'utf8');
  assert.match(regras, /match \/organizadores\/\{uid\} \{\s*allow read: if eAdmin\(\);\s*allow write: if false;/);
  assert.match(regras, /match \/repasses\/\{id\} \{[\s\S]*resource\.data\.organizadorId == request\.auth\.uid[\s\S]*allow write: if false;/);
  assert.match(regras, /ficheiro == 'financeiro' && eAdmin\(\)/);
  assert.match(regras, /match \/configuracao\/eventosPagos \{\s*allow read: if eAdmin\(\);\s*allow write: if false;/);
});
