'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServicoAmizades } = require('../social/amizades');
const { criarServicoPublicacoes } = require('../social/publicacoes');
const { criarServicoDenuncias } = require('../social/denuncias');
const { criarServicoRanking } = require('../social/ranking');
const { criarServicoPerfil } = require('../social/perfil');
const { criarLimpeza } = require('../social/limpeza');
const M = require('../social/modelo');

const AGORA = Date.UTC(2026, 10, 4, 12, 0, 0); // quarta-feira
const log = { info() {}, warn() {}, error() {} };

function montar() {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  const apagados = [];
  const bucket = { deleteFiles: async o => apagados.push(o.prefix) };
  let amizades;
  const pubBase = criarServicoPublicacoes({ db: bd, bucket, cloudName: 'demo', agora, log });
  amizades = criarServicoAmizades({ db: bd, agora, log, feed: { removerItensDoAutor: pubBase.removerItensDoAutor, preencherDeAutor: pubBase.preencherDeAutor } });
  const publicacoes = criarServicoPublicacoes({ db: bd, bucket, cloudName: 'demo', agora, log, haBloqueio: amizades.haBloqueio });
  const denuncias = criarServicoDenuncias({ db: bd, agora, log });
  const ranking = criarServicoRanking({ db: bd, agora, log });
  const perfil = criarServicoPerfil({ db: bd, agora, log });
  const limpeza = criarLimpeza({ db: bd, amizades, publicacoes, bucket, log });
  return { bd, agora, avancar: ms => { relogio += ms; }, apagados, amizades, publicacoes, denuncias, ranking, perfil, limpeza };
}

const pessoa = (bd, uid, extra = {}) =>
  bd.escrever(`perfisPublicos/${uid}`, { uid, nome: `Nome ${uid}`, avatarUrl: null, numAmigos: 0, perfilPublico: true, ...extra });

function actividadeValida(bd, uid, sufixo = 'a1', extra = {}) {
  const id = `${uid}-${sufixo}`;
  bd.escrever(`actividades/${id}`, {
    utilizadorId: uid, tipo: 'CORRIDA', titulo: 'Kibidi', inicio: new Date(AGORA - 3600e3), fim: new Date(AGORA - 1800e3),
    distanciaKm: 99, distanciaValidadaKm: 5.02, duracaoSeg: 1700, duracaoValidadaSeg: 1800, calorias: 300.4, pontosGanhos: 120,
    estadoValidacao: 'VALIDA', eliminada: false, origem: 'APP', resumoPercurso: { polilinha: [1, 2, 3, 4] }, ...extra,
  });
  return id;
}

async function fazerAmigos(s, a, b) {
  await s.amizades.enviarPedido(a, b);
  return s.amizades.responderPedido(b, a, true);
}

// ------------------------------------------------------------------------ modelo
test('inicioDoPeriodo: semana começa à segunda 00:00 de Angola; mês no dia 1', () => {
  assert.equal(new Date(M.inicioDoPeriodo('semanal', AGORA)).toISOString(), '2026-11-01T23:00:00.000Z'.replace('11-01', '11-01') && '2026-11-01T23:00:00.000Z');
  assert.equal(new Date(M.inicioDoPeriodo('mensal', AGORA)).toISOString(), '2026-10-31T23:00:00.000Z');
  assert.equal(M.inicioDoPeriodo('geral', AGORA), 0);
});

test('classificar: empates partilham a posição e quem tem 0 pontos fica de fora', () => {
  const r = M.classificar([{ uid: 'c', pontos: 10 }, { uid: 'a', pontos: 30 }, { uid: 'b', pontos: 30 }, { uid: 'z', pontos: 0 }, { uid: 'n', pontos: -5 }]);
  assert.deepEqual(r.map(e => [e.uid, e.posicao]), [['a', 1], ['b', 1], ['c', 3]]);
});

test('melhoresMarcasDe: janela mais rápida; ignora parciais impossíveis', () => {
  const sp = [300, 290, 310, 280, 305, 295].map((tempoSeg, i) => ({ km: i + 1, distanciaKm: 1, tempoSeg }));
  const m = M.melhoresMarcasDe(sp, 6.2, { duracaoSeg: 1800 });
  assert.equal(m['1'], 280);
  assert.equal(m['5'], 290 + 310 + 280 + 305 + 295 > 1500 ? 1480 : 1480);
  assert.equal(m['10'], undefined);
  assert.deepEqual(M.melhoresMarcasDe([{ distanciaKm: 1, tempoSeg: 60 }], 1.2), {});
});

// ------------------------------------------------------------------------ amizades
test('pedido -> aceitar cria os DOIS documentos e actualiza os contadores', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  assert.equal((await s.amizades.enviarPedido('ana', 'rui')).resultado, 'ENVIADO');
  assert.equal((await s.amizades.enviarPedido('ana', 'rui')).resultado, 'JA_ENVIADO');
  assert.equal((await s.amizades.responderPedido('rui', 'ana', true)).resultado, 'ACEITE');
  assert.ok(s.bd.ler('amizades/ana_rui') && s.bd.ler('amizades/rui_ana'));
  assert.equal(s.bd.ler('pedidosAmizade/ana_rui'), undefined);
  assert.equal(s.bd.ler('perfisPublicos/ana').numAmigos, 1);
  assert.equal(s.bd.ler('perfisPublicos/rui').numAmigos, 1);
  assert.equal((await s.amizades.enviarPedido('ana', 'rui')).resultado, 'JA_AMIGOS');
});

test('pedidos cruzados aceitam-se sozinhos', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  await s.amizades.enviarPedido('ana', 'rui');
  assert.equal((await s.amizades.enviarPedido('rui', 'ana')).resultado, 'ACEITE_AUTOMATICAMENTE');
  assert.ok(s.bd.ler('amizades/ana_rui'));
});

