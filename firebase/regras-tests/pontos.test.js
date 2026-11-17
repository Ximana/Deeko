/**
 * Fase 4 - regras de pontos (firestore.rules), contra o EMULADOR:   npm run test:regras
 *
 * Critério de conclusão: "é impossível a um cliente alterado ganhar pontos (testado nas
 * regras e na Function)". Aqui está a parte das regras: o cliente não escreve no livro, não
 * toca em saldo/quilómetros/contadores, não cria actividades já validadas nem com pontos, e
 * não altera as regras de pontuação. (A parte da Function: functions/test/pontos.test.js.)
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp,
  collection, query, orderBy, limit, writeBatch,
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

const como = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@ex.com`, ...claims }).firestore();
const comoAdmin = uid => como(uid, { admin: true });
const anonimo = () => env.unauthenticatedContext().firestore();
const agora = Date.now();

async function semRegras(fn) {
  await env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));
}

const movimento = (n, extra = {}) => ({
  tipo: 'GANHO_ACTIVIDADE', pontos: 100, saldoApos: 100 * n, seq: n, descricao: 'Kibidi matinal',
  actividadeId: 'ana-x', ciclo: 1, criadoEm: Timestamp.now(), ocorreuEm: Timestamp.now(), ...extra,
});

async function prepararAna() {
  await semRegras(async db => {
    await setDoc(doc(db, 'utilizadores', 'ana'), {
      uid: 'ana', nome: 'Ana Costa', email: 'ana@ex.com', nif: '000111222LA041', contacto: '+244923456789',
      genero: 'FEMININO', pais: 'AO', cidade: 'Luanda', metodoRegisto: 'email', emailVerificado: false, contactoVerificado: false,
      totalActividades: 3, diasConsistentesSeguidos: 2, desafiosConcluidos: 0, saldoPontos: 300, distanciaTotalKm: 21.5,
      criadoEm: Timestamp.now(), actualizadoEm: Timestamp.now(),
    });
    for (let n = 1; n <= 3; n += 1) await setDoc(doc(db, 'utilizadores', 'ana', 'transaccoes', `m${n}`), movimento(n));
    await setDoc(doc(db, 'utilizadores', 'ana', 'diasActivos', '2026-10-29'), { dia: '2026-10-29', n: 1, pontos: 100, km: 5 });
  });
}

describe('livro de pontos (utilizadores/{uid}/transaccoes)', () => {
  beforeEach(prepararAna);

  it('o dono lê o seu extracto, em páginas ordenadas por seq', async () => {
    const db = como('ana');
    const snap = await assertSucceeds(getDocs(query(collection(db, 'utilizadores', 'ana', 'transaccoes'), orderBy('seq', 'desc'), limit(2))));
    expect(snap.docs.map(d => d.id)).toEqual(['m3', 'm2']);
    await assertSucceeds(getDoc(doc(db, 'utilizadores', 'ana', 'transaccoes', 'm1')));
  });

  it('NEGA ler o extracto de outro utilizador, ou sem sessão', async () => {
    await assertFails(getDoc(doc(como('bruno'), 'utilizadores', 'ana', 'transaccoes', 'm1')));
    await assertFails(getDocs(collection(como('bruno'), 'utilizadores', 'ana', 'transaccoes')));
    await assertFails(getDoc(doc(anonimo(), 'utilizadores', 'ana', 'transaccoes', 'm1')));
  });

  it('NEGA ao próprio dono criar, alterar ou apagar movimentos (ganhar pontos à mão)', async () => {
    const db = como('ana');
    await assertFails(setDoc(doc(db, 'utilizadores', 'ana', 'transaccoes', 'novo'), movimento(4, { pontos: 99999, saldoApos: 99999 })));
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana', 'transaccoes', 'm1'), { pontos: 5000 }));
    await assertFails(deleteDoc(doc(db, 'utilizadores', 'ana', 'transaccoes', 'm1')));
    await assertFails(setDoc(doc(como('bruno'), 'utilizadores', 'ana', 'transaccoes', 'novo'), movimento(4)));
  });

  it('NEGA mexer nos dias de actividade (sequência e tecto diário)', async () => {
    const db = como('ana');
    await assertSucceeds(getDoc(doc(db, 'utilizadores', 'ana', 'diasActivos', '2026-10-29')));
    await assertFails(setDoc(doc(db, 'utilizadores', 'ana', 'diasActivos', '2026-10-30'), { dia: '2026-10-30', n: 1, pontos: 0, km: 0 }));
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana', 'diasActivos', '2026-10-29'), { pontos: 0 }));
    await assertFails(deleteDoc(doc(db, 'utilizadores', 'ana', 'diasActivos', '2026-10-29')));
    await assertFails(getDoc(doc(como('bruno'), 'utilizadores', 'ana', 'diasActivos', '2026-10-29')));
  });
});

describe('saldo, quilómetros e contadores (utilizadores/{uid})', () => {
  beforeEach(prepararAna);

  it('o dono lê o seu saldo e quilómetros', async () => {
    const snap = await assertSucceeds(getDoc(doc(como('ana'), 'utilizadores', 'ana')));
    expect(snap.data().saldoPontos).toBe(300);
    expect(snap.data().distanciaTotalKm).toBe(21.5);
  });

  it('NEGA ao dono alterar qualquer campo de pontos, nível ou sequência', async () => {
    const db = como('ana');
    const campos = {
      saldoPontos: 999999, distanciaTotalKm: 5000, totalActividades: 500, diasConsistentesSeguidos: 100,
      desafiosConcluidos: 50, ultimoDiaActividade: '2026-10-29', seqLivro: 0, pontosActualizadosEm: Timestamp.now(),
    };
    for (const [campo, valor] of Object.entries(campos)) {
      await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { [campo]: valor, actualizadoEm: serverTimestamp() }));
    }
    // Nem misturado com uma alteração legítima.
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { pesoKg: 70, distanciaTotalKm: 5000, actualizadoEm: serverTimestamp() }));
  });

  it('a alteração legítima de um campo editável continua a passar (sem tocar nos pontos)', async () => {
    await semRegras(db => setDoc(doc(db, 'perfisPublicos', 'ana'), { uid: 'ana', nome: 'Ana Costa', avatarUrl: null, criadoEm: Timestamp.now() }));
    await assertSucceeds(updateDoc(doc(como('ana'), 'utilizadores', 'ana'), { pesoKg: 62, actualizadoEm: serverTimestamp() }));
  });

  it('NEGA outro utilizador alterar o saldo de alguém', async () => {
    await assertFails(updateDoc(doc(como('bruno'), 'utilizadores', 'ana'), { saldoPontos: 999999 }));
  });
});

describe('actividades: o cliente não consegue ganhar pontos por aqui', () => {
  beforeEach(prepararAna);
  const base = {
    utilizadorId: 'ana', tipo: 'CORRIDA', titulo: 'Kibidi', inicio: Timestamp.fromMillis(agora - 3600000), fim: Timestamp.fromMillis(agora - 60000),
    duracaoSeg: 3540, duracaoMin: 59, distanciaKm: 8.2, ritmoMedioSegKm: 432, velocidadeMediaKmH: 8.3, velocidadeMaximaKmH: 12,
    elevacaoGanhoM: 20, calorias: 480, splits: [], percursoReduzido: false,
    resumoPercurso: { numPontos: 3, numSegmentos: 1, inicio: null, fim: null, limites: null, polilinha: [] },
    contadoresGps: { recebidos: 3, ficticios: 0 }, verificacaoLocal: { valida: true, motivos: [] }, pontosEstimados: 41,
    origem: 'APP', versaoApp: '1.0.0', plataforma: 'android', estadoValidacao: 'PENDENTE', eliminada: false, criadoEm: serverTimestamp(),
  };
  const id = 'ana-abc-123456';

  it('cria PENDENTE e sem campos do servidor', async () => {
    await assertSucceeds(setDoc(doc(como('ana'), 'actividades', id), base));
  });

  it('NEGA criar já validada, com pontos, crédito ou distância "validada"', async () => {
    const db = como('ana');
    const batota = [
      { estadoValidacao: 'VALIDA' },
      { estadoValidacao: 'SINALIZADA' },
      { pontosGanhos: 5000 },
      { motivosValidacao: [] },
      { distanciaValidadaKm: 999 },
      { credito: { ciclo: 1, valida: true, pontos: 9999, distanciaKm: 999, dia: '2026-10-29' } },
      { cicloCredito: 0 },
      { patrocinada: true },
      { revisaoAdmin: { por: 'ana', decisao: 'APROVAR' } },
    ];
    for (const extra of batota) await assertFails(setDoc(doc(db, 'actividades', `${id}-${Object.keys(extra)[0]}`), { ...base, ...extra }));
  });

  it('NEGA alterar o estado, os pontos ou o crédito depois de criada; só se pode eliminar', async () => {
    await semRegras(db => setDoc(doc(db, 'actividades', id), { ...base, criadoEm: Timestamp.now() }));
    const db = como('ana');
    for (const alteracao of [
      { estadoValidacao: 'VALIDA' }, { pontosGanhos: 9999 }, { distanciaKm: 900 }, { credito: null }, { motivosValidacao: [] },
      { cicloCredito: 0 }, { distanciaValidadaKm: 900 },
    ]) {
      await assertFails(updateDoc(doc(db, 'actividades', id), alteracao));
    }
    await assertSucceeds(updateDoc(doc(db, 'actividades', id), { eliminada: true, eliminadaEm: serverTimestamp(), actualizadoEm: serverTimestamp() }));
    // E não volta atrás (senão eliminar + restaurar daria para repetir o crédito).
    await assertFails(updateDoc(doc(db, 'actividades', id), { eliminada: false, eliminadaEm: serverTimestamp(), actualizadoEm: serverTimestamp() }));
  });

  it('NEGA apagar uma actividade (a lápide impede recriá-la e ganhar outra vez)', async () => {
    await semRegras(db => setDoc(doc(db, 'actividades', id), { ...base, criadoEm: Timestamp.now(), eliminada: true }));
    await assertFails(deleteDoc(doc(como('ana'), 'actividades', id)));
    // Reescrever uma que já existe = update, que as regras recusam.
    await assertFails(setDoc(doc(como('ana'), 'actividades', id), base));
  });

  it('o mesmo documento reenviado (5 vezes) só entra a primeira', async () => {
    const db = como('ana');
    await assertSucceeds(setDoc(doc(db, 'actividades', id), base));
    for (let i = 0; i < 4; i += 1) {
      const lote = writeBatch(db);
      lote.set(doc(db, 'actividades', id), base);
      await assertFails(lote.commit());
    }
  });
});

describe('configuracao/regrasPontuacao', () => {
  const regras = { versao: 2, pontosPorKm: { CORRIDA: 25, CICLISMO: 10, CAMINHADA: 20 }, pontosPorMinuto: 1, limites: { pontosMaxPorDia: 3000 } };

  it('qualquer autenticado lê; anónimo não', async () => {
    await semRegras(db => setDoc(doc(db, 'configuracao', 'regrasPontuacao'), regras));
    await assertSucceeds(getDoc(doc(como('ana'), 'configuracao', 'regrasPontuacao')));
    await assertFails(getDoc(doc(anonimo(), 'configuracao', 'regrasPontuacao')));
  });

  it('NEGA a utilizadores normais escreverem (mesmo o dono de uma conta)', async () => {
    await assertFails(setDoc(doc(como('ana'), 'configuracao', 'regrasPontuacao'), regras));
    await assertFails(setDoc(doc(como('ana', { admin: false }), 'configuracao', 'regrasPontuacao'), regras));
    await assertFails(setDoc(doc(anonimo(), 'configuracao', 'regrasPontuacao'), regras));
  });

  it('NEGA ao administrador escrever directamente (Fase 5: só a Function adminGuardarRegras, que audita)', async () => {
    // Uma escrita directa não deixaria rasto na auditoria: nem os administradores a podem fazer.
    await assertFails(setDoc(doc(comoAdmin('chefe'), 'configuracao', 'regrasPontuacao'), regras));
    await semRegras(db => setDoc(doc(db, 'configuracao', 'regrasPontuacao'), regras));
    await assertFails(updateDoc(doc(comoAdmin('chefe'), 'configuracao', 'regrasPontuacao'), { pontosPorMinuto: 2 }));
    await assertFails(deleteDoc(doc(comoAdmin('chefe'), 'configuracao', 'regrasPontuacao')));
  });
});
