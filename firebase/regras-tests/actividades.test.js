/**
 * Fase 3 - regras de actividades e segmentos (firestore.rules), contra o emulador.
 *
 *   npm run test:regras
 *
 * Os documentos usados aqui são os mesmos que a app envia (src/utils/actividadeModelo.js):
 * se mudares o modelo, muda-o também aqui e em firestore.rules.
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, Timestamp,
  collection, query, where, orderBy, limit,
} = require('firebase/firestore');

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-deeko',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => env.clearFirestore());

const como = uid => env.authenticatedContext(uid, { email: `${uid}@ex.com` }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

const agora = Date.now();
const idDe = (uid, sufixo = 'abc-123456') => `${uid}-${sufixo}`;

function actividadeValida(uid, extra = {}) {
  return {
    utilizadorId: uid, tipo: 'CORRIDA', titulo: 'Kibidi matinal',
    inicio: Timestamp.fromMillis(agora - 3600000), fim: Timestamp.fromMillis(agora - 60000),
    duracaoSeg: 3540, duracaoMin: 59, distanciaKm: 8.2, ritmoMedioSegKm: 432,
    velocidadeMediaKmH: 8.3, velocidadeMaximaKmH: 12.1, elevacaoGanhoM: 20, calorias: 480,
    splits: [{ km: 1, distanciaKm: 1, tempoSeg: 430, paceMinKm: 7.1, velocidadeKmH: 8.4, parcial: false }],
    resumoPercurso: { numPontos: 1200, numSegmentos: 3, inicio: { latitude: -8.8, longitude: 13.2 }, fim: { latitude: -8.7, longitude: 13.2 }, limites: null, polilinha: [1, 2, 3, 4] },
    percursoReduzido: false, contadoresGps: { recebidos: 1250, ficticios: 0 },
    verificacaoLocal: { valida: true, motivos: [] }, pontosEstimados: 41, origem: 'APP',
    versaoApp: '1.0.0', plataforma: 'android',
    estadoValidacao: 'PENDENTE', eliminada: false, criadoEm: serverTimestamp(),
    ...extra,
  };
}
function segmentoValido(n = 0, qtd = 3, extra = {}) {
  return { n, qtd, de: agora - 3600000, ate: agora - 3590000, pts: Array.from({ length: qtd * 5 }, (_, i) => i), ...extra };
}
const criar = (db, uid, id, extra) => setDoc(doc(db, 'actividades', id), actividadeValida(uid, extra));

describe('criar actividade', () => {
  it('o dono cria a sua (id com o seu uid)', async () => {
    await assertSucceeds(criar(como('ana'), 'ana', idDe('ana')));
  });

  it('o lote da app (documento + segmentos) passa de uma só vez', async () => {
    const db = como('ana');
    const lote = writeBatch(db);
    for (let n = 0; n < 25; n += 1) lote.set(doc(db, 'actividades', idDe('ana'), 'segmentos', String(n).padStart(3, '0')), segmentoValido(n, 500));
    lote.set(doc(db, 'actividades', idDe('ana')), actividadeValida('ana'));
    await assertSucceeds(lote.commit());
  });

  it('sem sessão: negado', async () => {
    await assertFails(criar(anonimo(), 'ana', idDe('ana')));
  });

  it('não se cria em nome de outro (id ou utilizadorId alheios)', async () => {
    await assertFails(criar(como('bruno'), 'ana', idDe('ana')));
    await assertFails(criar(como('bruno'), 'bruno', idDe('ana')));
    await assertFails(criar(como('bruno'), 'ana', idDe('bruno')));
  });

  it('um uid que é prefixo de outro não dá acesso às actividades do outro', async () => {
    await assertFails(criar(como('ana'), 'ana', 'anabela-abc-123456'));
  });

  it.each([
    ['estado já validado', { estadoValidacao: 'VALIDA' }],
    ['pontos oficiais', { pontosGanhos: 9999 }],
    ['motivos do servidor', { motivosValidacao: [] }],
    ['já eliminada', { eliminada: true }],
    ['campo desconhecido', { bonus: 1 }],
    ['criadoEm falsificado', { criadoEm: Timestamp.fromMillis(0) }],
    ['tipo inválido', { tipo: 'VOO' }],
    ['título vazio', { titulo: '' }],
    ['distância absurda', { distanciaKm: 5000 }],
    ['duração de 0', { duracaoSeg: 0 }],
    ['fim antes do início', { fim: Timestamp.fromMillis(agora - 7200000) }],
    ['fim no futuro', { fim: Timestamp.fromMillis(agora + 3600000) }],
    ['origem inválida', { origem: 'HACK' }],
    ['pontos estimados absurdos', { pontosEstimados: 99999999 }],
    ['polilinha gigante', { resumoPercurso: { numPontos: 1, numSegmentos: 1, inicio: null, fim: null, limites: null, polilinha: new Array(5000).fill(1) } }],
    ['demasiados parciais', { splits: new Array(500).fill({ km: 1 }) }],
    ['segmentos a mais', { resumoPercurso: { numPontos: 1, numSegmentos: 99, inicio: null, fim: null, limites: null, polilinha: [] } }],
  ])('recusa: %s', async (_nome, extra) => {
    await assertFails(criar(como('ana'), 'ana', idDe('ana'), extra));
  });

  it('recusa um documento sem algum campo obrigatório', async () => {
    const d = actividadeValida('ana');
    delete d.contadoresGps;
    await assertFails(setDoc(doc(como('ana'), 'actividades', idDe('ana')), d));
  });

  it('não se reescreve uma actividade existente (nem o próprio dono)', async () => {
    const db = como('ana');
    await assertSucceeds(criar(db, 'ana', idDe('ana')));
    await assertFails(criar(db, 'ana', idDe('ana'), { distanciaKm: 99 }));
  });
});

describe('ler actividades', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async contexto => {
      const db = contexto.firestore();
      await setDoc(doc(db, 'actividades', idDe('ana')), actividadeValida('ana'));
      await setDoc(doc(db, 'actividades', idDe('bruno')), actividadeValida('bruno'));
      await setDoc(doc(db, 'actividades', idDe('ana'), 'segmentos', '000'), segmentoValido());
    });
  });

  it('o dono lê a sua (também um id que ainda não existe: a "sonda" da fila de envio)', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'actividades', idDe('ana'))));
    const inexistente = await assertSucceeds(getDoc(doc(como('ana'), 'actividades', idDe('ana', 'nova-000000'))));
    expect(inexistente.exists()).toBe(false);
  });

  it('não lê as de outros, nem sem sessão', async () => {
    await assertFails(getDoc(doc(como('ana'), 'actividades', idDe('bruno'))));
    await assertFails(getDoc(doc(anonimo(), 'actividades', idDe('ana'))));
  });

  it('a lista paginada do histórico (utilizador + eliminada + início desc) é permitida só para o próprio', async () => {
    const consulta = uid => query(
      collection(como('ana'), 'actividades'),
      where('utilizadorId', '==', uid), where('eliminada', '==', false), orderBy('inicio', 'desc'), limit(20),
    );
    await assertSucceeds(getDocs(consulta('ana')));
    await assertFails(getDocs(consulta('bruno')));
    await assertFails(getDocs(collection(como('ana'), 'actividades'))); // sem filtro: pediria as dos outros
  });

  it('os segmentos lêem-se só pelo dono, em lista ordenada por n', async () => {
    await assertSucceeds(getDocs(query(collection(como('ana'), 'actividades', idDe('ana'), 'segmentos'), orderBy('n'))));
    await assertFails(getDocs(collection(como('bruno'), 'actividades', idDe('ana'), 'segmentos')));
    await assertFails(getDoc(doc(anonimo(), 'actividades', idDe('ana'), 'segmentos', '000')));
  });
});

describe('segmentos do percurso', () => {
  const seg = (db, uid, n, dados, id = idDe(uid)) => setDoc(doc(db, 'actividades', id, 'segmentos', String(n).padStart(3, '0')), dados);

  it('o dono cria segmentos válidos', async () => {
    await assertSucceeds(seg(como('ana'), 'ana', 0, segmentoValido(0, 500)));
  });

  it('não se criam segmentos no percurso de outro', async () => {
    await assertFails(seg(como('bruno'), 'ana', 0, segmentoValido()));
  });

  it.each([
    ['nº de números ≠ qtd × 5', { pts: [1, 2, 3] }],
    ['mais de 500 pontos', { qtd: 501, pts: new Array(2505).fill(0) }],
    ['campo extra', { extra: 1 }],
    ['qtd 0', { qtd: 0, pts: [] }],
    ['n fora de limites', { n: 99 }],
  ])('recusa: %s', async (_nome, extra) => {
    await assertFails(seg(como('ana'), 'ana', 0, segmentoValido(0, 3, extra)));
  });

  it('o id do segmento tem de ter 3 dígitos', async () => {
    await assertFails(setDoc(doc(como('ana'), 'actividades', idDe('ana'), 'segmentos', 'x'), segmentoValido()));
  });

  it('depois de criado é só leitura: sem alterar nem apagar', async () => {
    const db = como('ana');
    await assertSucceeds(seg(db, 'ana', 0, segmentoValido()));
    await assertFails(updateDoc(doc(db, 'actividades', idDe('ana'), 'segmentos', '000'), { pts: [1, 2, 3, 4, 5] }));
    await assertFails(deleteDoc(doc(db, 'actividades', idDe('ana'), 'segmentos', '000')));
  });
});

describe('alterar e eliminar actividade', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async contexto => {
      await setDoc(doc(contexto.firestore(), 'actividades', idDe('ana')), actividadeValida('ana', { criadoEm: Timestamp.now() }));
    });
  });
  const ref = db => doc(db, 'actividades', idDe('ana'));
  const eliminar = { eliminada: true, eliminadaEm: serverTimestamp(), actualizadoEm: serverTimestamp() };

  it('o dono pode marcá-la como eliminada', async () => {
    await assertSucceeds(updateDoc(ref(como('ana')), eliminar));
  });

  it('outro utilizador não', async () => {
    await assertFails(updateDoc(ref(como('bruno')), eliminar));
  });

  it.each([
    ['validação', { estadoValidacao: 'VALIDA' }],
    ['pontos', { pontosGanhos: 5000 }],
    ['pontos estimados', { pontosEstimados: 5000 }],
    ['distância', { distanciaKm: 1 }],
    ['título', { titulo: 'x' }],
    ['dono', { utilizadorId: 'bruno' }],
    ['reabrir (eliminada → falsa)', { eliminada: false }],
  ])('o dono não altera: %s', async (_nome, alteracao) => {
    await assertFails(updateDoc(ref(como('ana')), alteracao));
  });

  it('eliminar exige os carimbos de tempo do servidor e não se faz com mais campos', async () => {
    await assertFails(updateDoc(ref(como('ana')), { eliminada: true }));
    await assertFails(updateDoc(ref(como('ana')), { ...eliminar, estadoValidacao: 'VALIDA' }));
  });

  it('não se elimina duas vezes', async () => {
    await assertSucceeds(updateDoc(ref(como('ana')), eliminar));
    await assertFails(updateDoc(ref(como('ana')), eliminar));
  });

  it('ninguém apaga o documento (só o servidor, depois do estorno de pontos)', async () => {
    await assertFails(deleteDoc(ref(como('ana'))));
  });
});
