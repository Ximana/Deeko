'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { gerarPercurso, criarUtilizador, criarActividade, preparar, somaDoLivro, livro } = require('./ajudas');
const { REGRAS_OMISSAO, calcularPontos } = require('../pontuacao/regras');
const { MOTIVO_FRAUDE } = require('../pontuacao/fraude');

// 29/10/2026 07:00 UTC = 08:00 em Luanda (o dia da actividade é o de Angola).
const T0 = Date.UTC(2026, 9, 29, 7, 0, 0);
const DIA = 24 * 3600 * 1000;
const M = MOTIVO_FRAUDE;

const estadoDe = (bd, id) => bd.ler(`actividades/${id}`);
const utilizador = (bd, uid = 'ana') => bd.ler(`utilizadores/${uid}`);

/** Verifica as invariantes que valem SEMPRE: saldo = soma do livro = último saldoApos. */
function verificarCoerencia(bd, uid = 'ana') {
  const l = livro(bd, uid);
  const saldo = utilizador(bd, uid).saldoPontos;
  assert.strictEqual(somaDoLivro(bd, uid), saldo, 'saldo guardado != soma do livro');
  if (l.length) assert.strictEqual(l[l.length - 1].saldoApos, saldo, 'último saldoApos != saldo');
  let corrente = 0;
  l.forEach(t => {
    corrente += t.pontos;
    assert.strictEqual(t.saldoApos, corrente, `cadeia de saldos partida em ${t.tipo}`);
  });
}

// ---------------------------------------------------------------- caso normal
test('actividade honesta: valida, paga pelo que o SERVIDOR mediu e ignora a "estimativa" do telemóvel', async () => {
  const { bd, servico } = preparar();
  criarUtilizador(bd, 'ana');
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });

  const r = await servico.processarActividade(a.id);
  assert.strictEqual(r.resultado, 'VALIDA');

  const act = estadoDe(bd, a.id);
  assert.strictEqual(act.estadoValidacao, 'VALIDA');
  assert.deepStrictEqual(act.motivosValidacao, []);
  assert.notStrictEqual(act.pontosGanhos, 9999); // pontosEstimados é só informativo
  const esperado = Math.round(act.distanciaValidadaKm * 20 + 30 * 1 + 5);
  assert.strictEqual(act.pontosGanhos, esperado);
  assert.ok(Math.abs(act.distanciaValidadaKm - a.km) < 0.05);

  const u = utilizador(bd);
  assert.strictEqual(u.saldoPontos, esperado);
  assert.strictEqual(u.totalActividades, 1);
  assert.strictEqual(u.distanciaTotalKm, act.distanciaValidadaKm);
  assert.strictEqual(u.diasConsistentesSeguidos, 1);
  assert.strictEqual(u.ultimoDiaActividade, '2026-10-29');

  const l = livro(bd, 'ana');
  assert.strictEqual(l.length, 1);
  assert.deepStrictEqual([l[0].tipo, l[0].pontos, l[0].descricao, l[0].actividadeId], ['GANHO_ACTIVIDADE', esperado, 'Kibidi matinal', a.id]);
  verificarCoerencia(bd);
});

// ---------------------------------------------------------------- idempotência
test('IDEMPOTÊNCIA: a mesma actividade processada 5 vezes seguidas paga uma só', async () => {
  const { bd, servico } = preparar();
  criarUtilizador(bd, 'ana');
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });
  const resultados = [];
  for (let i = 0; i < 5; i += 1) resultados.push((await servico.processarActividade(a.id)).resultado);
  assert.deepStrictEqual(resultados, ['VALIDA', 'JA_PROCESSADA', 'JA_PROCESSADA', 'JA_PROCESSADA', 'JA_PROCESSADA']);
  assert.strictEqual(livro(bd, 'ana').length, 1);
  assert.strictEqual(utilizador(bd).totalActividades, 1);
  verificarCoerencia(bd);
});

test('IDEMPOTÊNCIA: 5 processamentos AO MESMO TEMPO (trigger + varredura + reenvios) pagam uma só', async () => {
  const { bd, servico } = preparar();
  criarUtilizador(bd, 'ana');
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });
  const rs = await Promise.all(Array.from({ length: 5 }, () => servico.processarActividade(a.id)));
  assert.strictEqual(rs.filter(r => r.resultado === 'VALIDA' && r.creditou).length, 1);
  assert.strictEqual(rs.filter(r => r.resultado === 'JA_PROCESSADA').length, 4);
  assert.ok(bd.estatisticas.repeticoes > 0, 'o teste tem de ter exercitado conflitos de transacção');
  assert.strictEqual(livro(bd, 'ana').length, 1);
  assert.strictEqual(utilizador(bd).totalActividades, 1);
  verificarCoerencia(bd);
});

