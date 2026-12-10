/**
 * Firebase simulado em memória, para testar o fluxo de autenticação/registo
 * sem rede nem módulos nativos. Replica as regras que importam:
 *  - 1 conta por email; 1 reserva por NIF (a 2.ª criação é recusada);
 *  - Google/telefone criam contas; o token tem as claims email_verified/phone_number;
 *  - Cloud Functions de verificação de email (código fixo 123456).
 */
const estado = {};
const telemetria = [];

function repor() {
  Object.assign(estado, {
    projectId: 'deeko-teste', // devolvido por getApp().options (muda-se nos testes de ambientes)
    utilizador: null, // sessão actual
    contas: [], // { uid, email, senha, providerData[], emailVerified, phone }
    docs: new Map(), // 'colecao/id' -> dados
    ouvintesAuth: new Set(),
    ouvintesDoc: new Map(), // path -> Set<fn>
    proximoUid: 1,
    googleResposta: { type: 'success', data: { idToken: 'tok', user: {} } },
    googleConta: { email: 'maria@gmail.com', nome: 'Maria Silva', foto: 'https://foto/x.jpg' },
    // Apple: 'sub' é o identificador estável; o email pode ser de reencaminhamento ("Hide My Email").
    appleSuportada: true,
    appleConta: { sub: 'apple-001', email: 'x7k2@privaterelay.appleid.com', nome: { givenName: 'Maria', familyName: 'Silva' } },
    appleCancelar: false,
    appleSemToken: false,
    appleJaAutorizou: false, // a Apple só envia o nome na 1.ª autorização
    appleEstado: 1, // 1 = AUTHORIZED
    ouvintesRevogacao: new Set(),
    revogacaoFalha: false,
    smsAutomatico: false,
    emailsVerificacao: {}, // email -> { codigo, verificado }
    sessaoSms: null,
    chamadas: [],
    funcoes: {}, // nome -> async (dados) => resposta: Cloud Functions de teste (Fase 6: participarDesafio...)
    relogio: null, // se for número, os serverTimestamp() seguintes valem esse instante (ms); senão 1970
    commits: [], // nº de operações de cada lote confirmado (writeBatch.commit)
    servidorOffline: false, // getDocFromServer lança firestore/unavailable
    falhaEscrita: null, // código de erro (ex.: 'firestore/permission-denied') para o próximo commit/escrita
    ficheiros: new Map(), // Cloudinary: caminho (com extensão) -> { uri, meta }
    midiaFalha: null, // código de erro da Function que assina o envio (ex.: 'functions/permission-denied')
    midiaEnvioHttp: null, // estado HTTP com que o Cloudinary responde ao envio (ex.: 401, 413)
    midiaPendurada: false, // o envio nunca termina (sem rede)
    instalacaoId: 'instalacao-aaaa1111bbbb',
    fcmToken: 'fcm-token-1',
    fcmFalha: false,
    permissaoPush: -1, // AuthorizationStatus: -1 por decidir, 0 negada, 1 concedida
    respostaPedidoPush: 1, // o que o utilizador responde ao pedido do sistema
    ouvintesToken: new Set(),
    ouvintesMensagem: new Set(), // onMessage (app aberta)
    ouvintesToque: new Set(), // onNotificationOpenedApp (app em 2.º plano)
    notificacaoInicial: null, // getInitialNotification (app fechada, aberta pelo toque)
    updatePasswordFalha: null,
  });
  telemetria.length = 0;
}
repor();

const tick = () => new Promise(r => setImmediate(r));
const erro = (code, message = code) => Object.assign(new Error(message), { code });

// ---------------------------------------------------------------- auth
function publicarAuth() {
  const u = estado.utilizador;
  estado.ouvintesAuth.forEach(fn => fn(u));
}
function definirSessao(conta) {
  estado.utilizador = conta
    ? {
        uid: conta.uid,
        email: conta.email ?? null,
        get displayName() {
          return conta.nome ?? null;
        },
        photoURL: conta.foto ?? null,
        get providerData() {
          return conta.providerData;
        },
        _conta: conta,
      }
    : null;
  publicarAuth();
}
function novaConta(extra) {
  const conta = { uid: `uid${estado.proximoUid++}`, providerData: [], emailVerified: false, ...extra };
  estado.contas.push(conta);
  return conta;
}

