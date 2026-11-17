'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServico } = require('../pontuacao/servico');
const { criarServicoAmizades } = require('../social/amizades');
const { criarServicoConvites } = require('../convites/servico');
const { criarHandlersConvites } = require('../convites/handlers');
const { criarServicoNotificacoes } = require('../notificacoes/servico');
const { criarGatilhos } = require('../notificacoes/gatilhos');
const { aleatorio } = require('./ajudas');
const { podeFazer } = require('../admin/papeis');
const { TIPOS_FORA_DO_RANKING } = require('../social/modelo');
const C = require('../notificacoes/catalogo');
const M = require('../convites/modelo');

const AGORA = Date.UTC(2026, 10, 11, 10, 0, 0);
const DIA = M.DIA_MS;
const log = { info() {}, warn() {}, error() {} };
const uma = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const ADMIN = { uid: 'staff1', email: 'staff@deeko.ao', papeis: { admin: true } };

function montar({ semente = 3 } = {}) {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  const servicoPontos = criarServico({ db: bd, agora, log });
  const amizades = criarServicoAmizades({ db: bd, agora, log });
  const servico = criarServicoConvites({ db: bd, servicoPontos, haBloqueio: amizades.haBloqueio, dominio: 'deeko.com', agora, aleatorio: aleatorio(semente), log });
  return { bd, servico, agora, avancar: ms => { relogio += ms; }, servicoPontos };
}

const conta = (bd, uid, extra = {}) => {
  bd.escrever(`utilizadores/${uid}`, { uid, nome: `${uid[0].toUpperCase()}${uid.slice(1)} Silva`, saldoPontos: 0, totalActividades: 0, distanciaTotalKm: 0, criadoEm: new Date(AGORA), ...extra });
  bd.escrever(`perfisPublicos/${uid}`, { uid, nome: `${uid[0].toUpperCase()}${uid.slice(1)} Silva`, perfilPublico: true, suspenso: false });
};
const dispositivo = (bd, uid, instalacaoId, id = 'd1') => bd.escrever(`utilizadores/${uid}/dispositivos/${id}`, { instalacaoId, fcmToken: `tok-${instalacaoId}` });

/** Uma actividade VÁLIDA do utilizador (criada `depoisMs` depois do instante actual). */
const actividade = (ctx, uid, { id = `${uid}-a1`, km = 2.5, estado = 'VALIDA', extra = {} } = {}) => {
  ctx.bd.escrever(`actividades/${id}`, { utilizadorId: uid, estadoValidacao: estado, distanciaValidadaKm: km, eliminada: false, origem: 'APP', criadoEm: new Date(ctx.agora()), ...extra });
  return id;
};
const saldo = (bd, uid) => bd.ler(`utilizadores/${uid}`).saldoPontos;

/** Convidante `ana` com código, convidado `rui` que o aplicou. */
async function convidar(ctx, { ana = {}, rui = {} } = {}) {
  conta(ctx.bd, 'ana', ana);
  conta(ctx.bd, 'rui', rui);
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  await ctx.servico.aplicarCodigo('rui', M.codigoVisivel(codigo).toLowerCase());
  return codigo;
}

// ------------------------------------------------------------------------------------ modelo
test('normalizarCodigo: aceita DEEKO-, minúsculas e espaços; recusa o resto', () => {
  assert.equal(M.normalizarCodigo('deeko-8f3k2a'), '8F3K2A');
  assert.equal(M.normalizarCodigo(' DEEKO 8F3K2A '), '8F3K2A');
  assert.equal(M.normalizarCodigo('8f3k2a'), '8F3K2A');
  assert.equal(M.normalizarCodigo('DEEKAB'), 'DEEKAB', 'um código que começa por Deeko não perde letras');
  assert.equal(M.normalizarCodigo('DEEKO-DEEKAB'), 'DEEKAB');
  for (const mau of ['', '12345', '1234567', '8F3K20', 'ABCDEI', null, 42, 'A'.repeat(50)]) assert.equal(M.normalizarCodigo(mau), null, String(mau));
  assert.equal(M.codigoVisivel('8F3K2A'), 'DEEKO-8F3K2A');
});

test('gerarCodigo: 6 caracteres do alfabeto sem 0/O/1/I', () => {
  const r = aleatorio(9);
  for (let i = 0; i < 200; i += 1) assert.match(M.gerarCodigo(r), /^[A-HJ-NP-Z2-9]{6}$/);
});