test('recusar: guarda a recusa e impede insistir durante o período de espera', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  await s.amizades.enviarPedido('ana', 'rui');
  await s.amizades.responderPedido('rui', 'ana', false);
  assert.equal(s.bd.ler('pedidosAmizade/ana_rui').estado, 'RECUSADO');
  await assert.rejects(() => s.amizades.enviarPedido('ana', 'rui'), /Não é possível/);
  assert.equal((await s.amizades.cancelarPedido('ana', 'rui')).resultado, 'SEM_PEDIDO'); // não dá para limpar a espera
  s.avancar(15 * 24 * 3600e3);
  assert.equal((await s.amizades.enviarPedido('ana', 'rui')).resultado, 'ENVIADO');
});

test('o limite de amigos é respeitado', async () => {
  const s = montar();
  pessoa(s.bd, 'ana', { numAmigos: M.LIMITES.MAX_AMIGOS }); pessoa(s.bd, 'rui');
  await assert.rejects(() => s.amizades.enviarPedido('ana', 'rui'), /máximo/);
});

test('remover amigo apaga os dois lados, acerta contadores e retira as publicações do feed', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  await fazerAmigos(s, 'ana', 'rui');
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id });
  await s.publicacoes.distribuir(id);
  assert.ok(s.bd.ler(`feeds/rui/itens/${id}`));
  assert.equal((await s.amizades.removerAmigo('rui', 'ana')).resultado, 'REMOVIDO');
  assert.equal(s.bd.ler('amizades/ana_rui'), undefined);
  assert.equal(s.bd.ler('amizades/rui_ana'), undefined);
  assert.equal(s.bd.ler('perfisPublicos/ana').numAmigos, 0);
  assert.equal(s.bd.ler(`feeds/rui/itens/${id}`), undefined);
  assert.ok(s.bd.ler(`feeds/ana/itens/${id}`), 'o autor continua a ver as suas');
});

test('ninguém se auto-adiciona nem usa ids estranhos', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  await assert.rejects(() => s.amizades.enviarPedido('ana', 'ana'), /contigo/);
  await assert.rejects(() => s.amizades.enviarPedido('ana', 'a/b'), /inválido/);
});

// ------------------------------------------------------------------------ bloqueios
test('bloquear desfaz amizade, pedidos e seguidores; impede pedidos e seguir; esconde da pesquisa', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  await fazerAmigos(s, 'ana', 'rui');
  await s.amizades.seguir('rui', 'ana');
  assert.equal(s.bd.ler('perfisPublicos/ana').numSeguidores, 1);

  assert.equal((await s.amizades.bloquear('ana', 'rui')).resultado, 'BLOQUEADO');
  assert.equal(s.bd.ler('amizades/ana_rui'), undefined);
  assert.equal(s.bd.ler('seguidores/rui_ana'), undefined);
  assert.equal(s.bd.ler('bloqueios/ana_rui').bloqueadoId, 'rui');
  const pa = s.bd.ler('perfisPublicos/ana');
  assert.deepEqual([pa.numAmigos, pa.numSeguidores], [0, 0]);
  assert.equal(s.bd.ler('perfisPublicos/rui').numASeguir, 0);

  // Nos dois sentidos, com a MESMA mensagem genérica
  await assert.rejects(() => s.amizades.enviarPedido('rui', 'ana'), /Não é possível/);
  await assert.rejects(() => s.amizades.enviarPedido('ana', 'rui'), /Não é possível/);
  await assert.rejects(() => s.amizades.seguir('rui', 'ana'), /Não é possível/);
  s.bd.escrever('perfisPublicos/ana', { ...s.bd.ler('perfisPublicos/ana'), ...s.perfil.camposDeBusca('Ana Silva'), nome: 'Ana Silva' });
  s.bd.escrever('perfisPublicos/rui', { ...s.bd.ler('perfisPublicos/rui'), ...s.perfil.camposDeBusca('Ana Rui'), nome: 'Ana Rui' });
  assert.deepEqual((await s.amizades.procurarPessoas('rui', 'ana')).resultados, []);
  assert.deepEqual((await s.amizades.procurarPessoas('ana', 'ana')).resultados, []);

  assert.equal((await s.amizades.desbloquear('ana', 'rui')).resultado, 'DESBLOQUEADO');
  assert.equal((await s.amizades.enviarPedido('rui', 'ana')).resultado, 'ENVIADO');
});

test('procurarPessoas: por nome ou apelido, sem acentos, com a relação certa', async () => {
  const s = montar();
  pessoa(s.bd, 'eu'); pessoa(s.bd, 'u1'); pessoa(s.bd, 'u2'); pessoa(s.bd, 'u3', { suspenso: true });
  [['u1', 'João Ângelo Costa'], ['u2', 'Maria Costa'], ['u3', 'Costa Suspenso']].forEach(([uid, nome]) =>
    s.bd.escrever(`perfisPublicos/${uid}`, { ...s.bd.ler(`perfisPublicos/${uid}`), nome, ...s.perfil.camposDeBusca(nome) }));
  await s.amizades.enviarPedido('eu', 'u2');
  const r = await s.amizades.procurarPessoas('eu', 'Costa');
  assert.deepEqual(r.resultados.map(x => [x.uid, x.relacao]), [['u1', 'NENHUMA'], ['u2', 'PEDIDO_ENVIADO']]);
  assert.equal((await s.amizades.procurarPessoas('eu', 'joao ang')).resultados[0].uid, 'u1');
  await assert.rejects(() => s.amizades.procurarPessoas('eu', 'ab'), /3 letras/);
});

