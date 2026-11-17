'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const C = require('../notificacoes/catalogo');
const { criarServicoNotificacoes } = require('../notificacoes/servico');
const { criarGatilhos } = require('../notificacoes/gatilhos');
const { criarServicoComunicados, criarHandlersComunicados, MAX_PUBLICO_TODOS } = require('../notificacoes/comunicados');
const { criarServicoAmizades } = require('../social/amizades');
const { podeFazer } = require('../admin/papeis');

const AGORA = Date.UTC(2026, 10, 4, 12, 0, 0);
const log = { info() {}, warn() {}, error() {} };

/** FCM falso: regista os envios; `falhar[token]` = código de erro desse token; `lancar` faz a chamada inteira falhar. */
function messagingFalso() {
  const m = { envios: [], falhar: {}, lancar: null };
  m.sendEachForMulticast = async msg => {
    if (m.lancar) throw Object.assign(new Error('FCM em baixo'), { code: m.lancar });
    m.envios.push(msg);
    const responses = msg.tokens.map(t => (m.falhar[t] ? { success: false, error: { code: m.falhar[t] } } : { success: true }));
    const successCount = responses.filter(r => r.success).length;
    return { responses, successCount, failureCount: responses.length - successCount };
  };
  return m;
}

function montar() {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  const messaging = messagingFalso();
  const notificacoes = criarServicoNotificacoes({ db: bd, messaging, agora, log });
  const amizades = criarServicoAmizades({ db: bd, agora, log });
  const gatilhos = criarGatilhos({ db: bd, notificacoes, haBloqueio: amizades.haBloqueio, log });
  return { bd, messaging, notificacoes, amizades, gatilhos, agora, avancar: ms => { relogio += ms; } };
}

const utilizador = (bd, uid, extra = {}) => bd.escrever(`utilizadores/${uid}`, { uid, nome: `Nome ${uid}`, ...extra });
const perfil = (bd, uid, extra = {}) => bd.escrever(`perfisPublicos/${uid}`, { uid, nome: `Nome ${uid}`, avatarUrl: null, numAmigos: 0, perfilPublico: true, ...extra });
const dispositivo = (bd, uid, id, extra = {}) => bd.escrever(`utilizadores/${uid}/dispositivos/${id}`, {
  instalacaoId: id, plataforma: 'android', fcmToken: `tok-${id}`, pushActivo: true, ultimoAcesso: new Date(AGORA), ...extra,
});
const lista = (bd, uid) => bd.listar(`utilizadores/${uid}/notificacoes`);

const criado = (dados, params = {}, id = 'evt-1') => ({ id, params, data: { data: () => dados } });
const alterado = (antes, depois, params = {}, id = 'evt-1') => ({ id, params, data: { before: { data: () => antes }, after: { data: () => depois } } });

// ---------------------------------------------------------------------------- catálogo
test('catálogo: todos os tipos têm canal, ecrã e texto; os textos respeitam os limites', () => {
  C.TIPOS.forEach(tipo => {
    const d = C.definicaoDe(tipo);
    assert.ok(Object.values(C.CANAL).includes(d.canal), tipo);
    assert.ok(Object.values(C.ECRA).includes(d.ecra), tipo);
    const t = d.texto({ nome: 'Ana', titulo: 'x'.repeat(300), mensagem: 'y'.repeat(300), excerto: 'z'.repeat(300), pontos: 50, motivos: ['fake_gps'] });
    assert.ok(t.titulo.length > 0 && t.mensagem.length > 0, tipo);
    assert.ok(t.titulo.length <= 160 && t.mensagem.length <= 260, tipo);
  });
  assert.equal(C.definicaoDe('INVENTADO'), null);
});

test('catálogo: textos em português da app (kibidi, pedalada, matutino) e motivos da sinalização', () => {
  const t = C.definicaoDe('ACTIVIDADE_AMIGO').texto({ nome: 'Paulo Ximana', tipoActividade: 'CICLISMO', distanciaKm: 12.345, duracaoSeg: 3725 });
  assert.equal(t.titulo, 'Paulo Ximana acabou de concluir uma pedalada');
  assert.match(t.mensagem, /12,35 km · 1h02/);
  const s = C.definicaoDe('ACTIVIDADE_SINALIZADA').texto({ titulo: 'Kibidi', motivos: ['velocidade_impossivel', 'fake_gps', 'desconhecido'] });
  assert.match(s.mensagem, /velocidade impossível/);
  assert.match(s.mensagem, /localização simulada/);
  assert.match(C.definicaoDe('ACTIVIDADE_SINALIZADA').texto({ titulo: 'K', motivos: [] }).mensagem, /sinalizada para revisão/);
});

test('catálogo: preferências por tipo; em falta = ligado; avisos da conta não se desligam', () => {
  assert.equal(C.tipoPermitido({}, 'KULE'), true);
  assert.equal(C.tipoPermitido(undefined, 'KULE'), true);
  assert.equal(C.tipoPermitido({ notificacoesInteraccoes: false }, 'KULE'), false);
  assert.equal(C.tipoPermitido({ notificacoesInteraccoes: false }, 'DICA'), false);
  assert.equal(C.tipoPermitido({ notificacoesAmigos: false }, 'PEDIDO_AMIZADE'), false);
  assert.equal(C.tipoPermitido({ notificacoesAmigos: false }, 'ACTIVIDADE_AMIGO'), false);
  assert.equal(C.tipoPermitido({ notificacoesDesafios: false }, 'DESAFIO_CONCLUIDO'), false);
  assert.equal(C.tipoPermitido({ notificacoesDesafios: false }, 'CONQUISTA_NOVA'), false);
  assert.equal(C.tipoPermitido({ notificarBeneficios: false }, 'BENEFICIO'), false);
  assert.equal(C.tipoPermitido({ notificacoesPush: false, notificacoesAmigos: false, notificacoesInteraccoes: false }, 'ACTIVIDADE_SINALIZADA'), true);
  assert.equal(C.tipoPermitido({ notificarBeneficios: false }, 'COMUNICADO'), true);
  assert.equal(C.tipoPermitido({}, 'INVENTADO'), false);
  assert.equal(C.pushPermitido({}), true);
  assert.equal(C.pushPermitido({ notificacoesPush: false }), false);
});