test('configuração: valores inválidos voltam ao omissão; validarConfig é estrita', () => {
  assert.deepEqual(M.normalizarConfig(null), M.CONFIG_OMISSAO);
  assert.equal(M.normalizarConfig({ pontosConvidante: -5, pontosConvidado: 'x', activo: 'sim' }).pontosConvidante, M.CONFIG_OMISSAO.pontosConvidante);
  assert.equal(M.normalizarConfig({ pontosConvidante: 250 }).pontosConvidante, 250);
  assert.equal(M.normalizarConfig({ distanciaMinimaKm: 0.5 }).distanciaMinimaKm, 0.5, 'a distância mínima aceita decimais');
  assert.equal(M.normalizarConfig({ pontosConvidado: 10.5 }).pontosConvidado, M.CONFIG_OMISSAO.pontosConvidado, 'os pontos são inteiros');
  const ok = { ...M.CONFIG_OMISSAO };
  assert.ok(M.validarConfig(ok).valor);
  assert.ok(M.validarConfig({ ...ok, pontosConvidante: 99999 }).erro);
  assert.ok(M.validarConfig({ ...ok, pontosConvidante: 10.5 }).erro, 'inteiros');
  assert.ok(M.validarConfig({ ...ok, distanciaMinimaKm: 0 }).erro);
  assert.equal(M.validarConfig({ ...ok, distanciaMinimaKm: 1.5 }).valor.distanciaMinimaKm, 1.5);
  assert.equal(M.validarConfig({ ...ok, distanciaMinimaKm: 0.5 }).valor.distanciaMinimaKm, 0.5);
  assert.ok(M.validarConfig({ ...ok, activo: 'sim' }).erro);
  assert.ok(M.validarConfig({ ...ok, maxRegistosPorDia: undefined }).erro);
});

test('os pontos de convite não contam para o ranking', () => {
  assert.ok(TIPOS_FORA_DO_RANKING.includes('BONUS_CONVITE') && TIPOS_FORA_DO_RANKING.includes('BONUS_CONVIDADO'));
});

// ------------------------------------------------------------------------------ o meu código
test('cada pessoa tem um código único e estável', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  conta(ctx.bd, 'rui');
  const a = await ctx.servico.obterOuCriarCodigo('ana');
  assert.match(a, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(await ctx.servico.obterOuCriarCodigo('ana'), a);
  const b = await ctx.servico.obterOuCriarCodigo('rui');
  assert.notEqual(a, b);
  assert.deepEqual(ctx.bd.ler(`convites/${a}`).donoId, 'ana');
  assert.equal(ctx.bd.ler('utilizadores/ana').codigoConvite, a);
});

test('chamadas em simultâneo criam UM só código', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  const codigos = await Promise.all([1, 2, 3, 4, 5].map(() => ctx.servico.obterOuCriarCodigo('ana')));
  assert.equal(new Set(codigos).size, 1);
  assert.equal(ctx.bd.listar('convites').length, 1);
});

test('colisão de código: tenta outro', async () => {
  const bd = criarBd();
  const servicoPontos = criarServico({ db: bd, agora: () => AGORA, log });
  const sequencia = [0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]; // 1.º código AAAAAA, 2.º (colide) AAAAAA, 3.º ...
  let i = 0;
  const servico = criarServicoConvites({ db: bd, servicoPontos, agora: () => AGORA, aleatorio: () => sequencia[i++ % sequencia.length], log });
  conta(bd, 'ana');
  conta(bd, 'rui');
  assert.equal(await servico.obterOuCriarCodigo('ana'), 'AAAAAA');
  const rui = await servico.obterOuCriarCodigo('rui');
  assert.notEqual(rui, 'AAAAAA');
});

test('sem perfil ou conta desactivada não há código', async () => {
  const ctx = montar();
  assert.equal((await uma(() => ctx.servico.obterOuCriarCodigo('ninguem'))).code, 'failed-precondition');
  conta(ctx.bd, 'ana', { desactivada: true });
  assert.equal((await uma(() => ctx.servico.obterOuCriarCodigo('ana'))).code, 'permission-denied');
  assert.equal((await uma(() => ctx.servico.obterOuCriarCodigo(null))).code, 'unauthenticated');
});

// ------------------------------------------------------------------------------- atribuição
test('aplicar código: cria a indicação PENDENTE sem dar pontos', async () => {
  const ctx = montar();
  const codigo = await convidar(ctx);
  const ind = ctx.bd.ler('indicacoes/rui');
  assert.deepEqual([ind.estado, ind.convidanteId, ind.convidadoId, ind.codigo], ['PENDENTE', 'ana', 'rui', codigo]);
  assert.equal(ind.convidanteNome, 'Ana');
  assert.equal(ctx.bd.ler('utilizadores/rui').indicadoPor, 'ana');
  assert.equal(ctx.bd.ler(`convites/${codigo}`).numRegistos, 1);
  assert.equal(saldo(ctx.bd, 'ana') + saldo(ctx.bd, 'rui'), 0);
});

test('aplicar código: o resultado diz o que ganha e o que falta fazer', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  conta(ctx.bd, 'rui');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  const r = await ctx.servico.aplicarCodigo('rui', `DEEKO-${codigo}`);
  assert.deepEqual(r, { resultado: 'APLICADO', convidante: 'Ana', pontosConvidado: 50, distanciaMinimaKm: 1, janelaRecompensaDias: 30 });
});

