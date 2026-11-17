'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const S = require('../social/modelo');

/**
 * Modelo e regras puras da comunidade (Fase 9): Matanga (clubes) e eventos GRATUITOS. Sem Firebase: testa-se à parte.
 *
 *   matangas/{id}                        nome, tipo, descricao, local, privada, capaUrl, donoId, numKamones, codigo, estado
 *   matangas/{id}/kamones/{uid}          papel DONO | ADMIN | MEMBRO (+ nome/avatar copiados do perfil público)
 *   matangas/{id}/pedidos/{uid}          PEDIDO (a pessoa quer entrar) ou CONVITE (um Kamone convidou-a)
 *   eventos/{id}                         estado ACTIVO | CANCELADO | EM_REVISAO(não usado) ; vagas = capacidade
 *   eventos/{id}/inscritos/{uid}         estado CONFIRMADA | PENDENTE (a aguardar aprovação); presente, pontosCreditados
 *   eventos/{id}/segredos/presenca       código de presença (só o organizador lê; nunca vai para o cliente do participante)
 *
 * Os limites daqui espelham as regras do Firestore (firestore.rules) e a app (src/utils/comunidade.js).
 */

const LIMITES = {
  PRECO_MIN: 100, // Kz (Fase 13: eventos pagos)
  PRECO_MAX: 500000,
  NOME_MIN: 3,
  NOME_MAX: 40,
  DESCRICAO_MAX: 200,
  LOCAL_MAX: 80,
  MAX_MATANGAS_POR_DONO: 20,
  MAX_MATANGAS_POR_UTILIZADOR: 50,
  MAX_KAMONES: 5000,
  MAX_CONVITES_ENVIADOS_POR_DIA: 100,
  TITULO_MAX: 80,
  EVENTO_DESCRICAO_MAX: 1000,
  REGULAMENTO_MAX: 2000,
  CAPACIDADE_MAX: 100000,
  MAX_EVENTOS_ACTIVOS_POR_ORGANIZADOR: 30,
  /** Não se criam eventos no passado (margem para relógios desacertados). */
  MARGEM_PASSADO_MS: 10 * 60 * 1000,
  MAX_ANTECEDENCIA_MS: 2 * 365 * 24 * 3600 * 1000,
  /** Check-in: a janela abre antes do início e fecha passado este tempo depois do fim (ou do início + duração por omissão). */
  CHECKIN_ANTES_MS: 60 * 60 * 1000,
  CHECKIN_DEPOIS_MS: 3 * 60 * 60 * 1000,
  DURACAO_OMISSAO_MS: 3 * 60 * 60 * 1000,
  RAIO_CHECKIN_METROS: 300,
  PRECISAO_MAX_METROS: 150,
  /** Idade máxima de uma posição GPS enviada para o check-in. */
  IDADE_MAX_POSICAO_MS: 2 * 60 * 1000,
  TENTATIVAS_CODIGO_MAX: 5,
  LOTE: 400,
};

const PAPEL = { DONO: 'DONO', ADMIN: 'ADMIN', MEMBRO: 'MEMBRO' };
const ESTADO_MATANGA = { ACTIVA: 'ACTIVA', EM_REVISAO: 'EM_REVISAO', REMOVIDA: 'REMOVIDA' };
const TIPO_PEDIDO = { PEDIDO: 'PEDIDO', CONVITE: 'CONVITE' };
const ESTADO_EVENTO = { ACTIVO: 'ACTIVO', CANCELADO: 'CANCELADO' };
const ESTADO_INSCRICAO = { CONFIRMADA: 'CONFIRMADA', PENDENTE: 'PENDENTE' };
const VISIBILIDADE_EVENTO = { PUBLICO: 'PUBLICO', KAMONES: 'KAMONES' };
const TIPOS_ACTIVIDADE = ['CORRIDA', 'CICLISMO', 'CAMINHADA'];
const METODO_PRESENCA = { LOCALIZACAO: 'LOCALIZACAO', CODIGO: 'CODIGO', ORGANIZADOR: 'ORGANIZADOR' };

const emMs = S.emMs;
const idSimples = S.idSimples;
const exigirId = S.exigirUid;
const textoLimpo = S.textoLimpo;

const idKamone = (matangaId, uid) => `${matangaId}/${uid}`;

/** Código curto para entrar numa Matanga (sem 0/O/1/I para não se confundirem ao ditar). */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function gerarCodigo(prefixo = 'MAT', tamanho = 6, aleatorio = Math.random) {
  let s = '';
  for (let i = 0; i < tamanho; i += 1) s += ALFABETO[Math.floor(aleatorio() * ALFABETO.length)];
  return `${prefixo}-${s}`;
}
const normalizarCodigo = c => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MAT/, '');
const codigoCanonico = c => {
  const n = normalizarCodigo(c);
  return n.length === 6 ? `MAT-${n}` : null;
};

