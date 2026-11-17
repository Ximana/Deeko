// O conteúdo do site não pode divergir do produto: níveis, planos, prazo de reembolso e rotas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NIVEIS, PLANOS, FAQ, FUNCIONALIDADES, poupancaFace } from '../src/lib/conteudo.js';
import { REEMBOLSO_DIAS, PRIVACIDADE, TERMOS, REEMBOLSO } from '../src/lib/legal.js';
import { ROTAS } from '../src/lib/rotas.js';
import { formatarKz, formatarData } from '../src/lib/formatos.js';

const aqui = dirname(fileURLToPath(import.meta.url));
const app = resolve(aqui, '..');
const lerApp = rel => readFileSync(resolve(app, '../mobile', rel), 'utf8');

test('níveis iguais aos da app', () => {
  const txt = lerApp('src/utils/niveis.js');
  const da = [...txt.matchAll(/chave: '([A-Z_]+)', nome: '([^']+)', kmMinimos: (\d+)/g)].map(m => ({ chave: m[1], nome: m[2], km: Number(m[3]) }));
  assert.deepEqual(NIVEIS, da);
});

test('planos de referência iguais aos da app', () => {
  const txt = lerApp('src/config/subscricao.js');
  const da = [...txt.matchAll(/id: '(\w+)', nome: '(\w+)', duracaoDias: (\d+), preco: (\d+)/g)].map(m => ({ id: m[1], nome: m[2], duracaoDias: Number(m[3]), preco: Number(m[4]) }));
  assert.deepEqual(PLANOS.map(({ id, nome, duracaoDias, preco }) => ({ id, nome, duracaoDias, preco })), da);
});

test('prazo de reembolso igual ao da app', () => {
  assert.match(lerApp('src/utils/subscricao.js'), new RegExp(`REEMBOLSO_JANELA_DIAS = ${REEMBOLSO_DIAS};`));
  assert.ok(REEMBOLSO.flatMap(s => s.paragrafos).join(' ').includes(`${REEMBOLSO_DIAS} dias`));
});

test('poupanças calculadas', () => {
  assert.equal(poupancaFace(PLANOS[0]), 0);
  assert.equal(poupancaFace(PLANOS[1]), 11);
  assert.equal(poupancaFace(PLANOS[2]), 22);
});

test('formatos', () => {
  assert.equal(formatarKz(14000), '14\u00a0000\u00a0Kz');
  assert.equal(formatarData('2026-11-15'), '15 de Novembro de 2026');
});

test('cada rota do sitemap tem a sua página', () => {
  for (const r of ROTAS) {
    const ficheiro = r.caminho === '/' ? 'src/app/page.js' : `src/app${r.caminho}page.js`;
    assert.ok(existsSync(resolve(app, ficheiro)), `falta ${ficheiro}`);
  }
});

test('ids únicos e secções legais completas', () => {
  for (const lista of [PRIVACIDADE, TERMOS, REEMBOLSO]) {
    const ids = lista.map(s => s.id);
    assert.equal(new Set(ids).size, ids.length);
    lista.forEach(s => { assert.ok(s.titulo && s.paragrafos.length); });
  }
  assert.equal(new Set(FUNCIONALIDADES.map(f => f.id)).size, FUNCIONALIDADES.length);
  FUNCIONALIDADES.forEach(f => assert.ok(existsSync(resolve(app, 'public', f.imagem.slice(1))), `falta imagem ${f.imagem}`));
  FAQ.forEach(g => g.itens.forEach(i => assert.ok(i.p.endsWith('?') && i.r.length > 20)));
});