const authObj = {
  get currentUser() {
    return estado.utilizador;
  },
};

const auth = {
  getAuth: () => authObj,
  setLanguageCode: async () => {},
  connectAuthEmulator: () => {},
  onAuthStateChanged: (_a, fn) => {
    estado.ouvintesAuth.add(fn);
    setImmediate(() => estado.ouvintesAuth.has(fn) && fn(estado.utilizador));
    return () => estado.ouvintesAuth.delete(fn);
  },
  signInWithEmailAndPassword: async (_a, email, senha) => {
    const conta = estado.contas.find(c => c.email === email && c.senha === senha);
    if (!conta) throw erro('auth/invalid-credential');
    definirSessao(conta);
    return { user: estado.utilizador };
  },
  createUserWithEmailAndPassword: async (_a, email, senha) => {
    if (estado.contas.some(c => c.email === email)) throw erro('auth/email-already-in-use');
    const conta = novaConta({ email, senha, providerData: [{ providerId: 'password' }] });
    definirSessao(conta);
    return { user: estado.utilizador };
  },
  signInWithCredential: async (_a, cred) => {
    if (cred.providerId === 'google.com') {
      const g = estado.googleConta;
      let conta = estado.contas.find(c => c.email === g.email);
      if (!conta) {
        conta = novaConta({
          email: g.email, nome: g.nome, foto: g.foto, emailVerified: true,
          providerData: [{ providerId: 'google.com' }],
        });
      }
      definirSessao(conta);
      return { user: estado.utilizador };
    }
    if (cred.providerId === 'apple.com') {
      const a = estado.appleConta;
      let conta = estado.contas.find(c => c.appleSub === a.sub);
      if (!conta) {
        conta = novaConta({
          email: a.email, appleSub: a.sub, emailVerified: true,
          providerData: [{ providerId: 'apple.com', uid: a.sub }],
        });
      }
      definirSessao(conta);
      return { user: estado.utilizador };
    }
    // telefone
    const s = estado.sessaoSms;
    if (!s || (cred.code != null && cred.code !== '654321')) throw erro('auth/invalid-verification-code');
    let conta = estado.contas.find(c => c.phone === s.numero);
    if (!conta) conta = novaConta({ phone: s.numero, providerData: [{ providerId: 'phone' }] });
    definirSessao(conta);
    return { user: estado.utilizador };
  },
  linkWithCredential: async (user, cred) => {
    if (estado.contas.some(c => c.email === cred.email && c !== user._conta)) throw erro('auth/email-already-in-use');
    Object.assign(user._conta, { email: cred.email, senha: cred.senha });
    user._conta.providerData.push({ providerId: 'password' });
    definirSessao(user._conta);
    return { user: estado.utilizador };
  },
  unlink: async (user, id) => {
    user._conta.providerData = user._conta.providerData.filter(p => p.providerId !== id);
    return estado.utilizador;
  },
  reauthenticateWithCredential: async (user, cred) => {
    if (cred.providerId === 'password' && cred.senha !== user._conta.senha) throw erro('auth/invalid-credential');
  },
  getIdTokenResult: async user => {
    const c = user._conta;
    const claims = { email: c.email, email_verified: c.emailVerified };
    if (c.providerData.some(p => p.providerId === 'phone')) claims.phone_number = c.phone;
    return { claims };
  },
  getIdToken: async () => 'id-token',
  updatePassword: async (user, nova) => {
    if (estado.updatePasswordFalha) throw erro(estado.updatePasswordFalha);
    if (String(nova).length < 6) throw erro('auth/weak-password');
    user._conta.senha = nova;
    estado.chamadas.push(['updatePassword']);
  },
  updateProfile: async (user, { displayName }) => {
    if (displayName !== undefined) user._conta.nome = displayName;
  },
  sendEmailVerification: async () => {},
  sendPasswordResetEmail: async (_a, email) => {
    estado.chamadas.push(['reset', email]);
  },
  signOut: async () => definirSessao(null),
  deleteUser: async user => {
    estado.contas = estado.contas.filter(c => c !== user._conta);
    definirSessao(null);
  },
  verifyPhoneNumber: (_a, numero) => ({
    on(_evento, observador, aoErro) {
      setImmediate(() => {
        if (numero.includes('000')) return aoErro(erro('auth/invalid-phone-number'));
        estado.sessaoSms = { numero };
        if (estado.smsAutomatico) {
          observador({ state: 'verified', verificationId: 'vid', code: null });
        } else {
          observador({ state: 'sent', verificationId: 'vid' });
        }
        return undefined;
      });
    },
  }),
  EmailAuthProvider: { credential: (email, senha) => ({ providerId: 'password', email, senha }) },
  GoogleAuthProvider: { credential: idToken => ({ providerId: 'google.com', idToken }) },
  AppleAuthProvider: { credential: (token, secret) => ({ providerId: 'apple.com', token, secret }) },
  // `import auth from '@react-native-firebase/auth'` (API clássica) - só se usa para revokeToken.
  __esModule: true,
  default: () => ({
    revokeToken: async codigo => {
      estado.chamadas.push(['revokeToken', codigo]);
      if (estado.revogacaoFalha) throw erro('auth/invalid-credential', 'chave Apple não configurada');
    },
  }),
  PhoneAuthProvider: { credential: (verificationId, code) => ({ providerId: 'phone', verificationId, code }) },
};

