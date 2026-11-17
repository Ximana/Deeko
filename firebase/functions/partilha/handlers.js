'use strict';

/**
 * Ligação entre o Firebase Hosting e o serviço das páginas de partilha (Fase 14): uma Function HTTP pública (sem sessão nem App Check:
 * quem a abre é um navegador ou o rastreador de pré-visualização de uma aplicação de mensagens). Só responde a GET/HEAD.
 *
 * Só lê o que é público (ver partilha/servico.js). A resposta pode ser guardada na CDN do Hosting uns minutos: a pré-visualização de
 * uma publicação apagada ou tornada privada deixa de aparecer no máximo ao fim desse tempo.
 */
function criarHandlersPartilha({ servico, log = console }) {
  const paginaPartilha = async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).set('Allow', 'GET, HEAD').send('Método não permitido');
      return;
    }
    try {
      const r = await servico.resolver(req.path);
      res.status(r.estado)
        .set('Content-Type', 'text/html; charset=utf-8')
        .set('Cache-Control', r.cacheS > 0 ? `public, max-age=${Math.min(r.cacheS, 60)}, s-maxage=${r.cacheS}` : 'no-store')
        .set('X-Content-Type-Options', 'nosniff')
        .set('Referrer-Policy', 'no-referrer')
        .set('Content-Security-Policy', "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'")
        .send(r.html);
    } catch (erro) {
      log.error?.('[partilha] falhou', erro);
      res.status(500).set('Cache-Control', 'no-store').send('Não foi possível abrir esta página.');
    }
  };
  return { paginaPartilha };
}

module.exports = { criarHandlersPartilha };