test('IDEMPOTÊNCIA: reprocessar (admin) uma actividade já paga não paga outra vez', async () => {
  const { bd, servico } = preparar();
  criarUtilizador(bd, 'ana');
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });
  await servico.processarActividade(a.id);
  for (let i = 0; i < 5; i += 1) await servico.processarActividade(a.id, { modo: 'REPROCESSAR' });
  assert.strictEqual(livro(bd, 'ana').length, 1);
  verificarCoerencia(bd);
});

test('defesa em profundidade: se o livro já tiver a entrada, a transacção falha e nada é pago', async () => {
  const { bd, servico } = preparar();
  criarUtilizador(bd, 'ana');
  const a = criarActividade(bd, 'ana', { inicioMs: T0 });
  // Estado corrompido: a actividade diz PENDENTE mas já existe o crédito do ciclo 1.
  bd.escrever(`utilizadores/ana/transaccoes/${a.id}.1.GANHO_ACTIVIDADE`, { tipo: 'GANHO_ACTIVIDADE', pontos: 100, saldoApos: 100 });
  await assert.rejects(servico.processarActividade(a.id), /ALREADY_EXISTS/);
  assert.strictEqual(utilizador(bd).saldoPontos, 0);
  assert.strictEqual(estadoDe(bd, a.id).estadoValidacao, 'PENDENTE');
});

// ---------------------------------------------------------------- anti-fraude
async function processar(opcoes, preparacao = {}) {
  const ctx = preparar(preparacao);
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0, ...opcoes });
  const r = await ctx.servico.processarActividade(a.id);
  return { ...ctx, a, r, act: estadoDe(ctx.bd, a.id), u: utilizador(ctx.bd) };
}

function afirmarSinalizada({ act, u, bd, a }, motivo, { pontosTempo = null } = {}) {
  assert.strictEqual(act.estadoValidacao, 'SINALIZADA');
  assert.ok(act.motivosValidacao.includes(motivo), `esperava ${motivo}, veio ${act.motivosValidacao}`);
  // Sinalizada: não conta para quilómetros, actividades nem sequência.
  assert.strictEqual(u.totalActividades, 0);
  assert.strictEqual(u.distanciaTotalKm ?? 0, 0);
  assert.strictEqual(u.diasConsistentesSeguidos, 0);
  // Só o tempo é pago (e nunca a distância, o bónus fixo ou os bónus).
  const l = livro(bd, 'ana');
  assert.ok(l.every(t => t.tipo === 'GANHO_ACTIVIDADE'));
  if (pontosTempo != null) assert.strictEqual(u.saldoPontos, pontosTempo);
  verificarCoerencia(bd);
  return a;
}

test('FRAUDE velocidade impossível: corrida a 60 km/h é sinalizada e só paga o tempo', async () => {
  const c = await processar({ velocidadeKmH: 60 });
  afirmarSinalizada(c, M.VELOCIDADE_IMPOSSIVEL, { pontosTempo: 30 });
  assert.strictEqual(livro(c.bd, 'ana')[0].descricao, 'Kibidi matinal (só pelo tempo)');
});

test('FRAUDE velocidade impossível ENTRE PONTOS (média plausível, um troço absurdo) também é apanhada', async () => {
  const pontos = gerarPercurso({ inicioMs: T0, duracaoSeg: 1800, velocidadeKmH: 8 });
  // Um troço de 60 segundos percorrido a ~90 km/h (a pé!), e depois pára: a média continua baixa.
  for (let i = 100; i < 112; i += 1) pontos[i] = { ...pontos[i], latitude: pontos[i].latitude + (i - 99) * 0.0013 };
  for (let i = 112; i < pontos.length; i += 1) pontos[i] = { ...pontos[i], latitude: pontos[i].latitude + 12 * 0.0013 };
  const c = await processar({ pontos });
  assert.strictEqual(c.act.estadoValidacao, 'SINALIZADA');
  assert.ok(c.act.motivosValidacao.includes(M.VELOCIDADE_IMPOSSIVEL));
});

test('FRAUDE teletransporte: salto de 5 km em 5 segundos', async () => {
  const pontos = gerarPercurso({ inicioMs: T0, duracaoSeg: 1800, velocidadeKmH: 10 });
  for (let i = 100; i < pontos.length; i += 1) pontos[i] = { ...pontos[i], latitude: pontos[i].latitude + 0.045 };
  const c = await processar({ pontos });
  afirmarSinalizada(c, M.TELETRANSPORTE);
});

test('FRAUDE fake GPS: pontos simulados reportados pelo telemóvel', async () => {
  const c = await processar({ declarado: { contadoresGps: { recebidos: 361, ficticios: 3 } } });
  afirmarSinalizada(c, M.FAKE_GPS);
});

