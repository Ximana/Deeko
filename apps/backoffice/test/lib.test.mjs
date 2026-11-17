import test from 'node:test';
import assert from 'node:assert';
import { deInputData, paraInputData, valorCurto } from '../src/lib/formatos.js';
import { desafioParaDados, desafioParaForm, desafioVazio, parceiroParaDados, parceiroParaForm, planoParaDados, planoParaForm, recompensaParaDados, recompensaParaForm, situacaoPeriodo } from '../src/lib/entidades.js';
import { GRUPOS_REGRAS, REGRAS_OMISSAO, diferencas, estimar, nomeCaminho, pôr, regrasDoDocumento, validarRegras } from '../src/lib/regras.js';
import { podeVer, seccoesDe, seccaoDaRota, temAlgumPapel } from '../src/lib/permissoes.js';
import { traduzirErro } from '../src/lib/erros.js';

test('datas: o input é hora de Luanda (UTC+1) e faz ida e volta sem deslocar', () => {
  assert.strictEqual(deInputData('2026-11-01T08:00'), '2026-11-01T07:00:00.000Z');
  assert.strictEqual(paraInputData('2026-11-01T07:00:00.000Z'), '2026-11-01T08:00');
  assert.strictEqual(paraInputData(deInputData('2026-12-31T23:30')), '2026-12-31T23:30');
  assert.strictEqual(deInputData(''), null);
  assert.strictEqual(paraInputData(null), '');
  assert.strictEqual(paraInputData({ toDate: () => new Date('2026-11-01T07:00:00Z') }), '2026-11-01T08:00'); // Timestamp
});

test('desafio: documento -> formulário -> dados mantém tudo, e vazios viram null', () => {
  const doc = { titulo: 'X', tipo: 'DISTANCIA', ambito: 'INDIVIDUAL', meta: 30, tiposActividade: ['CORRIDA'], inicio: '2026-11-01T07:00:00.000Z', fim: '2026-11-30T07:00:00.000Z', pontosBonus: null, estado: 'ACTIVO' };
  const dados = desafioParaDados(desafioParaForm(doc));
  assert.strictEqual(dados.meta, 30);
  assert.strictEqual(dados.pontosBonus, null);
  assert.strictEqual(dados.inicio, doc.inicio);
  assert.deepStrictEqual(dados.tiposActividade, ['CORRIDA']);
  assert.strictEqual(desafioParaDados(desafioVazio()).meta, null);
});

test('parceiro, recompensa e plano: ida e volta', () => {
  const p = { nome: 'FitStore', categoria: 'DESPORTO', descricao: 'd', logoUrl: null, logo: { cor: '#E63946', icone: 'dumbbell' }, estado: 'ACTIVO' };
  assert.deepStrictEqual(parceiroParaDados(parceiroParaForm(p)), { nome: 'FitStore', categoria: 'DESPORTO', descricao: 'd', logoUrl: null, logo: { cor: '#E63946', icone: 'dumbbell' }, estado: 'ACTIVO', patrocinio: { activo: false, inicio: null, fim: null, tiposActividade: null } }); // Fase 10: sem patrocínio por omissão
  const r = { titulo: 'T', descricao: null, condicoes: null, pontosNecessarios: 300, categoria: 'DESCONTOS', parceiroId: 'p1', stock: null, validaAte: null, estado: 'ACTIVO' };
  const rd = recompensaParaDados(recompensaParaForm(r));
  assert.strictEqual(rd.stock, null);
  assert.strictEqual(rd.validaAte, null);
  assert.strictEqual(rd.pontosNecessarios, 300);
  const pl = { id: 'mensal', nome: 'Mensal', duracaoDias: 30, preco: 1500, ordem: 1, destaque: false, estado: 'ACTIVO' };
  // Campos de personalização novos: sem valor saem vazios (null / lista vazia).
  assert.deepStrictEqual(planoParaDados(planoParaForm(pl)), { ...pl, descricao: null, etiqueta: null, precoOriginal: null, beneficios: [] });
  const personalizado = { ...pl, descricao: 'Melhor preço', etiqueta: 'Mais popular', precoOriginal: 2000, beneficios: ['Sem anúncios', 'Estatísticas'] };
  assert.deepStrictEqual(planoParaDados(planoParaForm(personalizado)), personalizado);
});