// ---------------------------------------------------------------------------- serviço
test('notificar: cria a entrada na lista e envia o push com o destino (deep link) e o canal', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  dispositivo(s.bd, 'u1', 'aaaaaaaa1');
  const r = await s.notificacoes.notificar({
    uid: 'u1', tipo: 'KULE', chave: 'p1.u2', dados: { nome: 'Rui', publicacaoId: 'p1' }, origemUid: 'u2', origemAvatarUrl: 'https://f/x.jpg',
  });
  assert.equal(r.resultado, 'ENVIADA');
  assert.equal(r.push.enviados, 1);

  const [n] = lista(s.bd, 'u1');
  assert.equal(n.id, 'KULE.p1.u2');
  assert.equal(n.tipo, 'KULE');
  assert.equal(n.lida, false);
  assert.equal(n.ecra, 'PUBLICACAO');
  assert.deepEqual(n.params, { publicacaoId: 'p1' });
  assert.equal(n.canal, 'interaccoes');
  assert.equal(n.origemUid, 'u2');
  assert.equal(n.criadoEm.getTime(), AGORA);
  assert.equal(n.expiraEm.getTime(), AGORA + 90 * 24 * 3600 * 1000);

  const m = s.messaging.envios[0];
  assert.deepEqual(m.tokens, ['tok-aaaaaaaa1']);
  assert.equal(m.notification.title, 'Novo kule');
  assert.deepEqual(m.data, { notificacaoId: 'KULE.p1.u2', tipo: 'KULE', ecra: 'PUBLICACAO', publicacaoId: 'p1' });
  assert.ok(Object.values(m.data).every(v => typeof v === 'string'), 'FCM só aceita texto em `data`');
  assert.equal(m.android.notification.channelId, 'interaccoes');
  assert.equal(m.apns.payload.aps.badge, 1);
});

test('notificar: um utilizador com vários dispositivos recebe em todos; só conta quem tem token e permissão', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  dispositivo(s.bd, 'u1', 'aaaaaaaa1');
  dispositivo(s.bd, 'u1', 'bbbbbbbb2', { plataforma: 'ios' });
  dispositivo(s.bd, 'u1', 'cccccccc3', { pushActivo: false }); // sem permissão
  dispositivo(s.bd, 'u1', 'dddddddd4', { fcmToken: null }); // sem token
  dispositivo(s.bd, 'u1', 'eeeeeeee5', { fcmToken: 'tok-aaaaaaaa1' }); // token repetido
  const r = await s.notificacoes.notificar({ uid: 'u1', tipo: 'CONQUISTA_NOVA', chave: 'c1', dados: { titulo: '1.ª actividade' } });
  assert.equal(r.push.enviados, 2);
  assert.deepEqual(s.messaging.envios[0].tokens.sort(), ['tok-aaaaaaaa1', 'tok-bbbbbbbb2']);
});

test('notificar: tipo desligado => nem entrada nem push; push geral desligado => só a entrada', async () => {
  const s = montar();
  utilizador(s.bd, 'u1', { preferencias: { notificacoesInteraccoes: false } });
  utilizador(s.bd, 'u2', { preferencias: { notificacoesPush: false } });
  dispositivo(s.bd, 'u1', 'aaaaaaaa1');
  dispositivo(s.bd, 'u2', 'bbbbbbbb2');

  const a = await s.notificacoes.notificar({ uid: 'u1', tipo: 'KULE', chave: 'k1', dados: { nome: 'X', publicacaoId: 'p' } });
  assert.equal(a.resultado, 'DESLIGADA');
  assert.equal(lista(s.bd, 'u1').length, 0);

  // Os outros tipos de u1 continuam a chegar.
  const b = await s.notificacoes.notificar({ uid: 'u1', tipo: 'DESAFIO_CONCLUIDO', chave: 'd1', dados: { titulo: 'T', desafioId: 'd1' } });
  assert.equal(b.resultado, 'ENVIADA');

  const c = await s.notificacoes.notificar({ uid: 'u2', tipo: 'DESAFIO_CONCLUIDO', chave: 'd1', dados: { titulo: 'T', desafioId: 'd1' } });
  assert.equal(c.resultado, 'ENVIADA');
  assert.equal(lista(s.bd, 'u2').length, 1);
  assert.equal(s.messaging.envios.length, 1, 'só o push de u1 (DESAFIO) saiu; u2 tem o push desligado');
  assert.deepEqual(s.messaging.envios[0].tokens, ['tok-aaaaaaaa1']);
});

test('notificar: conta antiga sem `preferencias` vale os valores por omissão (tudo ligado)', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  dispositivo(s.bd, 'u1', 'aaaaaaaa1');
  assert.equal((await s.notificacoes.notificar({ uid: 'u1', tipo: 'KULE', chave: 'k', dados: { nome: 'A', publicacaoId: 'p' } })).push.enviados, 1);
});

test('notificar: idempotente - o mesmo evento repetido não duplica a entrada nem o push', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  dispositivo(s.bd, 'u1', 'aaaaaaaa1');
  const pedido = { uid: 'u1', tipo: 'DESAFIO_CONCLUIDO', chave: 'd1', dados: { titulo: 'T', pontos: 100, desafioId: 'd1' } };
  assert.equal((await s.notificacoes.notificar(pedido)).resultado, 'ENVIADA');
  assert.equal((await s.notificacoes.notificar(pedido)).resultado, 'JA_ENVIADA');
  assert.equal(lista(s.bd, 'u1').length, 1);
  assert.equal(s.messaging.envios.length, 1);
});

test('notificar: conta inexistente ou desactivada não recebe; tipo desconhecido e chave em falta são erros', async () => {
  const s = montar();
  utilizador(s.bd, 'u2', { desactivada: true });
  assert.equal((await s.notificacoes.notificar({ uid: 'u1', tipo: 'KULE', chave: 'k', dados: {} })).resultado, 'SEM_UTILIZADOR');
  assert.equal((await s.notificacoes.notificar({ uid: 'u2', tipo: 'KULE', chave: 'k', dados: {} })).resultado, 'DESACTIVADA');
  await assert.rejects(() => s.notificacoes.notificar({ uid: 'u2', tipo: 'X', chave: 'k' }), /desconhecido/);
  await assert.rejects(() => s.notificacoes.notificar({ uid: 'u2', tipo: 'KULE' }), /chave/);
  await assert.rejects(() => s.notificacoes.notificar({ uid: 'a/b', tipo: 'KULE', chave: 'k' }), /uid/);
});

