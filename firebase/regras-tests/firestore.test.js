/**
 * Testes de segurança de firestore.rules, contra o emulador do Firestore.
 *
 *   npm run test:regras
 *
 * Cada caso diz, em português, o que a regra tem de PERMITIR ou NEGAR.
 * Quando mudares firestore.rules, muda/acrescenta aqui o caso correspondente.
 * Falhar um destes testes = há uma brecha (ou uma regra demasiado apertada).
 */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp } = require('firebase/firestore');

let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-deeko',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => env.clearFirestore());

// ---------------------------------------------------------------- utilitários
const NIF = '000999888LA041';

/** Cliente autenticado, com as "claims" que o Firebase Auth poria no token. */
const como = (uid, claims = {}) =>
  env.authenticatedContext(uid, { email: `${uid}@ex.com`, email_verified: false, ...claims }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

function perfilValido(uid, extra = {}) {
  return {
    uid, nome: 'João Pedro', email: `${uid}@ex.com`, nif: NIF, contacto: '+244923456789',
    genero: 'MASCULINO', pais: 'AO', cidade: 'Luanda',
    actividadePrincipal: 'CORRIDA', actividadesPrincipais: ['CORRIDA'], objectivo: 'MANTER_ACTIVO',
    avatarUrl: null, pesoKg: null, metodoRegisto: 'email',
    emailVerificado: false, contactoVerificado: false,
    totalActividades: 0, diasConsistentesSeguidos: 0, desafiosConcluidos: 0, saldoPontos: 0, distanciaTotalKm: 0,
    criadoEm: serverTimestamp(), actualizadoEm: serverTimestamp(),
    ...extra,
  };
}

/** Faz o registo completo (3 documentos numa escrita atómica), como a app. */
function registar(db, uid, { perfil = {}, nif = NIF, publico = {}, reserva = {} } = {}) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'utilizadores', uid), perfilValido(uid, { nif, ...perfil }));
  lote.set(doc(db, 'perfisPublicos', uid), { uid, nome: 'João Pedro', avatarUrl: null, criadoEm: serverTimestamp(), ...publico });
  lote.set(doc(db, 'nifs', nif), { uid, criadoEm: serverTimestamp(), ...reserva });
  return lote.commit();
}

/** Cria um utilizador já registado, sem passar pelas regras. */
async function existe(uid, extraPerfil = {}) {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'utilizadores', uid), perfilValido(uid, extraPerfil));
    await setDoc(doc(db, 'perfisPublicos', uid), { uid, nome: 'João Pedro', avatarUrl: null, criadoEm: serverTimestamp() });
    await setDoc(doc(db, 'nifs', extraPerfil.nif ?? NIF), { uid, criadoEm: serverTimestamp() });
  });
}

// ------------------------------------------------------------------- anónimo
describe('sem sessão', () => {
  it('não lê nem escreve em nada', async () => {
    await existe('ana');
    const db = anonimo();
    await assertFails(getDoc(doc(db, 'utilizadores', 'ana')));
    await assertFails(getDoc(doc(db, 'perfisPublicos', 'ana')));
    await assertFails(setDoc(doc(db, 'utilizadores', 'ana'), { x: 1 }));
  });
});

