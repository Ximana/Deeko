'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServicoPagamentos } = require('../pagamentos/servico');
const { criarOrigens } = require('../pagamentos/origens');
const { criarHandlersPagamentos } = require('../pagamentos/handlers');
const { escolherFornecedor } = require('../pagamentos/fornecedores');
const { criarFornecedorSimulado, montarWebhook, ESPERA } = require('../pagamentos/fornecedores/simulado');
const { criarFornecedorHttp, estadoDoFornecedor } = require('../pagamentos/fornecedores/http');
const { ErroFornecedor } = require('../pagamentos/fornecedores/comum');
const { criarGatilhos } = require('../notificacoes/gatilhos');
const C = require('../notificacoes/catalogo');
const { PERMISSOES, podeFazer } = require('../admin/papeis');
const M = require('../pagamentos/modelo');

const AGORA = Date.UTC(2026, 10, 7, 10, 0, 0);
const SEGREDO = 'segredo-de-teste';
const DIA = 86400e3;
const log = { info() {}, warn() {}, error() {} };
const uma = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const PED = n => `pedido${String(n).padStart(4, '0')}`;
const ADMIN = { uid: 'staff1', email: 'staff@deeko.ao', papeis: { admin: true } };
const CFG = { banco: 'Banco Teste', titular: 'Deeko Lda', iban: 'AO06 0000 0000 0000 0000 0000 0' };

/** Monta o motor com Firestore em memória, relógio controlado e o fornecedor simulado (ou outro). */
function montar({ fornecedor = null, config = CFG, armazenamento = undefined, origensExtra = {} } = {}) {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  const ficheiros = new Map(); // caminho -> { contentType, size }
  const f = fornecedor ?? criarFornecedorSimulado({ segredoWebhook: SEGREDO, agora });
  const servico = criarServicoPagamentos({
    db: bd,
    obterFornecedor: () => (typeof f === 'function' ? f() : f),
    origens: criarOrigens({ db: bd, extra: origensExtra }),
    config: () => config,
    aceitaTransferencia: true,
    armazenamento: armazenamento === undefined ? {
      verificar: async caminho => (ficheiros.has(caminho) ? { existe: true, ...ficheiros.get(caminho) } : { existe: false }),
      urlDownload: async caminho => `https://exemplo.test/${caminho}?token=x`,
      apagarPrefixo: async prefixo => { for (const k of [...ficheiros.keys()]) if (k.startsWith(prefixo)) ficheiros.delete(k); },
    } : armazenamento,
    agora,
    log,
  });
  bd.escrever('planosSubscricao/mensal', { nome: 'Mensal', preco: 1500, duracaoDias: 30, estado: 'ACTIVO', moeda: 'AOA' });
  bd.escrever('planosSubscricao/anual', { nome: 'Anual', preco: 14000, duracaoDias: 365, estado: 'ACTIVO', moeda: 'AOA' });
  bd.escrever('planosSubscricao/velho', { nome: 'Velho', preco: 900, duracaoDias: 30, estado: 'INACTIVO', moeda: 'AOA' });
  return { bd, servico, f, agora, ficheiros, avancar: ms => { relogio += ms; }, definirAgora: ms => { relogio = ms; } };
}
const pedir = (ctx, uid, n, extra = {}) => ctx.servico.criar(uid, { origem: 'SUBSCRICAO', origemId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '923 456 789', pedidoId: PED(n), ...extra });
const lerPag = (ctx, id) => ctx.bd.ler(`pagamentos/${id}`);
const sub = (ctx, uid) => ctx.bd.ler(`utilizadores/${uid}/subscricao/actual`);
const eventoWebhook = (id, estado, extra = {}) => ({ eventoId: `ev-${id}-${estado}`, pagamentoId: id, estado, valor: 1500, moeda: 'AOA', ...extra });
const enviarWebhook = (ctx, evento, opcoes = {}) => {
  const w = montarWebhook(evento, opcoes.segredo ?? SEGREDO, { agoraMs: ctx.agora(), comCarimbo: opcoes.comCarimbo });
  return ctx.servico.processarWebhook({ corpoCru: w.corpo, cabecalhos: w.cabecalhos });
};

// ============================================================================ modelo
test('modelo: estados, transições, telefone e descrição da transferência', () => {
  assert.deepEqual(M.ESTADOS, ['PENDENTE', 'PAGO', 'RECUSADO', 'EXPIRADO', 'CANCELADO']);
  for (const para of ['PAGO', 'RECUSADO', 'EXPIRADO', 'CANCELADO']) assert.equal(M.transicaoPermitida('PENDENTE', para), true);
  assert.equal(M.transicaoPermitida('PAGO', 'CANCELADO'), false);
  assert.equal(M.transicaoPermitida('PAGO', 'EXPIRADO', { confirmadoPeloFornecedor: true }), false);
  assert.equal(M.transicaoPermitida('EXPIRADO', 'PAGO'), false); // sem confirmação do fornecedor não se «ressuscita»
  assert.equal(M.transicaoPermitida('EXPIRADO', 'PAGO', { confirmadoPeloFornecedor: true }), true);
  assert.equal(M.transicaoPermitida('CANCELADO', 'PAGO', { confirmadoPeloFornecedor: true }), true);
  assert.equal(M.transicaoPermitida('PENDENTE', 'PENDENTE'), false);

  assert.equal(M.normalizarTelefone('+244 923 456 789'), '923456789');
  assert.equal(M.normalizarTelefone('00244923456789'), '923456789');
  assert.equal(M.telefoneValido('923456789'), true);
  assert.equal(M.telefoneValido('823456789'), false);
  assert.equal(M.telefoneValido('92345'), false);

  const d = M.descricaoTransferencia('uid-pedido0001');
  assert.match(d, /^DEEKO-[A-HJ-KM-NP-Z2-9]{6}$/);
  assert.equal(d, M.descricaoTransferencia('uid-pedido0001')); // determinística
  assert.notEqual(d, M.descricaoTransferencia('uid-pedido0002'));
  assert.equal(M.idPagamento('u1', 'abc12345'), 'u1-abc12345');
  assert.equal(M.idEvento('a/b'), M.idEvento('a/b'));
  assert.match(M.idEvento('a/b'), /^[0-9a-f]{64}$/);
});

test('modelo: assinatura HMAC sobre o corpo cru, tempo constante, prefixo sha256=', () => {
  const corpo = '{"a":1}';
  const ass = M.assinar(corpo, SEGREDO);
  assert.equal(M.assinaturaValida(corpo, ass, SEGREDO), true);
  assert.equal(M.assinaturaValida(corpo, `sha256=${ass.toUpperCase()}`, SEGREDO), true);
  assert.equal(M.assinaturaValida('{"a":2}', ass, SEGREDO), false); // corpo alterado
  assert.equal(M.assinaturaValida(corpo, ass, 'outro'), false);
  assert.equal(M.assinaturaValida(corpo, '', SEGREDO), false);
  assert.equal(M.assinaturaValida(corpo, null, SEGREDO), false);
  assert.equal(M.assinaturaValida(corpo, ass, ''), false); // sem segredo configurado nunca valida
});

test('modelo: política de reembolso (≤ 7 dias, uma vez)', () => {
  const pago = { estado: 'PAGO', pagoEm: new Date(AGORA - 2 * DIA) };
  assert.equal(M.motivoSemReembolso(pago, AGORA), null);
  assert.match(M.motivoSemReembolso({ ...pago, pagoEm: new Date(AGORA - 8 * DIA) }, AGORA), /prazo/);
  assert.match(M.motivoSemReembolso({ ...pago, reembolso: { estado: 'SOLICITADO' } }, AGORA), /Já existe/);
  assert.match(M.motivoSemReembolso({ ...pago, reembolso: { estado: 'CONCLUIDO' } }, AGORA), /já foi reembolsado/);
  assert.match(M.motivoSemReembolso({ estado: 'PENDENTE' }, AGORA), /confirmados/);
});

// ============================================================================ criar (preço no servidor)
test('criar: o preço vem do plano, no servidor; o pagamento nasce PENDENTE com prazo', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1);
  assert.equal(r.resultado, 'CRIADO');
  assert.equal(r.pagamentoId, 'u1-pedido0001');
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.valor, 1500);
  assert.equal(p.moeda, 'AOA');
  assert.equal(p.estado, 'PENDENTE');
  assert.equal(p.metodo, 'MULTICAIXA_EXPRESS');
  assert.deepEqual({ ...p.origem }, { tipo: 'SUBSCRICAO', id: 'mensal', meta: { planoId: 'mensal', planoNome: 'Mensal', duracaoDias: 30 } });
  assert.equal(p.telefone, '923456789');
  assert.equal(new Date(p.expiraEm).getTime(), AGORA + 10 * 60e3);
  assert.match(p.referenciaFornecedor, /^SIM\.E\./);
  assert.equal(p.fornecedor, 'simulado');
});