// ---------------------------------------------------------------------------------- validação
function validarNomeMatanga(v) {
  const nome = textoLimpo(v, { max: LIMITES.NOME_MAX, nome: 'nome', obrigatorio: true });
  if (nome.length < LIMITES.NOME_MIN) throw new HttpsError('invalid-argument', `O nome precisa de pelo menos ${LIMITES.NOME_MIN} letras.`);
  return nome;
}

function validarTipo(v) {
  if (!TIPOS_ACTIVIDADE.includes(v)) throw new HttpsError('invalid-argument', 'Tipo de actividade inválido.');
  return v;
}

/** URL https (as capas e os banners vêm do Storage do projecto). */
function urlOuNulo(v, nome = 'url') {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || v.length > 2048 || !/^https:\/\//.test(v)) throw new HttpsError('invalid-argument', `${nome}: tem de ser um endereço https.`);
  return v;
}

function validarDadosMatanga(d, { parcial = false } = {}) {
  const r = {};
  const tem = k => Object.prototype.hasOwnProperty.call(d, k);
  if (!parcial || tem('nome')) r.nome = validarNomeMatanga(d.nome);
  if (!parcial || tem('tipo')) r.tipo = validarTipo(d.tipo);
  if (!parcial || tem('descricao')) r.descricao = textoLimpo(d.descricao, { max: LIMITES.DESCRICAO_MAX, nome: 'descrição' }) ?? '';
  if (!parcial || tem('local')) r.local = textoLimpo(d.local, { max: LIMITES.LOCAL_MAX, nome: 'local' }) ?? '';
  if (!parcial || tem('privada')) {
    if (d.privada != null && typeof d.privada !== 'boolean') throw new HttpsError('invalid-argument', 'privada: tem de ser verdadeiro ou falso.');
    r.privada = d.privada === true;
  }
  if (tem('capaUrl')) r.capaUrl = urlOuNulo(d.capaUrl, 'capaUrl');
  if (r.nome) r.nomeNormalizado = S.normalizarNome(r.nome);
  return r;
}

const capacidadeValida = v => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > LIMITES.CAPACIDADE_MAX) throw new HttpsError('invalid-argument', `A capacidade tem de ser um número inteiro entre 1 e ${LIMITES.CAPACIDADE_MAX}.`);
  return n;
};

function coordenada(v, nome, min, max) {
  if (v == null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new HttpsError('invalid-argument', `${nome} inválida.`);
  return Math.round(v * 1e6) / 1e6;
}

function validarRegulamento(v) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > 10) throw new HttpsError('invalid-argument', 'regulamento: no máximo 10 secções.');
  let total = 0;
  return v.map(s => {
    const titulo = textoLimpo(s?.titulo, { max: 60, nome: 'título do regulamento', obrigatorio: true });
    const texto = textoLimpo(s?.texto, { max: LIMITES.REGULAMENTO_MAX, nome: 'texto do regulamento', obrigatorio: true });
    total += texto.length;
    if (total > LIMITES.REGULAMENTO_MAX * 2) throw new HttpsError('invalid-argument', 'regulamento demasiado longo.');
    return { titulo, texto };
  });
}

/** Preço da inscrição em Kz: 0 (gratuito) ou um inteiro entre PRECO_MIN e PRECO_MAX (Fase 13). */
function lerPreco(v) {
  if (v == null || v === '') return 0;
  const n = typeof v === 'string' ? Number(v.replace(/[\s\u00A0]/g, '')) : v;
  if (!Number.isInteger(n) || (n !== 0 && (n < LIMITES.PRECO_MIN || n > LIMITES.PRECO_MAX))) {
    throw new HttpsError('invalid-argument', `O preço tem de ser um valor inteiro em Kz entre ${LIMITES.PRECO_MIN} e ${LIMITES.PRECO_MAX} (ou 0 para um evento gratuito).`);
  }
  return n;
}

/**
 * Dados de um evento. `agoraMs` serve para recusar datas no passado ao CRIAR (editar um evento já a decorrer
 * não pode ser bloqueado por isso). `preco` (Fase 13): 0 ou 100..500 000 Kz; um evento pago não tem aprovação
 * (os pagos são da Fase 13 - não se aceita um preço que ninguém cobraria).
 */
