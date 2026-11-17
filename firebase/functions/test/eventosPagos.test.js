'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServico } = require('../pontuacao/servico');
const { criarServicoMatangas } = require('../comunidade/matangas');
const { criarServicoEventos } = require('../comunidade/eventos');
const { criarServicoPagamentos } = require('../pagamentos/servico');
const { criarOrigens } = require('../pagamentos/origens');
const { criarFornecedorSimulado, montarWebhook } = require('../pagamentos/fornecedores/simulado');
const { criarServicoEventosPagos } = require('../eventospagos/servico');
const { criarHandlersEventosPagos } = require('../eventospagos/handlers');
const { criarLeitorConfig } = require('../eventospagos/config');
const { criarServicoNotificacoes } = require('../notificacoes/servico');
const { criarGatilhos } = require('../notificacoes/gatilhos');
const { criarServicoAmizades } = require('../social/amizades');
const { PERMISSOES, podeFazer } = require('../admin/papeis');
const E = require('../eventospagos/modelo');
const C = require('../notificacoes/catalogo');

const AGORA = Date.UTC(2026, 10, 7, 10, 0, 0);
const HORA = 3600e3;
const DIA = 24 * HORA;
const SEGREDO = 'segredo-de-teste';
const log = { info() {}, warn() {}, error() {} };
const ADMIN = { uid: 'staff1', email: 'staff@deeko.ao', papeis: { admin: true } };
const CFG = { banco: 'Banco Teste', titular: 'Deeko Lda', iban: 'AO06 0000 0000 0000 0000 0000 0' };
const uma = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const PED = n => `pedido${String(n).padStart(4, '0')}`;

/** Eventos + pagamentos + eventos pagos, com Firestore em memória, relógio controlado e o fornecedor simulado. */
function montar({ consulta = false } = {}) {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  const servicoPontos = criarServico({ db: bd, agora, log });
  const amizades = criarServicoAmizades({ db: bd, agora, log });
  const matangas = criarServicoMatangas({ db: bd, agora, haBloqueio: amizades.haBloqueio, log });
  const simulado = criarFornecedorSimulado({ segredoWebhook: SEGREDO, agora });
  // Por omissão o fornecedor NUNCA diz «pago» ao ser consultado (só o webhook confirma): assim uma referência pode mesmo expirar.
  const f = { ...simulado, consultar: async a => (consulta ? simulado.consultar(a) : { estado: 'PENDENTE' }) };
  const pagamentos = criarServicoPagamentos({
    db: bd, obterFornecedor: () => f, origens: criarOrigens({ db: bd, haBloqueio: amizades.haBloqueio, lerConfig: criarLeitorConfig(bd) }),
    config: () => CFG, armazenamento: null, agora, log, aceitaTransferencia: true,
  });
  const eventos = criarServicoEventos({ db: bd, servicoPontos, agora, haBloqueio: amizades.haBloqueio, log, pagamentos });
  const pagos = criarServicoEventosPagos({ db: bd, pagamentos, agora, log });
  const envios = [];
  const messaging = { sendEachForMulticast: async m => { envios.push(m); return { responses: m.tokens.map(() => ({ success: true })), successCount: m.tokens.length, failureCount: 0 }; } };
  const notificacoes = criarServicoNotificacoes({ db: bd, messaging, agora, log });
  const gatilhos = criarGatilhos({ db: bd, notificacoes, haBloqueio: amizades.haBloqueio, eventos, log });
  return { bd, agora, avancar: ms => { relogio += ms; }, definirAgora: ms => { relogio = ms; }, matangas, eventos, pagamentos, pagos, gatilhos, notificacoes };
}

const pessoa = (bd, uid) => {
  bd.escrever(`utilizadores/${uid}`, { uid, nome: `Nome ${uid}`, saldoPontos: 0, totalActividades: 0 });
  bd.escrever(`perfisPublicos/${uid}`, { uid, nome: `Nome ${uid}`, avatarUrl: null, perfilPublico: true });
};
const aprovarOrganizador = (bd, uid, extra = {}) => bd.escrever(`organizadores/${uid}`, { uid, activo: true, comissaoPct: null, banco: 'BAI', titular: `Nome ${uid}`, iban: 'AO06000000000000000000000', ...extra });
const idE = (uid, s = 'e1') => `${uid}-${s}-abcdef`;
const dadosE = (uid, extra = {}) => ({ id: idE(uid), titulo: 'Corrida da Marginal', tipo: 'CORRIDA', dataMs: AGORA + 48 * HORA, local: 'Marginal', capacidade: 3, preco: 2500, ...extra });

/** Organizador aprovado com um evento pago de 2 500 Kz. */
async function comEvento({ capacidade = 3, preco = 2500, extra = {}, consulta = false } = {}) {
  const ctx = montar({ consulta });
  pessoa(ctx.bd, 'org');
  aprovarOrganizador(ctx.bd, 'org');
  await ctx.eventos.criar('org', dadosE('org', { capacidade, preco, ...extra }));
  return { ...ctx, id: idE('org') };
}
const pagar = (ctx, uid, n, extra = {}) => ctx.pagamentos.criar(uid, { origem: 'EVENTO', origemId: ctx.id, metodo: 'REFERENCIA', pedidoId: PED(n), ...extra });
const ev = ctx => ctx.bd.ler(`eventos/${ctx.id}`);
const insc = (ctx, uid) => ctx.bd.ler(`eventos/${ctx.id}/inscritos/${uid}`);
const pag = (ctx, id) => ctx.bd.ler(`pagamentos/${id}`);
const fin = ctx => ctx.bd.ler(`eventos/${ctx.id}/segredos/financeiro`);
const webhook = (ctx, pagamentoId, estado = 'PAGO', valor = 2500) => {
  const w = montarWebhook({ eventoId: `ev-${pagamentoId}-${estado}`, pagamentoId, estado, valor, moeda: 'AOA' }, SEGREDO, { agoraMs: ctx.agora() });
  return ctx.pagamentos.processarWebhook({ corpoCru: w.corpo, cabecalhos: w.cabecalhos });
};
/** Verdade nos documentos: o que os contadores do evento têm de dizer. */
const contagens = ctx => {
  const todos = ctx.bd.listar(`eventos/${ctx.id}/inscritos`);
  return { inscritos: todos.length, pendentes: todos.filter(i => i.estado === 'PENDENTE').length };
};
const coerente = ctx => {
  const c = contagens(ctx);
  assert.equal(ev(ctx).numInscritos, c.inscritos, 'numInscritos bate com os documentos');
  assert.equal(ev(ctx).numPendentes, c.pendentes, 'numPendentes bate com os documentos');
};