test('FRAUDE GPS inconsistente: mais de metade dos pontos recebidos foi rejeitada', async () => {
  const c = await processar({ declarado: { contadoresGps: { recebidos: 2000, ficticios: 0 } } });
  afirmarSinalizada(c, M.GPS_INCONSISTENTE);
});

test('FRAUDE ficheiro manipulado: distância declarada maior do que o percurso', async () => {
  const c = await processar({ declarado: { distanciaKm: 12 } });
  afirmarSinalizada(c, M.MANIPULACAO_FICHEIRO);
  // E o que se paga/conta é o que o servidor mediu, nunca os 12 km declarados.
  assert.ok(c.act.distanciaValidadaKm < 6);
});

test('FRAUDE ficheiro manipulado: distância declarada sem percurso que a sustente', async () => {
  const c = await processar({ semSegmentos: true });
  afirmarSinalizada(c, M.MANIPULACAO_FICHEIRO);
  assert.strictEqual(c.act.distanciaValidadaKm, 0);
});

test('FRAUDE ficheiro manipulado: segmento incoerente (qtd não bate com os dados)', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  ctx.bd.escrever(`actividades/${a.id}/segmentos/000`, { ...ctx.bd.ler(`actividades/${a.id}/segmentos/000`), qtd: 400 });
  await ctx.servico.processarActividade(a.id);
  assert.ok(estadoDe(ctx.bd, a.id).motivosValidacao.includes(M.MANIPULACAO_FICHEIRO));
});

test('FRAUDE ficheiro manipulado: percurso com instantes fora da actividade (reaproveitado de outro dia)', async () => {
  const antigo = gerarPercurso({ inicioMs: T0 - 5 * DIA, duracaoSeg: 1800, velocidadeKmH: 10 });
  const c = await processar({ pontos: antigo, declarado: { inicio: new Date(T0), fim: new Date(T0 + 1800000) } });
  afirmarSinalizada(c, M.MANIPULACAO_FICHEIRO);
});

test('FRAUDE ficheiro manipulado: duração declarada maior do que o tempo entre início e fim', async () => {
  const c = await processar({ declarado: { duracaoSeg: 3 * 3600, duracaoMin: 180 } });
  assert.strictEqual(c.act.estadoValidacao, 'SINALIZADA');
  assert.ok(c.act.motivosValidacao.includes(M.MANIPULACAO_FICHEIRO));
  assert.strictEqual(c.act.duracaoValidadaSeg, 1800); // só se aceita o que cabe entre início e fim
});

test('FRAUDE ficheiro manipulado: instantes por ordem inversa', async () => {
  const pontos = gerarPercurso({ inicioMs: T0, duracaoSeg: 1800, velocidadeKmH: 10 });
  [pontos[50], pontos[51]] = [pontos[51], pontos[50]];
  const c = await processar({ pontos });
  assert.ok(c.act.motivosValidacao.includes(M.MANIPULACAO_FICHEIRO));
});

test('FRAUDE duplicada: o mesmo registo reenviado minutos depois', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a1 = criarActividade(ctx.bd, 'ana', { sufixo: 'a1', inicioMs: T0, criadoMs: T0 + 1900000 });
  const a2 = criarActividade(ctx.bd, 'ana', { sufixo: 'a2', inicioMs: T0 + 5 * 60000, criadoMs: T0 + 2500000 });
  await ctx.servico.processarActividade(a1.id);
  await ctx.servico.processarActividade(a2.id);
  assert.strictEqual(estadoDe(ctx.bd, a1.id).estadoValidacao, 'VALIDA');
  const segunda = estadoDe(ctx.bd, a2.id);
  assert.strictEqual(segunda.estadoValidacao, 'SINALIZADA');
  assert.ok(segunda.motivosValidacao.includes(M.ACTIVIDADE_DUPLICADA));
  assert.strictEqual(utilizador(ctx.bd).totalActividades, 1);
  verificarCoerencia(ctx.bd);
});

test('FRAUDE duplicada: "quem chega primeiro paga primeiro", seja qual for a ordem de processamento', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a1 = criarActividade(ctx.bd, 'ana', { sufixo: 'a1', inicioMs: T0, criadoMs: T0 + 1900000 });
  const a2 = criarActividade(ctx.bd, 'ana', { sufixo: 'a2', inicioMs: T0, criadoMs: T0 + 2500000 });
  // Processa a SEGUNDA a chegar primeiro: continua a ser a segunda que é sinalizada.
  await ctx.servico.processarActividade(a2.id);
  await ctx.servico.processarActividade(a1.id);
  assert.strictEqual(estadoDe(ctx.bd, a1.id).estadoValidacao, 'VALIDA');
  assert.strictEqual(estadoDe(ctx.bd, a2.id).estadoValidacao, 'SINALIZADA');
});