// ----------------------------------------------------------- firestore
const ultimo = path => path.split('/').pop();
function instantaneo(path) {
  const dados = estado.docs.get(path);
  return {
    id: ultimo(path),
    ref: { path },
    exists: () => dados !== undefined,
    data: () => (dados === undefined ? undefined : { ...dados }),
    metadata: { fromCache: false, hasPendingWrites: false },
  };
}
// Documentos de uma colecção (um nível abaixo de `path`), por ordem de `campo`.
function instantaneoColecao(consulta) {
  const prefixo = `${consulta.path}/`;
  const valorDe = (d, campo) => {
    const v = campo.split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), d.data());
    return v && typeof v.toDate === 'function' ? v.toDate().getTime() : v;
  };
  // collectionGroup: todos os documentos cuja colecção-mãe tem este nome, a qualquer profundidade.
  let docs = [...estado.docs.keys()]
    .filter(k => (consulta.grupo ? k.split('/').slice(-2, -1)[0] === consulta.grupo : k.startsWith(prefixo) && !k.slice(prefixo.length).includes('/')))
    .map(instantaneo);
  (consulta.filtros ?? []).forEach(({ campo, op, valor }) => {
    docs = docs.filter(d => {
      const v = valorDe(d, campo);
      if (op === '==') return v === valor;
      if (op === '>') return v > valor;
      if (op === '<') return v < valor;
      if (op === '>=') return v >= valor;
      if (op === '<=') return v <= valor;
      return true;
    });
  });
  if (consulta.ordem) {
    const { campo, sentido } = consulta.ordem;
    docs = docs.sort((x, y) => {
      const a = valorDe(x, campo);
      const b = valorDe(y, campo);
      const c = a < b ? -1 : a > b ? 1 : 0;
      return sentido === 'desc' ? -c : c;
    });
  }
  if (consulta.depois) {
    const i = docs.findIndex(d => d.ref.path === consulta.depois.ref.path);
    docs = i === -1 ? docs : docs.slice(i + 1);
  }
  if (consulta.limite != null) docs = docs.slice(0, consulta.limite);
  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    metadata: { fromCache: !!estado.servidorOffline, hasPendingWrites: false },
  };
}
function notificar(path) {
  (estado.ouvintesDoc.get(path) ?? new Set()).forEach(fn => fn(instantaneo(path)));
  // ouvintes de colecção (`path` da colecção = pai do documento)
  const pai = path.split('/').slice(0, -1).join('/');
  (estado.ouvintesDoc.get(`colecao:${pai}`) ?? new Set()).forEach(fn => fn(fn.consulta ? instantaneoColecao(fn.consulta) : null));
  // ouvintes de collectionGroup (pelo nome da colecção-mãe)
  const nomeGrupo = pai.split('/').pop();
  if (nomeGrupo !== pai) (estado.ouvintesDoc.get(`colecao:${nomeGrupo}`) ?? new Set()).forEach(fn => fn(fn.consulta ? instantaneoColecao(fn.consulta) : null));
}
const instante = () => new Date(estado.relogio ?? 0);
const materializar = d =>
  Object.fromEntries(
    Object.entries(d).map(([k, v]) => {
      if (v && v.__ts) {
        const quando = instante();
        return [k, { toDate: () => quando }];
      }
      return [k, v];
    }),
  );