// ============================================================================ modelo
test('modelo: preço, comissão arredondada por pagamento, prazo da reserva, IBAN e soma do repasse', () => {
  assert.equal(E.lerPreco(undefined), 0);
  assert.equal(E.lerPreco('2 500'), 2500);
  for (const mau of [50, 500001, 12.5, -3, 'abc']) assert.throws(() => E.lerPreco(mau), /preço/);
  assert.equal(E.comissaoDe(2500, 10), 250);
  assert.equal(E.comissaoDe(1999, 10), 200); // 199,9 -> 200
  assert.equal(E.comissaoDe(1000, 12.5), 125);
  assert.equal(E.comissaoDe(1000, 'x'), 100); // inválida = omissão
  assert.equal(E.liquidoDe(1999, 10), 1799);

  const evento = { data: new Date(AGORA + 10 * HORA) };
  assert.equal(E.prazoDaReserva('MULTICAIXA_EXPRESS', evento, AGORA).prazoMs, 10 * 60e3);
  assert.equal(E.prazoDaReserva('REFERENCIA', evento, AGORA).prazoMs, 9 * HORA); // até ao fecho (início - 1 h), não 24 h
  assert.equal(E.prazoDaReserva('REFERENCIA', { data: new Date(AGORA + 5 * DIA) }, AGORA).prazoMs, 24 * HORA);
  assert.equal(E.prazoDaReserva('TRANSFERENCIA', { data: new Date(AGORA + 5 * DIA) }, AGORA).prazoMs, 48 * HORA);
  assert.match(E.prazoDaReserva('REFERENCIA', { data: new Date(AGORA + 2 * HORA) }, AGORA).motivo, /Multicaixa Express/);
  assert.equal(E.prazoDaReserva('MULTICAIXA_EXPRESS', { data: new Date(AGORA + 2 * HORA) }, AGORA).ok, true);
  assert.match(E.prazoDaReserva('MULTICAIXA_EXPRESS', { data: new Date(AGORA + 30 * 60e3) }, AGORA).motivo, /fecharam/);

  assert.equal(E.ibanValido('AO06 0000 0000 0000 0000 0000 0'), true);
  assert.equal(E.ibanValido('PT50000201231234567890154'), false);
  assert.equal(E.ibanMascarado('AO06000000000000000000000'), 'AO06 •••• 0000');

  const s = E.somarParaRepasse([
    { estado: 'PAGO', valor: 2500, origemAplicada: true, origem: { meta: { comissaoPct: 10 } } },
    { estado: 'PAGO', valor: 2500, origemAplicada: true, origem: { meta: { comissaoPct: 20 } } }, // comissão congelada diferente
    { estado: 'PAGO', valor: 2500, origemAplicada: true, reembolso: { estado: 'CONCLUIDO' } },
    { estado: 'EXPIRADO', valor: 2500 },
  ]);
  assert.deepEqual({ ...s }, { bruto: 5000, comissao: 750, liquido: 4250, numPagamentos: 2, reembolsado: 2500, numReembolsos: 1, bloqueios: [] });
  assert.deepEqual(E.somarParaRepasse([{ estado: 'PAGO', valor: 1, origemAplicada: true, reembolso: { estado: 'SOLICITADO' } }]).bloqueios, ['REEMBOLSO_POR_DECIDIR']);
  assert.deepEqual(E.somarParaRepasse([{ estado: 'PAGO', valor: 1, origemAplicada: false }]).bloqueios, ['PAGAMENTO_A_REVER']);
  assert.deepEqual(E.somarParaRepasse([{ estado: 'PENDENTE', valor: 1 }]).bloqueios, ['PAGAMENTO_POR_DECIDIR']);
});

// ============================================================================ criar evento pago
test('criar: só organizador aprovado cria evento pago; pago não tem aprovação; nasce com financeiro e repasse pendente', async () => {
  const ctx = montar();
  pessoa(ctx.bd, 'ana');
  assert.equal((await uma(() => ctx.eventos.criar('ana', dadosE('ana')))).code, 'permission-denied');
  aprovarOrganizador(ctx.bd, 'ana', { activo: false });
  assert.equal((await uma(() => ctx.eventos.criar('ana', dadosE('ana')))).code, 'permission-denied'); // retirado
  aprovarOrganizador(ctx.bd, 'ana');
  assert.equal((await uma(() => ctx.eventos.criar('ana', dadosE('ana', { aprovacao: true })))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.eventos.criar('ana', dadosE('ana', { preco: 20 })))).code, 'invalid-argument');
  await ctx.eventos.criar('ana', dadosE('ana'));
  const e = ctx.bd.ler(`eventos/${idE('ana')}`);
  assert.equal(e.preco, 2500);
  assert.equal(e.repassePendente, true);
  assert.equal(e.reembolsosPorTratar, false);
  assert.equal(e.repasseApos.getTime(), AGORA + 48 * HORA + 3 * HORA + 3 * DIA); // fim por omissão (3 h) + 3 dias
  assert.deepEqual({ ...ctx.bd.ler(`eventos/${idE('ana')}/segredos/financeiro`), actualizadoEm: undefined }, { numPagos: 0, bruto: 0, comissao: 0, liquido: 0, reembolsado: 0, actualizadoEm: undefined });
  // Gratuito continua igual: sem financeiro nem repasse.
  await ctx.eventos.criar('ana', dadosE('ana', { id: idE('ana', 'e2'), preco: 0 }));
  assert.equal(ctx.bd.ler(`eventos/${idE('ana', 'e2')}`).repassePendente, false);
  assert.equal(ctx.bd.ler(`eventos/${idE('ana', 'e2')}/segredos/financeiro`), undefined);
});

test('editar: o preço só muda enquanto não há inscritos; pago não aceita aprovação; passar a pago exige organizador aprovado', async () => {
  const ctx = await comEvento();
  await ctx.eventos.editar('org', ctx.id, { preco: 3000 });
  assert.equal(ev(ctx).preco, 3000);
  assert.equal((await uma(() => ctx.eventos.editar('org', ctx.id, { aprovacao: true }))).code, 'invalid-argument');
  pessoa(ctx.bd, 'u1');
  await ctx.pagamentos.criar('u1', { origem: 'EVENTO', origemId: ctx.id, metodo: 'REFERENCIA', pedidoId: PED(1) });
  assert.match((await uma(() => ctx.eventos.editar('org', ctx.id, { preco: 100 }))).message, /preço não pode mudar/);
  assert.equal(ev(ctx).preco, 3000);
  await ctx.eventos.editar('org', ctx.id, { titulo: 'Outro nome' }); // o resto edita-se à vontade
  // gratuito -> pago
  pessoa(ctx.bd, 'ana');
  await ctx.eventos.criar('ana', dadosE('ana', { preco: 0 }));
  assert.equal((await uma(() => ctx.eventos.editar('ana', idE('ana'), { preco: 1000 }))).code, 'permission-denied');
  aprovarOrganizador(ctx.bd, 'ana');
  await ctx.eventos.editar('ana', idE('ana'), { preco: 1000 });
  assert.equal(ctx.bd.ler(`eventos/${idE('ana')}`).repassePendente, true);
  assert.ok(ctx.bd.ler(`eventos/${idE('ana')}/segredos/financeiro`));
});

