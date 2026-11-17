'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { criarHandlers } = require('../handlers');
const c = require('../codigo');

// Firestore mínimo em memória. A transacção só confirma as escritas se a função
// terminar sem erro - tal como o real (lançar dentro = rollback).
function criarDb() {
  const dados = new Map();
  const ref = (colecao, id) => ({ colecao, id, chave: `${colecao}/${id}` });
  const snap = chave => ({ exists: dados.has(chave), data: () => (dados.has(chave) ? { ...dados.get(chave) } : undefined) });
  return {
    dados,
    collection: colecao => ({
      doc: id => {
        const r = ref(colecao, id);
        return {
          ...r,
          get: async () => snap(r.chave),
          delete: async () => { dados.delete(r.chave); },
        };
      },
    }),
    runTransaction: async fn => {
      const pendentes = [];
      const t = {
        get: async r => snap(r.chave),
        set: (r, d) => pendentes.push(() => dados.set(r.chave, { ...d })),
        update: (r, d) => pendentes.push(() => dados.set(r.chave, { ...dados.get(r.chave), ...d })),
      };
      const resultado = await fn(t); // se lançar, nada abaixo corre (rollback)
      pendentes.forEach(aplicar => aplicar());
      return resultado;
    },
  };
}

function preparar() {
  const db = criarDb();
  const emails = [];
  const utilizadoresVerificados = [];
  let relogio = 1_000_000;
  const h = criarHandlers({
    db,
    auth: { updateUser: async (uid, dados) => utilizadoresVerificados.push([uid, dados]) },
    enviarEmail: async ({ para, codigo }) => emails.push({ para, codigo }),
    agora: () => relogio,
  });
  return { db, h, emails, utilizadoresVerificados, avancar: ms => { relogio += ms; } };
}
const pedido = (email, extra = {}) => ({ data: { email, ...extra } });
const falha = async (promessa, codigoEsperado) => {
  await assert.rejects(promessa, e => { assert.strictEqual(e.code, codigoEsperado); return true; });
};

test('enviar: gera código de 6 dígitos, envia-o e guarda só o HASH', async () => {
  const { h, db, emails } = preparar();
  assert.deepStrictEqual(await h.enviarCodigoEmail(pedido('Ana@Ex.com')), { ok: true });
  assert.strictEqual(emails.length, 1);
  assert.strictEqual(emails[0].para, 'ana@ex.com');
  assert.match(emails[0].codigo, /^\d{6}$/);
  const guardado = [...db.dados.values()][0];
  assert.ok(!JSON.stringify(guardado).includes(emails[0].codigo), 'o código nunca é guardado em claro');
  assert.strictEqual(guardado.tentativas, 0);
});

test('enviar: email inválido é recusado', async () => {
  const { h, emails } = preparar();
  await falha(h.enviarCodigoEmail(pedido('isto-nao-e-email')), 'invalid-argument');
  assert.strictEqual(emails.length, 0);
});

test('enviar: intervalo mínimo entre envios e limite por hora (e o contador sobrevive à recusa)', async () => {
  const { h, emails, avancar } = preparar();
  await h.enviarCodigoEmail(pedido('a@b.com'));
  await falha(h.enviarCodigoEmail(pedido('a@b.com')), 'resource-exhausted'); // < 45 s
  for (let i = 0; i < 4; i++) { avancar(60_000); await h.enviarCodigoEmail(pedido('a@b.com')); }
  assert.strictEqual(emails.length, 5);
  avancar(60_000);
  await falha(h.enviarCodigoEmail(pedido('a@b.com')), 'resource-exhausted'); // 6.º na mesma hora
  assert.strictEqual(emails.length, 5);
});

test('enviar: se o email falhar, devolve "unavailable"', async () => {
  const db = criarDb();
  const h = criarHandlers({ db, auth: {}, enviarEmail: async () => { throw new Error('smtp em baixo'); }, agora: () => 1 });
  const silencio = console.error; console.error = () => {};
  await falha(h.enviarCodigoEmail(pedido('a@b.com')), 'unavailable');
  console.error = silencio;
});