test('criar: um valor adulterado no cliente é ignorado (handler e serviço)', async () => {
  const ctx = montar();
  const h = criarHandlersPagamentos({ servico: ctx.servico, autorizar: async () => ADMIN, log });
  const r = await h.criarPagamento({
    auth: { uid: 'u1' },
    data: { origem: 'SUBSCRICAO', origemId: 'mensal', metodo: 'REFERENCIA', pedidoId: PED(1), valor: 1, preco: 1, moeda: 'USD', planoPreco: 1, estado: 'PAGO', 'origem.valor': 1 },
  });
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.valor, 1500);
  assert.equal(p.moeda, 'AOA');
  assert.equal(p.estado, 'PENDENTE'); // também não se escolhe o estado
  assert.equal(p.referencia.valor, 1500);
  // E depois de o plano mudar de preço, o pagamento já criado mantém o que foi vendido.
  ctx.bd.escrever('planosSubscricao/mensal', { nome: 'Mensal', preco: 9999, duracaoDias: 30, estado: 'ACTIVO' });
  assert.equal(lerPag(ctx, r.pagamentoId).valor, 1500);
  const outro = await pedir(ctx, 'u2', 1);
  assert.equal(lerPag(ctx, outro.pagamentoId).valor, 9999);
});

test('criar: validações (método, telefone, plano inactivo/inexistente, origem, pedidoId, sessão)', async () => {
  const ctx = montar();
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { metodo: 'PAYPAL' }))).code, 'invalid-argument');
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { telefone: '123' }))).code, 'invalid-argument');
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { telefone: undefined }))).code, 'invalid-argument');
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { origemId: 'velho' }))).code, 'not-found');
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { origemId: 'nao-existe' }))).code, 'not-found');
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { origem: 'LOJA' }))).code, 'invalid-argument');
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { pedidoId: 'x' }))).code, 'invalid-argument');
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { origemId: 'a/b' }))).code, 'invalid-argument');
  // Um plano a 0 Kz não se «paga».
  ctx.bd.escrever('planosSubscricao/gratis', { nome: 'Grátis', preco: 0, duracaoDias: 30, estado: 'ACTIVO' });
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { origemId: 'gratis' }))).code, 'failed-precondition');
  assert.equal(ctx.bd.listar('pagamentos').length, 0); // nada ficou criado
  const h = criarHandlersPagamentos({ servico: ctx.servico, autorizar: async () => ADMIN, log });
  assert.equal((await uma(() => h.criarPagamento({ data: {} }))).code, 'unauthenticated');
});

test('criar: idempotente (mesmo pedidoId = mesmo pagamento), mas não serve para outro pedido', async () => {
  const ctx = montar();
  const a = await pedir(ctx, 'u1', 1);
  const b = await pedir(ctx, 'u1', 1);
  assert.equal(b.resultado, 'EXISTENTE');
  assert.equal(b.pagamentoId, a.pagamentoId);
  assert.equal(ctx.bd.listar('pagamentos').length, 1);
  assert.equal(ctx.bd.ler('utilizadores/u1/pagamentosDia/2026-11-07').criados, 1);
  assert.equal((await uma(() => pedir(ctx, 'u1', 1, { origemId: 'anual' }))).code, 'invalid-argument');
  // Dois pedidos iguais em simultâneo: um só pagamento.
  const [x, y] = await Promise.all([pedir(ctx, 'u2', 7), pedir(ctx, 'u2', 7)]);
  assert.equal(x.pagamentoId, y.pagamentoId);
  assert.equal(ctx.bd.listar('pagamentos').filter(p => p.utilizadorId === 'u2').length, 1);
});

test('criar: um pagamento por concluir por item; limite de pendentes e do dia', async () => {
  const ctx = montar();
  await pedir(ctx, 'u1', 1);
  assert.equal((await uma(() => pedir(ctx, 'u1', 2))).code, 'failed-precondition'); // mesmo plano
  await pedir(ctx, 'u1', 3, { origemId: 'anual' });
  ctx.bd.escrever('planosSubscricao/trim', { nome: 'Trim', preco: 4000, duracaoDias: 90, estado: 'ACTIVO' });
  await pedir(ctx, 'u1', 4, { origemId: 'trim' });
  ctx.bd.escrever('planosSubscricao/outro', { nome: 'Outro', preco: 100, duracaoDias: 5, estado: 'ACTIVO' });
  assert.equal((await uma(() => pedir(ctx, 'u1', 5, { origemId: 'outro' }))).code, 'resource-exhausted'); // 3 pendentes
  // Limite diário: cancelar e recriar 10 vezes.
  const c2 = montar();
  for (let i = 1; i <= 10; i += 1) {
    const r = await pedir(c2, 'u9', i);
    await c2.servico.cancelar('u9', r.pagamentoId);
  }
  const e = await uma(() => pedir(c2, 'u9', 11));
  assert.equal(e.code, 'resource-exhausted');
  c2.avancar(DIA); // outro dia
  assert.equal((await pedir(c2, 'u9', 11)).resultado, 'CRIADO');
});

test('criar: origem EVENTO resolve-se no servidor (evento inexistente = não encontrado), sem deixar nada criado', async () => {
  const ctx = montar();
  const e = await uma(() => pedir(ctx, 'u1', 1, { origem: 'EVENTO', origemId: 'ev1' }));
  assert.equal(e.code, 'not-found');
  assert.equal(ctx.bd.listar('pagamentos').length, 0);
});

test('criar: transferência mostra os dados bancários do servidor (nunca da app) e não usa fornecedor', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { metodo: 'TRANSFERENCIA', telefone: undefined });
  const p = lerPag(ctx, r.pagamentoId);
  assert.deepEqual({ ...p.transferencia }, { ...CFG, descricao: M.descricaoTransferencia(r.pagamentoId), valor: 1500 });
  assert.equal(p.referenciaFornecedor, null);
  assert.equal(new Date(p.expiraEm).getTime(), AGORA + 3 * DIA);
  // Sem dados bancários configurados, o método não está disponível.
  const sem = montar({ config: {} });
  assert.equal((await uma(() => pedir(sem, 'u1', 1, { metodo: 'TRANSFERENCIA' }))).code, 'failed-precondition');
});

test('criar: referência Multicaixa (entidade + número + prazo) vem do fornecedor', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  const p = lerPag(ctx, r.pagamentoId);
  assert.match(p.referencia.entidade, /^\d{5}$/);
  assert.match(p.referencia.numero, /^\d{9}$/);
  assert.equal(p.referencia.valor, 1500);
  assert.equal(new Date(p.referencia.validoAte).getTime(), AGORA + 3 * DIA);
});

// ============================================================================ fornecedor indisponível / recusa
test('criar: fornecedor em baixo -> erro «unavailable», fica PENDENTE e repetir o pedido retoma', async () => {
  let falha = true;
  const base = criarFornecedorSimulado({ segredoWebhook: SEGREDO, agora: () => AGORA });
  const f = { ...base, criarExpress: async p => { if (falha) throw new ErroFornecedor('timeout'); return base.criarExpress(p); } };
  const ctx = montar({ fornecedor: f });
  const e = await uma(() => pedir(ctx, 'u1', 1));
  assert.equal(e.code, 'unavailable');
  assert.equal(lerPag(ctx, 'u1-pedido0001').referenciaFornecedor, null);
  falha = false;
  const r = await pedir(ctx, 'u1', 1); // a app repete com o mesmo pedidoId
  assert.equal(r.resultado, 'EXISTENTE');
  assert.match(lerPag(ctx, 'u1-pedido0001').referenciaFornecedor, /^SIM\.E\./);
});

test('criar: fornecedor recusa o pedido (definitivo) -> RECUSADO', async () => {
  const base = criarFornecedorSimulado({ segredoWebhook: SEGREDO, agora: () => AGORA });
  const f = { ...base, criarExpress: async () => { throw new ErroFornecedor('número inválido', { definitivo: true }); } };
  const ctx = montar({ fornecedor: f });
  const e = await uma(() => pedir(ctx, 'u1', 1));
  assert.equal(e.code, 'failed-precondition');
  assert.equal(lerPag(ctx, 'u1-pedido0001').estado, 'RECUSADO');
});

