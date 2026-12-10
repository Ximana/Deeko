'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServicoCloudinary } = require('../cloudinary/servico');
const { criarHandlersCloudinary } = require('../cloudinary/handlers');
const { criarAdaptadorCloudinary } = require('../cloudinary/adaptador');
const C = require('../cloudinary/modelo');

const AGORA = Date.UTC(2026, 10, 18, 12, 0, 0);

/** Adaptador falso: guarda os ficheiros em memória (`chave = tipo-de-recurso|entrega|public_id`). */
function criarCloudinaryFalso({ configurado = true } = {}) {
  const f = new Map();
  const k = (id, o) => `${o.recurso}|${o.entrega}|${id}`;
  return {
    f,
    chamadas: [],
    configurado: () => configurado,
    cloudName: () => 'demo',
    assinar(params) { return { assinatura: `sig(${Object.keys(params).sort().join(',')})`, apiKey: 'chave' }; },
    async recurso(id, o) { return f.get(k(id, o)) ?? null; },
    async apagar(id, o) { this.chamadas.push(['apagar', id]); f.delete(k(id, o)); },
    async listar(prefixo, o) { return [...f.keys()].filter(x => x.startsWith(`${o.recurso}|${o.entrega}|${prefixo}`)).map(x => x.split('|')[2]); },
    async apagarPrefixo(prefixo) { this.chamadas.push(['prefixo', prefixo]); for (const x of [...f.keys()]) if (x.split('|')[2].startsWith(prefixo)) f.delete(x); },
    urlPrivado: (id, formato) => `https://api.cloudinary.com/v1_1/demo/image/download?public_id=${id}&format=${formato}&signature=x`,
    /** Simula o que o Cloudinary guarda depois de o telemóvel enviar. */
    colocar(id, { recurso = 'image', entrega = 'upload', formato = 'jpg', bytes = 1000 } = {}) {
      f.set(k(id, { recurso, entrega }), { bytes, formato, largura: 800, altura: 600, duracaoSeg: recurso === 'video' ? 12 : null, url: `https://res.cloudinary.com/demo/${recurso}/upload/v1/${id}.${formato}`, versao: 1, publicId: id });
    },
  };
}

function montar(opcoes) {
  const bd = criarBd();
  const cloudinary = criarCloudinaryFalso(opcoes);
  const servico = criarServicoCloudinary({ db: bd, cloudinary, agora: () => AGORA, log: { warn() {}, info() {} } });
  return { bd, cloudinary, servico };
}
const codigo = async p => { try { await p; return null; } catch (e) { return e.code; } };

// ------------------------------------------------------------------ modelo
test('modelo: nomes por tipo seguem o padrão do antigo storage.rules', () => {
  assert.throws(() => C.validarPedido({ tipo: 'AVATAR', alvoId: 'u1', nome: 'foto.jpg' }), /nome/);
  assert.throws(() => C.validarPedido({ tipo: 'XPTO', alvoId: 'u1', nome: 'a.jpg' }), /tipo/);
  assert.throws(() => C.validarPedido({ tipo: 'AVATAR', alvoId: '../x', nome: 'avatar_1730000000000.jpg' }), /alvoId/);
  assert.throws(() => C.validarPedido({ tipo: 'AVATAR', alvoId: 'u1', nome: 'avatar_1730000000000.jpg', tamanho: -1 }), /tamanho/);
  assert.equal(C.validarPedido({ tipo: 'AVATAR', alvoId: 'u1', nome: 'avatar_1730000000000.jpg' }).nome, 'avatar_1730000000000.jpg');
  assert.equal(C.validarPedido({ tipo: 'AVATAR', alvoId: 'u1' }, { exigirNome: false }).nome, null);
});

