'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarUtilizador, criarActividade, somaDoLivro, livro } = require('./ajudas');
const { criarServico } = require('../pontuacao/servico');
const { criarServicoFezada } = require('../fezada/servico');
const { criarServicoOperadores } = require('../fezada/operadores');
const { criarHandlersFezada } = require('../fezada/handlers');
const { criarResolvedorPatrocinio } = require('../fezada/patrocinio');
const { criarServicoNotificacoes } = require('../notificacoes/servico');
const { criarGatilhos } = require('../notificacoes/gatilhos');
const { criarServicoAdmin } = require('../admin/servico');
const { ESQUEMAS } = require('../admin/esquemas');
const { PAPEL } = require('../admin/papeis');
const C = require('../notificacoes/catalogo');
const M = require('../fezada/modelo');

const AGORA = Date.UTC(2026, 10, 5, 10, 0, 0);
const DIA = 86400e3;
const log = { info() {}, warn() {}, error() {} };
const uma = async fn => { try { await fn(); return null; } catch (e) { return e; } };

function montar() {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  let n = 0;
  const gerarCodigo = () => M.gerarCodigoResgate(() => (n++ * 7 + 3) % M.ALFABETO.length); // determinístico (e algumas colisões iniciais)
  const servicoPontos = criarServico({ db: bd, agora, log });
  const servico = criarServicoFezada({ db: bd, servicoPontos, agora, log });
  bd.escrever('parceiros/p1', { nome: 'Sportive', estado: 'ACTIVO', logo: { cor: '#FF8C00', icone: 'star' }, logoUrl: null });
  bd.escrever('parceiros/p2', { nome: 'Outro', estado: 'ACTIVO' });
  bd.escrever('recompensas/r1', { titulo: 'Desconto 10%', parceiroId: 'p1', pontosNecessarios: 100, estado: 'ACTIVO', stock: 5, condicoes: 'Só em loja', validadeResgateDias: 10 });
  return { bd, servico, servicoPontos, agora, avancar: ms => { relogio += ms; }, definirAgora: ms => { relogio = ms; }, gerarCodigo };
}
const dar = (bd, uid, saldo, extra = {}) => criarUtilizador(bd, uid, { saldoPontos: saldo, ...extra });
/** Dá pontos "de verdade": saldo e livro coerentes (um AJUSTE_ADMIN). */
async function darComLivro(ctx, uid, pontos) {
  criarUtilizador(ctx.bd, uid, { nome: 'Ana Costa Silva' });
  await ctx.servicoPontos.ajustar?.({}); // noop se não existir
  ctx.bd.escrever(`utilizadores/${uid}`, { ...ctx.bd.ler(`utilizadores/${uid}`), saldoPontos: pontos });
  ctx.bd.escrever(`utilizadores/${uid}/transaccoes/mov.AJUSTE_ADMIN.inicial`, { tipo: 'AJUSTE_ADMIN', pontos, saldoApos: pontos, seq: 1, criadoEm: new Date(AGORA) });
  ctx.bd.escrever(`utilizadores/${uid}`, { ...ctx.bd.ler(`utilizadores/${uid}`), seqLivro: 1 });
}
const PED = c => `pedido${String(c).padStart(4, '0')}`;

// -------------------------------------------------------------------------- modelo
test('modelo: códigos legíveis, normalização e validade', () => {
  const c = M.gerarCodigoResgate();
  assert.match(c, /^DEEKO-[A-HJ-KM-NP-Z2-9]{5}-[A-HJ-KM-NP-Z2-9]{5}$/);
  assert.equal(M.normalizarCodigo(c.toLowerCase().replace(/-/g, ' ')), c);
  assert.equal(M.normalizarCodigo(c.slice(6)), c); // sem prefixo
  assert.equal(M.normalizarCodigo('DEEKO-0O1I-LLLLL'), null); // alfabeto sem ambíguos
  assert.equal(M.normalizarCodigo('curto'), null);
  assert.equal(M.normalizarCodigo(null), null);
  assert.equal(new Set(Array.from({ length: 500 }, () => M.gerarCodigoResgate())).size, 500);
  assert.equal(M.validadeDoResgate({ validadeResgateDias: 10 }, 0), 10 * DIA);
  assert.equal(M.validadeDoResgate({}, 0), 30 * DIA);
  assert.equal(M.nomeAbreviado('Ana Costa Silva'), 'Ana S.');
  assert.equal(M.motivoIndisponivel({ estado: 'ACTIVO', stock: 0 }, { estado: 'ACTIVO' }, 0), 'ESGOTADA');
  assert.equal(M.motivoIndisponivel({ estado: 'ACTIVO', stock: null }, { estado: 'INACTIVO' }, 0), 'INDISPONIVEL');
  assert.equal(M.motivoIndisponivel({ estado: 'ACTIVO', validaAte: new Date(5) }, { estado: 'ACTIVO' }, 10), 'TERMINADA');
});