test('situação do período: só para activos', () => {
  const agora = Date.parse('2026-11-10T00:00:00Z');
  assert.strictEqual(situacaoPeriodo({ estado: 'RASCUNHO', fim: '2026-12-01T00:00:00Z' }, agora), null);
  assert.strictEqual(situacaoPeriodo({ estado: 'ACTIVO', inicio: '2026-11-01T00:00:00Z', fim: '2026-12-01T00:00:00Z' }, agora).tom, 'ok');
  assert.strictEqual(situacaoPeriodo({ estado: 'ACTIVO', inicio: '2026-11-01T00:00:00Z', fim: '2026-11-05T00:00:00Z' }, agora).tom, 'aviso');
  assert.strictEqual(situacaoPeriodo({ estado: 'ACTIVO', inicio: '2026-11-20T00:00:00Z', fim: '2026-12-05T00:00:00Z' }, agora).tom, 'info');
});

test('regras: o documento vazio dá os valores por omissão e os valores guardados mandam', () => {
  const vazias = regrasDoDocumento(null);
  assert.strictEqual(vazias.versao, undefined);
  assert.strictEqual(vazias.pontosPorKm.CORRIDA, 20);
  const guardadas = regrasDoDocumento({ versao: 4, pontosPorKm: { CORRIDA: 25, CICLISMO: 10, CAMINHADA: 20 }, limites: { pontosMaxPorDia: 5000 }, lixo: 1 });
  assert.strictEqual(guardadas.pontosPorKm.CORRIDA, 25);
  assert.strictEqual(guardadas.limites.pontosMaxPorDia, 5000);
  assert.strictEqual(guardadas.limites.minutosMaxPorActividade, 300);
  assert.strictEqual(guardadas.lixo, undefined);
});

test('regras: validação no cliente (mesmos limites do servidor) e diferenças', () => {
  const ok = regrasDoDocumento(null);
  assert.deepStrictEqual(validarRegras(ok), {});
  const mau = pôr(pôr(ok, ['pontosPorMinuto'], -1), ['limites', 'pontosMaxPorActividade'], 9000);
  const e = validarRegras(mau);
  assert.ok(e.pontosPorMinuto);
  assert.ok(e['limites.pontosMaxPorActividade']);
  assert.ok(validarRegras(pôr(ok, ['pontosPorConsistencia', 'diasSeguidosMinimo'], 2.5))['pontosPorConsistencia.diasSeguidosMinimo']);
  assert.ok(validarRegras(pôr(ok, ['pontosPorMinuto'], null)).pontosPorMinuto);
  const d = diferencas(ok, pôr(ok, ['pontosPorKm', 'CORRIDA'], 25));
  assert.strictEqual(d.length, 1);
  assert.deepStrictEqual([d[0].de, d[0].para], [20, 25]);
  assert.strictEqual(diferencas(ok, structuredClone(ok)).length, 0);
  // os campos do formulário cobrem todas as chaves editáveis do servidor
  const nomes = GRUPOS_REGRAS.flatMap(g => g.campos.map(c => nomeCaminho(c.caminho)));
  assert.strictEqual(new Set(nomes).size, nomes.length);
  assert.ok(nomes.includes('limites.pontosMaxPorDia'));
});

test('regras: estimativa ilustrativa', () => {
  assert.strictEqual(estimar(REGRAS_OMISSAO, 'CORRIDA', 5, 30), 5 * 20 + 30 + 5);
  assert.strictEqual(estimar(REGRAS_OMISSAO, 'NATACAO', 1, 0), 15 + 5);
});