test('FRAUDE sobreposição: duas actividades diferentes ao mesmo tempo', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a1 = criarActividade(ctx.bd, 'ana', { sufixo: 'a1', inicioMs: T0, criadoMs: T0 + 1900000 });
  const a2 = criarActividade(ctx.bd, 'ana', { sufixo: 'a2', tipo: 'CICLISMO', velocidadeKmH: 25, inicioMs: T0 + 10 * 60000, criadoMs: T0 + 2500000, semente: 3 });
  await ctx.servico.processarActividade(a1.id);
  await ctx.servico.processarActividade(a2.id);
  assert.ok(estadoDe(ctx.bd, a2.id).motivosValidacao.includes(M.SOBREPOSICAO_TEMPORAL));
});

test('duas actividades seguidas (acabar uma e começar a outra) NÃO são sobreposição', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a1 = criarActividade(ctx.bd, 'ana', { sufixo: 'a1', inicioMs: T0, criadoMs: T0 + 1900000 });
  const a2 = criarActividade(ctx.bd, 'ana', { sufixo: 'a2', inicioMs: T0 + 1800000 + 20000, velocidadeKmH: 7, semente: 9, criadoMs: T0 + 4000000 });
  await ctx.servico.processarActividade(a1.id);
  await ctx.servico.processarActividade(a2.id);
  assert.strictEqual(estadoDe(ctx.bd, a2.id).estadoValidacao, 'VALIDA');
  assert.strictEqual(utilizador(ctx.bd).totalActividades, 2);
});

test('uma actividade eliminada não faz sinalizar a nova (refazer uma actividade gravada por engano)', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a1 = criarActividade(ctx.bd, 'ana', { sufixo: 'a1', inicioMs: T0, criadoMs: T0 + 1900000 });
  await ctx.servico.processarActividade(a1.id);
  ctx.bd.escrever(`actividades/${a1.id}`, { ...estadoDe(ctx.bd, a1.id), eliminada: true });
  await ctx.servico.estornarActividade(a1.id);
  const a2 = criarActividade(ctx.bd, 'ana', { sufixo: 'a2', inicioMs: T0, criadoMs: T0 + 2500000 });
  await ctx.servico.processarActividade(a2.id);
  assert.strictEqual(estadoDe(ctx.bd, a2.id).estadoValidacao, 'VALIDA');
  assert.strictEqual(utilizador(ctx.bd).totalActividades, 1); // o saldo líquido é o de UMA actividade
  verificarCoerencia(ctx.bd);
});

test('padrão anormal SOZINHO não sinaliza (sinal fraco: ritmo muito constante, ex. passadeira)', async () => {
  const pontos = gerarPercurso({ inicioMs: T0, duracaoSeg: 3600, velocidadeKmH: 10, variacao: 0, ruidoLon: 0 });
  const c = await processar({ pontos, duracaoSeg: 3600 });
  assert.strictEqual(c.act.estadoValidacao, 'VALIDA');
  assert.ok(c.act.motivosValidacao.includes(M.PADRAO_ANORMAL));
});

// ------------------------------------------------------------- limites anti-abuso
test('tecto por actividade: deixar uma actividade 48 h a gravar não rende 2880 pontos', async () => {
  const pontos = gerarPercurso({ inicioMs: T0, duracaoSeg: 3600, velocidadeKmH: 0.3, variacao: 0, ruidoLon: 0 });
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  // Estica o tempo: 48 h, sem se mexer (só 2 pontos no início).
  const a = criarActividade(ctx.bd, 'ana', {
    inicioMs: T0, duracaoSeg: 48 * 3600, pontos: [pontos[0], { ...pontos[0], timestamp: T0 + 5000 }],
    declarado: { distanciaKm: 0 },
  });
  await ctx.servico.processarActividade(a.id);
  const act = estadoDe(ctx.bd, a.id);
  assert.ok(act.pontosGanhos <= REGRAS_OMISSAO.limites.minutosMaxPorActividade * REGRAS_OMISSAO.pontosPorMinuto + REGRAS_OMISSAO.pontosPorActividadeConcluida);
});

test('tecto diário: o excedente não é pago e o livro continua a bater certo', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  ctx.bd.escrever('configuracao/regrasPontuacao', { limites: { pontosMaxPorDia: 200 } });
  let t = T0;
  const ids = [];
  for (let i = 0; i < 4; i += 1) {
    const a = criarActividade(ctx.bd, 'ana', { sufixo: `d${i}`, inicioMs: t, semente: 20 + i, criadoMs: t + 2000000 });
    ids.push(a.id);
    t += 2 * 3600 * 1000;
  }
  for (const id of ids) await ctx.servico.processarActividade(id);
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, 200);
  const pagos = ids.map(id => estadoDe(ctx.bd, id).pontosGanhos);
  assert.strictEqual(pagos.reduce((a, b) => a + b, 0), 200);
  assert.ok(pagos[pagos.length - 1] === 0);
  // Mas a actividade conta (válida): quilómetros e nº de actividades não ficam de fora.
  assert.strictEqual(utilizador(ctx.bd).totalActividades, 4);
  verificarCoerencia(ctx.bd);
});