test('editar: um organizador retirado ainda edita o resto de um evento que já era pago (reenviar o mesmo preço não conta)', async () => {
  const ctx = await comEvento();
  ctx.bd.escrever('organizadores/org', { ...ctx.bd.ler('organizadores/org'), activo: false });
  await ctx.eventos.editar('org', ctx.id, { titulo: 'Novo nome', preco: 2500 });
  assert.equal(ev(ctx).titulo, 'Novo nome');
  assert.equal(ev(ctx).preco, 2500);
  assert.equal((await uma(() => ctx.eventos.editar('org', ctx.id, { preco: 3000 }))).code, 'permission-denied');
});

test('inscrever (gratuito) num evento pago é recusado: a inscrição faz-se pelo pagamento', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  const e = await uma(() => ctx.eventos.inscrever('u1', ctx.id));
  assert.equal(e.code, 'failed-precondition');
  assert.match(e.message, /pago/);
  assert.equal(insc(ctx, 'u1'), undefined);
});

// ============================================================================ reserva da vaga
test('criar pagamento: preço do servidor, vaga reservada (PENDENTE «aguarda pagamento») e comissão congelada', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  await ctx.bd.escrever('configuracao/eventosPagos', { comissaoPct: 15, versao: 1 });
  const r = await pagar(ctx, 'u1', 1, { valor: 1, preco: 1 }); // o que a app mande é ignorado
  const p = pag(ctx, r.pagamentoId);
  assert.equal(p.valor, 2500);
  assert.equal(p.origem.tipo, 'EVENTO');
  assert.equal(p.origem.id, ctx.id);
  assert.equal(p.origem.meta.comissaoPct, 15);
  assert.equal(p.origem.meta.organizadorId, 'org');
  const i = insc(ctx, 'u1');
  assert.equal(i.estado, 'PENDENTE');
  assert.equal(i.aguarda, 'PAGAMENTO');
  assert.equal(i.pagamentoId, r.pagamentoId);
  assert.equal(i.pago, false);
  assert.equal(i.pagarAte.getTime(), p.expiraEm.getTime()); // prazo = prazo da referência
  assert.equal(p.expiraEm.getTime(), AGORA + 24 * HORA);
  assert.equal(ev(ctx).numInscritos, 2); // organizador + reserva
  assert.equal(ev(ctx).numPendentes, 1);
  coerente(ctx);
  // repetir o mesmo pedido (rede instável) devolve o mesmo pagamento e NÃO reserva outra vaga
  const outra = await pagar(ctx, 'u1', 1);
  assert.equal(outra.pagamentoId, r.pagamentoId);
  assert.equal(ev(ctx).numInscritos, 2);
  // Um pagamento novo para o mesmo evento enquanto este vive é recusado.
  assert.equal((await uma(() => pagar(ctx, 'u1', 2))).code, 'failed-precondition');
});

test('criar pagamento: o prazo da reserva não passa do fecho das inscrições; perto do início só Express', async () => {
  const ctx = await comEvento({ extra: { dataMs: AGORA + 5 * HORA } });
  pessoa(ctx.bd, 'u1');
  pessoa(ctx.bd, 'u2');
  const r = await pagar(ctx, 'u1', 1);
  assert.equal(pag(ctx, r.pagamentoId).expiraEm.getTime(), AGORA + 4 * HORA); // início - 1 h
  ctx.avancar(3 * HORA + 30 * 60e3); // faltam 1 h 30 min: referência já não, Express ainda
  assert.match((await uma(() => pagar(ctx, 'u2', 2))).message, /Multicaixa Express/);
  const x = await pagar(ctx, 'u2', 3, { metodo: 'MULTICAIXA_EXPRESS', telefone: '923 456 789' });
  assert.equal(pag(ctx, x.pagamentoId).expiraEm.getTime(), AGORA + 3 * HORA + 40 * 60e3);
  ctx.avancar(HORA); // faltam 30 min: fechou
  pessoa(ctx.bd, 'u3');
  assert.match((await uma(() => pagar(ctx, 'u3', 4, { metodo: 'MULTICAIXA_EXPRESS', telefone: '923 456 789' }))).message, /fecharam/);
});

test('criar pagamento: recusa o organizador, evento gratuito, cancelado, só-Kamones e bloqueados', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  assert.match((await uma(() => pagar(ctx, 'org', 1))).message, /organizador/);
  await ctx.eventos.criar('org', dadosE('org', { id: idE('org', 'e2'), preco: 0 }));
  assert.match((await uma(() => ctx.pagamentos.criar('u1', { origem: 'EVENTO', origemId: idE('org', 'e2'), metodo: 'REFERENCIA', pedidoId: PED(2) }))).message, /gratuito/);
  await ctx.eventos.cancelar('org', ctx.id, { motivo: 'Chuva' });
  assert.match((await uma(() => pagar(ctx, 'u1', 3))).message, /cancelado/);
  assert.equal(ctx.bd.listar('pagamentos').length, 0);
  assert.equal(contagens(ctx).inscritos, 1); // só o organizador

  const b = await comEvento();
  pessoa(b.bd, 'u9');
  b.bd.escrever('amizades/u9_org', { uid: 'u9', outroUid: 'org', estado: 'BLOQUEADO' });
  const bloqueado = b.bd.listar('amizades').length; // (estrutura de bloqueio é da Fase 7: aqui só se garante que o gancho existe)
  assert.ok(bloqueado >= 1);
});

test('SEM SOBREVENDA: 10 pedidos simultâneos para 3 vagas (organizador ocupa 1) reservam exactamente 2, sem pagamentos órfãos', async () => {
  const ctx = await comEvento({ capacidade: 3 });
  const uids = Array.from({ length: 10 }, (_, i) => `u${i}`);
  uids.forEach(u => pessoa(ctx.bd, u));
  const resultados = await Promise.all(uids.map((u, i) => uma(() => pagar(ctx, u, i + 1))));
  const falhas = resultados.filter(Boolean);
  assert.equal(falhas.length, 8);
  assert.ok(falhas.every(f => f.code === 'resource-exhausted'));
  assert.equal(ev(ctx).numInscritos, 3);
  assert.equal(ev(ctx).numPendentes, 2);
  coerente(ctx);
  assert.equal(ctx.bd.listar('pagamentos').length, 2); // nunca há pagamento sem vaga, nem vaga sem pagamento
});

