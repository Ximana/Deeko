'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServicoPesquisa } = require('../pesquisa/servico');
const { criarHandlersPesquisa } = require('../pesquisa/handlers');
const { criarServicoAmizades } = require('../social/amizades');
const { podeFazer } = require('../admin/papeis');
const P = require('../pesquisa/modelo');

const AGORA = Date.UTC(2026, 10, 11, 10, 0, 0);
const DIA = 24 * 3600e3;
const log = { info() {}, warn() {}, error() {} };
const uma = async fn => { try { await fn(); return null; } catch (e) { return e; } };

function montar() {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  const amizades = criarServicoAmizades({ db: bd, agora, log });
  const servico = criarServicoPesquisa({ db: bd, agora, haBloqueio: amizades.haBloqueio, relacaoCom: amizades.relacaoCom, log });
  return { bd, servico, agora, avancar: ms => { relogio += ms; } };
}
const perfil = (bd, uid, extra = {}) => bd.escrever(`perfisPublicos/${uid}`, { uid, nome: `Nome ${uid}`, avatarUrl: null, perfilPublico: true, suspenso: false, numAmigos: 0, numSeguidores: 0, ...extra });
async function indexarTudo(ctx) {
  for (const tipo of P.TIPOS) {
    for (const d of ctx.bd.listar(P.ORIGEM[tipo])) await ctx.servico.sincronizar(tipo, d.id);
  }
}

// ----------------------------------------------------------------------------------- texto
test('normalizar: sem acentos, minúsculas, só letras e dígitos', () => {
  assert.equal(P.normalizar('  Corrída  da MARGINAL!! 10km '), 'corrida da marginal 10km');
  assert.deepEqual(P.termosDaConsulta('Corrida  a corrida X'), ['corrida']);
  assert.deepEqual(P.prefixosDe('abc'), ['ab', 'abc']);
  assert.equal(P.prefixosDe('abcdefghijklmnop').length, 9); // 2..10
});

test('validarConsulta: mínimo, máximo e palavras úteis', () => {
  assert.ok(P.validarConsulta('a').erro);
  assert.ok(P.validarConsulta('x'.repeat(61)).erro);
  assert.ok(P.validarConsulta(null).erro);
  assert.ok(P.validarConsulta('a b c').erro, 'só palavras de 1 letra');
  assert.deepEqual(P.validarConsulta('  Ana  Maria ').termos, ['ana', 'maria']);
});

// ----------------------------------------------------------------- o que se indexa (privacidade)
test('pessoa: pública => PUBLICO; privada => só amigos; suspensa ou sem nome => fora', () => {
  assert.equal(P.entradaPessoa('a', { nome: 'Ana Silva', perfilPublico: true }).visibilidade, 'PUBLICO');
  assert.equal(P.entradaPessoa('a', { nome: 'Ana Silva', perfilPublico: false }).visibilidade, 'AMIGOS');
  assert.equal(P.entradaPessoa('a', { nome: 'Ana', suspenso: true }), null);
  assert.equal(P.entradaPessoa('a', { perfilPublico: true }), null);
});

test('publicação: só PUBLICA e ACTIVA entram; amigos, em revisão e removidas ficam de fora', () => {
  const base = { autorId: 'a', texto: 'Corri na Marginal', tipo: 'DICA', autor: { nome: 'Ana' }, criadoEm: new Date(AGORA) };
  assert.ok(P.entradaPublicacao('p', { ...base, visibilidade: 'PUBLICA', estado: 'ACTIVA' }));
  assert.equal(P.entradaPublicacao('p', { ...base, visibilidade: 'AMIGOS', estado: 'ACTIVA' }), null);
  assert.equal(P.entradaPublicacao('p', { ...base, visibilidade: 'PUBLICA', estado: 'EM_REVISAO' }), null);
  assert.equal(P.entradaPublicacao('p', { ...base, visibilidade: 'PUBLICA', estado: 'REMOVIDA' }), null);
});

