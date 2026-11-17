import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  CONFIG_OMISSAO, LIMITES_CONFIG, configParaForm, custoMaximoPorConvidante, filtrarIndicacoes, podeAprovar, podeRecusar, resumirIndicacoes, validarConfig,
} from '../src/lib/convites.js';
import { FASES, TIPOS, idValido, reconstruirTipo, somarLote, total } from '../src/lib/pesquisa.js';
import { podeVer, seccaoDaRota, seccoesDe } from '../src/lib/permissoes.js';
import { ACCOES, ESTADOS_INDICACAO, MOTIVOS_REVISAO, TIPOS_ENTIDADE_AUDITORIA, TIPOS_PESQUISA } from '../src/lib/constantes.js';

const servidorConvites = await import('../../../firebase/functions/convites/modelo.js').then(m => m.default ?? m);
const servidorPesquisa = await import('../../../firebase/functions/pesquisa/modelo.js').then(m => m.default ?? m);

// ------------------------------------------------------------------------------- paridade
test('limites e valores por omissão iguais aos do servidor', () => {
  for (const [k, l] of Object.entries(LIMITES_CONFIG)) {
    assert.deepStrictEqual([l.min, l.max], servidorConvites.LIMITES_CONFIG[k], k);
    assert.strictEqual(l.inteiro, !servidorConvites.DECIMAIS.has(k), `${k} inteiro`);
  }
  assert.deepStrictEqual(Object.keys(LIMITES_CONFIG).sort(), Object.keys(servidorConvites.LIMITES_CONFIG).sort());
  const { versao, ...omissao } = servidorConvites.CONFIG_OMISSAO;
  assert.deepStrictEqual(CONFIG_OMISSAO, omissao);
});

test('o que o painel aceita, o servidor também aceita (e vice-versa nos limites)', () => {
  const f = configParaForm(CONFIG_OMISSAO);
  const v = validarConfig(f);
  assert.ok(v.config);
  assert.ok(servidorConvites.validarConfig(v.config).valor);
  for (const [k, l] of Object.entries(LIMITES_CONFIG)) {
    for (const valor of [l.min - 1, l.max + 1]) {
      assert.ok(validarConfig({ ...f, [k]: String(valor) }).erros?.[k], `${k}=${valor} recusado no painel`);
      assert.ok(servidorConvites.validarConfig({ ...v.config, [k]: valor }).erro, `${k}=${valor} recusado no servidor`);
    }
  }
});

test('estados, motivos e tipos coincidem com o servidor', () => {
  assert.deepStrictEqual(Object.keys(ESTADOS_INDICACAO).sort(), Object.values(servidorConvites.ESTADO).sort());
  for (const m of Object.values(servidorConvites.MOTIVO)) assert.ok(MOTIVOS_REVISAO[m], m);
  assert.deepStrictEqual([...TIPOS].sort(), [...servidorPesquisa.TIPOS].sort());
  assert.deepStrictEqual(Object.keys(TIPOS_PESQUISA).sort(), [...servidorPesquisa.TIPOS].sort());
});

test('as acções que o servidor audita têm texto no painel', () => {
  const handlers = readFileSync(new URL('../../../firebase/functions/convites/handlers.js', import.meta.url), 'utf8') + readFileSync(new URL('../../../firebase/functions/pesquisa/handlers.js', import.meta.url), 'utf8');
  const usadas = [...handlers.matchAll(/accao: '([A-Z_]+)'/g)].map(m => m[1]);
  assert.ok(usadas.length >= 3);
  for (const a of usadas) assert.ok(ACCOES[a], a);
  assert.ok(TIPOS_ENTIDADE_AUDITORIA.indicacao && TIPOS_ENTIDADE_AUDITORIA.indice);
});

