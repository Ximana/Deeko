'use strict';
const { marca } = require('../marca.gerada');

/**
 * Páginas de partilha com pré-visualização Open Graph (Fase 14).
 *
 * O Firebase Hosting do domínio da app encaminha `/convite/**` e `/p/**` para a Function `paginaPartilha`. Quem abre o link:
 *   - COM a app instalada: o Universal Link (iOS) / App Link (Android) abre a app directamente (esta página nem chega a ver-se);
 *   - SEM a app (ou num computador): vê esta página, com o cartão (título, descrição, imagem) que o WhatsApp, o Facebook, o iMessage,
 *     o Telegram... mostram ao colar o link, e os botões da loja. No convite, o código aparece com um botão «Copiar» (a app oferece
 *     «Colar» no registo: não há deep link diferido, ver docs/16. VALIDACAO_FASE14.md).
 *
 * PRIVACIDADE: o cartão de uma publicação só mostra o que é PÚBLICO (visibilidade PUBLICA, estado ACTIVA, autor não suspenso); qualquer
 * outro caso mostra o cartão genérico da Deeko - indistinguível de um id que não existe (não se revela que a publicação existe).
 * O convite mostra só o 1.º nome de quem convida e só se o perfil dele for público.
 */

const ROTAS = {
  CONVITE: 'convite',
  PUBLICACAO: 'p',
};

const ID_SIMPLES = /^[A-Za-z0-9_-]{6,120}$/;
const CODIGO_CRU = /^[A-Za-z0-9 -]{6,12}$/;