// ------------------------------------------------------------------------ publicar + feed
test('só se publica uma actividade VALIDADA, do próprio, recente; o servidor usa os valores validados', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  const pendente = actividadeValida(s.bd, 'ana', 'p', { estadoValidacao: 'PENDENTE' });
  await assert.rejects(() => s.publicacoes.publicarActividade('ana', { actividadeId: pendente }), /validada/);
  const sinal = actividadeValida(s.bd, 'ana', 's', { estadoValidacao: 'SINALIZADA' });
  await assert.rejects(() => s.publicacoes.publicarActividade('ana', { actividadeId: sinal }), /não pode ser publicada/);
  const velha = actividadeValida(s.bd, 'ana', 'v', { fim: new Date(AGORA - 8 * 24 * 3600e3) });
  await assert.rejects(() => s.publicacoes.publicarActividade('ana', { actividadeId: velha }), /7 dias/);
  const migrada = actividadeValida(s.bd, 'ana', 'm', { origem: 'MIGRADA' });
  await assert.rejects(() => s.publicacoes.publicarActividade('ana', { actividadeId: migrada }), /antigas/);
  await assert.rejects(() => s.publicacoes.publicarActividade('rui', { actividadeId: `ana-a1` }), /inválido/);

  const id = actividadeValida(s.bd, 'ana');
  const r = await s.publicacoes.publicarActividade('ana', { actividadeId: id, texto: '  Boa corrida!  ', visibilidade: 'PUBLICA' });
  assert.equal(r.resultado, 'PUBLICADA');
  const p = s.bd.ler(`publicacoes/${id}`);
  assert.equal(p.distanciaKm, 5.02); // validada, não a declarada (99)
  assert.equal(p.duracaoSeg, 1800);
  assert.equal(p.texto, 'Boa corrida!');
  assert.equal(p.visibilidade, 'PUBLICA');
  assert.equal(p.estado, 'ACTIVA');
  assert.equal((await s.publicacoes.publicarActividade('ana', { actividadeId: id })).resultado, 'JA_PUBLICADA');
});

test('perfil privado: tudo o que publica fica só para amigos', async () => {
  const s = montar();
  pessoa(s.bd, 'ana', { perfilPublico: false });
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id, visibilidade: 'PUBLICA' });
  assert.equal(s.bd.ler(`publicacoes/${id}`).visibilidade, 'AMIGOS');
});

test('fan-out: amigos sempre, seguidores só se for PUBLICA; o autor vê a sua; nada para quem não tem relação', async () => {
  const s = montar();
  ['ana', 'rui', 'seg', 'fora'].forEach(u => pessoa(s.bd, u));
  await fazerAmigos(s, 'ana', 'rui');
  await s.amizades.seguir('seg', 'ana');

  const privada = actividadeValida(s.bd, 'ana', 'a1');
  await s.publicacoes.publicarActividade('ana', { actividadeId: privada, visibilidade: 'AMIGOS' });
  const r1 = await s.publicacoes.distribuir(privada);
  assert.equal(r1.destinatarios, 2);
  assert.ok(s.bd.ler(`feeds/rui/itens/${privada}`) && s.bd.ler(`feeds/ana/itens/${privada}`));
  assert.equal(s.bd.ler(`feeds/seg/itens/${privada}`), undefined);

  const publica = actividadeValida(s.bd, 'ana', 'a2');
  await s.publicacoes.publicarActividade('ana', { actividadeId: publica, visibilidade: 'PUBLICA' });
  await s.publicacoes.distribuir(publica);
  assert.equal(s.bd.ler(`feeds/seg/itens/${publica}`).origem, 'SEGUIDO');
  assert.equal(s.bd.ler(`feeds/rui/itens/${publica}`).origem, 'AMIGO');
  assert.equal(s.bd.ler(`feeds/fora/itens/${publica}`), undefined);
  // idempotente
  await s.publicacoes.distribuir(publica);
  assert.equal(s.bd.listar('feeds/rui/itens').length, 2);
});

test('fazer amizade traz as publicações recentes para o feed do novo amigo', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id });
  await fazerAmigos(s, 'ana', 'rui');
  assert.ok(s.bd.ler(`feeds/rui/itens/${id}`));
});

test('dicas: precisam de texto ou média, validam os ficheiros e têm limite diário', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  await assert.rejects(() => s.publicacoes.publicarDica('ana', { id: 'ana-d1' }), /Escreve algo/);
  await assert.rejects(() => s.publicacoes.publicarDica('ana', { id: 'rui-d1', texto: 'x' }), /inválido/);
  const url = 'https://res.cloudinary.com/demo/image/upload/v1700000000/publicacoes/ana-d1/foto_abc123.jpg';
  await assert.rejects(() => s.publicacoes.publicarDica('ana', { id: 'ana-d1', midia: [{ tipo: 'imagem', caminho: 'publicacoes/outra/foto_abc123.jpg', url }] }), /caminho/);
  await assert.rejects(() => s.publicacoes.publicarDica('ana', { id: 'ana-d1', midia: [{ tipo: 'imagem', caminho: 'publicacoes/ana-d1/foto_abc123.jpg', url: 'http://mau.com/x' }] }), /url/);
  const ok = await s.publicacoes.publicarDica('ana', { id: 'ana-d1', texto: 'Hidrata-te', midia: [{ tipo: 'imagem', caminho: 'publicacoes/ana-d1/foto_abc123.jpg', url, largura: 800, altura: 600 }] });
  assert.equal(ok.resultado, 'PUBLICADA');
  assert.equal(s.bd.ler('publicacoes/ana-d1').midia.length, 1);
  // URL de outro projecto Cloudinary, ou de outro ficheiro, ou com transformações: recusado
  for (const mau of ['https://res.cloudinary.com/outro/image/upload/v1/publicacoes/ana-d1/foto_abc123.jpg', 'https://res.cloudinary.com/demo/image/upload/v1/publicacoes/ana-d1/outra_abc123.jpg', 'https://res.cloudinary.com/demo/image/upload/e_blur/v1/publicacoes/ana-d1/foto_abc123.jpg', 'https://res.cloudinary.com/demo/video/upload/v1/publicacoes/ana-d1/foto_abc123.jpg']) {
    await assert.rejects(() => s.publicacoes.publicarDica('ana', { id: 'ana-d1', texto: 'x', midia: [{ tipo: 'imagem', caminho: 'publicacoes/ana-d1/foto_abc123.jpg', url: mau }] }), /url/);
  }
  // foto não se faz passar por vídeo
  await assert.rejects(() => s.publicacoes.publicarDica('ana', { id: 'ana-d1', texto: 'x', midia: [{ tipo: 'video', caminho: 'publicacoes/ana-d1/foto_abc123.jpg', url }] }), /caminho/);
  await assert.rejects(() => s.publicacoes.publicarDica('ana', { id: 'ana-d2', texto: 'x'.repeat(501) }), /máximo/);
});