test('notificar: o id da notificação nunca tem caracteres inválidos', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  const r = await s.notificacoes.notificar({ uid: 'u1', tipo: 'KULE', chave: 'a/b c?d', dados: { nome: 'A', publicacaoId: 'p' } });
  assert.equal(r.id, 'KULE.a_b_c_d');
});

test('limpeza de tokens: token inválido fica a null; o dispositivo (e a sessão) mantém-se; os válidos recebem', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  dispositivo(s.bd, 'u1', 'aaaaaaaa1');
  dispositivo(s.bd, 'u1', 'bbbbbbbb2');
  dispositivo(s.bd, 'u1', 'cccccccc3');
  s.messaging.falhar['tok-aaaaaaaa1'] = 'messaging/registration-token-not-registered';
  s.messaging.falhar['tok-bbbbbbbb2'] = 'messaging/invalid-registration-token';
  const r = await s.notificacoes.notificar({ uid: 'u1', tipo: 'CONQUISTA_NOVA', chave: 'c', dados: { titulo: 'T' } });
  assert.deepEqual([r.push.enviados, r.push.falhas, r.push.limpos], [1, 2, 2]);
  assert.equal(s.bd.ler('utilizadores/u1/dispositivos/aaaaaaaa1').fcmToken, null);
  assert.equal(s.bd.ler('utilizadores/u1/dispositivos/bbbbbbbb2').fcmToken, null);
  assert.equal(s.bd.ler('utilizadores/u1/dispositivos/cccccccc3').fcmToken, 'tok-cccccccc3');
  // O documento continua (apagá-lo terminaria a sessão) e só mudou o token (as regras só conhecem os campos de sempre).
  const d = s.bd.ler('utilizadores/u1/dispositivos/aaaaaaaa1');
  assert.equal(d.pushActivo, true);
  assert.deepEqual(Object.keys(d).sort(), ['fcmToken', 'instalacaoId', 'plataforma', 'pushActivo', 'ultimoAcesso']);
});

test('limpeza de tokens: um erro que não é de token (ex.: quota) não apaga tokens', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  dispositivo(s.bd, 'u1', 'aaaaaaaa1');
  s.messaging.falhar['tok-aaaaaaaa1'] = 'messaging/quota-exceeded';
  const r = await s.notificacoes.notificar({ uid: 'u1', tipo: 'CONQUISTA_NOVA', chave: 'c', dados: { titulo: 'T' } });
  assert.equal(r.push.limpos, 0);
  assert.equal(s.bd.ler('utilizadores/u1/dispositivos/aaaaaaaa1').fcmToken, 'tok-aaaaaaaa1');
});

test('o FCM em baixo não faz falhar o evento: a entrada fica guardada', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  dispositivo(s.bd, 'u1', 'aaaaaaaa1');
  s.messaging.lancar = 'messaging/server-unavailable';
  const r = await s.notificacoes.notificar({ uid: 'u1', tipo: 'CONQUISTA_NOVA', chave: 'c', dados: { titulo: 'T' } });
  assert.equal(r.resultado, 'ENVIADA');
  assert.equal(r.push.enviados, 0);
  assert.equal(lista(s.bd, 'u1').length, 1);
});

test('token reivindicado: o telemóvel onde outra conta entrou deixa de receber as notificações da anterior', async () => {
  const s = montar();
  utilizador(s.bd, 'antiga');
  utilizador(s.bd, 'nova');
  dispositivo(s.bd, 'antiga', 'aaaaaaaa1', { fcmToken: 'tok-partilhado' });
  dispositivo(s.bd, 'nova', 'bbbbbbbb2', { fcmToken: 'tok-partilhado' });
  const r = await s.gatilhos.aoGravarDispositivo(alterado({ fcmToken: null }, { fcmToken: 'tok-partilhado' }, { uid: 'nova', id: 'bbbbbbbb2' }));
  assert.equal(r.limpos, 1);
  assert.equal(s.bd.ler('utilizadores/antiga/dispositivos/aaaaaaaa1').fcmToken, null);
  assert.equal(s.bd.ler('utilizadores/nova/dispositivos/bbbbbbbb2').fcmToken, 'tok-partilhado');
  // Sem mudança de token (ex.: só `ultimoAcesso`) não faz nada.
  assert.equal((await s.gatilhos.aoGravarDispositivo(alterado({ fcmToken: 'x' }, { fcmToken: 'x' }, { uid: 'nova', id: 'bbbbbbbb2' }))).resultado, 'IGNORADO');
});

test('tokens inactivos: dispositivos parados há mais de 60 dias deixam de receber (o documento fica)', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  dispositivo(s.bd, 'u1', 'aaaaaaaa1', { ultimoAcesso: new Date(AGORA - 61 * 24 * 3600e3) });
  dispositivo(s.bd, 'u1', 'bbbbbbbb2', { ultimoAcesso: new Date(AGORA - 5 * 24 * 3600e3) });
  const r = await s.gatilhos.limparTokensInactivos();
  assert.equal(r.limpos, 1);
  assert.equal(s.bd.ler('utilizadores/u1/dispositivos/aaaaaaaa1').fcmToken, null);
  assert.equal(s.bd.ler('utilizadores/u1/dispositivos/bbbbbbbb2').fcmToken, 'tok-bbbbbbbb2');
});

test('conta eliminada: a lista de notificações é apagada', async () => {
  const s = montar();
  utilizador(s.bd, 'u1');
  for (let i = 0; i < 3; i += 1) await s.notificacoes.notificar({ uid: 'u1', tipo: 'CONQUISTA_NOVA', chave: `c${i}`, dados: { titulo: 'T' } });
  assert.equal(lista(s.bd, 'u1').length, 3);
  const r = await s.gatilhos.aoEliminarUtilizador({ params: { uid: 'u1' } });
  assert.equal(r.apagadas, 3);
  assert.equal(lista(s.bd, 'u1').length, 0);
});

