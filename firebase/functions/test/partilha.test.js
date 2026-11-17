'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServico } = require('../pontuacao/servico');
const { criarServicoConvites } = require('../convites/servico');
const { criarServicoPartilha } = require('../partilha/servico');
const { criarHandlersPartilha } = require('../partilha/handlers');
const P = require('../partilha/modelo');

const AGORA = Date.UTC(2026, 10, 11, 10, 0, 0);
const log = { info() {}, warn() {}, error() {} };

function montar() {
  const bd = criarBd();
  const servicoPontos = criarServico({ db: bd, agora: () => AGORA, log });
  const convites = criarServicoConvites({ db: bd, servicoPontos, agora: () => AGORA, log });
  const servico = criarServicoPartilha({ db: bd, convites, dominio: 'deeko.com', lojas: { play: 'https://play.google.com/store/apps/details?id=com.deeko', apple: null } });
  const handlers = criarHandlersPartilha({ servico, log });
  return { bd, convites, servico, handlers };
}
const perfil = (bd, uid, extra = {}) => bd.escrever(`perfisPublicos/${uid}`, { uid, nome: `${uid} Silva`, perfilPublico: true, suspenso: false, ...extra });
const pub = (bd, id, extra = {}) => bd.escrever(`publicacoes/${id}`, {
  autorId: 'ana', autor: { nome: 'Ana Silva' }, tipo: 'ACTIVIDADE', tipoActividade: 'CORRIDA', distanciaKm: 5.24, texto: 'Boa corrida!', visibilidade: 'PUBLICA', estado: 'ACTIVA', midia: [], ...extra,
});
const meta = (html, nome) => (html.match(new RegExp(`<meta (?:property|name)="${nome}" content="([^"]*)"`)) ?? [])[1];

// ------------------------------------------------------------------------------------ caminhos
test('interpretarCaminho: só /convite/CODIGO e /p/ID', () => {
  assert.deepEqual(P.interpretarCaminho('/convite/DEEKO-8F3K2A'), { tipo: 'convite', id: 'DEEKO-8F3K2A' });
  assert.deepEqual(P.interpretarCaminho('/convite/8F3K2A/'), { tipo: 'convite', id: '8F3K2A' });
  assert.deepEqual(P.interpretarCaminho('/p/uid1-1731300000-abc?x=1'), { tipo: 'publicacao', id: 'uid1-1731300000-abc' });
  for (const mau of ['/', '/p', '/p/', '/p/a', '/p/a/b', '/p/a%2Fb', '/x/abcdefg', '/convite/<script>', '/p/<script>alert(1)</script>', null, '/convite/%E0%A4%A']) {
    assert.equal(P.interpretarCaminho(mau), null, String(mau));
  }
});

// -------------------------------------------------------------------------------------- convite
test('convite válido: cartão com 1.º nome, código e pontos; botão de copiar; sem dados privados', async () => {
  const { bd, convites, servico } = montar();
  bd.escrever('utilizadores/ana', { uid: 'ana', nome: 'Ana Silva', criadoEm: new Date(AGORA) });
  perfil(bd, 'ana', { nome: 'Ana Silva' });
  const codigo = await convites.obterOuCriarCodigo('ana');
  const r = await servico.resolver(`/convite/deeko-${codigo.toLowerCase()}`);
  assert.equal(r.estado, 200);
  assert.equal(meta(r.html, 'og:title'), 'Ana convida-te para a Deeko');
  assert.match(meta(r.html, 'og:description'), new RegExp(`código DEEKO-${codigo}\\. Ganhas 50 pontos`));
  assert.equal(meta(r.html, 'og:url'), `https://deeko.com/convite/${codigo}`);
  assert.equal(meta(r.html, 'og:image'), 'https://deeko.com/og-padrao.png');
  assert.equal(meta(r.html, 'twitter:card'), 'summary_large_image');
  assert.ok(r.html.includes(`data-codigo="DEEKO-${codigo}"`));
  assert.ok(r.html.includes(`deeko://convite/${codigo}`));
  assert.ok(r.html.includes(encodeURIComponent(`convite=${codigo}`)), 'a ligação da Play Store leva o referrer');
  assert.ok(!r.html.includes('Silva'), 'só o 1.º nome');
});

test('convite inexistente, de conta suspensa ou perfil privado: nada de nomes', async () => {
  const { bd, convites, servico } = montar();
  bd.escrever('utilizadores/ana', { uid: 'ana', nome: 'Ana Silva', criadoEm: new Date(AGORA) });
  perfil(bd, 'ana', { nome: 'Ana Silva' });
  const codigo = await convites.obterOuCriarCodigo('ana');
  const inexistente = await servico.resolver('/convite/ZZZZZZ');
  assert.equal(meta(inexistente.html, 'og:title'), 'Deeko');
  assert.ok(!inexistente.html.includes('id="codigo"'));

  bd.escrever('perfisPublicos/ana', { ...bd.ler('perfisPublicos/ana'), perfilPublico: false });
  const privado = await servico.resolver(`/convite/${codigo}`);
  assert.equal(meta(privado.html, 'og:title'), 'Foste convidado para a Deeko');
  assert.ok(!privado.html.includes('Ana'));
  assert.ok(privado.html.includes('id="codigo"'), 'o código continua utilizável');

  bd.escrever('perfisPublicos/ana', { ...bd.ler('perfisPublicos/ana'), perfilPublico: true, suspenso: true });
  assert.equal(meta((await servico.resolver(`/convite/${codigo}`)).html, 'og:title'), 'Deeko');
});

