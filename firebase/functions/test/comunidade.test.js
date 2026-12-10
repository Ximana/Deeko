'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServico } = require('../pontuacao/servico');
const { criarServicoMatangas } = require('../comunidade/matangas');
const { criarServicoEventos } = require('../comunidade/eventos');
const { criarLimpezaComunidade } = require('../comunidade/limpeza');
const { criarHandlersComunidade } = require('../comunidade/handlers');
const { criarServicoNotificacoes } = require('../notificacoes/servico');
const { criarGatilhos } = require('../notificacoes/gatilhos');
const { criarServicoDenuncias } = require('../social/denuncias');
const { criarServicoAmizades } = require('../social/amizades');
const C = require('../notificacoes/catalogo');
const M = require('../comunidade/modelo');

const AGORA = Date.UTC(2026, 10, 4, 12, 0, 0);
const HORA = 3600e3;
const log = { info() {}, warn() {}, error() {} };

function montar() {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  let semente = 1;
  const aleatorio = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
  const servicoPontos = criarServico({ db: bd, agora, log });
  const amizades = criarServicoAmizades({ db: bd, agora, log });
  const matangas = criarServicoMatangas({ db: bd, agora, aleatorio, haBloqueio: amizades.haBloqueio, cloudName: 'demo', log });
  const eventos = criarServicoEventos({ db: bd, servicoPontos, agora, aleatorio, haBloqueio: amizades.haBloqueio, cloudName: 'demo', log });
  const limpeza = criarLimpezaComunidade({ db: bd, matangas, eventos, log });
  const envios = [];
  const messaging = { sendEachForMulticast: async m => { envios.push(m); return { responses: m.tokens.map(() => ({ success: true })), successCount: m.tokens.length, failureCount: 0 }; } };
  const notificacoes = criarServicoNotificacoes({ db: bd, messaging, agora, log });
  const gatilhos = criarGatilhos({ db: bd, notificacoes, haBloqueio: amizades.haBloqueio, eventos, log });
  const denuncias = criarServicoDenuncias({ db: bd, agora, log });
  return { bd, agora, avancar: ms => { relogio += ms; }, definirAgora: ms => { relogio = ms; }, servicoPontos, amizades, matangas, eventos, limpeza, gatilhos, denuncias, envios };
}

function pessoa(bd, uid, extra = {}) {
  bd.escrever(`utilizadores/${uid}`, { uid, nome: `Nome ${uid}`, saldoPontos: 0, totalActividades: 0, ...extra });
  bd.escrever(`perfisPublicos/${uid}`, { uid, nome: `Nome ${uid}`, avatarUrl: null, perfilPublico: true });
}

const idM = (uid, s = 'm1') => `${uid}-${s}-abcdef`;
const idE = (uid, s = 'e1') => `${uid}-${s}-abcdef`;
const dadosM = (uid, extra = {}) => ({ id: idM(uid), nome: 'Kero Runners', tipo: 'CORRIDA', descricao: 'Treinos na Marginal', local: 'Marginal', privada: false, ...extra });
const dadosE = (uid, extra = {}) => ({
  id: idE(uid), titulo: 'Matutinar em Comunidade', tipo: 'CAMINHADA', dataMs: AGORA + 48 * HORA, local: 'Parque da Cidadela', capacidade: 5,
  latitude: -8.8137, longitude: 13.2302, ...extra,
});
const codigo = (bd, id) => bd.ler(`eventos/${id}/segredos/presenca`).codigo;
const uma = async fn => { try { await fn(); return null; } catch (e) { return e; } };

// ------------------------------------------------------------------------------ modelo
test('modelo: códigos canónicos e validação de eventos (preço 0 ou 100..500 000, sem passado)', () => {
  assert.equal(M.codigoCanonico('mat-7qk2xd'), 'MAT-7QK2XD');
  assert.equal(M.codigoCanonico('7qk2xd'), 'MAT-7QK2XD');
  assert.equal(M.codigoCanonico('curto'), null);
  assert.match(M.gerarCodigo(), /^MAT-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(M.validarDadosEvento({ ...dadosE('u'), preco: 3000 }, { agoraMs: AGORA, criar: true }).preco, 3000); // Fase 13
  for (const mau of [50, 600000, 12.5, -1, 'abc']) assert.throws(() => M.validarDadosEvento({ ...dadosE('u'), preco: mau }, { agoraMs: AGORA, criar: true }), /preço/);
  assert.throws(() => M.validarDadosEvento({ ...dadosE('u'), preco: 3000, aprovacao: true }, { agoraMs: AGORA, criar: true }), /não tem aprovação/);
  assert.throws(() => M.validarDadosEvento({ ...dadosE('u'), dataMs: AGORA - 5 * HORA }, { agoraMs: AGORA, criar: true }), /passou/);
  assert.throws(() => M.validarDadosEvento({ ...dadosE('u'), capacidade: 0 }, { agoraMs: AGORA, criar: true }), /capacidade/);
  assert.throws(() => M.validarDadosEvento({ ...dadosE('u'), fimMs: AGORA }, { agoraMs: AGORA, criar: true }), /fim/);
  assert.equal(M.validarDadosEvento({ ...dadosE('u'), preco: 0 }, { agoraMs: AGORA, criar: true }).capacidade, 5);
});

// ------------------------------------------------------------------------------ Matanga
test('Matanga aberta: criar, entrar, sair; o dono não sai; contadores certos', async () => {
  const s = montar();
  ['ana', 'bruno'].forEach(u => pessoa(s.bd, u));
  const r = await s.matangas.criar('ana', dadosM('ana'));
  assert.equal(r.resultado, 'CRIADA');
  const id = idM('ana');
  assert.equal(s.bd.ler(`matangas/${id}`).numKamones, 1);
  assert.equal(s.bd.ler(`matangas/${id}/kamones/ana`).papel, 'DONO');
  assert.equal(s.bd.ler(`matangas/${id}/segredos/codigo`).codigo, r.codigo);
  assert.equal(s.bd.ler(`codigosMatanga/${r.codigo}`).matangaId, id);

  assert.equal((await s.matangas.entrar('bruno', id)).resultado, 'ENTROU');
  assert.equal((await s.matangas.entrar('bruno', id)).resultado, 'JA_E_KAMONE');
  assert.equal(s.bd.ler(`matangas/${id}`).numKamones, 2);
  assert.equal((await uma(() => s.matangas.sair('ana', id))).code, 'failed-precondition');
  assert.equal((await s.matangas.sair('bruno', id)).resultado, 'SAIU');
  assert.equal(s.bd.ler(`matangas/${id}`).numKamones, 1);
  assert.equal(s.bd.ler(`matangas/${id}/kamones/bruno`), undefined);
});

test('Matanga: id tem de começar pelo uid, nome mínimo, capa tem de ser do Cloudinary desta Matanga', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  assert.equal((await uma(() => s.matangas.criar('ana', { ...dadosM('ana'), id: 'outro-m1-abcdef' }))).code, 'invalid-argument');
  assert.equal((await uma(() => s.matangas.criar('ana', { ...dadosM('ana'), nome: 'ab' }))).code, 'invalid-argument');
  assert.equal((await uma(() => s.matangas.criar('ana', { ...dadosM('ana'), capaUrl: 'https://evil.example/x.jpg' }))).code, 'invalid-argument');
  const ok = `https://res.cloudinary.com/demo/image/upload/v1700000000/matangas/${idM('ana')}/capa_1700000000000.jpg`;
  const deOutroProjecto = `https://res.cloudinary.com/outro/image/upload/v1/matangas/${idM('ana')}/capa_1700000000000.jpg`;
  const deOutraMatanga = 'https://res.cloudinary.com/demo/image/upload/v1/matangas/rui-m1-abcdef/capa_1700000000000.jpg';
  assert.equal((await uma(() => s.matangas.criar('ana', { ...dadosM('ana'), capaUrl: deOutroProjecto }))).code, 'invalid-argument');
  assert.equal((await uma(() => s.matangas.criar('ana', { ...dadosM('ana'), capaUrl: deOutraMatanga }))).code, 'invalid-argument');
  assert.equal((await s.matangas.criar('ana', { ...dadosM('ana'), capaUrl: ok })).resultado, 'CRIADA');
  assert.equal(s.bd.ler(`matangas/${idM('ana')}`).capaUrl, ok);
});