// ------------------------------------------------------------- regras em configuração
test('regras vêm de configuracao/regrasPontuacao; valores inválidos caem no valor por omissão', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  ctx.bd.escrever('configuracao/regrasPontuacao', { versao: 7, pontosPorKm: { CORRIDA: 40, CICLISMO: -5 }, pontosPorMinuto: 'muitos' });
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  await ctx.servico.processarActividade(a.id);
  const act = estadoDe(ctx.bd, a.id);
  assert.strictEqual(act.versaoRegras, 7);
  assert.strictEqual(act.pontosGanhos, Math.round(act.distanciaValidadaKm * 40 + 30 + 5)); // 40/km configurado; 1/min por omissão
  assert.ok(ctx.avisos.some(x => x.includes('pontosPorMinuto')));
  assert.strictEqual(livro(ctx.bd, 'ana')[0].versaoRegras, 7);
});

test('sinalizadas.pagaTempo=false: uma actividade sinalizada não rende nada', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  ctx.bd.escrever('configuracao/regrasPontuacao', { sinalizadas: { pagaTempo: false } });
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0, declarado: { contadoresGps: { recebidos: 361, ficticios: 5 } } });
  await ctx.servico.processarActividade(a.id);
  assert.strictEqual(estadoDe(ctx.bd, a.id).estadoValidacao, 'SINALIZADA');
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, 0);
  assert.strictEqual(livro(ctx.bd, 'ana').length, 0);
});

test('actividade patrocinada: o bónus só existe se o SERVIDOR a reconhecer como tal', async () => {
  const sem = await processar({ declarado: { patrocinada: true } }); // o que o telemóvel afirma não conta
  assert.ok(!livro(sem.bd, 'ana').some(t => t.tipo === 'BONUS_ACTIVIDADE_PATROCINADA'));
  const com = await processar({}, { patrocinada: true });
  const bonus = livro(com.bd, 'ana').find(t => t.tipo === 'BONUS_ACTIVIDADE_PATROCINADA');
  assert.ok(bonus && bonus.pontos > 0);
  verificarCoerencia(com.bd);
});

// ------------------------------------------------------------- sequência e bónus
test('sequência: 3 dias seguidos pagam o bónus de consistência, só uma vez por dia', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const ids = [];
  for (let d = 0; d < 3; d += 1) {
    const a = criarActividade(ctx.bd, 'ana', { sufixo: `s${d}`, inicioMs: T0 + d * DIA, semente: 40 + d, criadoMs: T0 + d * DIA + 2000000 });
    ids.push(a.id);
  }
  const extra = criarActividade(ctx.bd, 'ana', { sufixo: 'extra', inicioMs: T0 + 2 * DIA + 3 * 3600000, semente: 50, criadoMs: T0 + 2 * DIA + 6 * 3600000 });
  for (const id of [...ids, extra.id]) await ctx.servico.processarActividade(id);

  const bonus = livro(ctx.bd, 'ana').filter(t => t.tipo === 'BONUS_STREAK');
  assert.strictEqual(bonus.length, 1); // dia 3 (1.ª do dia); a 2.ª actividade do dia 3 não repete
  assert.strictEqual(bonus[0].pontos, 15);
  assert.strictEqual(bonus[0].descricao, 'Bónus de 3 dias seguidos');
  assert.strictEqual(utilizador(ctx.bd).diasConsistentesSeguidos, 3);
  assert.strictEqual(utilizador(ctx.bd).totalActividades, 4);
  verificarCoerencia(ctx.bd);
});

test('sequência: actividades que chegam fora de ordem (offline) dão a mesma sequência', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const dias = [2, 0, 1].map(d => criarActividade(ctx.bd, 'ana', { sufixo: `o${d}`, inicioMs: T0 + d * DIA, semente: 60 + d, criadoMs: T0 + 5 * DIA + d * 1000 }));
  for (const a of dias) await ctx.servico.processarActividade(a.id);
  assert.strictEqual(utilizador(ctx.bd).diasConsistentesSeguidos, 3);
  assert.strictEqual(utilizador(ctx.bd).ultimoDiaActividade, '2026-10-31');
  verificarCoerencia(ctx.bd);
});

