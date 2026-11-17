'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { criarServicoDesafios } = require('../desafios/servico');
const { criarServicoConquistas } = require('../desafios/conquistas');
const { criarHandlersDesafios } = require('../desafios/handlers');
const M = require('../desafios/modelo');
const { criarUtilizador, criarActividade, preparar, somaDoLivro, livro } = require('./ajudas');

const H = 3600 * 1000;
const DIA = 24 * H;
const T0 = Date.UTC(2026, 9, 29, 12, 0, 0);

function montar() {
  const ctx = preparar({ agoraMs: T0 });
  const { bd, servico } = ctx;
  const desafios = criarServicoDesafios({ db: bd, servicoPontos: servico, agora: ctx.agora, log: { info() {}, warn() {}, error() {} } });
  const conquistas = criarServicoConquistas({ db: bd, agora: ctx.agora, log: { info() {}, warn() {}, error() {} } });
  const handlers = criarHandlersDesafios({ desafios, conquistas, log: { info() {}, warn() {}, error() {} } });
  criarUtilizador(bd, 'ana');
  criarUtilizador(bd, 'bia', { nome: 'Bia' });
  return { ...ctx, desafios, conquistas, handlers };
}

const desafioDoc = (extra = {}) => ({
  titulo: 'Corre 10 km', tipo: 'DISTANCIA', unidade: 'km', ambito: 'INDIVIDUAL', meta: 10, tiposActividade: ['CORRIDA', 'CAMINHADA', 'CICLISMO'],
  inicio: new Date(T0 - DIA), fim: new Date(T0 + 10 * DIA), pontosBonus: 100, estado: 'ACTIVO', numParticipantes: 0, ...extra,
});
const criarDesafio = (bd, id = 'd1', extra = {}) => bd.escrever(`desafios/${id}`, desafioDoc(extra));

/** Faz uma actividade REAL: cria-a, a Fase 4 valida-a e o evento chega aos desafios. */
async function correr(ctx, uid, { sufixo, inicioMs, duracaoSeg = 1800, velocidadeKmH = 10, tipo = 'CORRIDA', semente = 7 }) {
  const a = criarActividade(ctx.bd, uid, { sufixo, inicioMs, duracaoSeg, velocidadeKmH, tipo, semente });
  ctx.avancar(Math.max(0, a.fimMs + 60000 - ctx.agora()));
  const r = await ctx.servico.processarActividade(a.id);
  return { ...a, r };
}
const evento = (ctx, id) => ctx.desafios.aoActividadeAlterada(id, ctx.bd.ler(`actividades/${id}`));
const part = (bd, id, uid) => bd.ler(`desafios/${id}/participantes/${uid}`);
const bonus = (bd, uid) => livro(bd, uid).filter(m => m.tipo === 'BONUS_META_DESAFIO');

test('participar: cria a participação uma vez, conta participantes e repetir não faz nada', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd);
  const r1 = await ctx.desafios.participar('ana', 'd1');
  const r2 = await ctx.desafios.participar('ana', 'd1');
  assert.strictEqual(r1.resultado, 'PARTICIPA');
  assert.strictEqual(r2.resultado, 'JA_PARTICIPA');
  await ctx.desafios.participar('bia', 'd1');
  assert.strictEqual(ctx.bd.ler('desafios/d1').numParticipantes, 2);
  assert.deepStrictEqual(
    { e: part(ctx.bd, 'd1', 'ana').estado, p: part(ctx.bd, 'd1', 'ana').progresso, uid: part(ctx.bd, 'd1', 'ana').uid },
    { e: 'EM_CURSO', p: 0, uid: 'ana' },
  );
});

test('participar: só desafios activos e em curso; conta sem perfil recusada', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'rasc', { estado: 'RASCUNHO' });
  criarDesafio(ctx.bd, 'futuro', { inicio: new Date(T0 + DIA) });
  criarDesafio(ctx.bd, 'passado', { inicio: new Date(T0 - 5 * DIA), fim: new Date(T0 - DIA) });
  criarDesafio(ctx.bd, 'ok');
  const codigo = p => p.then(() => null, e => e.code);
  assert.strictEqual(await codigo(ctx.desafios.participar('ana', 'rasc')), 'not-found');
  assert.strictEqual(await codigo(ctx.desafios.participar('ana', 'inexistente')), 'not-found');
  assert.strictEqual(await codigo(ctx.desafios.participar('ana', 'futuro')), 'failed-precondition');
  assert.strictEqual(await codigo(ctx.desafios.participar('ana', 'passado')), 'failed-precondition');
  assert.strictEqual(await codigo(ctx.desafios.participar('fantasma', 'ok')), 'failed-precondition');
  assert.strictEqual(await codigo(ctx.desafios.participar('ana/x', 'ok')), 'invalid-argument');
  assert.strictEqual(ctx.bd.ler('desafios/ok').numParticipantes, 0);
});