test('Matanga privada: pedido de entrada, administrador aceita; recusa; cancelar', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana', { privada: true }));
  const id = idM('ana');
  assert.equal((await s.matangas.entrar('bruno', id)).resultado, 'PEDIDO_ENVIADO');
  assert.equal((await s.matangas.entrar('bruno', id)).resultado, 'PEDIDO_JA_ENVIADO');
  assert.equal(s.bd.ler(`matangas/${id}`).numPedidos, 1);
  assert.equal(s.bd.ler(`matangas/${id}`).numKamones, 1);
  assert.equal((await uma(() => s.matangas.responderPedido('sofia', id, 'bruno', true))).code, 'permission-denied');
  assert.equal((await s.matangas.responderPedido('ana', id, 'bruno', true)).resultado, 'ACEITE');
  assert.equal(s.bd.ler(`matangas/${id}`).numPedidos, 0);
  assert.equal(s.bd.ler(`matangas/${id}`).numKamones, 2);
  assert.equal(s.bd.ler(`matangas/${id}/kamones/bruno`).entrouPor, 'PEDIDO_ACEITE');

  await s.matangas.entrar('sofia', id);
  assert.equal((await s.matangas.responderPedido('ana', id, 'sofia', false)).resultado, 'RECUSADO');
  assert.equal(s.bd.ler(`matangas/${id}/pedidos/sofia`), undefined);
  await s.matangas.entrar('sofia', id);
  assert.equal((await s.matangas.cancelarPedido('sofia', id)).resultado, 'CANCELADO');
  assert.equal(s.bd.ler(`matangas/${id}`).numPedidos, 0);
});

test('Convites: só Kamones convidam (em privadas só administradores); aceitar entra; convidar quem pediu entra já', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia', 'diogo'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana', { privada: true }));
  const id = idM('ana');
  assert.equal((await uma(() => s.matangas.convidar('sofia', id, 'bruno'))).code, 'permission-denied'); // não é Kamone
  assert.equal((await s.matangas.convidar('ana', id, 'bruno')).resultado, 'CONVIDADO');
  assert.equal((await s.matangas.convidar('ana', id, 'bruno')).resultado, 'JA_CONVIDADO');
  assert.equal(s.bd.ler(`matangas/${id}/pedidos/bruno`).tipo, 'CONVITE');
  assert.equal((await s.matangas.responderConvite('bruno', id, true)).resultado, 'ENTROU');
  assert.equal(s.bd.ler(`matangas/${id}`).numKamones, 2);
  // membro não convida numa privada
  assert.equal((await uma(() => s.matangas.convidar('bruno', id, 'sofia'))).code, 'permission-denied');
  // quem pediu e é depois convidado entra já
  await s.matangas.entrar('sofia', id);
  assert.equal((await s.matangas.convidar('ana', id, 'sofia')).resultado, 'ENTROU');
  assert.equal(s.bd.ler(`matangas/${id}`).numPedidos, 0);
  // recusar convite
  await s.matangas.convidar('ana', id, 'diogo');
  assert.equal((await s.matangas.responderConvite('diogo', id, false)).resultado, 'CANCELADO');
  assert.equal((await uma(() => s.matangas.responderConvite('diogo', id, true))).code, 'not-found');
});

test('Bloqueio impede convidar e entrar por convite', async () => {
  const s = montar();
  ['ana', 'bruno'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana'));
  await s.amizades.bloquear('bruno', 'ana');
  assert.equal((await uma(() => s.matangas.convidar('ana', idM('ana'), 'bruno'))).code, 'failed-precondition');
  assert.equal((await uma(() => s.matangas.entrar('bruno', idM('ana')))).code, 'not-found');
});

test('Código: entra mesmo numa privada; renovar invalida o anterior', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia'].forEach(u => pessoa(s.bd, u));
  const { codigo: cod } = await s.matangas.criar('ana', dadosM('ana', { privada: true }));
  const id = idM('ana');
  assert.equal((await s.matangas.entrarPorCodigo('bruno', cod.toLowerCase())).resultado, 'ENTROU');
  assert.equal((await uma(() => s.matangas.entrarPorCodigo('bruno', 'ZZZZZZ'))).code, 'not-found');
  assert.equal((await uma(() => s.matangas.renovarCodigo('bruno', id))).code, 'permission-denied');
  const novo = (await s.matangas.renovarCodigo('ana', id)).codigo;
  assert.notEqual(novo, cod);
  assert.equal(s.bd.ler(`codigosMatanga/${cod}`), undefined);
  assert.equal((await uma(() => s.matangas.entrarPorCodigo('sofia', cod))).code, 'not-found');
  assert.equal((await s.matangas.entrarPorCodigo('sofia', novo)).resultado, 'ENTROU');
});

