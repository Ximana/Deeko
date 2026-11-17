'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { criarBd } = require('./bdFalsa');
const { criarServicoAdmin } = require('../admin/servico');
const { criarHandlersAdmin } = require('../admin/handlers');
const { criarHandlersPontos } = require('../pontuacao/handlers');
const { REGRAS_OMISSAO } = require('../pontuacao/regras');
const { criarUtilizador, criarActividade, preparar } = require('./ajudas');

const AGORA = Date.UTC(2026, 9, 30, 10, 0, 0);
const depois = dias => new Date(AGORA + dias * 86400000);

/** Firebase Auth em memória (só o que o back-office usa). */
function criarAuthFalso(contas = []) {
  const m = new Map(contas.map(c => [c.uid, { emailVerified: true, disabled: false, customClaims: {}, ...c }]));
  const revogados = [];
  const falha = () => Object.assign(new Error('auth/user-not-found'), { code: 'auth/user-not-found' });
  return {
    revogados,
    m,
    getUser: async uid => { if (!m.has(uid)) throw falha(); return { ...m.get(uid) }; },
    getUserByEmail: async e => { const c = [...m.values()].find(x => x.email === e); if (!c) throw falha(); return { ...c }; },
    setCustomUserClaims: async (uid, claims) => { m.get(uid).customClaims = claims; },
    revokeRefreshTokens: async uid => { revogados.push(uid); },
    updateUser: async (uid, p) => { Object.assign(m.get(uid), p); },
    listUsers: async () => ({ users: [...m.values()], pageToken: undefined }),
  };
}

const CONTAS = [
  { uid: 'chefe', email: 'chefe@deeko.ao', customClaims: { admin: true } },
  { uid: 'mod', email: 'mod@deeko.ao', customClaims: { moderador: true } },
  { uid: 'parc', email: 'parc@deeko.ao', customClaims: { parceiros: true } },
  { uid: 'ana', email: 'ana@ex.com' },
  { uid: 'bia', email: 'bia@ex.com' },
  { uid: 'novo', email: 'novo@deeko.ao', emailVerified: false },
];

function montar() {
  const ctx = preparar({ agoraMs: AGORA });
  const auth = criarAuthFalso(CONTAS);
  let n = 0;
  const servico = criarServicoAdmin({
    db: ctx.bd, auth, servicoPontos: ctx.servico, agora: ctx.agora, gerarId: () => `id${String(++n).padStart(8, '0')}`, ambiente: 'deeko-teste',
  });
  const h = criarHandlersAdmin({ auth, servico, ambiente: 'deeko-teste' });
  const pedido = (uid, data) => ({ auth: uid ? { uid, token: { admin: true } } : null, data }); // o token NÃO conta: vale o Auth ao vivo
  return { ...ctx, servicoPontos: ctx.servico, auth, servico, h, pedido };
}
const codigo = p => p.then(() => null, e => e.code);
const auditoria = bd => bd.listar('auditoria').sort((a, b) => a.id.localeCompare(b.id));

const desafioValido = (extra = {}) => ({
  titulo: 'Corre 30 km este mês', tipo: 'DISTANCIA', ambito: 'INDIVIDUAL', meta: 30,
  inicio: depois(-1).toISOString(), fim: depois(29).toISOString(), estado: 'ACTIVO', ...extra,
});
const parceiroValido = (extra = {}) => ({ nome: 'FitStore', categoria: 'DESPORTO', descricao: 'Loja', logo: { cor: '#e63946', icone: 'dumbbell' }, ...extra });
const recompensaValida = (parceiroId, extra = {}) => ({
  titulo: '10% desconto FitStore', pontosNecessarios: 300, categoria: 'DESCONTOS', parceiroId, estado: 'ACTIVO', ...extra,
});
const REGRAS_NOVAS = () => {
  const { versao, ...r } = structuredClone(REGRAS_OMISSAO);
  return r;
};

// ------------------------------------------------------------------ acesso
test('acesso: sem sessão, sem papel, conta desactivada ou claim retirada -> negado (o Auth ao vivo manda, não o token)', async () => {
  const { h, pedido, auth } = montar();
  assert.strictEqual(await codigo(h.adminEu(pedido(null, {}))), 'unauthenticated');
  assert.strictEqual(await codigo(h.adminEu(pedido('ana', {}))), 'permission-denied'); // token diz admin, Auth não
  auth.m.get('mod').disabled = true;
  assert.strictEqual(await codigo(h.adminEu(pedido('mod', {}))), 'permission-denied');
  const eu = await h.adminEu(pedido('chefe', {}));
  assert.deepStrictEqual(eu.papeis, { admin: true });
  assert.strictEqual(eu.ambiente, 'deeko-teste');
});

test('permissões por papel: parceiros só mexe em parceiros e recompensas; moderador não mexe em catálogo; só admin em desafios, planos e regras', async () => {
  const { h, pedido } = montar();
  const novoParceiro = u => h.adminGuardarEntidade(pedido(u, { tipo: 'parceiro', dados: parceiroValido() }));
  assert.strictEqual(await codigo(novoParceiro('parc')), null);
  assert.strictEqual(await codigo(novoParceiro('chefe')), null);
  assert.strictEqual(await codigo(novoParceiro('mod')), 'permission-denied');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'desafio', dados: desafioValido() }))), 'permission-denied');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'plano', dados: { id: 'x1' }, motivo: 'teste teste' }))), 'permission-denied');
  assert.strictEqual(await codigo(h.adminGuardarRegras(pedido('parc', { regras: REGRAS_NOVAS(), motivo: 'teste teste' }))), 'permission-denied');
  assert.strictEqual(await codigo(h.adminGuardarRegras(pedido('mod', { regras: REGRAS_NOVAS(), motivo: 'teste teste' }))), 'permission-denied');
  assert.strictEqual(await codigo(h.adminListarEquipa(pedido('mod', {}))), 'permission-denied');
  assert.strictEqual(await codigo(h.adminDefinirPapeis(pedido('mod', { uid: 'ana', papeis: { admin: true }, motivo: 'teste teste' }))), 'permission-denied');
});

