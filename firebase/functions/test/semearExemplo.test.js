'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { construir, PREFIXO } = require('../scripts/semearExemplo');

test('os dados de exemplo passam nos validadores REAIS do servidor (ficam como se criados no back-office)', async () => {
  const itens = await construir(Date.UTC(2026, 10, 22));
  const por = c => itens.filter(i => i.caminho.startsWith(`${c}/`));
  assert.strictEqual(por('parceiros').length, 4);
  assert.strictEqual(por('recompensas').length, 5);
  assert.strictEqual(por('desafios').length, 3);
});

test('tudo fica ACTIVO (a app só lê estado ACTIVO), com ids de exemplo e metadados', async () => {
  const itens = await construir(Date.UTC(2026, 10, 22));
  for (const { caminho, doc } of itens) {
    assert.ok(caminho.split('/')[1].startsWith(PREFIXO), caminho);
    assert.strictEqual(doc.estado, 'ACTIVO', caminho);
    assert.strictEqual(doc.versao, 1);
    assert.ok(doc.criadoEm instanceof Date && doc.actualizadoEm instanceof Date);
    assert.strictEqual(doc.exemplo, true);
  }
});

test('recompensas apontam para parceiros que existem; desafios estão em vigor', async () => {
  const agora = Date.UTC(2026, 10, 22);
  const itens = await construir(agora);
  const parceiros = new Set(itens.filter(i => i.caminho.startsWith('parceiros/')).map(i => i.caminho.split('/')[1]));
  for (const { doc } of itens.filter(i => i.caminho.startsWith('recompensas/'))) assert.ok(parceiros.has(doc.parceiroId), doc.parceiroId);
  for (const { doc } of itens.filter(i => i.caminho.startsWith('desafios/'))) {
    assert.ok(doc.inicio.getTime() <= agora && doc.fim.getTime() > agora, 'desafio em vigor');
    assert.ok(doc.unidade);
  }
});

test('o parceiro de exemplo não patrocina e a recompensa sem stock fica ilimitada (null)', async () => {
  const itens = await construir();
  assert.ok(itens.filter(i => i.caminho.startsWith('parceiros/')).every(i => i.doc.patrocinioActivo === false));
  assert.strictEqual(itens.find(i => i.caminho.endsWith('sumo-fresh-bar')).doc.stock, null);
});

test('os ícones dos parceiros existem em MaterialCommunityIcons (o que a app desenha)', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const mapa = path.resolve(__dirname, '../../../apps/mobile/node_modules/react-native-vector-icons/dist/glyphmaps/MaterialCommunityIcons.json');
  if (!fs.existsSync(mapa)) return; // app sem node_modules (CI das functions): ignora
  const glifos = JSON.parse(fs.readFileSync(mapa, 'utf8'));
  const itens = await construir();
  for (const { caminho, doc } of itens.filter(i => i.caminho.startsWith('parceiros/'))) {
    assert.ok(doc.logo.icone in glifos, `${caminho}: ícone "${doc.logo.icone}" não existe`);
  }
});