// ---------------------------------------------------------------------------- gatilhos: Fase 7
test('amizade: o pedido avisa quem o recebe (push + lista), com o deep link para os pedidos', async () => {
  const s = montar();
  utilizador(s.bd, 'ana'); utilizador(s.bd, 'rui');
  dispositivo(s.bd, 'rui', 'aaaaaaaa1');
  perfil(s.bd, 'ana', { nome: 'Ana Costa' }); perfil(s.bd, 'rui');
  await s.amizades.enviarPedido('ana', 'rui');
  const pedido = s.bd.ler('pedidosAmizade/ana_rui');
  const r = await s.gatilhos.aoPedidoAmizadeEscrito(alterado(undefined, pedido, { id: 'ana_rui' }));
  assert.equal(r.resultado, 'ENVIADA');
  const [n] = lista(s.bd, 'rui');
  assert.equal(n.tipo, 'PEDIDO_AMIZADE');
  assert.equal(n.mensagem, 'Ana Costa quer ser teu amigo.');
  assert.equal(n.ecra, 'PEDIDOS_AMIZADE');
  assert.equal(s.messaging.envios.length, 1);
  // Repetir o mesmo evento não duplica.
  assert.equal((await s.gatilhos.aoPedidoAmizadeEscrito(alterado(undefined, pedido, { id: 'ana_rui' }))).resultado, 'JA_ENVIADA');
});

test('amizade: um pedido reenviado depois de recusado volta a avisar (mesmo documento, evento diferente)', async () => {
  const s = montar();
  utilizador(s.bd, 'rui'); perfil(s.bd, 'ana');
  const recusado = { de: 'ana', para: 'rui', estado: 'RECUSADO', deNome: 'Ana' };
  const pendente = { ...recusado, estado: 'PENDENTE' };
  assert.equal((await s.gatilhos.aoPedidoAmizadeEscrito(alterado(recusado, pendente, {}, 'evt-2'))).resultado, 'ENVIADA');
  // Recusar / cancelar / apagar não avisam ninguém.
  assert.equal((await s.gatilhos.aoPedidoAmizadeEscrito(alterado(pendente, recusado, {}, 'evt-3'))).resultado, 'IGNORADO');
  assert.equal((await s.gatilhos.aoPedidoAmizadeEscrito(alterado(pendente, undefined, {}, 'evt-4'))).resultado, 'IGNORADO');
  assert.equal((await s.gatilhos.aoPedidoAmizadeEscrito(alterado(pendente, pendente, {}, 'evt-5'))).resultado, 'IGNORADO');
});

test('amizade aceite: avisa só quem ENVIOU o pedido, uma vez (apesar dos dois documentos simétricos)', async () => {
  const s = montar();
  utilizador(s.bd, 'ana'); utilizador(s.bd, 'rui');
  dispositivo(s.bd, 'ana', 'aaaaaaaa1'); dispositivo(s.bd, 'rui', 'bbbbbbbb2');
  perfil(s.bd, 'ana', { nome: 'Ana' }); perfil(s.bd, 'rui', { nome: 'Rui Silva', avatarUrl: 'https://f/r.jpg' });
  await s.amizades.enviarPedido('ana', 'rui');
  await s.amizades.responderPedido('rui', 'ana', true); // o Rui aceita
  const [docAna, docRui] = [s.bd.ler('amizades/ana_rui'), s.bd.ler('amizades/rui_ana')];
  assert.equal(docAna.pedidoDe, 'ana');
  assert.equal(docRui.pedidoDe, 'ana');

  const r1 = await s.gatilhos.aoCriarAmizade(criado(docAna, { id: 'ana_rui' }));
  const r2 = await s.gatilhos.aoCriarAmizade(criado(docRui, { id: 'rui_ana' }));
  assert.equal(r1.resultado, 'ENVIADA');
  assert.equal(r2.resultado, 'IGNORADO');
  assert.equal(lista(s.bd, 'rui').length, 0, 'quem aceitou não é avisado');
  const [n] = lista(s.bd, 'ana');
  assert.equal(n.tipo, 'AMIZADE_ACEITE');
  assert.equal(n.mensagem, 'Rui Silva aceitou o teu pedido de amizade.');
  assert.equal(n.ecra, 'PERFIL_UTILIZADOR');
  assert.deepEqual(n.params, { utilizadorId: 'rui' });
  assert.equal(n.origemAvatarUrl, 'https://f/r.jpg');
  assert.equal(s.messaging.envios[0].tokens[0], 'tok-aaaaaaaa1');
});

test('amizade aceite: se os dois se pediram ao mesmo tempo, avisa quem pediu primeiro; amizades antigas (sem pedidoDe) são ignoradas', async () => {
  const s = montar();
  utilizador(s.bd, 'ana'); utilizador(s.bd, 'rui'); perfil(s.bd, 'ana'); perfil(s.bd, 'rui');
  await s.amizades.enviarPedido('ana', 'rui');
  const r = await s.amizades.enviarPedido('rui', 'ana'); // pedido inverso pendente => aceita
  assert.equal(r.resultado, 'ACEITE_AUTOMATICAMENTE');
  assert.equal((await s.gatilhos.aoCriarAmizade(criado(s.bd.ler('amizades/ana_rui'), { id: 'ana_rui' }))).resultado, 'ENVIADA');
  assert.equal(lista(s.bd, 'ana').length, 1);
  assert.equal((await s.gatilhos.aoCriarAmizade(criado({ uid: 'a', amigoId: 'b', desde: new Date() }, { id: 'a_b' }))).resultado, 'IGNORADO');
});

const publicacaoActividade = (extra = {}) => ({
  autorId: 'ana', autor: { nome: 'Ana Costa', avatarUrl: null }, tipo: 'ACTIVIDADE', estado: 'ACTIVA', visibilidade: 'AMIGOS',
  tipoActividade: 'CORRIDA', distanciaKm: 5.02, duracaoSeg: 1800, ...extra,
});