test('aplicar código: recusa formato inválido, inexistente, próprio código, segundo código e duas contas no mesmo código só se forem diferentes', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  conta(ctx.bd, 'rui');
  conta(ctx.bd, 'eva');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('rui', 'abc'))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('rui', 'DEEKO-ZZZZZZ'))).code, 'not-found');
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('ana', codigo))).code, 'failed-precondition');
  await ctx.servico.aplicarCodigo('rui', codigo);
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('rui', codigo))).code, 'already-exists');
  const outro = await ctx.servico.obterOuCriarCodigo('eva');
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('rui', outro))).code, 'already-exists', 'um só código por conta');
  await ctx.servico.aplicarCodigo('eva', codigo).catch(() => {});
  assert.equal(ctx.bd.ler(`convites/${codigo}`).numRegistos, 2);
});

test('aplicar código em simultâneo conta uma só vez', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  conta(ctx.bd, 'rui');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  const r = await Promise.all([1, 2, 3].map(() => uma(() => ctx.servico.aplicarCodigo('rui', codigo))));
  assert.equal(r.filter(x => x === null).length, 1);
  assert.equal(ctx.bd.ler(`convites/${codigo}`).numRegistos, 1);
});

test('aplicar código: só nos primeiros dias da conta e antes de qualquer actividade', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  conta(ctx.bd, 'velho', { criadoEm: new Date(AGORA - 8 * DIA) });
  conta(ctx.bd, 'activo', { distanciaTotalKm: 3, totalActividades: 1 });
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('velho', codigo))).code, 'failed-precondition');
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('activo', codigo))).code, 'failed-precondition');
  assert.equal(ctx.bd.listar('indicacoes').length, 0);
});

test('aplicar código: pessoas bloqueadas (qualquer sentido) não o conseguem usar e não se revela o bloqueio', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  conta(ctx.bd, 'rui');
  conta(ctx.bd, 'eva');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  ctx.bd.escrever('bloqueios/ana_rui', { bloqueadorId: 'ana', bloqueadoId: 'rui' });
  ctx.bd.escrever('bloqueios/eva_ana', { bloqueadorId: 'eva', bloqueadoId: 'ana' });
  for (const quem of ['rui', 'eva']) {
    const e = await uma(() => ctx.servico.aplicarCodigo(quem, codigo));
    assert.equal(e.code, 'not-found');
    assert.equal(e.message, 'Este código não existe.');
  }
});

test('aplicar código: quem convida desactivado, convite desligado e programa desactivado', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  conta(ctx.bd, 'rui');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  ctx.bd.escrever('utilizadores/ana', { ...ctx.bd.ler('utilizadores/ana'), desactivada: true });
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('rui', codigo))).code, 'not-found');
  ctx.bd.escrever('utilizadores/ana', { ...ctx.bd.ler('utilizadores/ana'), desactivada: false });
  ctx.bd.escrever(`convites/${codigo}`, { ...ctx.bd.ler(`convites/${codigo}`), activo: false });
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('rui', codigo))).code, 'not-found');
  ctx.bd.escrever(`convites/${codigo}`, { ...ctx.bd.ler(`convites/${codigo}`), activo: true });
  ctx.bd.escrever('configuracao/convites', { ...M.CONFIG_OMISSAO, activo: false });
  assert.equal((await uma(() => ctx.servico.aplicarCodigo('rui', codigo))).code, 'failed-precondition');
});

// -------------------------------------------------------------------------------- recompensa
test('a 1.ª actividade válida do convidado paga os DOIS, uma só vez', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.avancar(2 * 3600e3);
  const id = actividade(ctx, 'rui');
  const r = await ctx.servico.processarActividade('rui', id);
  assert.deepEqual(r, { resultado: 'RECOMPENSADA', pontosConvidante: 100, pontosConvidado: 50 });
  assert.equal(saldo(ctx.bd, 'ana'), 100);
  assert.equal(saldo(ctx.bd, 'rui'), 50);
  const ind = ctx.bd.ler('indicacoes/rui');
  assert.deepEqual([ind.estado, ind.actividadeId, ind.pontosConvidante, ind.pontosConvidado], ['RECOMPENSADA', id, 100, 50]);
  assert.equal(ctx.bd.ler('convites/' + ind.codigo).numRecompensas, 1);
  // O livro tem os dois movimentos, com ids determinísticos e tipos próprios.
  assert.equal(ctx.bd.ler('utilizadores/ana/transaccoes/mov.BONUS_CONVITE.rui').tipo, 'BONUS_CONVITE');
  assert.equal(ctx.bd.ler('utilizadores/rui/transaccoes/mov.BONUS_CONVIDADO.rui').tipo, 'BONUS_CONVIDADO');
});