test('Papéis: administrador remove membros, não administradores nem o dono; só o dono nomeia e transfere', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia', 'diogo'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana'));
  const id = idM('ana');
  for (const u of ['bruno', 'sofia', 'diogo']) await s.matangas.entrar(u, id);
  assert.equal((await uma(() => s.matangas.definirPapel('bruno', id, 'sofia', 'ADMIN'))).code, 'permission-denied');
  await s.matangas.definirPapel('ana', id, 'bruno', 'ADMIN');
  await s.matangas.definirPapel('ana', id, 'sofia', 'ADMIN');
  assert.equal((await uma(() => s.matangas.remover('bruno', id, 'sofia'))).code, 'permission-denied'); // admin não remove admin
  assert.equal((await uma(() => s.matangas.remover('bruno', id, 'ana'))).code, 'permission-denied'); // nem o dono
  assert.equal((await s.matangas.remover('bruno', id, 'diogo')).resultado, 'REMOVIDO');
  assert.equal(s.bd.ler(`matangas/${id}`).numKamones, 3);
  assert.equal((await s.matangas.remover('ana', id, 'sofia')).resultado, 'REMOVIDO');

  assert.equal((await uma(() => s.matangas.transferirPosse('bruno', id, 'ana'))).code, 'permission-denied');
  assert.equal((await uma(() => s.matangas.transferirPosse('ana', id, 'diogo'))).code, 'failed-precondition'); // não é Kamone
  assert.equal((await s.matangas.transferirPosse('ana', id, 'bruno')).resultado, 'TRANSFERIDA');
  assert.equal(s.bd.ler(`matangas/${id}`).donoId, 'bruno');
  assert.equal(s.bd.ler(`matangas/${id}/kamones/bruno`).papel, 'DONO');
  assert.equal(s.bd.ler(`matangas/${id}/kamones/ana`).papel, 'ADMIN');
  assert.equal((await s.matangas.sair('ana', id)).resultado, 'SAIU'); // o antigo dono já pode sair
});

test('Editar: só dono/administradores; eliminar: só o dono e apaga tudo', async () => {
  const s = montar();
  ['ana', 'bruno'].forEach(u => pessoa(s.bd, u));
  const { codigo: cod } = await s.matangas.criar('ana', dadosM('ana'));
  const id = idM('ana');
  await s.matangas.entrar('bruno', id);
  assert.equal((await uma(() => s.matangas.editar('bruno', id, { nome: 'Outro nome' }))).code, 'permission-denied');
  await s.matangas.editar('ana', id, { nome: 'Kero Runners 2', privada: true });
  assert.equal(s.bd.ler(`matangas/${id}`).nome, 'Kero Runners 2');
  assert.equal(s.bd.ler(`matangas/${id}`).nomeNormalizado, 'kero runners 2');
  assert.equal((await uma(() => s.matangas.eliminar('bruno', id))).code, 'permission-denied');
  const r = await s.matangas.eliminar('ana', id);
  assert.equal(r.resultado, 'ELIMINADA');
  assert.equal(s.bd.ler(`matangas/${id}`), undefined);
  assert.equal(s.bd.listar(`matangas/${id}/kamones`).length, 0);
  assert.equal(s.bd.ler(`codigosMatanga/${cod}`), undefined);
});

// ------------------------------------------------------------------------------ eventos: vagas
test('Eventos: criar (gratuito, organizador inscrito, código de presença) e editar', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  assert.equal((await uma(() => s.eventos.criar('ana', { ...dadosE('ana'), preco: 2000 }))).code, 'permission-denied'); // sem ser organizador aprovado (Fase 13)
  await s.eventos.criar('ana', dadosE('ana'));
  const id = idE('ana');
  const e = s.bd.ler(`eventos/${id}`);
  assert.equal(e.preco, 0);
  assert.equal(e.numInscritos, 1);
  assert.equal(e.estado, 'ACTIVO');
  assert.match(codigo(s.bd, id), /^\d{6}$/);
  assert.equal(s.bd.ler(`eventos/${id}/inscritos/ana`).organizador, true);
  assert.equal((await uma(() => s.eventos.editar('bruno', id, { titulo: 'Titulo novo' }))).code, 'permission-denied');
  await s.eventos.editar('ana', id, { local: 'Marginal' });
  assert.equal(s.bd.ler(`eventos/${id}`).local, 'Marginal');
  assert.equal((await uma(() => s.eventos.editar('ana', id, { capacidade: 0 }))).code, 'invalid-argument');
});

test('SEM SOBREVENDA: 40 inscrições simultâneas para 5 vagas (1 do organizador) => 4 entram, contador certo', async () => {
  const s = montar();
  pessoa(s.bd, 'org');
  const pessoas = Array.from({ length: 40 }, (_, i) => `p${i}`);
  pessoas.forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { capacidade: 5 }));
  const id = idE('org');
  const res = await Promise.all(pessoas.map(u => s.eventos.inscrever(u, id).then(r => r.resultado, e => e.code)));
  assert.equal(res.filter(r => r === 'CONFIRMADA').length, 4);
  assert.equal(res.filter(r => r === 'resource-exhausted').length, 36);
  assert.equal(s.bd.ler(`eventos/${id}`).numInscritos, 5);
  assert.equal(s.bd.listar(`eventos/${id}/inscritos`).length, 5);
  assert.ok(s.bd.estatisticas.repeticoes > 0, 'houve contenção real (transacções repetidas)');
});

test('Inscrever é idempotente (o mesmo utilizador 10x em simultâneo ocupa 1 vaga); cancelar liberta a vaga', async () => {
  const s = montar();
  ['org', 'bruno', 'sofia'].forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { capacidade: 2 }));
  const id = idE('org');
  const r = await Promise.all(Array.from({ length: 10 }, () => s.eventos.inscrever('bruno', id).then(x => x.resultado, e => e.code)));
  assert.equal(r.filter(x => x === 'CONFIRMADA').length, 1);
  assert.equal(r.filter(x => x === 'JA_INSCRITO').length, 9);
  assert.equal(s.bd.ler(`eventos/${id}`).numInscritos, 2);
  assert.equal((await uma(() => s.eventos.inscrever('sofia', id))).code, 'resource-exhausted');
  assert.equal((await s.eventos.cancelarInscricao('bruno', id)).resultado, 'CANCELADA');
  assert.equal((await s.eventos.cancelarInscricao('bruno', id)).resultado, 'NAO_INSCRITO');
  assert.equal(s.bd.ler(`eventos/${id}`).numInscritos, 1);
  assert.equal((await s.eventos.inscrever('sofia', id)).resultado, 'CONFIRMADA');
  assert.equal((await uma(() => s.eventos.cancelarInscricao('org', id))).code, 'failed-precondition');
});