test('criar: fornecedor não configurado (ex.: produção sem contrato) -> «não disponível», nada criado', async () => {
  const ctx = montar({ fornecedor: () => { throw Object.assign(new Error('x'), { code: 'failed-precondition' }); } });
  const e = await uma(() => pedir(ctx, 'u1', 1));
  assert.equal(e.code, 'failed-precondition');
  assert.equal(ctx.bd.listar('pagamentos').length, 0);
});

// ============================================================================ Express: todos os estados
test('Express: PENDENTE -> PAGO (aprovado na app do banco) e a subscrição fica activa', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1);
  const cedo = await ctx.servico.verificar('u1', r.pagamentoId);
  assert.equal(cedo.estado, 'PENDENTE');
  assert.equal(sub(ctx, 'u1'), undefined);
  ctx.avancar(ESPERA.EXPRESS_MS + 1000);
  const v = await ctx.servico.verificar('u1', r.pagamentoId);
  assert.equal(v.resultado, 'PAGO');
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.estado, 'PAGO');
  assert.equal(p.origemAplicada, true);
  assert.equal(p.tardio, false);
  assert.equal(new Date(p.pagoEm).getTime(), ctx.agora());
  const s = sub(ctx, 'u1');
  assert.equal(s.estado, 'ACTIVA');
  assert.equal(s.planoId, 'mensal');
  assert.equal(new Date(s.fim).getTime(), ctx.agora() + 30 * DIA);
  assert.equal(s.ultimoPagamentoId, r.pagamentoId);
});

test('Express: número de teste …00 -> RECUSADO (sem subscrição)', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { telefone: '923 456 700' });
  ctx.avancar(ESPERA.EXPRESS_MS + 1000);
  await ctx.servico.verificar('u1', r.pagamentoId);
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.estado, 'RECUSADO');
  assert.match(p.motivo, /recusado/i);
  assert.ok(p.recusadoEm);
  assert.equal(sub(ctx, 'u1'), undefined);
});

test('Express: número de teste …99 nunca aprova -> EXPIRADO pelo job (depois de perguntar ao fornecedor)', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { telefone: '923 456 799' });
  ctx.avancar(5 * 60e3);
  assert.equal((await ctx.servico.expirar()).encontrados, 0); // ainda dentro do prazo
  ctx.avancar(6 * 60e3);
  const resumo = await ctx.servico.expirar();
  assert.equal(resumo.encontrados, 1);
  assert.equal(resumo.alterados, 1);
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.estado, 'EXPIRADO');
  assert.ok(p.expiradoEm);
  assert.equal(sub(ctx, 'u1'), undefined);
  // Idempotente: correr outra vez não faz nada.
  assert.equal((await ctx.servico.expirar()).encontrados, 0);
});

test('expirar: antes de expirar pergunta ao fornecedor (webhook perdido) e confirma o que foi pago', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1); // aprovaria ao fim de 6 s
  ctx.avancar(11 * 60e3); // ninguém verificou nem houve webhook; já passou o prazo
  await ctx.servico.expirar();
  assert.equal(lerPag(ctx, r.pagamentoId).estado, 'PAGO');
  assert.equal(sub(ctx, 'u1').estado, 'ACTIVA');
});

test('verificar: limite de frequência e só o dono consulta', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { telefone: '923 456 799' });
  assert.equal((await ctx.servico.verificar('u1', r.pagamentoId)).resultado, 'PENDENTE');
  assert.equal((await ctx.servico.verificar('u1', r.pagamentoId)).resultado, 'AGUARDE'); // < 3 s
  ctx.avancar(4000);
  assert.equal((await ctx.servico.verificar('u1', r.pagamentoId)).resultado, 'PENDENTE');
  assert.equal((await uma(() => ctx.servico.verificar('intruso', r.pagamentoId))).code, 'not-found');
});

// ============================================================================ Referência
test('Referência: PENDENTE -> PAGO pelo webhook; o webhook repetido NÃO duplica nada', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  const ev = eventoWebhook(r.pagamentoId, 'PAGO');
  const a = await enviarWebhook(ctx, ev);
  assert.deepEqual({ http: a.http, resultado: a.resultado }, { http: 200, resultado: 'PAGO' });
  const fim1 = sub(ctx, 'u1').fim;
  assert.equal(new Date(fim1).getTime(), AGORA + 30 * DIA);
  const pagoEm = lerPag(ctx, r.pagamentoId).pagoEm;

  ctx.avancar(60e3);
  const b = await enviarWebhook(ctx, ev); // o fornecedor repete (rede, retry)
  assert.equal(b.http, 200);
  assert.equal(b.resultado, 'DUPLICADO');
  assert.deepEqual(sub(ctx, 'u1').fim, fim1); // não somou outros 30 dias
  assert.deepEqual(lerPag(ctx, r.pagamentoId).pagoEm, pagoEm);
  assert.equal(ctx.bd.listar('pagamentosEventos').length, 1);

  // Mesmo com outro id de evento (o fornecedor reenvia «pago» com id novo): o pagamento já está PAGO e a origem não se volta a aplicar.
  const c = await enviarWebhook(ctx, { ...ev, eventoId: 'ev-novo' });
  assert.equal(c.resultado, 'JA_PAGO');
  assert.deepEqual(sub(ctx, 'u1').fim, fim1);
});

test('webhook: dois iguais em simultâneo -> um só efeito', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  const ev = eventoWebhook(r.pagamentoId, 'PAGO');
  const rs = await Promise.all(Array.from({ length: 5 }, () => enviarWebhook(ctx, ev)));
  assert.equal(rs.filter(x => x.resultado === 'PAGO').length, 1);
  assert.equal(rs.filter(x => x.resultado === 'DUPLICADO').length, 4);
  assert.equal(new Date(sub(ctx, 'u1').fim).getTime(), AGORA + 30 * DIA);
});

test('webhook: webhook e consulta ao mesmo tempo -> a subscrição só soma uma vez', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1);
  ctx.avancar(ESPERA.EXPRESS_MS + 1000);
  await Promise.all([enviarWebhook(ctx, eventoWebhook(r.pagamentoId, 'PAGO')), ctx.servico.reconciliarUm(r.pagamentoId), ctx.servico.reconciliarUm(r.pagamentoId)]);
  assert.equal(lerPag(ctx, r.pagamentoId).estado, 'PAGO');
  assert.equal(new Date(sub(ctx, 'u1').fim).getTime(), ctx.agora() + 30 * DIA);
});

test('webhook: assinatura inválida/ausente é rejeitada (401) e não muda nada', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  const ev = eventoWebhook(r.pagamentoId, 'PAGO');
  const errada = await enviarWebhook(ctx, ev, { segredo: 'segredo-do-atacante' });
  assert.equal(errada.http, 401);
  const w = montarWebhook(ev, SEGREDO);
  const adulterado = await ctx.servico.processarWebhook({ corpoCru: w.corpo.replace('1500', '1'), cabecalhos: w.cabecalhos });
  assert.equal(adulterado.http, 401);
  const sem = await ctx.servico.processarWebhook({ corpoCru: w.corpo, cabecalhos: {} });
  assert.equal(sem.http, 401);
  assert.equal(lerPag(ctx, r.pagamentoId).estado, 'PENDENTE');
  assert.equal(sub(ctx, 'u1'), undefined);
  assert.equal(ctx.bd.listar('pagamentosEventos').length, 0);
});

test('webhook: carimbo de tempo — fora da tolerância (repetição de captura antiga) é rejeitado', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  const ev = eventoWebhook(r.pagamentoId, 'PAGO');
  const antigo = montarWebhook(ev, SEGREDO, { agoraMs: AGORA - 60 * 60e3, comCarimbo: true });
  assert.equal((await ctx.servico.processarWebhook({ corpoCru: antigo.corpo, cabecalhos: antigo.cabecalhos })).http, 401);
  assert.equal((await enviarWebhook(ctx, ev, { comCarimbo: true })).resultado, 'PAGO');
});

test('webhook: corpo ilegível 400; pagamento desconhecido 200 (sem insistência); não configurado 503', async () => {
  const ctx = montar();
  const lixo = montarWebhook({ x: 1 }, SEGREDO);
  assert.equal((await ctx.servico.processarWebhook({ corpoCru: lixo.corpo, cabecalhos: lixo.cabecalhos })).http, 400);
  const mau = '{nao json';
  const wmau = { corpoCru: mau, cabecalhos: { 'x-assinatura': M.assinar(mau, SEGREDO) } };
  assert.equal((await ctx.servico.processarWebhook(wmau)).http, 400);
  const desconhecido = await enviarWebhook(ctx, eventoWebhook('ninguem-pedido0001', 'PAGO'));
  assert.deepEqual({ http: desconhecido.http, resultado: desconhecido.resultado }, { http: 200, resultado: 'DESCONHECIDO' });
  const off = montar({ fornecedor: () => { throw new Error('sem config'); } });
  assert.equal((await off.servico.processarWebhook({ corpoCru: '{}', cabecalhos: {} })).http, 503);
});