test('desafio, evento, matanga, parceiro e recompensa: só o activo e actual', () => {
  assert.ok(P.entradaDesafio('d', { titulo: 'Maratona', estado: 'ACTIVO', fim: new Date(AGORA + DIA) }, AGORA));
  assert.equal(P.entradaDesafio('d', { titulo: 'Maratona', estado: 'ARQUIVADO', fim: new Date(AGORA + DIA) }, AGORA), null);
  assert.equal(P.entradaDesafio('d', { titulo: 'Maratona', estado: 'RASCUNHO' }, AGORA), null);
  assert.equal(P.entradaDesafio('d', { titulo: 'Maratona', estado: 'ACTIVO', fim: new Date(AGORA - 1) }, AGORA), null, 'já terminou');

  const ev = { titulo: 'Corrida', estado: 'ACTIVO', visibilidade: 'PUBLICO', data: new Date(AGORA + DIA), organizadorId: 'o' };
  assert.ok(P.entradaEvento('e', ev, AGORA));
  assert.equal(P.entradaEvento('e', { ...ev, visibilidade: 'KAMONES' }, AGORA), null, 'só para Kamones nunca sai');
  assert.equal(P.entradaEvento('e', { ...ev, estado: 'CANCELADO' }, AGORA), null);
  assert.equal(P.entradaEvento('e', { ...ev, data: new Date(AGORA - 2 * DIA) }, AGORA), null, 'já passou');

  assert.ok(P.entradaMatanga('m', { nome: 'Clube Kilamba', estado: 'ACTIVA', privada: true }));
  assert.equal(P.entradaMatanga('m', { nome: 'Clube', estado: 'EM_REVISAO' }), null);
  assert.equal(P.entradaMatanga('m', { nome: 'Clube', estado: 'REMOVIDA' }), null);
  assert.equal(P.entradaParceiro('x', { nome: 'Loja', estado: 'INACTIVO' }), null);
  assert.equal(P.entradaRecompensa('r', { titulo: 'Barra', estado: 'ACTIVO', validaAte: new Date(AGORA - 1) }, AGORA), null);
});

test('a entrada não guarda texto privado nem contactos (só o que desenha a linha do resultado)', () => {
  const e = P.entradaPessoa('a', { nome: 'Ana', email: 'ana@x.ao', contacto: '+244900', nif: '123', estatisticas: { kmTotais: 12.34 }, cidade: 'Luanda' });
  assert.deepEqual(Object.keys(e.dados).sort(), ['avatarUrl', 'cidade', 'kmTotais', 'nome']);
  assert.ok(!JSON.stringify(e).includes('ana@x.ao') && !JSON.stringify(e).includes('900'));
});

// --------------------------------------------------------------------------------- manutenção
test('sincronizar: indexa, actualiza, não reescreve se nada pesquisável mudou, e remove', async () => {
  const { bd, servico } = montar();
  perfil(bd, 'ana', { nome: 'Ana Silva' });
  assert.equal((await servico.sincronizar('PESSOA', 'ana')).resultado, 'INDEXADO');
  assert.ok(bd.ler('indicePesquisa/PESSOA.ana'));

  // Um contador que muda dentro da mesma ordem de grandeza (4 -> 5 amigos) não custa uma escrita.
  bd.escrever('perfisPublicos/ana', { ...bd.ler('perfisPublicos/ana'), numAmigos: 4 });
  await servico.sincronizar('PESSOA', 'ana');
  bd.escrever('perfisPublicos/ana', { ...bd.ler('perfisPublicos/ana'), numAmigos: 5 });
  assert.equal((await servico.sincronizar('PESSOA', 'ana')).resultado, 'SEM_ALTERACOES');

  bd.escrever('perfisPublicos/ana', { ...bd.ler('perfisPublicos/ana'), nome: 'Ana Costa' });
  assert.equal((await servico.sincronizar('PESSOA', 'ana')).resultado, 'ACTUALIZADO');
  assert.equal(bd.ler('indicePesquisa/PESSOA.ana').titulo, 'Ana Costa');

  bd.escrever('perfisPublicos/ana', { ...bd.ler('perfisPublicos/ana'), suspenso: true });
  assert.equal((await servico.sincronizar('PESSOA', 'ana')).resultado, 'REMOVIDO');
  assert.equal(bd.ler('indicePesquisa/PESSOA.ana'), undefined);
  assert.equal((await servico.sincronizar('PESSOA', 'ana')).resultado, 'IGNORADO');
});