test('Com aprovação: pendentes ocupam vaga; organizador aprova/recusa; a recusa liberta', async () => {
  const s = montar();
  ['org', 'a', 'b', 'c'].forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { capacidade: 3, aprovacao: true }));
  const id = idE('org');
  assert.equal((await s.eventos.inscrever('a', id)).resultado, 'PENDENTE');
  assert.equal((await s.eventos.inscrever('b', id)).resultado, 'PENDENTE');
  assert.equal((await uma(() => s.eventos.inscrever('c', id))).code, 'resource-exhausted'); // pendentes contam
  assert.equal(s.bd.ler(`eventos/${id}`).numPendentes, 2);
  assert.equal((await uma(() => s.eventos.decidirInscricao('a', id, 'b', true))).code, 'permission-denied');
  assert.equal((await s.eventos.decidirInscricao('org', id, 'a', true)).resultado, 'CONFIRMADA');
  assert.equal((await s.eventos.decidirInscricao('org', id, 'b', false)).resultado, 'RECUSADA');
  const e = s.bd.ler(`eventos/${id}`);
  assert.deepEqual([e.numInscritos, e.numPendentes], [2, 0]);
  assert.equal((await s.eventos.inscrever('c', id)).resultado, 'PENDENTE');
});

test('Inscrição: evento cancelado/terminado recusado; capacidade não desce abaixo dos inscritos', async () => {
  const s = montar();
  ['org', 'a', 'b'].forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { capacidade: 4 }));
  const id = idE('org');
  await s.eventos.inscrever('a', id);
  await s.eventos.inscrever('b', id);
  assert.equal((await uma(() => s.eventos.editar('org', id, { capacidade: 2 }))).code, 'failed-precondition');
  await s.eventos.editar('org', id, { capacidade: 3 });
  s.avancar(48 * HORA + 5 * HORA);
  pessoa(s.bd, 'tarde');
  assert.equal((await uma(() => s.eventos.inscrever('tarde', id))).code, 'failed-precondition'); // já terminou
  s.definirAgora(AGORA);
  assert.equal((await s.eventos.cancelar('org', id, { motivo: 'Chuva forte' })).resultado, 'CANCELADO');
  assert.equal((await s.eventos.cancelar('org', id)).resultado, 'JA_CANCELADO');
  assert.equal((await uma(() => s.eventos.inscrever('tarde', id))).code, 'failed-precondition');
  assert.equal((await uma(() => s.eventos.editar('org', id, { titulo: 'Novo' }))).code, 'failed-precondition');
});

test('Eventos só para Kamones: exigem Matanga, só administradores criam, só Kamones inscrevem', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana'));
  const mid = idM('ana');
  await s.matangas.entrar('bruno', mid);
  assert.equal((await uma(() => s.eventos.criar('ana', dadosE('ana', { visibilidade: 'KAMONES' })))).code, 'invalid-argument'); // sem Matanga
  assert.equal((await uma(() => s.eventos.criar('bruno', { ...dadosE('bruno'), matangaId: mid }))).code, 'permission-denied'); // membro
  await s.eventos.criar('ana', dadosE('ana', { matangaId: mid, visibilidade: 'KAMONES', capacidade: 10 }));
  const id = idE('ana');
  assert.equal(s.bd.ler(`eventos/${id}`).matangaNome, 'Kero Runners');
  assert.equal((await uma(() => s.eventos.inscrever('sofia', id))).code, 'permission-denied');
  assert.equal((await s.eventos.inscrever('bruno', id)).resultado, 'CONFIRMADA');
});

test('SAIR DA MATANGA remove o acesso: inscrições em eventos só-Kamones canceladas e vagas libertadas (também se removido)', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana'));
  const mid = idM('ana');
  await s.matangas.entrar('bruno', mid);
  await s.matangas.entrar('sofia', mid);
  await s.eventos.criar('ana', dadosE('ana', { matangaId: mid, visibilidade: 'KAMONES', capacidade: 10 }));
  await s.eventos.criar('ana', dadosE('ana', { id: idE('ana', 'e2'), matangaId: mid, visibilidade: 'PUBLICO', capacidade: 10 }));
  const [e1, e2] = [idE('ana'), idE('ana', 'e2')];
  for (const u of ['bruno', 'sofia']) { await s.eventos.inscrever(u, e1); await s.eventos.inscrever(u, e2); }
  assert.equal(s.bd.ler(`eventos/${e1}`).numInscritos, 3);

  await s.matangas.sair('bruno', mid);
  await s.limpeza.aoRemoverKamone(mid, 'bruno'); // o trigger
  assert.equal(s.bd.ler(`matangas/${mid}/kamones/bruno`), undefined);
  assert.equal(s.bd.ler(`eventos/${e1}/inscritos/bruno`), undefined, 'inscrição no evento só-Kamones foi retirada');
  assert.equal(s.bd.ler(`eventos/${e1}`).numInscritos, 2, 'vaga libertada');
  assert.ok(s.bd.ler(`eventos/${e2}/inscritos/bruno`), 'o evento público mantém a inscrição');
  assert.equal((await uma(() => s.eventos.inscrever('bruno', e1))).code, 'permission-denied', 'e já não se consegue voltar a inscrever');

  await s.matangas.remover('ana', mid, 'sofia');
  await s.limpeza.aoRemoverKamone(mid, 'sofia');
  assert.equal(s.bd.ler(`eventos/${e1}/inscritos/sofia`), undefined);
  // idempotente
  assert.equal((await s.limpeza.aoRemoverKamone(mid, 'sofia')).retiradas, 0);
});