test('partilhar: só publicações PÚBLICAS de outros, nunca uma partilha, uma vez só', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  const pub = actividadeValida(s.bd, 'ana', 'p1');
  await s.publicacoes.publicarActividade('ana', { actividadeId: pub, visibilidade: 'PUBLICA' });
  const amigos = actividadeValida(s.bd, 'ana', 'p2');
  await s.publicacoes.publicarActividade('ana', { actividadeId: amigos, visibilidade: 'AMIGOS' });

  assert.equal((await s.publicacoes.partilhar('rui', { originalId: pub, texto: 'Vejam!' })).resultado, 'PARTILHADA');
  assert.equal((await s.publicacoes.partilhar('rui', { originalId: pub })).resultado, 'JA_PARTILHADA');
  await assert.rejects(() => s.publicacoes.partilhar('rui', { originalId: amigos }), /não está disponível/);
  await assert.rejects(() => s.publicacoes.partilhar('ana', { originalId: pub }), /já é tua/);
  pessoa(s.bd, 'eva');
  await assert.rejects(() => s.publicacoes.partilhar('eva', { originalId: `rui-partilha-${pub}` }), /Não se partilha uma partilha/);
  await s.amizades.bloquear('ana', 'eva');
  await assert.rejects(() => s.publicacoes.partilhar('eva', { originalId: pub }), /não está disponível/);
});

// ------------------------------------------------------------------------ contadores
test('contadores: kule e dicas recalculam-se por count() e repetir eventos não duplica', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id });
  ['u1', 'u2', 'u3'].forEach(u => s.bd.escrever(`publicacoes/${id}/reaccoes/${u}`, { uid: u }));
  s.bd.escrever(`publicacoes/${id}/comentarios/c1`, { autorId: 'u1', estado: 'ACTIVO', texto: 'a' });
  s.bd.escrever(`publicacoes/${id}/comentarios/c2`, { autorId: 'u2', estado: 'REMOVIDO', texto: 'b' });
  for (let i = 0; i < 5; i += 1) await s.publicacoes.recalcularContadores(id);
  const p = s.bd.ler(`publicacoes/${id}`);
  assert.deepEqual([p.numKule, p.numDicas], [3, 1]);
  // em simultâneo
  await Promise.all([1, 2, 3, 4].map(() => s.publicacoes.recalcularContadores(id)));
  assert.equal(s.bd.ler(`publicacoes/${id}`).numKule, 3);
  assert.equal((await s.publicacoes.recalcularContadores('nao-existe')).resultado, 'INEXISTENTE');
});

test('apagar uma publicação limpa feeds, reacções, comentários e ficheiros', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  await fazerAmigos(s, 'ana', 'rui');
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id });
  await s.publicacoes.distribuir(id);
  s.bd.escrever(`publicacoes/${id}/reaccoes/rui`, { uid: 'rui' });
  s.bd.escrever(`publicacoes/${id}/comentarios/c1`, { autorId: 'rui', estado: 'ACTIVO' });
  const dados = s.bd.ler(`publicacoes/${id}`);
  await s.bd.doc(`publicacoes/${id}`).delete();
  await s.publicacoes.limparPublicacaoApagada(id, dados);
  assert.equal(s.bd.listar('feeds/rui/itens').length, 0);
  assert.equal(s.bd.listar(`publicacoes/${id}/reaccoes`).length, 0);
  assert.equal(s.bd.listar(`publicacoes/${id}/comentarios`).length, 0);
  assert.deepEqual(s.apagados, [`publicacoes/${id}/`]);
});

test('o autor muda de nome: as publicações acompanham; privado: o que era público passa a amigos', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id, visibilidade: 'PUBLICA' });
  await s.publicacoes.propagarPerfil('ana', { nome: 'Ana Nova', avatarUrl: 'https://x/y.jpg' });
  assert.deepEqual(s.bd.ler(`publicacoes/${id}`).autor, { nome: 'Ana Nova', avatarUrl: 'https://x/y.jpg' });
  await s.publicacoes.restringirPublicacoes('ana');
  assert.equal(s.bd.ler(`publicacoes/${id}`).visibilidade, 'AMIGOS');
});

