'use strict';
const { HttpsError } = require('firebase-functions/v2/https');

/** Pequenas funções de validação ESTRITA (ao contrário de pontuacao/regras.js, que corrige em silêncio). */
const invalido = msg => new HttpsError('invalid-argument', msg);

const objecto = (v, nome) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw invalido(`${nome}: tem de ser um objecto.`);
  return v;
};

function texto(v, nome, { min = 0, max = 200, opcional = false } = {}) {
  if (v == null || v === '') {
    if (opcional || min === 0) return null;
    throw invalido(`${nome}: obrigatório.`);
  }
  if (typeof v !== 'string') throw invalido(`${nome}: tem de ser texto.`);
  const t = v.trim().replace(/\s+/g, ' ');
  if (t.length < min) throw invalido(`${nome}: mínimo ${min} caracteres.`);
  if (t.length > max) throw invalido(`${nome}: máximo ${max} caracteres.`);
  // sem caracteres de controlo
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(t)) throw invalido(`${nome}: caracteres inválidos.`);
  return t;
}

/** Texto de várias linhas (descrições). */
function textoLongo(v, nome, { max = 500 } = {}) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string') throw invalido(`${nome}: tem de ser texto.`);
  const t = v.trim();
  if (t.length > max) throw invalido(`${nome}: máximo ${max} caracteres.`);
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(t)) throw invalido(`${nome}: caracteres inválidos.`);
  return t || null;
}

function numero(v, nome, { min = -Infinity, max = Infinity, inteiro = false, opcional = false } = {}) {
  if (v == null || v === '') {
    if (opcional) return null;
    throw invalido(`${nome}: obrigatório.`);
  }
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw invalido(`${nome}: tem de ser um número.`);
  if (inteiro && !Number.isInteger(n)) throw invalido(`${nome}: tem de ser um número inteiro.`);
  if (n < min || n > max) throw invalido(`${nome}: tem de estar entre ${min} e ${max}.`);
  return n;
}

function opcao(v, nome, permitidos) {
  if (!permitidos.includes(v)) throw invalido(`${nome}: tem de ser um de ${permitidos.join(', ')}.`);
  return v;
}

function booleano(v, nome, omissao) {
  if (v == null) {
    if (omissao !== undefined) return omissao;
    throw invalido(`${nome}: obrigatório.`);
  }
  if (typeof v !== 'boolean') throw invalido(`${nome}: tem de ser verdadeiro/falso.`);
  return v;
}

/** Só https (a mesma regra das fotos de perfil). */
function urlHttps(v, nome, { opcional = true } = {}) {
  if (v == null || v === '') {
    if (opcional) return null;
    throw invalido(`${nome}: obrigatório.`);
  }
  if (typeof v !== 'string' || v.length > 2048 || !/^https:\/\/[^\s]+$/.test(v.trim())) throw invalido(`${nome}: tem de ser um endereço https.`);
  try {
    new URL(v.trim());
  } catch {
    throw invalido(`${nome}: endereço inválido.`);
  }
  return v.trim();
}

function data(v, nome, { opcional = false } = {}) {
  if (v == null || v === '') {
    if (opcional) return null;
    throw invalido(`${nome}: obrigatória.`);
  }
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) throw invalido(`${nome}: data inválida.`);
  if (d.getUTCFullYear() < 2020 || d.getUTCFullYear() > 2100) throw invalido(`${nome}: fora do intervalo permitido.`);
  return d;
}

const motivo = (v, { obrigatorio = false } = {}) => {
  const t = texto(v, 'motivo', { min: obrigatorio ? 5 : 0, max: 500, opcional: !obrigatorio });
  if (obrigatorio && !t) throw invalido('Indica o motivo da alteração (mínimo 5 caracteres).');
  return t;
};

const soChaves = (o, permitidas, nome) => {
  const extra = Object.keys(o).filter(k => !permitidas.includes(k));
  if (extra.length) throw invalido(`${nome}: campos desconhecidos (${extra.join(', ')}).`);
};

module.exports = { invalido, objecto, texto, textoLongo, numero, opcao, booleano, urlHttps, data, motivo, soChaves };