// ------------------------------------------------------------------- registo
describe('registo (criar perfil + perfil público + reserva de NIF)', () => {
  it('PERMITE o registo normal, atómico', async () => {
    await assertSucceeds(registar(como('joao'), 'joao'));
  });

  it('PERMITE o registo com Google e com Apple (método de registo válido)', async () => {
    await assertSucceeds(registar(como('g1', { email_verified: true }), 'g1', {
      perfil: { metodoRegisto: 'google', emailVerificado: true }, nif: '111111111LA001',
    }));
    await assertSucceeds(registar(como('a1', { email_verified: true }), 'a1', {
      perfil: { metodoRegisto: 'apple', emailVerificado: true }, nif: '222222222LA002',
    }));
  });

  it('PERMITE o registo Apple com email de reencaminhamento (Hide My Email)', async () => {
    const relay = 'abc123@privaterelay.appleid.com';
    await assertSucceeds(registar(como('a2', { email: relay, email_verified: true }), 'a2', {
      perfil: { metodoRegisto: 'apple', email: relay, emailVerificado: true }, nif: '333333333LA003',
    }));
  });

  it('NEGA um método de registo inventado', async () => {
    await assertFails(registar(como('joao'), 'joao', { perfil: { metodoRegisto: 'facebook' } }));
  });

  it('PERMITE com o contacto verificado se o token tem phone_number', async () => {
    await assertSucceeds(registar(como('joao', { phone_number: '+244923456789' }), 'joao', { perfil: { contactoVerificado: true } }));
  });

  it('PERMITE com o email verificado se o token tem email_verified', async () => {
    await assertSucceeds(registar(como('joao', { email_verified: true }), 'joao', { perfil: { emailVerificado: true } }));
  });

  it('NEGA marcar contactoVerificado sem phone_number no token (não se falsifica)', async () => {
    await assertFails(registar(como('joao'), 'joao', { perfil: { contactoVerificado: true } }));
  });

  it('NEGA marcar emailVerificado sem email_verified no token', async () => {
    await assertFails(registar(como('joao'), 'joao', { perfil: { emailVerificado: true } }));
  });

  it('NEGA dizer que o contacto NÃO está verificado quando o token prova que está', async () => {
    await assertFails(registar(como('joao', { phone_number: '+244923456789' }), 'joao', { perfil: { contactoVerificado: false } }));
  });

  it('NEGA um email diferente do da conta', async () => {
    await assertFails(registar(como('joao'), 'joao', { perfil: { email: 'outro@ex.com' } }));
  });

  it('NEGA criar o perfil de OUTRO utilizador', async () => {
    await assertFails(registar(como('mau'), 'joao'));
  });

  it('NEGA começar com pontos ou contadores diferentes de zero', async () => {
    await assertFails(registar(como('joao'), 'joao', { perfil: { saldoPontos: 100 } }));
    await assertFails(registar(como('joao'), 'joao', { perfil: { totalActividades: 5 } }));
    await assertFails(registar(como('joao'), 'joao', { perfil: { diasConsistentesSeguidos: 3 } }));
    await assertFails(registar(como('joao'), 'joao', { perfil: { distanciaTotalKm: 500 } }));
  });

  it('PERMITE o registo com as preferências por omissão, e NEGA preferências inválidas', async () => {
    const preferencias = { notificarBeneficios: true, notificacoesPush: true, notificacoesAmigos: true, usarQuilometros: true };
    await assertSucceeds(registar(como('joao'), 'joao', { perfil: { preferencias } }));
    await assertFails(registar(como('maria'), 'maria', { nif: '444444444LA004', perfil: { preferencias: { notificarBeneficios: 1 } } }));
  });

  it('NEGA campos extra (ex.: tentar ser admin)', async () => {
    await assertFails(registar(como('joao'), 'joao', { perfil: { admin: true } }));
  });

  it('NEGA dados inválidos (NIF, contacto, género, nome curto)', async () => {
    await assertFails(registar(como('a1'), 'a1', { nif: 'curto', perfil: { nif: 'curto' } }));
    await assertFails(registar(como('a2'), 'a2', { perfil: { contacto: '923456789' } })); // sem +
    await assertFails(registar(como('a3'), 'a3', { perfil: { genero: 'XPTO' } }));
    await assertFails(registar(como('a4'), 'a4', { perfil: { nome: 'Jo' } }));
  });

  it('NEGA criar o perfil sem reservar o NIF no mesmo lote', async () => {
    const db = como('joao');
    const lote = writeBatch(db);
    lote.set(doc(db, 'utilizadores', 'joao'), perfilValido('joao'));
    await assertFails(lote.commit());
  });

  it('NEGA reservar um NIF diferente do que consta do perfil (squatting de NIFs alheios)', async () => {
    const db = como('joao');
    const lote = writeBatch(db);
    lote.set(doc(db, 'utilizadores', 'joao'), perfilValido('joao'));
    lote.set(doc(db, 'nifs', NIF), { uid: 'joao', criadoEm: serverTimestamp() });
    lote.set(doc(db, 'nifs', '111222333LA999'), { uid: 'joao', criadoEm: serverTimestamp() });
    await assertFails(lote.commit());
  });

  it('NEGA reservar um NIF sozinho (sem perfil correspondente)', async () => {
    const db = como('joao');
    await assertFails(setDoc(doc(db, 'nifs', '111222333LA999'), { uid: 'joao', criadoEm: serverTimestamp() }));
  });

  it('NEGA reservar um NIF em nome de outro utilizador', async () => {
    await assertFails(registar(como('joao'), 'joao', { reserva: { uid: 'outro' } }));
  });

  it('NEGA um 2.º utilizador registar o MESMO NIF (1 conta por NIF)', async () => {
    await assertSucceeds(registar(como('joao'), 'joao'));
    await assertFails(registar(como('maria'), 'maria'));
  });

  it('o registo falhado não deixa nada para trás (atomicidade)', async () => {
    await assertSucceeds(registar(como('joao'), 'joao'));
    await assertFails(registar(como('maria'), 'maria'));
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      expect((await getDoc(doc(db, 'utilizadores', 'maria'))).exists()).toBe(false);
      expect((await getDoc(doc(db, 'perfisPublicos', 'maria'))).exists()).toBe(false);
    });
  });
});

