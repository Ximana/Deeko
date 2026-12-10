'use strict';

/**
 * Adaptador do Cloudinary: o ÚNICO ficheiro que fala com o SDK. O resto do código (serviço, handlers, testes) usa só esta
 * interface, por isso testa-se com um adaptador falso, sem rede.
 *
 *   configurado()                                      -> boolean (há cloud name, chave e segredo?)
 *   cloudName()                                        -> string
 *   assinar(params)                                    -> { assinatura, apiKey }   (assinatura de um envio directo do telemóvel)
 *   recurso(publicId, { recurso, entrega })            -> null | { bytes, formato, largura, altura, duracaoSeg, url, versao, publicId }
 *   apagar(publicId, { recurso, entrega })             -> void   (um ficheiro que já não existe não é erro)
 *   listar(prefixo, { recurso, entrega })              -> string[]  (public_ids)
 *   apagarPrefixo(prefixo)                             -> void   (TUDO o que começa por `prefixo`: imagens e vídeos, públicos e privados)
 *   urlPrivado(publicId, formato, { recurso, validadeS }) -> URL temporário (ficheiros `authenticated`)
 *
 * `obterConfig()` é chamado a CADA operação: os segredos só existem em runtime e a configuração pode mudar entre deploys.
 *   recurso: 'image' | 'video'      entrega: 'upload' (público) | 'authenticated' (privado)
 */

// Inclui `raw`: a assinatura de envio não fixa o tipo de recurso, por isso alguém pode ter enviado um ficheiro «raw» para um caminho
// nosso. A limpeza por prefixo apaga-o também.
const COMBINACOES = [
  { recurso: 'image', entrega: 'upload' },
  { recurso: 'video', entrega: 'upload' },
  { recurso: 'raw', entrega: 'upload' },
  { recurso: 'image', entrega: 'authenticated' },
  { recurso: 'video', entrega: 'authenticated' },
  { recurso: 'raw', entrega: 'authenticated' },
];

/** O SDK rejeita com objectos `{ error: { http_code, message } }` (não com `Error`). */
function normalizarErro(erro) {
  if (erro instanceof Error) return erro;
  const e = new Error(erro?.error?.message ?? erro?.message ?? 'Erro do Cloudinary.');
  e.httpCode = erro?.error?.http_code ?? erro?.http_code ?? null;
  return e;
}
const naoExiste = erro => (erro?.error?.http_code ?? erro?.http_code ?? erro?.httpCode) === 404;

function criarAdaptadorCloudinary({ obterConfig, sdk = null, agora = Date.now }) {
  const v2 = () => sdk ?? require('cloudinary').v2;

  function preparar() {
    const c = obterConfig();
    if (!c?.cloudName || !c?.apiKey || !c?.apiSecret) throw new Error('Cloudinary não configurado (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).');
    v2().config({ cloud_name: c.cloudName, api_key: c.apiKey, api_secret: c.apiSecret, secure: true });
    return c;
  }

  const configurado = () => {
    try {
      const c = obterConfig();
      return Boolean(c?.cloudName && c?.apiKey && c?.apiSecret);
    } catch {
      return false;
    }
  };

  const cloudName = () => obterConfig()?.cloudName ?? '';

  function assinar(params) {
    const c = preparar();
    return { assinatura: v2().utils.api_sign_request(params, c.apiSecret), apiKey: c.apiKey };
  }

  async function recurso(publicId, { recurso: tipo = 'image', entrega = 'upload' } = {}) {
    preparar();
    try {
      const r = await v2().api.resource(publicId, { resource_type: tipo, type: entrega });
      return {
        bytes: Number(r.bytes) || 0,
        formato: String(r.format ?? '').toLowerCase(),
        largura: r.width ?? null,
        altura: r.height ?? null,
        duracaoSeg: r.duration != null ? Math.round(r.duration) : null,
        url: r.secure_url ?? null,
        versao: r.version ?? null,
        publicId: r.public_id ?? publicId,
      };
    } catch (erro) {
      if (naoExiste(erro)) return null;
      throw normalizarErro(erro);
    }
  }

  async function apagar(publicId, { recurso: tipo = 'image', entrega = 'upload' } = {}) {
    preparar();
    try {
      await v2().api.delete_resources([publicId], { resource_type: tipo, type: entrega, invalidate: true });
    } catch (erro) {
      if (naoExiste(erro)) return;
      throw normalizarErro(erro);
    }
  }

  async function listar(prefixo, { recurso: tipo = 'image', entrega = 'upload' } = {}) {
    preparar();
    const ids = [];
    let cursor;
    try {
      do {
        // eslint-disable-next-line no-await-in-loop
        const r = await v2().api.resources({ resource_type: tipo, type: entrega, prefix: prefixo, max_results: 500, next_cursor: cursor });
        (r.resources ?? []).forEach(x => ids.push(x.public_id));
        cursor = r.next_cursor;
      } while (cursor);
    } catch (erro) {
      throw normalizarErro(erro);
    }
    return ids;
  }

  async function apagarPrefixo(prefixo) {
    preparar();
    for (const { recurso: tipo, entrega } of COMBINACOES) {
      let parcial = true;
      let voltas = 0;
      // Cada chamada apaga até 1000 ficheiros; `partial` indica que ainda há mais.
      while (parcial && voltas < 50) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const r = await v2().api.delete_resources_by_prefix(prefixo, { resource_type: tipo, type: entrega, invalidate: true });
          parcial = Boolean(r?.partial);
        } catch (erro) {
          if (naoExiste(erro)) break;
          throw normalizarErro(erro);
        }
        voltas += 1;
      }
    }
  }

  function urlPrivado(publicId, formato, { recurso: tipo = 'image', validadeS = 300 } = {}) {
    preparar();
    return v2().utils.private_download_url(publicId, formato, {
      resource_type: tipo, type: 'authenticated', expires_at: Math.floor(agora() / 1000) + validadeS,
    });
  }

  return { configurado, cloudName, assinar, recurso, apagar, listar, apagarPrefixo, urlPrivado };
}

module.exports = { criarAdaptadorCloudinary, COMBINACOES };