function falharSeConfigurado() {
  if (estado.falhaEscrita) {
    const codigo = estado.falhaEscrita;
    estado.falhaEscrita = null;
    throw erro(codigo);
  }
}
function aplicar(tipo, path, d) {
  if (tipo === 'set') estado.docs.set(path, materializar(d));
  if (tipo === 'update') {
    if (!estado.docs.has(path)) throw erro('firestore/not-found');
    estado.docs.set(path, { ...estado.docs.get(path), ...materializar(d) });
  }
  if (tipo === 'delete') estado.docs.delete(path);
}

const firestore = {
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => {},
  doc: (_db, ...segmentos) => ({ path: segmentos.join('/') }),
  collection: (_db, ...segmentos) => ({ path: segmentos.join('/'), colecao: true }),
  collectionGroup: (_db, nome) => ({ path: nome, grupo: nome, colecao: true }),
  query: (colecao, ...restricoes) => {
    const q = { ...colecao, filtros: [...(colecao.filtros ?? [])] };
    restricoes.forEach(r => {
      if (r.filtros) q.filtros.push(...r.filtros);
      else Object.assign(q, r);
    });
    return q;
  },
  where: (campo, op, valor) => ({ filtros: [{ campo, op, valor }] }),
  limit: n => ({ limite: n }),
  startAfter: docSnap => ({ depois: docSnap }),
  Timestamp: { fromMillis: ms => ({ toMillis: () => ms, toDate: () => new Date(ms) }) },
  orderBy: (campo, sentido = 'asc') => ({ ordem: { campo, sentido } }),
  serverTimestamp: () => ({ __ts: true }),
  onSnapshot: (ref, next) => {
    if (ref.colecao) {
      const chave = `colecao:${ref.path}`;
      const set = estado.ouvintesDoc.get(chave) ?? new Set();
      const ouvinte = Object.assign(snap => next(snap ?? instantaneoColecao(ref)), { consulta: ref });
      set.add(ouvinte);
      estado.ouvintesDoc.set(chave, set);
      setImmediate(() => set.has(ouvinte) && next(instantaneoColecao(ref)));
      return () => set.delete(ouvinte);
    }
    const set = estado.ouvintesDoc.get(ref.path) ?? new Set();
    set.add(next);
    estado.ouvintesDoc.set(ref.path, set);
    setImmediate(() => set.has(next) && next(instantaneo(ref.path)));
    return () => set.delete(next);
  },
  getDoc: async ref => instantaneo(ref.path),
  getDocFromServer: async ref => {
    if (estado.servidorOffline) throw erro('firestore/unavailable');
    return instantaneo(ref.path);
  },
  getDocs: async consulta => instantaneoColecao(consulta),
  setDoc: async (ref, d) => {
    falharSeConfigurado();
    aplicar('set', ref.path, d);
    notificar(ref.path);
  },
  updateDoc: async (ref, d) => {
    falharSeConfigurado();
    aplicar('update', ref.path, d);
    notificar(ref.path);
  },
  deleteDoc: async ref => {
    falharSeConfigurado();
    aplicar('delete', ref.path);
    notificar(ref.path);
  },
  writeBatch: () => {
    const ops = [];
    const lote = {
      set: (ref, d) => ops.push(['set', ref.path, d]),
      update: (ref, d) => ops.push(['update', ref.path, d]),
      delete: ref => ops.push(['delete', ref.path]),
      commit: async () => {
        falharSeConfigurado();
        // Regras: uma reserva de NIF só se cria uma vez - e as actividades/segmentos também
        // (o cliente não tem `update` sobre eles: reescrever um existente é recusado).
        ops.forEach(([tipo, path]) => {
          if (tipo === 'set' && (path.startsWith('nifs/') || path.startsWith('actividades/')) && estado.docs.has(path)) {
            throw erro('firestore/permission-denied');
          }
        });
        estado.commits.push(ops.length);
        const tocados = [];
        ops.forEach(([tipo, path, d]) => {
          aplicar(tipo, path, d);
          tocados.push(path);
        });
        tocados.forEach(notificar);
      },
    };
    return lote;
  },
};