test('Eliminar a Matanga: eventos só-Kamones cancelam-se e os restantes ficam independentes', async () => {
  const s = montar();
  ['ana', 'bruno'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana'));
  const mid = idM('ana');
  await s.eventos.criar('ana', dadosE('ana', { matangaId: mid, visibilidade: 'KAMONES' }));
  await s.eventos.criar('ana', dadosE('ana', { id: idE('ana', 'e2'), matangaId: mid }));
  await s.matangas.eliminar('ana', mid, { aoApagar: id => s.eventos.tratarEventosDaMatanga(id) });
  assert.equal(s.bd.ler(`eventos/${idE('ana')}`).estado, 'CANCELADO');
  assert.equal(s.bd.ler(`eventos/${idE('ana', 'e2')}`).estado, 'ACTIVO');
  assert.equal(s.bd.ler(`eventos/${idE('ana', 'e2')}`).matangaId, null);
});

// ------------------------------------------------------------------------------ presença e pontos
async function eventoComInscritos(s, { capacidade = 10, extra = {} } = {}) {
  ['org', 'bruno', 'sofia'].forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { capacidade, ...extra }));
  const id = idE('org');
  await s.eventos.inscrever('bruno', id);
  await s.eventos.inscrever('sofia', id);
  return id;
}
const livroEvento = (bd, uid) => bd.listar(`utilizadores/${uid}/transaccoes`).filter(t => t.tipo === 'BONUS_PARTICIPACAO_EVENTO');
const posicao = (p = {}) => ({ latitude: -8.8137, longitude: 13.2302, precisao: 10, timestampMs: AGORA + 48 * HORA, ...p });

test('Presença por localização: janela, distância, precisão e idade da posição', async () => {
  const s = montar();
  const id = await eventoComInscritos(s);
  const pedir = (extra = {}, uid = 'bruno') => s.eventos.confirmarPresenca(uid, id, { metodo: 'LOCALIZACAO', ...posicao(extra) });
  // antes de abrir a janela (1 h antes)
  assert.equal((await uma(() => pedir({ timestampMs: AGORA }))).code, 'failed-precondition');
  s.avancar(48 * HORA - 30 * 60e3); // 30 min antes do início
  const a = () => AGORA + 48 * HORA - 30 * 60e3;
  assert.match((await uma(() => pedir({ latitude: -8.83, timestampMs: a() }))).message, /Estás a/); // ~1,9 km
  assert.match((await uma(() => pedir({ precisao: 500, timestampMs: a() }))).message, /GPS/);
  assert.match((await uma(() => pedir({ timestampMs: a() - 10 * 60e3 }))).message, /desactualizada/);
  assert.equal((await uma(() => pedir({ latitude: 'x', timestampMs: a() }))).code, 'invalid-argument');
  assert.equal(livroEvento(s.bd, 'bruno').length, 0);
  const ok = await pedir({ timestampMs: a() });
  assert.equal(ok.resultado, 'CONFIRMADA');
  assert.equal(ok.pontos, 30);
  assert.equal(s.bd.ler('utilizadores/bruno').saldoPontos, 30);
  assert.equal(s.bd.ler(`eventos/${id}`).numPresentes, 1);
  assert.equal(s.bd.ler(`eventos/${id}/inscritos/bruno`).presente, true);
  // depois de fechar a janela
  s.avancar(10 * HORA);
  assert.match((await uma(() => s.eventos.confirmarPresenca('sofia', id, { metodo: 'LOCALIZACAO', ...posicao({ timestampMs: AGORA + 48 * HORA - 30 * 60e3 + 10 * HORA }) }))).message, /fechou/);
});

test('PONTOS UMA SÓ VEZ: 8 confirmações simultâneas (localização + código + organizador) pagam um único movimento', async () => {
  const s = montar();
  const id = await eventoComInscritos(s);
  s.avancar(48 * HORA);
  const cod = codigo(s.bd, id);
  const agora = s.agora();
  const pedidos = [
    ...Array.from({ length: 3 }, () => s.eventos.confirmarPresenca('bruno', id, { metodo: 'LOCALIZACAO', ...posicao({ timestampMs: agora }) })),
    ...Array.from({ length: 3 }, () => s.eventos.confirmarPresenca('bruno', id, { metodo: 'CODIGO', codigo: cod })),
    ...Array.from({ length: 2 }, () => s.eventos.marcarPresenca('org', id, 'bruno')),
  ].map(p => p.then(r => r.resultado, e => e.code));
  const res = await Promise.all(pedidos);
  assert.equal(res.filter(r => r === 'CONFIRMADA').length, 1, JSON.stringify(res));
  assert.equal(res.filter(r => r === 'JA_CONFIRMADA').length, 7, JSON.stringify(res));
  assert.equal(livroEvento(s.bd, 'bruno').length, 1);
  assert.equal(s.bd.ler('utilizadores/bruno').saldoPontos, 30);
  assert.equal(s.bd.ler(`eventos/${id}`).numPresentes, 1);
  // repetir mais tarde também não paga
  assert.equal((await s.eventos.confirmarPresenca('bruno', id, { metodo: 'CODIGO', codigo: cod })).resultado, 'JA_CONFIRMADA');
  assert.equal(s.bd.ler('utilizadores/bruno').saldoPontos, 30);
  // o movimento tem id determinístico e aponta ao evento
  assert.ok(s.bd.ler(`utilizadores/bruno/transaccoes/mov.BONUS_PARTICIPACAO_EVENTO.${id}`));
  const audit = await s.servicoPontos.auditarSaldo('bruno');
  assert.equal(audit.resultado, 'COERENTE');
});

test('Presença por código: errado conta tentativas (máx. 5) e bloqueia, mesmo com o código certo depois', async () => {
  const s = montar();
  const id = await eventoComInscritos(s);
  s.avancar(48 * HORA);
  const cod = codigo(s.bd, id);
  const errado = cod === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) {
    const e = await uma(() => s.eventos.confirmarPresenca('sofia', id, { metodo: 'CODIGO', codigo: errado }));
    assert.match(e.message, /Código errado/);
  }
  assert.equal(s.bd.ler(`eventos/${id}/inscritos/sofia`).tentativasCodigo, 5);
  assert.equal((await uma(() => s.eventos.confirmarPresenca('sofia', id, { metodo: 'CODIGO', codigo: cod }))).code, 'resource-exhausted');
  assert.equal(livroEvento(s.bd, 'sofia').length, 0);
  // o organizador pode marcar à mão e renovar o código
  assert.equal((await s.eventos.marcarPresenca('org', id, 'sofia')).pontos, 30);
  assert.equal((await uma(() => s.eventos.renovarCodigoPresenca('bruno', id))).code, 'permission-denied');
  assert.match((await s.eventos.renovarCodigoPresenca('org', id)).codigo, /^\d{6}$/);
});