// ------------------------------------------------------------------ catálogo
test('desafio: cria, edita (versão sobe) e CADA alteração fica na auditoria com antes/depois e quem fez', async () => {
  const { h, pedido, bd } = montar();
  const c = await h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', dados: desafioValido(), motivo: 'Desafio de Novembro' }));
  assert.strictEqual(c.resultado, 'CRIADO');
  const doc = bd.ler(`desafios/${c.id}`);
  assert.strictEqual(doc.unidade, 'km');
  assert.strictEqual(doc.versao, 1);
  assert.deepStrictEqual(doc.tiposActividade, ['CAMINHADA', 'CICLISMO', 'CORRIDA']);
  assert.strictEqual(doc.actualizadoPor, 'back-office'); // o uid do admin NÃO vai para um documento que toda a app lê

  const e = await h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', id: c.id, dados: desafioValido({ meta: 40 }) }));
  assert.strictEqual(e.resultado, 'ACTUALIZADO');
  assert.strictEqual(bd.ler(`desafios/${c.id}`).versao, 2);

  const log = auditoria(bd);
  assert.strictEqual(log.length, 2);
  assert.strictEqual(log[0].accao, 'DESAFIO_CRIAR');
  assert.strictEqual(log[0].antes, null);
  assert.strictEqual(log[1].accao, 'DESAFIO_EDITAR');
  assert.deepStrictEqual(log[1].alterados, ['meta']);
  assert.strictEqual(log[1].antes.meta, 30);
  assert.strictEqual(log[1].depois.meta, 40);
  assert.strictEqual(log[1].atorUid, 'chefe');
  assert.strictEqual(log[1].atorEmail, 'chefe@deeko.ao');
  assert.strictEqual(log[1].ambiente, 'deeko-teste');
  assert.strictEqual(log[1].resultado, 'CONCLUIDO');
  assert.ok(log[1].quando instanceof Date);
});

test('reenviar o mesmo conteúdo não cria versão nem entrada de auditoria', async () => {
  const { h, pedido, bd } = montar();
  const c = await h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', dados: desafioValido() }));
  const r = await h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', id: c.id, dados: desafioValido() }));
  assert.strictEqual(r.resultado, 'SEM_ALTERACOES');
  assert.strictEqual(bd.ler(`desafios/${c.id}`).versao, 1);
  assert.strictEqual(auditoria(bd).length, 1);
});

test('desafio: dados inválidos são RECUSADOS (nada é corrigido em silêncio) e nada fica escrito nem auditado', async () => {
  const { h, pedido, bd } = montar();
  const tentar = extra => codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', dados: desafioValido(extra) })));
  assert.strictEqual(await tentar({ titulo: 'ab' }), 'invalid-argument');
  assert.strictEqual(await tentar({ tipo: 'VOAR' }), 'invalid-argument');
  assert.strictEqual(await tentar({ meta: 0 }), 'invalid-argument');
  assert.strictEqual(await tentar({ meta: -5 }), 'invalid-argument');
  assert.strictEqual(await tentar({ meta: 'muitos' }), 'invalid-argument');
  assert.strictEqual(await tentar({ tipo: 'NUMERO_ACTIVIDADES', meta: 2.5 }), 'invalid-argument'); // inteiro
  assert.strictEqual(await tentar({ fim: depois(-2).toISOString() }), 'invalid-argument'); // fim < início
  assert.strictEqual(await tentar({ fim: depois(-0.5).toISOString() }), 'invalid-argument'); // activo mas já terminou
  assert.strictEqual(await tentar({ inicio: depois(0).toISOString(), fim: depois(800).toISOString() }), 'invalid-argument'); // > 366 dias
  assert.strictEqual(await tentar({ tiposActividade: ['NATACAO'] }), 'invalid-argument');
  assert.strictEqual(await tentar({ pontosBonus: -1 }), 'invalid-argument');
  assert.strictEqual(await tentar({ inicio: 'ontem' }), 'invalid-argument');
  assert.strictEqual(bd.listar('desafios').length, 0);
  assert.strictEqual(bd.listar('auditoria').length, 0);
  // rascunho com a data de fim no passado é permitido (ainda não está activo)
  assert.strictEqual(await tentar({ estado: 'RASCUNHO', fim: depois(-0.5).toISOString() }), null);
});

test('editar um id que não existe -> not-found; criar com id repetido de plano -> already-exists', async () => {
  const { h, pedido } = montar();
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', id: 'nao-existe', dados: desafioValido() }))), 'not-found');
  const plano = { id: 'mensal', nome: 'Mensal', duracaoDias: 30, preco: 1500 };
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'plano', dados: plano, motivo: 'Preço de arranque' }))), null);
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'plano', dados: plano, motivo: 'Preço de arranque' }))), 'already-exists');
});

test('id com "/" é recusado (não escreve noutro caminho)', async () => {
  const { h, pedido, bd } = montar();
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', id: 'a/b', dados: desafioValido() }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('chefe', { tipo: 'desafio', id: '../x', motivo: 'teste teste' }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'colecaoInventada', dados: {} }))), 'invalid-argument');
  assert.strictEqual(bd.docs.size, 0);
});