test('sincronizar: publicação que passa a só-amigos ou é apagada sai do índice', async () => {
  const { bd, servico } = montar();
  perfil(bd, 'ana');
  bd.escrever('publicacoes/p1', { autorId: 'ana', autor: { nome: 'Ana' }, texto: 'Treino de domingo', visibilidade: 'PUBLICA', estado: 'ACTIVA', tipo: 'DICA', criadoEm: new Date(AGORA) });
  assert.equal((await servico.sincronizar('PUBLICACAO', 'p1')).resultado, 'INDEXADO');
  bd.escrever('publicacoes/p1', { ...bd.ler('publicacoes/p1'), visibilidade: 'AMIGOS' });
  assert.equal((await servico.sincronizar('PUBLICACAO', 'p1')).resultado, 'REMOVIDO');
  bd.escrever('publicacoes/p1', { ...bd.ler('publicacoes/p1'), visibilidade: 'PUBLICA' });
  await servico.sincronizar('PUBLICACAO', 'p1');
  await bd.doc('publicacoes/p1').delete();
  assert.equal((await servico.sincronizar('PUBLICACAO', 'p1')).resultado, 'REMOVIDO');
});

test('sincronizar ignora tipos e ids inválidos', async () => {
  const { servico } = montar();
  assert.equal((await servico.sincronizar('XPTO', 'a')).resultado, 'IGNORADO');
  assert.equal((await servico.sincronizar('PESSOA', 'a/b')).resultado, 'IGNORADO');
});

test('reconstruir: indexa a origem em lotes e depois apaga as órfãs', async () => {
  const { bd, servico } = montar();
  for (let i = 0; i < 5; i += 1) perfil(bd, `u${i}`, { nome: `Pessoa Numero${i}` });
  let r = await servico.reconstruir('PESSOA', { fase: 'ORIGEM', limite: 2 });
  assert.deepEqual([r.processados, r.indexados, r.proximo !== null], [2, 2, true]);
  while (r.proximo) r = await servico.reconstruir('PESSOA', { fase: 'ORIGEM', depoisDe: r.proximo, limite: 2 });
  assert.equal(bd.listar('indicePesquisa').length, 5);

  // Órfãs: entradas sem origem (gatilho perdido) e uma origem que deixou de qualificar.
  bd.escrever('indicePesquisa/PESSOA.fantasma', { tipo: 'PESSOA', refId: 'fantasma', titulo: 'Fantasma' });
  bd.escrever('perfisPublicos/u0', { ...bd.ler('perfisPublicos/u0'), suspenso: true });
  let removidos = 0;
  r = await servico.reconstruir('PESSOA', { fase: 'INDICE', limite: 2 });
  removidos += r.removidos;
  while (r.proximo) { r = await servico.reconstruir('PESSOA', { fase: 'INDICE', depoisDe: r.proximo, limite: 2 }); removidos += r.removidos; }
  assert.equal(removidos, 2);
  assert.equal(bd.listar('indicePesquisa').length, 4);
});

test('reconstruir: valida tipo e fase', async () => {
  const { servico } = montar();
  assert.equal((await uma(() => servico.reconstruir('XX'))).code, 'invalid-argument');
  assert.equal((await uma(() => servico.reconstruir('PESSOA', { fase: 'XX' }))).code, 'invalid-argument');
});

test('limparExpirados apaga os desafios e eventos que já terminaram', async () => {
  const { bd, servico, avancar } = montar();
  bd.escrever('desafios/d1', { titulo: 'Desafio de Novembro', estado: 'ACTIVO', fim: new Date(AGORA + 2 * DIA) });
  await servico.sincronizar('DESAFIO', 'd1');
  assert.equal((await servico.limparExpirados()).removidos, 0);
  avancar(3 * DIA);
  assert.equal((await servico.limparExpirados()).removidos, 1);
  assert.equal(bd.listar('indicePesquisa').length, 0);
});