test('Presença: só inscritos CONFIRMADOS; organizador não ganha pontos; evento sem coordenadas pede código; cancelado não paga', async () => {
  const s = montar();
  ['org', 'a', 'b', 'x'].forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { aprovacao: true, latitude: null, longitude: null }));
  const id = idE('org');
  await s.eventos.inscrever('a', id); // pendente
  s.avancar(48 * HORA);
  const cod = codigo(s.bd, id);
  assert.match((await uma(() => s.eventos.confirmarPresenca('a', id, { metodo: 'CODIGO', codigo: cod }))).message, /aprovada/);
  assert.match((await uma(() => s.eventos.confirmarPresenca('x', id, { metodo: 'CODIGO', codigo: cod }))).message, /inscrito/);
  assert.match((await uma(() => s.eventos.confirmarPresenca('a', id, { metodo: 'LOCALIZACAO', ...posicao({ timestampMs: s.agora() }) }))).message, /ponto de encontro|aprovada/);
  await s.eventos.decidirInscricao('org', id, 'a', true);
  assert.match((await uma(() => s.eventos.confirmarPresenca('a', id, { metodo: 'LOCALIZACAO', ...posicao({ timestampMs: s.agora() }) }))).message, /ponto de encontro/);
  const o = await s.eventos.confirmarPresenca('org', id, { metodo: 'CODIGO', codigo: cod });
  assert.equal(o.pontos, 0);
  assert.equal(livroEvento(s.bd, 'org').length, 0);
  await s.eventos.cancelar('org', id, { motivo: 'Sem local' });
  assert.match((await uma(() => s.eventos.confirmarPresenca('a', id, { metodo: 'CODIGO', codigo: cod }))).message, /cancelado/);
});

test('Pontos de participação seguem a regra configurada (0 desliga) e o saldo bate com o livro', async () => {
  const s = montar();
  const id = await eventoComInscritos(s);
  s.bd.escrever('configuracao/regrasPontuacao', { pontosPorParticipacaoEvento: 75 });
  s.avancar(48 * HORA);
  assert.equal((await s.eventos.marcarPresenca('org', id, 'bruno')).pontos, 75);
  s.bd.escrever('configuracao/regrasPontuacao', { pontosPorParticipacaoEvento: 0 });
  const r = await s.eventos.marcarPresenca('org', id, 'sofia');
  assert.equal(r.pontos, 0);
  assert.equal(s.bd.ler(`eventos/${id}/inscritos/sofia`).presente, true);
  assert.equal(s.bd.ler('utilizadores/sofia').saldoPontos, 0);
  assert.equal((await s.servicoPontos.auditarSaldo('bruno')).resultado, 'COERENTE');
});

// ------------------------------------------------------------------------------ denúncias
test('Denunciar Matanga: 3 denunciantes ocultam-na; o moderador remove ou mantém', async () => {
  const s = montar();
  ['ana', 'd1', 'd2', 'd3'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana'));
  const id = idM('ana');
  assert.equal((await uma(() => s.denuncias.denunciar('ana', { alvoTipo: 'MATANGA', alvoId: id, motivo: 'SPAM' }))).code, 'failed-precondition');
  const r1 = await s.denuncias.denunciar('d1', { alvoTipo: 'MATANGA', alvoId: id, motivo: 'SPAM' });
  assert.equal(r1.resultado, 'DENUNCIADO');
  assert.equal((await s.denuncias.denunciar('d1', { alvoTipo: 'MATANGA', alvoId: id, motivo: 'SPAM' })).resultado, 'JA_DENUNCIADO');
  await s.denuncias.denunciar('d2', { alvoTipo: 'MATANGA', alvoId: id, motivo: 'FALSO' });
  assert.equal(s.bd.ler(`matangas/${id}`).estado, 'ACTIVA');
  const r3 = await s.denuncias.denunciar('d3', { alvoTipo: 'MATANGA', alvoId: id, motivo: 'IMPROPRIO' });
  assert.equal(r3.ocultado, true);
  assert.equal(s.bd.ler(`matangas/${id}`).estado, 'EM_REVISAO');
  assert.equal(s.bd.ler(`denuncias/${r1.id}`).copia.nome, 'Kero Runners');
  const m = await s.denuncias.moderar({ denunciaId: r1.id, decisao: 'REMOVER', nota: 'Conteúdo impróprio', porUid: 'mod' });
  assert.equal(m.denuncias, 3);
  assert.equal(s.bd.ler(`matangas/${id}`).estado, 'REMOVIDA');
  assert.equal((await uma(() => s.denuncias.denunciar('d1', { alvoTipo: 'MATANGA', alvoId: id, motivo: 'SPAM' }))).code, 'not-found');
});

test('Matanga em revisão: Kamones mantêm-se, quem não é Kamone não entra nem é convidado; moderar reactiva', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana'));
  const id = idM('ana');
  await s.matangas.moderar(id, 'EM_REVISAO');
  assert.equal((await uma(() => s.matangas.entrar('bruno', id))).code, 'not-found');
  assert.equal((await uma(() => s.matangas.convidar('ana', id, 'sofia'))).code, 'failed-precondition');
  assert.equal((await s.matangas.moderar(id, 'ACTIVA')).resultado, 'ALTERADA');
  assert.equal((await s.matangas.entrar('bruno', id)).resultado, 'ENTROU');
  assert.equal((await uma(() => s.matangas.moderar(id, 'INVENTADO'))).code, 'invalid-argument');
});

// ------------------------------------------------------------------------------ notificações
const lista = (bd, uid) => bd.listar(`utilizadores/${uid}/notificacoes`);
const criado = (dados, params = {}, id = 'evt-1') => ({ id, params, data: { data: () => dados } });
const alterado = (antes, depois, params = {}, id = 'evt-1') => ({ id, params, data: { before: { data: () => antes }, after: { data: () => depois } } });

test('Notificações: convite, pedido de entrada (dono e administradores) e pedido aceite', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana', { privada: true }));
  const id = idM('ana');
  await s.matangas.convidar('ana', id, 'bruno');
  await s.gatilhos.aoCriarPedidoMatanga(criado(s.bd.ler(`matangas/${id}/pedidos/bruno`), { id, uid: 'bruno' }));
  const n = lista(s.bd, 'bruno');
  assert.equal(n.length, 1);
  assert.equal(n[0].tipo, 'CONVITE_MATANGA');
  assert.match(n[0].mensagem, /Kero Runners/);
  assert.equal(n[0].ecra, 'DETALHE_CLUBE');
  assert.equal(n[0].params.matangaId, id);

  await s.matangas.entrar('sofia', id);
  await s.gatilhos.aoCriarPedidoMatanga(criado(s.bd.ler(`matangas/${id}/pedidos/sofia`), { id, uid: 'sofia' }));
  assert.equal(lista(s.bd, 'ana').filter(x => x.tipo === 'PEDIDO_ENTRADA_MATANGA').length, 1);
  assert.equal(lista(s.bd, 'sofia').length, 0);

  await s.matangas.responderPedido('ana', id, 'sofia', true);
  await s.gatilhos.aoCriarKamone(criado(s.bd.ler(`matangas/${id}/kamones/sofia`), { id, uid: 'sofia' }));
  assert.equal(lista(s.bd, 'sofia')[0].tipo, 'PEDIDO_MATANGA_ACEITE');
  // entrar livre não notifica ninguém; repetir o evento não duplica
  await s.gatilhos.aoCriarKamone(criado(s.bd.ler(`matangas/${id}/kamones/sofia`), { id, uid: 'sofia' }));
  assert.equal(lista(s.bd, 'sofia').length, 1);
  await s.gatilhos.aoCriarKamone(criado(s.bd.ler(`matangas/${id}/kamones/ana`), { id, uid: 'ana' }));
  assert.equal(lista(s.bd, 'ana').filter(x => x.tipo === 'PEDIDO_MATANGA_ACEITE').length, 0);
});