test('modelo: regras por ficheiro (vídeo, foto, comprovativo privado)', () => {
  assert.deepEqual(
    (({ recurso, entrega, maxBytes }) => ({ recurso, entrega, maxBytes }))(C.regrasDoFicheiro('PUBLICACAO', 'video_a1b2c3.mov')),
    { recurso: 'video', entrega: 'upload', maxBytes: 50 * 1024 * 1024 },
  );
  assert.equal(C.regrasDoFicheiro('PUBLICACAO', 'foto_a1b2c3.jpeg').maxBytes, 5 * 1024 * 1024);
  assert.equal(C.regrasDoFicheiro('COMPROVATIVO', 'comprovativo_1730000000000.pdf').entrega, 'authenticated');
  assert.equal(C.regrasDoFicheiro('AVATAR', 'avatar_1730000000000.jpg').entrega, 'upload');
});

test('modelo: public_id e caminho', () => {
  assert.equal(C.publicIdDe('publicacoes/ana-1/foto_abc123.jpg'), 'publicacoes/ana-1/foto_abc123');
  assert.equal(C.caminhoDePublicId('a/b', 'jpg'), 'a/b.jpg');
  assert.equal(C.mimeDoFormato('jpeg'), 'image/jpeg');
  assert.equal(C.mimeDoFormato('pdf'), 'application/pdf');
});

test('modelo: URLs só do Cloudinary deste projecto e deste ficheiro', () => {
  const ok = { cloudName: 'demo', recurso: 'image', caminho: 'a/b.jpg' };
  assert.ok(C.urlDoCaminho('https://res.cloudinary.com/demo/image/upload/v12/a/b.jpg', ok));
  assert.ok(C.urlDoCaminho('https://res.cloudinary.com/demo/image/upload/a/b.jpg', ok));
  for (const mau of ['http://res.cloudinary.com/demo/image/upload/v12/a/b.jpg', 'https://res.cloudinary.com/x/image/upload/v12/a/b.jpg',
    'https://res.cloudinary.com/demo/image/upload/w_10/a/b.jpg', 'https://res.cloudinary.com/demo/image/upload/v12/a/b.jpg?x=1',
    'https://res.cloudinary.com/demo/image/upload/v12/a/c.jpg', 'https://evil.com/demo/image/upload/a/b.jpg', null]) {
    assert.equal(C.urlDoCaminho(mau, ok), false, String(mau));
  }
  assert.equal(C.urlDoCaminho('https://res.cloudinary.com/demo/image/upload/a/b.jpg', { ...ok, cloudName: '' }), false);
  assert.ok(C.urlNoPrefixo('https://res.cloudinary.com/demo/image/upload/v1/matangas/m1/capa_1.jpg', { cloudName: 'demo', prefixo: 'matangas/m1/capa_' }));
  assert.equal(C.urlNoPrefixo('https://res.cloudinary.com/demo/image/upload/v1/matangas/m1/x/capa_1.jpg', { cloudName: 'demo', prefixo: 'matangas/m1/capa_' }), false);
});

// ------------------------------------------------------------------ assinar: quem pode enviar o quê
test('assinar: avatar só do próprio; devolve assinatura sem substituição e com formatos limitados', async () => {
  const { servico } = montar();
  const nome = 'avatar_1730000000000.jpg';
  const r = await servico.assinarUpload('u1', { tipo: 'AVATAR', alvoId: 'u1', nome });
  assert.equal(r.caminho, `avatares/u1/${nome}`);
  assert.equal(r.urlEnvio, 'https://api.cloudinary.com/v1_1/demo/image/upload');
  assert.equal(r.campos.public_id, `avatares/u1/avatar_1730000000000`);
  assert.equal(r.campos.overwrite, 'false');
  assert.equal(r.campos.type, 'upload');
  assert.equal(r.campos.allowed_formats, 'jpg,png,webp');
  assert.equal(r.campos.timestamp, String(AGORA / 1000));
  assert.equal(r.campos.api_key, 'chave');
  assert.ok(r.campos.signature);
  assert.equal(await codigo(servico.assinarUpload('u2', { tipo: 'AVATAR', alvoId: 'u1', nome })), 'permission-denied');
});

