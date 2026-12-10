#!/usr/bin/env node
'use strict';

/**
 * Dados de EXEMPLO (parceiros, recompensas e desafios) para ver a app preenchida quando NÃO há Cloud Functions
 * (plano gratuito/Spark): estes documentos só se criam pelo back-office -> Functions, e as regras do Firestore
 * impedem a app de os escrever. Este script escreve-os com o Admin SDK, a partir da tua máquina (grátis).
 *
 * Os documentos são construídos com os MESMOS validadores do servidor (admin/esquemas.js), por isso ficam
 * exactamente como se tivessem sido criados no back-office. Ids fixos `exemplo-...`: podes correr outra vez
 * (só cria o que não existe) e removê-los quando quiseres.
 *
 *  A) Nos EMULADORES (com `npm run emuladores` a correr):
 *     cd firebase/functions
 *     GOOGLE_CLOUD_PROJECT=deeko-dev FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/semearExemplo.js
 *
 *  B) No Firebase REAL (APK para testadores). Consola do Firebase -> Definições do projecto -> Contas de serviço ->
 *     "Gerar nova chave privada" (guarda o .json FORA do repositório e nunca o partilhes):
 *     cd firebase/functions
 *     GOOGLE_CLOUD_PROJECT=deeko-dev GOOGLE_APPLICATION_CREDENTIALS=/caminho/chave.json node scripts/semearExemplo.js
 *
 *  Opções:  --forcar   sobrescreve os que já existem        --remover   apaga os dados de exemplo
 *
 * Os desafios ficam activos 90 dias a partir de agora: volta a correr com --forcar para renovar as datas.
 */

const { ESQUEMAS } = require('../admin/esquemas');

const DIA = 24 * 60 * 60 * 1000;
const PREFIXO = 'exemplo-';

/** Dados no formato que o back-office envia às Functions (antes de validar). */
function exemplos(agora) {
  const inicio = new Date(agora - DIA);
  const fim = new Date(agora + 90 * DIA);
  return {
    parceiro: [
      { id: `${PREFIXO}sport-zone`, dados: { nome: 'Sport Zone', categoria: 'DESPORTO', descricao: 'Equipamento desportivo para todas as modalidades.', logo: { cor: '#FF073A', icone: 'dumbbell' } } },
      { id: `${PREFIXO}run-store`, dados: { nome: 'Run Store', categoria: 'CALCADO', descricao: 'Ténis de corrida e acessórios.', logo: { cor: '#2563EB', icone: 'shoe-sneaker' } } },
      { id: `${PREFIXO}bike-point`, dados: { nome: 'Bike Point', categoria: 'CICLISMO', descricao: 'Bicicletas, peças e manutenção.', logo: { cor: '#F97316', icone: 'bike' } } },
      { id: `${PREFIXO}fresh-bar`, dados: { nome: 'Fresh Bar', categoria: 'ALIMENTACAO', descricao: 'Sumos naturais e refeições saudáveis.', logo: { cor: '#7C3AED', icone: 'food-apple' } } },
    ],
    recompensa: [
      { id: `${PREFIXO}desc-10-sport-zone`, dados: { titulo: '10% de desconto na Sport Zone', descricao: 'Desconto em qualquer compra de equipamento.', condicoes: 'Válido numa única compra. Não acumula com outras promoções.', pontosNecessarios: 500, categoria: 'DESCONTOS', parceiroId: `${PREFIXO}sport-zone`, stock: 100, limitePorUtilizador: 2, validadeResgateDias: 30, estado: 'ACTIVO' } },
      { id: `${PREFIXO}desc-15-run-store`, dados: { titulo: '15% em ténis de corrida', descricao: 'Desconto em toda a gama de ténis de corrida.', condicoes: 'Apresenta o código no balcão.', pontosNecessarios: 900, categoria: 'DESCONTOS', parceiroId: `${PREFIXO}run-store`, stock: 50, limitePorUtilizador: 1, validadeResgateDias: 30, estado: 'ACTIVO' } },
      { id: `${PREFIXO}revisao-bike-point`, dados: { titulo: 'Revisão gratuita da bicicleta', descricao: 'Revisão geral de travões e mudanças.', condicoes: 'Marcação prévia. Peças não incluídas.', pontosNecessarios: 1500, categoria: 'DESCONTOS', parceiroId: `${PREFIXO}bike-point`, stock: 20, limitePorUtilizador: 1, validadeResgateDias: 60, estado: 'ACTIVO' } },
      { id: `${PREFIXO}sumo-fresh-bar`, dados: { titulo: 'Sumo natural grátis', descricao: 'Um sumo natural à escolha.', condicoes: 'Um por visita.', pontosNecessarios: 200, categoria: 'ALIMENTACAO', parceiroId: `${PREFIXO}fresh-bar`, stock: null, limitePorUtilizador: null, validadeResgateDias: 14, estado: 'ACTIVO' } },
      { id: `${PREFIXO}refeicao-fresh-bar`, dados: { titulo: 'Refeição saudável -30%', descricao: 'Desconto em refeições do menu saudável.', condicoes: 'Válido de segunda a sexta.', pontosNecessarios: 700, categoria: 'SAUDE', parceiroId: `${PREFIXO}fresh-bar`, stock: 40, limitePorUtilizador: 3, validadeResgateDias: 30, estado: 'ACTIVO' } },
    ],
    desafio: [
      { id: `${PREFIXO}10km-semana`, dados: { titulo: '10 km esta semana', descricao: 'Soma 10 km em corridas, caminhadas ou pedaladas.', tipo: 'DISTANCIA', ambito: 'INDIVIDUAL', meta: 10, tiposActividade: ['CORRIDA', 'CICLISMO', 'CAMINHADA'], inicio, fim, pontosBonus: 100, estado: 'ACTIVO' } },
      { id: `${PREFIXO}5-actividades`, dados: { titulo: '5 actividades no mês', descricao: 'Regista 5 actividades, de qualquer tipo.', tipo: 'NUMERO_ACTIVIDADES', ambito: 'INDIVIDUAL', meta: 5, tiposActividade: ['CORRIDA', 'CICLISMO', 'CAMINHADA'], inicio, fim, pontosBonus: 150, estado: 'ACTIVO' } },
      { id: `${PREFIXO}corrida-300-min`, dados: { titulo: '300 minutos a correr', descricao: 'Acumula 300 minutos de corrida.', tipo: 'TEMPO_ACTIVO', ambito: 'INDIVIDUAL', meta: 300, tiposActividade: ['CORRIDA'], inicio, fim, pontosBonus: 250, estado: 'ACTIVO' } },
    ],
  };
}