// -------------------------------------------------------------------------- resgatar
test('resgatar: debita o livro, desce o stock, congela custo/título e gera código único', async () => {
  const ctx = montar();
  await darComLivro(ctx, 'ana', 250);
  const r = await ctx.servico.resgatar('ana', 'r1', PED(1));
  assert.equal(r.resultado, 'CRIADO');
  assert.equal(r.saldo, 150);
  assert.equal(r.resgate.estado, 'ACTIVO');
  assert.equal(r.resgate.pontos, 100);
  assert.equal(r.resgate.validoAteMs, AGORA + 10 * DIA);
  assert.equal(ctx.bd.ler('recompensas/r1').stock, 4);
  assert.equal(ctx.bd.ler('recompensas/r1').numResgates, 1);
  assert.equal(ctx.bd.ler('utilizadores/ana').saldoPontos, 150);
  const mov = livro(ctx.bd, 'ana').find(t => t.tipo === 'GASTO_RECOMPENSA');
  assert.equal(mov.pontos, -100);
  assert.equal(mov.saldoApos, 150);
  const doc = ctx.bd.ler(`resgates/${r.resgate.id}`);
  assert.equal(doc.utilizadorId, 'ana');
  assert.equal(doc.utilizadorNome, 'Ana S.');
  assert.equal(doc.parceiro.nome, 'Sportive');
  assert.deepEqual(ctx.bd.ler(`codigosResgate/${doc.codigo}`).resgateId, r.resgate.id);
});

test('resgatar: pedido repetido (rede) devolve o mesmo resgate e NÃO gasta duas vezes', async () => {
  const ctx = montar();
  await darComLivro(ctx, 'ana', 250);
  const a = await ctx.servico.resgatar('ana', 'r1', PED(1));
  const b = await ctx.servico.resgatar('ana', 'r1', PED(1));
  assert.equal(b.resultado, 'JA_RESGATADO');
  assert.equal(b.resgate.codigo, a.resgate.codigo);
  assert.equal(ctx.bd.ler('utilizadores/ana').saldoPontos, 150);
  assert.equal(ctx.bd.ler('recompensas/r1').stock, 4);
  const e = await uma(() => ctx.servico.resgatar('ana', 'r1', PED(1)).then(() => ctx.servico.resgatar('ana', 'outra', PED(1))));
  assert.ok(e); // mesmo pedidoId noutra recompensa: recusado
});

test('CRITÉRIO: dois resgates simultâneos da última unidade -> só um tem sucesso e só esse paga', async () => {
  const ctx = montar();
  ctx.bd.escrever('recompensas/r1', { ...ctx.bd.ler('recompensas/r1'), stock: 1 });
  await darComLivro(ctx, 'ana', 300);
  await darComLivro(ctx, 'bia', 300);
  const res = await Promise.allSettled([ctx.servico.resgatar('ana', 'r1', PED(1)), ctx.servico.resgatar('bia', 'r1', PED(2))]);
  const ok = res.filter(r => r.status === 'fulfilled');
  const falhas = res.filter(r => r.status === 'rejected');
  assert.equal(ok.length, 1);
  assert.equal(falhas.length, 1);
  assert.match(falhas[0].reason.message, /esgotou/i);
  assert.equal(ctx.bd.ler('recompensas/r1').stock, 0);
  const quem = ok[0].value.resgate.id.startsWith('ana') ? ['ana', 'bia'] : ['bia', 'ana'];
  assert.equal(ctx.bd.ler(`utilizadores/${quem[0]}`).saldoPontos, 200);
  assert.equal(ctx.bd.ler(`utilizadores/${quem[1]}`).saldoPontos, 300, 'quem perdeu a corrida não paga nada');
  assert.equal(livro(ctx.bd, quem[1]).filter(t => t.tipo === 'GASTO_RECOMPENSA').length, 0);
});

test('resgatar: muitos pedidos simultâneos para N unidades nunca vendem a mais', async () => {
  const ctx = montar();
  ctx.bd.escrever('recompensas/r1', { ...ctx.bd.ler('recompensas/r1'), stock: 2 });
  const quem = ['u1', 'u2', 'u3', 'u4'];
  for (const u of quem) await darComLivro(ctx, u, 500);
  const res = await Promise.allSettled(quem.map((u, i) => ctx.servico.resgatar(u, 'r1', PED(10 + i))));
  assert.equal(res.filter(r => r.status === 'fulfilled').length, 2);
  assert.equal(ctx.bd.ler('recompensas/r1').stock, 0);
  assert.equal(quem.filter(u => ctx.bd.ler(`utilizadores/${u}`).saldoPontos === 400).length, 2);
});