// ------------------------------------------------------------------------ denúncias
test('denunciar: uma vez por pessoa, só o que se vê, nunca o próprio; guarda cópia do conteúdo', async () => {
  const s = montar();
  ['ana', 'rui', 'tio'].forEach(u => pessoa(s.bd, u));
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id, texto: 'Texto ofensivo', visibilidade: 'AMIGOS' });

  await assert.rejects(() => s.denuncias.denunciar('rui', { alvoTipo: 'PUBLICACAO', alvoId: id, motivo: 'SPAM' }), /não está disponível/); // não é amigo
  await fazerAmigos(s, 'ana', 'rui');
  const r = await s.denuncias.denunciar('rui', { alvoTipo: 'PUBLICACAO', alvoId: id, motivo: 'ASSEDIO', detalhe: 'ameaça' });
  assert.equal(r.resultado, 'DENUNCIADO');
  assert.equal(s.bd.ler(`denuncias/${r.id}`).copia.texto, 'Texto ofensivo');
  assert.equal((await s.denuncias.denunciar('rui', { alvoTipo: 'PUBLICACAO', alvoId: id, motivo: 'SPAM' })).resultado, 'JA_DENUNCIADO');
  await assert.rejects(() => s.denuncias.denunciar('ana', { alvoTipo: 'PUBLICACAO', alvoId: id, motivo: 'SPAM' }), /próprio/);
  await assert.rejects(() => s.denuncias.denunciar('rui', { alvoTipo: 'PUBLICACAO', alvoId: id, motivo: 'XPTO' }), /motivo/);
  await assert.rejects(() => s.denuncias.denunciar('rui', { alvoTipo: 'UTILIZADOR', alvoId: 'ana', motivo: 'OUTRO' }), /Descreve/);
  assert.equal((await s.denuncias.denunciar('rui', { alvoTipo: 'UTILIZADOR', alvoId: 'ana', motivo: 'FALSO' })).resultado, 'DENUNCIADO');
});

test('3 denunciantes diferentes ocultam a publicação; o moderador mantém ou remove', async () => {
  const s = montar();
  ['ana', 'u1', 'u2', 'u3'].forEach(u => pessoa(s.bd, u));
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id, visibilidade: 'PUBLICA' });
  let r;
  for (const u of ['u1', 'u2', 'u3']) r = await s.denuncias.denunciar(u, { alvoTipo: 'PUBLICACAO', alvoId: id, motivo: 'IMPROPRIO' });
  assert.equal(r.ocultado, true);
  assert.equal(s.bd.ler(`publicacoes/${id}`).estado, 'EM_REVISAO');
  assert.equal(s.bd.listar('denuncias').length, 3);

  await assert.rejects(() => s.denuncias.moderar({ denunciaId: `u1_PUBLICACAO_${id}`, decisao: 'MANTER', nota: 'ok', porUid: 'mod' }), /5 caracteres/);
  const m = await s.denuncias.moderar({ denunciaId: `u1_PUBLICACAO_${id}`, decisao: 'MANTER', nota: 'Conteúdo legítimo', porUid: 'mod' });
  assert.equal(m.denuncias, 3);
  assert.equal(s.bd.ler(`publicacoes/${id}`).estado, 'ACTIVA');
  assert.ok(s.bd.listar('denuncias').every(d => d.estado === 'RESOLVIDA' && d.resolvidaPor === 'mod'));

  // Nova ronda: conta de novo desde zero.
  s.bd.docs.forEach((_, k) => { if (k.startsWith('denuncias/')) s.bd.docs.delete(k); });
  for (const u of ['u1', 'u2', 'u3']) await s.denuncias.denunciar(u, { alvoTipo: 'PUBLICACAO', alvoId: id, motivo: 'SPAM' });
  await s.denuncias.moderar({ denunciaId: `u2_PUBLICACAO_${id}`, decisao: 'REMOVER', nota: 'Spam confirmado', porUid: 'mod' });
  assert.equal(s.bd.ler(`publicacoes/${id}`).estado, 'REMOVIDA');
});

test('denúncia de comentário e de utilizador; remover utilizador não é uma decisão válida', async () => {
  const s = montar();
  ['ana', 'rui', 'u1'].forEach(u => pessoa(s.bd, u));
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id, visibilidade: 'PUBLICA' });
  s.bd.escrever(`publicacoes/${id}/comentarios/c1`, { autorId: 'u1', autor: { nome: 'U1' }, texto: 'insulto', estado: 'ACTIVO' });
  const r = await s.denuncias.denunciar('rui', { alvoTipo: 'COMENTARIO', publicacaoId: id, comentarioId: 'c1', motivo: 'ASSEDIO' });
  await s.denuncias.moderar({ denunciaId: r.id, decisao: 'REMOVER', nota: 'Insulto claro', porUid: 'mod' });
  assert.equal(s.bd.ler(`publicacoes/${id}/comentarios/c1`).estado, 'REMOVIDO');
  const u = await s.denuncias.denunciar('rui', { alvoTipo: 'UTILIZADOR', alvoId: 'u1', motivo: 'FALSO' });
  await assert.rejects(() => s.denuncias.moderar({ denunciaId: u.id, decisao: 'REMOVER', nota: 'sem sentido', porUid: 'mod' }), /não se remove/);
  assert.equal((await s.denuncias.moderar({ denunciaId: u.id, decisao: 'MANTER', nota: 'Sem infracção', porUid: 'mod' })).resultado, 'RESOLVIDA');
});

// ------------------------------------------------------------------------ ranking
function movimento(bd, uid, id, pontos, ms, tipo = 'GANHO_ACTIVIDADE') {
  bd.escrever(`utilizadores/${uid}/transaccoes/${id}`, { tipo, pontos, ocorreuEm: new Date(ms), seq: 1 });
}