/**
 * Valida e completa os dados com os esquemas reais do servidor. Devolve [{ caminho, doc }] pela ordem certa
 * (parceiros antes das recompensas, que os referenciam). `lerDoc` serve a validação da recompensa.
 */
async function construir(agora = Date.now()) {
  const lista = exemplos(agora);
  const parceirosPorId = new Map();
  const saida = [];
  const meta = { versao: 1, criadoEm: new Date(agora), actualizadoEm: new Date(agora), actualizadoPor: 'script:semearExemplo' };

  for (const tipo of ['parceiro', 'recompensa', 'desafio']) {
    const esquema = ESQUEMAS[tipo];
    for (const { id, dados } of lista[tipo]) {
      const lerDoc = async (colecao, docId) => (colecao === 'parceiros' ? parceirosPorId.get(docId) ?? null : null);
      const normalizado = await esquema.normalizar(dados, { agora, lerDoc, antes: null });
      const doc = { ...normalizado, ...meta, exemplo: true };
      if (tipo === 'parceiro') parceirosPorId.set(id, doc);
      saida.push({ caminho: `${esquema.colecao}/${id}`, doc });
    }
  }
  return saida;
}

async function principal(argv = process.argv.slice(2)) {
  const forcar = argv.includes('--forcar');
  const remover = argv.includes('--remover');
  const projecto = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
  if (!projecto) {
    console.error('Define GOOGLE_CLOUD_PROJECT (ex.: deeko-dev). Ver o cabeçalho deste ficheiro.');
    return 1;
  }
  const emulador = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  if (!emulador && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Para o Firebase REAL define GOOGLE_APPLICATION_CREDENTIALS com a chave da conta de serviço (ver o cabeçalho).');
    return 1;
  }

  const { initializeApp } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  initializeApp({ projectId: projecto });
  const db = getFirestore();
  console.log(`> ${emulador ? 'EMULADOR' : 'FIREBASE REAL'} · projecto ${projecto}${remover ? ' · a REMOVER' : ''}`);

  const itens = await construir();
  for (const { caminho, doc } of itens) {
    const ref = db.doc(caminho);
    if (remover) {
      if ((await ref.get()).exists) { await ref.delete(); console.log(`- ${caminho}`); }
      continue;
    }
    if (!forcar && (await ref.get()).exists) { console.log(`= ${caminho} (já existe)`); continue; }
    await ref.set(doc);
    console.log(`+ ${caminho}`);
  }
  console.log('Feito.');
  return 0;
}

if (require.main === module) {
  principal().then(c => process.exit(c)).catch(e => { console.error(e); process.exit(1); });
}

module.exports = { exemplos, construir, PREFIXO };