test('actividade de amigos: avisa os amigos (não o autor) com a frase da app e abre a publicação', async () => {
  const s = montar();
  ['ana', 'rui', 'eva', 'zé'].forEach(u => { utilizador(s.bd, u); perfil(s.bd, u); });
  dispositivo(s.bd, 'rui', 'aaaaaaaa1');
  await s.amizades.enviarPedido('ana', 'rui'); await s.amizades.responderPedido('rui', 'ana', true);
  await s.amizades.enviarPedido('eva', 'ana'); await s.amizades.responderPedido('ana', 'eva', true);

  const r = await s.gatilhos.aoCriarPublicacao(criado(publicacaoActividade(), { id: 'ana-a1' }));
  assert.equal(r.destinatarios, 2);
  assert.equal(lista(s.bd, 'ana').length, 0);
  assert.equal(lista(s.bd, 'zé').length, 0, 'quem não é amigo não é avisado');
  const [n] = lista(s.bd, 'rui');
  assert.equal(n.tipo, 'ACTIVIDADE_AMIGO');
  assert.equal(n.titulo, 'Ana Costa acabou de concluir uma kibidi');
  assert.equal(n.mensagem, '5,02 km · 30:00');
  assert.deepEqual([n.ecra, n.params], ['PUBLICACAO', { publicacaoId: 'ana-a1' }]);
  assert.equal(s.messaging.envios.length, 1, 'só o Rui tem dispositivo com push');
  // O mesmo evento repetido não volta a avisar.
  assert.equal((await s.gatilhos.aoCriarPublicacao(criado(publicacaoActividade(), { id: 'ana-a1' }))).contagem.JA_ENVIADA, 2);
});

test('actividade de amigos: seguidores só recebem se a publicação for pública; "amigos" desligado => não recebe', async () => {
  const s = montar();
  ['ana', 'rui', 'seg', 'amigo'].forEach(u => { utilizador(s.bd, u); perfil(s.bd, u); });
  utilizador(s.bd, 'rui', { preferencias: { notificacoesAmigos: false } });
  s.bd.escrever('seguidores/seg_ana', { seguidorId: 'seg', seguidoId: 'ana' });
  s.bd.escrever('amizades/ana_rui', { uid: 'ana', amigoId: 'rui' });
  s.bd.escrever('amizades/ana_amigo', { uid: 'ana', amigoId: 'amigo' });

  await s.gatilhos.aoCriarPublicacao(criado(publicacaoActividade({ visibilidade: 'AMIGOS' }), { id: 'p1' }));
  assert.equal(lista(s.bd, 'seg').length, 0);
  assert.equal(lista(s.bd, 'amigo').length, 1);
  assert.equal(lista(s.bd, 'rui').length, 0, 'preferência desligada');

  await s.gatilhos.aoCriarPublicacao(criado(publicacaoActividade({ visibilidade: 'PUBLICA' }), { id: 'p2' }));
  assert.equal(lista(s.bd, 'seg').length, 1);
});

test('actividade de amigos: só actividades activas; dicas, partilhas e conteúdo oculto não avisam', async () => {
  const s = montar();
  utilizador(s.bd, 'rui'); s.bd.escrever('amizades/ana_rui', { uid: 'ana', amigoId: 'rui' });
  for (const extra of [{ tipo: 'DICA' }, { tipo: 'PARTILHA' }, { estado: 'EM_REVISAO' }, { estado: 'REMOVIDA' }]) {
    assert.equal((await s.gatilhos.aoCriarPublicacao(criado(publicacaoActividade(extra), { id: 'x' }))).resultado, 'IGNORADO');
  }
  assert.equal(lista(s.bd, 'rui').length, 0);
});

test('actividade de amigos: o número de avisos por actividade tem tecto', async () => {
  const s = montar();
  utilizador(s.bd, 'ana');
  for (let i = 0; i < C.LIMITES.MAX_DESTINATARIOS_ACTIVIDADE + 20; i += 1) {
    utilizador(s.bd, `a${i}`); s.bd.escrever(`amizades/ana_a${i}`, { uid: 'ana', amigoId: `a${i}` });
  }
  const r = await s.gatilhos.aoCriarPublicacao(criado(publicacaoActividade(), { id: 'p' }));
  assert.equal(r.destinatarios, C.LIMITES.MAX_DESTINATARIOS_ACTIVIDADE);
});

test('kule: avisa o autor uma só vez por pessoa (dar, tirar e dar de novo não repete); não avisa o próprio nem bloqueados', async () => {
  const s = montar();
  utilizador(s.bd, 'ana'); utilizador(s.bd, 'rui');
  dispositivo(s.bd, 'ana', 'aaaaaaaa1');
  s.bd.escrever('publicacoes/p1', publicacaoActividade());
  const ev = id => criado({ uid: 'rui', nome: 'Rui', avatarUrl: null }, { id: 'p1', uid: 'rui' }, id);
  assert.equal((await s.gatilhos.aoCriarReaccao(ev('e1'))).resultado, 'ENVIADA');
  assert.equal((await s.gatilhos.aoCriarReaccao(ev('e2'))).resultado, 'JA_ENVIADA');
  assert.equal(lista(s.bd, 'ana').length, 1);
  assert.equal(s.messaging.envios.length, 1);
  assert.equal(lista(s.bd, 'ana')[0].mensagem, 'Rui deu kule à tua publicação.');

  // O autor dá kule à própria publicação.
  assert.equal((await s.gatilhos.aoCriarReaccao(criado({ uid: 'ana', nome: 'Ana' }, { id: 'p1', uid: 'ana' }))).resultado, 'IGNORADO');
  // Bloqueio.
  utilizador(s.bd, 'eva');
  s.bd.escrever('bloqueios/ana_eva', { bloqueadorId: 'ana', bloqueadoId: 'eva' });
  assert.equal((await s.gatilhos.aoCriarReaccao(criado({ uid: 'eva', nome: 'Eva' }, { id: 'p1', uid: 'eva' }))).resultado, 'BLOQUEADO');
  // Publicação oculta ou inexistente.
  s.bd.escrever('publicacoes/p2', publicacaoActividade({ estado: 'EM_REVISAO' }));
  assert.equal((await s.gatilhos.aoCriarReaccao(criado({ uid: 'rui', nome: 'Rui' }, { id: 'p2', uid: 'rui' }))).resultado, 'IGNORADO');
  assert.equal((await s.gatilhos.aoCriarReaccao(criado({ uid: 'rui', nome: 'Rui' }, { id: 'nao-existe', uid: 'rui' }))).resultado, 'IGNORADO');
});