test('permissões do menu espelham as do servidor', () => {
  const admin = { admin: true };
  assert.strictEqual(seccoesDe(admin).length, 24); // Fase 10: + Balcão e Resgates · Fase 11: + Pagamentos · Fase 12: + Subscrições e Publicidade · Fase 13: + Eventos pagos · Fase 14: + Convites e Pesquisa
  assert.deepStrictEqual(seccoesDe({ moderador: true }).map(s => s.id), ['painel', 'convites', 'sinalizadas', 'moderacao', 'matangas', 'eventos', 'utilizadores']);
  assert.deepStrictEqual(seccoesDe({ parceiros: true }).map(s => s.id), ['painel', 'parceiros', 'recompensas', 'balcao', 'resgates']);
  assert.strictEqual(temAlgumPapel({ admin: false }), false);
  assert.strictEqual(temAlgumPapel({}), false);
  assert.strictEqual(podeVer({ parceiros: true }, seccaoDaRota('/desafios/')), false);
  assert.strictEqual(seccaoDaRota('/regras').id, 'regras');
  assert.strictEqual(seccaoDaRota('/').id, 'painel');
});

test('erros da API: mensagens de validação do servidor passam; o resto é traduzido', () => {
  assert.strictEqual(traduzirErro({ code: 'functions/invalid-argument', message: 'meta: tem de ser um número.' }).message, 'meta: tem de ser um número.');
  assert.match(traduzirErro({ code: 'functions/permission-denied', message: 'x' }).message, /permissão/);
  assert.match(traduzirErro({ code: 'functions/internal', message: 'INTERNAL' }).message, /servidor/);
  assert.strictEqual(traduzirErro({ code: 'functions/not-found', message: 'x' }).codigo, 'not-found');
});

test('valorCurto', () => {
  assert.strictEqual(valorCurto(null), '—');
  assert.strictEqual(valorCurto(30), '30');
  assert.strictEqual(valorCurto({ CORRIDA: 20 }), '{"CORRIDA":20}');
});

// ------------------------------------------------------------------ Fase 6
import { conquistaParaDados, conquistaParaForm, conquistaVazia, desafioBloqueado } from '../src/lib/entidades.js';
import { ICONES_CONQUISTA, TIPOS_CONQUISTA, ACCOES } from '../src/lib/constantes.js';

test('conquistas: formulário <-> dados da Function', () => {
  const f = { ...conquistaVazia(), titulo: '7 dias', tipo: 'SEQUENCIA_DIAS', limiar: '7', icone: 'zap', ordem: '3', estado: 'ACTIVO' };
  const dados = conquistaParaDados(f);
  assert.deepEqual(dados, {
    titulo: '7 dias', descricao: '', icone: 'zap', tipo: 'SEQUENCIA_DIAS', limiar: 7, ordem: 3, estado: 'ACTIVO',
    categoria: 'BRONZE', cor: null, mensagem: null, imagemUrl: null, oculta: false,
  });
  assert.deepEqual(conquistaParaForm({ ...dados, unidade: 'dias' }), { ...f, descricao: '' });
  // Personalização completa: ida e volta.
  const p = { ...f, categoria: 'OURO', cor: '#E0A800', mensagem: 'Brutal!', imagemUrl: 'https://exemplo.ao/t.png', oculta: true };
  assert.deepEqual(conquistaParaForm(conquistaParaDados(p)), p);
  assert.equal(conquistaParaDados(conquistaVazia()).limiar, null);
});

test('conquistas: tipos e ícones espelham o servidor; só administradores vêem a secção; acções auditáveis têm rótulo', async () => {
  const servidor = await import('../../../firebase/functions/desafios/modelo.js').then(m => m.default ?? m);
  assert.deepEqual(Object.keys(TIPOS_CONQUISTA).sort(), Object.keys(servidor.TIPOS_CONQUISTA).sort());
  for (const [k, v] of Object.entries(TIPOS_CONQUISTA)) {
    assert.equal(v.unidade, servidor.TIPOS_CONQUISTA[k].unidade, k);
    assert.equal(v.inteiro, servidor.TIPOS_CONQUISTA[k].inteiro, k);
  }
  assert.deepEqual([...ICONES_CONQUISTA], servidor.ICONES_CONQUISTA);
  assert.ok(seccoesDe({ admin: true }).some(s => s.id === 'conquistas'));
  assert.ok(!seccoesDe({ moderador: true }).some(s => s.id === 'conquistas'));
  assert.ok(!seccoesDe({ parceiros: true }).some(s => s.id === 'conquistas'));
  for (const a of ['CONQUISTA_CRIAR', 'CONQUISTA_EDITAR', 'CONQUISTA_ELIMINAR', 'DESAFIO_RECONSTRUIR']) assert.ok(ACCOES[a], a);
});