test('parceiro e recompensa: o parceiro tem de existir e estar activo; só https; cor no formato certo', async () => {
  const { h, pedido, bd } = montar();
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', dados: recompensaValida('fantasma') }))), 'failed-precondition');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', dados: parceiroValido({ logoUrl: 'http://x.com/a.png' }) }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', dados: parceiroValido({ logoUrl: 'javascript:alert(1)' }) }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', dados: parceiroValido({ logo: { cor: 'vermelho', icone: 'x1' } }) }))), 'invalid-argument');

  const p = await h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', dados: parceiroValido({ logoUrl: 'https://cdn.exemplo.com/logo.png' }) }));
  assert.strictEqual(bd.ler(`parceiros/${p.id}`).logo.cor, '#E63946');
  const r = await h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', dados: recompensaValida(p.id) }));
  assert.strictEqual(r.resultado, 'CRIADO');

  await h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', id: p.id, dados: parceiroValido({ estado: 'INACTIVO' }) }));
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', dados: recompensaValida(p.id) }))), 'failed-precondition');
  // rascunho de um parceiro inactivo pode existir
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', dados: recompensaValida(p.id, { estado: 'RASCUNHO' }) }))), null);
});

test('recompensa: pontos inteiros >= 1, stock inteiro ou vazio (sem limite)', async () => {
  const { h, pedido } = montar();
  const p = await h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', dados: parceiroValido() }));
  const tentar = extra => codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', dados: recompensaValida(p.id, extra) })));
  assert.strictEqual(await tentar({ pontosNecessarios: 0 }), 'invalid-argument');
  assert.strictEqual(await tentar({ pontosNecessarios: 10.5 }), 'invalid-argument');
  assert.strictEqual(await tentar({ stock: -1 }), 'invalid-argument');
  assert.strictEqual(await tentar({ stock: 20 }), null);
  assert.strictEqual(await tentar({ stock: null, titulo: 'Sem limite' }), null);
});

test('plano: motivo OBRIGATÓRIO (preços), id válido, moeda sempre AOA, não se elimina', async () => {
  const { h, pedido, bd } = montar();
  const dados = { id: 'mensal', nome: 'Mensal', duracaoDias: 30, preco: 1500, moeda: 'USD' };
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'plano', dados }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'plano', dados, motivo: 'abc' }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'plano', dados: { ...dados, id: 'Mensal Já' }, motivo: 'Preço de arranque' }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('chefe', { tipo: 'plano', dados: { ...dados, preco: -1 }, motivo: 'Preço de arranque' }))), 'invalid-argument');
  assert.strictEqual(bd.listar('planosSubscricao').length, 0);

  await h.adminGuardarEntidade(pedido('chefe', { tipo: 'plano', dados, motivo: 'Preço de arranque' }));
  assert.strictEqual(bd.ler('planosSubscricao/mensal').moeda, 'AOA');
  await h.adminGuardarEntidade(pedido('chefe', { tipo: 'plano', id: 'mensal', dados: { ...dados, preco: 1800 }, motivo: 'Inflação' }));
  const e = auditoria(bd).at(-1);
  assert.strictEqual(e.accao, 'PLANO_EDITAR');
  assert.strictEqual(e.motivo, 'Inflação');
  assert.deepStrictEqual(e.alterados, ['preco']);
  assert.strictEqual(e.antes.preco, 1500);
  assert.strictEqual(e.depois.preco, 1800);
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('chefe', { tipo: 'plano', id: 'mensal', motivo: 'Já não serve' }))), 'failed-precondition');
});

test('eliminar: motivo obrigatório; não elimina activos; parceiro com recompensas fica; fica auditado', async () => {
  const { h, pedido, bd } = montar();
  const p = await h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', dados: parceiroValido() }));
  const r = await h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', dados: recompensaValida(p.id) }));

  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id }))), 'invalid-argument'); // sem motivo
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id, motivo: 'Já não existe' }))), 'failed-precondition'); // activa
  await h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id, dados: recompensaValida(p.id, { estado: 'INACTIVO' }) }));
  await h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', id: p.id, dados: parceiroValido({ estado: 'INACTIVO' }) }));
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('parc', { tipo: 'parceiro', id: p.id, motivo: 'Saiu da rede' }))), 'failed-precondition'); // ainda tem recompensas

  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id, motivo: 'Já não existe' }))), null);
  assert.strictEqual(bd.ler(`recompensas/${r.id}`), undefined);
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('parc', { tipo: 'parceiro', id: p.id, motivo: 'Saiu da rede' }))), null);

  const log = auditoria(bd);
  assert.deepStrictEqual(log.slice(-2).map(x => x.accao), ['RECOMPENSA_ELIMINAR', 'PARCEIRO_ELIMINAR']);
  assert.strictEqual(log.at(-2).depois, null);
  assert.strictEqual(log.at(-2).antes.titulo, '10% desconto FitStore');
});

