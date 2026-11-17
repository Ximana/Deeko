import test from 'node:test';
import assert from 'node:assert';
import {
  estadoEfectivo, expiradoPorPrazo, filtrarResgates, normalizarCodigo, podeCancelarResgate, resumirResgates, veredictoDoBalcao,
} from '../src/lib/fezada.js';
import { parceiroParaDados, parceiroParaForm, parceiroVazio, recompensaParaDados, recompensaParaForm, situacaoPatrocinio, TIPOS_PATROCINIO } from '../src/lib/entidades.js';
import { podeVer, seccaoDaRota, seccoesDe } from '../src/lib/permissoes.js';
import { ACCOES, ESTADOS_RESGATE, ROTULO_PAPEL, TIPOS_ENTIDADE_AUDITORIA } from '../src/lib/constantes.js';

const AGORA = Date.UTC(2026, 10, 5, 12, 0, 0);
const DIA = 86400e3;
const r = (extra = {}) => ({ id: 'x', codigo: 'DEEKO-ABCDE-23456', titulo: 'Desconto 10%', utilizadorNome: 'Ana S.', parceiro: { nome: 'Sportive' }, pontos: 100, estado: 'ACTIVO', validoAte: new Date(AGORA + DIA), ...extra });

test('código: aceita QR, minúsculas, espaços e sem prefixo; recusa ambíguos e tamanhos errados', () => {
  assert.strictEqual(normalizarCodigo('deeko-abcde-23456'), 'DEEKO-ABCDE-23456');
  assert.strictEqual(normalizarCodigo(' Deeko ABCDE 23456 '), 'DEEKO-ABCDE-23456');
  assert.strictEqual(normalizarCodigo('ABCDE23456'), 'DEEKO-ABCDE-23456');
  assert.strictEqual(normalizarCodigo('DEEKO-0O1IL-23456'), null);
  assert.strictEqual(normalizarCodigo('DEEKO-ABCDE'), null);
  assert.strictEqual(normalizarCodigo(undefined), null);
});

test('estado efectivo: por usar com prazo passado conta como expirado (o job corre a cada 15 min)', () => {
  const velho = r({ validoAte: new Date(AGORA - 1) });
  assert.strictEqual(expiradoPorPrazo(velho, AGORA), true);
  assert.strictEqual(estadoEfectivo(velho, AGORA), 'EXPIRADO');
  assert.strictEqual(estadoEfectivo(r(), AGORA), 'ACTIVO');
  assert.strictEqual(estadoEfectivo(r({ estado: 'UTILIZADO', validoAte: new Date(AGORA - DIA) }), AGORA), 'UTILIZADO');
  assert.strictEqual(podeCancelarResgate(r(), AGORA), true);
  assert.strictEqual(podeCancelarResgate(velho, AGORA), false);
  assert.strictEqual(podeCancelarResgate(r({ estado: 'UTILIZADO' }), AGORA), false);
});

test('lista: filtra por estado e pesquisa sem acentos em código, recompensa, parceiro e cliente; resume', () => {
  const lista = [
    r({ id: '1' }),
    r({ id: '2', estado: 'UTILIZADO', titulo: 'Água', codigo: 'DEEKO-ZZZZZ-22222', utilizadorNome: 'João P.' }),
    r({ id: '3', estado: 'CANCELADO', parceiro: { nome: 'Ginásio' } }),
    r({ id: '4', validoAte: new Date(AGORA - 1) }),
  ];
  assert.deepStrictEqual(filtrarResgates(lista, { estado: 'EXPIRADO' }, AGORA).map(x => x.id), ['4']);
  assert.deepStrictEqual(filtrarResgates(lista, { termo: 'joao' }, AGORA).map(x => x.id), ['2']);
  assert.deepStrictEqual(filtrarResgates(lista, { termo: 'ginasio' }, AGORA).map(x => x.id), ['3']);
  assert.deepStrictEqual(filtrarResgates(lista, { termo: 'zzzzz' }, AGORA).map(x => x.id), ['2']);
  assert.strictEqual(filtrarResgates(null).length, 0);
  assert.deepStrictEqual(resumirResgates(lista, AGORA), { total: 4, ACTIVO: 1, UTILIZADO: 1, CANCELADO: 1, EXPIRADO: 1, pontosActivos: 100 });
});

test('balcão: o veredicto diz porque não se entrega e só deixa confirmar o que é válido', () => {
  assert.strictEqual(veredictoDoBalcao(null), null);
  assert.strictEqual(veredictoDoBalcao({ estado: 'ACTIVO', expirado: false }).pode, true);
  assert.strictEqual(veredictoDoBalcao({ estado: 'ACTIVO', expirado: true }).pode, false);
  assert.match(veredictoDoBalcao({ estado: 'UTILIZADO' }).texto, /JÁ FOI USADO/);
  assert.strictEqual(veredictoDoBalcao({ estado: 'CANCELADO' }).pode, false);
  assert.strictEqual(veredictoDoBalcao({ estado: 'EXPIRADO' }).pode, false);
});