test('progresso real: soma a distância VALIDADA das actividades feitas depois de entrar', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd);
  // Actividade ANTES de participar: não conta.
  const antes = await correr(ctx, 'ana', { sufixo: 'antes', inicioMs: T0 + 1 * H });
  await ctx.desafios.participar('ana', 'd1'); // entra a T0+1h30+1min
  const a1 = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + H }); // ~5 km
  await evento(ctx, antes.id);
  const r = await evento(ctx, a1.id);
  assert.strictEqual(r.processados[0].resultado, 'ACTUALIZADO');
  const p = part(ctx.bd, 'd1', 'ana');
  const validada = ctx.bd.ler(`actividades/${a1.id}`).distanciaValidadaKm;
  assert.ok(validada > 4.5 && validada < 5.5, `distância ${validada}`);
  assert.strictEqual(p.progresso, validada);
  assert.strictEqual(p.numActividades, 1);
  assert.strictEqual(p.estado, 'EM_CURSO');
  assert.strictEqual(bonus(ctx.bd, 'ana').length, 0);
});

test('só conta quem participa, e só os tipos do desafio', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { tiposActividade: ['CORRIDA'] });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const bici = await correr(ctx, 'ana', { sufixo: 'bici', inicioMs: ctx.agora() + 1000, tipo: 'CICLISMO', velocidadeKmH: 22 });
  const bia = await correr(ctx, 'bia', { sufixo: 'b1', inicioMs: ctx.agora() + 1000 });
  assert.deepStrictEqual((await evento(ctx, bici.id)).processados, []); // o desafio nem é candidato
  assert.deepStrictEqual((await evento(ctx, bia.id)).processados, []); // bia não participa
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').progresso, 0);
  assert.strictEqual(part(ctx.bd, 'd1', 'bia'), undefined);
});

test('CONCLUSÃO: credita o bónus UMA vez (5 reprocessamentos em série e em simultâneo), saldo = livro', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 8 });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const a1 = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000, duracaoSeg: 2400, velocidadeKmH: 10 }); // ~6,7 km
  const a2 = await correr(ctx, 'ana', { sufixo: 'a2', inicioMs: ctx.agora() + 1000, duracaoSeg: 1800, velocidadeKmH: 10, semente: 11 }); // ~5 km
  await evento(ctx, a1.id);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').estado, 'EM_CURSO');
  const r = await evento(ctx, a2.id);
  assert.deepStrictEqual(r.concluidos, ['d1']);

  for (let i = 0; i < 5; i += 1) await evento(ctx, a2.id);
  await Promise.all([1, 2, 3, 4, 5].map(() => evento(ctx, a2.id)));
  await Promise.all([1, 2, 3].map(() => ctx.desafios.sincronizar('ana', 'd1')));

  const p = part(ctx.bd, 'd1', 'ana');
  assert.strictEqual(p.estado, 'CONCLUIDO');
  assert.strictEqual(p.pontosCreditados, 100);
  assert.ok(p.concluidoEm);
  assert.strictEqual(bonus(ctx.bd, 'ana').length, 1);
  assert.strictEqual(bonus(ctx.bd, 'ana')[0].pontos, 100);
  assert.strictEqual(bonus(ctx.bd, 'ana')[0].referencia.desafioId, 'd1');
  assert.strictEqual(ctx.bd.ler('utilizadores/ana').desafiosConcluidos, 1);
  assert.strictEqual(ctx.bd.ler('desafios/d1').numConcluidos, 1);
  assert.strictEqual(ctx.bd.ler('utilizadores/ana').saldoPontos, somaDoLivro(ctx.bd, 'ana'));
  assert.strictEqual((await ctx.servico.auditarSaldo('ana')).resultado, 'COERENTE');
});