// ---------------------------------------------------------------- leitura
describe('leitura', () => {
  beforeEach(async () => { await existe('ana'); });

  it('o dono lê o seu perfil privado', async () => {
    await assertSucceeds(getDoc(doc(como('ana'), 'utilizadores', 'ana')));
  });

  it('NEGA ler o perfil privado de outro (tem NIF e contacto)', async () => {
    await assertFails(getDoc(doc(como('maria'), 'utilizadores', 'ana')));
  });

  it('qualquer utilizador autenticado lê o perfil público', async () => {
    await assertSucceeds(getDoc(doc(como('maria'), 'perfisPublicos', 'ana')));
  });

  it('NEGA ler as reservas de NIF, até ao dono (evita descobrir NIFs)', async () => {
    await assertFails(getDoc(doc(como('ana'), 'nifs', NIF)));
  });

  it('NEGA ler os códigos de verificação de email (só Functions)', async () => {
    await assertFails(getDoc(doc(como('ana'), 'verificacoesEmail', 'abc')));
    await assertFails(setDoc(doc(como('ana'), 'verificacoesEmail', 'abc'), { verificado: true }));
  });

  it('NEGA colecções que não existem nas regras (negar por omissão)', async () => {
    await assertFails(setDoc(doc(como('ana'), 'qualquerCoisa', 'x'), { a: 1 }));
    await assertFails(getDoc(doc(como('ana'), 'actividades', 'x')));
  });
});