test('assinar: vídeo de publicação usa o endpoint de vídeo; id tem de começar pelo uid', async () => {
  const { servico } = montar();
  const r = await servico.assinarUpload('ana', { tipo: 'PUBLICACAO', alvoId: 'ana-d1', nome: 'video_a1b2c3.mp4' });
  assert.equal(r.urlEnvio, 'https://api.cloudinary.com/v1_1/demo/video/upload');
  assert.equal(r.campos.allowed_formats, 'mp4,mov');
  assert.equal(await codigo(servico.assinarUpload('ana', { tipo: 'PUBLICACAO', alvoId: 'rui-d1', nome: 'foto_a1b2c3.jpg' })), 'permission-denied');
  assert.equal(await codigo(servico.assinarUpload('ana', { tipo: 'PUBLICACAO', alvoId: 'ana', nome: 'foto_a1b2c3.jpg' })), 'permission-denied');
});

test('assinar: tamanho declarado excessivo é recusado já (sem envio inútil)', async () => {
  const { servico } = montar();
  const pedido = { tipo: 'AVATAR', alvoId: 'u1', nome: 'avatar_1730000000000.jpg' };
  assert.equal(await codigo(servico.assinarUpload('u1', { ...pedido, tamanho: 3 * 1024 * 1024 })), 'invalid-argument');
  assert.ok(await servico.assinarUpload('u1', { ...pedido, tamanho: 100 * 1024 }));
});

test('assinar: capa da Matanga — gestor sim; membro não; criador antes de a Matanga existir também', async () => {
  const { servico, bd } = montar();
  const pedido = id => ({ tipo: 'MATANGA_CAPA', alvoId: id, nome: 'capa_1730000000000.jpg' });
  // a criar (ainda não existe)
  assert.ok(await servico.assinarUpload('ana', pedido('ana-m1-abcdef')));
  assert.equal(await codigo(servico.assinarUpload('rui', pedido('ana-m1-abcdef'))), 'permission-denied');
  // existe
  bd.escrever('matangas/ana-m1-abcdef', { nome: 'M' });
  bd.escrever('matangas/ana-m1-abcdef/kamones/ana', { papel: 'DONO' });
  bd.escrever('matangas/ana-m1-abcdef/kamones/bia', { papel: 'ADMIN' });
  bd.escrever('matangas/ana-m1-abcdef/kamones/rui', { papel: 'MEMBRO' });
  assert.ok(await servico.assinarUpload('ana', pedido('ana-m1-abcdef')));
  assert.ok(await servico.assinarUpload('bia', pedido('ana-m1-abcdef')));
  assert.equal(await codigo(servico.assinarUpload('rui', pedido('ana-m1-abcdef'))), 'permission-denied');
});

test('assinar: banner do evento só do organizador', async () => {
  const { servico } = montar();
  const nome = 'banner_1730000000000.jpg';
  assert.ok(await servico.assinarUpload('ana', { tipo: 'EVENTO_BANNER', alvoId: 'ana-e1-abcdef', nome }));
  assert.equal(await codigo(servico.assinarUpload('rui', { tipo: 'EVENTO_BANNER', alvoId: 'ana-e1-abcdef', nome })), 'permission-denied');
});

test('assinar: comprovativo — só transferência por pagar do próprio; é PRIVADO (authenticated)', async () => {
  const { servico, bd } = montar();
  const pedido = { tipo: 'COMPROVATIVO', alvoId: 'ana-p1', nome: 'comprovativo_1730000000000.jpg' };
  assert.equal(await codigo(servico.assinarUpload('ana', pedido)), 'failed-precondition'); // pagamento não existe
  bd.escrever('pagamentos/ana-p1', { utilizadorId: 'ana', metodo: 'TRANSFERENCIA', estado: 'PENDENTE' });
  const r = await servico.assinarUpload('ana', pedido);
  assert.equal(r.campos.type, 'authenticated');
  assert.equal(r.campos.allowed_formats, 'jpg,png,webp,pdf');
  assert.equal(await codigo(servico.assinarUpload('rui', pedido)), 'permission-denied');
  bd.escrever('pagamentos/ana-p1', { utilizadorId: 'ana', metodo: 'MULTICAIXA_EXPRESS', estado: 'PENDENTE' });
  assert.equal(await codigo(servico.assinarUpload('ana', pedido)), 'failed-precondition');
  bd.escrever('pagamentos/ana-p1', { utilizadorId: 'ana', metodo: 'TRANSFERENCIA', estado: 'PAGO' });
  assert.equal(await codigo(servico.assinarUpload('ana', pedido)), 'failed-precondition');
});