test('sequência: um dia em branco quebra-a', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  for (const d of [0, 1, 3]) {
    const a = criarActividade(ctx.bd, 'ana', { sufixo: `q${d}`, inicioMs: T0 + d * DIA, semente: 70 + d, criadoMs: T0 + d * DIA + 2000000 });
    await ctx.servico.processarActividade(a.id);
  }
  assert.strictEqual(utilizador(ctx.bd).diasConsistentesSeguidos, 1);
});

// ------------------------------------------------------------- níveis por quilómetros
test('NÍVEL por quilómetros: gastar pontos baixa o saldo mas NUNCA os quilómetros', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  await ctx.servico.processarActividade(a.id);
  const antes = utilizador(ctx.bd);

  const r = await ctx.servico.registarMovimento({ uid: 'ana', tipo: 'GASTO_RECOMPENSA', pontos: -100, idUnico: 'resg1', descricao: 'Barra proteica' });
  assert.strictEqual(r.resultado, 'REGISTADO');
  const depois = utilizador(ctx.bd);
  assert.strictEqual(depois.saldoPontos, antes.saldoPontos - 100);
  assert.strictEqual(depois.distanciaTotalKm, antes.distanciaTotalKm);
  assert.strictEqual(depois.totalActividades, antes.totalActividades);
  verificarCoerencia(ctx.bd);
});

test('quilómetros acumulam só actividades VÁLIDAS e pela medição do servidor', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const boa = criarActividade(ctx.bd, 'ana', { sufixo: 'b', inicioMs: T0, criadoMs: T0 + 2000000 });
  const fraude = criarActividade(ctx.bd, 'ana', { sufixo: 'f', inicioMs: T0 + 3 * 3600000, velocidadeKmH: 70, criadoMs: T0 + 5 * 3600000 });
  await ctx.servico.processarActividade(boa.id);
  await ctx.servico.processarActividade(fraude.id);
  assert.strictEqual(utilizador(ctx.bd).distanciaTotalKm, estadoDe(ctx.bd, boa.id).distanciaValidadaKm);
});

// ------------------------------------------------------------- estorno / eliminar
test('eliminar: estorna pontos, quilómetros, contadores e sequência; apaga o percurso; é idempotente', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  await ctx.servico.processarActividade(a.id);
  ctx.bd.escrever(`actividades/${a.id}`, { ...estadoDe(ctx.bd, a.id), eliminada: true }); // o cliente marca

  const r1 = await ctx.servico.estornarActividade(a.id);
  assert.strictEqual(r1.resultado, 'ESTORNADA');
  const u = utilizador(ctx.bd);
  assert.deepStrictEqual(
    [u.saldoPontos, u.totalActividades, u.distanciaTotalKm, u.diasConsistentesSeguidos, u.ultimoDiaActividade],
    [0, 0, 0, 0, null],
  );
  const l = livro(ctx.bd, 'ana');
  assert.deepStrictEqual(l.map(t => t.tipo), ['GANHO_ACTIVIDADE', 'ESTORNO']); // o livro só cresce
  assert.strictEqual(l[1].pontos, -l[0].pontos);
  assert.strictEqual(ctx.bd.listar(`actividades/${a.id}/segmentos`).length, 0);
  assert.ok(ctx.bd.ler(`actividades/${a.id}`)); // lápide: impede recriar a mesma actividade
  assert.strictEqual(ctx.bd.listar('utilizadores/ana/diasActivos').length, 0);

  for (let i = 0; i < 4; i += 1) assert.strictEqual((await ctx.servico.estornarActividade(a.id)).resultado, 'SEM_CREDITO');
  assert.strictEqual(livro(ctx.bd, 'ana').length, 2);
  verificarCoerencia(ctx.bd);
});

test('eliminar ao mesmo tempo que se processa: no fim não sobra crédito nenhum', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  const proc = ctx.servico.processarActividade(a.id);
  ctx.bd.escrever(`actividades/${a.id}`, { ...estadoDe(ctx.bd, a.id), eliminada: true });
  await proc;
  await ctx.servico.estornarActividade(a.id);
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, 0);
  assert.strictEqual(utilizador(ctx.bd).totalActividades, 0);
  verificarCoerencia(ctx.bd);
});

test('uma actividade eliminada ainda PENDENTE nunca chega a pagar', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0, declarado: { eliminada: true } });
  assert.strictEqual((await ctx.servico.processarActividade(a.id)).resultado, 'ELIMINADA');
  assert.strictEqual(livro(ctx.bd, 'ana').length, 0);
});