/** `/convite/DEEKO-8F3K2A` -> { tipo: 'convite', id: 'DEEKO-8F3K2A' } | `/p/{id}` -> { tipo: 'publicacao', id } | outro -> null. */
function interpretarCaminho(caminho) {
  const partes = String(caminho ?? '').split('?')[0].split('/').filter(Boolean).map(p => {
    try { return decodeURIComponent(p); } catch { return ''; }
  });
  if (partes.length !== 2) return null;
  const [rota, id] = partes;
  if (rota === ROTAS.CONVITE && CODIGO_CRU.test(id)) return { tipo: 'convite', id };
  if (rota === ROTAS.PUBLICACAO && ID_SIMPLES.test(id)) return { tipo: 'publicacao', id };
  return null;
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

const cortar = (v, max) => {
  const t = String(v ?? '').trim().replace(/\s+/g, ' ');
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

const formatarKm = km => `${(Math.round(km * 10) / 10).toString().replace('.', ',')} km`;
const ROTULO = { CORRIDA: 'corrida', CAMINHADA: 'matutinar', CICLISMO: 'pedalada' };

/** Só aceita imagens https (nunca http, data: nem javascript:). */
const imagemSegura = url => (typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(url) && url.length <= 2048 ? url : null);

/** Cartão de uma publicação PÚBLICA. */
function cartaoPublicacao(p) {
  const nome = cortar(p.autor?.nome, 60) || 'Alguém';
  let titulo;
  if (p.tipo === 'ACTIVIDADE' && Number.isFinite(p.distanciaKm) && p.distanciaKm > 0) {
    titulo = `${nome} fez ${formatarKm(p.distanciaKm)}${ROTULO[p.tipoActividade] ? ` de ${ROTULO[p.tipoActividade]}` : ''}`;
  } else {
    titulo = `${nome} partilhou na Deeko`;
  }
  const primeira = Array.isArray(p.midia) ? p.midia.find(m => m?.tipo === 'imagem' && imagemSegura(m.url)) : null;
  return {
    titulo: cortar(titulo, 90),
    descricao: cortar(p.texto, 180) || 'Corre, caminha e pedala com a Deeko: ganha pontos, desafios e recompensas.',
    imagem: imagemSegura(primeira?.url),
  };
}

const CARTAO_GENERICO = {
  titulo: 'Deeko',
  descricao: 'Corre, caminha e pedala: ganha pontos, supera desafios e troca-os por recompensas.',
  imagem: null,
};

function cartaoConvite(resumo) {
  if (!resumo) return CARTAO_GENERICO;
  const quem = resumo.convidante;
  const bonus = resumo.pontosConvidado > 0 ? ` Ganhas ${resumo.pontosConvidado} pontos de boas-vindas quando fizeres a tua primeira actividade.` : '';
  return {
    titulo: quem ? `${quem} convida-te para a Deeko` : 'Foste convidado para a Deeko',
    descricao: `Cria a tua conta e usa o código ${marca.negocio.codigoPrefixo}-${resumo.codigo}.${bonus}`,
    imagem: null,
  };
}

/**
 * HTML da página. `dominio` e `urlCanonico` vêm da configuração (nunca do pedido); `imagem` já foi validada por `imagemSegura`.
 * `esquema` é o esquema próprio da app (`deeko://`), para o botão «Abrir na app» quando o link universal não abriu.
 */
function paginaHtml({ cartao, dominio, urlCanonico, codigo = null, caminhoApp = '', lojas = {}, esquema = 'deeko' }) {
  const imagem = cartao.imagem ?? `https://${dominio}/og-padrao.png`;
  const referrer = codigo ? `&referrer=${encodeURIComponent(`convite=${codigo}`)}` : '';
  const play = lojas.play ? `${lojas.play}${lojas.play.includes('?') ? referrer : ''}` : null;
  const botoes = [
    `<a class="botao" href="${esc(`${esquema}://${caminhoApp}`)}">Abrir na app</a>`,
    play ? `<a class="botao claro" href="${esc(play)}">Google Play</a>` : '',
    lojas.apple ? `<a class="botao claro" href="${esc(lojas.apple)}">App Store</a>` : '',
  ].join('');
  const blocoCodigo = codigo
    ? `<div class="codigo"><span>O teu código</span><strong id="codigo" data-codigo="${marca.negocio.codigoPrefixo}-${esc(codigo)}">${marca.negocio.codigoPrefixo}-${esc(codigo)}</strong><button id="copiar" type="button">Copiar código</button></div>`
    : '';
  return `<!doctype html>
<html lang="pt">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(cartao.titulo)}</title>
<meta name="description" content="${esc(cartao.descricao)}">
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(urlCanonico)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Deeko">
<meta property="og:locale" content="pt_PT">
<meta property="og:title" content="${esc(cartao.titulo)}">
<meta property="og:description" content="${esc(cartao.descricao)}">
<meta property="og:url" content="${esc(urlCanonico)}">
<meta property="og:image" content="${esc(imagem)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(cartao.titulo)}">
<meta name="twitter:description" content="${esc(cartao.descricao)}">
<meta name="twitter:image" content="${esc(imagem)}">
<style>
:root{color-scheme:light dark;--fundo:#fff;--texto:#191919;--suave:#5c5f66;--cartao:#f5f5f5;--primaria:${marca.cores.primaria.toLowerCase()};--sobre:${marca.cores.sobrePrimaria.toLowerCase()};--acento:${marca.cores.primaria600.toLowerCase()}}
@media (prefers-color-scheme:dark){:root{--fundo:#191919;--texto:#f2f2f2;--suave:#a8a8a8;--cartao:#252525;--acento:${marca.cores.primaria300.toLowerCase()}}}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--fundo);color:var(--texto);display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
main{max-width:420px;width:100%;text-align:center}
img.capa{width:100%;border-radius:16px;margin-bottom:20px;object-fit:cover;max-height:240px}
h1{font-size:1.5rem;margin:0 0 8px}
p{color:var(--suave);line-height:1.5;margin:0 0 20px}
.botao{display:block;margin:10px 0;padding:14px;border-radius:12px;background:var(--primaria);color:var(--sobre);text-decoration:none;font-weight:700}
.botao.claro{background:var(--cartao);color:var(--texto)}
.codigo{background:var(--cartao);border-radius:12px;padding:14px;margin:0 0 16px}
.codigo span{display:block;color:var(--suave);font-size:.85rem}
.codigo strong{display:block;font-size:1.6rem;letter-spacing:2px;margin:6px 0 10px}
.codigo button{border:0;border-radius:10px;padding:10px 16px;font-weight:600;background:var(--primaria);color:var(--sobre);cursor:pointer}
</style>
</head>
<body>
<main>
${cartao.imagem ? `<img class="capa" src="${esc(cartao.imagem)}" alt="">` : ''}
<h1>${esc(cartao.titulo)}</h1>
<p>${esc(cartao.descricao)}</p>
${blocoCodigo}
${botoes}
</main>
<script>
(function(){var b=document.getElementById('copiar');if(!b)return;b.addEventListener('click',function(){var c=document.getElementById('codigo').getAttribute('data-codigo');
function ok(){b.textContent='Código copiado ✓'}
if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(c).then(ok,function(){})}else{var t=document.createElement('textarea');t.value=c;document.body.appendChild(t);t.select();try{document.execCommand('copy');ok()}catch(e){}document.body.removeChild(t)}})})();
</script>
</body>
</html>`;
}

module.exports = {
  ROTAS, interpretarCaminho, esc, cortar, formatarKm, imagemSegura, cartaoPublicacao, cartaoConvite, CARTAO_GENERICO, paginaHtml,
};
