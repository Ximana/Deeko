'use strict';
const test = require('node:test');
const assert = require('node:assert');
const a = require('../scripts/agendadorLocal');

const semLog = { info() {}, warn() {} };

test('interpretarAgenda: intervalos em minutos e horas', () => {
  assert.deepStrictEqual(a.interpretarAgenda('every 10 minutes'), { tipo: 'intervalo', ms: 10 * 60 * 1000 });
  assert.deepStrictEqual(a.interpretarAgenda('every 60 minutes'), { tipo: 'intervalo', ms: 60 * 60 * 1000 });
  assert.deepStrictEqual(a.interpretarAgenda('every 6 hours'), { tipo: 'intervalo', ms: 6 * 60 * 60 * 1000 });
  assert.deepStrictEqual(a.interpretarAgenda('  Every 5 minutes '), { tipo: 'intervalo', ms: 5 * 60 * 1000 });
});

test('interpretarAgenda: hora do dia', () => {
  assert.deepStrictEqual(a.interpretarAgenda('every day 03:30'), { tipo: 'diario', hora: 3, minuto: 30 });
  assert.deepStrictEqual(a.interpretarAgenda('every day 10:00'), { tipo: 'diario', hora: 10, minuto: 0 });
});

test('interpretarAgenda: formatos inválidos ou não suportados devolvem null', () => {
  for (const t of ['', null, undefined, 'every 0 minutes', 'every day 25:00', 'every day 10:99', '*/5 * * * *', 'every monday 09:00', 'cada 5 minutos']) {
    assert.strictEqual(a.interpretarAgenda(t), null, String(t));
  }
});

test('horaNoFuso: Africa/Luanda é UTC+1 (sem horário de verão)', () => {
  const r = a.horaNoFuso(new Date('2026-11-22T02:30:00Z'), 'Africa/Luanda');
  assert.deepStrictEqual(r, { dia: '2026-11-22', hora: 3, minuto: 30 });
  // virada de dia: 23:30 UTC já é o dia seguinte em Luanda
  assert.strictEqual(a.horaNoFuso(new Date('2026-11-22T23:30:00Z'), 'Africa/Luanda').dia, '2026-11-23');
});

test('obterAgendadas: só devolve funções com scheduleTrigger, ordenadas por nome', () => {
  const modulo = {
    zeta: { __endpoint: { region: ['europe-west1'], scheduleTrigger: { schedule: 'every 5 minutes', timeZone: 'Africa/Luanda' } } },
    alfa: { __endpoint: { region: ['europe-west1'], scheduleTrigger: { schedule: 'every day 03:30' } } },
    chamavel: { __endpoint: { region: ['europe-west1'], callableTrigger: {} } },
    semMeta: () => {},
  };
  const r = a.obterAgendadas(modulo);
  assert.deepStrictEqual(r.map(f => f.nome), ['alfa', 'zeta']);
  assert.strictEqual(r[0].fuso, 'UTC');
  assert.strictEqual(r[1].fuso, 'Africa/Luanda');
  assert.strictEqual(r[1].regiao, 'europe-west1');
});

test('TODAS as agendas reais do projecto são suportadas pelo agendador local', () => {
  process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || 'deeko-teste';
  const lista = a.obterAgendadas(require('../index.js'));
  assert.ok(lista.length >= 15, `esperava pelo menos 15 funções agendadas, vieram ${lista.length}`);
  const semSuporte = lista.filter(f => !f.agenda).map(f => `${f.nome} (${f.texto})`);
  assert.deepStrictEqual(semSuporte, [], 'formato de agenda novo: ensina-o a interpretarAgenda()');
});

test('agendador: intervalo só dispara ao fim do tempo e volta a contar', async () => {
  let relogio = new Date('2026-11-22T10:00:00Z');
  const publicadas = [];
  const ag = a.criarAgendador({
    agendadas: [{ nome: 'f10', texto: 'every 10 minutes', fuso: 'UTC', agenda: a.interpretarAgenda('every 10 minutes') }],
    publicar: async f => { publicadas.push(f.nome); },
    agora: () => relogio,
    log: semLog,
  });
  relogio = new Date('2026-11-22T10:09:30Z');
  assert.deepStrictEqual(await ag.tick(), []);
  relogio = new Date('2026-11-22T10:10:00Z');
  assert.deepStrictEqual(await ag.tick(), ['f10']);
  relogio = new Date('2026-11-22T10:15:00Z');
  assert.deepStrictEqual(await ag.tick(), []);
  relogio = new Date('2026-11-22T10:20:00Z');
  assert.deepStrictEqual(await ag.tick(), ['f10']);
  assert.deepStrictEqual(publicadas, ['f10', 'f10']);
});