test('webhook: encontra o pagamento pela referência do fornecedor quando não traz o nosso id', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1);
  const ref = lerPag(ctx, r.pagamentoId).referenciaFornecedor;
  const res = await enviarWebhook(ctx, { eventoId: 'e1', referenciaFornecedor: ref, estado: 'PAGO', valor: 1500, moeda: 'AOA' });
  assert.equal(res.resultado, 'PAGO');
});

test('webhook: valor diferente do pedido NÃO confirma — fica «a rever», sem subscrição', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  const res = await enviarWebhook(ctx, eventoWebhook(r.pagamentoId, 'PAGO', { valor: 100 }));
  assert.equal(res.resultado, 'VALOR_DIFERENTE');
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.estado, 'PENDENTE');
  assert.equal(p.requerRevisao, true);
  assert.equal(p.revisao.motivo, 'VALOR_DIFERENTE');
  assert.equal(sub(ctx, 'u1'), undefined);
  const moeda = await enviarWebhook(ctx, eventoWebhook(r.pagamentoId, 'PAGO', { eventoId: 'e2', moeda: 'USD' }));
  assert.equal(moeda.resultado, 'VALOR_DIFERENTE');
  // A equipa dá-o por tratado.
  await ctx.servico.marcarRevisto(ADMIN, { pagamentoId: r.pagamentoId, nota: 'Falei com o cliente' });
  assert.equal(lerPag(ctx, r.pagamentoId).requerRevisao, false);
  assert.equal((await ctx.servico.marcarRevisto(ADMIN, { pagamentoId: r.pagamentoId, nota: 'Falei com o cliente' })).resultado, 'JA_REVISTO');
});

test('webhook: RECUSADO e EXPIRADO do fornecedor; um RECUSADO tardio não mexe num PAGO', async () => {
  const ctx = montar();
  const a = await pedir(ctx, 'u1', 1);
  assert.equal((await enviarWebhook(ctx, eventoWebhook(a.pagamentoId, 'RECUSADO', { motivo: 'Saldo insuficiente' }))).resultado, 'RECUSADO');
  assert.equal(lerPag(ctx, a.pagamentoId).motivo, 'Saldo insuficiente');
  const b = await pedir(ctx, 'u2', 1, { metodo: 'REFERENCIA', telefone: undefined });
  assert.equal((await enviarWebhook(ctx, eventoWebhook(b.pagamentoId, 'EXPIRADO'))).resultado, 'EXPIRADO');
  const c = await pedir(ctx, 'u3', 1, { metodo: 'REFERENCIA', telefone: undefined });
  await enviarWebhook(ctx, eventoWebhook(c.pagamentoId, 'PAGO'));
  const tarde = await enviarWebhook(ctx, eventoWebhook(c.pagamentoId, 'RECUSADO', { eventoId: 'ev-tarde' }));
  assert.equal(tarde.resultado, 'IGNORADO');
  assert.equal(lerPag(ctx, c.pagamentoId).estado, 'PAGO');
});

test('pagamento tardio: o fornecedor confirma depois de EXPIRADO/CANCELADO -> PAGO, aplica e marca «a rever»', async () => {
  const base = criarFornecedorSimulado({ segredoWebhook: SEGREDO, agora: () => AGORA });
  const ctx = montar({ fornecedor: { ...base, consultar: async () => ({ estado: 'PENDENTE' }) } }); // o fornecedor ainda não sabe de nada
  const r = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  ctx.avancar(4 * DIA);
  await ctx.servico.expirar();
  assert.equal(lerPag(ctx, r.pagamentoId).estado, 'EXPIRADO');
  const res = await enviarWebhook(ctx, eventoWebhook(r.pagamentoId, 'PAGO'));
  assert.equal(res.resultado, 'PAGO_TARDIO');
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.estado, 'PAGO');
  assert.equal(p.tardio, true);
  assert.equal(p.requerRevisao, true);
  assert.equal(p.revisao.motivo, 'PAGAMENTO_TARDIO');
  assert.equal(sub(ctx, 'u1').estado, 'ACTIVA');

  const c = await pedir(ctx, 'u2', 1);
  await ctx.servico.cancelar('u2', c.pagamentoId);
  assert.equal((await enviarWebhook(ctx, eventoWebhook(c.pagamentoId, 'PAGO'))).resultado, 'PAGO_TARDIO');
  assert.equal(lerPag(ctx, c.pagamentoId).estado, 'PAGO');
});

test('subscrição: pagar a renovar antes de acabar prolonga a partir do fim (não perde dias); depois de expirar conta de agora', async () => {
  const ctx = montar();
  const a = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  await enviarWebhook(ctx, eventoWebhook(a.pagamentoId, 'PAGO'));
  const fim1 = new Date(sub(ctx, 'u1').fim).getTime();
  ctx.avancar(10 * DIA);
  const b = await pedir(ctx, 'u1', 2, { metodo: 'REFERENCIA', telefone: undefined });
  await enviarWebhook(ctx, eventoWebhook(b.pagamentoId, 'PAGO'));
  assert.equal(new Date(sub(ctx, 'u1').fim).getTime(), fim1 + 30 * DIA);
  assert.equal(new Date(sub(ctx, 'u1').inicio).getTime(), AGORA); // o início da subscrição mantém-se

  const c = await pedir(ctx, 'u1', 3, { metodo: 'REFERENCIA', origemId: 'anual', telefone: undefined });
  ctx.avancar(400 * DIA); // tudo expirou
  const inst = ctx.agora();
  ctx.bd.escrever(`pagamentos/${c.pagamentoId}`, { ...lerPag(ctx, c.pagamentoId), expiraEm: new Date(inst + DIA) });
  await enviarWebhook(ctx, eventoWebhook(c.pagamentoId, 'PAGO', { valor: 14000 }));
  const s = sub(ctx, 'u1');
  assert.equal(new Date(s.fim).getTime(), inst + 365 * DIA);
  assert.equal(new Date(s.inicio).getTime(), inst);
  assert.equal(s.planoId, 'anual');
});

// ============================================================================ cancelar
test('cancelar: PENDENTE -> CANCELADO (idempotente); PAGO já não se cancela; outro utilizador não vê', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1);
  assert.equal((await uma(() => ctx.servico.cancelar('intruso', r.pagamentoId))).code, 'not-found');
  assert.equal((await ctx.servico.cancelar('u1', r.pagamentoId)).resultado, 'CANCELADO');
  assert.equal((await ctx.servico.cancelar('u1', r.pagamentoId)).resultado, 'JA_CANCELADO');
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.estado, 'CANCELADO');
  assert.ok(p.canceladoEm);
  const b = await pedir(ctx, 'u1', 2);
  ctx.avancar(ESPERA.EXPRESS_MS + 1000);
  await ctx.servico.verificar('u1', b.pagamentoId);
  assert.equal((await uma(() => ctx.servico.cancelar('u1', b.pagamentoId))).code, 'failed-precondition');
});

test('cancelar: avisa o fornecedor (melhor esforço) e uma falha dele não impede o cancelamento', async () => {
  const chamadas = [];
  const base = criarFornecedorSimulado({ segredoWebhook: SEGREDO, agora: () => AGORA });
  const f = { ...base, cancelar: async a => { chamadas.push(a.referenciaFornecedor); throw new Error('rede'); } };
  const ctx = montar({ fornecedor: f });
  const r = await pedir(ctx, 'u1', 1);
  assert.equal((await ctx.servico.cancelar('u1', r.pagamentoId)).resultado, 'CANCELADO');
  assert.equal(chamadas.length, 1);
});

// ============================================================================ reconciliar
test('reconciliar: confirma pendentes cujo webhook se perdeu; fornecedor em baixo não estraga nada', async () => {
  const ctx = montar();
  const r = await pedir(ctx, 'u1', 1);
  ctx.avancar(ESPERA.EXPRESS_MS + 1000); // < 2 min: ainda não se reconcilia
  assert.equal((await ctx.servico.reconciliar()).encontrados, 0);
  ctx.avancar(2 * 60e3);
  const resumo = await ctx.servico.reconciliar();
  assert.equal(resumo.alterados, 1);
  assert.equal(lerPag(ctx, r.pagamentoId).estado, 'PAGO');

  const base = criarFornecedorSimulado({ segredoWebhook: SEGREDO, agora: () => AGORA });
  const f = { ...base, consultar: async () => { throw new ErroFornecedor('503'); } };
  const c2 = montar({ fornecedor: f });
  const r2 = await pedir(c2, 'u1', 1);
  c2.avancar(3 * 60e3);
  const res2 = await c2.servico.reconciliar();
  assert.equal(res2.falhas, 0);
  assert.equal(lerPag(c2, r2.pagamentoId).estado, 'PENDENTE'); // não expira nem cancela às cegas
});