test('em simultâneo: duas actividades que chegam juntas somam as duas, sem perder nenhuma', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 100 });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const a1 = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 });
  const a2 = await correr(ctx, 'ana', { sufixo: 'a2', inicioMs: ctx.agora() + 1000, semente: 3 });
  await Promise.all([evento(ctx, a1.id), evento(ctx, a2.id)]);
  const soma = ctx.bd.ler(`actividades/${a1.id}`).distanciaValidadaKm + ctx.bd.ler(`actividades/${a2.id}`).distanciaValidadaKm;
  assert.ok(Math.abs(part(ctx.bd, 'd1', 'ana').progresso - soma) < 0.002);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').numActividades, 2);
});

test('eliminar uma actividade retira o que ela deu; depois de concluído, o crédito mantém-se', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 4 });
  criarDesafio(ctx.bd, 'd2', { meta: 100 });
  await ctx.desafios.participar('ana', 'd1');
  await ctx.desafios.participar('ana', 'd2');
  ctx.avancar(H);
  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 });
  await evento(ctx, a.id);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').estado, 'CONCLUIDO');
  const km = part(ctx.bd, 'd2', 'ana').progresso;
  assert.ok(km > 4);

  // O utilizador elimina a actividade -> estorno de pontos (Fase 4) -> evento.
  ctx.bd.escrever(`actividades/${a.id}`, { ...ctx.bd.ler(`actividades/${a.id}`), eliminada: true });
  await evento(ctx, a.id);
  assert.strictEqual(part(ctx.bd, 'd2', 'ana').progresso, 0);
  assert.strictEqual(part(ctx.bd, 'd2', 'ana').numActividades, 0);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').estado, 'CONCLUIDO'); // definitivo
  assert.strictEqual(bonus(ctx.bd, 'ana').length, 1);
  assert.strictEqual(ctx.bd.listar('desafios/d2/participantes/ana/contribuicoes').length, 0);
});

test('actividade SINALIZADA não conta; se um moderador a aprovar passa a contar; se rejeitar, deixa de contar', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 100 });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  // Velocidade impossível de corrida (60 km/h) -> sinalizada.
  const a = await correr(ctx, 'ana', { sufixo: 'f1', inicioMs: ctx.agora() + 1000, velocidadeKmH: 60, variacao: 0.1 });
  assert.strictEqual(ctx.bd.ler(`actividades/${a.id}`).estadoValidacao, 'SINALIZADA');
  await evento(ctx, a.id);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').progresso, 0);

  await ctx.servico.processarActividade(a.id, { modo: 'APROVAR', revisao: { por: 'mod' } });
  await evento(ctx, a.id);
  assert.ok(part(ctx.bd, 'd1', 'ana').progresso > 20);

  await ctx.servico.processarActividade(a.id, { modo: 'REJEITAR', revisao: { por: 'mod' } });
  await evento(ctx, a.id);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').progresso, 0);
});

test('NUMERO_ACTIVIDADES (mínimo 5 min) e TEMPO_ACTIVO (tecto por actividade)', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'n', { tipo: 'NUMERO_ACTIVIDADES', unidade: 'actividades', meta: 3 });
  criarDesafio(ctx.bd, 't', { tipo: 'TEMPO_ACTIVO', unidade: 'min', meta: 1000 });
  await ctx.desafios.participar('ana', 'n');
  await ctx.desafios.participar('ana', 't');
  ctx.avancar(H);
  const longa = await correr(ctx, 'ana', { sufixo: 'l1', inicioMs: ctx.agora() + 1000, duracaoSeg: 1800 });
  const curta = await correr(ctx, 'ana', { sufixo: 'c1', inicioMs: ctx.agora() + 1000, duracaoSeg: 120, semente: 5 });
  await evento(ctx, longa.id);
  await evento(ctx, curta.id);
  assert.strictEqual(part(ctx.bd, 'n', 'ana').progresso, 1); // a de 2 min não conta
  assert.ok(Math.abs(part(ctx.bd, 't', 'ana').progresso - (1800 + 120) / 60) < 0.05);
});