test('estado e inspeccionar (back-office)', async () => {
  const { bd, servico } = montar();
  perfil(bd, 'ana', { nome: 'Ana Silva' });
  await servico.sincronizar('PESSOA', 'ana');
  const e = await servico.estado();
  assert.equal(e.contagens.PESSOA, 1);
  assert.equal(e.total, 1);
  const i = await servico.inspeccionar('PESSOA', 'ana');
  assert.deepEqual([i.indexado, i.deviaEstarIndexado, i.coerente], [true, true, true]);
  perfil(bd, 'rui', { nome: 'Rui' }); // por indexar: o gatilho falhou
  const j = await servico.inspeccionar('PESSOA', 'rui');
  assert.deepEqual([j.indexado, j.deviaEstarIndexado, j.coerente], [false, true, false]);
  assert.ok(!('prefixos' in (j.esperado ?? {})), 'não despeja os prefixos');
});

// ------------------------------------------------------------------------------------ consulta
test('pesquisar: por prefixo, sem acentos, todas as palavras, e ordena por relevância', async () => {
  const ctx = montar();
  const { bd, servico } = ctx;
  perfil(bd, 'eu', { nome: 'Eu Mesmo' });
  perfil(bd, 'ana', { nome: 'Ana Conceição', cidade: 'Luanda' });
  perfil(bd, 'rui', { nome: 'Rui Conceicao' });
  perfil(bd, 'zeca', { nome: 'Zeca Pereira' });
  await indexarTudo(ctx);

  const r = await servico.pesquisar('eu', { consulta: 'conceicao', categoria: 'PESSOAS' });
  assert.deepEqual(r.resultados.map(x => x.id).sort(), ['ana', 'rui']);
  const r2 = await servico.pesquisar('eu', { consulta: 'ana conc', categoria: 'PESSOAS' });
  assert.deepEqual(r2.resultados.map(x => x.id), ['ana']);
  const r3 = await servico.pesquisar('eu', { consulta: 'luan', categoria: 'PESSOAS' });
  assert.deepEqual(r3.resultados.map(x => x.id), ['ana'], 'pesquisa também no texto de apoio (cidade)');
  const nenhum = await servico.pesquisar('eu', { consulta: 'inexistente' });
  assert.equal(nenhum.resultados.length, 0);
});

test('pesquisar: ninguém se encontra a si próprio', async () => {
  const ctx = montar();
  perfil(ctx.bd, 'ana', { nome: 'Ana Silva' });
  await indexarTudo(ctx);
  assert.equal((await ctx.servico.pesquisar('ana', { consulta: 'ana silva', categoria: 'PESSOAS' })).resultados.length, 0);
});

test('pesquisar: bloqueios nos DOIS sentidos escondem a pessoa e tudo o que ela publicou', async () => {
  const ctx = montar();
  const { bd, servico } = ctx;
  perfil(bd, 'eu', { nome: 'Eu' });
  perfil(bd, 'bloqueei', { nome: 'Carlos Mateus' });
  perfil(bd, 'bloqueou', { nome: 'Carla Mateus' });
  perfil(bd, 'livre', { nome: 'Carmo Mateus' });
  bd.escrever('bloqueios/eu_bloqueei', { bloqueadorId: 'eu', bloqueadoId: 'bloqueei' });
  bd.escrever('bloqueios/bloqueou_eu', { bloqueadorId: 'bloqueou', bloqueadoId: 'eu' });
  for (const u of ['bloqueei', 'bloqueou', 'livre']) {
    bd.escrever(`publicacoes/${u}-p`, { autorId: u, autor: { nome: u }, texto: 'Mateus treino', visibilidade: 'PUBLICA', estado: 'ACTIVA', tipo: 'DICA', criadoEm: new Date(AGORA) });
    bd.escrever(`matangas/${u}-m`, { nome: 'Clube Mateus', donoId: u, estado: 'ACTIVA', privada: false, numKamones: 3 });
  }
  await indexarTudo(ctx);
  const r = await servico.pesquisar('eu', { consulta: 'mateus' });
  assert.deepEqual(r.resultados.map(x => x.id).sort(), ['livre', 'livre-m', 'livre-p']);
});