test('reconciliar: pedido que nunca chegou ao fornecedor é cancelado ao fim de uns minutos', async () => {
  const base = criarFornecedorSimulado({ segredoWebhook: SEGREDO, agora: () => AGORA });
  const f = { ...base, criarExpress: async () => { throw new ErroFornecedor('timeout'); } };
  const ctx = montar({ fornecedor: f });
  await uma(() => pedir(ctx, 'u1', 1));
  ctx.avancar(6 * 60e3);
  await ctx.servico.reconciliar();
  assert.equal(lerPag(ctx, 'u1-pedido0001').estado, 'CANCELADO');
});

// ============================================================================ transferência + comprovativo
const subirComprovativo = (ctx, id, { contentType = 'image/jpeg', size = 120000, nome = 'comprovativo_1762509600000.jpg' } = {}) => {
  ctx.ficheiros.set(`comprovativos/${id}/${nome}`, { contentType, size });
  return nome;
};
const transferencia = async (ctx, uid = 'u1', n = 1) => (await pedir(ctx, uid, n, { metodo: 'TRANSFERENCIA', telefone: undefined })).pagamentoId;

test('transferência: comprovativo -> EM_ANALISE (continua PENDENTE e não expira) -> aprovado -> PAGO', async () => {
  const ctx = montar();
  const id = await transferencia(ctx);
  const ficheiro = subirComprovativo(ctx, id);
  const r = await ctx.servico.enviarComprovativo('u1', { pagamentoId: id, numeroOperacao: ' ab12 3456 ', ordenante: 'Ana Costa', ficheiro });
  assert.equal(r.resultado, 'ENVIADO');
  let p = lerPag(ctx, id);
  assert.equal(p.estado, 'PENDENTE');
  assert.equal(M.emAnalise(p), true);
  assert.equal(p.comprovativo.numeroOperacao, 'ab12 3456');
  assert.equal(p.comprovativo.caminho, `comprovativos/${id}/${ficheiro}`);
  assert.equal(p.comprovativo.tentativas, 1);

  ctx.avancar(10 * DIA); // muito depois do prazo: em análise não expira (depende de nós)
  await ctx.servico.expirar();
  assert.equal(lerPag(ctx, id).estado, 'PENDENTE');
  assert.equal((await uma(() => ctx.servico.cancelar('u1', id))).code, 'failed-precondition');
  assert.equal((await ctx.servico.enviarComprovativo('u1', { pagamentoId: id, numeroOperacao: 'ab12 3456', ficheiro })).resultado, 'JA_ENVIADO'); // repetição

  const a = await ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'APROVAR', valorRecebido: 1500 });
  assert.equal(a.resultado, 'APROVADO');
  p = lerPag(ctx, id);
  assert.equal(p.estado, 'PAGO');
  assert.equal(p.comprovativo.estado, 'APROVADO');
  assert.deepEqual({ ...p.comprovativo.revistoPor }, { uid: 'staff1', email: 'staff@deeko.ao' });
  assert.equal(sub(ctx, 'u1').estado, 'ACTIVA');
  assert.equal((await ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'APROVAR', valorRecebido: 1500 })).resultado, 'JA_PAGO'); // duplo clique
  assert.equal(new Date(sub(ctx, 'u1').fim).getTime(), AGORA + 10 * DIA + 30 * DIA);
});

test('transferência: aprovar exige o valor certo; rejeitar exige motivo; 3 rejeições recusam', async () => {
  const ctx = montar();
  const id = await transferencia(ctx);
  const enviar = async n => {
    const ficheiro = subirComprovativo(ctx, id, { nome: `comprovativo_17625096000${String(n).padStart(2, '0')}.png`, contentType: 'image/png' });
    return ctx.servico.enviarComprovativo('u1', { pagamentoId: id, numeroOperacao: `OP-${n}-0001`, ficheiro });
  };
  await enviar(1);
  const e = await uma(() => ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'APROVAR', valorRecebido: 1000 }));
  assert.equal(e.code, 'invalid-argument');
  assert.match(e.message, /igual ao valor/);
  assert.equal(lerPag(ctx, id).estado, 'PENDENTE');
  assert.equal((await uma(() => ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'REJEITAR' }))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'TALVEZ' }))).code, 'invalid-argument');

  const r1 = await ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'REJEITAR', motivo: 'Comprovativo ilegível' });
  assert.deepEqual({ r: r1.resultado, e: r1.estado }, { r: 'REJEITADO', e: 'PENDENTE' });
  let p = lerPag(ctx, id);
  assert.equal(p.comprovativo.estado, 'REJEITADO');
  assert.equal(p.comprovativo.motivo, 'Comprovativo ilegível');
  assert.equal(M.emAnalise(p), false);
  assert.ok(new Date(p.expiraEm).getTime() >= ctx.agora() + 24 * 3600e3); // graça para reenviar
  assert.equal((await uma(() => ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'REJEITAR', motivo: 'outra vez' }))).code, 'failed-precondition');

  await enviar(2);
  await ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'REJEITAR', motivo: 'Valor não confere' });
  assert.equal(lerPag(ctx, id).comprovativo.tentativas, 2);
  await enviar(3);
  const r3 = await ctx.servico.revisarComprovativo(ADMIN, { pagamentoId: id, decisao: 'REJEITAR', motivo: 'Ainda errado' });
  assert.equal(r3.estado, 'RECUSADO');
  p = lerPag(ctx, id);
  assert.equal(p.estado, 'RECUSADO');
  assert.match(p.motivo, /Ainda errado/);
  assert.equal(sub(ctx, 'u1'), undefined);
});

test('transferência: sem prazo / sem ficheiro / ficheiro inválido / outro método — recusados', async () => {
  const ctx = montar();
  const id = await transferencia(ctx);
  const nome = 'comprovativo_1762509600000.jpg';
  const base = { pagamentoId: id, numeroOperacao: 'OP-12345', ficheiro: nome };
  assert.equal((await uma(() => ctx.servico.enviarComprovativo('u1', base))).code, 'failed-precondition'); // o ficheiro não foi carregado
  assert.equal((await uma(() => ctx.servico.enviarComprovativo('u1', { ...base, numeroOperacao: 'ab' }))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.servico.enviarComprovativo('u1', { ...base, ficheiro: '../x.jpg' }))).code, 'invalid-argument');
  assert.equal((await uma(() => ctx.servico.enviarComprovativo('u1', { ...base, ficheiro: 'foto.jpg' }))).code, 'invalid-argument');
  subirComprovativo(ctx, id, { contentType: 'application/zip' });
  assert.equal((await uma(() => ctx.servico.enviarComprovativo('u1', base))).code, 'failed-precondition');
  ctx.ficheiros.clear();
  subirComprovativo(ctx, id, { size: 9 * 1024 * 1024 });
  assert.equal((await uma(() => ctx.servico.enviarComprovativo('u1', base))).code, 'failed-precondition');
  ctx.ficheiros.clear();
  subirComprovativo(ctx, id, { contentType: 'application/pdf', size: 50000 });
  assert.equal((await uma(() => ctx.servico.enviarComprovativo('intruso', base))).code, 'not-found');
  const exp = await ctx.servico.enviarComprovativo('u1', base); // PDF é aceite
  assert.equal(exp.resultado, 'ENVIADO');
  // Express não tem comprovativo.
  const e = await pedir(ctx, 'u1', 2, { origemId: 'anual' });
  assert.equal((await uma(() => ctx.servico.enviarComprovativo('u1', { ...base, pagamentoId: e.pagamentoId }))).code, 'failed-precondition');
  // Expirado: já não aceita.
  const ctx2 = montar();
  const id2 = await transferencia(ctx2);
  ctx2.avancar(4 * DIA);
  subirComprovativo(ctx2, id2);
  assert.equal((await uma(() => ctx2.servico.enviarComprovativo('u1', { ...base, pagamentoId: id2 }))).code, 'failed-precondition');
});

