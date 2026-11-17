// A calculadora da página tem de dar EXACTAMENTE o que o servidor dá (firebase/functions/pontuacao/regras.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { REGRAS, estimarPontos } from '../src/lib/pontos.js';

const require = createRequire(import.meta.url);
const servidor = require('../../../firebase/functions/pontuacao/regras.js');
const conv = require('../../../firebase/functions/convites/modelo.js');

test('regras iniciais iguais às do servidor', () => {
  const o = servidor.REGRAS_OMISSAO;
  assert.deepEqual(REGRAS.pontosPorKm, o.pontosPorKm);
  assert.equal(REGRAS.pontosPorMinuto, o.pontosPorMinuto);
  assert.equal(REGRAS.pontosPorActividadeConcluida, o.pontosPorActividadeConcluida);
  assert.equal(REGRAS.consistencia.diasSeguidosMinimo, o.pontosPorConsistencia.diasSeguidosMinimo);
  assert.equal(REGRAS.consistencia.pontos, o.pontosPorConsistencia.pontos);
  assert.equal(REGRAS.pontosPorDesafio, o.pontosPorDesafio);
  assert.equal(REGRAS.pontosPorParticipacaoEvento, o.pontosPorParticipacaoEvento);
  assert.equal(REGRAS.multiplicadorPatrocinada, o.bonusActividadePatrocinada.multiplicador);
  assert.deepEqual(REGRAS.limites, o.limites);
});

test('recompensas de convite iguais às do servidor', () => {
  const c = conv.CONFIG_OMISSAO;
  assert.equal(REGRAS.convite.pontosConvidante, c.pontosConvidante);
  assert.equal(REGRAS.convite.pontosConvidado, c.pontosConvidado);
});

test('estimarPontos == calcularPontos do servidor (válida, 1.ª do dia)', () => {
  for (const tipo of ['CORRIDA', 'CAMINHADA', 'CICLISMO']) {
    for (const km of [0, 1, 5, 10, 42]) {
      for (const minutos of [5, 30, 90, 180, 400]) {
        for (const dias of [1, 2, 3, 7]) {
          const s = servidor.calcularPontos({ tipo, distanciaKm: km, duracaoMin: minutos, valida: true, diasConsistentesSeguidos: dias, primeiraDoDia: true });
          const l = estimarPontos({ tipo, km, minutos, diasSeguidos: dias });
          assert.equal(l.total, s.total, `${tipo} ${km}km ${minutos}min ${dias}d`);
        }
      }
    }
  }
});

test('tectos: por actividade e por dia, como no servidor', () => {
  for (const km of [150, 200, 1000]) {
    const l = estimarPontos({ tipo: 'CORRIDA', km, minutos: 300, diasSeguidos: 7 });
    const s = servidor.calcularPontos({ tipo: 'CORRIDA', distanciaKm: km, duracaoMin: 300, valida: true, diasConsistentesSeguidos: 7, primeiraDoDia: true });
    assert.equal(l.limitada, true);
    assert.equal(l.total, s.total);
    assert.ok(l.total <= REGRAS.limites.pontosMaxPorDia);
  }
});

test('a calculadora da página (máx. 42 km, 180 min) nunca chega a um tecto', () => {
  assert.equal(estimarPontos({ tipo: 'CORRIDA', km: 42, minutos: 180, diasSeguidos: 7 }).limitada, false);
});