test('resgatar: recusas (saldo, esgotada, inactiva, terminada, parceiro inactivo, conta desactivada)', async () => {
  const ctx = montar();
  await darComLivro(ctx, 'pobre', 40);
  const base = ctx.bd.ler('recompensas/r1');
  assert.match((await uma(() => ctx.servico.resgatar('pobre', 'r1', PED(1)))).message, /faltam 60/);
  assert.equal(ctx.bd.ler('utilizadores/pobre').saldoPontos, 40);

  await darComLivro(ctx, 'rica', 1000);
  const casos = [
    [{ stock: 0 }, /esgotou/], [{ estado: 'INACTIVO' }, /já não está disponível/], [{ validaAte: new Date(AGORA - 1) }, /prazo/],
  ];
  for (const [alt, re] of casos) {
    ctx.bd.escrever('recompensas/r1', { ...base, ...alt });
    assert.match((await uma(() => ctx.servico.resgatar('rica', 'r1', PED(2)))).message, re);
  }
  ctx.bd.escrever('recompensas/r1', base);
  ctx.bd.escrever('parceiros/p1', { ...ctx.bd.ler('parceiros/p1'), estado: 'INACTIVO' });
  assert.match((await uma(() => ctx.servico.resgatar('rica', 'r1', PED(3)))).message, /já não está disponível/);
  ctx.bd.escrever('parceiros/p1', { ...ctx.bd.ler('parceiros/p1'), estado: 'ACTIVO' });
  ctx.bd.escrever('utilizadores/rica', { ...ctx.bd.ler('utilizadores/rica'), desactivada: true });
  assert.equal((await uma(() => ctx.servico.resgatar('rica', 'r1', PED(4)))).code, 'permission-denied');
  assert.equal((await uma(() => ctx.servico.resgatar('rica', 'inexistente', PED(5)))).code, 'failed-precondition');
  assert.equal((await uma(() => ctx.servico.resgatar('rica', 'r1', 'x'))).code, 'invalid-argument');
  assert.equal(ctx.bd.listar('resgates').length, 0);
});

test('resgatar: stock null = sem limite de unidades', async () => {
  const ctx = montar();
  ctx.bd.escrever('recompensas/r1', { ...ctx.bd.ler('recompensas/r1'), stock: null });
  await darComLivro(ctx, 'ana', 300);
  await ctx.servico.resgatar('ana', 'r1', PED(1));
  assert.equal(ctx.bd.ler('recompensas/r1').stock, null);
  assert.equal(ctx.bd.ler('recompensas/r1').numResgates, 1);
});

test('anti-abuso: máx. resgates por dia, máx. por usar e limite por pessoa', async () => {
  const ctx = montar();
  ctx.bd.escrever('recompensas/r1', { ...ctx.bd.ler('recompensas/r1'), stock: null, pontosNecessarios: 10 });
  await darComLivro(ctx, 'ana', 10000);
  for (let i = 0; i < M.LIMITES.MAX_RESGATES_POR_DIA; i += 1) await ctx.servico.resgatar('ana', 'r1', PED(i));
  const e = await uma(() => ctx.servico.resgatar('ana', 'r1', PED(50)));
  assert.equal(e.code, 'resource-exhausted');
  assert.match(e.message, /por dia/);
  ctx.avancar(DIA); // dia seguinte
  await ctx.servico.resgatar('ana', 'r1', PED(51));

  // por usar: 10 no máximo
  const c2 = montar();
  c2.bd.escrever('recompensas/r1', { ...c2.bd.ler('recompensas/r1'), stock: null, pontosNecessarios: 10 });
  await darComLivro(c2, 'bia', 10000);
  let feitos = 0;
  for (let d = 0; d < 5; d += 1) {
    for (let i = 0; i < M.LIMITES.MAX_RESGATES_POR_DIA && feitos < M.LIMITES.MAX_ACTIVOS; i += 1) { await c2.servico.resgatar('bia', 'r1', PED(100 + feitos)); feitos += 1; }
    c2.avancar(DIA);
  }
  assert.equal(feitos, M.LIMITES.MAX_ACTIVOS);
  assert.match((await uma(() => c2.servico.resgatar('bia', 'r1', PED(300)))).message, /por usar/);

  // limite por pessoa
  const c3 = montar();
  c3.bd.escrever('recompensas/r1', { ...c3.bd.ler('recompensas/r1'), limitePorUtilizador: 1 });
  await darComLivro(c3, 'cat', 1000);
  await c3.servico.resgatar('cat', 'r1', PED(1));
  assert.match((await uma(() => c3.servico.resgatar('cat', 'r1', PED(2)))).message, /uma vez por pessoa/);
});

// -------------------------------------------------------------------------- cancelar / estorno
test('CRITÉRIO: o estorno devolve EXACTAMENTE os pontos, mesmo que o preço mude; stock volta; livro coerente', async () => {
  const ctx = montar();
  await darComLivro(ctx, 'ana', 250);
  const r = await ctx.servico.resgatar('ana', 'r1', PED(1));
  ctx.bd.escrever('recompensas/r1', { ...ctx.bd.ler('recompensas/r1'), pontosNecessarios: 400 }); // preço sobe depois
  const c = await ctx.servico.cancelar(r.resgate.id, { uid: 'ana' });
  assert.equal(c.resultado, 'CANCELADO');
  assert.equal(c.pontosDevolvidos, 100);
  assert.equal(ctx.bd.ler('utilizadores/ana').saldoPontos, 250);
  assert.equal(ctx.bd.ler('recompensas/r1').stock, 5);
  assert.equal(ctx.bd.ler('recompensas/r1').numResgates, 0);
  const l = livro(ctx.bd, 'ana');
  assert.equal(l.at(-1).tipo, 'ESTORNO_RESGATE');
  assert.equal(l.at(-1).pontos, 100);
  assert.equal(somaDoLivro(ctx.bd, 'ana'), 250);
  assert.equal(ctx.bd.ler(`resgates/${r.resgate.id}`).estado, 'CANCELADO');
});