test('assinar: sem Cloudinary configurado, falha de forma clara', async () => {
  const { servico } = montar({ configurado: false });
  assert.equal(await codigo(servico.assinarUpload('u1', { tipo: 'AVATAR', alvoId: 'u1', nome: 'avatar_1730000000000.jpg' })), 'failed-precondition');
});

// ------------------------------------------------------------------ confirmar
test('confirmar: devolve caminho e URL canónicos (formato real do Cloudinary)', async () => {
  const { servico, cloudinary } = montar();
  cloudinary.colocar('publicacoes/ana-d1/foto_abc123', { formato: 'jpg', bytes: 2000 });
  const r = await servico.confirmarUpload('ana', { tipo: 'PUBLICACAO', alvoId: 'ana-d1', nome: 'foto_abc123.jpeg' });
  assert.equal(r.caminho, 'publicacoes/ana-d1/foto_abc123.jpg'); // .jpeg -> .jpg
  assert.equal(r.url, 'https://res.cloudinary.com/demo/image/upload/v1/publicacoes/ana-d1/foto_abc123.jpg');
  assert.equal(r.tipo, 'imagem');
  assert.equal(r.contentType, 'image/jpeg');
  assert.ok(C.urlDoCaminho(r.url, { cloudName: 'demo', recurso: 'image', caminho: r.caminho }));
});

test('confirmar: vídeo devolve duração', async () => {
  const { servico, cloudinary } = montar();
  cloudinary.colocar('publicacoes/ana-d1/video_abc123', { recurso: 'video', formato: 'mp4', bytes: 9 * 1024 * 1024 });
  const r = await servico.confirmarUpload('ana', { tipo: 'PUBLICACAO', alvoId: 'ana-d1', nome: 'video_abc123.mp4' });
  assert.equal(r.tipo, 'video');
  assert.equal(r.duracaoSeg, 12);
});

test('confirmar: ficheiro grande demais é APAGADO e recusado', async () => {
  const { servico, cloudinary } = montar();
  cloudinary.colocar('avatares/u1/avatar_1730000000000', { bytes: 3 * 1024 * 1024 });
  assert.equal(await codigo(servico.confirmarUpload('u1', { tipo: 'AVATAR', alvoId: 'u1', nome: 'avatar_1730000000000.jpg' })), 'failed-precondition');
  assert.equal(cloudinary.f.size, 0);
});

test('confirmar: formato fora do permitido é APAGADO e recusado', async () => {
  const { servico, cloudinary } = montar();
  cloudinary.colocar('avatares/u1/avatar_1730000000000', { formato: 'gif' });
  assert.equal(await codigo(servico.confirmarUpload('u1', { tipo: 'AVATAR', alvoId: 'u1', nome: 'avatar_1730000000000.jpg' })), 'failed-precondition');
  assert.equal(cloudinary.f.size, 0);
});

test('confirmar: ficheiro que não chegou; e quem não tem permissão', async () => {
  const { servico, cloudinary } = montar();
  const pedido = { tipo: 'AVATAR', alvoId: 'u1', nome: 'avatar_1730000000000.jpg' };
  assert.equal(await codigo(servico.confirmarUpload('u1', pedido)), 'failed-precondition');
  cloudinary.colocar('avatares/u1/avatar_1730000000000');
  assert.equal(await codigo(servico.confirmarUpload('u2', pedido)), 'permission-denied');
  assert.ok(cloudinary.f.size === 1); // o de outro não foi tocado
});

test('confirmar: comprovativo privado não devolve URL; PDF aceite', async () => {
  const { servico, cloudinary, bd } = montar();
  bd.escrever('pagamentos/ana-p1', { utilizadorId: 'ana', metodo: 'TRANSFERENCIA', estado: 'PENDENTE' });
  cloudinary.colocar('comprovativos/ana-p1/comprovativo_1730000000000', { entrega: 'authenticated', formato: 'pdf' });
  const r = await servico.confirmarUpload('ana', { tipo: 'COMPROVATIVO', alvoId: 'ana-p1', nome: 'comprovativo_1730000000000.pdf' });
  assert.equal(r.url, null);
  assert.equal(r.tipo, 'documento');
  assert.equal(r.contentType, 'application/pdf');
});