// ------------------------------------------------------------- reprocessamento (recurso)
test('RECURSO: sinalizada -> administrador aprova -> paga como válida; depois rejeita -> estorna', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0, declarado: { contadoresGps: { recebidos: 361, ficticios: 2 } } });
  await ctx.servico.processarActividade(a.id);
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, 30); // só o tempo
  assert.strictEqual(utilizador(ctx.bd).totalActividades, 0);

  const rev = { por: 'admin1', decisao: 'APROVAR', nota: 'Telemóvel com o mock desligado - confirmado em vídeo' };
  const ap = await ctx.servico.processarActividade(a.id, { modo: 'APROVAR', revisao: rev });
  assert.strictEqual(ap.resultado, 'VALIDA');
  const act = estadoDe(ctx.bd, a.id);
  assert.strictEqual(act.estadoValidacao, 'VALIDA');
  assert.deepStrictEqual(act.motivosOriginais, [M.FAKE_GPS]);
  assert.strictEqual(act.revisaoAdmin.por, 'admin1');
  let u = utilizador(ctx.bd);
  assert.strictEqual(u.totalActividades, 1);
  assert.ok(u.distanciaTotalKm > 4);
  assert.strictEqual(u.saldoPontos, act.pontosGanhos); // o crédito "só tempo" foi estornado e substituído
  assert.deepStrictEqual(livro(ctx.bd, 'ana').map(t => t.tipo), ['GANHO_ACTIVIDADE', 'ESTORNO', 'GANHO_ACTIVIDADE']);
  verificarCoerencia(ctx.bd);

  // Aprovar outra vez não paga outra vez.
  await ctx.servico.processarActividade(a.id, { modo: 'APROVAR', revisao: rev });
  assert.strictEqual(livro(ctx.bd, 'ana').length, 3);

  const rj = await ctx.servico.processarActividade(a.id, { modo: 'REJEITAR', revisao: { por: 'admin2', decisao: 'REJEITAR', nota: 'Vídeo não confirma' } });
  assert.strictEqual(rj.resultado, 'SINALIZADA');
  u = utilizador(ctx.bd);
  assert.strictEqual(u.totalActividades, 0);
  assert.strictEqual(u.distanciaTotalKm, 0);
  assert.strictEqual(u.saldoPontos, 30); // volta a só o tempo
  verificarCoerencia(ctx.bd);
});

test('reprocessar com o mesmo resultado não mexe nos pontos (as regras mudadas não são retroactivas)', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  await ctx.servico.processarActividade(a.id);
  const antes = utilizador(ctx.bd).saldoPontos;
  ctx.bd.escrever('configuracao/regrasPontuacao', { versao: 2, pontosPorKm: { CORRIDA: 100 } });
  await ctx.servico.processarActividade(a.id, { modo: 'REPROCESSAR' });
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, antes);
});

// ------------------------------------------------------------- contas e outras fases
test('conta apagada: a actividade não ressuscita o utilizador nem paga', async () => {
  const ctx = preparar();
  const a = criarActividade(ctx.bd, 'fantasma', { inicioMs: T0 });
  assert.strictEqual((await ctx.servico.processarActividade(a.id)).resultado, 'SEM_UTILIZADOR');
  assert.strictEqual(ctx.bd.ler('utilizadores/fantasma'), undefined);
  assert.strictEqual(ctx.bd.listar('utilizadores/fantasma/transaccoes').length, 0);
});

test('actividade inexistente ou com dono incoerente: ignorada', async () => {
  const ctx = preparar();
  assert.strictEqual((await ctx.servico.processarActividade('ana-nao-existe')).resultado, 'INEXISTENTE');
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0, declarado: { utilizadorId: 'bruno' } });
  assert.strictEqual((await ctx.servico.processarActividade(a.id)).resultado, 'INVALIDA');
  assert.strictEqual(livro(ctx.bd, 'ana').length, 0);
});

test('registarMovimento: idempotente, valida sinais e não deixa o saldo ficar negativo num gasto', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const bonus = { uid: 'ana', tipo: 'BONUS_META_DESAFIO', pontos: 50, idUnico: 'des1', descricao: 'Desafio concluído' };
  assert.strictEqual((await ctx.servico.registarMovimento(bonus)).resultado, 'REGISTADO');
  for (let i = 0; i < 4; i += 1) assert.strictEqual((await ctx.servico.registarMovimento(bonus)).resultado, 'JA_REGISTADO');
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, 50);
  assert.strictEqual(utilizador(ctx.bd).desafiosConcluidos, 1);

  assert.strictEqual((await ctx.servico.registarMovimento({ uid: 'ana', tipo: 'GASTO_RECOMPENSA', pontos: -80, idUnico: 'r1' })).resultado, 'SALDO_INSUFICIENTE');
  assert.strictEqual((await ctx.servico.registarMovimento({ uid: 'ana', tipo: 'GASTO_RECOMPENSA', pontos: -30, idUnico: 'r2' })).resultado, 'REGISTADO');
  await assert.rejects(ctx.servico.registarMovimento({ uid: 'ana', tipo: 'GASTO_RECOMPENSA', pontos: 30, idUnico: 'r3' }), /só pode ser negativo/);
  await assert.rejects(ctx.servico.registarMovimento({ uid: 'ana', tipo: 'GANHO_ACTIVIDADE', pontos: 30, idUnico: 'r4' }), /não permitido/);
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, 20);
  verificarCoerencia(ctx.bd);
});