test('agendador: hora do dia dispara uma só vez por minuto (ticks de 30 s) e no fuso certo', async () => {
  // 03:30 em Luanda = 02:30 UTC
  let relogio = new Date('2026-11-22T02:29:30Z');
  const publicadas = [];
  const ag = a.criarAgendador({
    agendadas: [{ nome: 'diaria', texto: 'every day 03:30', fuso: 'Africa/Luanda', agenda: a.interpretarAgenda('every day 03:30') }],
    publicar: async f => { publicadas.push(f.nome); },
    agora: () => relogio,
    log: semLog,
  });
  assert.deepStrictEqual(await ag.tick(), []);
  relogio = new Date('2026-11-22T02:30:00Z');
  assert.deepStrictEqual(await ag.tick(), ['diaria']);
  relogio = new Date('2026-11-22T02:30:30Z'); // mesmo minuto: não repete
  assert.deepStrictEqual(await ag.tick(), []);
  relogio = new Date('2026-11-22T02:31:00Z');
  assert.deepStrictEqual(await ag.tick(), []);
  relogio = new Date('2026-11-23T02:30:00Z'); // dia seguinte: volta a disparar
  assert.deepStrictEqual(await ag.tick(), ['diaria']);
  assert.strictEqual(publicadas.length, 2);
});

test('agendador: uma função que falha não impede as outras e não rebenta o tick', async () => {
  let relogio = new Date('2026-11-22T10:00:00Z');
  const ok = [];
  const avisos = [];
  const ag = a.criarAgendador({
    agendadas: ['a', 'b'].map(n => ({ nome: n, texto: 'every 5 minutes', fuso: 'UTC', agenda: a.interpretarAgenda('every 5 minutes') })),
    publicar: async f => { if (f.nome === 'a') throw new Error('boom'); ok.push(f.nome); },
    agora: () => relogio,
    log: { info() {}, warn: m => avisos.push(m) },
  });
  relogio = new Date('2026-11-22T10:05:00Z');
  await ag.tick();
  assert.deepStrictEqual(ok, ['b']);
  assert.match(avisos[0], /a: boom/);
});

test('agendador: funções com agenda não suportada são ignoradas', async () => {
  let relogio = new Date('2026-11-22T10:00:00Z');
  const publicadas = [];
  const ag = a.criarAgendador({
    agendadas: [{ nome: 'x', texto: 'cron estranho', fuso: 'UTC', agenda: null }],
    publicar: async f => { publicadas.push(f.nome); },
    agora: () => relogio,
    log: semLog,
  });
  relogio = new Date('2026-11-23T10:00:00Z');
  assert.deepStrictEqual(await ag.tick(), []);
  assert.deepStrictEqual(publicadas, []);
});

test('dispararAgora: por nome, "todas" e aviso para nomes desconhecidos', async () => {
  const publicadas = [];
  const avisos = [];
  const agendadas = ['a', 'b', 'c'].map(n => ({ nome: n, texto: 'every 5 minutes', fuso: 'UTC', agenda: a.interpretarAgenda('every 5 minutes') }));
  const ag = a.criarAgendador({ agendadas, publicar: async f => { publicadas.push(f.nome); }, log: { info() {}, warn: m => avisos.push(m) } });
  assert.deepStrictEqual(await ag.dispararAgora(['b', 'nao-existe']), ['b']);
  assert.match(avisos[0], /nao-existe/);
  assert.deepStrictEqual(await ag.dispararAgora('todas'), ['a', 'b', 'c']);
  assert.deepStrictEqual(publicadas, ['b', 'a', 'b', 'c']);
});