// ------------------------------------------------------------------ apagar
test('apagar: um ficheiro (capa antiga) com a permissão de quem o gere', async () => {
  const { servico, cloudinary, bd } = montar();
  bd.escrever('matangas/ana-m1-abcdef', {});
  bd.escrever('matangas/ana-m1-abcdef/kamones/ana', { papel: 'DONO' });
  cloudinary.colocar('matangas/ana-m1-abcdef/capa_1730000000000');
  const pedido = { tipo: 'MATANGA_CAPA', alvoId: 'ana-m1-abcdef', nome: 'capa_1730000000000.jpg' };
  assert.equal(await codigo(servico.apagarMidia('rui', pedido)), 'permission-denied');
  assert.equal(cloudinary.f.size, 1);
  await servico.apagarMidia('ana', pedido);
  assert.equal(cloudinary.f.size, 0);
  await servico.apagarMidia('ana', pedido); // já não existe: sem erro
});

test('apagar avatares: todos, ou todos excepto `manter`; nunca os de outro', async () => {
  const { servico, cloudinary } = montar();
  ['avatar_1730000000001', 'avatar_1730000000002', 'avatar_1730000000003'].forEach(n => cloudinary.colocar(`avatares/u1/${n}`));
  cloudinary.colocar('avatares/u2/avatar_1730000000001');
  const r = await servico.apagarMidia('u1', { tipo: 'AVATAR', alvoId: 'u1', manter: 'avatares/u1/avatar_1730000000003.jpg' });
  assert.equal(r.apagados, 2);
  assert.equal(cloudinary.f.size, 2);
  assert.equal(await codigo(servico.apagarMidia('u1', { tipo: 'AVATAR', alvoId: 'u2' })), 'permission-denied');
  assert.equal(await codigo(servico.apagarMidia('u1', { tipo: 'AVATAR', alvoId: 'u1', manter: 'avatares/u2/avatar_1730000000001.jpg' })), 'invalid-argument');
  await servico.apagarMidia('u1', { tipo: 'AVATAR', alvoId: 'u1' });
  assert.equal(cloudinary.f.size, 1);
  assert.ok([...cloudinary.f.keys()][0].includes('avatares/u2/'));
});

test('apagar: comprovativos nunca a partir da app; sem nome fora dos avatares é inválido', async () => {
  const { servico } = montar();
  assert.equal(await codigo(servico.apagarMidia('ana', { tipo: 'COMPROVATIVO', alvoId: 'ana-p1', nome: 'comprovativo_1730000000000.jpg' })), 'permission-denied');
  assert.equal(await codigo(servico.apagarMidia('ana', { tipo: 'PUBLICACAO', alvoId: 'ana-d1' })), 'invalid-argument');
});

// ------------------------------------------------------------------ ligações
test('bucket.deleteFiles apaga por prefixo (limpeza de publicações/Matangas)', async () => {
  const { servico, cloudinary } = montar();
  cloudinary.colocar('publicacoes/ana-d1/foto_abc123');
  cloudinary.colocar('publicacoes/ana-d1/video_abc123', { recurso: 'video', formato: 'mp4' });
  cloudinary.colocar('publicacoes/ana-d2/foto_abc123');
  await servico.bucket.deleteFiles({ prefix: 'publicacoes/ana-d1/' });
  assert.equal(cloudinary.f.size, 1);
});