test('confirmar: código certo marca como verificado e invalida o hash', async () => {
  const { h, db, emails } = preparar();
  await h.enviarCodigoEmail(pedido('a@b.com'));
  assert.deepStrictEqual(await h.confirmarCodigoEmail(pedido('a@b.com', { codigo: emails[0].codigo })), { ok: true });
  const estado = [...db.dados.values()][0];
  assert.strictEqual(estado.verificado, true);
  assert.strictEqual(estado.hash, null);
  // o mesmo código não serve segunda vez
  await falha(h.confirmarCodigoEmail(pedido('a@b.com', { codigo: emails[0].codigo })), 'failed-precondition');
});

test('confirmar: as tentativas ERRADAS ficam gravadas (regressão do rollback) e bloqueiam à 5.ª', async () => {
  const { h, db, emails } = preparar();
  await h.enviarCodigoEmail(pedido('a@b.com'));
  for (let i = 1; i <= 5; i++) {
    await falha(h.confirmarCodigoEmail(pedido('a@b.com', { codigo: '000000' })), 'failed-precondition');
    assert.strictEqual([...db.dados.values()][0].tentativas, i, `tentativa ${i} tem de ficar gravada`);
  }
  // bloqueado: nem o código certo passa
  await falha(h.confirmarCodigoEmail(pedido('a@b.com', { codigo: emails[0].codigo })), 'failed-precondition');
});

test('confirmar: código expirado e email sem pedido', async () => {
  const { h, emails, avancar } = preparar();
  await falha(h.confirmarCodigoEmail(pedido('nunca@pediu.com', { codigo: '123456' })), 'failed-precondition');
  await h.enviarCodigoEmail(pedido('a@b.com'));
  avancar(c.VALIDADE_CODIGO_MS + 1);
  await falha(h.confirmarCodigoEmail(pedido('a@b.com', { codigo: emails[0].codigo })), 'failed-precondition');
});

test('marcarEmailVerificado: só com sessão, só para o email verificado, e apaga o registo', async () => {
  const { h, db, emails, utilizadoresVerificados, avancar } = preparar();
  await falha(h.marcarEmailVerificado({}), 'unauthenticated');

  await h.enviarCodigoEmail(pedido('a@b.com'));
  // ainda NÃO confirmado -> recusa
  await falha(h.marcarEmailVerificado({ auth: { uid: 'u1', token: { email: 'a@b.com' } } }), 'failed-precondition');

  await h.confirmarCodigoEmail(pedido('a@b.com', { codigo: emails[0].codigo }));
  // outra conta, com outro email, não consegue "reclamar" a verificação
  await falha(h.marcarEmailVerificado({ auth: { uid: 'u2', token: { email: 'outro@b.com' } } }), 'failed-precondition');
  assert.strictEqual(utilizadoresVerificados.length, 0);

  assert.deepStrictEqual(await h.marcarEmailVerificado({ auth: { uid: 'u1', token: { email: 'A@B.com' } } }), { ok: true });
  assert.deepStrictEqual(utilizadoresVerificados, [['u1', { emailVerified: true }]]);
  assert.strictEqual(db.dados.size, 0, 'o registo é apagado depois de usado');
  avancar(1);
});

test('marcarEmailVerificado: a verificação confirmada expira ao fim de 30 min', async () => {
  const { h, emails, avancar } = preparar();
  await h.enviarCodigoEmail(pedido('a@b.com'));
  await h.confirmarCodigoEmail(pedido('a@b.com', { codigo: emails[0].codigo }));
  avancar(c.VALIDADE_VERIFICACAO_MS + 1);
  await falha(h.marcarEmailVerificado({ auth: { uid: 'u1', token: { email: 'a@b.com' } } }), 'failed-precondition');
});
