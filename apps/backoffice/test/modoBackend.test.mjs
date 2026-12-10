import test from 'node:test';
import assert from 'node:assert/strict';
import { resolverModoBackend } from '../src/lib/ambientes.js';
import { traduzirErro } from '../src/lib/erros.js';

test('resolverModoBackend: valor explícito ganha', () => {
  assert.equal(resolverModoBackend('spark', 'true'), 'spark');
  assert.equal(resolverModoBackend('completo', undefined), 'completo');
  assert.equal(resolverModoBackend('emuladores', 'false'), 'emuladores');
});

test('resolverModoBackend: sem valor mantém o comportamento antigo', () => {
  assert.equal(resolverModoBackend(undefined, 'true'), 'emuladores');
  assert.equal(resolverModoBackend(undefined, 'false'), 'completo');
  assert.equal(resolverModoBackend('lixo', undefined), 'completo');
});

test('o erro de funções desligadas tem mensagem em português', () => {
  const e = traduzirErro({ code: 'functions/funcoes-desligadas' });
  assert.equal(e.codigo, 'funcoes-desligadas');
  assert.match(e.mensagem ?? e.message, /servidor da Deeko/);
});