test('armazenamento dos pagamentos: verificar, URL temporário e apagar', async () => {
  const { servico, cloudinary } = montar();
  const a = servico.armazenamentoPagamentos;
  assert.deepEqual(await a.verificar('comprovativos/ana-p1/comprovativo_1730000000000.jpg'), { existe: false });
  cloudinary.colocar('comprovativos/ana-p1/comprovativo_1730000000000', { entrega: 'authenticated', formato: 'jpg', bytes: 4321 });
  assert.deepEqual(await a.verificar('comprovativos/ana-p1/comprovativo_1730000000000.jpeg'), { existe: true, contentType: 'image/jpeg', size: 4321 });
  assert.match(await a.urlDownload('comprovativos/ana-p1/comprovativo_1730000000000.jpg'), /download\?public_id=comprovativos\/ana-p1\/comprovativo_1730000000000&format=jpg/);
  assert.equal(await codigo(a.urlDownload('comprovativos/ana-p1/inexistente_1730000000000.jpg')), 'not-found');
  await a.apagarPrefixo('comprovativos/ana-p1/');
  assert.deepEqual(await a.verificar('comprovativos/ana-p1/comprovativo_1730000000000.jpg'), { existe: false });
});

test('handlers: exigem sessão', async () => {
  const { servico } = montar();
  const h = criarHandlersCloudinary({ servico });
  assert.equal(await codigo(h.assinarUploadMidia({ data: {} })), 'unauthenticated');
  assert.equal(await codigo(h.confirmarUploadMidia({ data: {} })), 'unauthenticated');
  assert.equal(await codigo(h.apagarMidia({ data: {} })), 'unauthenticated');
  const r = await h.assinarUploadMidia({ auth: { uid: 'u1' }, data: { tipo: 'AVATAR', alvoId: 'u1', nome: 'avatar_1730000000000.jpg' } });
  assert.ok(r.campos.signature);
});

// ------------------------------------------------------------------ adaptador (SDK falso)
test('adaptador: usa a configuração a cada chamada, trata 404 e apaga por prefixo em todas as combinações', async () => {
  const chamadas = [];
  const sdk = {
    config: c => chamadas.push(['config', c.cloud_name]),
    utils: { api_sign_request: (p, s) => `${Object.keys(p).sort().join('+')}@${s}`, private_download_url: (id, f, o) => `priv:${id}.${f}:${o.type}:${o.expires_at}` },
    api: {
      resource: async (id) => { if (id === 'falta') throw { error: { http_code: 404, message: 'x' } }; return { bytes: 10, format: 'JPG', width: 1, height: 2, secure_url: 'u', version: 3, public_id: id }; },
      delete_resources: async (ids, o) => chamadas.push(['del', ids[0], o.resource_type, o.type]),
      delete_resources_by_prefix: async (p, o) => { chamadas.push(['pref', p, o.resource_type, o.type]); return { partial: o.resource_type === 'image' && o.type === 'upload' && chamadas.filter(c => c[0] === 'pref').length < 2 }; },
      resources: async () => ({ resources: [{ public_id: 'a' }], next_cursor: undefined }),
    },
  };
  let cfg = { cloudName: 'demo', apiKey: 'k', apiSecret: 's' };
  const a = criarAdaptadorCloudinary({ sdk, obterConfig: () => cfg, agora: () => AGORA });
  assert.equal(a.configurado(), true);
  assert.deepEqual(a.assinar({ timestamp: 1, public_id: 'x' }), { assinatura: 'public_id+timestamp@s', apiKey: 'k' });
  assert.equal(await a.recurso('falta'), null);
  assert.deepEqual(await a.recurso('ok'), { bytes: 10, formato: 'jpg', largura: 1, altura: 2, duracaoSeg: null, url: 'u', versao: 3, publicId: 'ok' });
  assert.deepEqual(await a.listar('p/'), ['a']);
  assert.equal(a.urlPrivado('id', 'pdf', { validadeS: 60 }), `priv:id.pdf:authenticated:${AGORA / 1000 + 60}`);
  await a.apagarPrefixo('pub/x/');
  const prefixos = chamadas.filter(c => c[0] === 'pref');
  assert.equal(prefixos.length, 7); // 6 combinações + 1 repetição por `partial`
  assert.ok(prefixos.some(c => c[2] === 'video' && c[3] === 'authenticated'));
  assert.ok(prefixos.some(c => c[2] === 'raw'));
  cfg = { cloudName: '', apiKey: '', apiSecret: '' };
  assert.equal(a.configurado(), false);
  await assert.rejects(() => a.recurso('x'), /não configurado/);
});