test('cancelar: idempotente (dois toques estornam uma só vez), só o dono, nunca usado/expirado', async () => {
  const ctx = montar();
  await darComLivro(ctx, 'ana', 250);
  const r = await ctx.servico.resgatar('ana', 'r1', PED(1));
  const [x, y] = await Promise.all([ctx.servico.cancelar(r.resgate.id, { uid: 'ana' }), ctx.servico.cancelar(r.resgate.id, { uid: 'ana' })]);
  assert.deepEqual([x.resultado, y.resultado].sort(), ['CANCELADO', 'JA_CANCELADO']);
  assert.equal(ctx.bd.ler('utilizadores/ana').saldoPontos, 250);
  assert.equal(livro(ctx.bd, 'ana').filter(t => t.tipo === 'ESTORNO_RESGATE').length, 1);

  const r2 = await ctx.servico.resgatar('ana', 'r1', PED(2));
  assert.equal((await uma(() => ctx.servico.cancelar(r2.resgate.id, { uid: 'intruso' }))).code, 'not-found');
  ctx.avancar(11 * DIA); // passou a validade (10 dias), o job ainda não correu
  assert.match((await uma(() => ctx.servico.cancelar(r2.resgate.id, { uid: 'ana' }))).message, /expirou/);
  assert.equal(ctx.bd.ler('utilizadores/ana').saldoPontos, 150);
});

test('cancelar: limite diário de cancelamentos; a equipa (ADMIN) não tem esse limite e fica registado quem/porquê', async () => {
  const ctx = montar();
  ctx.bd.escrever('recompensas/r1', { ...ctx.bd.ler('recompensas/r1'), stock: null, pontosNecessarios: 10 });
  await darComLivro(ctx, 'ana', 10000);
  const ids = [];
  for (let i = 0; i < 3; i += 1) ids.push((await ctx.servico.resgatar('ana', 'r1', PED(i))).resgate.id); // dia 0: ficam todos activos
  ctx.avancar(DIA);
  for (let i = 0; i < 3; i += 1) {
    const id = (await ctx.servico.resgatar('ana', 'r1', PED(10 + i))).resgate.id;
    await ctx.servico.cancelar(id, { uid: 'ana' }); // dia 1: 3 cancelamentos = o limite
  }
  // 3 cancelados hoje (limite) -> o utilizador já não cancela mais; a equipa cancela
  const e = await uma(() => ctx.servico.cancelar(ids[0], { uid: 'ana' }));
  assert.equal(e.code, 'resource-exhausted');
  const c = await ctx.servico.cancelar(ids[0], { por: 'ADMIN', motivo: 'Parceiro sem stock' });
  assert.equal(c.resultado, 'CANCELADO');
  const doc = ctx.bd.ler(`resgates/${ids[0]}`);
  assert.equal(doc.canceladoPor, 'ADMIN');
  assert.equal(doc.motivoCancelamento, 'Parceiro sem stock');
});

// -------------------------------------------------------------------------- balcão
const OPER = { uid: 'op1', email: 'op@parc.ao', papeis: { balcao: true } };
async function comOperador(ctx) {
  ctx.bd.escrever('parceiros/p1/operadores/op1', { uid: 'op1', activo: true });
  await darComLivro(ctx, 'ana', 500);
  return ctx.servico.resgatar('ana', 'r1', PED(1));
}

test('CRITÉRIO: um parceiro valida um código real (QR ou digitado), uma só vez', async () => {
  const ctx = montar();
  const r = await comOperador(ctx);
  const lido = await ctx.servico.consultar(r.resgate.codigo.toLowerCase(), OPER);
  assert.equal(lido.resgate.titulo, 'Desconto 10%');
  assert.equal(lido.resgate.utilizadorNome, 'Ana S.');
  assert.equal(lido.resgate.estado, 'ACTIVO');
  const v = await ctx.servico.validar(r.resgate.codigo, OPER, { metodo: 'QR' });
  assert.equal(v.resultado, 'VALIDADO');
  const doc = ctx.bd.ler(`resgates/${r.resgate.id}`);
  assert.equal(doc.estado, 'UTILIZADO');
  assert.equal(doc.validadoPor, 'op1');
  assert.equal(doc.validadoMetodo, 'QR');
  const outra = await ctx.servico.validar(r.resgate.codigo, OPER);
  assert.equal(outra.resultado, 'JA_UTILIZADO');
  assert.ok(outra.resgate.utilizadoEmMs);
  const rec = await ctx.servico.validacoesRecentes(OPER);
  assert.equal(rec.resgates.length, 1);
  // utilizado já não se cancela
  assert.match((await uma(() => ctx.servico.cancelar(r.resgate.id, { uid: 'ana' }))).message, /já foi utilizado/);
});

test('balcão: só o operador DESTE parceiro; admin/parceiros validam qualquer; sem papel não', async () => {
  const ctx = montar();
  const r = await comOperador(ctx);
  ctx.bd.escrever('parceiros/p2/operadores/op2', { uid: 'op2', activo: true });
  const op2 = { uid: 'op2', papeis: { balcao: true } };
  assert.equal((await uma(() => ctx.servico.validar(r.resgate.codigo, op2))).code, 'permission-denied');
  ctx.bd.escrever('parceiros/p1/operadores/op1', { uid: 'op1', activo: false });
  assert.equal((await uma(() => ctx.servico.validar(r.resgate.codigo, OPER))).code, 'permission-denied');
  assert.equal((await uma(() => ctx.servico.validar(r.resgate.codigo, { uid: 'x', papeis: { moderador: true } }))).code, 'permission-denied');
  assert.equal((await ctx.servico.validar(r.resgate.codigo, { uid: 'gestor', papeis: { parceiros: true } })).resultado, 'VALIDADO');
});