// ------------------------------------------------------------- Cloudinary (ficheiros)
// Simula as 3 Functions (assinar / confirmar / apagar) e o POST directo ao Cloudinary (`fetch`). Os ficheiros ficam em
// `estado.ficheiros` com o caminho lógico (com extensão), como no servidor real.
const PASTAS_MIDIA = {
  AVATAR: 'avatares', PUBLICACAO: 'publicacoes', MATANGA_CAPA: 'matangas', EVENTO_BANNER: 'eventos', COMPROVATIVO: 'comprovativos',
};
const caminhoMidia = d => `${PASTAS_MIDIA[d.tipo]}/${d.alvoId}/${d.nome}`;
const semExtensao = c => c.replace(/\.[A-Za-z0-9]{1,5}$/, '');

const midiaFuncoes = {
  assinarUploadMidia: async d => {
    if (estado.midiaFalha) throw erro(estado.midiaFalha, 'Não tens permissão para este ficheiro.');
    const caminho = caminhoMidia(d);
    const video = /\.(mp4|mov)$/.test(d.nome);
    return {
      urlEnvio: `https://api.cloudinary.com/v1_1/fake/${video ? 'video' : 'image'}/upload`,
      campos: { public_id: semExtensao(caminho), timestamp: '1', type: d.tipo === 'COMPROVATIVO' ? 'authenticated' : 'upload', overwrite: 'false', api_key: 'k', signature: 's' },
      caminho,
    };
  },
  confirmarUploadMidia: async d => {
    const caminho = caminhoMidia(d);
    if (!estado.ficheiros.has(caminho)) throw erro('functions/failed-precondition', 'O ficheiro não foi recebido. Volta a enviá-lo.');
    const video = /\.(mp4|mov)$/.test(d.nome);
    return {
      tipo: video ? 'video' : 'imagem', caminho, url: d.tipo === 'COMPROVATIVO' ? null : `https://res.cloudinary.com/fake/${video ? 'video' : 'image'}/upload/v1/${caminho}`,
      bytes: 1000, formato: d.nome.split('.').pop(), largura: 800, altura: 600, duracaoSeg: video ? 12 : null,
    };
  },
  apagarMidia: async d => {
    if (d.nome) {
      estado.ficheiros.delete(caminhoMidia(d));
      return { resultado: 'APAGADO', apagados: 1 };
    }
    const prefixo = `avatares/${d.alvoId}/`;
    let apagados = 0;
    [...estado.ficheiros.keys()].forEach(k => {
      if (k.startsWith(prefixo) && k !== d.manter) {
        estado.ficheiros.delete(k);
        apagados += 1;
      }
    });
    return { resultado: 'APAGADO', apagados };
  },
};