test('publicador Pub/Sub: descobre o tópico, publica e reaproveita a descoberta', async () => {
  const pedidos = [];
  const fetchFalso = async (url, opcoes = {}) => {
    pedidos.push({ url, metodo: opcoes.method ?? 'GET', corpo: opcoes.body });
    if (url.endsWith('/topics')) {
      return { ok: true, status: 200, json: async () => ({ topics: [{ name: 'projects/deeko-dev/topics/firebase-schedule-pagamentosExpirar' }] }) };
    }
    return { ok: true, status: 200, json: async () => ({ messageIds: ['1'] }) };
  };
  const publicar = a.criarPublicadorPubSub({ projecto: 'deeko-dev', host: '127.0.0.1:8085', fetchImpl: fetchFalso, log: semLog });
  await publicar({ nome: 'pagamentosExpirar', regiao: 'europe-west1' });
  await publicar({ nome: 'pagamentosExpirar', regiao: 'europe-west1' });
  const publicacoes = pedidos.filter(p => p.metodo === 'POST');
  assert.strictEqual(publicacoes.length, 2);
  assert.strictEqual(publicacoes[0].url, 'http://127.0.0.1:8085/v1/projects/deeko-dev/topics/firebase-schedule-pagamentosExpirar:publish');
  assert.strictEqual(pedidos.filter(p => p.url.endsWith('/topics') && p.metodo === 'GET').length, 1, 'a lista de tópicos só se pede uma vez');
  assert.ok(JSON.parse(publicacoes[0].corpo).messages[0].data, 'o Pub/Sub exige data ou attributes');
});

test('publicador Pub/Sub: aceita também o formato da nuvem (<nome>-<região>)', async () => {
  const fetchFalso = async url => (url.endsWith('/topics')
    ? { ok: true, status: 200, json: async () => ({ topics: [{ name: 'projects/p/topics/firebase-schedule-convitesVarrer-europe-west1' }] }) }
    : { ok: true, status: 200, json: async () => ({}) });
  const publicar = a.criarPublicadorPubSub({ projecto: 'p', host: 'h', fetchImpl: fetchFalso, log: semLog });
  await publicar({ nome: 'convitesVarrer', regiao: 'europe-west1' });
});

test('publicador Pub/Sub: função ainda não registada dá erro claro; erro HTTP também', async () => {
  const vazio = async () => ({ ok: true, status: 200, json: async () => ({ topics: [] }) });
  await assert.rejects(a.criarPublicadorPubSub({ projecto: 'p', host: 'h', fetchImpl: vazio, log: semLog })({ nome: 'x', regiao: 'r' }), /ainda não registou/);

  const falha = async url => (url.endsWith('/topics')
    ? { ok: true, status: 200, json: async () => ({ topics: [{ name: 'projects/p/topics/firebase-schedule-x' }] }) }
    : { ok: false, status: 500, json: async () => ({}) });
  await assert.rejects(a.criarPublicadorPubSub({ projecto: 'p', host: 'h', fetchImpl: falha, log: semLog })({ nome: 'x', regiao: 'r' }), /500/);
});

test('esperarPubSub: devolve true quando responde e false ao fim das tentativas', async () => {
  let n = 0;
  const arranca = async () => { n += 1; if (n < 3) throw new Error('ECONNREFUSED'); return { ok: true }; };
  assert.strictEqual(await a.esperarPubSub({ host: 'h', fetchImpl: arranca, dormir: async () => {}, tentativas: 5 }), true);
  const nunca = async () => { throw new Error('ECONNREFUSED'); };
  assert.strictEqual(await a.esperarPubSub({ host: 'h', fetchImpl: nunca, dormir: async () => {}, tentativas: 3 }), false);
});

test('lerArgumentos', () => {
  assert.deepStrictEqual(a.lerArgumentos(['--lista']), { lista: true, agora: null, projecto: null, pubsub: null });
  assert.deepStrictEqual(a.lerArgumentos(['--agora=todas']).agora, 'todas');
  assert.deepStrictEqual(a.lerArgumentos(['--agora=a,b', '--projecto=p', '--pubsub=h:1']), { lista: false, agora: ['a', 'b'], projecto: 'p', pubsub: 'h:1' });
});