test('equipa: todos somam para a mesma meta; cada um recebe o bónus (quem contribuiu)', async () => {
  const ctx = montar();
  criarUtilizador(ctx.bd, 'cris');
  criarDesafio(ctx.bd, 'eq', { ambito: 'EQUIPA', meta: 8, pontosBonus: 60 });
  for (const u of ['ana', 'bia', 'cris']) await ctx.desafios.participar(u, 'eq');
  ctx.avancar(H);
  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 }); // ~5 km
  const b = await correr(ctx, 'bia', { sufixo: 'b1', inicioMs: ctx.agora() + 1000, semente: 9 }); // ~5 km
  await evento(ctx, a.id);
  assert.strictEqual(part(ctx.bd, 'eq', 'ana').estado, 'EM_CURSO');
  await evento(ctx, b.id);
  assert.ok(ctx.bd.ler('desafios/eq').progressoEquipa > 8);
  assert.strictEqual(part(ctx.bd, 'eq', 'bia').estado, 'CONCLUIDO'); // quem fechou a meta
  // A Ana (já contribuiu) recebe ao sincronizar; a Cris (0 km) não.
  await ctx.desafios.sincronizar('ana', 'eq');
  await ctx.desafios.sincronizar('cris', 'eq');
  assert.strictEqual(part(ctx.bd, 'eq', 'ana').estado, 'CONCLUIDO');
  assert.strictEqual(part(ctx.bd, 'eq', 'cris').estado, 'EM_CURSO');
  assert.strictEqual(bonus(ctx.bd, 'ana').length, 1);
  assert.strictEqual(bonus(ctx.bd, 'cris').length, 0);
  assert.strictEqual(ctx.bd.ler('desafios/eq').numConcluidos, 2);
});

test('depois do fim + 3 dias o resultado fica congelado; dentro do prazo, actividades tardias contam', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { inicio: new Date(T0 - DIA), fim: new Date(T0 + 3 * H), meta: 100 });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const tarde = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 }); // dentro do período
  ctx.avancar(2 * DIA); // sincroniza 2 dias depois do fim: ainda dentro do prazo
  await evento(ctx, tarde.id);
  assert.ok(part(ctx.bd, 'd1', 'ana').progresso > 4);
  const antes = part(ctx.bd, 'd1', 'ana').progresso;
  ctx.avancar(5 * DIA);
  const r = await ctx.desafios.processar('ana', 'd1', { actividadeId: tarde.id });
  assert.strictEqual(r.resultado, 'ENCERRADO');
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').progresso, antes);
});

test('actividade que começa depois do fim do desafio não conta', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { fim: new Date(T0 + 2 * H), meta: 100 });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const fora = await correr(ctx, 'ana', { sufixo: 'fora', inicioMs: T0 + 3 * H });
  await evento(ctx, fora.id);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').progresso, 0);
});

test('desafio sem bónus (0 pontos): conclui, conta como desafio concluído e não mexe no livro', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 3, pontosBonus: 0 });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 });
  await evento(ctx, a.id);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').estado, 'CONCLUIDO');
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').pontosCreditados, 0);
  assert.strictEqual(bonus(ctx.bd, 'ana').length, 0);
  assert.strictEqual(ctx.bd.ler('utilizadores/ana').desafiosConcluidos, 1);
  await evento(ctx, a.id);
  assert.strictEqual(ctx.bd.ler('utilizadores/ana').desafiosConcluidos, 1);
});

test('sem pontosBonus no desafio usa o das regras de pontuação', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 3, pontosBonus: null });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 });
  await evento(ctx, a.id);
  assert.strictEqual(bonus(ctx.bd, 'ana')[0].pontos, 50); // pontosPorDesafio por omissão
});

test('reconstruir: repõe o progresso a partir das actividades reais (evento perdido)', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 100 });
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const a1 = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 });
  const a2 = await correr(ctx, 'ana', { sufixo: 'a2', inicioMs: ctx.agora() + 1000, semente: 4 });
  await evento(ctx, a1.id); // o evento da a2 perdeu-se
  const r = await ctx.desafios.reconstruir('ana', 'd1');
  const esperado = ctx.bd.ler(`actividades/${a1.id}`).distanciaValidadaKm + ctx.bd.ler(`actividades/${a2.id}`).distanciaValidadaKm;
  assert.ok(Math.abs(part(ctx.bd, 'd1', 'ana').progresso - esperado) < 0.002);
  assert.strictEqual(r.actividadesVistas, 2);
  // Estrago manual no total -> a reconstrução corrige.
  ctx.bd.escrever('desafios/d1/participantes/ana', { ...part(ctx.bd, 'd1', 'ana'), progresso: 999 });
  const r2 = await ctx.desafios.reconstruir('ana', 'd1');
  assert.strictEqual(r2.totaisCorrigidos, true);
  assert.ok(Math.abs(part(ctx.bd, 'd1', 'ana').progresso - esperado) < 0.002);
});