test('Notificações: preferência da comunidade desligada não recebe nada; bloqueado não recebe o convite', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  pessoa(s.bd, 'bruno', { preferencias: { notificacoesComunidade: false } });
  pessoa(s.bd, 'sofia');
  await s.matangas.criar('ana', dadosM('ana'));
  const id = idM('ana');
  await s.matangas.convidar('ana', id, 'bruno');
  await s.gatilhos.aoCriarPedidoMatanga(criado(s.bd.ler(`matangas/${id}/pedidos/bruno`), { id, uid: 'bruno' }));
  assert.equal(lista(s.bd, 'bruno').length, 0);
  await s.matangas.convidar('ana', id, 'sofia');
  await s.amizades.bloquear('sofia', 'ana'); // bloqueou depois de convidada
  await s.gatilhos.aoCriarPedidoMatanga(criado(s.bd.ler(`matangas/${id}/pedidos/sofia`), { id, uid: 'sofia' }));
  assert.equal(lista(s.bd, 'sofia').length, 0);
});

test('Notificações: evento cancelado avisa os inscritos (não o organizador); alterado avisa os confirmados; uma só vez', async () => {
  const s = montar();
  const id = await eventoComInscritos(s);
  const antes = s.bd.ler(`eventos/${id}`);
  await s.eventos.editar('org', id, { local: 'Marginal de Luanda' });
  const meio = s.bd.ler(`eventos/${id}`);
  await s.gatilhos.aoAlterarEvento(alterado(antes, meio, { id }));
  assert.equal(lista(s.bd, 'bruno').filter(x => x.tipo === 'EVENTO_ALTERADO').length, 1);
  assert.match(lista(s.bd, 'bruno')[0].mensagem, /Marginal de Luanda/);
  await s.gatilhos.aoAlterarEvento(alterado(antes, meio, { id }));
  assert.equal(lista(s.bd, 'bruno').filter(x => x.tipo === 'EVENTO_ALTERADO').length, 1);
  // mudar só a descrição não notifica
  await s.gatilhos.aoAlterarEvento(alterado(meio, { ...meio, descricao: 'x' }, { id }));
  assert.equal(lista(s.bd, 'bruno').length, 1);

  await s.eventos.cancelar('org', id, { motivo: 'Chuva forte' });
  await s.gatilhos.aoAlterarEvento(alterado(meio, s.bd.ler(`eventos/${id}`), { id }));
  const c = lista(s.bd, 'sofia').filter(x => x.tipo === 'EVENTO_CANCELADO');
  assert.equal(c.length, 1);
  assert.match(c[0].mensagem, /Chuva forte/);
  assert.equal(lista(s.bd, 'org').length, 0);
});

test('Notificações: inscrição aprovada e presença confirmada (com pontos)', async () => {
  const s = montar();
  ['org', 'a'].forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { aprovacao: true }));
  const id = idE('org');
  await s.eventos.inscrever('a', id);
  const p0 = s.bd.ler(`eventos/${id}/inscritos/a`);
  await s.eventos.decidirInscricao('org', id, 'a', true);
  const p1 = s.bd.ler(`eventos/${id}/inscritos/a`);
  await s.gatilhos.aoActualizarInscrito(alterado(p0, p1, { id, uid: 'a' }));
  assert.equal(lista(s.bd, 'a')[0].tipo, 'INSCRICAO_EVENTO_ACEITE');
  s.avancar(48 * HORA);
  await s.eventos.marcarPresenca('org', id, 'a');
  await s.gatilhos.aoActualizarInscrito(alterado(p1, s.bd.ler(`eventos/${id}/inscritos/a`), { id, uid: 'a' }));
  const pres = lista(s.bd, 'a').find(x => x.tipo === 'PRESENCA_EVENTO');
  assert.match(pres.mensagem, /30 pontos/);
});

test('LEMBRETES: 24 h e 1 h antes, uma vez por inscrito, só confirmados, sem repetir na passagem seguinte', async () => {
  const s = montar();
  ['org', 'a', 'b', 'c'].forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { dataMs: AGORA + 30 * HORA, aprovacao: true, capacidade: 10 }));
  const id = idE('org');
  await s.eventos.inscrever('a', id);
  await s.eventos.inscrever('b', id);
  await s.eventos.decidirInscricao('org', id, 'a', true); // b continua pendente
  // a mais de 24 h: nada
  assert.deepEqual(await s.gatilhos.enviarLembretesEventos(), { eventos: 0, enviados: 0 });
  s.avancar(7 * HORA); // faltam 23 h
  const r1 = await s.gatilhos.enviarLembretesEventos();
  assert.deepEqual(r1, { eventos: 1, enviados: 1 });
  const l = lista(s.bd, 'a');
  assert.equal(l.length, 1);
  assert.match(l[0].titulo, /Amanhã/);
  assert.match(l[0].mensagem, /Parque da Cidadela/);
  assert.equal(lista(s.bd, 'b').length, 0, 'pendente não é lembrado');
  assert.equal(lista(s.bd, 'org').length, 0);
  assert.deepEqual(await s.gatilhos.enviarLembretesEventos(), { eventos: 0, enviados: 0 }, 'não repete');
  s.avancar(21 * HORA + 30 * 60e3); // faltam 1 h 30 -> ainda H24 feito, H1 só aos 70 min
  assert.deepEqual(await s.gatilhos.enviarLembretesEventos(), { eventos: 0, enviados: 0 });
  s.avancar(25 * 60e3); // faltam 65 min
  assert.deepEqual(await s.gatilhos.enviarLembretesEventos(), { eventos: 1, enviados: 1 });
  assert.equal(lista(s.bd, 'a').length, 2);
  assert.match(lista(s.bd, 'a').find(x => /daqui a pouco/.test(x.titulo)).mensagem, /Parque/);
  assert.ok(s.envios.length === 0, 'sem dispositivos registados não há push (a lista mantém-se)');
});

