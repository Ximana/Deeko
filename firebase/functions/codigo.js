'use strict';
const crypto = require('node:crypto');

/**
 * Lógica pura da verificação por código (sem Firebase) - fácil de testar.
 */

const VALIDADE_CODIGO_MS = 10 * 60 * 1000; // o código expira em 10 min
const VALIDADE_VERIFICACAO_MS = 30 * 60 * 1000; // depois de confirmado, 30 min para concluir o registo
const MAX_TENTATIVAS = 5;
const MAX_ENVIOS_POR_HORA = 5;
const INTERVALO_MIN_ENVIO_MS = 45 * 1000;

const normalizarEmail = email => String(email ?? '').trim().toLowerCase();
const emailValido = email => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;

/** Id do documento: hash do email (não guardamos o email em claro no id). */
const idDoEmail = email => crypto.createHash('sha256').update(normalizarEmail(email)).digest('hex');

/** 6 dígitos criptograficamente aleatórios (000000-999999). */
const gerarCodigo = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

const gerarSal = () => crypto.randomBytes(16).toString('hex');
const hashDoCodigo = (codigo, sal) => crypto.createHash('sha256').update(`${sal}:${codigo}`).digest('hex');

function codigoCorresponde(codigo, sal, hashGuardado) {
  const a = Buffer.from(hashDoCodigo(String(codigo), sal), 'hex');
  const b = Buffer.from(String(hashGuardado), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Decide se pode enviar um novo código, dado o estado guardado.
 * Devolve { permitido: true, envios } ou { permitido: false, motivo }.
 */
function avaliarEnvio(estado, agora) {
  if (!estado) return { permitido: true, envios: [agora] };
  const recentes = (estado.envios ?? []).filter(t => agora - t < 60 * 60 * 1000);
  const ultimo = recentes.length ? Math.max(...recentes) : 0;
  if (agora - ultimo < INTERVALO_MIN_ENVIO_MS) return { permitido: false, motivo: 'intervalo' };
  if (recentes.length >= MAX_ENVIOS_POR_HORA) return { permitido: false, motivo: 'limite' };
  return { permitido: true, envios: [...recentes, agora] };
}

/**
 * Valida a tentativa. Devolve { ok: true } ou { ok: false, motivo, tentativas }.
 * motivos: 'inexistente' | 'expirado' | 'bloqueado' | 'incorrecto'
 */
function avaliarTentativa(estado, codigo, agora) {
  if (!estado || !estado.hash) return { ok: false, motivo: 'inexistente' };
  if (agora > estado.expiraEm) return { ok: false, motivo: 'expirado' };
  if ((estado.tentativas ?? 0) >= MAX_TENTATIVAS) return { ok: false, motivo: 'bloqueado' };
  if (!/^\d{6}$/.test(String(codigo))) return { ok: false, motivo: 'incorrecto', tentativas: (estado.tentativas ?? 0) + 1 };
  if (codigoCorresponde(codigo, estado.sal, estado.hash)) return { ok: true };
  return { ok: false, motivo: 'incorrecto', tentativas: (estado.tentativas ?? 0) + 1 };
}

module.exports = {
  VALIDADE_CODIGO_MS,
  VALIDADE_VERIFICACAO_MS,
  MAX_TENTATIVAS,
  normalizarEmail,
  emailValido,
  idDoEmail,
  gerarCodigo,
  gerarSal,
  hashDoCodigo,
  avaliarEnvio,
  avaliarTentativa,
};