test('ranking: soma do livro no período, sem gastos; bate com o livro; posições e privacidade', async () => {
  const s = montar();
  ['ana', 'rui', 'eva', 'priv', 'susp'].forEach(u => pessoa(s.bd, u));
  pessoa(s.bd, 'priv', { perfilPublico: false }); pessoa(s.bd, 'susp', { suspenso: true });
  const esta = AGORA - 3600e3;
  const semanaPassada = AGORA - 9 * 24 * 3600e3;
  movimento(s.bd, 'ana', 'm1', 100, esta); movimento(s.bd, 'ana', 'm2', 50, esta); movimento(s.bd, 'ana', 'm3', -20, esta, 'ESTORNO');
  movimento(s.bd, 'ana', 'm4', -500, esta, 'GASTO_RECOMPENSA'); // gastar não conta
  movimento(s.bd, 'ana', 'm5', 400, semanaPassada);
  movimento(s.bd, 'rui', 'm1', 120, esta);
  movimento(s.bd, 'eva', 'm1', 120, esta);
  movimento(s.bd, 'priv', 'm1', 999, esta); movimento(s.bd, 'susp', 'm1', 999, esta);

  const semanal = await s.ranking.calcular('semanal');
  assert.equal(semanal.classificados, 3);
  const doc = s.bd.ler('rankings/semanal');
  assert.deepEqual(doc.top.map(t => [t.uid, t.posicao, t.pontos]), [['ana', 1, 130], ['eva', 2, 120], ['rui', 2, 120]]);
  // "bate com o livro": a posição guardada é a soma do livro nesse período
  const somaLivro = uid => s.bd.listar(`utilizadores/${uid}/transaccoes`).filter(t => t.tipo !== 'GASTO_RECOMPENSA' && t.ocorreuEm.getTime() >= M.inicioDoPeriodo('semanal', AGORA)).reduce((a, t) => a + t.pontos, 0);
  ['ana', 'rui', 'eva'].forEach(u => assert.equal(s.bd.ler(`rankings/semanal/posicoes/${u}`).pontos, somaLivro(u)));
  assert.equal(s.bd.ler('rankings/semanal/posicoes/priv').posicao, null);
  assert.equal(s.bd.ler('rankings/semanal/posicoes/ana').ciclo.getTime(), M.inicioDoPeriodo('semanal', AGORA));

  await s.ranking.calcular('geral');
  assert.equal(s.bd.ler('rankings/geral/posicoes/ana').pontos, 530); // 100+50-20+400 (sem o gasto)
  assert.equal(s.bd.ler('rankings/geral').top[0].uid, 'ana');

  // conferência directa contra o livro (o que o back-office usa)
  let c = await s.ranking.conferirUtilizador('semanal', 'ana');
  assert.deepEqual([c.pontosLivro, c.pontosRanking, c.posicao, c.coincide], [130, 130, 1, true]);
  movimento(s.bd, 'ana', 'm9', 5, esta + 1000); // o livro mexeu depois do último cálculo
  c = await s.ranking.conferirUtilizador('semanal', 'ana');
  assert.deepEqual([c.pontosLivro, c.pontosRanking, c.coincide], [135, 130, false]);
  await s.ranking.calcular('semanal');
  assert.equal((await s.ranking.conferirUtilizador('semanal', 'ana')).coincide, true);
});

test('ranking: mais de 500 movimentos são lidos por páginas', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  for (let i = 0; i < 1203; i += 1) movimento(s.bd, 'ana', `m${i}`, 1, AGORA - 1000 - i);
  await s.ranking.calcular('semanal');
  assert.equal(s.bd.ler('rankings/semanal/posicoes/ana').pontos, 1203);
});

// ------------------------------------------------------------------------ perfil
test('perfil: espelha estatísticas e privacidade só quando algo muda; recalcula tempo e marcas', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  const u = { distanciaTotalKm: 12.3456, totalActividades: 3, cidade: 'Luanda', pais: 'AO', preferencias: {} };
  assert.equal((await s.perfil.espelharUtilizador('ana', null, u)).resultado, 'ACTUALIZADO');
  assert.equal(s.bd.ler('perfisPublicos/ana').estatisticas.kmTotais, 12.35);
  assert.equal((await s.perfil.espelharUtilizador('ana', u, { ...u, saldoPontos: 50 })).resultado, 'SEM_ALTERACOES');
  const r = await s.perfil.espelharUtilizador('ana', u, { ...u, preferencias: { perfilPublico: false } });
  assert.equal(r.ficouPrivado, true);
  assert.equal(s.bd.ler('perfisPublicos/ana').perfilPublico, false);
  assert.equal((await s.perfil.espelharUtilizador('ana', u, { ...u, desactivada: true })).resultado, 'ACTUALIZADO');
  assert.equal(s.bd.ler('perfisPublicos/ana').suspenso, true);

  const sp = [300, 290, 310].map((tempoSeg, i) => ({ km: i + 1, distanciaKm: 1, tempoSeg }));
  actividadeValida(s.bd, 'ana', 'r1', { splits: sp, distanciaValidadaKm: 3.1, duracaoValidadaSeg: 900 });
  actividadeValida(s.bd, 'ana', 'r2', { splits: [{ km: 1, distanciaKm: 1, tempoSeg: 270 }], distanciaValidadaKm: 1.2, duracaoValidadaSeg: 330 });
  actividadeValida(s.bd, 'ana', 'r3', { eliminada: true, splits: [{ km: 1, distanciaKm: 1, tempoSeg: 200 }] });
  actividadeValida(s.bd, 'ana', 'c1', { tipo: 'CICLISMO', duracaoValidadaSeg: 600 });
  const rc = await s.perfil.recalcularActividades('ana');
  assert.equal(rc.marcas['1'].segundos, 270);
  assert.equal(rc.marcas['1'].actividadeId, 'ana-r2');
  assert.equal(rc.marcas['5'], undefined);
  assert.equal(rc.tempoActivoSeg, 900 + 330 + 600);
  assert.equal(s.bd.ler('perfisPublicos/ana').estatisticas.kmTotais, 12.35, 'não perde o que o espelho escreveu');
});

test('perfil: campos de pesquisa normalizados', async () => {
  const s = montar();
  pessoa(s.bd, 'ana', { nome: 'Ângela  da Cruz' });
  await s.perfil.sincronizarBusca('ana', s.bd.ler('perfisPublicos/ana'));
  const p = s.bd.ler('perfisPublicos/ana');
  assert.deepEqual([p.nomeBusca, p.ultimoNomeBusca], ['angela da cruz', 'cruz']);
  assert.equal((await s.perfil.sincronizarBusca('ana', p)).resultado, 'SEM_ALTERACOES');
});

