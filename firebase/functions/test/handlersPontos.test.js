'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { criarHandlersPontos } = require('../pontuacao/handlers');
const { criarUtilizador, criarActividade, preparar, livro } = require('./ajudas');

const T0 = Date.UTC(2026, 9, 29, 7, 0, 0);
const silencio = { info() {}, warn() {}, error() {} };
const montar = () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const h = criarHandlersPontos({ servico: ctx.servico, agora: ctx.agora, log: silencio });
  return { ...ctx, h };
};
const admin = { auth: { uid: 'chefe', token: { admin: true } } };
const codigo = p => p.then(() => null, e => e.code);

test('aoCriarActividade credita; o mesmo evento entregue 5 vezes (entrega "pelo menos uma vez") paga uma só', async () => {
  const { bd, h } = montar();
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });
  const evento = { params: { id: a.id } };
  const rs = await Promise.all(Array.from({ length: 5 }, () => h.aoCriarActividade(evento)));
  assert.strictEqual(rs.filter(r => r.resultado === 'VALIDA').length, 1);
  assert.strictEqual(livro(bd, 'ana').length, 1);
});

test('aoActualizarActividade só reage à passagem a eliminada (ignora as escritas do próprio servidor)', async () => {
  const { bd, h } = montar();
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });
  await h.aoCriarActividade({ params: { id: a.id } });
  const antes = bd.ler(`actividades/${a.id}`);
  const ev = (b, d) => ({ params: { id: a.id }, data: { before: { data: () => b }, after: { data: () => d } } });

  assert.strictEqual((await h.aoActualizarActividade(ev(antes, { ...antes, estadoValidacao: 'VALIDA' }))).resultado, 'IGNORADO');
  assert.strictEqual(livro(bd, 'ana').length, 1);

  bd.escrever(`actividades/${a.id}`, { ...antes, eliminada: true });
  assert.strictEqual((await h.aoActualizarActividade(ev(antes, { ...antes, eliminada: true }))).resultado, 'ESTORNADA');
  // Entrega repetida do mesmo evento: já não faz nada.
  assert.notStrictEqual((await h.aoActualizarActividade(ev(antes, { ...antes, eliminada: true }))).resultado, 'ESTORNADA');
  assert.strictEqual(bd.ler('utilizadores/ana').saldoPontos, 0);
  assert.strictEqual(livro(bd, 'ana').length, 2);
});

test('reavaliarActividade: só administradores', async () => {
  const { bd, h } = montar();
  const a = criarActividade(bd, 'ana', { inicioMs: T0, declarado: { contadoresGps: { recebidos: 361, ficticios: 2 } } });
  await h.aoCriarActividade({ params: { id: a.id } });
  const data = { actividadeId: a.id, decisao: 'APROVAR', nota: 'Confirmado' };
  assert.strictEqual(await codigo(h.reavaliarActividade({ data })), 'unauthenticated');
  assert.strictEqual(await codigo(h.reavaliarActividade({ auth: { uid: 'ana', token: {} }, data })), 'permission-denied');
  assert.strictEqual(await codigo(h.reavaliarActividade({ auth: { uid: 'ana', token: { admin: 'true' } }, data })), 'permission-denied');
  assert.strictEqual(bd.ler(`actividades/${a.id}`).estadoValidacao, 'SINALIZADA'); // nada mudou
});

test('reavaliarActividade: valida os argumentos, exige nota para aprovar/rejeitar e regista quem decidiu', async () => {
  const { bd, h } = montar();
  const a = criarActividade(bd, 'ana', { inicioMs: T0, declarado: { contadoresGps: { recebidos: 361, ficticios: 2 } } });
  await h.aoCriarActividade({ params: { id: a.id } });
  assert.strictEqual(await codigo(h.reavaliarActividade({ ...admin, data: { actividadeId: 'a/b' } })), 'invalid-argument');
  assert.strictEqual(await codigo(h.reavaliarActividade({ ...admin, data: { actividadeId: a.id, decisao: 'PAGAR' } })), 'invalid-argument');
  assert.strictEqual(await codigo(h.reavaliarActividade({ ...admin, data: { actividadeId: a.id, decisao: 'APROVAR' } })), 'invalid-argument');
  assert.strictEqual(await codigo(h.reavaliarActividade({ ...admin, data: { actividadeId: 'ana-nao-existe', decisao: 'RECALCULAR' } })), 'not-found');

  const r = await h.reavaliarActividade({ ...admin, data: { actividadeId: a.id, decisao: 'APROVAR', nota: ' Vídeo confirma ' } });
  assert.strictEqual(r.resultado, 'VALIDA');
  const act = bd.ler(`actividades/${a.id}`);
  assert.strictEqual(act.revisaoAdmin.por, 'chefe');
  assert.strictEqual(act.revisaoAdmin.nota, 'Vídeo confirma');
  assert.strictEqual(bd.ler('utilizadores/ana').totalActividades, 1);
});

test('reavaliarActividade: actividade eliminada não se reavalia', async () => {
  const { bd, h } = montar();
  const a = criarActividade(bd, 'ana', { inicioMs: T0, declarado: { eliminada: true } });
  assert.strictEqual(await codigo(h.reavaliarActividade({ ...admin, data: { actividadeId: a.id } })), 'failed-precondition');
});

test('auditarSaldoUtilizador: só administradores; corrige só se pedido', async () => {
  const { bd, h } = montar();
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });
  await h.aoCriarActividade({ params: { id: a.id } });
  assert.strictEqual(await codigo(h.auditarSaldoUtilizador({ auth: { uid: 'ana', token: {} }, data: { uid: 'ana' } })), 'permission-denied');
  assert.strictEqual(await codigo(h.auditarSaldoUtilizador({ ...admin, data: { uid: '' } })), 'invalid-argument');
  const r = await h.auditarSaldoUtilizador({ ...admin, data: { uid: 'ana' } });
  assert.strictEqual(r.resultado, 'COERENTE');
});

test('aoEliminarUtilizador: apaga livro e dias (RGPD) e o varrimento é inócuo se não houver nada', async () => {
  const { bd, h } = montar();
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });
  criarActividade(bd, 'rui', { inicioMs: T0 + 1000 });
  await h.aoCriarActividade({ params: { id: a.id } });
  const r = await h.aoEliminarUtilizador({ params: { uid: 'ana' } });
  assert.ok(r.apagados > 0);
  assert.strictEqual(bd.listar('utilizadores/ana/transaccoes').length, 0);
  // O percurso GPS é dado pessoal: as actividades dele saem com a conta; as dos outros ficam.
  assert.strictEqual(bd.listar('actividades').filter(x => x.utilizadorId === 'ana').length, 0);
  assert.strictEqual(bd.listar('actividades').filter(x => x.utilizadorId === 'rui').length, 1);
  assert.deepStrictEqual(await h.varrerActividades(), { encontradas: 1, processadas: 1, falhas: 0 });
});