test('repetir, em sequência ou em simultâneo, nunca paga duas vezes', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.avancar(3600e3);
  const id = actividade(ctx, 'rui');
  const r = await Promise.all([1, 2, 3, 4].map(() => ctx.servico.processarActividade('rui', id)));
  assert.equal(r.filter(x => x.resultado === 'RECOMPENSADA').length, 1);
  await ctx.servico.processarActividade('rui', id);
  const segunda = actividade(ctx, 'rui', { id: 'rui-a2', km: 8 });
  assert.equal((await ctx.servico.processarActividade('rui', segunda)).resultado, 'JA_TRATADA');
  assert.deepEqual([saldo(ctx.bd, 'ana'), saldo(ctx.bd, 'rui')], [100, 50]);
});

test('sem indicação, nada acontece', async () => {
  const ctx = montar();
  conta(ctx.bd, 'rui');
  assert.equal((await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'))).resultado, 'SEM_INDICACAO');
  assert.equal(saldo(ctx.bd, 'rui'), 0);
});

test('só conta uma actividade VÁLIDA, do próprio, não eliminada, não migrada e com a distância mínima', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.avancar(3600e3);
  const casos = [
    ['pendente', { estado: 'PENDENTE' }],
    ['sinalizada', { estado: 'SINALIZADA' }],
    ['curta', { km: 0.4 }],
    ['eliminada', { extra: { eliminada: true } }],
    ['migrada', { extra: { origem: 'MIGRADA' } }],
    ['migrada sem pontos', { extra: { semPontos: 'MIGRADA' } }], // como a marca a migração do histórico (pontuacao/servico.js)
    ['de outra pessoa', { extra: { utilizadorId: 'ana' } }],
  ];
  for (const [nome, opc] of casos) {
    const id = actividade(ctx, 'rui', { id: `rui-${nome.replace(/ /g, '-')}`, ...opc });
    assert.equal((await ctx.servico.processarActividade('rui', id)).resultado, 'ACTIVIDADE_NAO_SERVE', nome);
  }
  assert.equal((await ctx.servico.processarActividade('rui', 'rui-inexistente')).resultado, 'ACTIVIDADE_NAO_SERVE');
  assert.equal(ctx.bd.ler('indicacoes/rui').estado, 'PENDENTE', 'continua à espera de uma actividade que sirva');
  assert.equal(saldo(ctx.bd, 'ana') + saldo(ctx.bd, 'rui'), 0);
  assert.equal((await ctx.servico.processarActividade('rui', actividade(ctx, 'rui', { id: 'rui-boa', km: 1 }))).resultado, 'RECOMPENSADA');
});

test('uma actividade anterior ao código não serve', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  conta(ctx.bd, 'rui');
  const antiga = actividade(ctx, 'rui', { id: 'rui-antiga' });
  ctx.avancar(3600e3);
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  await ctx.servico.aplicarCodigo('rui', codigo);
  assert.equal((await ctx.servico.processarActividade('rui', antiga)).resultado, 'ACTIVIDADE_NAO_SERVE');
});