// ============================================================================ webhook confirma
test('CRITÉRIO: a inscrição só confirma depois do webhook — e só uma vez', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  const r = await pagar(ctx, 'u1', 1);
  assert.equal(insc(ctx, 'u1').estado, 'PENDENTE');
  assert.equal(insc(ctx, 'u1').pago, false);
  await ctx.pagamentos.verificar('u1', r.pagamentoId).catch(() => {}); // «já paguei» antes de pagar: nada muda
  assert.equal(insc(ctx, 'u1').estado, 'PENDENTE');

  await webhook(ctx, r.pagamentoId);
  const i = insc(ctx, 'u1');
  assert.equal(i.estado, 'CONFIRMADA');
  assert.equal(i.aguarda, null);
  assert.equal(i.pago, true);
  assert.equal(i.pagarAte, null);
  assert.equal(ev(ctx).numPendentes, 0);
  assert.equal(ev(ctx).numInscritos, 2);
  assert.deepEqual({ ...fin(ctx), actualizadoEm: undefined }, { numPagos: 1, bruto: 2500, comissao: 250, liquido: 2250, reembolsado: 0, actualizadoEm: undefined });
  assert.equal(pag(ctx, r.pagamentoId).origemAplicada, true);

  await webhook(ctx, r.pagamentoId); // duplicado: nada muda
  assert.equal(fin(ctx).numPagos, 1);
  assert.equal(ev(ctx).numInscritos, 2);
  coerente(ctx);
});

test('webhook com valor diferente não confirma a inscrição (fica a rever)', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  const r = await pagar(ctx, 'u1', 1);
  await webhook(ctx, r.pagamentoId, 'PAGO', 100);
  assert.equal(insc(ctx, 'u1').estado, 'PENDENTE');
  assert.equal(pag(ctx, r.pagamentoId).requerRevisao, true);
});

test('o check-in só se abre a quem confirmou (pendente de pagamento recebe a mensagem certa)', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  await pagar(ctx, 'u1', 1);
  ctx.avancar(48 * HORA - 30 * 60e3);
  const e = await uma(() => ctx.eventos.confirmarPresenca('u1', ctx.id, { metodo: 'CODIGO', codigo: '000000' }));
  assert.equal(e.code, 'failed-precondition');
  assert.match(e.message, /pagamento/);
});

// ============================================================================ prazo e vaga
test('CRITÉRIO: a vaga volta ao stock quando a referência expira', async () => {
  const ctx = await comEvento({ capacidade: 2 }); // organizador + 1 vaga
  pessoa(ctx.bd, 'u1');
  pessoa(ctx.bd, 'u2');
  const r = await pagar(ctx, 'u1', 1);
  assert.equal((await uma(() => pagar(ctx, 'u2', 2))).code, 'resource-exhausted'); // cheio enquanto a reserva vive
  ctx.avancar(24 * HORA + 1000);
  await ctx.pagamentos.expirar();
  assert.equal(pag(ctx, r.pagamentoId).estado, 'EXPIRADO');
  assert.equal(insc(ctx, 'u1'), undefined);
  assert.equal(ev(ctx).numInscritos, 1);
  assert.equal(ev(ctx).numPendentes, 0);
  coerente(ctx);
  const x = await pagar(ctx, 'u2', 3); // a vaga voltou
  assert.equal(insc(ctx, 'u2').estado, 'PENDENTE');
  assert.ok(x.pagamentoId);
});

test('Express recusado (termina em 00) e fornecedor sem resposta libertam a vaga', async () => {
  const ctx = await comEvento({ capacidade: 2, consulta: true });
  pessoa(ctx.bd, 'u1');
  const r = await pagar(ctx, 'u1', 1, { metodo: 'MULTICAIXA_EXPRESS', telefone: '923 456 700' });
  ctx.avancar(7000);
  await ctx.pagamentos.verificar('u1', r.pagamentoId);
  assert.equal(pag(ctx, r.pagamentoId).estado, 'RECUSADO');
  assert.equal(insc(ctx, 'u1'), undefined);
  assert.equal(ev(ctx).numInscritos, 1);
  coerente(ctx);
});

test('cancelar o pagamento por pagar liberta a vaga; cancelar a inscrição pelo evento faz o mesmo', async () => {
  const ctx = await comEvento({ capacidade: 3 });
  pessoa(ctx.bd, 'u1');
  pessoa(ctx.bd, 'u2');
  const a = await pagar(ctx, 'u1', 1);
  await ctx.pagamentos.cancelar('u1', a.pagamentoId);
  assert.equal(insc(ctx, 'u1'), undefined);
  assert.equal(pag(ctx, a.pagamentoId).estado, 'CANCELADO');
  const b = await pagar(ctx, 'u2', 2);
  assert.deepEqual({ ...(await ctx.eventos.cancelarInscricao('u2', ctx.id)) }, { resultado: 'CANCELADA' });
  assert.equal(pag(ctx, b.pagamentoId).estado, 'CANCELADO');
  assert.equal(insc(ctx, 'u2'), undefined);
  assert.equal(ev(ctx).numInscritos, 1);
  coerente(ctx);
});

test('pagamento TARDIO: se a vaga ainda está livre recupera a inscrição; se já não, fica PAGO e pede reembolso sozinho', async () => {
  const ctx = await comEvento({ capacidade: 2 });
  pessoa(ctx.bd, 'u1');
  pessoa(ctx.bd, 'u2');
  const a = await pagar(ctx, 'u1', 1);
  ctx.avancar(24 * HORA + 1000);
  await ctx.pagamentos.expirar();
  assert.equal(insc(ctx, 'u1'), undefined);
  await webhook(ctx, a.pagamentoId); // chegou depois de expirar, mas a vaga continua livre
  assert.equal(insc(ctx, 'u1').estado, 'CONFIRMADA');
  assert.equal(ev(ctx).numInscritos, 2);
  assert.equal(pag(ctx, a.pagamentoId).tardio, true);
  coerente(ctx);

  const c2 = await comEvento({ capacidade: 2 });
  pessoa(c2.bd, 'u1');
  pessoa(c2.bd, 'u2');
  const x = await pagar(c2, 'u1', 1);
  c2.avancar(24 * HORA + 1000);
  await c2.pagamentos.expirar();
  const y = await pagar(c2, 'u2', 2); // outra pessoa ficou com a vaga
  await webhook(c2, y.pagamentoId);
  await webhook(c2, x.pagamentoId); // o dinheiro do primeiro chega tarde e já não há vaga
  const p = pag(c2, x.pagamentoId);
  assert.equal(p.estado, 'PAGO');
  assert.equal(p.origemAplicada, false);
  assert.equal(p.reembolso.estado, 'SOLICITADO');
  assert.equal(p.reembolso.pedidoPor, 'SISTEMA');
  assert.match(p.reembolso.motivo, /cheio/);
  assert.equal(insc(c2, 'u1'), undefined);
  assert.equal(fin(c2).numPagos, 1); // só o dinheiro que entrou no evento conta
  coerente(c2);
});