test('parceiro: o patrocínio faz ida-e-volta formulário/dados sem se perder nas acções rápidas', () => {
  const f = parceiroVazio();
  assert.strictEqual(parceiroParaDados(f).patrocinio.activo, false);
  assert.strictEqual(parceiroParaDados(f).patrocinio.tiposActividade, null, 'todos marcados = sem restrição');
  const doc = { nome: 'S', categoria: 'DESPORTO', estado: 'ACTIVO', logo: { cor: '#FF0000', icone: 'gift' }, patrocinio: { activo: true, inicio: null, fim: new Date(AGORA + 5 * DIA), tiposActividade: ['CORRIDA'] } };
  const form = parceiroParaForm(doc);
  assert.strictEqual(form.patrocinioActivo, true);
  assert.deepStrictEqual(form.patrocinioTipos, ['CORRIDA']);
  const dados = parceiroParaDados(form); // é o que o botão «Desactivar» reenvia
  assert.strictEqual(dados.patrocinio.activo, true);
  assert.deepStrictEqual(dados.patrocinio.tiposActividade, ['CORRIDA']);
  assert.ok(dados.patrocinio.fim);
  assert.strictEqual(TIPOS_PATROCINIO.length, 3);
});

test('patrocínio: situação para a lista (a decorrer, terminou, ainda não, parceiro inactivo, desligado)', () => {
  const p = (pat, estado = 'ACTIVO') => ({ estado, patrocinio: pat });
  assert.strictEqual(situacaoPatrocinio(p({ activo: false }), AGORA), null);
  assert.strictEqual(situacaoPatrocinio(p({ activo: true }), AGORA).tom, 'ok');
  assert.strictEqual(situacaoPatrocinio(p({ activo: true, fim: new Date(AGORA - 1) }), AGORA).rotulo, 'Patrocínio terminou');
  assert.strictEqual(situacaoPatrocinio(p({ activo: true, inicio: new Date(AGORA + DIA) }), AGORA).tom, 'info');
  assert.match(situacaoPatrocinio(p({ activo: true }, 'INACTIVO'), AGORA).rotulo, /parado/);
});

test('recompensa: stock enviado com a base lida (o servidor aplica a diferença); limite e validade vão no pedido', () => {
  const doc = { titulo: 'D', pontosNecessarios: 100, categoria: 'DESCONTOS', parceiroId: 'p', stock: 7, limitePorUtilizador: 2, validadeResgateDias: 15, estado: 'ACTIVO' };
  const f = recompensaParaForm(doc);
  assert.strictEqual(f.stockBase, '7');
  assert.strictEqual(recompensaParaDados(f).stockBase, 7);
  assert.strictEqual(recompensaParaDados(f).limitePorUtilizador, 2);
  assert.strictEqual(recompensaParaDados(f).validadeResgateDias, 15);
  const ilimitada = recompensaParaForm({ ...doc, stock: null, limitePorUtilizador: null, validadeResgateDias: undefined });
  assert.strictEqual(recompensaParaDados(ilimitada).stock, null);
  assert.strictEqual(recompensaParaDados(ilimitada).stockBase, null);
  assert.strictEqual(recompensaParaDados(ilimitada).limitePorUtilizador, null);
  assert.strictEqual(recompensaParaDados(ilimitada).validadeResgateDias, 30);
});

test('permissões: o operador de balcão só vê o Balcão; parceiros vê Balcão e Resgates; moderador nenhum', () => {
  assert.deepStrictEqual(seccoesDe({ balcao: true }).map(s => s.id), ['balcao']);
  assert.ok(podeVer({ parceiros: true }, seccaoDaRota('/resgates/')));
  assert.ok(podeVer({ parceiros: true }, seccaoDaRota('/balcao/')));
  assert.ok(!podeVer({ moderador: true }, seccaoDaRota('/balcao/')));
  assert.ok(!podeVer({ balcao: true }, seccaoDaRota('/resgates/')));
  assert.ok(!podeVer({ balcao: true }, seccaoDaRota('/parceiros/')));
});

test('constantes da Fase 10 presentes (auditoria legível, papel de balcão, estados)', () => {
  assert.ok(ACCOES.RESGATE_CANCELAR && ACCOES.OPERADOR_ADICIONAR && ACCOES.OPERADOR_REMOVER);
  assert.strictEqual(TIPOS_ENTIDADE_AUDITORIA.resgate, 'Resgates');
  assert.strictEqual(ROTULO_PAPEL.balcao, 'Balcão (parceiro)');
  assert.deepStrictEqual(Object.keys(ESTADOS_RESGATE), ['ACTIVO', 'UTILIZADO', 'CANCELADO', 'EXPIRADO']);
});