test('dica: avisa o autor com um excerto e abre a publicação; respeita "reacções e comentários" desligado', async () => {
  const s = montar();
  utilizador(s.bd, 'ana'); utilizador(s.bd, 'rui');
  dispositivo(s.bd, 'ana', 'aaaaaaaa1');
  s.bd.escrever('publicacoes/p1', publicacaoActividade());
  const comentario = { autorId: 'rui', autor: { nome: 'Rui Silva', avatarUrl: null }, texto: 'Grande ritmo! Continua assim.', estado: 'ACTIVO' };
  const r = await s.gatilhos.aoCriarComentario(criado(comentario, { id: 'p1', cid: 'c1' }));
  assert.equal(r.resultado, 'ENVIADA');
  const [n] = lista(s.bd, 'ana');
  assert.deepEqual([n.tipo, n.titulo, n.mensagem, n.ecra, n.params], ['DICA', 'Rui Silva deixou uma dica', 'Grande ritmo! Continua assim.', 'PUBLICACAO', { publicacaoId: 'p1' }]);
  // Dois comentários diferentes = dois avisos.
  assert.equal((await s.gatilhos.aoCriarComentario(criado({ ...comentario, texto: 'Outra' }, { id: 'p1', cid: 'c2' }))).resultado, 'ENVIADA');
  assert.equal(lista(s.bd, 'ana').length, 2);
  // Em revisão, ou do próprio autor.
  assert.equal((await s.gatilhos.aoCriarComentario(criado({ ...comentario, estado: 'EM_REVISAO' }, { id: 'p1', cid: 'c3' }))).resultado, 'IGNORADO');
  assert.equal((await s.gatilhos.aoCriarComentario(criado({ ...comentario, autorId: 'ana' }, { id: 'p1', cid: 'c4' }))).resultado, 'IGNORADO');

  s.bd.escrever('utilizadores/ana', { uid: 'ana', preferencias: { notificacoesInteraccoes: false } });
  assert.equal((await s.gatilhos.aoCriarComentario(criado(comentario, { id: 'p1', cid: 'c5' }))).resultado, 'DESLIGADA');
});

// ---------------------------------------------------------------------------- gatilhos: Fase 6
test('desafio concluído: avisa uma só vez, com os pontos, e abre o desafio', async () => {
  const s = montar();
  utilizador(s.bd, 'ana'); dispositivo(s.bd, 'ana', 'aaaaaaaa1');
  s.bd.escrever('desafios/d1', { titulo: '50 km em Novembro' });
  const antes = { estado: 'EM_CURSO', progresso: 49 };
  const depois = { estado: 'CONCLUIDO', progresso: 50, pontosCreditados: 300 };
  const r = await s.gatilhos.aoActualizarParticipacao(alterado(antes, depois, { id: 'd1', uid: 'ana' }));
  assert.equal(r.resultado, 'ENVIADA');
  const [n] = lista(s.bd, 'ana');
  assert.deepEqual([n.tipo, n.titulo, n.ecra, n.params], ['DESAFIO_CONCLUIDO', 'Desafio concluído!', 'DETALHE_DESAFIO', { desafioId: 'd1' }]);
  assert.match(n.mensagem, /50 km em Novembro/);
  assert.match(n.mensagem, /300 pontos/);
  assert.equal(s.messaging.envios[0].data.desafioId, 'd1');
  // Outras alterações do participante (progresso, ou já concluído) não avisam.
  assert.equal((await s.gatilhos.aoActualizarParticipacao(alterado(antes, { ...antes, progresso: 50 }, { id: 'd1', uid: 'ana' }))).resultado, 'IGNORADO');
  assert.equal((await s.gatilhos.aoActualizarParticipacao(alterado(depois, { ...depois, progresso: 51 }, { id: 'd1', uid: 'ana' }, 'e9'))).resultado, 'IGNORADO');
  // Retoma do mesmo evento: sem duplicados.
  assert.equal((await s.gatilhos.aoActualizarParticipacao(alterado(antes, depois, { id: 'd1', uid: 'ana' }, 'e10'))).resultado, 'JA_ENVIADA');
  assert.equal(lista(s.bd, 'ana').length, 1);
});

test('desafio concluído: sem bónus não menciona pontos; "desafios e conquistas" desligado pára o aviso', async () => {
  const s = montar();
  utilizador(s.bd, 'ana', { preferencias: { notificacoesDesafios: false } }); utilizador(s.bd, 'rui');
  s.bd.escrever('desafios/d1', { titulo: 'Semana activa' });
  const antes = { estado: 'EM_CURSO' }; const depois = { estado: 'CONCLUIDO', pontosCreditados: 0 };
  assert.equal((await s.gatilhos.aoActualizarParticipacao(alterado(antes, depois, { id: 'd1', uid: 'ana' }))).resultado, 'DESLIGADA');
  await s.gatilhos.aoActualizarParticipacao(alterado(antes, depois, { id: 'd1', uid: 'rui' }));
  assert.doesNotMatch(lista(s.bd, 'rui')[0].mensagem, /pontos/);
});

test('conquista nova: avisa e abre as conquistas', async () => {
  const s = montar();
  utilizador(s.bd, 'ana'); dispositivo(s.bd, 'ana', 'aaaaaaaa1');
  const r = await s.gatilhos.aoCriarConquista(criado({ titulo: 'Primeiro passo', icone: 'flag' }, { uid: 'ana', cid: 'primeira-actividade' }));
  assert.equal(r.resultado, 'ENVIADA');
  const [n] = lista(s.bd, 'ana');
  assert.deepEqual([n.tipo, n.titulo, n.mensagem, n.ecra], ['CONQUISTA_NOVA', 'Nova conquista!', 'Desbloqueaste “Primeiro passo”.', 'CONQUISTAS']);
  assert.equal(s.messaging.envios[0].android.notification.channelId, 'desafios');
});

