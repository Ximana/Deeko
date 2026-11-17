'use strict';
const test = require('node:test');
const assert = require('node:assert');
const c = require('../codigo');

test('gerarCodigo devolve sempre 6 dígitos', () => {
  for (let i = 0; i < 500; i++) assert.match(c.gerarCodigo(), /^\d{6}$/);
});

test('idDoEmail ignora maiúsculas e espaços', () => {
  assert.strictEqual(c.idDoEmail(' A@B.com '), c.idDoEmail('a@b.com'));
});

test('avaliarTentativa: certo, errado, expirado, bloqueado, inexistente', () => {
  const sal = c.gerarSal();
  const estado = { hash: c.hashDoCodigo('123456', sal), sal, expiraEm: 1000, tentativas: 0 };
  assert.deepStrictEqual(c.avaliarTentativa(estado, '123456', 500), { ok: true });
  assert.deepStrictEqual(c.avaliarTentativa(estado, '000000', 500), { ok: false, motivo: 'incorrecto', tentativas: 1 });
  assert.strictEqual(c.avaliarTentativa(estado, '123456', 1001).motivo, 'expirado');
  assert.strictEqual(c.avaliarTentativa({ ...estado, tentativas: 5 }, '123456', 500).motivo, 'bloqueado');
  assert.strictEqual(c.avaliarTentativa(null, '123456', 500).motivo, 'inexistente');
  assert.strictEqual(c.avaliarTentativa({ ...estado, hash: null }, '123456', 500).motivo, 'inexistente');
  assert.strictEqual(c.avaliarTentativa(estado, 'abc', 500).motivo, 'incorrecto');
});

test('avaliarEnvio: intervalo mínimo e limite por hora', () => {
  assert.strictEqual(c.avaliarEnvio(null, 1000).permitido, true);
  assert.deepStrictEqual(c.avaliarEnvio({ envios: [1000] }, 2000), { permitido: false, motivo: 'intervalo' });
  const t0 = 10_000_000;
  const cinco = [0, 1, 2, 3, 4].map(i => t0 + i * 60_000);
  assert.deepStrictEqual(c.avaliarEnvio({ envios: cinco }, t0 + 10 * 60_000), { permitido: false, motivo: 'limite' });
  assert.strictEqual(c.avaliarEnvio({ envios: [t0] }, t0 + 61 * 60_000).permitido, true);
});