test('conta eliminada: sai dos desafios, acerta os contadores e perde as conquistas', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 100 });
  await ctx.desafios.participar('ana', 'd1');
  await ctx.desafios.participar('bia', 'd1');
  ctx.avancar(H);
  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 });
  await evento(ctx, a.id);
  ctx.bd.escrever('conquistas/c1', { titulo: 'Primeira', icone: 'flag', tipo: 'TOTAL_ACTIVIDADES', limiar: 1, estado: 'ACTIVO' });
  await ctx.conquistas.avaliar('ana');
  const r = await ctx.handlers.aoEliminarUtilizador({ params: { uid: 'ana' } });
  assert.strictEqual(r.removidas, 1);
  assert.strictEqual(part(ctx.bd, 'd1', 'ana'), undefined);
  assert.strictEqual(ctx.bd.listar('desafios/d1/participantes/ana/contribuicoes').length, 0);
  assert.strictEqual(ctx.bd.listar('utilizadores/ana/conquistas').length, 0);
  assert.strictEqual(ctx.bd.ler('desafios/d1').numParticipantes, 1);
});

// ------------------------------------------------------------------------------ conquistas
const def = (extra = {}) => ({ titulo: 'x', icone: 'flag', tipo: 'TOTAL_ACTIVIDADES', limiar: 1, estado: 'ACTIVO', versao: 1, ...extra });

test('conquistas: atribui pelos marcos, só as activas, uma vez, e nunca retira', async () => {
  const ctx = montar();
  ctx.bd.escrever('conquistas/primeira', def({ titulo: 'Primeira actividade' }));
  ctx.bd.escrever('conquistas/dez-km', def({ titulo: '10 km', tipo: 'DISTANCIA_TOTAL', limiar: 10 }));
  ctx.bd.escrever('conquistas/uma-corrida', def({ titulo: 'Corrida de 4 km', tipo: 'DISTANCIA_ACTIVIDADE', limiar: 4 }));
  ctx.bd.escrever('conquistas/sete-dias', def({ titulo: '7 dias', tipo: 'SEQUENCIA_DIAS', limiar: 7 }));
  ctx.bd.escrever('conquistas/rascunho', def({ estado: 'RASCUNHO' }));
  ctx.bd.escrever('conquistas/inactiva', def({ estado: 'INACTIVO' }));

  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: T0 + H }); // ~5 km
  // O handler real junta o `id` do documento à actividade (desafios/handlers.js); o teste faz o mesmo.
  const r = await ctx.conquistas.avaliar('ana', { actividade: { ...ctx.bd.ler(`actividades/${a.id}`), id: a.id } });
  assert.deepStrictEqual(r.novas.sort(), ['primeira', 'uma-corrida']);
  const guardada = ctx.bd.ler('utilizadores/ana/conquistas/primeira');
  assert.strictEqual(guardada.titulo, 'Primeira actividade');
  assert.ok(guardada.obtidaEm);
  // «Quando e por quantos km»: o total acumulado no momento (nunca desce) fica guardado; a actividade só nas «numa só actividade».
  assert.strictEqual(typeof guardada.kmNaConquista, 'number');
  assert.ok(guardada.kmNaConquista > 0);
  assert.strictEqual(guardada.categoria, 'BRONZE'); // por omissão
  const corrida = ctx.bd.ler('utilizadores/ana/conquistas/uma-corrida');
  assert.strictEqual(corrida.actividadeId, a.id);
  assert.ok(corrida.distanciaActividadeKm >= 4);

  assert.deepStrictEqual((await ctx.conquistas.avaliar('ana')).novas, []); // repetir não duplica
  await Promise.all([1, 2, 3].map(() => ctx.conquistas.avaliar('ana')));
  assert.strictEqual(ctx.bd.listar('utilizadores/ana/conquistas').length, 2);

  const b = await correr(ctx, 'ana', { sufixo: 'a2', inicioMs: ctx.agora() + H, semente: 3 });
  assert.deepStrictEqual((await ctx.conquistas.avaliar('ana', { actividade: ctx.bd.ler(`actividades/${b.id}`) })).novas, ['dez-km']);

  ctx.bd.escrever('utilizadores/ana', { ...ctx.bd.ler('utilizadores/ana'), diasConsistentesSeguidos: 7 });
  assert.deepStrictEqual((await ctx.conquistas.avaliar('ana')).novas, ['sete-dias']);
  // Retroactividade: uma definição nova de um marco acumulado aplica-se na avaliação seguinte.
  ctx.bd.escrever('conquistas/cinco', def({ tipo: 'TOTAL_ACTIVIDADES', limiar: 2 }));
  assert.deepStrictEqual((await ctx.conquistas.avaliar('ana')).novas, ['cinco']);
});