test('Fase 10: recompensa guarda limite/validade; resgatada ou com operadores não se elimina; stock e contador do servidor sobrevivem à edição', async () => {
  const { h, pedido, bd } = montar();
  const p = await h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', dados: parceiroValido({ patrocinio: { activo: true, fim: depois(10).toISOString(), tiposActividade: ['CORRIDA'] } }) }));
  assert.strictEqual(bd.ler(`parceiros/${p.id}`).patrocinioActivo, true);
  const r = await h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', dados: recompensaValida(p.id, { stock: 5, limitePorUtilizador: 2, validadeResgateDias: 15 }) }));
  assert.strictEqual(bd.ler(`recompensas/${r.id}`).limitePorUtilizador, 2);
  assert.strictEqual(bd.ler(`recompensas/${r.id}`).validadeResgateDias, 15);
  assert.strictEqual(await codigo(h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', dados: recompensaValida(p.id, { validadeResgateDias: 0 }) }))), 'invalid-argument');
  // o servidor mexeu no contador: a edição do back-office não o apaga
  bd.escrever(`recompensas/${r.id}`, { ...bd.ler(`recompensas/${r.id}`), numResgates: 3 });
  await h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id, dados: recompensaValida(p.id, { stock: 4, titulo: 'Novo título' }) }));
  assert.strictEqual(bd.ler(`recompensas/${r.id}`).numResgates, 3);
  // stock editado com o formulário aberto durante um resgate: aplica-se a diferença, não o valor antigo
  bd.escrever(`recompensas/${r.id}`, { ...bd.ler(`recompensas/${r.id}`), stock: 3 }); // alguém resgatou 1 (de 4 para 3)
  await h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id, dados: recompensaValida(p.id, { stock: 14, stockBase: 4, titulo: 'Novo título' }) })); // admin juntou +10
  assert.strictEqual(bd.ler(`recompensas/${r.id}`).stock, 13);
  await h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id, dados: recompensaValida(p.id, { stock: 3, stockBase: 3, titulo: 'Novo título' }) }));
  assert.strictEqual(bd.ler(`recompensas/${r.id}`).stock, 13, 'gravar sem mexer no stock não repõe o valor antigo');
  // inactiva + com resgates: fica
  await h.adminGuardarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id, dados: recompensaValida(p.id, { estado: 'INACTIVO' }) }));
  bd.escrever('resgates/ana-pedido0001', { recompensaId: r.id, utilizadorId: 'ana', estado: 'UTILIZADO' });
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('parc', { tipo: 'recompensa', id: r.id, motivo: 'Limpeza geral' }))), 'failed-precondition');
  // parceiro com operadores: fica
  await h.adminGuardarEntidade(pedido('parc', { tipo: 'parceiro', id: p.id, dados: parceiroValido({ estado: 'INACTIVO' }) }));
  bd.apagar?.(`recompensas/${r.id}`);
  bd.escrever(`parceiros/${p.id}/operadores/op1`, { uid: 'op1', activo: true });
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('parc', { tipo: 'parceiro', id: p.id, motivo: 'Saiu da rede' }))), 'failed-precondition');
});

test('Fase 10: «Equipa» não atribui nem retira o papel `balcao` (vem de ser operador de parceiro)', async () => {
  const { h, pedido, auth } = montar();
  auth.m.get('ana').customClaims = { balcao: true };
  assert.strictEqual(await codigo(h.adminDefinirPapeis(pedido('chefe', { uid: 'ana', papeis: { balcao: true }, motivo: 'Teste teste' }))), 'invalid-argument');
  await h.adminDefinirPapeis(pedido('chefe', { uid: 'ana', papeis: { moderador: true }, motivo: 'Entrou na equipa' }));
  assert.deepStrictEqual(auth.m.get('ana').customClaims, { balcao: true, moderador: true });
  await h.adminDefinirPapeis(pedido('chefe', { uid: 'ana', papeis: {}, motivo: 'Saiu da equipa' }));
  assert.deepStrictEqual(auth.m.get('ana').customClaims, { balcao: true });
});

test('desafio com participantes não se elimina (arquiva-se)', async () => {
  const { h, pedido, bd } = montar();
  const c = await h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', dados: desafioValido({ estado: 'RASCUNHO' }) }));
  bd.escrever(`desafios/${c.id}`, { ...bd.ler(`desafios/${c.id}`), numParticipantes: 12 });
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('chefe', { tipo: 'desafio', id: c.id, motivo: 'Engano nosso' }))), 'failed-precondition');
});

// ------------------------------------------------------------------ regras de pontuação
test('regras de pontuação: motivo obrigatório, versão sobe SEMPRE, "antes" = o que estava em vigor, auditoria completa', async () => {
  const { h, pedido, bd } = montar();
  const novas = REGRAS_NOVAS();
  novas.pontosPorKm.CORRIDA = 25;

  assert.strictEqual(await codigo(h.adminGuardarRegras(pedido('chefe', { regras: novas }))), 'invalid-argument');
  const r = await h.adminGuardarRegras(pedido('chefe', { regras: novas, motivo: 'Incentivar a corrida' }));
  assert.strictEqual(r.resultado, 'ACTUALIZADO');
  assert.strictEqual(r.versao, 2);
  const doc = bd.ler('configuracao/regrasPontuacao');
  assert.strictEqual(doc.versao, 2);
  assert.strictEqual(doc.pontosPorKm.CORRIDA, 25);
  assert.strictEqual(doc.actualizadoPor, 'back-office');

  const log = auditoria(bd);
  assert.strictEqual(log.length, 1);
  assert.strictEqual(log[0].accao, 'REGRAS_PONTUACAO_EDITAR');
  assert.strictEqual(log[0].motivo, 'Incentivar a corrida');
  assert.strictEqual(log[0].antes.pontosPorKm.CORRIDA, 20); // valor por omissão em vigor (documento ainda não existia)
  assert.strictEqual(log[0].depois.pontosPorKm.CORRIDA, 25);
  assert.deepStrictEqual(log[0].alterados, ['pontosPorKm']);

  // a 2.ª alteração sobe para 3
  novas.limites.pontosMaxPorDia = 5000;
  const r2 = await h.adminGuardarRegras(pedido('chefe', { regras: novas, motivo: 'Subir o tecto diário' }));
  assert.strictEqual(r2.versao, 3);
  assert.deepStrictEqual(auditoria(bd).at(-1).alterados, ['limites']);

  // o mesmo conteúdo outra vez: nada
  assert.strictEqual((await h.adminGuardarRegras(pedido('chefe', { regras: novas, motivo: 'Sem mudança' }))).resultado, 'SEM_ALTERACOES');
  assert.strictEqual(bd.ler('configuracao/regrasPontuacao').versao, 3);
  assert.strictEqual(auditoria(bd).length, 2);
});