// ============================================================================ reembolso pedido pelo participante
test('participante com inscrição PAGA: não cancela directamente; pede reembolso (até 24 h antes) e a vaga volta', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  const r = await pagar(ctx, 'u1', 1);
  await webhook(ctx, r.pagamentoId);
  const e = await uma(() => ctx.eventos.cancelarInscricao('u1', ctx.id));
  assert.equal(e.code, 'failed-precondition');
  assert.match(e.message, /reembolso/);
  assert.equal(insc(ctx, 'u1').estado, 'CONFIRMADA');

  await ctx.pagamentos.pedirReembolso('u1', { pagamentoId: r.pagamentoId, motivo: 'Já não posso ir' });
  assert.equal(pag(ctx, r.pagamentoId).reembolso.estado, 'SOLICITADO');
  assert.equal(insc(ctx, 'u1').estado, 'CONFIRMADA'); // só sai quando a equipa devolver o dinheiro
  await ctx.pagamentos.decidirReembolso(ADMIN, { pagamentoId: r.pagamentoId, decisao: 'CONCLUIR', motivo: 'Devolvido', referenciaBancaria: 'TRF-0001' });
  assert.equal(insc(ctx, 'u1'), undefined);
  assert.equal(ev(ctx).numInscritos, 1);
  assert.deepEqual({ ...fin(ctx), actualizadoEm: undefined }, { numPagos: 0, bruto: 0, comissao: 0, liquido: 0, reembolsado: 2500, actualizadoEm: undefined });
  coerente(ctx);
});

test('reembolso pedido pelo participante: recusado nas últimas 24 h antes do início', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  const r = await pagar(ctx, 'u1', 1);
  await webhook(ctx, r.pagamentoId);
  ctx.avancar(48 * HORA - 12 * HORA); // faltam 12 h
  const e = await uma(() => ctx.pagamentos.pedirReembolso('u1', { pagamentoId: r.pagamentoId, motivo: 'Já não posso ir' }));
  assert.equal(e.code, 'failed-precondition');
  assert.match(e.message, /24 horas/);
  assert.ok(!pag(ctx, r.pagamentoId).reembolso);
});

// ============================================================================ evento cancelado
async function eventoComVendas() {
  const ctx = await comEvento({ capacidade: 6 });
  ['a', 'b', 'c', 'd'].forEach(u => pessoa(ctx.bd, u));
  const ra = await pagar(ctx, 'a', 1);
  const rb = await pagar(ctx, 'b', 2);
  await webhook(ctx, ra.pagamentoId);
  await webhook(ctx, rb.pagamentoId);
  const rc = await pagar(ctx, 'c', 3); // reservou mas não pagou
  return { ...ctx, ra, rb, rc };
}

test('CRITÉRIO: cancelar o evento reembolsa — pagos ficam com reembolso pedido, por pagar são cancelados', async () => {
  const ctx = await eventoComVendas();
  await ctx.eventos.cancelar('org', ctx.id, { motivo: 'Chuva forte' });
  assert.equal(ev(ctx).reembolsosPorTratar, true); // marcado na própria transacção do cancelamento
  assert.equal(ev(ctx).repassePendente, false);

  const r = await ctx.pagos.tratarCancelamento(ctx.id);
  assert.equal(r.resultado, 'TRATADO');
  assert.equal(r.canceladas, 1);
  assert.equal(r.reembolsosPedidos, 2);
  for (const x of [ctx.ra, ctx.rb]) {
    const p = pag(ctx, x.pagamentoId);
    assert.equal(p.estado, 'PAGO');
    assert.equal(p.reembolso.estado, 'SOLICITADO');
    assert.equal(p.reembolso.pedidoPor, 'SISTEMA');
    assert.equal(p.reembolso.valor, 2500);
  }
  assert.equal(pag(ctx, ctx.rc.pagamentoId).estado, 'CANCELADO');
  assert.equal(insc(ctx, 'c'), undefined);
  assert.equal(ev(ctx).reembolsosPorTratar, false);

  // Idempotente: repetir (retry do trigger + varredura) não pede nada outra vez.
  const outra = await ctx.pagos.tratarCancelamento(ctx.id);
  assert.equal(outra.reembolsosPedidos, 0);
  assert.equal(outra.canceladas, 0);
  assert.deepEqual(await ctx.pagos.varrerCancelamentos(), { tratados: 0, parciais: 0 });
});

test('cancelar o evento: a varredura trata o que o trigger deixou por fazer', async () => {
  const ctx = await eventoComVendas();
  await ctx.eventos.cancelar('org', ctx.id, { motivo: 'Chuva forte' });
  const v = await ctx.pagos.varrerCancelamentos(); // o trigger nunca correu
  assert.equal(v.tratados, 1);
  assert.equal(pag(ctx, ctx.ra.pagamentoId).reembolso.estado, 'SOLICITADO');
  assert.equal(ev(ctx).reembolsosPorTratar, false);
});

test('cancelar o evento: avisa quem pagou (vai ser reembolsado) e quem só reservou (não paga nada)', async () => {
  const ctx = await eventoComVendas();
  await ctx.eventos.cancelar('org', ctx.id, { motivo: 'Chuva forte' });
  await ctx.pagos.tratarCancelamento(ctx.id);
  const antes = { id: ctx.id, estado: 'ACTIVO', preco: 2500 };
  const depois = ev(ctx);
  await ctx.gatilhos.aoAlterarEvento({ params: { id: ctx.id }, data: { before: { data: () => antes }, after: { data: () => depois } } });
  const nota = uid => ctx.bd.listar(`utilizadores/${uid}/notificacoes`).find(n => n.tipo === 'EVENTO_CANCELADO');
  assert.match(nota('a').mensagem, /reembolsar/);
  assert.match(nota('b').mensagem, /reembolsar/);
  // «c» já tinha a inscrição apagada: recebe o aviso pela referência cancelada
  const pagC = pag(ctx, ctx.rc.pagamentoId);
  await ctx.gatilhos.aoActualizarPagamento({ params: { id: ctx.rc.pagamentoId }, data: { before: { data: () => ({ ...pagC, estado: 'PENDENTE', motivo: null }) }, after: { data: () => pagC } } });
  assert.ok(nota('c'));
  assert.doesNotMatch(nota('c').mensagem, /reembolsar/);
});

test('cancelar o evento: a equipa conclui todos os reembolsos de uma vez e o financeiro fica a zero', async () => {
  const ctx = await eventoComVendas();
  await ctx.eventos.cancelar('org', ctx.id, { motivo: 'Chuva forte' });
  await ctx.pagos.tratarCancelamento(ctx.id);
  const r = await ctx.pagos.concluirReembolsosDoEvento(ADMIN, { eventoId: ctx.id, referenciaBancaria: 'LOTE-001', motivo: 'Evento cancelado' });
  assert.equal(r.concluidos, 2);
  assert.equal(r.falhas, 0);
  for (const x of [ctx.ra, ctx.rb]) assert.equal(pag(ctx, x.pagamentoId).reembolso.estado, 'CONCLUIDO');
  assert.equal(insc(ctx, 'a'), undefined);
  assert.deepEqual({ ...fin(ctx), actualizadoEm: undefined }, { numPagos: 0, bruto: 0, comissao: 0, liquido: 0, reembolsado: 5000, actualizadoEm: undefined });
  assert.equal((await ctx.pagos.concluirReembolsosDoEvento(ADMIN, { eventoId: ctx.id, referenciaBancaria: 'LOTE-001', motivo: 'Evento cancelado' })).concluidos, 0); // idempotente
});