test('balcão: cancelado/expirado não valida; códigos errados travam a conta; acertar zera as falhas', async () => {
  const ctx = montar();
  const r = await comOperador(ctx);
  for (let i = 0; i < M.LIMITES.BALCAO_FALHAS_MAX; i += 1) {
    assert.ok(await uma(() => ctx.servico.consultar(`DEEKO-AAAAA-${String(i).padStart(5, 'B')}`, OPER)));
  }
  const bloqueado = await uma(() => ctx.servico.consultar(r.resgate.codigo, OPER));
  assert.equal(bloqueado.code, 'resource-exhausted');
  ctx.avancar(M.LIMITES.BALCAO_JANELA_MS + 1000);
  await ctx.servico.consultar(r.resgate.codigo, OPER);

  await ctx.servico.cancelar(r.resgate.id, { uid: 'ana' });
  assert.match((await uma(() => ctx.servico.validar(r.resgate.codigo, OPER))).message, /cancelado/);

  const r2 = await ctx.servico.resgatar('ana', 'r1', PED(2));
  ctx.avancar(11 * DIA);
  assert.match((await uma(() => ctx.servico.validar(r2.resgate.codigo, OPER))).message, /expirou/);
});

// -------------------------------------------------------------------------- expiração
test('expiração: só ACTIVOS vencidos passam a EXPIRADO; não devolve pontos nem stock; o resto fica', async () => {
  const ctx = montar();
  await darComLivro(ctx, 'ana', 500);
  const a = await ctx.servico.resgatar('ana', 'r1', PED(1));
  const b = await ctx.servico.resgatar('ana', 'r1', PED(2));
  await ctx.servico.cancelar(b.resgate.id, { uid: 'ana' });
  ctx.avancar(5 * DIA);
  const c = await ctx.servico.resgatar('ana', 'r1', PED(3)); // expira mais tarde
  ctx.avancar(6 * DIA); // a: 11 dias (expirou); c: 6 dias (activo)
  const r = await ctx.servico.expirarResgates();
  assert.equal(r.expirados, 1);
  assert.equal(ctx.bd.ler(`resgates/${a.resgate.id}`).estado, 'EXPIRADO');
  assert.ok(ctx.bd.ler(`resgates/${a.resgate.id}`).expiradoEm);
  assert.equal(ctx.bd.ler(`resgates/${b.resgate.id}`).estado, 'CANCELADO');
  assert.equal(ctx.bd.ler(`resgates/${c.resgate.id}`).estado, 'ACTIVO');
  assert.equal(ctx.bd.ler('utilizadores/ana').saldoPontos, 500 - 200);
  assert.equal(ctx.bd.ler('recompensas/r1').stock, 5 - 2);
  assert.equal((await ctx.servico.expirarResgates()).expirados, 0); // idempotente
});

test('conta eliminada: unidades por usar voltam à loja e os resgates desaparecem', async () => {
  const ctx = montar();
  await darComLivro(ctx, 'ana', 500);
  const a = await ctx.servico.resgatar('ana', 'r1', PED(1));
  await ctx.servico.resgatar('ana', 'r1', PED(2));
  const codigo = ctx.bd.ler(`resgates/${a.resgate.id}`).codigo;
  const r = await ctx.servico.apagarDadosDoUtilizador('ana');
  assert.equal(r.apagados, 2);
  assert.equal(ctx.bd.listar('resgates').length, 0);
  assert.equal(ctx.bd.ler(`codigosResgate/${codigo}`), undefined);
  assert.equal(ctx.bd.ler('recompensas/r1').stock, 5);
  assert.equal(ctx.bd.listar('utilizadores/ana/resgatesDia').length, 0);
});

// -------------------------------------------------------------------------- patrocínio
test('patrocínio: resolve por parceiro activo, janela NO INSTANTE DA ACTIVIDADE e tipos; um só bónus', async () => {
  const bd = criarBd();
  const res = criarResolvedorPatrocinio({ db: bd, agora: () => AGORA, log });
  const pat = (nome, extra = {}) => ({ nome, estado: 'ACTIVO', patrocinioActivo: true, patrocinio: { activo: true, inicio: null, fim: null, tiposActividade: null, ...extra } });
  bd.escrever('parceiros/b', pat('Beta', { inicio: new Date(AGORA - DIA), fim: new Date(AGORA + DIA), tiposActividade: ['CORRIDA'] }));
  bd.escrever('parceiros/a', pat('Alfa', { inicio: new Date(AGORA - DIA), fim: new Date(AGORA + DIA) }));
  bd.escrever('parceiros/z', { ...pat('Zeta'), estado: 'INACTIVO' });
  bd.escrever('parceiros/n', { nome: 'Nada', estado: 'ACTIVO', patrocinioActivo: false });
  const dentro = await res.resolverPatrocinio({ actividade: { fimMs: AGORA, tipo: 'CORRIDA' } });
  assert.deepEqual(dentro, { patrocinada: true, parceiroId: 'a', parceiroNome: 'Alfa' }); // ordem alfabética
  assert.equal((await res.resolverPatrocinio({ actividade: { fimMs: AGORA - 2 * DIA, tipo: 'CORRIDA' } })).patrocinada, false);
  assert.equal((await res.resolverPatrocinio({ actividade: { fimMs: AGORA + 2 * DIA, tipo: 'CORRIDA' } })).patrocinada, false);
  bd.escrever('parceiros/a', { ...bd.ler('parceiros/a'), estado: 'INACTIVO' });
  res.limparCache();
  assert.equal((await res.resolverPatrocinio({ actividade: { fimMs: AGORA, tipo: 'CAMINHADA' } })).patrocinada, false); // Beta só corrida
  assert.equal((await res.resolverPatrocinio({ actividade: { fimMs: AGORA, tipo: 'CORRIDA' } })).parceiroId, 'b');
});