test('regras de pontuação: valores inválidos são recusados (a Function nunca os "corrige"), e o documento fica como estava', async () => {
  const { h, pedido, bd } = montar();
  const mau = alteracao => { const r = REGRAS_NOVAS(); alteracao(r); return r; };
  const casos = [
    mau(r => { r.pontosPorKm.CORRIDA = 1000000; }),
    mau(r => { r.pontosPorKm.CORRIDA = -1; }),
    mau(r => { r.pontosPorKm.CORRIDA = 'vinte'; }),
    mau(r => { delete r.pontosPorKm.CICLISMO; }),
    mau(r => { r.pontosPorMinuto = 101; }),
    mau(r => { r.pontosPorConsistencia.diasSeguidosMinimo = 0; }),
    mau(r => { r.pontosPorConsistencia.diasSeguidosMinimo = 2.5; }),
    mau(r => { r.bonusActividadePatrocinada.multiplicador = 0.5; }),
    mau(r => { r.sinalizadas.pagaTempo = 'sim'; }),
    mau(r => { r.limites.pontosMaxPorDia = 0; }),
    mau(r => { r.limites.pontosMaxPorActividade = 9000; r.limites.pontosMaxPorDia = 4000; }), // actividade > dia
    mau(r => { r.qualquerCoisa = 1; }),
    mau(r => { delete r.limites; }),
  ];
  for (const regras of casos) {
    assert.strictEqual(await codigo(h.adminGuardarRegras(pedido('chefe', { regras, motivo: 'Teste de rejeição' }))), 'invalid-argument', JSON.stringify(regras).slice(0, 80));
  }
  assert.strictEqual(bd.ler('configuracao/regrasPontuacao'), undefined);
  assert.strictEqual(bd.listar('auditoria').length, 0);
});

// ------------------------------------------------------------------ papéis
test('papéis: admin atribui, o Auth guarda só os flags dos papéis (mantém outras claims), revoga sessões e audita PENDENTE -> CONCLUIDO', async () => {
  const { h, pedido, bd, auth } = montar();
  auth.m.get('ana').customClaims = { outra: 'x' };
  const r = await h.adminDefinirPapeis(pedido('chefe', { email: 'ana@ex.com', papeis: { moderador: true, parceiros: true }, motivo: 'Entrou na equipa' }));
  assert.strictEqual(r.resultado, 'ACTUALIZADO');
  assert.deepStrictEqual(auth.m.get('ana').customClaims, { outra: 'x', moderador: true, parceiros: true });
  assert.deepStrictEqual(auth.revogados, ['ana']);
  const e = auditoria(bd).at(-1);
  assert.strictEqual(e.accao, 'PAPEIS_DEFINIR');
  assert.strictEqual(e.resultado, 'CONCLUIDO');
  assert.deepStrictEqual(e.antes, { papeis: {} });
  assert.deepStrictEqual(e.depois, { papeis: { moderador: true, parceiros: true } });
  assert.strictEqual(e.extra.alvoEmail, 'ana@ex.com');

  const equipa = await h.adminListarEquipa(pedido('chefe', {}));
  assert.deepStrictEqual(equipa.equipa.map(x => x.email), ['ana@ex.com', 'chefe@deeko.ao', 'mod@deeko.ao', 'parc@deeko.ao']);
});

