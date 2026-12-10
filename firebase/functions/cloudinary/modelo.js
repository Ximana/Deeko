'use strict';
const { HttpsError } = require('firebase-functions/v2/https');

/**
 * Modelo e regras puras dos ficheiros multimédia no Cloudinary. Sem Firebase nem SDK: testa-se à parte.
 *
 * Substitui o Firebase Storage. As regras que estavam em `storage.rules` (quem pode escrever, que nomes,
 * que tipos, que tamanhos) passam a ser aplicadas AQUI, no servidor, antes de assinar cada envio:
 *
 *   tipo            caminho lógico                                   quem                                   limites
 *   AVATAR          avatares/{uid}/avatar_<ts>.jpg                   o dono                                 imagem ≤ 2 MB
 *   PUBLICACAO      publicacoes/{pubId}/{foto|video}_x.ext           o autor (pubId começa por `uid-`)      foto ≤ 5 MB · vídeo ≤ 50 MB
 *   MATANGA_CAPA    matangas/{matangaId}/capa_<ts>.jpg               gestor da Matanga (ou o criador, antes   imagem ≤ 3 MB
 *                                                                    de ela existir)
 *   EVENTO_BANNER   eventos/{eventoId}/banner_<ts>.jpg               o organizador (eventoId começa por       imagem ≤ 3 MB
 *                                                                    `uid-`)
 *   COMPROVATIVO    comprovativos/{pagamentoId}/comprovativo_<ts>.x  o pagador, transferência por pagar;     imagem/PDF ≤ 5 MB
 *                                                                    PRIVADO (só a equipa lê, por URL
 *                                                                    temporário)
 *
 * `caminho` = caminho lógico COM extensão (como no Storage). O `public_id` do Cloudinary é o mesmo caminho SEM
 * extensão (o Cloudinary guarda o formato à parte). É o `caminho` que fica nos documentos do Firestore.
 *
 * O Cloudinary não deixa limitar o tamanho de um envio assinado: os limites de tamanho/formato são conferidos DEPOIS do envio
 * (`confirmarUpload`), que apaga o ficheiro se não os cumprir.
 */

const TIPO = {
  AVATAR: 'AVATAR',
  PUBLICACAO: 'PUBLICACAO',
  MATANGA_CAPA: 'MATANGA_CAPA',
  EVENTO_BANNER: 'EVENTO_BANNER',
  COMPROVATIVO: 'COMPROVATIVO',
};
const TIPOS = Object.values(TIPO);

const MB = 1024 * 1024;
const FORMATOS_IMAGEM = ['jpg', 'png', 'webp'];
const FORMATOS_VIDEO = ['mp4', 'mov'];

const LIMITES = {
  AVATAR_MAX_BYTES: 2 * MB,
  FOTO_PUBLICACAO_MAX_BYTES: 5 * MB,
  VIDEO_PUBLICACAO_MAX_BYTES: 50 * MB,
  CAPA_MAX_BYTES: 3 * MB,
  COMPROVATIVO_MAX_BYTES: 5 * MB,
  /** Validade da assinatura de envio (o Cloudinary rejeita assinaturas com mais de 1 h). */
  ASSINATURA_VALIDADE_S: 10 * 60,
  /** Validade do URL temporário de um comprovativo. */
  URL_PRIVADO_VALIDADE_S: 5 * 60,
};

const REGEX_ID = /^[A-Za-z0-9_-]{1,160}$/;

/** Nome do ficheiro por tipo: o mesmo padrão que o storage.rules impunha. */
const NOME = {
  [TIPO.AVATAR]: /^avatar_[0-9]{10,16}\.jpg$/,
  [TIPO.PUBLICACAO]: /^[a-zA-Z0-9_-]{6,60}\.(jpg|jpeg|png|webp|mp4|mov)$/,
  [TIPO.MATANGA_CAPA]: /^capa_[0-9]{10,16}\.jpg$/,
  [TIPO.EVENTO_BANNER]: /^banner_[0-9]{10,16}\.jpg$/,
  [TIPO.COMPROVATIVO]: /^comprovativo_[0-9]{10,16}\.(jpg|jpeg|png|webp|pdf)$/,
};

const PASTA = {
  [TIPO.AVATAR]: 'avatares',
  [TIPO.PUBLICACAO]: 'publicacoes',
  [TIPO.MATANGA_CAPA]: 'matangas',
  [TIPO.EVENTO_BANNER]: 'eventos',
  [TIPO.COMPROVATIVO]: 'comprovativos',
};

const extensao = nome => {
  const i = String(nome ?? '').lastIndexOf('.');
  return i < 0 ? '' : String(nome).slice(i + 1).toLowerCase();
};

/** `jpeg` e `jpg` são o mesmo formato (o Cloudinary devolve sempre `jpg`). */
const formatoCanonico = ext => (ext === 'jpeg' ? 'jpg' : ext);

const MIME_POR_FORMATO = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', mp4: 'video/mp4', mov: 'video/quicktime',
};
const mimeDoFormato = formato => MIME_POR_FORMATO[formatoCanonico(String(formato ?? '').toLowerCase())] ?? null;

/**
 * O que o ficheiro é e o que lhe é permitido: tipo de recurso no Cloudinary, entrega (pública ou autenticada),
 * formatos aceites e tamanho máximo.
 */