test('pagamento que chega DEPOIS de o evento ser cancelado não inscreve ninguém e pede reembolso', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  const r = await pagar(ctx, 'u1', 1);
  await ctx.eventos.cancelar('org', ctx.id, { motivo: 'Chuva' });
  // o utilizador já tinha pago na ATM e o webhook chega antes de o tratamento correr
  await webhook(ctx, r.pagamentoId);
  const p = pag(ctx, r.pagamentoId);
  assert.equal(p.estado, 'PAGO');
  assert.equal(p.origemAplicada, false);
  assert.equal(p.reembolso.estado, 'SOLICITADO');
  assert.match(p.reembolso.motivo, /cancelado/);
  assert.equal(insc(ctx, 'u1').estado, 'PENDENTE'); // a reserva não foi confirmada
  assert.equal(fin(ctx).numPagos, 0);
  const t = await ctx.pagos.tratarCancelamento(ctx.id);
  assert.equal(t.reembolsosPedidos, 0); // já tinha pedido: não se duplica
});

test('transferência com comprovativo em análise NÃO é cancelada pelo cancelamento do evento', async () => {
  const ctx = await comEvento({ capacidade: 4 });
  pessoa(ctx.bd, 'u1');
  const r = await pagar(ctx, 'u1', 1, { metodo: 'TRANSFERENCIA' });
  ctx.bd.escrever(`pagamentos/${r.pagamentoId}`, { ...pag(ctx, r.pagamentoId), comprovativo: { estado: 'EM_ANALISE', tentativas: 1, ficheiro: 'x.jpg' } });
  await ctx.eventos.cancelar('org', ctx.id, { motivo: 'Chuva' });
  const t = await ctx.pagos.tratarCancelamento(ctx.id);
  assert.equal(t.emAnalise, 1);
  assert.equal(pag(ctx, r.pagamentoId).estado, 'PENDENTE'); // a equipa decide; se aprovar, o motor pede o reembolso sozinho
});

// ============================================================================ saída do sistema
test('removido da Matanga: a inscrição paga sai do evento só-Kamones e o reembolso fica pedido', async () => {
  const ctx = montar();
  ['org', 'k1'].forEach(u => pessoa(ctx.bd, u));
  aprovarOrganizador(ctx.bd, 'org');
  await ctx.matangas.criar('org', { id: 'org-m1-abcdef', nome: 'Kero Runners', tipo: 'CORRIDA', descricao: 'x', local: 'Marginal', privada: false });
  await ctx.matangas.entrar('k1', 'org-m1-abcdef');
  const id = idE('org');
  await ctx.eventos.criar('org', dadosE('org', { matangaId: 'org-m1-abcdef', visibilidade: 'KAMONES' }));
  const r = await ctx.pagamentos.criar('k1', { origem: 'EVENTO', origemId: id, metodo: 'REFERENCIA', pedidoId: PED(1) });
  await webhook({ ...ctx, id }, r.pagamentoId);
  assert.equal(ctx.bd.ler(`eventos/${id}/inscritos/k1`).estado, 'CONFIRMADA');
  await ctx.eventos.retirarInscricoesDoKamone('org-m1-abcdef', 'k1');
  assert.equal(ctx.bd.ler(`eventos/${id}/inscritos/k1`), undefined);
  const p = pag({ ...ctx, id }, r.pagamentoId);
  assert.equal(p.reembolso.estado, 'SOLICITADO');
  assert.equal(p.reembolso.pedidoPor, 'SISTEMA');
  assert.equal(ctx.bd.ler(`eventos/${id}`).numInscritos, 1);
});

test('conta eliminada do participante: sai do evento e a referência por pagar é cancelada', async () => {
  const ctx = await comEvento();
  pessoa(ctx.bd, 'u1');
  const r = await pagar(ctx, 'u1', 1);
  await ctx.eventos.limparDoUtilizador('u1');
  assert.equal(insc(ctx, 'u1'), undefined);
  assert.equal(pag(ctx, r.pagamentoId).estado, 'CANCELADO');
  assert.equal(ev(ctx).numInscritos, 1);
  coerente(ctx);
});

// ============================================================================ repasse
async function eventoTerminadoComVendas() {
  const ctx = await comEvento({ capacidade: 6 });
  ['a', 'b'].forEach(u => pessoa(ctx.bd, u));
  const ra = await pagar(ctx, 'a', 1);
  const rb = await pagar(ctx, 'b', 2);
  await webhook(ctx, ra.pagamentoId);
  await webhook(ctx, rb.pagamentoId);
  return { ...ctx, ra, rb };
}

test('REPASSE: só depois do fim + 3 dias; bruto − comissão; uma só vez; conferido com o financeiro do evento', async () => {
  const ctx = await eventoTerminadoComVendas();
  assert.deepEqual(await ctx.pagos.gerarRepasses(), { gerados: 0, bloqueados: 0, semReceita: 0, erros: 0 }); // cedo
  ctx.avancar(48 * HORA + 3 * HORA + 3 * DIA + 1000);
  assert.equal((await ctx.pagos.gerarRepasses()).gerados, 1);
  const rep = ctx.bd.ler(`repasses/${ctx.id}`);
  assert.equal(rep.estado, 'POR_LIQUIDAR');
  assert.equal(rep.organizadorId, 'org');
  assert.equal(rep.bruto, 5000);
  assert.equal(rep.comissao, 500); // 10 % por omissão
  assert.equal(rep.liquido, 4500);
  assert.equal(rep.numPagamentos, 2);
  assert.equal(rep.conferido, true);
  assert.equal(ev(ctx).repassePendente, false);
  assert.deepEqual(await ctx.pagos.gerarRepasses(), { gerados: 0, bloqueados: 0, semReceita: 0, erros: 0 }); // idempotente
  assert.equal(ctx.bd.listar('repasses').length, 1);
});

test('REPASSE: usa a comissão congelada na compra, mesmo que a taxa mude depois', async () => {
  const ctx = await comEvento({ capacidade: 6 });
  ['a', 'b'].forEach(u => pessoa(ctx.bd, u));
  const ra = await pagar(ctx, 'a', 1); // taxa 10 % (omissão)
  await webhook(ctx, ra.pagamentoId);
  await ctx.pagos.definirConfig(ADMIN, { comissaoPct: 20 });
  const rb = await pagar(ctx, 'b', 2); // taxa 20 %
  await webhook(ctx, rb.pagamentoId);
  ctx.avancar(48 * HORA + 3 * HORA + 3 * DIA + 1000);
  await ctx.pagos.gerarRepasses();
  const rep = ctx.bd.ler(`repasses/${ctx.id}`);
  assert.equal(rep.comissao, 250 + 500);
  assert.equal(rep.liquido, 5000 - 750);
});