// ----------------------------------------------------------------------------------- publicação
test('publicação pública: cartão com a distância e o texto; imagem https da publicação', async () => {
  const { bd, servico } = montar();
  perfil(bd, 'ana', { nome: 'Ana Silva' });
  pub(bd, 'ana-1-abcdef', { midia: [{ tipo: 'imagem', url: 'https://firebasestorage.googleapis.com/v0/b/x/o/p.jpg?alt=media' }] });
  const r = await servico.resolver('/p/ana-1-abcdef');
  assert.equal(meta(r.html, 'og:title'), 'Ana Silva fez 5,2 km de corrida');
  assert.equal(meta(r.html, 'og:description'), 'Boa corrida!');
  assert.equal(meta(r.html, 'og:image'), 'https://firebasestorage.googleapis.com/v0/b/x/o/p.jpg?alt=media'.replace(/&/g, '&amp;'));
  assert.equal(meta(r.html, 'og:url'), 'https://deeko.com/p/ana-1-abcdef');
});

test('publicação que não é pública (amigos, em revisão, removida, autor suspenso/privado, inexistente) => cartão genérico IGUAL', async () => {
  const { bd, servico } = montar();
  perfil(bd, 'ana');
  perfil(bd, 'rui', { suspenso: true });
  perfil(bd, 'eva', { perfilPublico: false });
  pub(bd, 'pub-amigos', { visibilidade: 'AMIGOS' });
  pub(bd, 'pub-revisao', { estado: 'EM_REVISAO' });
  pub(bd, 'pub-removida', { estado: 'REMOVIDA' });
  pub(bd, 'pub-suspenso', { autorId: 'rui' });
  pub(bd, 'pub-privada', { autorId: 'eva' });
  const ref = (await servico.resolver('/p/nao-existe-1')).html;
  for (const id of ['pub-amigos', 'pub-revisao', 'pub-removida', 'pub-suspenso', 'pub-privada']) {
    const r = await servico.resolver(`/p/${id}x`.replace('x', ''));
    assert.equal(r.estado, 200, id);
    assert.equal(meta(r.html, 'og:title'), 'Deeko', id);
    assert.ok(!r.html.includes('Ana Silva'), id);
    assert.equal(r.html.replace(new RegExp(`/p/${id}`, 'g'), '/p/X'), ref.replace(/\/p\/nao-existe-1/g, '/p/X'), `${id} é indistinguível de um id que não existe`);
  }
});

test('imagens inseguras nunca entram no cartão', () => {
  for (const url of ['http://x.com/a.jpg', 'javascript:alert(1)', 'data:image/png;base64,AAA', 'https://x.com/a b.jpg', 'https://x.com/"onload="x', null]) {
    assert.equal(P.imagemSegura(url), null, String(url));
  }
  assert.equal(P.imagemSegura('https://x.com/a.jpg'), 'https://x.com/a.jpg');
});

test('XSS: nomes e textos com HTML saem escapados', () => {
  const html = P.paginaHtml({
    cartao: P.cartaoPublicacao({ tipo: 'DICA', autor: { nome: '<img src=x onerror=alert(1)>' }, texto: '"><script>alert(2)</script>', midia: [] }),
    dominio: 'deeko.com', urlCanonico: 'https://deeko.com/p/x', caminhoApp: 'p/x', lojas: {},
  });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!/<script>alert/.test(html));
  assert.ok(html.includes('&lt;script&gt;alert(2)&lt;/script&gt;'));
});

// ---------------------------------------------------------------------------------- handler HTTP
const resFalsa = () => {
  const r = { cabecalhos: {}, estado: null, corpo: null };
  r.status = e => { r.estado = e; return r; };
  r.set = (k, v) => { r.cabecalhos[k] = v; return r; };
  r.send = c => { r.corpo = c; return r; };
  return r;
};

test('handler: GET devolve HTML com cabeçalhos de segurança e cache; outros métodos 405; caminho desconhecido 404', async () => {
  const { handlers, bd, convites } = montar();
  bd.escrever('utilizadores/ana', { uid: 'ana', nome: 'Ana Silva', criadoEm: new Date(AGORA) });
  perfil(bd, 'ana');
  const codigo = await convites.obterOuCriarCodigo('ana');

  const ok = resFalsa();
  await handlers.paginaPartilha({ method: 'GET', path: `/convite/${codigo}` }, ok);
  assert.equal(ok.estado, 200);
  assert.match(ok.cabecalhos['Content-Type'], /text\/html/);
  assert.match(ok.cabecalhos['Cache-Control'], /s-maxage=300/);
  assert.equal(ok.cabecalhos['X-Content-Type-Options'], 'nosniff');
  assert.match(ok.cabecalhos['Content-Security-Policy'], /default-src 'none'/);

  const post = resFalsa();
  await handlers.paginaPartilha({ method: 'POST', path: '/p/x' }, post);
  assert.equal(post.estado, 405);

  const nf = resFalsa();
  await handlers.paginaPartilha({ method: 'GET', path: '/qualquer/coisa' }, nf);
  assert.equal(nf.estado, 404);
  assert.equal(nf.cabecalhos['Cache-Control'], 'no-store');
});

test('handler: erro interno não vaza detalhes', async () => {
  const h = criarHandlersPartilha({ servico: { resolver: async () => { throw new Error('segredo interno'); } }, log });
  const r = resFalsa();
  await h.paginaPartilha({ method: 'GET', path: '/p/abcdefg' }, r);
  assert.equal(r.estado, 500);
  assert.ok(!String(r.corpo).includes('segredo'));
});