test('desafio com participantes fica bloqueado para edição das regras', () => {
  assert.equal(desafioBloqueado({ numParticipantes: 0 }), false);
  assert.equal(desafioBloqueado({}), false);
  assert.equal(desafioBloqueado({ numParticipantes: 2 }), true);
});

// ---------------------------------------------------------------------------------- Fase 7
import { agruparPorAlvo, caminhoDoAlvo, decisoesPossiveis, resumoDeMotivos, textoDoPeriodo } from '../src/lib/moderacao.js';

test('moderação: agrupa as denúncias por alvo, mais denunciados primeiro, e resume os motivos', () => {
  const t = ms => new Date(ms);
  const grupos = agruparPorAlvo([
    { id: 'a', alvoTipo: 'PUBLICACAO', alvoId: 'p1', motivo: 'SPAM', estado: 'PENDENTE', criadoEm: t(3000), copia: { texto: 'novo' } },
    { id: 'b', alvoTipo: 'UTILIZADOR', alvoId: 'u9', motivo: 'FALSO', estado: 'PENDENTE', criadoEm: t(1000) },
    { id: 'c', alvoTipo: 'PUBLICACAO', alvoId: 'p1', motivo: 'ASSEDIO', estado: 'PENDENTE', criadoEm: t(2000), copia: { texto: 'antigo' } },
    { id: 'd', alvoTipo: 'PUBLICACAO', alvoId: 'p1', motivo: 'SPAM', estado: 'PENDENTE', criadoEm: t(4000), copia: { texto: 'último' } },
  ]);
  assert.strictEqual(grupos.length, 2);
  assert.strictEqual(grupos[0].alvoId, 'p1');
  assert.strictEqual(grupos[0].total, 3);
  assert.deepStrictEqual(grupos[0].denuncias.map(d => d.id), ['c', 'a', 'd']); // por data
  assert.strictEqual(grupos[0].copia.texto, 'último');
  assert.strictEqual(resumoDeMotivos(grupos[0].motivos), 'Spam ou publicidade (2), Assédio, ameaças ou bullying');
  assert.strictEqual(grupos[1].resolvida, false);
  assert.deepStrictEqual(agruparPorAlvo(null), []);
});

test('moderação: decisões e caminhos por tipo de alvo', () => {
  assert.deepStrictEqual(decisoesPossiveis('UTILIZADOR'), ['MANTER']);
  assert.deepStrictEqual(decisoesPossiveis('PUBLICACAO'), ['MANTER', 'REMOVER']);
  assert.strictEqual(caminhoDoAlvo({ alvoTipo: 'PUBLICACAO', alvoId: 'p1' }), 'publicacoes/p1');
  assert.strictEqual(caminhoDoAlvo({ alvoTipo: 'COMENTARIO', alvoId: 'p1~c2' }), 'publicacoes/p1/comentarios/c2');
  assert.strictEqual(caminhoDoAlvo({ alvoTipo: 'UTILIZADOR', alvoId: 'u' }), null);
  assert.strictEqual(textoDoPeriodo('geral', null), 'Desde sempre');
  assert.match(textoDoPeriodo('semanal', new Date('2026-11-01T23:00:00Z')), /^Semana de 02/);
});

test('secções: a moderação vê as denúncias; o ranking é só do administrador', () => {
  const ids = papeis => seccoesDe(papeis).map(s => s.id);
  assert.ok(ids({ moderador: true }).includes('moderacao'));
  assert.ok(!ids({ moderador: true }).includes('ranking'));
  assert.ok(ids({ admin: true }).includes('ranking'));
  assert.ok(!ids({ parceiros: true }).includes('moderacao'));
  assert.strictEqual(seccaoDaRota('/moderacao/').id, 'moderacao');
});