test('pesquisar: perfil privado só aparece aos amigos', async () => {
  const ctx = montar();
  const { bd, servico } = ctx;
  perfil(bd, 'amiga', { nome: 'Joana Privada', perfilPublico: false });
  perfil(bd, 'estranha', { nome: 'Joana Publica' });
  perfil(bd, 'eu', { nome: 'Eu' });
  perfil(bd, 'outro', { nome: 'Outro' });
  bd.escrever('amizades/eu_amiga', { a: 'eu', b: 'amiga' });
  bd.escrever('amizades/amiga_eu', { a: 'amiga', b: 'eu' });
  await indexarTudo(ctx);
  const euVejo = await servico.pesquisar('eu', { consulta: 'joana', categoria: 'PESSOAS' });
  assert.deepEqual(euVejo.resultados.map(x => x.id).sort(), ['amiga', 'estranha']);
  const outroVe = await servico.pesquisar('outro', { consulta: 'joana', categoria: 'PESSOAS' });
  assert.deepEqual(outroVe.resultados.map(x => x.id), ['estranha'], 'o perfil privado não é descoberto por quem não é amigo');
});

test('pesquisar: dono suspenso esconde o que publicou/organiza', async () => {
  const ctx = montar();
  const { bd, servico } = ctx;
  perfil(bd, 'eu');
  perfil(bd, 'banido', { suspenso: true });
  bd.escrever('publicacoes/b-p', { autorId: 'banido', autor: { nome: 'B' }, texto: 'Dica secreta', visibilidade: 'PUBLICA', estado: 'ACTIVA', tipo: 'DICA', criadoEm: new Date(AGORA) });
  await indexarTudo(ctx); // indexada enquanto o perfil ainda não estava suspenso para o índice de publicações
  const r = await servico.pesquisar('eu', { consulta: 'secreta', categoria: 'PUBLICACOES' });
  assert.equal(r.resultados.length, 0);
});

test('pesquisar: desafios, eventos, Matanga e Fezada por separador; o que expirou não aparece mesmo sem limpeza', async () => {
  const ctx = montar();
  const { bd, servico, avancar } = ctx;
  perfil(bd, 'eu');
  bd.escrever('desafios/d1', { titulo: 'Desafio 100 km Novembro', estado: 'ACTIVO', fim: new Date(AGORA + 2 * DIA) });
  bd.escrever('eventos/e1', { titulo: 'Corrida de Novembro', estado: 'ACTIVO', visibilidade: 'PUBLICO', data: new Date(AGORA + DIA), organizadorId: 'o', local: 'Marginal' });
  bd.escrever('eventos/e2', { titulo: 'Treino fechado de Novembro', estado: 'ACTIVO', visibilidade: 'KAMONES', data: new Date(AGORA + DIA), organizadorId: 'o' });
  bd.escrever('matangas/m1', { nome: 'Clube Novembro', estado: 'ACTIVA', privada: true, donoId: 'o', numKamones: 4 });
  bd.escrever('parceiros/pa1', { nome: 'Loja Novembro', estado: 'ACTIVO', categoria: 'DESPORTO' });
  bd.escrever('recompensas/r1', { titulo: 'Barra Novembro', estado: 'ACTIVO', categoria: 'COMIDA', pontosNecessarios: 100 });
  perfil(bd, 'o', { nome: 'Organizador' });
  await indexarTudo(ctx);

  const ids = async categoria => (await servico.pesquisar('eu', { consulta: 'novembro', categoria })).resultados.map(x => `${x.tipo}:${x.id}`).sort();
  assert.deepEqual(await ids('DESAFIOS'), ['DESAFIO:d1']);
  assert.deepEqual(await ids('EVENTOS'), ['EVENTO:e1']);
  assert.deepEqual(await ids('MATANGAS'), ['MATANGA:m1']);
  assert.deepEqual(await ids('FEZADA'), ['PARCEIRO:pa1', 'RECOMPENSA:r1']);
  assert.equal((await ids('TUDO')).length, 5);

  avancar(5 * DIA); // sem a limpeza agendada: a consulta ignora o expirado
  assert.deepEqual(await ids('DESAFIOS'), []);
  assert.deepEqual(await ids('EVENTOS'), []);
});

test('pesquisar: vista «Tudo» limita por secção e separador devolve mais', async () => {
  const ctx = montar();
  const { bd, servico } = ctx;
  perfil(bd, 'eu');
  for (let i = 0; i < 9; i += 1) perfil(bd, `p${i}`, { nome: `Pedro Santos ${i}`, numAmigos: i });
  await indexarTudo(ctx);
  const tudo = await servico.pesquisar('eu', { consulta: 'pedro' });
  assert.equal(tudo.resultados.length, P.LIMITES.RESULTADOS_TUDO);
  const sep = await servico.pesquisar('eu', { consulta: 'pedro', categoria: 'PESSOAS' });
  assert.equal(sep.resultados.length, 9);
  assert.equal(sep.resultados[0].id, 'p8', 'mais amigos primeiro em caso de empate de texto');
});