test('conquistas: a personalização do back-office (categoria, cor, mensagem, imagem) é copiada para quem a ganha', async () => {
  const ctx = montar();
  ctx.bd.escrever('conquistas/ouro', def({ titulo: 'Ouro', categoria: 'OURO', cor: '#E0A800', mensagem: 'Brutal!', imagemUrl: 'https://exemplo.ao/t.png' }));
  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: T0 + H });
  await ctx.conquistas.avaliar('ana', { actividade: ctx.bd.ler(`actividades/${a.id}`) });
  const g = ctx.bd.ler('utilizadores/ana/conquistas/ouro');
  assert.deepStrictEqual([g.categoria, g.cor, g.mensagem, g.imagemUrl], ['OURO', '#E0A800', 'Brutal!', 'https://exemplo.ao/t.png']);
});

test('conquistas: DESAFIOS_CONCLUIDOS e sem perfil; actividade sinalizada não dá "numa só actividade"', async () => {
  const ctx = montar();
  ctx.bd.escrever('conquistas/d', def({ tipo: 'DESAFIOS_CONCLUIDOS', limiar: 1 }));
  ctx.bd.escrever('conquistas/u', def({ tipo: 'DISTANCIA_ACTIVIDADE', limiar: 1 }));
  assert.deepStrictEqual((await ctx.conquistas.avaliar('ana')).novas, []);
  assert.strictEqual((await ctx.conquistas.avaliar('ninguem')).resultado, 'SEM_UTILIZADOR');
  ctx.bd.escrever('utilizadores/ana', { ...ctx.bd.ler('utilizadores/ana'), desafiosConcluidos: 1 });
  const falsa = { estadoValidacao: 'SINALIZADA', distanciaValidadaKm: 50 };
  assert.deepStrictEqual((await ctx.conquistas.avaliar('ana', { actividade: falsa })).novas, ['d']);
});

test('trigger: o desafio concluído desbloqueia a conquista do 1.º desafio, e só reage a mudanças relevantes', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 3 });
  ctx.bd.escrever('conquistas/primeiro-desafio', def({ tipo: 'DESAFIOS_CONCLUIDOS', limiar: 1 }));
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 });
  const depois = ctx.bd.ler(`actividades/${a.id}`);
  const ev = (antes, dep) => ({ params: { id: a.id }, data: { before: { data: () => antes }, after: { data: () => dep } } });

  // Só mudou um campo irrelevante -> ignorado.
  assert.strictEqual((await ctx.handlers.aoActividadeAlterada(ev(depois, { ...depois, validadaEm: new Date() }))).resultado, 'IGNORADO');
  assert.strictEqual(part(ctx.bd, 'd1', 'ana').estado, 'EM_CURSO');

  const r = await ctx.handlers.aoActividadeAlterada(ev({ ...depois, estadoValidacao: 'PENDENTE' }, depois));
  assert.strictEqual(r.resultado, 'PROCESSADA');
  assert.deepStrictEqual(r.concluidos, ['d1']);
  // A conquista do 1.º desafio só sai na avaliação seguinte à conclusão (o contador sobe na conclusão).
  await ctx.handlers.aoActividadeAlterada(ev({ ...depois, eliminada: true }, { ...depois, estadoValidacao: 'SINALIZADA' }));
  assert.ok(ctx.bd.ler('utilizadores/ana/conquistas/primeiro-desafio'));
});