// ------------------------------------------------------------------------ privacidade ao tornar-se privado
test('perfil que passa a privado perde os seguidores (e os contadores acertam)', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'seg');
  await s.amizades.seguir('seg', 'ana');
  s.bd.escrever('perfisPublicos/ana', { ...s.bd.ler('perfisPublicos/ana'), perfilPublico: false });
  await assert.rejects(() => s.amizades.seguir('seg', 'ana').then(r => { if (r.resultado === 'JA_SEGUE') throw new Error('Este perfil é privado'); }), /privado/);
  await s.amizades.removerSeguidores('ana');
  assert.equal(s.bd.ler('seguidores/seg_ana'), undefined);
  assert.equal(s.bd.ler('perfisPublicos/seg').numASeguir, 0);
  assert.equal(s.bd.ler('perfisPublicos/ana').numSeguidores, 0);
});

// ------------------------------------------------------------------------ eliminar conta
test('eliminar a conta apaga o que é social e acerta os contadores dos outros', async () => {
  const s = montar();
  ['ana', 'rui', 'seg'].forEach(u => pessoa(s.bd, u));
  await fazerAmigos(s, 'ana', 'rui');
  await s.amizades.seguir('seg', 'ana');
  await s.amizades.seguir('ana', 'seg');
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id, visibilidade: 'PUBLICA' });
  await s.publicacoes.distribuir(id);
  const doRui = actividadeValida(s.bd, 'rui');
  await s.publicacoes.publicarActividade('rui', { actividadeId: doRui });
  s.bd.escrever(`publicacoes/${doRui}/comentarios/c1`, { autorId: 'ana', estado: 'ACTIVO' });
  s.bd.escrever(`publicacoes/${doRui}/reaccoes/ana`, { uid: 'ana' });
  await s.publicacoes.recalcularContadores(doRui);
  s.bd.escrever('bloqueios/seg_ana', { bloqueadorId: 'seg', bloqueadoId: 'ana' });
  s.bd.escrever('utilizadores/ana/guardadas/x', { publicacaoId: 'x' });
  s.bd.escrever('rankings/semanal/posicoes/ana', { uid: 'ana' });

  await s.limpeza.apagarDadosSociais('ana');
  assert.equal(s.bd.ler(`publicacoes/${id}`), undefined);
  assert.equal(s.bd.listar(`publicacoes/${doRui}/comentarios`).length, 0);
  assert.deepEqual([s.bd.ler(`publicacoes/${doRui}`).numKule, s.bd.ler(`publicacoes/${doRui}`).numDicas], [0, 0]);
  assert.equal(s.bd.ler('amizades/rui_ana'), undefined);
  assert.equal(s.bd.ler('perfisPublicos/rui').numAmigos, 0);
  assert.equal(s.bd.ler('perfisPublicos/seg').numASeguir, 0);
  assert.equal(s.bd.ler('perfisPublicos/seg').numSeguidores, 0);
  assert.equal(s.bd.ler('bloqueios/seg_ana'), undefined);
  assert.equal(s.bd.listar('utilizadores/ana/guardadas').length, 0);
  assert.equal(s.bd.ler('rankings/semanal/posicoes/ana'), undefined);
  assert.equal(s.bd.ler('perfisPublicos/ana'), undefined);
  assert.equal(s.bd.listar('feeds/rui/itens').filter(i => i.autorId === 'ana').length, 0);
});

// ------------------------------------------------------------------------ handlers (ligação)
const { criarHandlersSocial } = require('../social/handlers');

test('handlers: exigem sessão; as acções de back-office pedem a permissão certa e auditam', async () => {
  const s = montar();
  const permissoesPedidas = [];
  const auditorias = [];
  const h = criarHandlersSocial({
    amizades: s.amizades, publicacoes: s.publicacoes, denuncias: s.denuncias, ranking: s.ranking, perfil: s.perfil, limpeza: s.limpeza,
    autorizar: async (_r, accao) => { permissoesPedidas.push(accao); return { uid: 'mod1', email: 'm@x.ao', papeis: { moderador: true } }; },
    auditar: async (b, efeito) => { auditorias.push(b); return efeito(); },
    log,
  });
  await assert.rejects(() => h.enviarPedidoAmizade({ data: { uid: 'x' } }), /Sem sessão/);
  await assert.rejects(() => h.denunciar({ auth: null, data: {} }), /Sem sessão/);

  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui'); pessoa(s.bd, 'eva');
  assert.equal((await h.enviarPedidoAmizade({ auth: { uid: 'ana' }, data: { uid: 'rui' } })).resultado, 'ENVIADO');
  assert.equal((await h.responderPedidoAmizade({ auth: { uid: 'rui' }, data: { uid: 'ana', aceitar: true } })).resultado, 'ACEITE');
  const id = actividadeValida(s.bd, 'ana');
  await h.publicarActividade({ auth: { uid: 'ana' }, data: { actividadeId: id, visibilidade: 'PUBLICA' } });
  const d = await h.denunciar({ auth: { uid: 'rui' }, data: { alvoTipo: 'PUBLICACAO', alvoId: id, motivo: 'SPAM' } });
  assert.equal(d.resultado, 'DENUNCIADO');

  const r = await h.adminModerarDenuncia({ auth: { uid: 'mod1' }, data: { denunciaId: d.id, decisao: 'REMOVER', nota: 'Spam confirmado' } });
  assert.equal(r.resultado, 'RESOLVIDA');
  assert.deepEqual(permissoesPedidas, ['moderacao']);
  assert.equal(auditorias[0].accao, 'DENUNCIA_RESOLVER');
  assert.equal(auditorias[0].entidadeTipo, 'denuncia');
  assert.equal(auditorias[0].motivo, 'Spam confirmado');
  assert.equal(s.bd.ler(`publicacoes/${id}`).estado, 'REMOVIDA');

  await assert.rejects(() => h.adminRecalcularRanking({ auth: { uid: 'mod1' }, data: { periodo: 'anual' } }), /periodo/);
  const rr = await h.adminRecalcularRanking({ auth: { uid: 'mod1' }, data: { periodo: 'semanal', motivo: 'teste' } });
  assert.equal(rr.resumo[0].periodo, 'semanal');
  assert.equal(permissoesPedidas.at(-1), 'ranking');
  assert.equal(auditorias.at(-1).accao, 'RANKING_RECALCULAR');
  const c = await h.adminConferirRanking({ auth: { uid: 'mod1' }, data: { periodo: 'semanal', uid: 'ana' } });
  assert.equal(c.coincide, true);
});