// ------------------------------------------------------------ actualização
describe('actualizar o perfil', () => {
  beforeEach(async () => { await existe('ana'); });
  const agora = () => serverTimestamp();

  // Como a app: perfil privado + perfil público no mesmo lote.
  const comPublico = (db, campos, publico = {}) => {
    const lote = writeBatch(db);
    lote.update(doc(db, 'utilizadores', 'ana'), { ...campos, actualizadoEm: agora() });
    if (Object.keys(publico).length) lote.update(doc(db, 'perfisPublicos', 'ana'), publico);
    return lote.commit();
  };

  it('PERMITE alterar o nome e a foto (perfil público no mesmo lote)', async () => {
    const db = como('ana');
    await assertSucceeds(comPublico(db, { nome: 'Ana Maria Costa' }, { nome: 'Ana Maria Costa' }));
    await assertSucceeds(comPublico(db, { avatarUrl: 'https://x/y.jpg' }, { avatarUrl: 'https://x/y.jpg' }));
    await assertSucceeds(comPublico(db, { avatarUrl: null }, { avatarUrl: null })); // remover a foto
  });

  it('os outros vêem a alteração: o perfil público lido por outro utilizador tem o nome e a foto novos', async () => {
    await assertSucceeds(comPublico(como('ana'), { nome: 'Ana Maria Costa', avatarUrl: 'https://x/nova.jpg' }, { nome: 'Ana Maria Costa', avatarUrl: 'https://x/nova.jpg' }));
    const lido = (await assertSucceeds(getDoc(doc(como('maria'), 'perfisPublicos', 'ana')))).data();
    expect(lido.nome).toBe('Ana Maria Costa');
    expect(lido.avatarUrl).toBe('https://x/nova.jpg');
  });

  it('NEGA alterar o nome ou a foto SEM actualizar o perfil público (ficariam diferentes)', async () => {
    const db = como('ana');
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { nome: 'Ana Maria Costa', actualizadoEm: agora() }));
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { avatarUrl: 'https://x/y.jpg', actualizadoEm: agora() }));
    await assertFails(comPublico(db, { nome: 'Ana Maria Costa' }, { nome: 'Outro Nome' }));
  });

  it('NEGA URLs de foto que não sejam https (javascript:, http:, file:)', async () => {
    const db = como('ana');
    for (const url of ['javascript:alert(1)', 'http://x/y.jpg', 'file:///data/x.jpg', 'x']) {
      await assertFails(comPublico(db, { avatarUrl: url }, { avatarUrl: url }));
    }
  });

  it('PERMITE alterar género, país, cidade, actividades e objectivo, e NEGA valores inválidos', async () => {
    const db = como('ana');
    await assertSucceeds(comPublico(db, {
      genero: 'FEMININO', pais: 'PT', cidade: 'Lisboa',
      actividadePrincipal: 'CICLISMO', actividadesPrincipais: ['CICLISMO', 'CORRIDA'], objectivo: 'COMPETIR',
    }));
    await assertFails(comPublico(db, { genero: 'XPTO' }));
    await assertFails(comPublico(db, { pais: 'ANGOLA' }));
    await assertFails(comPublico(db, { cidade: 'L' }));
    await assertFails(comPublico(db, { cidade: 'x'.repeat(61) }));
    await assertFails(comPublico(db, { actividadesPrincipais: Array(11).fill('CORRIDA') }));
    await assertFails(comPublico(db, { actividadesPrincipais: 'CORRIDA' }));
    await assertFails(comPublico(db, { objectivo: 'x'.repeat(31) }));
  });

  it('PERMITE guardar as preferências (só chaves conhecidas, só booleanos)', async () => {
    const db = como('ana');
    await assertSucceeds(comPublico(db, {
      preferencias: { notificarBeneficios: false, notificacoesPush: true, notificacoesAmigos: true, usarQuilometros: false },
    }));
    await assertSucceeds(comPublico(db, { preferencias: { notificarBeneficios: true } })); // parcial também vale
    await assertFails(comPublico(db, { preferencias: { notificarBeneficios: 'sim' } }));
    await assertFails(comPublico(db, { preferencias: { admin: true } }));
    await assertFails(comPublico(db, { preferencias: 'tudo' }));
  });

  it('PERMITE o peso entre 20 e 400 kg e NEGA fora disso', async () => {
    const db = como('ana');
    await assertSucceeds(updateDoc(doc(db, 'utilizadores', 'ana'), { pesoKg: 68, actualizadoEm: agora() }));
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { pesoKg: 5, actualizadoEm: agora() }));
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { pesoKg: 900, actualizadoEm: agora() }));
  });

  it('NEGA alterar pontos e contadores (batota)', async () => {
    const db = como('ana');
    for (const campo of ['saldoPontos', 'totalActividades', 'diasConsistentesSeguidos', 'desafiosConcluidos', 'distanciaTotalKm', 'ultimoDiaActividade', 'seqLivro']) {
      await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { [campo]: 999, actualizadoEm: agora() }));
    }
  });

  it('NEGA alterar NIF, email, contacto, uid, verificações e método de registo', async () => {
    const db = como('ana');
    const proibidos = {
      nif: '111222333LA999', email: 'novo@ex.com', contacto: '+244900000000', uid: 'outro',
      emailVerificado: true, contactoVerificado: true, metodoRegisto: 'google', criadoEm: agora(),
    };
    for (const [campo, valor] of Object.entries(proibidos)) {
      await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { [campo]: valor, actualizadoEm: agora() }));
    }
  });

  it('NEGA nome inválido e actualizadoEm falsificado', async () => {
    const db = como('ana');
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { nome: 'Jo', actualizadoEm: agora() }));
    await assertFails(updateDoc(doc(db, 'utilizadores', 'ana'), { nome: 'Ana Costa', actualizadoEm: new Date(0) }));
  });

  it('NEGA alterar o perfil de outro utilizador', async () => {
    await assertFails(updateDoc(doc(como('maria'), 'utilizadores', 'ana'), { nome: 'Hackeada', actualizadoEm: agora() }));
    await assertFails(updateDoc(doc(como('maria'), 'perfisPublicos', 'ana'), { nome: 'Hackeada' }));
  });

  it('o perfil público: o dono altera nome e avatar, nada mais', async () => {
    const db = como('ana');
    await assertSucceeds(comPublico(db, { nome: 'Ana Maria Costa', avatarUrl: null }, { nome: 'Ana Maria Costa', avatarUrl: null }));
    // sozinho (sem o privado igual) não vale: o público nunca diverge do privado
    await assertFails(updateDoc(doc(db, 'perfisPublicos', 'ana'), { nome: 'Nome Diferente' }));
    await assertFails(updateDoc(doc(db, 'perfisPublicos', 'ana'), { uid: 'outro' }));
    await assertFails(updateDoc(doc(db, 'perfisPublicos', 'ana'), { admin: true }));
  });

  it('NEGA alterar uma reserva de NIF (nem o dono)', async () => {
    await assertFails(updateDoc(doc(como('ana'), 'nifs', NIF), { uid: 'maria' }));
  });
});