test('papéis: não retiras o teu próprio admin; email por verificar não recebe acesso; papéis desconhecidos recusados', async () => {
  const { h, pedido, auth } = montar();
  assert.strictEqual(await codigo(h.adminDefinirPapeis(pedido('chefe', { uid: 'chefe', papeis: { moderador: true }, motivo: 'Teste teste' }))), 'failed-precondition');
  assert.strictEqual(await codigo(h.adminDefinirPapeis(pedido('chefe', { uid: 'novo', papeis: { admin: true }, motivo: 'Teste teste' }))), 'failed-precondition');
  assert.strictEqual(await codigo(h.adminDefinirPapeis(pedido('chefe', { uid: 'ana', papeis: { superadmin: true }, motivo: 'Teste teste' }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminDefinirPapeis(pedido('chefe', { uid: 'ana', papeis: { admin: true } }))), 'invalid-argument'); // sem motivo
  assert.strictEqual(await codigo(h.adminDefinirPapeis(pedido('chefe', { email: 'ninguem@ex.com', papeis: { admin: true }, motivo: 'Teste teste' }))), 'not-found');
  assert.deepStrictEqual(auth.m.get('chefe').customClaims, { admin: true });
  // dar admin a outra pessoa é possível e retirar a essa pessoa também
  await h.adminDefinirPapeis(pedido('chefe', { uid: 'bia', papeis: { admin: true }, motivo: 'Segunda chave' }));
  assert.strictEqual(auth.m.get('bia').customClaims.admin, true);
  await h.adminDefinirPapeis(pedido('chefe', { uid: 'bia', papeis: {}, motivo: 'Saiu da equipa' }));
  assert.deepStrictEqual(auth.m.get('bia').customClaims, {});
});

test('papéis: se o Auth falhar, a auditoria fica FALHOU (a tentativa nunca desaparece)', async () => {
  const { h, pedido, bd, auth } = montar();
  auth.setCustomUserClaims = async () => { throw new Error('serviço indisponível'); };
  await assert.rejects(h.adminDefinirPapeis(pedido('chefe', { uid: 'ana', papeis: { moderador: true }, motivo: 'Entrou na equipa' })), /indisponível/);
  const e = auditoria(bd).at(-1);
  assert.strictEqual(e.resultado, 'FALHOU');
  assert.match(e.erro, /indisponível/);
});

// ------------------------------------------------------------------ utilizadores
test('desactivar conta: moderador pode; Auth desactivado + sessões revogadas + marca no perfil + auditoria; reactivar reverte', async () => {
  const { h, pedido, bd, auth } = montar();
  criarUtilizador(bd, 'ana', { email: 'ana@ex.com' });
  const r = await h.adminDefinirUtilizadorActivo(pedido('mod', { uid: 'ana', activo: false, motivo: 'Fraude confirmada' }));
  assert.strictEqual(r.resultado, 'DESACTIVADA');
  assert.strictEqual(auth.m.get('ana').disabled, true);
  assert.deepStrictEqual(auth.revogados, ['ana']);
  assert.strictEqual(bd.ler('utilizadores/ana').desactivada, true);
  const e = auditoria(bd).at(-1);
  assert.strictEqual(e.accao, 'UTILIZADOR_DESACTIVAR');
  assert.strictEqual(e.atorUid, 'mod');
  assert.deepStrictEqual(e.alterados, ['desactivada']);

  assert.strictEqual((await h.adminDefinirUtilizadorActivo(pedido('mod', { uid: 'ana', activo: false, motivo: 'Outra vez' }))).resultado, 'SEM_ALTERACOES');
  const a = await h.adminDefinirUtilizadorActivo(pedido('mod', { uid: 'ana', activo: true, motivo: 'Recurso aceite' }));
  assert.strictEqual(a.resultado, 'ACTIVADA');
  assert.strictEqual(auth.m.get('ana').disabled, false);
  assert.strictEqual(bd.ler('utilizadores/ana').desactivada, false);
});

test('desactivar conta: sem motivo não; a si próprio não; contas da equipa não; conta inexistente não', async () => {
  const { h, pedido } = montar();
  assert.strictEqual(await codigo(h.adminDefinirUtilizadorActivo(pedido('mod', { uid: 'ana', activo: false }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminDefinirUtilizadorActivo(pedido('mod', { uid: 'mod', activo: false, motivo: 'Teste teste' }))), 'failed-precondition');
  assert.strictEqual(await codigo(h.adminDefinirUtilizadorActivo(pedido('mod', { uid: 'chefe', activo: false, motivo: 'Teste teste' }))), 'failed-precondition');
  assert.strictEqual(await codigo(h.adminDefinirUtilizadorActivo(pedido('mod', { uid: 'fantasma', activo: false, motivo: 'Teste teste' }))), 'not-found');
  assert.strictEqual(await codigo(h.adminDefinirUtilizadorActivo(pedido('parc', { uid: 'ana', activo: false, motivo: 'Teste teste' }))), 'permission-denied');
});

test('consultar utilizadores: por nome (prefixo, com e sem maiúsculas), email e uid; ficha com NIF e contacto MASCARADOS e consulta auditada', async () => {
  const { h, pedido, bd } = montar();
  criarUtilizador(bd, 'ana', { nome: 'Ana Costa', email: 'ana@ex.com', nif: '005123456LA041', contacto: '+244923456789', cidade: 'Luanda', saldoPontos: 120, criadoEm: new Date(AGORA - 5000) });
  criarUtilizador(bd, 'bia', { nome: 'Bia Silva', email: 'bia@ex.com', criadoEm: new Date(AGORA - 1000) });

  assert.deepStrictEqual((await h.adminConsultarUtilizadores(pedido('mod', { termo: 'Ana' }))).utilizadores.map(u => u.uid), ['ana']);
  assert.deepStrictEqual((await h.adminConsultarUtilizadores(pedido('mod', { termo: 'ana c' }))).utilizadores.map(u => u.uid), ['ana']);
  assert.deepStrictEqual((await h.adminConsultarUtilizadores(pedido('mod', { termo: 'bia@ex.com' }))).utilizadores.map(u => u.uid), ['bia']);
  assert.deepStrictEqual((await h.adminConsultarUtilizadores(pedido('mod', { termo: '' }))).utilizadores.map(u => u.uid), ['bia', 'ana']); // mais recentes primeiro
  assert.strictEqual((await h.adminConsultarUtilizadores(pedido('mod', { termo: 'Zé' }))).utilizadores.length, 0);
  assert.strictEqual(await codigo(h.adminConsultarUtilizadores(pedido('parc', { termo: 'Ana' }))), 'permission-denied');

  bd.escrever('utilizadores/ana/diasActivos/2026-10-29', { dia: '2026-10-29', n: 2, pontos: 3900, km: 12 });
  bd.escrever('utilizadores/ana/transaccoes/t1', { tipo: 'GANHO_ACTIVIDADE', pontos: 104, saldoApos: 104, seq: 1, descricao: 'Kibidi', ocorreuEm: new Date(AGORA) });
  const ficha = await h.adminDetalheUtilizador(pedido('mod', { uid: 'ana' }));
  assert.match(ficha.nifMascarado, /^\*{10}A041$/);
  assert.ok(!JSON.stringify(ficha).includes('005123456LA'));
  assert.ok(!JSON.stringify(ficha).includes('923456789'));
  assert.match(ficha.contactoMascarado, /^\+244 \*\*\* \*\*\* 789$/);
  assert.strictEqual(ficha.diasActivos[0].pontos, 3900);
  assert.strictEqual(ficha.movimentos[0].descricao, 'Kibidi');
  assert.strictEqual(ficha.conta.desactivada, false);
  assert.strictEqual(auditoria(bd).at(-1).accao, 'UTILIZADOR_CONSULTAR');
  assert.strictEqual(await codigo(h.adminDetalheUtilizador(pedido('mod', { uid: 'nao-existe' }))), 'not-found');
});

test('ajustar pontos: só admin, motivo obrigatório, entra no LIVRO (AJUSTE_ADMIN), idempotente e auditado', async () => {
  const { h, pedido, bd, servicoPontos } = montar();
  criarUtilizador(bd, 'ana', { saldoPontos: 50 });
  assert.strictEqual(await codigo(h.adminAjustarPontos(pedido('mod', { uid: 'ana', pontos: 10, motivo: 'Teste teste' }))), 'permission-denied');
  assert.strictEqual(await codigo(h.adminAjustarPontos(pedido('chefe', { uid: 'ana', pontos: 10 }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminAjustarPontos(pedido('chefe', { uid: 'ana', pontos: 0, motivo: 'Teste teste' }))), 'invalid-argument');
  assert.strictEqual(await codigo(h.adminAjustarPontos(pedido('chefe', { uid: 'fantasma', pontos: 10, motivo: 'Teste teste' }))), 'not-found');

  const r = await h.adminAjustarPontos(pedido('chefe', { uid: 'ana', pontos: 100, motivo: 'Compensação por erro do sistema' }));
  assert.strictEqual(r.saldo, 150);
  assert.strictEqual(bd.ler('utilizadores/ana').saldoPontos, 150);
  const mov = bd.listar('utilizadores/ana/transaccoes');
  assert.strictEqual(mov.length, 1);
  assert.strictEqual(mov[0].tipo, 'AJUSTE_ADMIN');
  assert.strictEqual(mov[0].referencia.auditoriaId, r.auditoriaId);
  const e = bd.ler(`auditoria/${r.auditoriaId}`);
  assert.strictEqual(e.accao, 'PONTOS_AJUSTAR');
  assert.strictEqual(e.extra.pontos, 100);
  assert.strictEqual(e.resultado, 'CONCLUIDO');
  // reenviar o MESMO movimento (mesmo idUnico = id da auditoria) não duplica
  const repetido = await servicoPontos.registarMovimento({ uid: 'ana', tipo: 'AJUSTE_ADMIN', pontos: 100, idUnico: r.auditoriaId, descricao: 'x' });
  assert.strictEqual(repetido.resultado, 'JA_REGISTADO');
  assert.strictEqual(bd.ler('utilizadores/ana').saldoPontos, 150);
});

// ------------------------------------------------------------------ actividades sinalizadas (Fase 4 + 5)
test('rever actividade sinalizada: moderador pode (aprovar com nota), parceiros não; fica auditado (também as que falham)', async () => {
  const ctx = montar();
  criarUtilizador(ctx.bd, 'ana');
  const T0 = Date.UTC(2026, 9, 29, 7, 0, 0);
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0, declarado: { contadoresGps: { recebidos: 361, ficticios: 2 } } });
  assert.strictEqual((await ctx.servicoPontos.processarActividade(a.id)).resultado, 'SINALIZADA');

  const { obterPapeis, exigirPermissao } = require('../admin/papeis');
  const pontosH = criarHandlersPontos({
    servico: ctx.servicoPontos,
    agora: ctx.agora,
    log: { info() {}, warn() {}, error() {} },
    autorizar: async (request, nivel) => {
      const ator = await obterPapeis(ctx.auth, request);
      exigirPermissao(ator, nivel === 'admin' ? 'regras' : 'actividades');
      return ator;
    },
    auditar: ctx.servico.auditar,
  });
  const data = { actividadeId: a.id, decisao: 'APROVAR', nota: 'Confirmado com o atleta' };
  assert.strictEqual(await codigo(pontosH.reavaliarActividade(ctx.pedido('parc', data))), 'permission-denied');
  assert.strictEqual(await codigo(pontosH.reavaliarActividade(ctx.pedido(null, data))), 'unauthenticated');
  assert.strictEqual(await codigo(pontosH.reavaliarActividade(ctx.pedido('mod', { ...data, nota: '' }))), 'invalid-argument');
  assert.strictEqual(auditoria(ctx.bd).length, 0); // pedidos recusados antes de agir: nada a auditar

  const r = await pontosH.reavaliarActividade(ctx.pedido('mod', data));
  assert.strictEqual(r.resultado, 'VALIDA');
  assert.strictEqual(ctx.bd.ler(`actividades/${a.id}`).estadoValidacao, 'VALIDA');
  const e = auditoria(ctx.bd).at(-1);
  assert.strictEqual(e.accao, 'ACTIVIDADE_APROVAR');
  assert.strictEqual(e.entidadeId, a.id);
  assert.strictEqual(e.atorUid, 'mod');
  assert.strictEqual(e.motivo, 'Confirmado com o atleta');
  assert.strictEqual(e.resultado, 'CONCLUIDO');

  // uma decisão que não se aplica fica registada como FALHOU
  assert.strictEqual(await codigo(pontosH.reavaliarActividade(ctx.pedido('mod', { actividadeId: 'ana-fantasma', decisao: 'REJEITAR', nota: 'Não existe' }))), 'not-found');
  assert.strictEqual(auditoria(ctx.bd).at(-1).resultado, 'FALHOU');

  // corrigir saldo é só de admin e fica auditado; só ver não audita
  assert.strictEqual(await codigo(pontosH.auditarSaldoUtilizador(ctx.pedido('mod', { uid: 'ana', corrigir: true }))), 'permission-denied');
  const antes = auditoria(ctx.bd).length;
  await pontosH.auditarSaldoUtilizador(ctx.pedido('chefe', { uid: 'ana' }));
  assert.strictEqual(auditoria(ctx.bd).length, antes);
  await pontosH.auditarSaldoUtilizador(ctx.pedido('chefe', { uid: 'ana', corrigir: true }));
  assert.strictEqual(auditoria(ctx.bd).at(-1).accao, 'SALDO_CORRIGIR');
});

// ------------------------------------------------------------------ Fase 6: desafios e conquistas
const conquistaValida = (extra = {}) => ({ titulo: 'Primeira actividade', icone: 'flag', tipo: 'TOTAL_ACTIVIDADES', limiar: 1, estado: 'ACTIVO', ...extra });

test('conquistas: só administradores; valida tipo, limiar e ícone; auditoria', async () => {
  const { h, pedido, bd } = montar();
  const criar = (uid, dados) => h.adminGuardarEntidade(pedido(uid, { tipo: 'conquista', dados }));
  assert.strictEqual(await codigo(criar('mod', conquistaValida())), 'permission-denied');
  assert.strictEqual(await codigo(criar('parc', conquistaValida())), 'permission-denied');
  assert.strictEqual(await codigo(criar('chefe', conquistaValida({ tipo: 'XPTO' }))), 'invalid-argument');
  assert.strictEqual(await codigo(criar('chefe', conquistaValida({ limiar: 0 }))), 'invalid-argument');
  assert.strictEqual(await codigo(criar('chefe', conquistaValida({ tipo: 'TOTAL_ACTIVIDADES', limiar: 2.5 }))), 'invalid-argument'); // inteiro
  assert.strictEqual(await codigo(criar('chefe', conquistaValida({ icone: 'ícone-inventado' }))), 'invalid-argument');
  const r = await criar('chefe', conquistaValida({ tipo: 'DISTANCIA_TOTAL', limiar: 10.5 }));
  assert.strictEqual(r.resultado, 'CRIADO');
  const doc = bd.ler(`conquistas/${r.id}`);
  assert.strictEqual(doc.unidade, 'km');
  assert.strictEqual(doc.limiar, 10.5);
  assert.ok(auditoria(bd).some(a => a.accao === 'CONQUISTA_CRIAR'));
});

test('desafio com participantes: tipo, meta, âmbito, início e tipos ficam bloqueados; título, fim e bónus não', async () => {
  const { h, pedido, bd } = montar();
  const r = await h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', dados: desafioValido() }));
  bd.escrever(`desafios/${r.id}`, { ...bd.ler(`desafios/${r.id}`), numParticipantes: 3, numConcluidos: 1, progressoEquipa: 12 });
  const editar = extra => h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', id: r.id, dados: { ...desafioValido(), ...extra } }));
  assert.strictEqual(await codigo(editar({ meta: 10 })), 'failed-precondition');
  assert.strictEqual(await codigo(editar({ tipo: 'NUMERO_ACTIVIDADES' })), 'failed-precondition');
  assert.strictEqual(await codigo(editar({ ambito: 'EQUIPA' })), 'failed-precondition');
  assert.strictEqual(await codigo(editar({ tiposActividade: ['CORRIDA'] })), 'failed-precondition');
  assert.strictEqual(await codigo(editar({ inicio: depois(-3).toISOString() })), 'failed-precondition');
  assert.strictEqual(await codigo(editar({ estado: 'RASCUNHO' })), 'failed-precondition');
  const ok = await editar({ titulo: 'Novo título', pontosBonus: 80, fim: depois(40).toISOString() });
  assert.strictEqual(ok.resultado, 'ACTUALIZADO');
  const depoisDoc = bd.ler(`desafios/${r.id}`);
  // Os contadores do servidor sobrevivem à edição do back-office.
  assert.deepStrictEqual([depoisDoc.numParticipantes, depoisDoc.numConcluidos, depoisDoc.progressoEquipa], [3, 1, 12]);
});

test('desafio com participantes não se elimina; reconstruir é só para administradores, com motivo, e fica auditado', async () => {
  const ctx = montar();
  const { h, pedido, bd } = ctx;
  const { criarServicoDesafios } = require('../desafios/servico');
  const r = await h.adminGuardarEntidade(pedido('chefe', { tipo: 'desafio', dados: desafioValido({ estado: 'ARQUIVADO' }) }));
  bd.escrever(`desafios/${r.id}`, { ...bd.ler(`desafios/${r.id}`), numParticipantes: 1 });
  assert.strictEqual(await codigo(h.adminEliminarEntidade(pedido('chefe', { tipo: 'desafio', id: r.id, motivo: 'limpeza geral' }))), 'failed-precondition');

  const desafios = criarServicoDesafios({ db: bd, servicoPontos: ctx.servicoPontos, agora: ctx.agora, log: { error() {} } });
  const { criarServicoAdmin } = require('../admin/servico');
  const { criarHandlersAdmin } = require('../admin/handlers');
  const servico2 = criarServicoAdmin({ db: bd, auth: ctx.auth, servicoPontos: ctx.servicoPontos, servicoDesafios: desafios, agora: ctx.agora, ambiente: 't' });
  const h2 = criarHandlersAdmin({ auth: ctx.auth, servico: servico2, ambiente: 't' });
  bd.escrever(`desafios/${r.id}/participantes/ana`, { uid: 'ana', desafioId: r.id, estado: 'EM_CURSO', progresso: 0, numActividades: 0, entrouEm: new Date(AGORA - 86400000) });
  const dados = { desafioId: r.id, uid: 'ana' };
  assert.strictEqual(await codigo(h2.adminReconstruirParticipacao(pedido('mod', { ...dados, motivo: 'progresso errado' }))), 'permission-denied');
  assert.strictEqual(await codigo(h2.adminReconstruirParticipacao(pedido('chefe', dados))), 'invalid-argument'); // sem motivo
  const res = await h2.adminReconstruirParticipacao(pedido('chefe', { ...dados, motivo: 'progresso errado' }));
  assert.strictEqual(res.actividadesVistas, 0);
  assert.ok(auditoria(bd).some(a => a.accao === 'DESAFIO_RECONSTRUIR' && a.resultado === 'CONCLUIDO'));
});
