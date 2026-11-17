'use strict';
const crypto = require('node:crypto');
const { HttpsError } = require('firebase-functions/v2/https');
const { CODIGO_PREFIXO } = require('../marca.gerada');

/**
 * Modelo e regras puras da Fezada (Fase 10): recompensas, resgates e patrocínio. Sem Firebase: testa-se à parte.
 *
 *   recompensas/{id}            (Fase 5) + `numResgates` (não cancelados), `limitePorUtilizador`, `validadeResgateDias`
 *   parceiros/{id}              (Fase 5) + `patrocinio` { activo, inicio, fim, tiposActividade } e `patrocinioActivo` (derivado)
 *   parceiros/{id}/operadores/{uid}   quem, do lado do parceiro, pode validar códigos no balcão
 *   resgates/{id}               o resgate: `{uid}-{pedidoId}`; código único, estado, custo e título CONGELADOS à data do resgate
 *   codigosResgate/{codigo}     índice único do código -> resgate (só o servidor; garante que nunca há dois iguais)
 *   utilizadores/{uid}/resgatesDia/{AAAA-MM-DD}   contadores anti-abuso do dia (só o servidor)
 *   limitesBalcao/{uid}         tentativas falhadas de validação (trava quem anda a adivinhar códigos)
 *
 * Estados de um resgate:
 *   ACTIVO      o utilizador pagou os pontos e tem um código para mostrar ao parceiro (válido até `validoAte`)
 *   UTILIZADO   o parceiro validou o código (definitivo)
 *   CANCELADO   o utilizador (ou a equipa) cancelou antes de usar: os pontos voltam EXACTAMENTE como saíram
 *   EXPIRADO    passou `validoAte` sem uso: o job agendado marca-o. NÃO há estorno (ver ESTORNAR_NA_EXPIRACAO)
 */
const ESTADO_RESGATE = { ACTIVO: 'ACTIVO', UTILIZADO: 'UTILIZADO', CANCELADO: 'CANCELADO', EXPIRADO: 'EXPIRADO' };
const CANCELADO_POR = { UTILIZADOR: 'UTILIZADOR', ADMIN: 'ADMIN' };
const TIPOS_ACTIVIDADE = ['CORRIDA', 'CICLISMO', 'CAMINHADA'];

const DIA_MS = 24 * 3600 * 1000;

const LIMITES = {
  /** Anti-abuso, por utilizador. Contam-se no dia civil de Angola. */
  MAX_RESGATES_POR_DIA: 3,
  MAX_CANCELAMENTOS_POR_DIA: 3,
  /** Resgates ACTIVOS (por usar) ao mesmo tempo: obriga a usar o que já se resgatou antes de acumular. */
  MAX_ACTIVOS: 10,
  /** Validade do código, em dias, quando a recompensa não define a sua. */
  VALIDADE_OMISSAO_DIAS: 30,
  VALIDADE_MIN_DIAS: 1,
  VALIDADE_MAX_DIAS: 365,
  /** Aviso de expiração: faltam este nº de dias ou menos. */
  AVISO_EXPIRA_DIAS: 3,
  /** Balcão: falhas seguidas (código desconhecido/de outro parceiro) antes de bloquear, e durante quanto tempo se contam. */
  BALCAO_FALHAS_MAX: 10,
  BALCAO_JANELA_MS: 10 * 60 * 1000,
  LOTE: 200,
  LIMITE_POR_UTILIZADOR_MAX: 100,
  TENTATIVAS_CODIGO: 6,
  RECENTES_BALCAO: 20,
};

/**
 * Decisão de produto: um resgate que EXPIRA sem uso NÃO devolve os pontos (a unidade ficou reservada ao utilizador;
 * quem não usa, perde — como num cupão). Se a equipa quiser compensar um caso concreto, cancela-o ANTES de
 * expirar (adminCancelarResgate) ou usa «Ajustar pontos». Mudar isto aqui é uma linha, mas pede um estorno
 * no job de expiração (servico.expirarResgates) e a reposição do stock.
 */
const ESTORNAR_NA_EXPIRACAO = false;

// ------------------------------------------------------------------------------- códigos
/** Sem 0/O/1/I/L para não se confundirem quando o parceiro dita ou digita o código. */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TAMANHO_CODIGO = 10;

/** Código aleatório (criptográfico) no formato `DEEKO-XXXXX-XXXXX`: ~50 bits, impossível de adivinhar. */
function gerarCodigoResgate(inteiroAleatorio = n => crypto.randomInt(0, n)) {
  let s = '';
  for (let i = 0; i < TAMANHO_CODIGO; i += 1) s += ALFABETO[inteiroAleatorio(ALFABETO.length)];
  return `${CODIGO_PREFIXO}-${s.slice(0, 5)}-${s.slice(5)}`;
}

/**
 * Texto lido de um QR ou digitado -> código canónico, ou null se não for um código.
 * Aceita minúsculas, espaços, hífenes a mais e o prefixo `DEEKO`.
 */
function normalizarCodigo(texto) {
  if (typeof texto !== 'string') return null;
  const limpo = texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const corpo = limpo.startsWith(CODIGO_PREFIXO) ? limpo.slice(CODIGO_PREFIXO.length) : limpo;
  if (corpo.length !== TAMANHO_CODIGO || [...corpo].some(c => !ALFABETO.includes(c))) return null;
  return `${CODIGO_PREFIXO}-${corpo.slice(0, 5)}-${corpo.slice(5)}`;
}

