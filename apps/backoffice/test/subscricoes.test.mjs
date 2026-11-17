import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  aAcabar, activasPorPlano, diasParaOFim, estadoEfectivo, estaActiva, filtrarSubscricoes, podeCancelar, resumirSubscricoes, DIAS_A_ACABAR,
} from '../src/lib/subscricoes.js';
import { anuncioParaDados, anuncioParaForm, anuncioVazio, primeiroAnuncio, situacaoAnuncio } from '../src/lib/entidades.js';
import { podeVer, seccaoDaRota, seccoesDe } from '../src/lib/permissoes.js';
import { ACCOES, ESTADOS_SUBSCRICAO, TIPOS_ENTIDADE_AUDITORIA } from '../src/lib/constantes.js';

const AGORA = Date.UTC(2026, 10, 8, 12, 0, 0);
const DIA = 86400e3;
const s = (extra = {}) => ({ uid: 'ana', planoId: 'mensal', planoNome: 'Mensal', estado: 'ACTIVA', fim: new Date(AGORA + 20 * DIA), ...extra });

test('estado a mostrar: ACTIVA vencida já é EXPIRADA (o job do servidor ainda não correu)', () => {
  assert.strictEqual(estadoEfectivo(s(), AGORA), 'ACTIVA');
  assert.strictEqual(estadoEfectivo(s({ fim: new Date(AGORA - 1) }), AGORA), 'EXPIRADA');
  assert.strictEqual(estadoEfectivo(s({ fim: new Date(AGORA) }), AGORA), 'EXPIRADA');
  assert.strictEqual(estadoEfectivo(s({ estado: 'CANCELADA' }), AGORA), 'CANCELADA');
  assert.strictEqual(estadoEfectivo(s({ estado: 'EXPIRADA' }), AGORA), 'EXPIRADA');
  assert.strictEqual(estadoEfectivo(null, AGORA), null);
  assert.strictEqual(estadoEfectivo(s({ estado: 'XPTO' }), AGORA), null);
  for (const e of ['ACTIVA', 'EXPIRADA', 'CANCELADA']) assert.ok(ESTADOS_SUBSCRICAO[e]);
  assert.strictEqual(estaActiva(s(), AGORA), true);
});

test('só se cancela o que está activo', () => {
  assert.strictEqual(podeCancelar(s(), AGORA), true);
  assert.strictEqual(podeCancelar(s({ fim: new Date(AGORA - DIA) }), AGORA), false);
  assert.strictEqual(podeCancelar(s({ estado: 'CANCELADA' }), AGORA), false);
  assert.strictEqual(podeCancelar(s({ estado: 'EXPIRADA' }), AGORA), false);
});

test('a acabar: activa e a ≤ 7 dias do fim (o lembrete push do servidor vai a 3)', () => {
  assert.strictEqual(DIAS_A_ACABAR, 7);
  assert.strictEqual(aAcabar(s({ fim: new Date(AGORA + 7 * DIA) }), AGORA), true);
  assert.strictEqual(aAcabar(s({ fim: new Date(AGORA + 7.1 * DIA) }), AGORA), false);
  assert.strictEqual(aAcabar(s({ fim: new Date(AGORA - 1) }), AGORA), false);
  assert.strictEqual(aAcabar(s({ estado: 'CANCELADA', fim: new Date(AGORA + DIA) }), AGORA), false);
  assert.strictEqual(diasParaOFim(s({ fim: new Date(AGORA + 2.2 * DIA) }), AGORA), 3);
  assert.strictEqual(diasParaOFim(null, AGORA), null);
});

test('resumo e activas por plano contam pelo estado efectivo', () => {
  const lista = [
    s({ uid: 'a' }), s({ uid: 'b', fim: new Date(AGORA + 2 * DIA) }), s({ uid: 'c', planoId: 'anual', planoNome: 'Anual' }),
    s({ uid: 'd', fim: new Date(AGORA - DIA) }), // ACTIVA vencida -> expirada
    s({ uid: 'e', estado: 'EXPIRADA' }), s({ uid: 'f', estado: 'CANCELADA' }), { uid: 'g', estado: 'XPTO' },
  ];
  assert.deepStrictEqual(resumirSubscricoes(lista, AGORA), { total: 6, activas: 3, aAcabar: 1, expiradas: 2, canceladas: 1 });
  assert.deepStrictEqual(resumirSubscricoes(null, AGORA), { total: 0, activas: 0, aAcabar: 0, expiradas: 0, canceladas: 0 });
  assert.deepStrictEqual(activasPorPlano(lista, AGORA), [{ planoId: 'mensal', planoNome: 'Mensal', n: 2 }, { planoId: 'anual', planoNome: 'Anual', n: 1 }]);
});