test('a API do painel chama as Functions que existem e estão exportadas', () => {
  const api = readFileSync(new URL('../src/lib/api.js', import.meta.url), 'utf8');
  const index = readFileSync(new URL('../../../firebase/functions/index.js', import.meta.url), 'utf8');
  const nomes = [...api.matchAll(/chamar\('((?:adminListarConvites|adminResumoConvites|adminDecidirIndicacao|adminDefinirConfigConvites|adminEstadoPesquisa|adminInspeccionarPesquisa|adminReconstruirPesquisa))'/g)].map(m => m[1]);
  assert.strictEqual(new Set(nomes).size, 7);
  for (const n of nomes) assert.ok(index.includes(n), `${n} em functions/index.js`);
});

// ------------------------------------------------------------------------------ permissões
test('secções: moderador vê Convites mas não Pesquisa; só administrador altera regras (no servidor)', () => {
  assert.strictEqual(podeVer({ moderador: true }, seccaoDaRota('/convites/')), true);
  assert.strictEqual(podeVer({ moderador: true }, seccaoDaRota('/pesquisa/')), false);
  assert.strictEqual(podeVer({ admin: true }, seccaoDaRota('/pesquisa/')), true);
  assert.ok(!seccoesDe({ parceiros: true }).some(s => ['convites', 'pesquisa'].includes(s.id)));
  const papeis = readFileSync(new URL('../../../firebase/functions/admin/papeis.js', import.meta.url), 'utf8');
  assert.match(papeis, /convites: \[PAPEL\.MODERADOR\]/);
  assert.match(papeis, /convitesConfig: \[\]/);
  assert.match(papeis, /pesquisa: \[\]/);
});

// ------------------------------------------------------------------------------ formulário
test('validarConfig: erros por campo e números com vírgula', () => {
  const f = configParaForm({});
  assert.strictEqual(f.pontosConvidante, '100');
  assert.strictEqual(f.activo, true);
  const mau = validarConfig({ ...f, pontosConvidante: '-1', pontosConvidado: 'abc', distanciaMinimaKm: '0', maxRecompensasPorDia: '2.5', janelaRecompensaDias: '' });
  assert.deepStrictEqual(Object.keys(mau.erros).sort(), ['distanciaMinimaKm', 'janelaRecompensaDias', 'maxRecompensasPorDia', 'pontosConvidado', 'pontosConvidante']);
  const bom = validarConfig({ ...f, distanciaMinimaKm: '1,5', activo: false });
  assert.strictEqual(bom.config.distanciaMinimaKm, 1.5);
  assert.strictEqual(bom.config.activo, false);
});

test('custo máximo por convidante', () => {
  assert.strictEqual(custoMaximoPorConvidante(CONFIG_OMISSAO), (100 + 50) * 20);
  assert.ok(Number.isNaN(custoMaximoPorConvidante(null)));
});

test('quem pode aprovar e recusar', () => {
  assert.strictEqual(podeAprovar({ estado: 'REVISAO' }), true);
  assert.strictEqual(podeAprovar({ estado: 'PENDENTE' }), false);
  assert.strictEqual(podeAprovar({ estado: 'RECOMPENSADA' }), false);
  assert.strictEqual(podeRecusar({ estado: 'PENDENTE' }), true);
  assert.strictEqual(podeRecusar({ estado: 'REVISAO' }), true);
  assert.strictEqual(podeRecusar({ estado: 'RECOMPENSADA' }), false);
  assert.strictEqual(podeRecusar({ estado: 'RECUSADA' }), false);
  assert.strictEqual(podeRecusar(null), false);
});

test('filtrar e resumir indicações', () => {
  const l = [
    { convidadoId: 'u1', convidadoNome: 'Inês', convidanteNome: 'Ana', codigo: '8F3K2A', convidanteId: 'a1', estado: 'REVISAO' },
    { convidadoId: 'u2', convidadoNome: 'Rui', convidanteNome: 'Ana', codigo: '8F3K2A', convidanteId: 'a1', estado: 'PENDENTE' },
  ];
  assert.strictEqual(filtrarIndicacoes(l, { termo: 'ines' }).length, 1);
  assert.strictEqual(filtrarIndicacoes(l, { termo: '8f3k' }).length, 2);
  assert.strictEqual(filtrarIndicacoes(l, { estado: 'PENDENTE' }).length, 1);
  assert.strictEqual(filtrarIndicacoes(null, {}).length, 0);
  assert.deepStrictEqual(resumirIndicacoes({ PENDENTE: 2, REVISAO: 1, RECOMPENSADA: 5, X: 9 }), { total: 8, pendentes: 2, aRever: 1, recompensadas: 5, recusadas: 0, expiradas: 0 });
  assert.strictEqual(resumirIndicacoes(undefined).total, 0);
});

// ------------------------------------------------------------------------------ pesquisa
test('reconstruirTipo percorre as duas fases lote a lote, soma e pára quando pedido', async () => {
  const chamadas = [];
  const paginas = { ORIGEM: ['b', 'c', null], INDICE: ['x', null] };
  const idx = { ORIGEM: 0, INDICE: 0 };
  const progresso = [];
  const r = await reconstruirTipo({
    tipo: 'PESSOA',
    lote: async ({ tipo, fase, depoisDe }) => { chamadas.push([fase, depoisDe]); return { processados: 2, indexados: 1, removidos: fase === 'INDICE' ? 1 : 0, proximo: paginas[fase][idx[fase]++] }; },
    aoProgredir: (a, f) => progresso.push([a.lotes, f]),
  });
  assert.deepStrictEqual(chamadas, [['ORIGEM', null], ['ORIGEM', 'b'], ['ORIGEM', 'c'], ['INDICE', null], ['INDICE', 'x']]);
  assert.strictEqual(r.interrompido, false);
  assert.deepStrictEqual([r.acumulado.lotes, r.acumulado.processados, r.acumulado.indexados, r.acumulado.removidos], [5, 10, 5, 2]);
  assert.strictEqual(progresso.length, 5);

  let n = 0;
  const parado = await reconstruirTipo({ tipo: 'PESSOA', lote: async () => ({ processados: 1, proximo: 'mais' }), parar: () => n++ >= 2 });
  assert.strictEqual(parado.interrompido, true);
  assert.strictEqual(parado.acumulado.lotes, 2);
  assert.deepStrictEqual(FASES, ['ORIGEM', 'INDICE']);
});

test('reconstruirTipo: uma falha de rede sobe ao painel (o que foi feito fica feito)', async () => {
  await assert.rejects(() => reconstruirTipo({ tipo: 'PESSOA', lote: async () => { throw new Error('rede'); } }), /rede/);
});

test('somarLote, total e idValido', () => {
  assert.deepStrictEqual(somarLote(null, { processados: 3, falhas: 1 }), { lotes: 1, processados: 3, indexados: 0, actualizados: 0, removidos: 0, semAlteracoes: 0, falhas: 1 });
  assert.strictEqual(total({ PESSOA: 3, EVENTO: 2, XPTO: 99 }), 5);
  assert.strictEqual(total(undefined), 0);
  assert.strictEqual(idValido('abc'), true);
  assert.strictEqual(idValido(''), false);
  assert.strictEqual(idValido('a/b'), false);
  assert.strictEqual(idValido('x'.repeat(201)), false);
});