/** `fetch` falso: só conhece o endpoint de envio do Cloudinary. */
const fetchFalso = async (url, opcoes = {}) => {
  if (!/^https:\/\/api\.cloudinary\.com\/v1_1\/fake\/(image|video)\/upload$/.test(url)) throw new Error(`fetch inesperado: ${url}`);
  if (estado.midiaPendurada) {
    return new Promise((_, rejeitar) => {
      opcoes.signal?.addEventListener?.('abort', () => {
        estado.chamadas.push(['cancelarEnvio', url]);
        rejeitar(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      });
    });
  }
  if (estado.midiaEnvioHttp) {
    return { ok: false, status: estado.midiaEnvioHttp, json: async () => ({ error: { message: estado.midiaEnvioHttp === 413 ? 'File size too large' : 'Invalid Signature' } }) };
  }
  const partes = Object.fromEntries(opcoes.body._parts);
  const nome = partes.file.name;
  const ext = nome.split('.').pop();
  estado.ficheiros.set(`${partes.public_id}.${ext}`, { uri: partes.file.uri, meta: { contentType: partes.file.type, campos: partes } });
  return { ok: true, status: 200, json: async () => ({ public_id: partes.public_id }) };
};

// ------------------------------------------- messaging / installations
const messaging = {
  getMessaging: () => ({}),
  AuthorizationStatus: { NOT_DETERMINED: -1, DENIED: 0, AUTHORIZED: 1, PROVISIONAL: 2 },
  getToken: async () => {
    if (estado.fcmFalha) throw erro('messaging/unknown');
    return estado.fcmToken;
  },
  onTokenRefresh: (_m, fn) => {
    estado.ouvintesToken.add(fn);
    return () => estado.ouvintesToken.delete(fn);
  },
  // Fase 8 - push: o servidor falso entrega com `receberPush` / `tocarPush` (exportados em baixo).
  onMessage: (_m, fn) => {
    estado.ouvintesMensagem.add(fn);
    return () => estado.ouvintesMensagem.delete(fn);
  },
  onNotificationOpenedApp: (_m, fn) => {
    estado.ouvintesToque.add(fn);
    return () => estado.ouvintesToque.delete(fn);
  },
  getInitialNotification: async () => {
    const n = estado.notificacaoInicial;
    estado.notificacaoInicial = null; // o FCM só a entrega uma vez
    return n;
  },
  setBackgroundMessageHandler: () => {},
  deleteToken: async () => {
    estado.chamadas.push(['deleteToken']);
    estado.fcmToken = `fcm-token-novo-${estado.chamadas.length}`;
  },
  hasPermission: async () => estado.permissaoPush,
  requestPermission: async () => {
    estado.permissaoPush = estado.respostaPedidoPush;
    return estado.permissaoPush;
  },
};
const installations = {
  getInstallations: () => ({}),
  getId: async () => estado.instalacaoId,
};

// ------------------------------------------------------------ functions
const funcoes = {
  getFunctions: () => ({}),
  connectFunctionsEmulator: () => {},
  httpsCallable: (_f, nome) => async data => {
    estado.chamadas.push([nome, data]);
    if (nome === 'enviarCodigoEmail') {
      estado.emailsVerificacao[data.email] = { codigo: '123456', verificado: false };
      return { data: { ok: true } };
    }
    if (nome === 'confirmarCodigoEmail') {
      const v = estado.emailsVerificacao[data.email];
      if (!v || v.codigo !== data.codigo) throw erro('functions/failed-precondition');
      v.verificado = true;
      return { data: { ok: true } };
    }
    if (nome === 'marcarEmailVerificado') {
      const u = estado.utilizador;
      const v = u && estado.emailsVerificacao[u.email];
      if (!v || !v.verificado) throw erro('functions/failed-precondition');
      u._conta.emailVerified = true;
      return { data: { ok: true } };
    }
    if (estado.funcoes[nome]) return { data: await estado.funcoes[nome](data) };
    if (midiaFuncoes[nome]) return { data: await midiaFuncoes[nome](data) };
    throw erro('functions/not-found');
  },
};

// --------------------------------------------------------------- apple
function AppleButton(props) {
  return require('react').createElement('AppleButton', props);
}
AppleButton.Style = { BLACK: 'Black', WHITE: 'White' };
AppleButton.Type = { CONTINUE: 'Continue' };

const apple = {
  AppleButton,
  appleAuth: {
    get isSupported() {
      return estado.appleSuportada;
    },
    Error: { CANCELED: '1001', UNKNOWN: '1000' },
    Operation: { LOGIN: 1 },
    Scope: { EMAIL: 0, FULL_NAME: 1 },
    State: { REVOKED: 0, AUTHORIZED: 1, NOT_FOUND: 2, TRANSFERRED: 3 },
    performRequest: async () => {
      if (estado.appleCancelar) throw erro('1001', 'cancelado');
      const a = estado.appleConta;
      const primeira = !estado.appleJaAutorizou;
      estado.appleJaAutorizou = true;
      return {
        identityToken: estado.appleSemToken ? null : 'identity-token',
        nonce: 'nonce-em-bruto',
        user: a.sub,
        email: a.email,
        fullName: primeira ? a.nome : null,
        authorizationCode: 'codigo-apple',
      };
    },
    getCredentialStateForUser: async () => estado.appleEstado,
    onCredentialRevoked: fn => {
      estado.ouvintesRevogacao.add(fn);
      return () => estado.ouvintesRevogacao.delete(fn);
    },
  },
};

// -------------------------------------------------------------- google
const google = {
  GoogleSignin: {
    configure: () => {},
    hasPlayServices: async () => true,
    signIn: async () => estado.googleResposta,
    signOut: async () => {},
  },
  isCancelledResponse: r => r?.type === 'cancelled',
};

// ----------------------------------------------- telemetria / app check
const analytics = {
  getAnalytics: () => ({}),
  // `screen_view` é o evento padrão dos ecrãs (o antigo `logScreenView` está obsoleto): regista-se como 'ecra'.
  logEvent: async (_a, nome, params) => { telemetria.push(nome === 'screen_view' ? ['ecra', params.screen_name] : ['evento', nome, params]); },
  setAnalyticsCollectionEnabled: async (_a, v) => { telemetria.push(['analytics-recolha', v]); },
  setUserId: async (_a, uid) => { telemetria.push(['analytics-utilizador', uid]); },
};
const crashlytics = {
  getCrashlytics: () => ({}),
  log: (_c, msg) => { telemetria.push(['crash-log', msg]); },
  recordError: (_c, erro) => { telemetria.push(['crash-erro', erro.message]); },
  setAttributes: async (_c, attrs) => { telemetria.push(['crash-attrs', attrs]); },
  setCrashlyticsCollectionEnabled: async (_c, v) => { telemetria.push(['crash-recolha', v]); },
  setUserId: async (_c, uid) => { telemetria.push(['crash-utilizador', uid]); },
};
const appCheck = {
  initializeAppCheck: async (_app, opcoes) => { telemetria.push(['appcheck', opcoes.provider.providerOptions]); },
  ReactNativeFirebaseAppCheckProvider: class { configure(o) { this.providerOptions = o; } },
};

module.exports = {
  telemetria, analytics, crashlytics, appCheck, apple,
  // simula uma escrita do SERVIDOR (Cloud Function): muda o documento e avisa quem o escuta
  escreverDoServidor(path, dados) { estado.docs.set(path, dados); notificar(path); },
  // simula um push a chegar com a app aberta / um toque numa notificação com a app em 2.º plano
  async receberPush(mensagem) { for (const fn of [...estado.ouvintesMensagem]) await fn(mensagem); },
  tocarPush(mensagem) { [...estado.ouvintesToque].forEach(fn => fn(mensagem)); },
  estado, repor, tick, app: { getApp: () => ({ options: { projectId: estado.projectId } }) }, auth, firestore, fetchFalso, messaging, installations, functions: funcoes, google,
  // utilitário: cria uma conta já registada (com perfil) para os testes
  criarContaRegistada({ email = 'ana@ex.com', senha = 'Segredo123', nif = '000111222LA041', phone } = {}) {
    const conta = novaConta({
      email, senha, nome: 'Ana', emailVerified: true,
      providerData: [{ providerId: 'password' }, ...(phone ? [{ providerId: 'phone' }] : [])], phone,
    });
    estado.docs.set(`utilizadores/${conta.uid}`, {
      uid: conta.uid, nome: 'Ana Costa', email, nif, contacto: phone ?? '+244923000111',
      genero: 'FEMININO', pais: 'AO', cidade: 'Luanda', saldoPontos: 0, totalActividades: 0,
      criadoEm: { toDate: () => new Date(0) }, actualizadoEm: { toDate: () => new Date(0) },
    });
    estado.docs.set(`perfisPublicos/${conta.uid}`, { uid: conta.uid, nome: 'Ana Costa' });
    estado.docs.set(`nifs/${nif}`, { uid: conta.uid });
    return conta;
  },
};