test('patrocínio ponta-a-ponta: a Function da Fase 4 paga o bónus ×1,5 e regista o parceiro (e o estorno reverte-o)', async () => {
  const bd = criarBd();
  const t0 = Date.UTC(2026, 10, 3, 8, 0, 0);
  let relogio = t0 + 3 * 3600e3;
  bd.escrever('parceiros/a', { nome: 'Alfa', estado: 'ACTIVO', patrocinioActivo: true, patrocinio: { activo: true, inicio: null, fim: null, tiposActividade: null } });
  const patro = criarResolvedorPatrocinio({ db: bd, agora: () => relogio, log });
  const servico = criarServico({ db: bd, agora: () => relogio, resolverPatrocinio: patro.resolverPatrocinio, log });
  criarUtilizador(bd, 'ana');
  const a = criarActividade(bd, 'ana', { inicioMs: t0, criadoMs: t0 + 2400e3 });
  assert.equal((await servico.processarActividade(a.id)).resultado, 'VALIDA');
  const l = livro(bd, 'ana');
  const bonus = l.find(t => t.tipo === 'BONUS_ACTIVIDADE_PATROCINADA');
  assert.ok(bonus && bonus.pontos > 0);
  assert.match(bonus.descricao, /Alfa/);
  const credito = bd.ler(`actividades/${a.id}`).credito;
  assert.equal(credito.patrocinada, true);
  assert.equal(credito.patrocinadoPor, 'a');
  assert.equal(somaDoLivro(bd, 'ana'), bd.ler('utilizadores/ana').saldoPontos);

  // falha ao consultar parceiros: pontos normais intactos, só se perde o bónus
  const bd2 = criarBd();
  const servico2 = criarServico({ db: bd2, agora: () => relogio, resolverPatrocinio: async () => { throw new Error('boom'); }, log });
  criarUtilizador(bd2, 'ana');
  const a2 = criarActividade(bd2, 'ana', { inicioMs: t0, criadoMs: t0 + 2400e3 });
  assert.equal((await servico2.processarActividade(a2.id)).resultado, 'VALIDA');
  assert.ok(!livro(bd2, 'ana').some(t => t.tipo === 'BONUS_ACTIVIDADE_PATROCINADA'));
  assert.ok(bd2.ler('utilizadores/ana').saldoPontos > 0);
});

// -------------------------------------------------------------------------- notificações
function montarNotif(ctx) {
  const envios = [];
  const messaging = { sendEachForMulticast: async m => { envios.push(m); return { responses: m.tokens.map(() => ({ success: true })), successCount: m.tokens.length, failureCount: 0 }; } };
  const notificacoes = criarServicoNotificacoes({ db: ctx.bd, messaging, agora: ctx.agora, log });
  const gatilhos = criarGatilhos({ db: ctx.bd, notificacoes, fezada: ctx.servico, agora: ctx.agora, log });
  return { gatilhos, envios, lista: uid => ctx.bd.listar(`utilizadores/${uid}/notificacoes`) };
}
const evento = (params, antes, depois) => ({ params, data: { before: { data: () => antes }, after: { data: () => depois } } });