function validarDadosEvento(d, { parcial = false, agoraMs = Date.now(), criar = false } = {}) {
  const r = {};
  const tem = k => Object.prototype.hasOwnProperty.call(d, k);
  if (tem('preco')) r.preco = lerPreco(d.preco);
  if (!parcial || tem('titulo')) {
    r.titulo = textoLimpo(d.titulo, { max: LIMITES.TITULO_MAX, nome: 'título', obrigatorio: true });
    if (r.titulo.length < 3) throw new HttpsError('invalid-argument', 'O título precisa de pelo menos 3 letras.');
  }
  if (!parcial || tem('tipo')) r.tipo = validarTipo(d.tipo);
  if (!parcial || tem('dataMs')) {
    const ms = Number(d.dataMs);
    if (!Number.isFinite(ms)) throw new HttpsError('invalid-argument', 'Data e hora inválidas.');
    if (criar && ms < agoraMs - LIMITES.MARGEM_PASSADO_MS) throw new HttpsError('invalid-argument', 'A data do evento já passou.');
    if (ms > agoraMs + LIMITES.MAX_ANTECEDENCIA_MS) throw new HttpsError('invalid-argument', 'A data do evento está demasiado longe.');
    r.dataMs = ms;
  }
  if (tem('fimMs')) {
    if (d.fimMs == null) r.fimMs = null;
    else {
      const f = Number(d.fimMs);
      if (!Number.isFinite(f)) throw new HttpsError('invalid-argument', 'Hora de fim inválida.');
      r.fimMs = f;
    }
  }
  if (!parcial || tem('local')) r.local = textoLimpo(d.local, { max: LIMITES.LOCAL_MAX, nome: 'local', obrigatorio: true });
  if (!parcial || tem('capacidade')) r.capacidade = capacidadeValida(d.capacidade);
  if (!parcial || tem('descricao')) r.descricao = textoLimpo(d.descricao, { max: LIMITES.EVENTO_DESCRICAO_MAX, nome: 'descrição' }) ?? '';
  if (!parcial || tem('regulamento')) r.regulamento = validarRegulamento(d.regulamento);
  if (tem('bannerUrl')) r.bannerUrl = urlOuNulo(d.bannerUrl, 'bannerUrl');
  if (tem('distanciaKm')) {
    if (d.distanciaKm == null || d.distanciaKm === '') r.distanciaKm = null;
    else {
      const km = Number(d.distanciaKm);
      if (!Number.isFinite(km) || km <= 0 || km > 1000) throw new HttpsError('invalid-argument', 'Distância inválida.');
      r.distanciaKm = Math.round(km * 100) / 100;
    }
  }
  if (tem('latitude') || tem('longitude')) {
    const lat = coordenada(d.latitude, 'latitude', -90, 90);
    const lon = coordenada(d.longitude, 'longitude', -180, 180);
    if ((lat == null) !== (lon == null)) throw new HttpsError('invalid-argument', 'Indica a latitude e a longitude (ou nenhuma).');
    r.latitude = lat;
    r.longitude = lon;
  }
  if (!parcial || tem('aprovacao')) {
    if (d.aprovacao != null && typeof d.aprovacao !== 'boolean') throw new HttpsError('invalid-argument', 'aprovacao: tem de ser verdadeiro ou falso.');
    r.aprovacao = d.aprovacao === true;
  }
  if (r.aprovacao === true && r.preco > 0) throw new HttpsError('invalid-argument', 'Um evento pago não tem aprovação: a inscrição confirma-se com o pagamento.');
  if (!parcial || tem('visibilidade')) {
    const v = d.visibilidade ?? VISIBILIDADE_EVENTO.PUBLICO;
    if (!Object.values(VISIBILIDADE_EVENTO).includes(v)) throw new HttpsError('invalid-argument', 'Visibilidade inválida.');
    r.visibilidade = v;
  }
  if (r.dataMs != null && r.fimMs != null && r.fimMs <= r.dataMs) throw new HttpsError('invalid-argument', 'O fim tem de ser depois do início.');
  return r;
}

/** Janela do check-in (ms UTC) de um evento. */
function janelaPresenca(evento) {
  const inicio = emMs(evento.data);
  const fim = emMs(evento.fim) ?? inicio + LIMITES.DURACAO_OMISSAO_MS;
  return { abre: inicio - LIMITES.CHECKIN_ANTES_MS, fecha: fim + LIMITES.CHECKIN_DEPOIS_MS };
}

/** Código de presença: 6 dígitos (o organizador mostra-o no evento; quem está lá escreve-o). */
function gerarCodigoPresenca(aleatorio = Math.random) {
  return String(Math.floor(aleatorio() * 1e6)).padStart(6, '0');
}

module.exports = {
  LIMITES, PAPEL, ESTADO_MATANGA, TIPO_PEDIDO, ESTADO_EVENTO, ESTADO_INSCRICAO, VISIBILIDADE_EVENTO, TIPOS_ACTIVIDADE, METODO_PRESENCA,
  emMs, idSimples, exigirId, textoLimpo, idKamone, gerarCodigo, normalizarCodigo, codigoCanonico,
  validarDadosMatanga, validarDadosEvento, lerPreco, validarRegulamento, capacidadeValida, urlOuNulo, janelaPresenca, gerarCodigoPresenca,
};