test('LEMBRETES: evento criado a menos de 70 min só recebe o de 1 h; cancelado não recebe; reagendar repõe os lembretes', async () => {
  const s = montar();
  ['org', 'a'].forEach(u => pessoa(s.bd, u));
  await s.eventos.criar('org', dadosE('org', { dataMs: AGORA + 50 * 60e3 }));
  const id = idE('org');
  await s.eventos.inscrever('a', id);
  await s.gatilhos.enviarLembretesEventos();
  assert.deepEqual(lista(s.bd, 'a').map(x => x.id.includes('H1')), [true]);
  await s.eventos.editar('org', id, { dataMs: AGORA + 20 * HORA });
  assert.equal(s.bd.ler(`eventos/${id}`).lembrete1Em, null);
  await s.gatilhos.enviarLembretesEventos();
  assert.equal(lista(s.bd, 'a').length, 2);
  await s.eventos.editar('org', id, { dataMs: AGORA + 22 * HORA });
  await s.eventos.cancelar('org', id);
  assert.deepEqual(await s.gatilhos.enviarLembretesEventos(), { eventos: 0, enviados: 0 });
});

test('Lembrete com push: chega aos dispositivos do inscrito com o canal e o destino certos', async () => {
  const s = montar();
  ['org', 'a'].forEach(u => pessoa(s.bd, u));
  s.bd.escrever('utilizadores/a/dispositivos/d1', { instalacaoId: 'd1', fcmToken: 'tok-1', pushActivo: true, ultimoAcesso: new Date(AGORA) });
  await s.eventos.criar('org', dadosE('org', { dataMs: AGORA + 10 * HORA }));
  await s.eventos.inscrever('a', idE('org'));
  await s.gatilhos.enviarLembretesEventos();
  assert.equal(s.envios.length, 1);
  assert.equal(s.envios[0].android.notification.channelId, 'comunidade');
  assert.equal(s.envios[0].data.ecra, 'DETALHE_EVENTO');
  assert.equal(s.envios[0].data.eventoId, idE('org'));
});

// ------------------------------------------------------------------------------ conta eliminada
test('Conta eliminada: o dono cede a posse ao administrador mais antigo; sem ninguém, a Matanga some; inscrições e eventos limpos', async () => {
  const s = montar();
  ['ana', 'bruno', 'sofia', 'sozinho'].forEach(u => pessoa(s.bd, u));
  await s.matangas.criar('ana', dadosM('ana'));
  const mid = idM('ana');
  await s.matangas.entrar('bruno', mid);
  s.avancar(1000);
  await s.matangas.entrar('sofia', mid);
  await s.matangas.definirPapel('ana', mid, 'sofia', 'ADMIN');
  await s.eventos.criar('ana', dadosE('ana', { capacidade: 10 }));
  await s.eventos.criar('bruno', dadosE('bruno', { capacidade: 10 }));
  await s.eventos.inscrever('ana', idE('bruno'));
  await s.matangas.criar('sozinho', dadosM('sozinho', { id: idM('sozinho', 'm2') }));

  const r = await s.limpeza.apagarDadosDoUtilizador('ana');
  assert.equal(r.posseTransferida, 1);
  assert.equal(s.bd.ler(`matangas/${mid}`).donoId, 'sofia');
  assert.equal(s.bd.ler(`matangas/${mid}/kamones/ana`), undefined);
  assert.equal(s.bd.ler(`matangas/${mid}`).numKamones, 2);
  assert.equal(s.bd.ler(`eventos/${idE('ana')}`).estado, 'CANCELADO');
  assert.equal(s.bd.ler(`eventos/${idE('bruno')}/inscritos/ana`), undefined);
  assert.equal(s.bd.ler(`eventos/${idE('bruno')}`).numInscritos, 1);

  const r2 = await s.limpeza.apagarDadosDoUtilizador('sozinho');
  assert.equal(r2.matangasEliminadas, 1);
  assert.equal(s.bd.ler(`matangas/${idM('sozinho', 'm2')}`), undefined);
});

// ------------------------------------------------------------------------------ handlers
test('Handlers: exigem sessão; administração exige o papel e audita; cancelar evento pela moderação notifica por trigger', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  const auditorias = [];
  const h = criarHandlersComunidade({
    matangas: s.matangas, eventos: s.eventos, limpeza: s.limpeza, log,
    autorizar: async (req, accao) => { if (req.auth?.uid !== 'mod') { const e = new Error('Sem permissão'); e.code = 'permission-denied'; throw e; } return { uid: 'mod', papeis: { moderador: true }, accao }; },
    auditar: async (base, efeito) => { auditorias.push(base); return efeito(); },
  });
  assert.equal((await uma(() => h.criarMatanga({ data: dadosM('ana') }))).code, 'unauthenticated');
  assert.equal((await h.criarMatanga({ auth: { uid: 'ana' }, data: dadosM('ana') })).resultado, 'CRIADA');
  await h.criarEvento({ auth: { uid: 'ana' }, data: dadosE('ana') });
  assert.equal((await h.inscreverEvento({ auth: { uid: 'ana' }, data: { eventoId: idE('ana') } })).resultado, 'JA_INSCRITO');

  assert.ok(await uma(() => h.adminCancelarEvento({ auth: { uid: 'ana' }, data: { eventoId: idE('ana'), motivo: 'Sem motivo válido' } })));
  assert.equal((await uma(() => h.adminCancelarEvento({ auth: { uid: 'mod' }, data: { eventoId: idE('ana'), motivo: 'x' } }))).code, 'invalid-argument');
  assert.equal((await h.adminCancelarEvento({ auth: { uid: 'mod' }, data: { eventoId: idE('ana'), motivo: 'Evento ilegal' } })).resultado, 'CANCELADO');
  assert.equal(s.bd.ler(`eventos/${idE('ana')}`).canceladoPor, 'mod');
  assert.equal((await h.adminModerarMatanga({ auth: { uid: 'mod' }, data: { matangaId: idM('ana'), estado: 'REMOVIDA', motivo: 'Denúncias confirmadas' } })).estado, 'REMOVIDA');
  assert.deepEqual(auditorias.map(a => a.accao), ['EVENTO_CANCELAR', 'MATANGA_MODERAR']);
  assert.equal(auditorias[1].extra.estado, 'REMOVIDA');
});
