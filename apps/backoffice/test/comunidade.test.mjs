import test from 'node:test';
import assert from 'node:assert';
import {
  contadorCoerente, faseDoEvento, filtrarEventos, filtrarMatangas, ocupacaoDoEvento, podeCancelarEvento, transicoesDaMatanga,
} from '../src/lib/comunidade.js';
import { caminhoDoAlvo, decisoesPossiveis, rotuloDoAlvo } from '../src/lib/moderacao.js';
import { ACCOES, ALVOS_DENUNCIA, ESTADOS_MATANGA, TIPOS_ENTIDADE_AUDITORIA } from '../src/lib/constantes.js';
import { podeVer, seccoesDe, seccaoDaRota } from '../src/lib/permissoes.js';

const HORA = 3600e3;
const AGORA = Date.UTC(2026, 10, 4, 12, 0, 0);
const ev = (extra = {}) => ({ id: 'e', titulo: 'Corrida da Marginal', local: 'Marginal', organizadorNome: 'Ana', estado: 'ACTIVO', data: new Date(AGORA + 5 * HORA), capacidade: 10, numInscritos: 4, ...extra });

test('Matanga: filtro por estado e pesquisa sem acentos (nome, local, dono)', () => {
  const lista = [
    { id: '1', nome: 'Kero Runners', local: 'Marginal', donoNome: 'Ana', estado: 'ACTIVA' },
    { id: '2', nome: 'Ciclistas da Ilha', local: 'Ilha de Luanda', donoNome: 'João', estado: 'EM_REVISAO' },
    { id: '3', nome: 'Antigos', donoNome: 'Rui', estado: 'REMOVIDA' },
  ];
  assert.strictEqual(filtrarMatangas(lista).length, 3);
  assert.deepStrictEqual(filtrarMatangas(lista, { estado: 'EM_REVISAO' }).map(m => m.id), ['2']);
  assert.deepStrictEqual(filtrarMatangas(lista, { termo: 'joao' }).map(m => m.id), ['2']);
  assert.deepStrictEqual(filtrarMatangas(lista, { termo: 'MARGINAL' }).map(m => m.id), ['1']);
  assert.deepStrictEqual(filtrarMatangas(lista, { estado: 'ACTIVA', termo: 'ilha' }), []);
  assert.deepStrictEqual(filtrarMatangas(null), []);
});

test('Matanga: as transições possíveis seguem o estado (só estados que o servidor aceita)', () => {
  assert.deepStrictEqual(transicoesDaMatanga('ACTIVA').map(t => t.estado), ['EM_REVISAO', 'REMOVIDA']);
  assert.deepStrictEqual(transicoesDaMatanga('EM_REVISAO').map(t => t.estado), ['ACTIVA', 'REMOVIDA']);
  assert.deepStrictEqual(transicoesDaMatanga('REMOVIDA').map(t => t.estado), ['ACTIVA']);
  assert.deepStrictEqual(transicoesDaMatanga('qualquer'), []);
  for (const e of ['ACTIVA', 'EM_REVISAO', 'REMOVIDA']) for (const t of transicoesDaMatanga(e)) assert.ok(t.estado in ESTADOS_MATANGA);
  assert.ok(transicoesDaMatanga('ACTIVA').find(t => t.estado === 'REMOVIDA').perigo);
});

test('Evento: fase (por vir, a decorrer, terminado, cancelado)', () => {
  assert.strictEqual(faseDoEvento(ev(), AGORA), 'POR_VIR');
  assert.strictEqual(faseDoEvento(ev({ data: new Date(AGORA - HORA) }), AGORA), 'A_DECORRER'); // duração por omissão: 3 h
  assert.strictEqual(faseDoEvento(ev({ data: new Date(AGORA - 5 * HORA) }), AGORA), 'TERMINADO');
  assert.strictEqual(faseDoEvento(ev({ data: new Date(AGORA - 5 * HORA), fim: new Date(AGORA + HORA) }), AGORA), 'A_DECORRER');
  assert.strictEqual(faseDoEvento(ev({ estado: 'CANCELADO' }), AGORA), 'CANCELADO');
  assert.strictEqual(faseDoEvento({ estado: 'ACTIVO' }, AGORA), 'ACTIVO');
  assert.strictEqual(faseDoEvento(ev({ data: { toDate: () => new Date(AGORA + HORA) } }), AGORA), 'POR_VIR'); // Timestamp
});

test('Evento: só se cancela o que está activo e ainda não terminou', () => {
  assert.ok(podeCancelarEvento(ev(), AGORA));
  assert.ok(!podeCancelarEvento(ev({ estado: 'CANCELADO' }), AGORA));
  assert.ok(!podeCancelarEvento(ev({ data: new Date(AGORA - 24 * HORA) }), AGORA));
});

test('Evento: filtros e ocupação', () => {
  const lista = [ev({ id: 'a' }), ev({ id: 'b', titulo: 'Caminhada', data: new Date(AGORA - 9 * HORA) }), ev({ id: 'c', estado: 'CANCELADO', matangaNome: 'Kero' })];
  assert.deepStrictEqual(filtrarEventos(lista, { fase: 'POR_VIR' }, AGORA).map(e => e.id), ['a']);
  assert.deepStrictEqual(filtrarEventos(lista, { fase: 'CANCELADO' }, AGORA).map(e => e.id), ['c']);
  assert.deepStrictEqual(filtrarEventos(lista, { termo: 'kero' }, AGORA).map(e => e.id), ['c']);
  assert.deepStrictEqual(filtrarEventos(lista, { termo: 'caminhada' }, AGORA).map(e => e.id), ['b']);
  assert.strictEqual(ocupacaoDoEvento(ev()), '4 / 10 (40 %)');
  assert.strictEqual(ocupacaoDoEvento({ numInscritos: 3 }), '3');
  assert.ok(contadorCoerente(4, 4));
  assert.ok(!contadorCoerente(5, 4));
});

test('denúncias: Matanga é um alvo moderável com a sua ficha; só se mantém ou remove', () => {
  assert.strictEqual(ALVOS_DENUNCIA.MATANGA, 'Matanga');
  assert.strictEqual(rotuloDoAlvo('MATANGA'), 'Matanga');
  assert.strictEqual(caminhoDoAlvo({ alvoTipo: 'MATANGA', alvoId: 'ana-m1' }), 'matangas/ana-m1');
  assert.deepStrictEqual(decisoesPossiveis('MATANGA'), ['MANTER', 'REMOVER']);
});

test('auditoria: as acções da Fase 9 têm texto legível e os tipos de entidade estão listados', () => {
  assert.ok(ACCOES.MATANGA_MODERAR && ACCOES.EVENTO_CANCELAR);
  assert.ok(TIPOS_ENTIDADE_AUDITORIA.matanga && TIPOS_ENTIDADE_AUDITORIA.evento);
});

test('menu: Matangas e Eventos para admin e moderador, não para parceiros', () => {
  const mod = { moderador: true };
  const ids = papeis => seccoesDe(papeis).map(s => s.id);
  assert.ok(ids(mod).includes('matangas') && ids(mod).includes('eventos'));
  assert.ok(ids({ admin: true }).includes('matangas'));
  assert.ok(!ids({ parceiros: true }).includes('matangas') && !ids({ parceiros: true }).includes('eventos'));
  assert.strictEqual(seccaoDaRota('/matangas/').id, 'matangas');
  assert.strictEqual(seccaoDaRota('/eventos/').id, 'eventos');
  assert.ok(!podeVer({ parceiros: true }, seccaoDaRota('/eventos/')));
});