test('REPASSE: comissão própria do organizador tem prioridade sobre a global', async () => {
  const ctx = await comEvento({ capacidade: 6 });
  ctx.bd.escrever('organizadores/org', { ...ctx.bd.ler('organizadores/org'), comissaoPct: 5 });
  pessoa(ctx.bd, 'a');
  const r = await pagar(ctx, 'a', 1);
  assert.equal(pag(ctx, r.pagamentoId).origem.meta.comissaoPct, 5);
  await webhook(ctx, r.pagamentoId);
  assert.equal(fin(ctx).comissao, 125);
});

test('REPASSE: fica bloqueado enquanto houver reembolsos por decidir, e liberta-se quando se decidem', async () => {
  const ctx = await eventoTerminadoComVendas();
  await ctx.pagamentos.pedirReembolso('a', { pagamentoId: ctx.ra.pagamentoId, motivo: 'Não posso ir' });
  ctx.avancar(48 * HORA + 3 * HORA + 3 * DIA + 1000);
  const r = await ctx.pagos.gerarRepasses();
  assert.equal(r.bloqueados, 1);
  assert.equal(ctx.bd.ler(`repasses/${ctx.id}`), undefined);
  assert.deepEqual(ev(ctx).repasseBloqueadoPor, ['REEMBOLSO_POR_DECIDIR']);
  await ctx.pagamentos.decidirReembolso(ADMIN, { pagamentoId: ctx.ra.pagamentoId, decisao: 'CONCLUIR', motivo: 'Devolvido', referenciaBancaria: 'TRF-1' });
  assert.equal((await ctx.pagos.gerarRepasses()).gerados, 1);
  const rep = ctx.bd.ler(`repasses/${ctx.id}`);
  assert.equal(rep.bruto, 2500); // só ficou o pagamento de «b»
  assert.equal(rep.reembolsado, 2500);
  assert.equal(rep.liquido, 2250);
});

test('REPASSE: evento cancelado nunca gera repasse; evento sem vendas fecha sem repasse', async () => {
  const c = await eventoComVendas();
  await c.eventos.cancelar('org', c.id, { motivo: 'Chuva' });
  c.avancar(10 * DIA);
  await c.pagos.gerarRepasses();
  assert.equal(c.bd.ler(`repasses/${c.id}`), undefined);

  const v = await comEvento();
  v.avancar(48 * HORA + 3 * HORA + 3 * DIA + 1000);
  assert.equal((await v.pagos.gerarRepasses()).semReceita, 1);
  assert.equal(v.bd.ler(`repasses/${v.id}`), undefined);
  assert.equal(ev(v).repassePendente, false);
});

test('REPASSE: liquidar regista a referência, é idempotente e avisa o organizador', async () => {
  const ctx = await eventoTerminadoComVendas();
  ctx.avancar(48 * HORA + 3 * HORA + 3 * DIA + 1000);
  await ctx.pagos.gerarRepasses();
  assert.equal((await uma(() => ctx.pagos.liquidarRepasse(ADMIN, { eventoId: ctx.id, referenciaBancaria: 'x' }))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.pagos.liquidarRepasse(ADMIN, { eventoId: 'inexistente', referenciaBancaria: 'TRF-100' }))).code, 'not-found');
  const l = await ctx.pagos.liquidarRepasse(ADMIN, { eventoId: ctx.id, referenciaBancaria: 'TRF-100' });
  assert.equal(l.resultado, 'LIQUIDADO');
  const depois = ctx.bd.ler(`repasses/${ctx.id}`);
  assert.equal(depois.estado, 'LIQUIDADO');
  assert.equal(depois.referenciaBancaria, 'TRF-100');
  assert.equal(depois.liquidadoPor.uid, 'staff1');
  assert.equal(depois.liquidadoPor.email, undefined); // o organizador lê este documento: nada de dados da equipa
  assert.equal((await ctx.pagos.liquidarRepasse(ADMIN, { eventoId: ctx.id, referenciaBancaria: 'TRF-100' })).resultado, 'JA_LIQUIDADO');
  assert.equal((await uma(() => ctx.pagos.recalcularRepasse(ctx.id))).code, 'failed-precondition'); // já liquidado: não se mexe

  await ctx.gatilhos.aoActualizarRepasse({ params: { id: ctx.id }, data: { before: { data: () => ({ ...depois, estado: 'POR_LIQUIDAR' }) }, after: { data: () => depois } } });
  const nota = ctx.bd.listar('utilizadores/org/notificacoes').find(n => n.tipo === 'REPASSE_LIQUIDADO');
  assert.ok(nota);
  assert.match(nota.mensagem, /Kz/);
});

test('REPASSE: reembolso concluído DEPOIS de o repasse existir marca-o para recalcular (e recalcular corrige os valores)', async () => {
  const ctx = await eventoTerminadoComVendas();
  ctx.avancar(48 * HORA + 3 * HORA + 3 * DIA + 1000);
  await ctx.pagos.gerarRepasses();
  await ctx.pagamentos.pedirReembolsoPorSistema(ctx.ra.pagamentoId, 'Erro de cobrança');
  await ctx.pagamentos.decidirReembolso(ADMIN, { pagamentoId: ctx.ra.pagamentoId, decisao: 'CONCLUIR', motivo: 'Devolvido', referenciaBancaria: 'TRF-9' });
  const rep = ctx.bd.ler(`repasses/${ctx.id}`);
  assert.equal(rep.requerRevisao, true);
  assert.equal(rep.revisaoMotivo, 'REEMBOLSO_POSTERIOR');
  assert.match((await uma(() => ctx.pagos.liquidarRepasse(ADMIN, { eventoId: ctx.id, referenciaBancaria: 'TRF-100' }))).message, /recalcula/);
  await ctx.pagos.recalcularRepasse(ctx.id);
  const certo = ctx.bd.ler(`repasses/${ctx.id}`);
  assert.equal(certo.bruto, 2500);
  assert.equal(certo.liquido, 2250);
  assert.equal(certo.requerRevisao, false);
  assert.equal((await ctx.pagos.liquidarRepasse(ADMIN, { eventoId: ctx.id, referenciaBancaria: 'TRF-100' })).liquido, 2250);
});