test('notificações (Fase 8): tipos, destinos e limites dos comunicados espelham o servidor; só administradores; acção auditável com rótulo', async () => {
  const N = await import('../src/lib/notificacoes.js');
  const { ACCOES, TIPOS_ENTIDADE_AUDITORIA } = await import('../src/lib/constantes.js');
  const servidor = await import('../../../firebase/functions/notificacoes/catalogo.js').then(m => m.default ?? m);

  assert.deepEqual(Object.keys(N.TIPOS_COMUNICADO).sort(), [servidor.TIPO.BENEFICIO, servidor.TIPO.COMUNICADO].sort());
  assert.deepEqual(Object.keys(N.ECRAS_COMUNICADO).filter(Boolean).sort(), [...servidor.ECRAS_COMUNICADO].sort());
  assert.strictEqual(N.LIMITES_COMUNICADO.TITULO, servidor.LIMITES.TITULO);
  assert.strictEqual(N.LIMITES_COMUNICADO.MENSAGEM, servidor.LIMITES.MENSAGEM);
  assert.ok(seccoesDe({ admin: true }).some(s => s.id === 'notificacoes'));
  assert.ok(!seccoesDe({ moderador: true }).some(s => s.id === 'notificacoes'));
  assert.ok(!seccoesDe({ parceiros: true }).some(s => s.id === 'notificacoes'));
  assert.strictEqual(seccaoDaRota('/notificacoes/').id, 'notificacoes');
  assert.ok(ACCOES.COMUNICADO_ENVIAR);
  assert.ok(TIPOS_ENTIDADE_AUDITORIA.comunicado);
});

test('comunicado: validação do formulário e pedido para a Function', async () => {
  const N = await import('../src/lib/notificacoes.js');
  const ok = { ...N.COMUNICADO_VAZIO, titulo: 'Novidades', mensagem: 'Já pode ver o novo ranking.' };
  assert.deepEqual(N.validarComunicado(ok), {});
  assert.ok(N.validarComunicado({ ...ok, titulo: 'ab' }).titulo);
  assert.ok(N.validarComunicado({ ...ok, titulo: 'x'.repeat(61) }).titulo);
  assert.ok(N.validarComunicado({ ...ok, mensagem: 'x'.repeat(161) }).mensagem);
  assert.ok(N.validarComunicado({ ...ok, publico: 'UTILIZADOR' }).uid);
  assert.ok(N.validarComunicado({ ...ok, publico: 'UTILIZADOR', uid: 'a/b' }).uid);
  assert.deepEqual(N.validarComunicado({ ...ok, publico: 'UTILIZADOR', uid: 'abc' }), {});
  assert.ok(N.validarComunicado({ ...ok, ecra: 'DETALHE_DESAFIO' }).ecra);
  assert.ok(N.validarComunicado({ ...ok, tipo: 'KULE' }).tipo);

  assert.deepEqual(N.paraPedido({ ...ok, titulo: '  Novidades   hoje ', uid: 'ignorado' }), {
    tipo: 'COMUNICADO', publico: 'TODOS', uid: null, titulo: 'Novidades hoje', mensagem: 'Já pode ver o novo ranking.', ecra: null,
  });
  assert.strictEqual(N.paraPedido({ ...ok, publico: 'UTILIZADOR', uid: ' u1 ', ecra: 'FEZADA' }).uid, 'u1');
  assert.strictEqual(N.paraPedido({ ...ok, ecra: 'FEZADA' }).ecra, 'FEZADA');
  assert.deepEqual(N.resumoAlcance({ criadas: 3, destinatarios: 5 }), { criadas: 3, destinatarios: 5, desligadas: 0, pushEnviados: 0, pushFalhas: 0 });
  assert.deepEqual(N.resumoAlcance(null).criadas, 0);
});