test('notificação «novo benefício desbloqueado»: só ao cruzar o custo, só do que se pode resgatar, 1×/dia, respeita notificarBeneficios', async () => {
  const ctx = montar();
  const n = montarNotif(ctx);
  ctx.bd.escrever('recompensas/r2', { titulo: 'Camisola', parceiroId: 'p1', pontosNecessarios: 300, estado: 'ACTIVO', stock: 2 });
  ctx.bd.escrever('recompensas/r3', { titulo: 'Esgotada', parceiroId: 'p1', pontosNecessarios: 120, estado: 'ACTIVO', stock: 0 });
  ctx.bd.escrever('recompensas/r4', { titulo: 'De p2 inactivo', parceiroId: 'p9', pontosNecessarios: 130, estado: 'ACTIVO' });
  dar(ctx.bd, 'ana', 400);
  const u = (a, d) => evento({ uid: 'ana' }, { saldoPontos: a, nome: 'Ana' }, { saldoPontos: d, nome: 'Ana' });

  assert.equal((await n.gatilhos.aoActualizarSaldo(u(200, 150))).resultado, 'IGNORADO'); // desceu
  assert.equal((await n.gatilhos.aoActualizarSaldo(u(50, 60))).resultado, 'SEM_RECOMPENSAS'); // não cruzou nada
  const r = await n.gatilhos.aoActualizarSaldo(u(50, 350));
  assert.equal(r.resultado, 'ENVIADA');
  const lista = n.lista('ana');
  assert.equal(lista.length, 1);
  assert.equal(lista[0].tipo, 'BENEFICIO_DESBLOQUEADO');
  assert.match(lista[0].mensagem, /Camisola/);
  assert.match(lista[0].mensagem, /e mais 1/); // Desconto 10% (100) também passou a caber; r3 esgotada e r4 sem parceiro ficam de fora
  assert.equal(lista[0].ecra, 'DETALHE_RECOMPENSA');
  assert.equal(lista[0].params.recompensaId, 'r2');
  // outra subida no mesmo dia: não repete
  ctx.bd.escrever('recompensas/r5', { titulo: 'Outra', parceiroId: 'p1', pontosNecessarios: 380, estado: 'ACTIVO' });
  await n.gatilhos.aoActualizarSaldo(u(350, 390));
  assert.equal(n.lista('ana').length, 1);
  // preferência desligada
  dar(ctx.bd, 'bia', 0, { preferencias: { notificarBeneficios: false } });
  const rb = await n.gatilhos.aoActualizarSaldo(evento({ uid: 'bia' }, { saldoPontos: 0 }, { saldoPontos: 150, preferencias: { notificarBeneficios: false } }));
  assert.notEqual(rb.resultado, 'ENVIADA');
});

test('notificação de resgate: usado e expirado avisam; cancelado só quando foi a equipa; aviso de expiração 1×', async () => {
  const ctx = montar();
  const n = montarNotif(ctx);
  await darComLivro(ctx, 'ana', 500);
  const a = await ctx.servico.resgatar('ana', 'r1', PED(1));
  const base = ctx.bd.ler(`resgates/${a.resgate.id}`);
  const ev = (antes, depois) => evento({ id: a.resgate.id }, antes, depois);
  await n.gatilhos.aoActualizarResgate(ev(base, { ...base, estado: 'UTILIZADO' }));
  await n.gatilhos.aoActualizarResgate(ev(base, { ...base, estado: 'EXPIRADO' }));
  assert.equal((await n.gatilhos.aoActualizarResgate(ev(base, { ...base, estado: 'CANCELADO', canceladoPor: 'UTILIZADOR' }))).resultado, 'IGNORADO');
  await n.gatilhos.aoActualizarResgate(ev(base, { ...base, estado: 'CANCELADO', canceladoPor: 'ADMIN', motivoCancelamento: 'Parceiro fechou' }));
  const tipos = n.lista('ana').map(x => x.tipo).sort();
  assert.deepEqual(tipos, ['RESGATE_CANCELADO', 'RESGATE_EXPIRADO', 'RESGATE_UTILIZADO']);
  assert.match(n.lista('ana').find(x => x.tipo === 'RESGATE_CANCELADO').mensagem, /100 pontos/);

  ctx.avancar(8 * DIA); // faltam 2 dias
  const av = await n.gatilhos.enviarAvisosExpiracao();
  assert.equal(av.avisados, 1);
  assert.equal((await n.gatilhos.enviarAvisosExpiracao()).resgates, 0); // marcado: não repete
  assert.equal(n.lista('ana').filter(x => x.tipo === 'RESGATE_A_EXPIRAR').length, 1);
});

// -------------------------------------------------------------------------- operadores + handlers
function authFalso(contas) {
  const m = new Map(contas.map(c => [c.uid, { emailVerified: true, disabled: false, customClaims: {}, ...c }]));
  const revogados = [];
  const falha = () => Object.assign(new Error('nao existe'), { code: 'auth/user-not-found' });
  return {
    m, revogados,
    getUser: async uid => { if (!m.has(uid)) throw falha(); return { ...m.get(uid) }; },
    getUserByEmail: async e => { const c = [...m.values()].find(x => x.email === e); if (!c) throw falha(); return { ...c }; },
    setCustomUserClaims: async (uid, claims) => { m.get(uid).customClaims = claims; },
    revokeRefreshTokens: async uid => { revogados.push(uid); },
  };
}

test('operadores: acrescentar dá a claim `balcao`; retirar o último parceiro retira-a; precisa de conta verificada', async () => {
  const ctx = montar();
  const auth = authFalso([{ uid: 'op1', email: 'op@parc.ao' }, { uid: 'sem', email: 'sem@x.ao', emailVerified: false }]);
  const ops = criarServicoOperadores({ db: ctx.bd, auth, agora: ctx.agora });
  const r = await ops.definir({ parceiroId: 'p1', email: 'OP@parc.ao', activo: true });
  assert.equal(r.balcao, true);
  assert.equal(auth.m.get('op1').customClaims.balcao, true);
  await ops.definir({ parceiroId: 'p2', email: 'op@parc.ao', activo: true });
  await ops.definir({ parceiroId: 'p1', email: 'op@parc.ao', activo: false });
  assert.equal(auth.m.get('op1').customClaims.balcao, true, 'ainda é operador do p2');
  await ops.definir({ parceiroId: 'p2', email: 'op@parc.ao', activo: false });
  assert.equal(auth.m.get('op1').customClaims.balcao, undefined);
  assert.ok(auth.revogados.includes('op1'));
  assert.equal((await uma(() => ops.definir({ parceiroId: 'p1', email: 'sem@x.ao', activo: true }))).code, 'failed-precondition');
  assert.equal((await uma(() => ops.definir({ parceiroId: 'p1', email: 'nao@x.ao', activo: true }))).code, 'not-found');
  assert.equal((await uma(() => ops.definir({ parceiroId: 'nao', email: 'op@parc.ao', activo: true }))).code, 'not-found');
  assert.equal((await ops.listar({ parceiroId: 'p1' })).operadores.length, 1);
});