test('filtros: estado, plano, fila e pesquisa sem acentos', () => {
  const lista = [s({ uid: 'u1' }), s({ uid: 'u2', planoId: 'anual', planoNome: 'Anual' }), s({ uid: 'u3', fim: new Date(AGORA - DIA) }), s({ uid: 'u4', fim: new Date(AGORA + DIA) })];
  const f = o => filtrarSubscricoes(lista, o, AGORA).map(x => x.uid);
  assert.deepStrictEqual(f({}), ['u1', 'u2', 'u3', 'u4']);
  assert.deepStrictEqual(f({ estado: 'EXPIRADA' }), ['u3']);
  assert.deepStrictEqual(f({ estado: 'ACTIVA' }), ['u1', 'u2', 'u4']);
  assert.deepStrictEqual(f({ plano: 'anual' }), ['u2']);
  assert.deepStrictEqual(f({ fila: 'A_ACABAR' }), ['u4']);
  assert.deepStrictEqual(f({ termo: 'U2' }), ['u2']);
  assert.deepStrictEqual(f({ termo: 'ANUAL' }), ['u2']);
});

// ----------------------------------------------------------------------------- anúncios
test('anúncio: formulário <-> dados (link vazio = null, datas em ISO UTC, ordem numérica)', () => {
  const v = anuncioVazio();
  assert.strictEqual(v.estado, 'ACTIVO');
  const d = anuncioParaDados({ ...v, anunciante: 'FitStore', texto: 'Promo', link: '  ', inicio: '2026-11-10T09:00', ordem: '2' });
  assert.deepStrictEqual(d, { anunciante: 'FitStore', texto: 'Promo', link: null, inicio: '2026-11-10T08:00:00.000Z', fim: null, ordem: 2, estado: 'ACTIVO' });
  const f = anuncioParaForm({ anunciante: 'X', texto: 'T', link: 'https://x.ao', inicio: '2026-11-10T08:00:00.000Z', ordem: 3, estado: 'INACTIVO' });
  assert.strictEqual(f.inicio, '2026-11-10T09:00');
  assert.strictEqual(f.link, 'https://x.ao');
  assert.strictEqual(f.ordem, '3');
});

test('anúncio: qual aparece na app (a primeira por ordem dentro da janela) e a situação na lista', () => {
  const a = (id, extra = {}) => ({ id, estado: 'ACTIVO', ordem: 0, ...extra });
  const lista = [
    a('b', { ordem: 1 }), a('a', { ordem: 1 }), a('futuro', { ordem: 0, inicio: new Date(AGORA + DIA) }),
    a('acabou', { ordem: 0, fim: new Date(AGORA - 1) }), a('off', { estado: 'INACTIVO', ordem: 0 }),
  ];
  const p = primeiroAnuncio(lista, AGORA);
  assert.strictEqual(p.id, 'a');
  assert.strictEqual(primeiroAnuncio(lista, AGORA + 2 * DIA).id, 'futuro');
  assert.strictEqual(primeiroAnuncio([], AGORA), null);
  const sit = x => situacaoAnuncio(x, AGORA, p.id).rotulo;
  assert.match(sit(lista[1]), /A aparecer/);
  assert.match(sit(lista[0]), /Em espera/);
  assert.match(sit(lista[2]), /Agendado/);
  assert.match(sit(lista[3]), /Terminou/);
  assert.match(sit(lista[4]), /Inactivo/);
});

// ----------------------------------------------------------------------------- navegação, auditoria, coerência com a app
test('Subscrições e Publicidade: só administradores, no menu e nas rotas', () => {
  for (const id of ['subscricoes', 'publicidade']) {
    const sec = seccaoDaRota(`/${id}/`);
    assert.ok(sec, id);
    assert.strictEqual(podeVer({ admin: true }, sec), true);
    for (const papel of ['moderador', 'parceiros', 'balcao']) assert.strictEqual(podeVer({ [papel]: true }, sec), false, `${papel} ${id}`);
    assert.ok(seccoesDe({ admin: true }).some(x => x.id === id));
  }
});

test('auditoria: acções e tipos novos têm rótulo', () => {
  for (const a of ['SUBSCRICAO_CANCELAR', 'ANUNCIO_CRIAR', 'ANUNCIO_EDITAR', 'ANUNCIO_ELIMINAR']) assert.ok(ACCOES[a], a);
  for (const t of ['subscricao', 'anuncio']) assert.ok(TIPOS_ENTIDADE_AUDITORIA[t], t);
});

test('coerência com o servidor: estados e acções existem em functions/', () => {
  const modelo = readFileSync(new URL('../../../firebase/functions/subscricao/modelo.js', import.meta.url), 'utf8');
  for (const e of Object.keys(ESTADOS_SUBSCRICAO)) assert.match(modelo, new RegExp(`${e}: '${e}'`));
  const handlers = readFileSync(new URL('../../../firebase/functions/subscricao/handlers.js', import.meta.url), 'utf8');
  assert.match(handlers, /SUBSCRICAO_CANCELAR/);
  const api = readFileSync(new URL('../src/lib/api.js', import.meta.url), 'utf8');
  assert.match(api, /adminCancelarSubscricao/);
  const index = readFileSync(new URL('../../../firebase/functions/index.js', import.meta.url), 'utf8');
  assert.match(index, /exports\.adminCancelarSubscricao/);
  const esquemas = readFileSync(new URL('../../../firebase/functions/admin/esquemas.js', import.meta.url), 'utf8');
  assert.match(esquemas, /anuncio: \{\s+colecao: 'anuncios'/);
});