test('trigger: se um desafio falha, as conquistas avaliam-se na mesma e o evento repete-se', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd, 'd1', { meta: 100 });
  ctx.bd.escrever('conquistas/primeira', def());
  await ctx.desafios.participar('ana', 'd1');
  ctx.avancar(H);
  const a = await correr(ctx, 'ana', { sufixo: 'a1', inicioMs: ctx.agora() + 1000 });
  const depois = ctx.bd.ler(`actividades/${a.id}`);
  const original = ctx.desafios.processar;
  const avariado = { ...ctx.desafios, aoActividadeAlterada: async () => { throw new Error('rede'); } };
  const h = criarHandlersDesafios({ desafios: avariado, conquistas: ctx.conquistas, log: { info() {}, error() {} } });
  await assert.rejects(h.aoActividadeAlterada({ params: { id: a.id }, data: { before: { data: () => ({ ...depois, estadoValidacao: 'PENDENTE' }) }, after: { data: () => depois } } }));
  assert.ok(ctx.bd.ler('utilizadores/ana/conquistas/primeira'));
  assert.ok(original);
});

test('callables: exigem sessão e desafioId válido', async () => {
  const ctx = montar();
  criarDesafio(ctx.bd);
  const codigo = p => p.then(() => null, e => e.code);
  assert.strictEqual(await codigo(ctx.handlers.participarDesafio({ data: { desafioId: 'd1' } })), 'unauthenticated');
  assert.strictEqual(await codigo(ctx.handlers.participarDesafio({ auth: { uid: 'ana' }, data: {} })), 'invalid-argument');
  assert.strictEqual(await codigo(ctx.handlers.participarDesafio({ auth: { uid: 'ana' }, data: { desafioId: 'a/b' } })), 'invalid-argument');
  assert.strictEqual(await codigo(ctx.handlers.sincronizarDesafio({ auth: { uid: 'ana' }, data: { desafioId: 'd1' } })), 'failed-precondition');
  const r = await ctx.handlers.participarDesafio({ auth: { uid: 'ana' }, data: { desafioId: 'd1' } });
  assert.strictEqual(r.resultado, 'PARTICIPA');
  assert.strictEqual((await ctx.handlers.sincronizarDesafio({ auth: { uid: 'ana' }, data: { desafioId: 'd1' } })).resultado, 'SEM_ALTERACOES');
});

test('modelo: valor de uma actividade e marcos (puro)', () => {
  const d = { tipo: 'DISTANCIA', tiposActividade: ['CORRIDA'], inicio: new Date(T0), fim: new Date(T0 + DIA) };
  const p = { entrouEm: new Date(T0 + H) };
  const a = { estadoValidacao: 'VALIDA', tipo: 'CORRIDA', inicio: new Date(T0 + 2 * H), distanciaValidadaKm: 3.4567, duracaoValidadaSeg: 1200, criadoEm: new Date(T0 + 3 * H) };
  assert.strictEqual(M.valorDaActividade(d, p, a), 3.457);
  assert.strictEqual(M.valorDaActividade(d, p, { ...a, inicio: new Date(T0 + 30 * 60000) }), 0); // antes de entrar
  assert.strictEqual(M.valorDaActividade(d, p, { ...a, origem: 'MIGRADA' }), 0);
  assert.strictEqual(M.valorDaActividade(d, p, { ...a, eliminada: true }), 0);
  assert.strictEqual(M.valorDaActividade(d, p, { ...a, estadoValidacao: 'PENDENTE' }), 0);
  assert.strictEqual(M.valorDaActividade(d, p, { ...a, criadoEm: new Date(T0 + 5 * DIA) }), 0); // chegou depois do prazo
  assert.strictEqual(M.valorDaActividade({ ...d, tipo: 'TEMPO_ACTIVO' }, p, { ...a, duracaoValidadaSeg: 99999 }, { limites: { minutosMaxPorActividade: 100 } }), 100);
  assert.strictEqual(M.criterioAtingido({ tipo: 'TOTAL_ACTIVIDADES', limiar: 3 }, { utilizador: { totalActividades: 3 } }), true);
  assert.strictEqual(M.criterioAtingido({ tipo: 'TOTAL_ACTIVIDADES', limiar: 0 }, { utilizador: { totalActividades: 3 } }), false);
  assert.strictEqual(M.criterioAtingido({ tipo: 'XPTO', limiar: 1 }, { utilizador: {} }), false);
});