function regrasDoFicheiro(tipo, nome) {
  const formato = formatoCanonico(extensao(nome));
  switch (tipo) {
    case TIPO.AVATAR:
      return { recurso: 'image', entrega: 'upload', formatos: FORMATOS_IMAGEM, maxBytes: LIMITES.AVATAR_MAX_BYTES, formato };
    case TIPO.MATANGA_CAPA:
    case TIPO.EVENTO_BANNER:
      return { recurso: 'image', entrega: 'upload', formatos: FORMATOS_IMAGEM, maxBytes: LIMITES.CAPA_MAX_BYTES, formato };
    case TIPO.COMPROVATIVO:
      // PDF também é um recurso `image` no Cloudinary. `authenticated`: nunca é público.
      return { recurso: 'image', entrega: 'authenticated', formatos: [...FORMATOS_IMAGEM, 'pdf'], maxBytes: LIMITES.COMPROVATIVO_MAX_BYTES, formato };
    case TIPO.PUBLICACAO:
      return FORMATOS_VIDEO.includes(formato)
        ? { recurso: 'video', entrega: 'upload', formatos: FORMATOS_VIDEO, maxBytes: LIMITES.VIDEO_PUBLICACAO_MAX_BYTES, formato }
        : { recurso: 'image', entrega: 'upload', formatos: FORMATOS_IMAGEM, maxBytes: LIMITES.FOTO_PUBLICACAO_MAX_BYTES, formato };
    default:
      throw new HttpsError('invalid-argument', 'tipo inválido.');
  }
}

/** Valida e normaliza o pedido `{ tipo, alvoId, nome? }`. `nome` é obrigatório para enviar (`exigirNome`). */
function validarPedido(dados, { exigirNome = true } = {}) {
  const d = dados && typeof dados === 'object' ? dados : {};
  if (!TIPOS.includes(d.tipo)) throw new HttpsError('invalid-argument', 'tipo inválido.');
  if (typeof d.alvoId !== 'string' || !REGEX_ID.test(d.alvoId)) throw new HttpsError('invalid-argument', 'alvoId inválido.');
  let nome = null;
  if (d.nome != null || exigirNome) {
    if (typeof d.nome !== 'string' || !NOME[d.tipo].test(d.nome)) throw new HttpsError('invalid-argument', 'nome do ficheiro inválido.');
    nome = d.nome;
  }
  let tamanho = null;
  if (d.tamanho != null) {
    if (!Number.isFinite(d.tamanho) || d.tamanho <= 0) throw new HttpsError('invalid-argument', 'tamanho inválido.');
    tamanho = d.tamanho;
  }
  return { tipo: d.tipo, alvoId: d.alvoId, nome, tamanho };
}

const pastaDe = (tipo, alvoId) => `${PASTA[tipo]}/${alvoId}`;
const caminhoDe = (tipo, alvoId, nome) => `${pastaDe(tipo, alvoId)}/${nome}`;

/** `publicacoes/x/foto_1.jpg` -> `publicacoes/x/foto_1` */
const publicIdDe = caminho => String(caminho).replace(/\.[A-Za-z0-9]{1,5}$/, '');
/** `publicacoes/x/foto_1` + `jpg` -> `publicacoes/x/foto_1.jpg` */
const caminhoDePublicId = (publicId, formato) => `${publicId}.${formato}`;

/** O tipo de recurso certo a partir de um caminho (para apagar/verificar ficheiros só com o caminho). */
function recursoDoCaminho(caminho) {
  const ext = formatoCanonico(extensao(caminho));
  return FORMATOS_VIDEO.includes(ext) ? 'video' : 'image';
}

/** Recusa o tamanho declarado pelo cliente se for logo excessivo (poupa um envio inútil). */
function exigirTamanhoDeclarado(tamanho, maxBytes) {
  if (tamanho != null && tamanho > maxBytes) {
    throw new HttpsError('invalid-argument', `O ficheiro é demasiado grande (máximo ${Math.round(maxBytes / MB)} MB).`);
  }
}

/**
 * Um URL de entrega do Cloudinary DESTE projecto, para este recurso, que aponta EXACTAMENTE para o `caminho`
 * (opcionalmente com a versão `v123/`). Não se aceitam transformações, parâmetros nem outros hosts: o que se guarda é o URL
 * canónico devolvido por `confirmarUpload`.
 */
function urlDoCaminho(url, { cloudName, recurso, caminho }) {
  if (!cloudName || typeof url !== 'string' || url.length > 2048 || typeof caminho !== 'string' || !caminho) return false;
  const base = `https://res.cloudinary.com/${cloudName}/${recurso}/upload/`;
  if (!url.startsWith(base)) return false;
  const resto = url.slice(base.length);
  return resto === caminho || (/^v[0-9]+\//.test(resto) && resto.replace(/^v[0-9]+\//, '') === caminho);
}

/**
 * Um URL de imagem do Cloudinary DESTE projecto dentro de `prefixo` (ex.: `matangas/{id}/`), com um só nível de ficheiro.
 */
function urlNoPrefixo(url, { cloudName, recurso = 'image', prefixo }) {
  if (!cloudName || typeof url !== 'string' || url.length > 2048) return false;
  const base = `https://res.cloudinary.com/${cloudName}/${recurso}/upload/`;
  if (!url.startsWith(base)) return false;
  const caminho = url.slice(base.length).replace(/^v[0-9]+\//, '');
  if (!caminho.startsWith(prefixo)) return false;
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9]{2,5}$/.test(caminho.slice(prefixo.length));
}

module.exports = {
  TIPO, TIPOS, LIMITES, NOME, PASTA, FORMATOS_IMAGEM, FORMATOS_VIDEO,
  extensao, formatoCanonico, mimeDoFormato, regrasDoFicheiro, validarPedido, pastaDe, caminhoDe, publicIdDe, caminhoDePublicId,
  recursoDoCaminho, exigirTamanhoDeclarado, urlDoCaminho, urlNoPrefixo,
};