test('transferência: transferência sem comprovativo expira ao fim do prazo', async () => {
  const ctx = montar();
  const id = await transferencia(ctx);
  ctx.avancar(3 * DIA + 1000);
  await ctx.servico.expirar();
  assert.equal(lerPag(ctx, id).estado, 'EXPIRADO');
});

test('comprovativo: o back-office obtém o URL (só quem tem comprovativo)', async () => {
  const ctx = montar();
  const id = await transferencia(ctx);
  assert.equal((await uma(() => ctx.servico.urlComprovativo(id))).code, 'not-found');
  const ficheiro = subirComprovativo(ctx, id);
  await ctx.servico.enviarComprovativo('u1', { pagamentoId: id, numeroOperacao: 'OP-12345', ficheiro });
  const r = await ctx.servico.urlComprovativo(id);
  assert.match(r.url, /comprovativos/);
  assert.equal(r.contentType, 'image/jpeg');
});

// ============================================================================ reembolsos
async function pagoPorReferencia(ctx, uid = 'u1', n = 1, origemId = 'mensal', valor = 1500) {
  const r = await pedir(ctx, uid, n, { metodo: 'REFERENCIA', telefone: undefined, origemId });
  await enviarWebhook(ctx, eventoWebhook(r.pagamentoId, 'PAGO', { valor }));
  return r.pagamentoId;
}

test('reembolso: pedido do utilizador -> a equipa conclui (referência da devolução) -> a subscrição perde os dias', async () => {
  const ctx = montar();
  const id = await pagoPorReferencia(ctx);
  assert.equal(sub(ctx, 'u1').estado, 'ACTIVA');
  assert.equal((await uma(() => ctx.servico.pedirReembolso('intruso', { pagamentoId: id, motivo: 'Engano meu' }))).code, 'not-found');
  assert.equal((await uma(() => ctx.servico.pedirReembolso('u1', { pagamentoId: id, motivo: 'x' }))).code, 'invalid-argument');
  assert.equal((await ctx.servico.pedirReembolso('u1', { pagamentoId: id, motivo: 'Paguei por engano' })).resultado, 'SOLICITADO');
  assert.equal(lerPag(ctx, id).reembolso.estado, 'SOLICITADO');
  assert.equal((await uma(() => ctx.servico.pedirReembolso('u1', { pagamentoId: id, motivo: 'Outra vez' }))).code, 'failed-precondition');

  assert.equal((await uma(() => ctx.servico.decidirReembolso(ADMIN, { pagamentoId: id, decisao: 'CONCLUIR', motivo: 'Aceite' }))).code, 'invalid-argument'); // sem referência
  const r = await ctx.servico.decidirReembolso(ADMIN, { pagamentoId: id, decisao: 'CONCLUIR', motivo: 'Pedido aceite', referenciaBancaria: 'TRF-998877' });
  assert.equal(r.resultado, 'REEMBOLSADO');
  const p = lerPag(ctx, id);
  assert.equal(p.estado, 'PAGO'); // o estado do pagamento não muda: o reembolso é à parte
  assert.equal(p.reembolso.estado, 'CONCLUIDO');
  assert.equal(p.reembolso.referenciaBancaria, 'TRF-998877');
  assert.equal(p.reembolso.valor, 1500);
  assert.equal(p.reembolso.pedidoPor, 'UTILIZADOR');
  assert.equal(p.reembolso.motivo, 'Paguei por engano'); // o motivo do pedido conserva-se
  assert.equal(p.reembolso.motivoDecisao, 'Pedido aceite');
  assert.equal(sub(ctx, 'u1').estado, 'CANCELADA'); // os 30 dias saíram: nada sobra
  assert.equal((await ctx.servico.decidirReembolso(ADMIN, { pagamentoId: id, decisao: 'CONCLUIR', motivo: 'Outra vez', referenciaBancaria: 'TRF-998877' })).resultado, 'JA_REEMBOLSADO');
  assert.equal((await uma(() => ctx.servico.decidirReembolso(ADMIN, { pagamentoId: id, decisao: 'REJEITAR', motivo: 'Tarde demais' }))).code, 'failed-precondition');
});

test('reembolso: só tira os dias deste pagamento (renovações ficam) e a equipa pode iniciar sem pedido', async () => {
  const ctx = montar();
  const a = await pagoPorReferencia(ctx, 'u1', 1);
  await pagoPorReferencia(ctx, 'u1', 2);
  assert.equal(new Date(sub(ctx, 'u1').fim).getTime(), AGORA + 60 * DIA);
  await ctx.servico.decidirReembolso(ADMIN, { pagamentoId: a, decisao: 'CONCLUIR', motivo: 'Cobrança duplicada', referenciaBancaria: 'TRF-1234' });
  const s = sub(ctx, 'u1');
  assert.equal(s.estado, 'ACTIVA');
  assert.equal(new Date(s.fim).getTime(), AGORA + 30 * DIA);
  assert.equal(lerPag(ctx, a).reembolso.pedidoPor, 'EQUIPA');
});

test('reembolso: pedido recusado pela equipa; fora do prazo o utilizador já não pede', async () => {
  const ctx = montar();
  const id = await pagoPorReferencia(ctx);
  await ctx.servico.pedirReembolso('u1', { pagamentoId: id, motivo: 'Mudei de ideias' });
  assert.equal((await ctx.servico.decidirReembolso(ADMIN, { pagamentoId: id, decisao: 'REJEITAR', motivo: 'Serviço já usado' })).resultado, 'REJEITADO');
  assert.equal(lerPag(ctx, id).reembolso.estado, 'REJEITADO');
  assert.equal(sub(ctx, 'u1').estado, 'ACTIVA');
  const b = montar();
  const id2 = await pagoPorReferencia(b);
  b.avancar(8 * DIA);
  const e = await uma(() => b.servico.pedirReembolso('u1', { pagamentoId: id2, motivo: 'Tarde' }));
  assert.equal(e.code, 'failed-precondition');
  assert.match(e.message, /prazo/);
  // …mas a equipa pode reembolsar a qualquer altura.
  assert.equal((await b.servico.decidirReembolso(ADMIN, { pagamentoId: id2, decisao: 'CONCLUIR', motivo: 'Excepção', referenciaBancaria: 'TRF-5555' })).resultado, 'REEMBOLSADO');
  // Pagamento por pagar não se reembolsa.
  const c = await pedir(b, 'u5', 1);
  assert.equal((await uma(() => b.servico.decidirReembolso(ADMIN, { pagamentoId: c.pagamentoId, decisao: 'CONCLUIR', motivo: 'Teste', referenciaBancaria: 'TRF-1' }))).code, 'failed-precondition');
});

// ============================================================================ origens reutilizáveis
test('origens: uma origem nova (ex.: eventos pagos) reutiliza o motor — preço do servidor, aplicar uma só vez, reembolso', async () => {
  const efeitos = [];
  const evento = {
    tipo: 'EVENTO',
    async resolver({ origemId }) {
      return { valor: origemId === 'ev-caro' ? 5000 : 2500, titulo: `Inscrição ${origemId}`, meta: { eventoId: origemId } };
    },
    async lerParaAplicar() { return {}; },
    aplicarPago(_t, _ctx, p) { efeitos.push(`pago:${p.id}`); return { aplicado: true }; },
    aplicarReembolso(_t, _ctx, p) { efeitos.push(`reembolso:${p.id}`); },
  };
  const ctx = montar({ origensExtra: { EVENTO: evento } });
  const r = await ctx.servico.criar('u1', { origem: 'EVENTO', origemId: 'ev-caro', metodo: 'REFERENCIA', pedidoId: PED(1) });
  assert.equal(lerPag(ctx, r.pagamentoId).valor, 5000);
  const ev = eventoWebhook(r.pagamentoId, 'PAGO', { valor: 5000 });
  await enviarWebhook(ctx, ev);
  await enviarWebhook(ctx, ev);
  await enviarWebhook(ctx, { ...ev, eventoId: 'outro' });
  assert.deepEqual(efeitos, [`pago:${r.pagamentoId}`]);
  await ctx.servico.decidirReembolso(ADMIN, { pagamentoId: r.pagamentoId, decisao: 'CONCLUIR', motivo: 'Evento cancelado', referenciaBancaria: 'TRF-9999' });
  assert.deepEqual(efeitos, [`pago:${r.pagamentoId}`, `reembolso:${r.pagamentoId}`]);
});