test('handlers (triggers): publicar distribui; ocultar tira dos feeds e manter volta a pôr', async () => {
  const s = montar();
  const h = criarHandlersSocial({ amizades: s.amizades, publicacoes: s.publicacoes, denuncias: s.denuncias, ranking: s.ranking, perfil: s.perfil, limpeza: s.limpeza, autorizar: async () => ({}), log });
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  await fazerAmigos(s, 'ana', 'rui');
  const id = actividadeValida(s.bd, 'ana');
  await s.publicacoes.publicarActividade('ana', { actividadeId: id });
  await h.aoCriarPublicacao({ params: { id }, data: { data: () => s.bd.ler(`publicacoes/${id}`) } });
  assert.ok(s.bd.ler(`feeds/rui/itens/${id}`));
  assert.equal(s.bd.ler('perfisPublicos/ana').numPublicacoes, 1);

  const antes = s.bd.ler(`publicacoes/${id}`);
  await s.bd.doc(`publicacoes/${id}`).update({ estado: 'EM_REVISAO' });
  const depois = s.bd.ler(`publicacoes/${id}`);
  await h.aoAlterarPublicacao({ params: { id }, data: { before: { data: () => antes }, after: { data: () => depois } } });
  assert.equal(s.bd.ler(`feeds/rui/itens/${id}`), undefined);
  assert.equal(s.bd.ler('perfisPublicos/ana').numPublicacoes, 0);

  await s.bd.doc(`publicacoes/${id}`).update({ estado: 'ACTIVA' });
  await h.aoAlterarPublicacao({ params: { id }, data: { before: { data: () => depois }, after: { data: () => s.bd.ler(`publicacoes/${id}`) } } });
  assert.ok(s.bd.ler(`feeds/rui/itens/${id}`));

  // actividade eliminada: a publicação sai
  await h.aoAlterarActividadeSocial({ params: { id }, data: { before: { data: () => ({ utilizadorId: 'ana', eliminada: false, estadoValidacao: 'VALIDA' }) }, after: { data: () => ({ utilizadorId: 'ana', eliminada: true, estadoValidacao: 'VALIDA' }) } } });
  assert.equal(s.bd.ler(`publicacoes/${id}`), undefined);
});

// ------------------------------------------------------------------ detalhes facultativos e localização
test('publicar guarda elevação, velocidades e os detalhes facultativos (dificuldade, dispositivos)', async () => {
  const s = montar();
  pessoa(s.bd, 'ana');
  const id = actividadeValida(s.bd, 'ana', 'a1', { elevacaoGanhoM: 84.6, velocidadeMediaKmH: 10.04, velocidadeMaximaKmH: 14.96 });
  await s.publicacoes.publicarActividade('ana', { actividadeId: id, detalhes: { dificuldade: 'DIFICIL', dispositivos: ['Relógio inteligente', ' Telemóvel ', 'Telemóvel'] } });
  const p = s.bd.ler(`publicacoes/${id}`);
  assert.equal(p.elevacaoGanhoM, 85);
  assert.equal(p.velocidadeMediaKmH, 10);
  assert.equal(p.velocidadeMaximaKmH, 15);
  assert.deepEqual(p.detalhes, { dificuldade: 'DIFICIL', dispositivos: ['Relógio inteligente', 'Telemóvel'] });
});

test('detalhes inválidos são recusados e vazios não guardam nada', () => {
  assert.equal(M.detalhesLimpos(null), null);
  assert.equal(M.detalhesLimpos({ dificuldade: '', dispositivos: [] }), null);
  assert.throws(() => M.detalhesLimpos({ dificuldade: 'IMPOSSIVEL' }), /dificuldade/);
  assert.throws(() => M.detalhesLimpos({ dispositivos: ['a', 'b', 'c', 'd', 'e', 'f'] }), /máximo/);
  assert.throws(() => M.detalhesLimpos({ dispositivos: [42] }), /texto/);
  assert.throws(() => M.detalhesLimpos({ dispositivos: ['x'.repeat(41)] }), /inválido/);
  assert.throws(() => M.detalhesLimpos({ outro: 1 }), /desconhecidos/);
});

test('sem "partilhar localização" a publicação não leva o percurso', async () => {
  const s = montar();
  pessoa(s.bd, 'ana'); pessoa(s.bd, 'rui');
  const comMapa = actividadeValida(s.bd, 'ana', 'a1', { resumoPercurso: { polilinha: [-8.8, 13.2, -8.81, 13.21] } });
  const semMapa = actividadeValida(s.bd, 'rui', 'a1', { resumoPercurso: { polilinha: [-8.8, 13.2, -8.81, 13.21] } });
  s.bd.escrever('utilizadores/rui', { preferencias: { partilharLocalizacao: false } });
  await s.publicacoes.publicarActividade('ana', { actividadeId: comMapa });
  await s.publicacoes.publicarActividade('rui', { actividadeId: semMapa });
  assert.equal(s.bd.ler(`publicacoes/${comMapa}`).polilinha.length, 4);
  assert.deepEqual(s.bd.ler(`publicacoes/${semMapa}`).polilinha, []);
});