test('pesquisar: validação, categoria desconhecida e sessão', async () => {
  const { servico } = montar();
  assert.equal((await uma(() => servico.pesquisar(null, { consulta: 'ana' }))).code, 'unauthenticated');
  assert.equal((await uma(() => servico.pesquisar('eu', { consulta: 'a' }))).code, 'invalid-argument');
  const r = await servico.pesquisar('eu', { consulta: 'ana', categoria: 'LIXO' });
  assert.equal(r.categoria, 'TUDO');
});

test('pesquisar: travão por minuto e libertação na janela seguinte', async () => {
  const { servico, avancar } = montar();
  for (let i = 0; i < P.LIMITES.PESQUISAS_POR_MINUTO; i += 1) await servico.pesquisar('eu', { consulta: 'ana' });
  assert.equal((await uma(() => servico.pesquisar('eu', { consulta: 'ana' }))).code, 'resource-exhausted');
  assert.equal((await servico.pesquisar('outro', { consulta: 'ana' })).resultados.length, 0, 'é por pessoa');
  avancar(61 * 1000);
  await servico.pesquisar('eu', { consulta: 'ana' });
});

test('o resultado devolve só o necessário para desenhar a linha (sem prefixos nem dono)', async () => {
  const ctx = montar();
  perfil(ctx.bd, 'eu');
  perfil(ctx.bd, 'ana', { nome: 'Ana Silva' });
  await indexarTudo(ctx);
  const [x] = (await ctx.servico.pesquisar('eu', { consulta: 'ana', categoria: 'PESSOAS' })).resultados;
  assert.deepEqual(Object.keys(x).sort(), ['dados', 'id', 'pontuacao', 'subtitulo', 'tipo', 'titulo']);
});

// ----------------------------------------------------------------------------------- handlers
test('handlers: pesquisar exige sessão; as acções do back-office pedem o papel `pesquisa` (só administrador)', async () => {
  const ctx = montar();
  const chamadas = [];
  const h = criarHandlersPesquisa({
    servico: ctx.servico,
    autorizar: async (r, accao) => { chamadas.push(accao); return { uid: 'adm', papeis: { admin: true } }; },
    auditar: async (b, efeito) => { chamadas.push(`auditar:${b.accao}`); return efeito(); },
  });
  assert.equal((await uma(() => h.pesquisar({ data: { consulta: 'ana' } }))).code, 'unauthenticated');
  await h.pesquisar({ auth: { uid: 'eu' }, data: { consulta: 'ana' } });
  await h.adminEstadoPesquisa({ data: {} });
  await h.adminReconstruirPesquisa({ data: { tipo: 'PESSOA' } });
  await h.adminReconstruirPesquisa({ data: { tipo: 'PESSOA', depoisDe: 'x' } });
  assert.equal(chamadas.filter(c => c === 'auditar:PESQUISA_RECONSTRUIR').length, 1, 'só o primeiro lote é auditado');
  assert.equal((await uma(() => h.adminReconstruirPesquisa({ data: { tipo: 'XX' } }))).code, 'invalid-argument');

  assert.equal(podeFazer({ admin: true }, 'pesquisa'), true);
  assert.equal(podeFazer({ moderador: true }, 'pesquisa'), false);
});

test('handlers: o gatilho sincroniza pelo id do evento e repete em caso de falha', async () => {
  const ctx = montar();
  perfil(ctx.bd, 'ana', { nome: 'Ana Silva' });
  const h = criarHandlersPesquisa({ servico: ctx.servico, autorizar: async () => ({}), log });
  const r = await h.sincronizarDe('PESSOA')({ params: { id: 'ana' } });
  assert.equal(r.resultado, 'INDEXADO');
  const falha = criarHandlersPesquisa({ servico: { sincronizar: async () => { throw new Error('boom'); } }, autorizar: async () => ({}), log });
  assert.equal((await uma(() => falha.sincronizarDe('PESSOA')({ params: { id: 'ana' } }))).message, 'boom');
});