test('handlers: utilizador resgata/cancela; balcão exige papel; cancelamento da equipa é auditado e exige motivo', async () => {
  const ctx = montar();
  await darComLivro(ctx, 'ana', 500);
  const auditorias = [];
  const permitido = { resgates: ['parceiros'], balcao: ['balcao', 'parceiros'], parceiro: ['parceiros'] };
  const autorizar = async (req, accao) => {
    const papeis = req.auth?.token ?? {};
    if (!req.auth || !(permitido[accao] ?? []).some(p => papeis[p])) throw Object.assign(new Error('sem permissão'), { code: 'permission-denied' });
    return { uid: req.auth.uid, email: 'x@y', papeis };
  };
  const h = criarHandlersFezada({
    servico: ctx.servico, operadores: {}, autorizar, log,
    auditar: async (base, efeito) => { auditorias.push(base); return efeito(); },
  });
  const r = await h.resgatarRecompensa({ auth: { uid: 'ana' }, data: { recompensaId: 'r1', pedidoId: PED(1) } });
  assert.equal(r.resultado, 'CRIADO');
  assert.equal((await uma(() => h.resgatarRecompensa({ data: { recompensaId: 'r1', pedidoId: PED(2) } }))).code, 'unauthenticated');
  assert.ok(await uma(() => h.adminValidarResgate({ auth: { uid: 'ana', token: {} }, data: { codigo: r.resgate.codigo } })), 'utilizador comum não valida');
  assert.equal((await uma(() => h.adminCancelarResgate({ auth: { uid: 'g', token: { parceiros: true } }, data: { resgateId: r.resgate.id } }))).code, 'invalid-argument', 'motivo obrigatório');
  const c = await h.adminCancelarResgate({ auth: { uid: 'g', token: { parceiros: true } }, data: { resgateId: r.resgate.id, motivo: 'Erro do parceiro' } });
  assert.equal(c.resultado, 'CANCELADO');
  assert.equal(auditorias[0].accao, 'RESGATE_CANCELAR');
  assert.equal(ctx.bd.ler('utilizadores/ana').saldoPontos, 500);
});

// -------------------------------------------------------------------------- admin: esquemas
test('esquemas: patrocínio do parceiro e novos campos da recompensa', async () => {
  const lerDoc = async () => null;
  const ctx = { agora: AGORA, lerDoc, antes: null };
  const p = await ESQUEMAS.parceiro.normalizar({ nome: 'Sportive', categoria: 'DESPORTO', descricao: '', logoUrl: null, logo: { cor: '#FF8C00', icone: 'star' }, patrocinio: { activo: true, fim: new Date(AGORA + 30 * DIA).toISOString(), tiposActividade: ['CORRIDA', 'CICLISMO', 'CAMINHADA'] } }, ctx).catch(e => e);
  if (p instanceof Error) throw p;
  assert.equal(p.patrocinioActivo, true);
  assert.equal(p.patrocinio.tiposActividade, null, 'todos os tipos = sem restrição');
  const inactivo = await ESQUEMAS.parceiro.normalizar({ nome: 'Sportive', categoria: 'DESPORTO', logo: { cor: '#FF8C00', icone: 'star' }, estado: 'INACTIVO', patrocinio: { activo: true } }, ctx);
  assert.equal(inactivo.patrocinioActivo, false, 'parceiro inactivo nunca patrocina');
  const passado = await uma(() => ESQUEMAS.parceiro.normalizar({ nome: 'Sportive', categoria: 'DESPORTO', logo: { cor: '#FF8C00', icone: 'star' }, patrocinio: { activo: true, fim: new Date(AGORA - DIA).toISOString() } }, ctx));
  assert.equal(passado?.code, 'invalid-argument');
});

test('esquemas: um patrocínio que já acabou não impede editar o parceiro (só um fim NOVO no passado é recusado)', async () => {
  const fimPassado = new Date(AGORA - DIA);
  const antes = { patrocinio: { activo: true, inicio: null, fim: fimPassado, tiposActividade: null } };
  const dados = { nome: 'Sportive', categoria: 'DESPORTO', logo: { cor: '#FF8C00', icone: 'star' }, patrocinio: { activo: true, fim: fimPassado.toISOString() } };
  const ok = await ESQUEMAS.parceiro.normalizar(dados, { agora: AGORA, lerDoc: async () => null, antes });
  assert.equal(ok.patrocinio.activo, true);
  assert.equal((await uma(() => ESQUEMAS.parceiro.normalizar(dados, { agora: AGORA, lerDoc: async () => null, antes: null })))?.code, 'invalid-argument');
});