test('origens: se a origem já não se pode aplicar (ex.: sem vaga) o pagamento fica PAGO mas «a rever»', async () => {
  const evento = {
    tipo: 'EVENTO',
    resolver: async () => ({ valor: 2500, titulo: 'Inscrição', meta: {} }),
    lerParaAplicar: async () => ({}),
    aplicarPago: () => ({ aplicado: false, motivo: 'O evento esgotou.' }),
    aplicarReembolso() {},
  };
  const ctx = montar({ origensExtra: { EVENTO: evento } });
  const r = await ctx.servico.criar('u1', { origem: 'EVENTO', origemId: 'e1', metodo: 'REFERENCIA', pedidoId: PED(1) });
  await enviarWebhook(ctx, eventoWebhook(r.pagamentoId, 'PAGO', { valor: 2500 }));
  const p = lerPag(ctx, r.pagamentoId);
  assert.equal(p.estado, 'PAGO');
  assert.equal(p.origemAplicada, false);
  assert.equal(p.requerRevisao, true);
  assert.equal(p.revisao.motivo, 'ORIGEM_NAO_APLICADA');
  assert.match(p.revisao.detalhe, /esgotou/);
});

// ============================================================================ conta eliminada
test('conta eliminada: cancela o que estava por pagar e retira dados pessoais, mas guarda o registo', async () => {
  const ctx = montar();
  const pago = await pagoPorReferencia(ctx);
  const pend = await pedir(ctx, 'u1', 2, { origemId: 'anual', telefone: '923 111 222' });
  const id = await transferencia(ctx, 'u1', 3);
  const nome = subirComprovativo(ctx, id);
  await ctx.servico.enviarComprovativo('u1', { pagamentoId: id, numeroOperacao: 'OP-12345', ordenante: 'Ana Costa', ficheiro: nome });
  const r = await ctx.servico.anonimizarDoUtilizador('u1');
  assert.equal(r.anonimizados, 3);
  assert.equal(lerPag(ctx, pago).estado, 'PAGO'); // contabilidade
  assert.equal(lerPag(ctx, pend.pagamentoId).estado, 'CANCELADO');
  assert.equal(lerPag(ctx, pend.pagamentoId).telefone, null);
  assert.equal(lerPag(ctx, id).comprovativo.ordenante, null);
  assert.equal(lerPag(ctx, id).anonimizado, true);
  assert.equal(ctx.ficheiros.size, 0);
});

// ============================================================================ handlers
test('handlers: webhook HTTP — método, assinatura, duplicado, erro interno', async () => {
  const ctx = montar();
  const h = criarHandlersPagamentos({ servico: ctx.servico, autorizar: async () => ADMIN, log });
  const r = await pedir(ctx, 'u1', 1, { metodo: 'REFERENCIA', telefone: undefined });
  const resposta = () => {
    const x = { codigo: null, corpo: null };
    x.status = c => { x.codigo = c; return x; };
    x.json = b => { x.corpo = b; return x; };
    return x;
  };
  const w = montarWebhook(eventoWebhook(r.pagamentoId, 'PAGO'), SEGREDO);
  const pedirWebhook = async (metodo, corpo, cabecalhos) => { const res = resposta(); await h.webhookPagamentos({ method: metodo, rawBody: Buffer.from(corpo), headers: cabecalhos }, res); return res; };

  assert.equal((await pedirWebhook('GET', w.corpo, w.cabecalhos)).codigo, 405);
  assert.equal((await pedirWebhook('POST', w.corpo, { 'x-assinatura': 'abc' })).codigo, 401);
  const ok = await pedirWebhook('POST', w.corpo, w.cabecalhos);
  assert.deepEqual([ok.codigo, ok.corpo.resultado], [200, 'PAGO']);
  const dup = await pedirWebhook('POST', w.corpo, w.cabecalhos);
  assert.deepEqual([dup.codigo, dup.corpo.resultado], [200, 'DUPLICADO']);

  const quebra = criarHandlersPagamentos({ servico: { processarWebhook: async () => { throw new Error('boom'); } }, autorizar: async () => ADMIN, log });
  const res = resposta();
  await quebra.webhookPagamentos({ method: 'POST', rawBody: Buffer.from('{}'), headers: {} }, res);
  assert.equal(res.codigo, 500); // o fornecedor repete mais tarde
});

test('handlers: back-office exige papel e audita; cada acção tem o seu registo', async () => {
  const ctx = montar();
  const auditoria = [];
  const negado = criarHandlersPagamentos({ servico: ctx.servico, autorizar: async () => { throw Object.assign(new Error('x'), { code: 'permission-denied' }); }, log });
  assert.equal((await uma(() => negado.adminRevisarComprovativo({ auth: { uid: 'a' }, data: {} }))).code, 'permission-denied');
  const h = criarHandlersPagamentos({
    servico: ctx.servico,
    autorizar: async () => ADMIN,
    auditar: async (base, efeito) => { auditoria.push(base); return efeito(); },
    log,
  });
  const id = await pagoPorReferencia(ctx);
  await h.adminDecidirReembolso({ auth: { uid: 'staff1' }, data: { pagamentoId: id, decisao: 'CONCLUIR', motivo: 'Cobrança duplicada', referenciaBancaria: 'TRF-4321' } });
  assert.equal(auditoria[0].accao, 'REEMBOLSO_CONCLUIR');
  assert.equal(auditoria[0].entidadeTipo, 'pagamento');
  assert.equal(auditoria[0].entidadeId, id);
  assert.equal(auditoria[0].extra.referenciaBancaria, 'TRF-4321');
  assert.equal((await uma(() => h.adminDecidirReembolso({ auth: { uid: 'staff1' }, data: { pagamentoId: id, decisao: 'REJEITAR', motivo: 'x' } }))).code, 'invalid-argument');
  await h.adminReconciliarPagamento({ auth: { uid: 'staff1' }, data: { pagamentoId: id } });
  assert.equal(auditoria.at(-1).accao, 'PAGAMENTO_RECONCILIAR');
});

test('permissões: só administradores mexem em dinheiro', () => {
  assert.deepEqual(PERMISSOES.pagamentos, []);
  assert.equal(podeFazer({ admin: true }, 'pagamentos'), true);
  for (const p of ['moderador', 'parceiros', 'balcao']) assert.equal(podeFazer({ [p]: true }, 'pagamentos'), false);
});

// ============================================================================ fornecedores
test('fornecedor: simulado nunca serve em produção; http sem configuração também não', () => {
  assert.equal(escolherFornecedor({ fornecedor: 'simulado', ambiente: 'teste', segredoWebhook: 's' }).nome, 'simulado');
  assert.equal(escolherFornecedor({ segredoWebhook: 's' }).nome, 'simulado'); // omissão
  assert.throws(() => escolherFornecedor({ fornecedor: 'simulado', ambiente: 'producao', segredoWebhook: 's' }), /não estão disponíveis/);
  assert.throws(() => escolherFornecedor({ fornecedor: 'http', ambiente: 'producao' }), /não estão disponíveis/);
  assert.throws(() => escolherFornecedor({ fornecedor: 'desconhecido' }), /não estão disponíveis/);
  const http = escolherFornecedor({ fornecedor: 'http', ambiente: 'producao', urlBase: 'https://api.x.ao/v1/', apiKey: 'k', segredoWebhook: 's' });
  assert.equal(http.nome, 'http');
  assert.equal(http.simulado, false);
});