// ---------------------------------------------------------------------------- gatilhos: Fase 4
test('actividade sinalizada: avisa o dono com o motivo; o aviso não se desliga mas o push geral sim', async () => {
  const s = montar();
  utilizador(s.bd, 'ana', { preferencias: { notificacoesAmigos: false, notificacoesInteraccoes: false, notificacoesDesafios: false } });
  utilizador(s.bd, 'rui', { preferencias: { notificacoesPush: false } });
  dispositivo(s.bd, 'ana', 'aaaaaaaa1'); dispositivo(s.bd, 'rui', 'bbbbbbbb2');
  const base = { tipo: 'CORRIDA', titulo: 'Kibidi matinal', eliminada: false, estadoValidacao: 'PENDENTE' };
  const sinal = uid => ({ ...base, utilizadorId: uid, estadoValidacao: 'SINALIZADA', motivosValidacao: ['velocidade_impossivel'], validadaEm: new Date(AGORA) });

  const r = await s.gatilhos.aoAlterarActividade(alterado({ ...base, utilizadorId: 'ana' }, sinal('ana'), { id: 'ana-a1' }));
  assert.equal(r.resultado, 'ENVIADA');
  const [n] = lista(s.bd, 'ana');
  assert.deepEqual([n.tipo, n.titulo, n.ecra, n.params, n.canal], ['ACTIVIDADE_SINALIZADA', 'Actividade sinalizada', 'DETALHE_ACTIVIDADE', { actividadeId: 'ana-a1' }, 'conta']);
  assert.match(n.mensagem, /Kibidi matinal/);
  assert.match(n.mensagem, /velocidade impossível/);
  assert.equal(s.messaging.envios.length, 1);

  await s.gatilhos.aoAlterarActividade(alterado({ ...base, utilizadorId: 'rui' }, sinal('rui'), { id: 'rui-a1' }));
  assert.equal(lista(s.bd, 'rui').length, 1, 'a entrada existe');
  assert.equal(s.messaging.envios.length, 1, 'mas o push geral está desligado');
});

test('actividade aprovada na revisão: avisa; actividades eliminadas e outras transições não avisam', async () => {
  const s = montar();
  utilizador(s.bd, 'ana'); dispositivo(s.bd, 'ana', 'aaaaaaaa1');
  const sinalizada = { utilizadorId: 'ana', tipo: 'CORRIDA', titulo: 'Kibidi', estadoValidacao: 'SINALIZADA', eliminada: false, validadaEm: new Date(AGORA) };
  const valida = { ...sinalizada, estadoValidacao: 'VALIDA', validadaEm: new Date(AGORA + 1000) };
  const r = await s.gatilhos.aoAlterarActividade(alterado(sinalizada, valida, { id: 'ana-a1' }));
  assert.equal(r.resultado, 'ENVIADA');
  assert.equal(lista(s.bd, 'ana')[0].tipo, 'ACTIVIDADE_APROVADA');

  // PENDENTE -> VALIDA (o caso normal) NÃO avisa: seria ruído em cada actividade.
  assert.equal((await s.gatilhos.aoAlterarActividade(alterado({ ...valida, estadoValidacao: 'PENDENTE' }, valida, { id: 'ana-a2' }))).resultado, 'IGNORADO');
  // Eliminada, ou sem mudança de estado.
  assert.equal((await s.gatilhos.aoAlterarActividade(alterado(sinalizada, { ...valida, eliminada: true }, { id: 'ana-a3' }))).resultado, 'IGNORADO');
  assert.equal((await s.gatilhos.aoAlterarActividade(alterado(valida, { ...valida, titulo: 'x' }, { id: 'ana-a4' }))).resultado, 'IGNORADO');
  assert.equal(lista(s.bd, 'ana').length, 1);
});

test('actividade sinalizada de novo depois de revista: cada decisão avisa (a chave inclui o instante da validação)', async () => {
  const s = montar();
  utilizador(s.bd, 'ana');
  const base = { utilizadorId: 'ana', tipo: 'CORRIDA', titulo: 'K', eliminada: false };
  const v1 = { ...base, estadoValidacao: 'SINALIZADA', motivosValidacao: ['fake_gps'], validadaEm: new Date(AGORA) };
  const v2 = { ...base, estadoValidacao: 'SINALIZADA', motivosValidacao: ['revisao_administrador'], validadaEm: new Date(AGORA + 5000) };
  await s.gatilhos.aoAlterarActividade(alterado({ ...base, estadoValidacao: 'PENDENTE' }, v1, { id: 'ana-a1' }));
  await s.gatilhos.aoAlterarActividade(alterado({ ...base, estadoValidacao: 'VALIDA' }, v2, { id: 'ana-a1' }, 'e2'));
  assert.equal(lista(s.bd, 'ana').length, 2);
});

// ---------------------------------------------------------------------------- comunicados
function montarComunicados(extra = {}) {
  const s = montar();
  let n = 0;
  const comunicados = criarServicoComunicados({ db: s.bd, notificacoes: s.notificacoes, agora: s.agora, gerarId: () => `c${++n}`, log, ...extra });
  const auditorias = [];
  const handlers = criarHandlersComunicados({
    servico: comunicados,
    autorizar: async (request, accao) => {
      if (!podeFazer(request.auth?.papeis ?? {}, accao)) throw Object.assign(new Error('Sem permissão'), { code: 'permission-denied' });
      return { uid: 'adm', email: 'adm@deeko.ao', papeis: request.auth.papeis };
    },
    auditar: async (base, efeito) => { auditorias.push(base); return efeito(); },
  });
  return { ...s, comunicados, handlers, auditorias };
}
const pedidoBase = { tipo: 'COMUNICADO', publico: 'TODOS', titulo: 'Novidades', mensagem: 'Já pode ver o novo ranking.', motivo: 'Lançamento do ranking' };
const ator = { uid: 'adm', email: 'adm@deeko.ao' };