// ------------------------------------------------------------------------------- ids
const PEDIDO_VALIDO = /^[A-Za-z0-9_-]{8,40}$/;
const pedidoValido = v => typeof v === 'string' && PEDIDO_VALIDO.test(v);
/** O id começa por `{uid}-` (como as actividades): sabe-se de quem é sem ler mais nada. */
const idResgate = (uid, pedidoId) => `${uid}-${pedidoId}`;
const idSimples = v => typeof v === 'string' && v.length >= 1 && v.length <= 128 && !/[/\s]/.test(v);

function exigirId(v, nome) {
  if (!idSimples(v)) throw new HttpsError('invalid-argument', `${nome}: inválido.`);
  return v;
}

// ------------------------------------------------------------------------------- tempo
const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
};

/** Dia civil em Angola (UTC+1, sem horário de Verão), como o resto da app. */
const diaDeAngola = ms => new Date(ms + 3600 * 1000).toISOString().slice(0, 10);

/** Quando expira um resgate feito agora: `validadeResgateDias` da recompensa (ou o valor por omissão). */
function validadeDoResgate(recompensa, agoraMs) {
  const d = Number.isInteger(recompensa?.validadeResgateDias) ? recompensa.validadeResgateDias : LIMITES.VALIDADE_OMISSAO_DIAS;
  const dias = Math.min(Math.max(d, LIMITES.VALIDADE_MIN_DIAS), LIMITES.VALIDADE_MAX_DIAS);
  return agoraMs + dias * DIA_MS;
}

// ------------------------------------------------------------------------------- disponibilidade
/**
 * Motivo por que NÃO se pode resgatar agora, ou null se se pode. As mesmas regras valem na app (para esconder/avisar)
 * e no servidor (que é quem decide).
 */
function motivoIndisponivel(recompensa, parceiro, agoraMs) {
  if (!recompensa || recompensa.estado !== 'ACTIVO') return 'INDISPONIVEL';
  if (!parceiro || parceiro.estado !== 'ACTIVO') return 'INDISPONIVEL';
  const validaAte = emMs(recompensa.validaAte);
  if (validaAte != null && validaAte <= agoraMs) return 'TERMINADA';
  if (recompensa.stock != null && recompensa.stock <= 0) return 'ESGOTADA';
  return null;
}

const MENSAGEM_INDISPONIVEL = {
  INDISPONIVEL: 'Esta recompensa já não está disponível.',
  TERMINADA: 'O prazo desta recompensa terminou.',
  ESGOTADA: 'Esta recompensa esgotou. Fica atento: pode voltar a haver unidades.',
};

// ------------------------------------------------------------------------------- patrocínio
/** O patrocínio do parceiro cobre esta actividade? (janela medida no INSTANTE DA ACTIVIDADE, não em "agora": offline conta.) */
function patrocinioCobre(parceiro, { fimMs, tipo }) {
  const p = parceiro?.patrocinio;
  if (!p || p.activo !== true || parceiro.estado !== 'ACTIVO') return false;
  const inicio = emMs(p.inicio);
  const fim = emMs(p.fim);
  if (inicio != null && fimMs < inicio) return false;
  if (fim != null && fimMs > fim) return false;
  if (Array.isArray(p.tiposActividade) && p.tiposActividade.length && !p.tiposActividade.includes(tipo)) return false;
  return true;
}

// ------------------------------------------------------------------------------- apresentação
/** "Ana Costa Silva" -> "Ana C." (o parceiro confirma quem é sem receber o nome completo). */
function nomeAbreviado(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return 'Atleta';
  if (partes.length === 1) return partes[0].slice(0, 30);
  return `${partes[0].slice(0, 24)} ${partes[partes.length - 1][0].toUpperCase()}.`;
}

/** Resgate -> o que sai para fora (app, balcão): sem campos internos, datas em ms. */
function resumoResgate(id, r, agoraMs = null) {
  const validoAteMs = emMs(r.validoAte);
  return {
    id,
    codigo: r.codigo,
    estado: r.estado,
    recompensaId: r.recompensaId,
    titulo: r.titulo,
    condicoes: r.condicoes ?? null,
    parceiroId: r.parceiroId,
    parceiroNome: r.parceiro?.nome ?? null,
    pontos: r.pontos,
    utilizadorNome: r.utilizadorNome ?? null,
    criadoEmMs: emMs(r.criadoEm),
    validoAteMs,
    utilizadoEmMs: emMs(r.utilizadoEm),
    canceladoEmMs: emMs(r.canceladoEm),
    expiradoEmMs: emMs(r.expiradoEm),
    // ACTIVO mas já passou o prazo (o job de expiração ainda não o marcou): para o balcão e para a app.
    expirado: r.estado === ESTADO_RESGATE.EXPIRADO || (r.estado === ESTADO_RESGATE.ACTIVO && agoraMs != null && validoAteMs != null && validoAteMs <= agoraMs),
  };
}

module.exports = {
  ESTADO_RESGATE, CANCELADO_POR, TIPOS_ACTIVIDADE, LIMITES, ESTORNAR_NA_EXPIRACAO, DIA_MS,
  ALFABETO, TAMANHO_CODIGO, gerarCodigoResgate, normalizarCodigo,
  pedidoValido, idResgate, idSimples, exigirId,
  emMs, diaDeAngola, validadeDoResgate, motivoIndisponivel, MENSAGEM_INDISPONIVEL, patrocinioCobre,
  nomeAbreviado, resumoResgate,
};
