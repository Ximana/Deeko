'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const M = require('./modelo');

/**
 * Ficheiros multimédia no Cloudinary (substitui o Firebase Storage).
 *
 * FLUXO DE UM ENVIO (a app nunca tem o segredo do Cloudinary):
 *   1. assinarUploadMidia   -> o servidor confere QUEM pode enviar O QUÊ (as regras do antigo storage.rules) e devolve
 *                              uma assinatura de uso único para UM `public_id` (sem substituir ficheiros existentes,
 *                              só os formatos permitidos).
 *   2. a app envia o ficheiro DIRECTAMENTE ao Cloudinary (os vídeos não passam pelas Functions).
 *   3. confirmarUploadMidia -> o servidor pergunta ao Cloudinary o que chegou (tamanho e formato reais): se não cumprir os
 *                              limites, apaga o ficheiro e recusa. Devolve o URL e o caminho canónicos, que são os que se
 *                              guardam no Firestore.
 *   4. apagarMidia          -> remoção (capa antiga, foto de perfil anterior...) com a mesma verificação de permissões.
 *
 * Dependências injectadas: db, cloudinary (adaptador), agora, log.
 */
function criarServicoCloudinary({ db, cloudinary, agora = Date.now, log = console }) {
  const negar = (mensagem = 'Não tens permissão para este ficheiro.') => new HttpsError('permission-denied', mensagem);
  /** O id começa pelo uid de quem o cria (como as actividades): dispensa ler o Firestore antes de o documento existir. */
  const doAutor = (uid, id) => typeof id === 'string' && id.startsWith(`${uid}-`) && id.length > uid.length + 1;

  /** As regras do antigo storage.rules, uma a uma. */
  async function autorizar(uid, tipo, alvoId) {
    switch (tipo) {
      case M.TIPO.AVATAR:
        if (alvoId !== uid) throw negar();
        return;
      case M.TIPO.PUBLICACAO:
      case M.TIPO.EVENTO_BANNER:
        if (!doAutor(uid, alvoId)) throw negar();
        return;
      case M.TIPO.MATANGA_CAPA: {
        // Dono ou administrador da Matanga; quem a está a criar (ainda não existe) também.
        const k = await db.doc(`matangas/${alvoId}/kamones/${uid}`).get();
        if (k.exists && ['DONO', 'ADMIN'].includes(k.data().papel)) return;
        if (doAutor(uid, alvoId) && !(await db.doc(`matangas/${alvoId}`).get()).exists) return;
        throw negar('Só o dono e os administradores da Matanga mudam a capa.');
      }
      case M.TIPO.COMPROVATIVO: {
        if (!doAutor(uid, alvoId)) throw negar();
        const p = await db.doc(`pagamentos/${alvoId}`).get();
        const d = p.exists ? p.data() : null;
        if (!d || d.utilizadorId !== uid || d.metodo !== 'TRANSFERENCIA' || d.estado !== 'PENDENTE') {
          throw new HttpsError('failed-precondition', 'Este pagamento já não aceita comprovativos.');
        }
        return;
      }
      default:
        throw new HttpsError('invalid-argument', 'tipo inválido.');
    }
  }

  function exigirConfigurado() {
    if (!cloudinary.configurado()) throw new HttpsError('failed-precondition', 'O armazenamento de ficheiros não está disponível neste momento.');
  }

  // ------------------------------------------------------------------------------------------ 1. assinar
  /**
   * @returns {{ urlEnvio, campos, caminho, recurso, entrega, maxBytes }}
   *  `campos` vai TODO no corpo do pedido ao Cloudinary (mais o ficheiro em `file`); `signature` e `api_key` já lá estão.
   */
  async function assinarUpload(uid, dados) {
    const p = M.validarPedido(dados);
    exigirConfigurado();
    await autorizar(uid, p.tipo, p.alvoId);
    const regras = M.regrasDoFicheiro(p.tipo, p.nome);
    M.exigirTamanhoDeclarado(p.tamanho, regras.maxBytes);

    const caminho = M.caminhoDe(p.tipo, p.alvoId, p.nome);
    // Só estes campos entram na assinatura: o cliente não pode acrescentar nem mudar nenhum (transformações, pasta, etc.).
    const aAssinar = {
      allowed_formats: regras.formatos.join(','),
      overwrite: 'false', // só se CRIA, nunca se substitui (como no Storage)
      public_id: M.publicIdDe(caminho),
      timestamp: String(Math.floor(agora() / 1000)),
      type: regras.entrega,
    };
    const { assinatura, apiKey } = cloudinary.assinar(aAssinar);
    return {
      urlEnvio: `https://api.cloudinary.com/v1_1/${cloudinary.cloudName()}/${regras.recurso}/upload`,
      campos: { ...aAssinar, api_key: apiKey, signature: assinatura },
      caminho,
      recurso: regras.recurso,
      entrega: regras.entrega,
      maxBytes: regras.maxBytes,
      validadeS: M.LIMITES.ASSINATURA_VALIDADE_S,
    };
  }

  // ---------------------------------------------------------------------------------------- 3. confirmar
  async function apagarSilencioso(publicId, regras) {
    try {
      await cloudinary.apagar(publicId, { recurso: regras.recurso, entrega: regras.entrega });
    } catch (erro) {
      log.warn?.(`[cloudinary] não apagou ${publicId}: ${erro?.message ?? erro}`);
    }
  }

  /**
   * Confere o que chegou ao Cloudinary. Se não cumprir os limites, APAGA e recusa.
   * @returns {{ tipo: 'imagem'|'video'|'documento', caminho, url|null, bytes, formato, contentType, largura, altura, duracaoSeg }}
   *   `url` é null nos ficheiros privados (comprovativos).
   */
  async function confirmarUpload(uid, dados) {
    const p = M.validarPedido(dados);
    exigirConfigurado();
    await autorizar(uid, p.tipo, p.alvoId);
    const regras = M.regrasDoFicheiro(p.tipo, p.nome);
    const publicId = M.publicIdDe(M.caminhoDe(p.tipo, p.alvoId, p.nome));

    const info = await cloudinary.recurso(publicId, { recurso: regras.recurso, entrega: regras.entrega });
    if (!info) throw new HttpsError('failed-precondition', 'O ficheiro não foi recebido. Volta a enviá-lo.');

    if (!regras.formatos.includes(info.formato)) {
      await apagarSilencioso(publicId, regras);
      throw new HttpsError('failed-precondition', 'Formato de ficheiro não suportado.');
    }
    if (!(info.bytes > 0) || info.bytes > regras.maxBytes) {
      await apagarSilencioso(publicId, regras);
      throw new HttpsError('failed-precondition', `O ficheiro é demasiado grande (máximo ${Math.round(regras.maxBytes / (1024 * 1024))} MB).`);
    }

    return {
      tipo: regras.recurso === 'video' ? 'video' : info.formato === 'pdf' ? 'documento' : 'imagem',
      caminho: M.caminhoDePublicId(info.publicId, info.formato),
      url: regras.entrega === 'upload' ? info.url : null,
      bytes: info.bytes,
      formato: info.formato,
      contentType: M.mimeDoFormato(info.formato),
      largura: info.largura,
      altura: info.altura,
      duracaoSeg: info.duracaoSeg,
    };
  }

  // ------------------------------------------------------------------------------------------ 4. apagar
  /**
   * Apaga UM ficheiro (`nome`) ou, nas fotos de perfil, todas as do utilizador excepto `manter`.
   * Os comprovativos nunca se apagam a partir da app (só o servidor: conta eliminada).
   */
  async function apagarMidia(uid, dados) {
    const p = M.validarPedido(dados, { exigirNome: false });
    if (p.tipo === M.TIPO.COMPROVATIVO) throw negar();
    exigirConfigurado();
    // Apagar exige a mesma permissão que enviar (a Matanga só a gerem os administradores, a publicação só o autor...).
    await autorizar(uid, p.tipo, p.alvoId);

    if (p.nome) {
      const regras = M.regrasDoFicheiro(p.tipo, p.nome);
      await cloudinary.apagar(M.publicIdDe(M.caminhoDe(p.tipo, p.alvoId, p.nome)), { recurso: regras.recurso, entrega: regras.entrega });
      return { resultado: 'APAGADO', apagados: 1 };
    }
    if (p.tipo !== M.TIPO.AVATAR) throw new HttpsError('invalid-argument', 'nome obrigatório.');

    const prefixo = `${M.pastaDe(M.TIPO.AVATAR, uid)}/`;
    const manter = dados?.manter == null ? null : String(dados.manter);
    if (manter != null && (!manter.startsWith(prefixo) || manter.slice(prefixo.length).includes('/'))) throw new HttpsError('invalid-argument', 'manter inválido.');
    if (!manter) {
      await cloudinary.apagarPrefixo(prefixo);
      return { resultado: 'APAGADO', apagados: null };
    }
    const manterId = M.publicIdDe(manter);
    const existentes = await cloudinary.listar(prefixo, { recurso: 'image', entrega: 'upload' });
    const aApagar = existentes.filter(id => id !== manterId);
    for (const id of aApagar) {
      // eslint-disable-next-line no-await-in-loop
      await cloudinary.apagar(id, { recurso: 'image', entrega: 'upload' });
    }
    return { resultado: 'APAGADO', apagados: aApagar.length };
  }

  // ------------------------------------------------------------------- ligações a outros módulos
  /** Mesma forma do `Bucket` do Firebase Storage que os serviços sociais/comunidade já recebem. */
  const bucket = {
    deleteFiles: ({ prefix }) => cloudinary.apagarPrefixo(prefix),
  };

  /** Comprovativos (módulo de pagamentos): ficheiros PRIVADOS (`authenticated`). */
  const armazenamentoPagamentos = {
    async verificar(caminho) {
      const info = await cloudinary.recurso(M.publicIdDe(caminho), { recurso: 'image', entrega: 'authenticated' });
      if (!info) return { existe: false };
      return { existe: true, contentType: M.mimeDoFormato(info.formato), size: info.bytes };
    },
    async urlDownload(caminho) {
      const publicId = M.publicIdDe(caminho);
      const info = await cloudinary.recurso(publicId, { recurso: 'image', entrega: 'authenticated' });
      if (!info) throw new HttpsError('not-found', 'O ficheiro do comprovativo já não existe.');
      return cloudinary.urlPrivado(publicId, info.formato, { recurso: 'image', validadeS: M.LIMITES.URL_PRIVADO_VALIDADE_S });
    },
    apagarPrefixo: prefixo => cloudinary.apagarPrefixo(prefixo),
  };

  return { assinarUpload, confirmarUpload, apagarMidia, autorizar, bucket, armazenamentoPagamentos };
}

module.exports = { criarServicoCloudinary };