test('passada a janela da recompensa a indicação expira e não paga', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.avancar(31 * DIA);
  assert.equal((await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'))).resultado, 'EXPIRADA');
  assert.equal(ctx.bd.ler('indicacoes/rui').estado, 'EXPIRADA');
  assert.equal(saldo(ctx.bd, 'ana'), 0);
});

test('com o programa desligado fica à espera (não perde a indicação)', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.avancar(3600e3);
  ctx.bd.escrever('configuracao/convites', { ...M.CONFIG_OMISSAO, activo: false });
  assert.equal((await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'))).resultado, 'DESACTIVADO');
  assert.equal(ctx.bd.ler('indicacoes/rui').estado, 'PENDENTE');
});

test('os pontos vêm da configuração; 0 pontos a uma das partes só paga a outra', async () => {
  const ctx = montar();
  ctx.bd.escrever('configuracao/convites', { ...M.CONFIG_OMISSAO, pontosConvidante: 300, pontosConvidado: 0 });
  await convidar(ctx);
  ctx.avancar(3600e3);
  const r = await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'));
  assert.deepEqual([r.pontosConvidante, r.pontosConvidado], [300, 0]);
  assert.deepEqual([saldo(ctx.bd, 'ana'), saldo(ctx.bd, 'rui')], [300, 0]);
});

test('uma conta apagada a meio fecha a indicação sem pagar a ninguém', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.avancar(3600e3);
  const id = actividade(ctx, 'rui');
  await ctx.bd.doc('utilizadores/ana').delete();
  const r = await ctx.servico.processarActividade('rui', id);
  assert.notEqual(r.resultado, 'RECOMPENSADA');
  assert.equal(saldo(ctx.bd, 'rui'), 0);
});

// ------------------------------------------------------------------------------- anti-abuso
test('o mesmo telemóvel em quem convida e em quem entra => REVISAO, ninguém recebe', async () => {
  const ctx = montar();
  await convidar(ctx);
  dispositivo(ctx.bd, 'ana', 'inst-1');
  dispositivo(ctx.bd, 'rui', 'inst-1');
  ctx.avancar(3600e3);
  const r = await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'));
  assert.deepEqual([r.resultado, r.motivo], ['REVISAO', 'DISPOSITIVO_PARTILHADO']);
  assert.equal(ctx.bd.ler('indicacoes/rui').estado, 'REVISAO');
  assert.equal(saldo(ctx.bd, 'ana') + saldo(ctx.bd, 'rui'), 0);
});

test('o mesmo token de push também conta como o mesmo telemóvel', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.bd.escrever('utilizadores/ana/dispositivos/d1', { instalacaoId: 'a', fcmToken: 'igual' });
  ctx.bd.escrever('utilizadores/rui/dispositivos/d1', { instalacaoId: 'b', fcmToken: 'igual' });
  ctx.avancar(3600e3);
  assert.equal((await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'))).motivo, 'DISPOSITIVO_PARTILHADO');
});

test('telemóveis diferentes seguem para o pagamento', async () => {
  const ctx = montar();
  await convidar(ctx);
  dispositivo(ctx.bd, 'ana', 'inst-1');
  dispositivo(ctx.bd, 'rui', 'inst-2');
  ctx.avancar(3600e3);
  assert.equal((await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'))).resultado, 'RECOMPENSADA');
});

test('conta desactivada de qualquer das partes => REVISAO', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.bd.escrever('utilizadores/rui', { ...ctx.bd.ler('utilizadores/rui'), desactivada: true }); // desactivada depois do código
  ctx.avancar(3600e3);
  const r = await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'));
  assert.deepEqual([r.resultado, r.motivo], ['REVISAO', 'CONTA_DESACTIVADA']);
});

test('tecto diário por convidante: a partir daí, REVISAO', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  const resultados = [];
  for (let i = 0; i < 5; i += 1) {
    conta(ctx.bd, `c${i}`);
    await ctx.servico.aplicarCodigo(`c${i}`, codigo);
  }
  ctx.avancar(3600e3);
  for (let i = 0; i < 5; i += 1) resultados.push((await ctx.servico.processarActividade(`c${i}`, actividade(ctx, `c${i}`))).resultado);
  assert.deepEqual(resultados, ['RECOMPENSADA', 'RECOMPENSADA', 'RECOMPENSADA', 'REVISAO', 'REVISAO']);
  assert.equal(saldo(ctx.bd, 'ana'), 300);
  assert.equal(ctx.bd.ler('indicacoes/c3').motivo, 'LIMITE_DIARIO');
  // No dia seguinte o tecto diário já não trava.
  ctx.avancar(25 * 3600e3);
  const c5 = 'c5';
  conta(ctx.bd, c5, { criadoEm: new Date(ctx.agora()) });
  await ctx.servico.aplicarCodigo(c5, codigo);
  ctx.avancar(3600e3);
  assert.equal((await ctx.servico.processarActividade(c5, actividade(ctx, c5))).resultado, 'RECOMPENSADA');
});

test('tecto total por convidante', async () => {
  const ctx = montar();
  ctx.bd.escrever('configuracao/convites', { ...M.CONFIG_OMISSAO, maxRecompensasConvidante: 2, maxRecompensasPorDia: 10 });
  conta(ctx.bd, 'ana');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  const r = [];
  for (let i = 0; i < 3; i += 1) {
    conta(ctx.bd, `c${i}`);
    await ctx.servico.aplicarCodigo(`c${i}`, codigo);
    ctx.avancar(3600e3);
    r.push((await ctx.servico.processarActividade(`c${i}`, actividade(ctx, `c${i}`))).resultado);
  }
  assert.deepEqual(r, ['RECOMPENSADA', 'RECOMPENSADA', 'REVISAO']);
  assert.equal(ctx.bd.ler('indicacoes/c2').motivo, 'LIMITE_TOTAL');
});

test('pico de registos num só código => REVISAO', async () => {
  const ctx = montar();
  ctx.bd.escrever('configuracao/convites', { ...M.CONFIG_OMISSAO, maxRegistosPorDia: 2, maxRecompensasPorDia: 50 });
  conta(ctx.bd, 'ana');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  for (let i = 0; i < 3; i += 1) { conta(ctx.bd, `c${i}`); await ctx.servico.aplicarCodigo(`c${i}`, codigo); }
  ctx.avancar(3600e3);
  assert.equal((await ctx.servico.processarActividade('c0', actividade(ctx, 'c0'))).motivo, 'MUITOS_REGISTOS');
});

// --------------------------------------------------------------------------------- revisão
test('revisão: aprovar paga os dois (uma vez) e recusar fecha sem pagar', async () => {
  const ctx = montar();
  await convidar(ctx);
  dispositivo(ctx.bd, 'ana', 'x');
  dispositivo(ctx.bd, 'rui', 'x');
  ctx.avancar(3600e3);
  await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'));
  const r = await ctx.servico.decidir(ADMIN, { convidadoId: 'rui', decisao: 'APROVAR', motivo: 'Irmãos, telemóvel partilhado em casa' });
  assert.equal(r.resultado, 'RECOMPENSADA');
  assert.deepEqual([saldo(ctx.bd, 'ana'), saldo(ctx.bd, 'rui')], [100, 50]);
  const ind = ctx.bd.ler('indicacoes/rui');
  assert.deepEqual([ind.estado, ind.decididaPor], ['RECOMPENSADA', 'staff1']);
  assert.equal((await uma(() => ctx.servico.decidir(ADMIN, { convidadoId: 'rui', decisao: 'APROVAR', motivo: 'x' }))).code, 'failed-precondition');
  assert.deepEqual([saldo(ctx.bd, 'ana'), saldo(ctx.bd, 'rui')], [100, 50], 'aprovar duas vezes não paga duas vezes');
});

test('revisão: recusar; e só se aprova o que está em REVISAO', async () => {
  const ctx = montar();
  await convidar(ctx);
  assert.equal((await uma(() => ctx.servico.decidir(ADMIN, { convidadoId: 'rui', decisao: 'APROVAR', motivo: 'x' }))).code, 'failed-precondition', 'PENDENTE não se aprova à mão');
  const r = await ctx.servico.decidir(ADMIN, { convidadoId: 'rui', decisao: 'RECUSAR', motivo: 'Conta falsa' });
  assert.equal(r.resultado, 'RECUSADA');
  assert.equal(ctx.bd.ler('indicacoes/rui').motivoDecisao, 'Conta falsa');
  ctx.avancar(3600e3);
  assert.equal((await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'))).resultado, 'JA_TRATADA');
  assert.equal(saldo(ctx.bd, 'ana'), 0);
  assert.equal((await uma(() => ctx.servico.decidir(ADMIN, { convidadoId: 'nao-existe', decisao: 'RECUSAR', motivo: 'x' }))).code, 'not-found');
  assert.equal((await uma(() => ctx.servico.decidir(ADMIN, { convidadoId: 'rui', decisao: 'TALVEZ', motivo: 'x' }))).code, 'invalid-argument');
});

test('definirConfig: valida, sobe a versão e regista quem alterou', async () => {
  const ctx = montar();
  const r = await ctx.servico.definirConfig(ADMIN, { ...M.CONFIG_OMISSAO, pontosConvidante: 200 });
  assert.equal(r.versao, 2);
  assert.equal((await ctx.servico.lerConfig()).pontosConvidante, 200);
  assert.equal(ctx.bd.ler('configuracao/convites').actualizadoPor, 'staff1');
  assert.equal((await uma(() => ctx.servico.definirConfig(ADMIN, { ...M.CONFIG_OMISSAO, pontosConvidante: -1 }))).code, 'invalid-argument');
  assert.equal((await ctx.servico.definirConfig(ADMIN, { ...M.CONFIG_OMISSAO })).versao, 3);
});

// --------------------------------------------------------------------------------- varredura
test('varrer: recupera um gatilho perdido e expira o que passou da janela', async () => {
  const ctx = montar();
  await convidar(ctx);
  conta(ctx.bd, 'velha');
  conta(ctx.bd, 'eva');
  const codigo = ctx.bd.ler('utilizadores/ana').codigoConvite;
  await ctx.servico.aplicarCodigo('velha', codigo);
  ctx.avancar(3600e3);
  actividade(ctx, 'rui'); // o gatilho nunca correu
  ctx.avancar(31 * DIA);
  const r = await ctx.servico.varrer();
  assert.equal(r.expiradas, 2, 'ambas passaram da janela (a actividade do rui também: foi há 31 dias)');
  // Caso dentro da janela:
  const c2 = montar();
  await convidar(c2);
  c2.avancar(3600e3);
  actividade(c2, 'rui');
  const r2 = await c2.servico.varrer();
  assert.equal(r2.recompensadas, 1);
  assert.deepEqual([saldo(c2.bd, 'ana'), saldo(c2.bd, 'rui')], [100, 50]);
  assert.equal((await c2.servico.varrer()).encontradas, 0);
});

// -------------------------------------------------------------------------------- estado/app
test('estado: código, link, valores e resumo', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.avancar(3600e3);
  await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'));
  const e = await ctx.servico.estado('ana');
  assert.match(e.codigoVisivel, /^DEEKO-[A-Z0-9]{6}$/);
  assert.equal(e.ligacao, `https://deeko.com/convite/${e.codigo}`);
  assert.deepEqual([e.pontosConvidante, e.pontosConvidado], [100, 50]);
  assert.deepEqual(e.resumo, { registos: 1, recompensadas: 1, pendentes: 0, pontosGanhos: 100 });
  assert.deepEqual([e.indicacoes[0].nome, e.indicacoes[0].estado, e.indicacoes[0].pontos], ['Rui', 'RECOMPENSADA', 100]);
  assert.equal(e.podeUsarCodigo, true, 'a Ana é nova e ainda não indicada');
  const r = await ctx.servico.estado('rui');
  assert.deepEqual([r.indicadoPor.nome, r.indicadoPor.estado, r.podeUsarCodigo], ['Ana', 'RECOMPENSADA', false]);
  assert.ok(!JSON.stringify(e).includes('Silva'), 'só primeiros nomes');
});

test('estado: pode usar código só enquanto novo, sem actividade e sem indicação', async () => {
  const ctx = montar();
  conta(ctx.bd, 'nova');
  conta(ctx.bd, 'velha', { criadoEm: new Date(AGORA - 9 * DIA) });
  assert.equal((await ctx.servico.estado('nova')).podeUsarCodigo, true);
  assert.equal((await ctx.servico.estado('velha')).podeUsarCodigo, false);
});

test('resumoPublico (link): 1.º nome só se o perfil for público; código inválido não devolve nada', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  const codigo = await ctx.servico.obterOuCriarCodigo('ana');
  assert.deepEqual(await ctx.servico.resumoPublico(`deeko-${codigo}`), { codigo, convidante: 'Ana', pontosConvidado: 50 });
  ctx.bd.escrever('perfisPublicos/ana', { ...ctx.bd.ler('perfisPublicos/ana'), perfilPublico: false });
  assert.equal((await ctx.servico.resumoPublico(codigo)).convidante, null);
  ctx.bd.escrever('perfisPublicos/ana', { ...ctx.bd.ler('perfisPublicos/ana'), perfilPublico: true, suspenso: true });
  assert.equal(await ctx.servico.resumoPublico(codigo), null);
  assert.equal(await ctx.servico.resumoPublico('lixo'), null);
  assert.equal(await ctx.servico.resumoPublico('ZZZZZZ'), null);
});

test('listar e resumoAdmin (back-office)', async () => {
  const ctx = montar();
  await convidar(ctx);
  const l = await ctx.servico.listar({ estado: 'PENDENTE' });
  assert.equal(l.indicacoes.length, 1);
  assert.equal(l.indicacoes[0].convidadoId, 'rui');
  assert.equal((await ctx.servico.listar({ estado: 'REVISAO' })).indicacoes.length, 0);
  assert.equal((await uma(() => ctx.servico.listar({ estado: 'XX' }))).code, 'invalid-argument');
  const r = await ctx.servico.resumoAdmin();
  assert.equal(r.contagens.PENDENTE, 1);
  assert.equal(r.config.pontosConvidante, 100);
});

// ----------------------------------------------------------------------------- conta eliminada
test('eliminar conta: o código sai, a indicação de quem entrou sai, e as de quem convidou fecham-se', async () => {
  const ctx = montar();
  const codigo = await convidar(ctx);
  conta(ctx.bd, 'eva');
  await ctx.servico.aplicarCodigo('eva', codigo);
  ctx.avancar(3600e3);
  await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'));
  await ctx.servico.apagarDadosDoUtilizador('ana');
  assert.equal(ctx.bd.ler(`convites/${codigo}`), undefined);
  assert.equal(ctx.bd.ler('indicacoes/rui').estado, 'RECOMPENSADA', 'o histórico pago mantém-se, sem o nome');
  assert.equal(ctx.bd.ler('indicacoes/rui').convidanteNome, null);
  assert.deepEqual([ctx.bd.ler('indicacoes/eva').estado, ctx.bd.ler('indicacoes/eva').motivo], ['RECUSADA', 'CONVIDANTE_REMOVIDO']);
  await ctx.servico.apagarDadosDoUtilizador('rui');
  assert.equal(ctx.bd.ler('indicacoes/rui'), undefined);
});

// --------------------------------------------------------------------------------- handlers
function handlers(ctx, { papeis = { admin: true } } = {}) {
  const chamadas = [];
  const h = criarHandlersConvites({
    servico: ctx.servico,
    autorizar: async (r, accao) => {
      chamadas.push(accao);
      if (!podeFazer(papeis, accao)) { const e = new Error('Sem permissão'); e.code = 'permission-denied'; throw e; }
      return { uid: 'staff1', papeis };
    },
    auditar: async (b, efeito) => { chamadas.push(`auditar:${b.accao}`); return efeito(); },
    log,
  });
  return { h, chamadas };
}

test('handlers: chamadas do utilizador exigem sessão', async () => {
  const ctx = montar();
  conta(ctx.bd, 'ana');
  const { h } = handlers(ctx);
  assert.equal((await uma(() => h.obterConvite({ data: {} }))).code, 'unauthenticated');
  assert.equal((await uma(() => h.aplicarCodigoConvite({ data: { codigo: 'x' } }))).code, 'unauthenticated');
  assert.match((await h.obterConvite({ auth: { uid: 'ana' }, data: {} })).codigo, /^[A-Z0-9]{6}$/);
});

test('handlers: moderador decide indicações mas não mexe na configuração; tudo auditado', async () => {
  assert.equal(podeFazer({ moderador: true }, 'convites'), true);
  assert.equal(podeFazer({ moderador: true }, 'convitesConfig'), false);
  assert.equal(podeFazer({ parceiros: true }, 'convites'), false);
  const ctx = montar();
  await convidar(ctx);
  const { h, chamadas } = handlers(ctx, { papeis: { moderador: true } });
  assert.equal((await uma(() => h.adminDefinirConfigConvites({ data: { ...M.CONFIG_OMISSAO, motivo: 'Campanha de Natal' } }))).code, 'permission-denied');
  assert.equal((await uma(() => h.adminDecidirIndicacao({ data: { convidadoId: 'rui', decisao: 'RECUSAR' } }))).code, 'invalid-argument', 'o motivo é obrigatório');
  await h.adminDecidirIndicacao({ data: { convidadoId: 'rui', decisao: 'RECUSAR', motivo: 'Conta falsa confirmada' } });
  assert.ok(chamadas.includes('auditar:CONVITE_DECIDIR'));
  const adm = handlers(ctx);
  const r = await adm.h.adminDefinirConfigConvites({ data: { ...M.CONFIG_OMISSAO, pontosConvidante: 150, motivo: 'Campanha de Natal' } });
  assert.equal(r.resultado, 'GUARDADA');
  assert.ok(adm.chamadas.includes('auditar:CONVITES_CONFIGURAR'));
});

test('handlers: o gatilho só actua quando a actividade PASSA a válida', async () => {
  const ctx = montar();
  await convidar(ctx);
  ctx.avancar(3600e3);
  const id = actividade(ctx, 'rui', { estado: 'PENDENTE' });
  const { h } = handlers(ctx);
  const ev = (antes, depois) => ({ params: { id }, data: { before: { data: () => antes }, after: { data: () => depois } } });
  const a = ctx.bd.ler(`actividades/${id}`);
  assert.equal(await h.aoActualizarActividade(ev({ ...a, estadoValidacao: 'PENDENTE' }, { ...a, estadoValidacao: 'PENDENTE' })), null);
  assert.equal(await h.aoActualizarActividade(ev({ ...a, estadoValidacao: 'VALIDA' }, { ...a, estadoValidacao: 'VALIDA' })), null, 'já era válida');
  assert.equal(await h.aoActualizarActividade(ev({ ...a, estadoValidacao: 'PENDENTE' }, { ...a, estadoValidacao: 'SINALIZADA' })), null);
  ctx.bd.escrever(`actividades/${id}`, { ...a, estadoValidacao: 'VALIDA' });
  const r = await h.aoActualizarActividade(ev({ ...a, estadoValidacao: 'PENDENTE' }, { ...a, estadoValidacao: 'VALIDA' }));
  assert.equal(r.resultado, 'RECOMPENSADA');
});

// ------------------------------------------------------------------------------ notificações
test('notificações: avisa os dois quando passa a RECOMPENSADA, uma vez', async () => {
  const ctx = montar();
  await convidar(ctx);
  const envios = [];
  const messaging = { sendEachForMulticast: async m => { envios.push(m); return { responses: m.tokens.map(() => ({ success: true })), successCount: m.tokens.length, failureCount: 0 }; } };
  const notificacoes = criarServicoNotificacoes({ db: ctx.bd, messaging, agora: ctx.agora, log });
  const gatilhos = criarGatilhos({ db: ctx.bd, notificacoes, haBloqueio: async () => false, log });
  ctx.avancar(3600e3);
  await ctx.servico.processarActividade('rui', actividade(ctx, 'rui'));
  const depois = ctx.bd.ler('indicacoes/rui');
  const antes = { ...depois, estado: 'PENDENTE' };
  const ev = { params: { id: 'rui' }, data: { before: { data: () => antes }, after: { data: () => depois } } };
  assert.equal((await gatilhos.aoActualizarIndicacao({ params: { id: 'rui' }, data: { before: { data: () => depois }, after: { data: () => depois } } })).resultado, 'IGNORADO');
  await gatilhos.aoActualizarIndicacao(ev);
  await gatilhos.aoActualizarIndicacao(ev); // repetido
  const ana = ctx.bd.listar('utilizadores/ana/notificacoes');
  const rui = ctx.bd.listar('utilizadores/rui/notificacoes');
  assert.deepEqual([ana.length, rui.length], [1, 1], 'a chave é o convidado: o repetido não duplica');
  assert.equal(ana[0].tipo, 'CONVITE_RECOMPENSADO');
  assert.match(ana[0].mensagem, /Rui fez a primeira actividade e ganhaste 100 pontos/);
  assert.equal(rui[0].tipo, 'CONVITE_BONUS');
  assert.equal(ana[0].ecra, 'CONVIDAR_AMIGOS');
  assert.ok(C.TIPOS.includes('CONVITE_BONUS'));
});