test('fornecedor http: pedidos com chave, idempotência e mapeamento de estados; erros definitivos vs temporários', async () => {
  const pedidos = [];
  let proxima = { ok: true, status: 200, json: async () => ({ id: 'F-1' }) };
  const fetchImpl = async (url, opcoes) => { pedidos.push({ url, opcoes }); return proxima; };
  const f = criarFornecedorHttp({ urlBase: 'https://api.x.ao/v1/', apiKey: 'chave', segredoWebhook: SEGREDO, entidade: '11223', fetchImpl });
  const e = await f.criarExpress({ pagamentoId: 'u1-pedido0001', valor: 1500, moeda: 'AOA', telefone: '923456789', expiraEmMs: AGORA, descricao: 'x' });
  assert.equal(e.referenciaFornecedor, 'F-1');
  assert.equal(pedidos[0].url, 'https://api.x.ao/v1/express/pedidos');
  assert.equal(pedidos[0].opcoes.headers.Authorization, 'Bearer chave');
  assert.equal(pedidos[0].opcoes.headers['Idempotency-Key'], 'u1-pedido0001');
  assert.equal(JSON.parse(pedidos[0].opcoes.body).amount, 1500);
  assert.equal(JSON.parse(pedidos[0].opcoes.body).phone, '244923456789');

  proxima = { ok: true, status: 200, json: async () => ({ id: 'F-2', referenceNumber: '123 456 789' }) };
  const ref = await f.criarReferencia({ pagamentoId: 'u1-pedido0002', valor: 1500, moeda: 'AOA', expiraEmMs: AGORA, descricao: 'x' });
  assert.deepEqual({ ...ref }, { referenciaFornecedor: 'F-2', entidade: '11223', numero: '123456789' }); // entidade de omissão

  proxima = { ok: true, status: 200, json: async () => ({ status: 'APPROVED', amount: 1500, currency: 'aoa' }) };
  assert.deepEqual({ ...(await f.consultar({ referenciaFornecedor: 'F-1' })) }, { estado: 'PAGO', valor: 1500, moeda: 'AOA', motivo: null });
  assert.equal(pedidos.at(-1).url, 'https://api.x.ao/v1/pagamentos/F-1');
  proxima = { ok: true, status: 200, json: async () => ({ status: 'DECLINED', reason: 'PIN errado' }) };
  assert.equal((await f.consultar({ referenciaFornecedor: 'F-1' })).estado, 'RECUSADO');
  proxima = { ok: true, status: 200, json: async () => ({ status: 'WAITING' }) };
  assert.equal((await f.consultar({ referenciaFornecedor: 'F-1' })).estado, 'PENDENTE');

  proxima = { ok: false, status: 422, json: async () => ({ message: 'telefone inválido' }) };
  const def = await uma(() => f.criarExpress({ pagamentoId: 'x', valor: 1, moeda: 'AOA', telefone: '1', expiraEmMs: AGORA, descricao: 'x' }));
  assert.equal(def.definitivo, true);
  proxima = { ok: false, status: 503, json: async () => { throw new Error('html'); } };
  assert.equal((await uma(() => f.consultar({ referenciaFornecedor: 'F-1' }))).definitivo, false);
  proxima = { ok: false, status: 429, json: async () => ({}) };
  assert.equal((await uma(() => f.consultar({ referenciaFornecedor: 'F-1' }))).definitivo, false);
  const rede = criarFornecedorHttp({ urlBase: 'https://x', apiKey: 'k', fetchImpl: async () => { throw new Error('ECONNRESET'); } });
  assert.equal((await uma(() => rede.consultar({ referenciaFornecedor: 'F' }))).definitivo, false);
  assert.throws(() => criarFornecedorHttp({ urlBase: '', apiKey: '' }), /mal configurado/);
  assert.equal(estadoDoFornecedor('paid'), 'PAGO');
  assert.equal(estadoDoFornecedor('expired'), 'EXPIRADO');
});

test('fornecedor http: webhook no formato do fornecedor e no formato genérico, assinatura verificada', () => {
  const f = criarFornecedorHttp({ urlBase: 'https://x', apiKey: 'k', segredoWebhook: SEGREDO, fetchImpl: async () => ({}) });
  const corpo = JSON.stringify({ id: 'evt-1', paymentId: 'F-9', merchantReference: 'u1-pedido0001', status: 'PAID', amount: 1500, currency: 'AOA' });
  const ev = f.lerEvento(corpo);
  assert.deepEqual({ ...ev, ocorridoEmMs: undefined }, {
    eventoId: 'evt-1', pagamentoId: 'u1-pedido0001', referenciaFornecedor: 'F-9', estado: 'PAGO', valor: 1500, moeda: 'AOA', motivo: null, ocorridoEmMs: undefined,
  });
  assert.equal(f.assinaturaValida(corpo, { 'x-assinatura': M.assinar(corpo, SEGREDO) }), true);
  assert.equal(f.assinaturaValida(corpo, { 'X-Assinatura': M.assinar(corpo, SEGREDO) }), true); // cabeçalhos sem distinção de maiúsculas
  assert.equal(f.assinaturaValida(`${corpo} `, { 'x-assinatura': M.assinar(corpo, SEGREDO) }), false);
  assert.equal(f.lerEvento('lixo'), null);
  assert.equal(f.lerEvento(JSON.stringify({ x: 1 })), null);
  assert.equal(f.lerEvento(JSON.stringify({ eventoId: 'a', pagamentoId: 'b', estado: 'VOLTEI' })), null);
});

// ============================================================================ notificações
test('notificações: confirmado, recusado, expirado, comprovativo rejeitado e reembolsos — uma por transição', async () => {
  const enviadas = [];
  const g = criarGatilhos({ db: criarBd(), notificacoes: { notificar: async n => { enviadas.push(n); return { resultado: 'ENVIADA' }; } }, log });
  const ev = (id, antes, depois) => ({ params: { id }, data: { before: { data: () => antes }, after: { data: () => depois } } });
  const base = { utilizadorId: 'u1', titulo: 'Subscrição Mensal', valor: 1500, estado: 'PENDENTE' };

  await g.aoActualizarPagamento(ev('p1', base, { ...base, estado: 'PAGO' }));
  await g.aoActualizarPagamento(ev('p2', base, { ...base, estado: 'RECUSADO', motivo: 'Saldo insuficiente' }));
  await g.aoActualizarPagamento(ev('p3', base, { ...base, estado: 'EXPIRADO' }));
  const rej = { ...base, comprovativo: { estado: 'REJEITADO', motivo: 'Ilegível', tentativas: 1 } };
  await g.aoActualizarPagamento(ev('p4', { ...base, comprovativo: { estado: 'EM_ANALISE' } }, rej));
  const pago = { ...base, estado: 'PAGO' };
  await g.aoActualizarPagamento(ev('p5', pago, { ...pago, reembolso: { estado: 'CONCLUIDO' } }));
  await g.aoActualizarPagamento(ev('p6', { ...pago, reembolso: { estado: 'SOLICITADO' } }, { ...pago, reembolso: { estado: 'REJEITADO', motivoDecisao: 'Já usaste' } }));
  assert.deepEqual(enviadas.map(n => n.tipo), ['PAGAMENTO_CONFIRMADO', 'PAGAMENTO_RECUSADO', 'PAGAMENTO_EXPIRADO', 'COMPROVATIVO_REJEITADO', 'REEMBOLSO_CONCLUIDO', 'REEMBOLSO_REJEITADO']);
  assert.equal(enviadas[0].chave, 'p1.PAGO');
  assert.equal(enviadas[1].dados.motivo, 'Saldo insuficiente');
  assert.equal(enviadas[3].dados.motivo, 'Ilegível');

  // Sem transição relevante (ex.: o utilizador cancelou, ou só mudou um campo): nada.
  const antes = enviadas.length;
  await g.aoActualizarPagamento(ev('p7', base, { ...base, estado: 'CANCELADO' }));
  await g.aoActualizarPagamento(ev('p7', base, { ...base, ultimaConsultaEm: new Date() }));
  await g.aoActualizarPagamento(ev('p7', null, base));
  assert.equal(enviadas.length, antes);
});

test('catálogo: tipos de pagamento abrem o estado do pagamento e não se desligam', () => {
  for (const tipo of ['PAGAMENTO_CONFIRMADO', 'PAGAMENTO_RECUSADO', 'PAGAMENTO_EXPIRADO', 'COMPROVATIVO_REJEITADO', 'REEMBOLSO_CONCLUIDO', 'REEMBOLSO_REJEITADO']) {
    const def = C.definicaoDe(tipo);
    assert.ok(def, tipo);
    assert.equal(def.ecra, 'ESTADO_PAGAMENTO');
    assert.deepEqual(def.parametros, ['pagamentoId']);
    assert.equal(def.preferencia, null);
    assert.equal(C.tipoPermitido({ notificacoesPush: false, notificarBeneficios: false }, tipo), true);
    const t = def.texto({ titulo: 'Subscrição Mensal', valor: 1500, motivo: 'x' });
    assert.ok(t.titulo && t.mensagem);
  }
  assert.match(C.definicaoDe('PAGAMENTO_CONFIRMADO').texto({ titulo: 'Plano', valor: 14000 }).mensagem, /14.000.Kz|14\u00A0000\u00A0Kz/);
});

test('novos pagamentos por transferência bancária já não são aceites (só Multicaixa Express e referência)', async () => {
  const ctx = montar();
  const semTransferencia = criarServicoPagamentos({
    db: ctx.bd, obterFornecedor: () => criarFornecedorSimulado({ segredoWebhook: 'segredo-de-teste', agora: () => AGORA }),
    origens: criarOrigens({ db: ctx.bd }), config: () => CFG, agora: () => AGORA, log: { log() {}, warn() {}, error() {} },
  });
  const r = await uma(() => semTransferencia.criar('u1', { origem: 'SUBSCRICAO', origemId: 'mensal', metodo: 'TRANSFERENCIA', pedidoId: PED(1) }));
  assert.equal(r.code, 'failed-precondition');
  assert.match(r.message, /já não é aceite/);
});