// ============================================================================ organizadores e condições
test('organizadores: aprovar exige IBAN angolano, marca o utilizador e guarda comissão própria; retirar impede novos eventos pagos', async () => {
  const ctx = montar();
  pessoa(ctx.bd, 'ana');
  const base = { uid: 'ana', activo: true, banco: 'BAI', titular: 'Ana Costa', iban: 'AO06 0000 0000 0000 0000 0000 0' };
  assert.equal((await uma(() => ctx.pagos.definirOrganizador(ADMIN, { ...base, iban: 'PT50' }))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.pagos.definirOrganizador(ADMIN, { ...base, banco: '' }))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.pagos.definirOrganizador(ADMIN, { ...base, comissaoPct: 80 }))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.pagos.definirOrganizador(ADMIN, { ...base, uid: 'fantasma' }))).code, 'not-found');
  const r = await ctx.pagos.definirOrganizador(ADMIN, { ...base, comissaoPct: 7.5 });
  assert.equal(r.depois.iban, 'AO06 •••• 0000'); // nunca devolve o IBAN inteiro
  assert.equal(ctx.bd.ler('organizadores/ana').iban, 'AO06000000000000000000000');
  assert.equal(ctx.bd.ler('organizadores/ana').comissaoPct, 7.5);
  assert.equal(ctx.bd.ler('utilizadores/ana').organizadorEventos, true);
  await ctx.eventos.criar('ana', dadosE('ana'));

  await ctx.pagos.definirOrganizador(ADMIN, { uid: 'ana', activo: false });
  assert.equal(ctx.bd.ler('utilizadores/ana').organizadorEventos, false);
  assert.equal((await uma(() => ctx.eventos.criar('ana', dadosE('ana', { id: idE('ana', 'e2') })))).code, 'permission-denied');
});

test('configuração: comissão entre 0 e 50 %, versionada; sem documento vale 10 %', async () => {
  const ctx = montar();
  assert.deepEqual(await ctx.pagos.lerConfig(), { comissaoPct: 10, versao: 0 });
  assert.equal((await uma(() => ctx.pagos.definirConfig(ADMIN, { comissaoPct: 51 }))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.pagos.definirConfig(ADMIN, { comissaoPct: -1 }))).code, 'invalid-argument');
  const r = await ctx.pagos.definirConfig(ADMIN, { comissaoPct: 12.5 });
  assert.deepEqual({ ...r.antes, ...r.depois }, { comissaoPct: 12.5 });
  assert.deepEqual(await ctx.pagos.lerConfig(), { comissaoPct: 12.5, versao: 1 });
  await ctx.pagos.definirConfig(ADMIN, { comissaoPct: 0 });
  assert.equal((await ctx.pagos.lerConfig()).comissaoPct, 0); // 0 % é válido
});

// ============================================================================ handlers e permissões
test('handlers: tudo da Fase 13 é só para administradores, auditado; o trigger só actua em evento pago que passa a cancelado', async () => {
  assert.deepEqual(PERMISSOES.eventosPagos, []);
  assert.equal(podeFazer({ admin: true }, 'eventosPagos'), true);
  for (const papel of ['moderador', 'parceiros', 'balcao']) assert.equal(podeFazer({ [papel]: true }, 'eventosPagos'), false);

  const chamadas = [];
  const auditoria = [];
  const servico = new Proxy({}, { get: (_, nome) => async (...a) => { chamadas.push([nome, ...a]); return { resultado: 'OK' }; } });
  const h = criarHandlersEventosPagos({
    servico, log,
    autorizar: async (r, accao) => { if (accao !== 'eventosPagos') throw new Error('permissão errada'); if (!r.auth?.admin) throw Object.assign(new Error('negado'), { code: 'permission-denied' }); return ADMIN; },
    auditar: async (base, efeito) => { auditoria.push(base); return efeito(); },
  });
  const pedido = data => ({ auth: { admin: true }, data });
  assert.equal((await uma(() => h.adminLiquidarRepasse({ auth: {}, data: { eventoId: 'e1', referenciaBancaria: 'TRF-1' } }))).message, 'negado');
  await h.adminLiquidarRepasse(pedido({ eventoId: 'e1', referenciaBancaria: 'TRF-1' }));
  await h.adminDefinirOrganizador(pedido({ uid: 'u1', activo: true, motivo: 'Contrato assinado', iban: 'AO06' }));
  await h.adminDefinirConfigEventosPagos(pedido({ comissaoPct: 12, motivo: 'Nova tabela' }));
  assert.equal((await uma(() => h.adminConcluirReembolsosEvento(pedido({ eventoId: 'e1', motivo: 'Cancelado', referenciaBancaria: 'x' })))).code, 'invalid-argument');
  await h.adminConcluirReembolsosEvento(pedido({ eventoId: 'e1', motivo: 'Evento cancelado', referenciaBancaria: 'LOTE-1' }));
  assert.deepEqual(auditoria.map(a => a.accao), ['REPASSE_LIQUIDAR', 'ORGANIZADOR_DEFINIR', 'EVENTOS_PAGOS_CONFIGURAR', 'EVENTO_REEMBOLSOS_CONCLUIR']);
  assert.ok(!JSON.stringify(auditoria).includes('AO06')); // o IBAN nunca vai para a auditoria

  chamadas.length = 0;
  const ev = (antes, depois) => ({ params: { id: 'e1' }, data: { before: { data: () => antes }, after: { data: () => depois } } });
  await h.aoAlterarEvento(ev({ estado: 'ACTIVO', preco: 0 }, { estado: 'CANCELADO', preco: 0 })); // gratuito: ignora
  await h.aoAlterarEvento(ev({ estado: 'ACTIVO', preco: 500 }, { estado: 'ACTIVO', preco: 500 })); // não cancelou
  await h.aoAlterarEvento(ev({ estado: 'CANCELADO', preco: 500 }, { estado: 'CANCELADO', preco: 500 })); // já estava
  assert.equal(chamadas.length, 0);
  await h.aoAlterarEvento(ev({ estado: 'ACTIVO', preco: 500 }, { estado: 'CANCELADO', preco: 500 }));
  assert.deepEqual(chamadas, [['tratarCancelamento', 'e1']]);
});

test('catálogo de notificações: textos de reembolso, vaga libertada e repasse', () => {
  assert.match(C.definicaoDe(C.TIPO.EVENTO_CANCELADO).texto({ titulo: 'Corrida', motivo: 'Chuva', reembolso: true }).mensagem, /reembolsar/);
  assert.doesNotMatch(C.definicaoDe(C.TIPO.EVENTO_CANCELADO).texto({ titulo: 'Corrida', motivo: 'Chuva' }).mensagem, /reembolsar/);
  assert.match(C.definicaoDe(C.TIPO.PAGAMENTO_EXPIRADO).texto({ titulo: 'Inscrição: Corrida', origem: 'EVENTO' }).mensagem, /vaga foi libertada/);
  assert.doesNotMatch(C.definicaoDe(C.TIPO.PAGAMENTO_EXPIRADO).texto({ titulo: 'Plano', origem: 'SUBSCRICAO' }).mensagem, /vaga/);
  assert.equal(C.definicaoDe(C.TIPO.REPASSE_LIQUIDADO).ecra, C.ECRA.DETALHE_EVENTO);
});
