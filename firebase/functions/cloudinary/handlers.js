'use strict';
const { HttpsError } = require('firebase-functions/v2/https');

/**
 * Ligação entre as chamadas da app e o serviço de ficheiros (Cloudinary). Só depende do `HttpsError`.
 *
 * CHAMADAS DO UTILIZADOR (com App Check, como as restantes):
 *   assinarUploadMidia({ tipo, alvoId, nome, tamanho? })    -> { urlEnvio, campos, caminho, ... }
 *   confirmarUploadMidia({ tipo, alvoId, nome })            -> { caminho, url, bytes, formato, largura, altura, duracaoSeg, ... }
 *   apagarMidia({ tipo, alvoId, nome? , manter? })          -> { resultado }
 */
function criarHandlersCloudinary({ servico }) {
  const sessao = request => {
    const uid = request?.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sem sessão.');
    return uid;
  };
  const dados = request => (request?.data && typeof request.data === 'object' ? request.data : {});

  return {
    assinarUploadMidia: async r => servico.assinarUpload(sessao(r), dados(r)),
    confirmarUploadMidia: async r => servico.confirmarUpload(sessao(r), dados(r)),
    apagarMidia: async r => servico.apagarMidia(sessao(r), dados(r)),
  };
}

module.exports = { criarHandlersCloudinary };
