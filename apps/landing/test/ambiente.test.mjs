import test from 'node:test';
import assert from 'node:assert/strict';
import { pendentesProd } from '../scripts/pendentes.mjs';

test('produção exige dados legais e revisão', () => {
  assert.ok(pendentesProd({}).length >= 6);
  const completo = {
    NEXT_PUBLIC_SITE_URL: 'https://deeko.com', NEXT_PUBLIC_EMAIL_APOIO: 'a@deeko.com', NEXT_PUBLIC_EMAIL_PRIVACIDADE: 'p@deeko.com',
    NEXT_PUBLIC_EMPRESA_NOME: 'X, Lda', NEXT_PUBLIC_EMPRESA_NIF: '5000000000', NEXT_PUBLIC_EMPRESA_MORADA: 'Luanda',
  };
  assert.equal(pendentesProd(completo).length, 1); // falta só a revisão do jurídico
  assert.deepEqual(pendentesProd({ ...completo, NEXT_PUBLIC_TEXTOS_LEGAIS_REVISTOS: 'true' }), []);
});