test('comunicado a todos: chega à lista e ao push de cada utilizador, respeita contas desactivadas e fica registado', async () => {
  const s = montarComunicados();
  ['u1', 'u2', 'u3'].forEach(u => utilizador(s.bd, u));
  utilizador(s.bd, 'u4', { desactivada: true });
  dispositivo(s.bd, 'u1', 'aaaaaaaa1'); dispositivo(s.bd, 'u2', 'bbbbbbbb2', { pushActivo: false });
  const r = await s.comunicados.enviar({ ator, ...pedidoBase, ecra: 'FEZADA' });
  assert.deepEqual([r.destinatarios, r.criadas, r.desligadas, r.pushEnviados], [4, 3, 1, 1]);
  assert.equal(lista(s.bd, 'u1')[0].ecra, 'FEZADA');
  assert.equal(lista(s.bd, 'u1')[0].tipo, 'COMUNICADO');
  assert.equal(lista(s.bd, 'u4').length, 0);
  const reg = s.bd.ler('comunicados/c1');
  assert.equal(reg.estado, 'CONCLUIDO');
  assert.equal(reg.criadoPor, 'adm');
  assert.equal(reg.criadas, 3);
  assert.equal(reg.titulo, 'Novidades');
});

test('comunicado: percorre mais do que uma página de utilizadores', async () => {
  const s = montarComunicados();
  for (let i = 0; i < 650; i += 1) utilizador(s.bd, `u${String(i).padStart(4, '0')}`);
  const r = await s.comunicados.enviar({ ator, ...pedidoBase });
  assert.equal(r.criadas, 650);
});

test('comunicado de benefícios: só a quem tem "novos benefícios" ligado (a preferência da Fezada)', async () => {
  const s = montarComunicados();
  utilizador(s.bd, 'u1'); utilizador(s.bd, 'u2', { preferencias: { notificarBeneficios: false } });
  const r = await s.comunicados.enviar({ ator, ...pedidoBase, tipo: 'BENEFICIO', titulo: 'Novo parceiro', mensagem: '20% de desconto' });
  assert.deepEqual([r.criadas, r.desligadas], [1, 1]);
  assert.equal(lista(s.bd, 'u1')[0].ecra, 'FEZADA');
  assert.equal(lista(s.bd, 'u2').length, 0);
});

test('comunicado a um utilizador: só ele recebe; utilizador inexistente é erro e o registo fica FALHOU', async () => {
  const s = montarComunicados();
  utilizador(s.bd, 'u1'); utilizador(s.bd, 'u2');
  const r = await s.comunicados.enviar({ ator, ...pedidoBase, publico: 'UTILIZADOR', uid: 'u2' });
  assert.equal(r.criadas, 1);
  assert.equal(lista(s.bd, 'u1').length, 0);
  assert.equal(lista(s.bd, 'u2').length, 1);
  await assert.rejects(() => s.comunicados.enviar({ ator, ...pedidoBase, publico: 'UTILIZADOR', uid: 'fantasma' }), /não existe/);
  assert.equal(s.bd.ler('comunicados/c2').estado, 'FALHOU');
});

test('comunicado: validações (tipo, público, textos, destino fechado, utilizador)', async () => {
  const s = montarComunicados();
  const mau = extra => assert.rejects(() => s.comunicados.enviar({ ator, ...pedidoBase, ...extra }), e => e.code === 'invalid-argument');
  await mau({ tipo: 'KULE' });
  await mau({ publico: 'GRUPO' });
  await mau({ titulo: 'ab' });
  await mau({ titulo: 'x'.repeat(61) });
  await mau({ mensagem: 'x'.repeat(161) });
  await mau({ mensagem: 'linha\u0000nula' });
  await mau({ titulo: 5 });
  await mau({ ecra: 'DETALHE_DESAFIO' });
  await mau({ ecra: 'https://mau.example' });
  await mau({ publico: 'UTILIZADOR' });
  await mau({ publico: 'UTILIZADOR', uid: 'a/b' });
  assert.equal(s.bd.listar('comunicados').length, 0, 'um pedido inválido não deixa registo');
});

test('comunicado a todos: recusa acima do limite de envio directo', async () => {
  const s = montarComunicados();
  s.bd.collection = (orig => c => {
    const q = orig(c);
    if (c === 'utilizadores') return { ...q, count: () => ({ get: async () => ({ data: () => ({ count: MAX_PUBLICO_TODOS + 1 }) }) }) };
    return q;
  })(s.bd.collection);
  await assert.rejects(() => s.comunicados.enviar({ ator, ...pedidoBase }), e => e.code === 'failed-precondition');
});

test('comunicado: repetir o mesmo envio (mesmo id) não duplica as notificações', async () => {
  const s = montarComunicados({ gerarId: () => 'fixo' });
  utilizador(s.bd, 'u1');
  await s.comunicados.enviar({ ator, ...pedidoBase });
  await assert.rejects(() => s.comunicados.enviar({ ator, ...pedidoBase }), /ALREADY_EXISTS/);
  assert.equal(lista(s.bd, 'u1').length, 1);
});

test('adminEnviarComunicado: só quem tem a permissão "notificacoes" (administradores); exige motivo; audita', async () => {
  const s = montarComunicados();
  utilizador(s.bd, 'u1');
  const chamada = (papeis, data) => s.handlers.adminEnviarComunicado({ auth: { uid: 'x', papeis }, data });

  await assert.rejects(() => chamada({ moderador: true }, pedidoBase), /permissão/);
  await assert.rejects(() => chamada({ parceiros: true }, pedidoBase), /permissão/);
  await assert.rejects(() => chamada({ admin: true }, { ...pedidoBase, motivo: '' }), e => e.code === 'invalid-argument');
  await assert.rejects(() => chamada({ admin: true }, { ...pedidoBase, titulo: 'x' }), e => e.code === 'invalid-argument');
  assert.equal(s.auditorias.length, 0, 'pedidos recusados não são tentativas auditadas');

  const r = await chamada({ admin: true }, pedidoBase);
  assert.equal(r.criadas, 1);
  assert.equal(s.auditorias.length, 1);
  assert.equal(s.auditorias[0].accao, 'COMUNICADO_ENVIAR');
  assert.equal(s.auditorias[0].entidadeTipo, 'comunicado');
  assert.equal(s.auditorias[0].entidadeId, r.id, 'a auditoria aponta para o registo do comunicado');
  assert.equal(s.bd.ler(`comunicados/${r.id}`).criadoPor, 'adm');
  assert.equal(s.auditorias[0].motivo, 'Lançamento do ranking');
  assert.equal(s.auditorias[0].extra.publico, 'TODOS');
});