// ----------------------------------------------------------- eliminar conta
describe('eliminar conta', () => {
  beforeEach(async () => { await existe('ana'); });

  it('PERMITE ao dono apagar os 3 documentos (e liberta o NIF para reutilização)', async () => {
    const db = como('ana');
    const lote = writeBatch(db);
    lote.delete(doc(db, 'utilizadores', 'ana'));
    lote.delete(doc(db, 'perfisPublicos', 'ana'));
    lote.delete(doc(db, 'nifs', NIF));
    await assertSucceeds(lote.commit());
    await assertSucceeds(registar(como('maria'), 'maria')); // o NIF voltou a estar livre
  });

  it('NEGA apagar os documentos de outro utilizador', async () => {
    const db = como('maria');
    await assertFails(deleteDoc(doc(db, 'utilizadores', 'ana')));
    await assertFails(deleteDoc(doc(db, 'perfisPublicos', 'ana')));
    await assertFails(deleteDoc(doc(db, 'nifs', NIF)));
  });
});

// ------------------------------------------------------------- dispositivos
describe('dispositivos (utilizadores/{uid}/dispositivos)', () => {
  const ID = 'instalacao-aaaa1111bbbb';
  const caminho = (db, uid = 'ana', id = ID) => doc(db, 'utilizadores', uid, 'dispositivos', id);
  const dispositivo = (extra = {}) => ({
    instalacaoId: ID, plataforma: 'android', modelo: 'Samsung SM-A546B', versaoSistema: 'Android 14', versaoApp: '0.1.0',
    fcmToken: 'token-fcm', pushActivo: true, criadoEm: serverTimestamp(), ultimoAcesso: serverTimestamp(),
    ...extra,
  });

  beforeEach(async () => { await existe('ana'); await existe('maria', { nif: '111222333LA999' }); });

  it('o dono regista, lê, actualiza e apaga o seu dispositivo', async () => {
    const db = como('ana');
    await assertSucceeds(setDoc(caminho(db), dispositivo()));
    await assertSucceeds(getDoc(caminho(db)));
    await assertSucceeds(updateDoc(caminho(db), { fcmToken: 'novo', ultimoAcesso: serverTimestamp() }));
    await assertSucceeds(deleteDoc(caminho(db)));
  });

  it('NEGA a outro utilizador ler, criar, alterar ou apagar dispositivos alheios (terminar sessões de outros)', async () => {
    await env.withSecurityRulesDisabled(ctx => setDoc(caminho(ctx.firestore()), dispositivo()));
    const db = como('maria');
    await assertFails(getDoc(caminho(db)));
    await assertFails(setDoc(caminho(db, 'ana', 'outra-instalacao-1'), dispositivo({ instalacaoId: 'outra-instalacao-1' })));
    await assertFails(updateDoc(caminho(db), { fcmToken: 'roubado', ultimoAcesso: serverTimestamp() }));
    await assertFails(deleteDoc(caminho(db)));
  });

  it('NEGA sem sessão', async () => {
    await assertFails(getDoc(caminho(anonimo())));
    await assertFails(setDoc(caminho(anonimo()), dispositivo()));
  });

  it('NEGA dados inválidos (plataforma, id diferente do documento, campos extra, timestamps falsos)', async () => {
    const db = como('ana');
    await assertFails(setDoc(caminho(db), dispositivo({ plataforma: 'windows' })));
    await assertFails(setDoc(caminho(db), dispositivo({ instalacaoId: 'outro-id-qualquer' })));
    await assertFails(setDoc(caminho(db), dispositivo({ admin: true })));
    await assertFails(setDoc(caminho(db), dispositivo({ ultimoAcesso: new Date(0) })));
    await assertFails(setDoc(caminho(db), dispositivo({ criadoEm: new Date(0) })));
    await assertFails(setDoc(caminho(db), dispositivo({ pushActivo: 'sim' })));
    await assertFails(setDoc(caminho(db), dispositivo({ fcmToken: 'x'.repeat(4097) })));
    await assertFails(setDoc(caminho(db, 'ana', 'curto'), dispositivo({ instalacaoId: 'curto' })));
  });

  it('NEGA alterar criadoEm ou instalacaoId depois de criado', async () => {
    const db = como('ana');
    await assertSucceeds(setDoc(caminho(db), dispositivo()));
    await assertFails(updateDoc(caminho(db), { criadoEm: serverTimestamp(), ultimoAcesso: serverTimestamp() }));
    await assertFails(updateDoc(caminho(db), { instalacaoId: 'outra-instalacao-1', ultimoAcesso: serverTimestamp() }));
  });

  it('o dono apaga os dispositivos ao eliminar a conta', async () => {
    const db = como('ana');
    await assertSucceeds(setDoc(caminho(db), dispositivo()));
    await assertSucceeds(deleteDoc(caminho(db)));
  });
});