test('auditarSaldo: confirma o saldo, detecta divergências e corrige pelo livro', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  await ctx.servico.processarActividade(a.id);
  assert.strictEqual((await ctx.servico.auditarSaldo('ana')).resultado, 'COERENTE');

  ctx.bd.escrever('utilizadores/ana', { ...utilizador(ctx.bd), saldoPontos: 99999 }); // adulterado
  const r = await ctx.servico.auditarSaldo('ana');
  assert.strictEqual(r.resultado, 'INCOERENTE');
  assert.strictEqual(r.saldoGuardado, 99999);
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, 99999); // só relata
  const fix = await ctx.servico.auditarSaldo('ana', { corrigir: true });
  assert.strictEqual(fix.corrigido, true);
  assert.strictEqual((await ctx.servico.auditarSaldo('ana')).resultado, 'COERENTE');
});

test('varredura: processa as PENDENTES com mais de 2 min e deixa as recentes em paz', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const velha = criarActividade(ctx.bd, 'ana', { sufixo: 'v', inicioMs: T0, criadoMs: ctx.agora() - 10 * 60000 });
  const nova = criarActividade(ctx.bd, 'ana', { sufixo: 'n', inicioMs: T0 + 3 * 3600000, semente: 5, criadoMs: ctx.agora() - 30000 });
  const resumo = await ctx.servico.varrerPendentes();
  assert.deepStrictEqual(resumo, { encontradas: 1, processadas: 1, falhas: 0 });
  assert.strictEqual(estadoDe(ctx.bd, velha.id).estadoValidacao, 'VALIDA');
  assert.strictEqual(estadoDe(ctx.bd, nova.id).estadoValidacao, 'PENDENTE');
});

test('apagarDadosDoUtilizador: leva o livro e os dias', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  await ctx.servico.processarActividade(a.id);
  const r = await ctx.servico.apagarDadosDoUtilizador('ana');
  assert.ok(r.apagados >= 2);
  assert.strictEqual(ctx.bd.listar('utilizadores/ana/transaccoes').length, 0);
  assert.strictEqual(ctx.bd.listar('utilizadores/ana/diasActivos').length, 0);
});

test('utilizadores diferentes não se misturam (livros, dias e sobreposição são por conta)', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  criarUtilizador(ctx.bd, 'bruno');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0 });
  const b = criarActividade(ctx.bd, 'bruno', { inicioMs: T0 }); // mesmo instante, outra pessoa
  await Promise.all([ctx.servico.processarActividade(a.id), ctx.servico.processarActividade(b.id)]);
  assert.strictEqual(estadoDe(ctx.bd, b.id).estadoValidacao, 'VALIDA');
  verificarCoerencia(ctx.bd, 'ana');
  verificarCoerencia(ctx.bd, 'bruno');
});

test('o cálculo é o mesmo que a app usa para estimar (calcularPontos com as regras por omissão)', () => {
  const r = calcularPontos({ tipo: 'CICLISMO', distanciaKm: 20, duracaoMin: 60, regras: REGRAS_OMISSAO });
  assert.strictEqual(r.total, 20 * 10 + 60 + 5);
});

test('histórico MIGRADO do telemóvel: fica validado com 0 pontos e não soma quilómetros', async () => {
  const ctx = preparar();
  criarUtilizador(ctx.bd, 'ana');
  const a = criarActividade(ctx.bd, 'ana', { inicioMs: T0, declarado: { origem: 'MIGRADA', percursoReduzido: true } });
  assert.strictEqual((await ctx.servico.processarActividade(a.id)).resultado, 'MIGRADA_SEM_PONTOS');
  const act = estadoDe(ctx.bd, a.id);
  assert.deepStrictEqual([act.estadoValidacao, act.pontosGanhos, act.semPontos], ['VALIDA', 0, 'MIGRADA']);
  assert.strictEqual(utilizador(ctx.bd).saldoPontos, 0);
  assert.strictEqual(utilizador(ctx.bd).distanciaTotalKm ?? 0, 0);
  assert.strictEqual(livro(ctx.bd, 'ana').length, 0);
  assert.strictEqual((await ctx.servico.processarActividade(a.id)).resultado, 'JA_PROCESSADA');
  // Eliminá-la depois não estorna nada (nada foi pago).
  assert.strictEqual((await ctx.servico.estornarActividade(a.id)).resultado, 'SEM_CREDITO');
});
