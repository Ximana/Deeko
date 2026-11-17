'use strict';

/**
 * Modelo dos convites com código (Fase 14).
 *
 *   convites/{codigo}              { codigo, donoId, activo, numRegistos, numRecompensas, criadoEm }   só o servidor escreve; o dono lê
 *   indicacoes/{convidadoUid}      UMA por conta convidada (o id garante que ninguém é indicado duas vezes)
 *       { codigo, convidanteId, convidadoId, convidadoNome (1.º nome), estado, motivo, criadoEm, actividadeId,
 *         recompensadaEm, pontosConvidante, pontosConvidado, decididaPor, decididaEm }
 *   utilizadores/{uid}.codigoConvite    o código de quem convida (espelho, para a app mostrar sem outra leitura)
 *   utilizadores/{uid}.indicadoPor      uid de quem convidou (só o servidor escreve)
 *   configuracao/convites          valores da recompensa e limites (só admin; `normalizarConfig` protege dos valores inválidos)
 *
 * CICLO DE UMA INDICAÇÃO
 *   registo   a conta nova aplica o código  -> PENDENTE (sem pontos)
 *   1.ª actividade VÁLIDA (≥ distância mínima, dentro da janela) -> RECOMPENSADA: os DOIS recebem pontos, numa só transacção
 *   suspeita  -> REVISAO (ninguém recebe até a equipa decidir: aprovar paga, recusar fecha)
 *   sem actividade na janela -> EXPIRADA
 *
 * ANTI-ABUSO (a recompensa NUNCA depende de só registar-se)
 *   - o convidado tem de fazer uma actividade que o servidor validou (GPS, anti-fraude da Fase 4): não se compra com contas vazias;
 *   - uma conta = um NIF (reserva já existente no registo) e uma só indicação por conta;
 *   - o código só se aplica no início da vida da conta e antes de qualquer actividade;
 *   - nunca a si próprio nem entre pessoas bloqueadas; contas desactivadas não recebem nem dão;
 *   - o mesmo telemóvel (instalação) em quem convida e em quem é convidado => REVISAO;
 *   - tectos por convidante (por dia e no total) => REVISAO; picos de registos por código => REVISAO;
 *   - pontos de convite NÃO contam para o ranking (não se sobe ao topo a convidar).
 */

const ESTADO = { PENDENTE: 'PENDENTE', RECOMPENSADA: 'RECOMPENSADA', REVISAO: 'REVISAO', RECUSADA: 'RECUSADA', EXPIRADA: 'EXPIRADA' };

const MOTIVO = {
  DISPOSITIVO_PARTILHADO: 'DISPOSITIVO_PARTILHADO',
  LIMITE_DIARIO: 'LIMITE_DIARIO',
  LIMITE_TOTAL: 'LIMITE_TOTAL',
  MUITOS_REGISTOS: 'MUITOS_REGISTOS',
  CONTA_DESACTIVADA: 'CONTA_DESACTIVADA',
};

const DIA_MS = 24 * 3600 * 1000;

/** Valores por omissão (editáveis no back-office). */
const CONFIG_OMISSAO = {
  versao: 1,
  activo: true,
  pontosConvidante: 100,
  pontosConvidado: 50,
  distanciaMinimaKm: 1,
  janelaAtribuicaoDias: 7,
  janelaRecompensaDias: 30,
  maxRecompensasConvidante: 20,
  maxRecompensasPorDia: 3,
  maxRegistosPorDia: 15,
};

const LIMITES_CONFIG = {
  pontosConvidante: [0, 5000],
  pontosConvidado: [0, 5000],
  distanciaMinimaKm: [0.1, 50],
  janelaAtribuicaoDias: [1, 60],
  janelaRecompensaDias: [1, 180],
  maxRecompensasConvidante: [0, 1000],
  maxRecompensasPorDia: [0, 100],
  maxRegistosPorDia: [1, 500],
};

/** Só a distância mínima aceita decimais (0,5 km); todos os outros valores são inteiros. */
const DECIMAIS = new Set(['distanciaMinimaKm']);
const eNumero = v => typeof v === 'number' && Number.isFinite(v);

/** Documento (ou nada) -> configuração efectiva. Nunca lança: o inválido volta ao valor por omissão. */
function normalizarConfig(bruto) {
  const b = bruto && typeof bruto === 'object' ? bruto : {};
  const c = { ...CONFIG_OMISSAO };
  Object.entries(LIMITES_CONFIG).forEach(([campo, [min, max]]) => {
    const v = b[campo];
    if (eNumero(v) && v >= min && v <= max && (DECIMAIS.has(campo) || Number.isInteger(v))) c[campo] = v;
  });
  if (typeof b.activo === 'boolean') c.activo = b.activo;
  if (Number.isInteger(b.versao) && b.versao >= 1) c.versao = b.versao;
  return c;
}

/** Valida uma configuração enviada pelo back-office (estrita: rejeita em vez de corrigir). Devolve { valor } ou { erro }. */
function validarConfig(d) {
  if (!d || typeof d !== 'object') return { erro: 'Configuração inválida.' };
  const valor = {};
  for (const [campo, [min, max]] of Object.entries(LIMITES_CONFIG)) {
    const v = d[campo];
    if (!eNumero(v) || v < min || v > max) return { erro: `${campo}: tem de estar entre ${min} e ${max}.` };
    if (!DECIMAIS.has(campo) && !Number.isInteger(v)) return { erro: `${campo}: tem de ser um número inteiro.` };
    valor[campo] = v;
  }
  if (typeof d.activo !== 'boolean') return { erro: 'activo: tem de ser verdadeiro ou falso.' };
  valor.activo = d.activo;
  return { valor };
}

// ------------------------------------------------------------------------------------ código
/** Sem 0/O/1/I para não se confundirem ao ditar (o mesmo alfabeto dos códigos das Matangas). */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TAMANHO = 6;
const { CODIGO_PREFIXO: PREFIXO } = require('../marca.gerada'); // packages/marca/marca.json

function gerarCodigo(aleatorio = Math.random) {
  let s = '';
  for (let i = 0; i < TAMANHO; i += 1) s += ALFABETO[Math.floor(aleatorio() * ALFABETO.length)];
  return s;
}

/** «deeko-8f3k2a», «DEEKO 8F3K2A», «8f3k2a» -> `8F3K2A`; algo inválido -> `null`. */
function normalizarCodigo(bruto) {
  if (typeof bruto !== 'string' || bruto.length > 40) return null;
  let t = bruto.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (t.length === TAMANHO + PREFIXO.length && t.startsWith(PREFIXO)) t = t.slice(PREFIXO.length);
  if (t.length !== TAMANHO) return null;
  return [...t].every(c => ALFABETO.includes(c)) ? t : null;
}

/** O que se mostra ao utilizador: `DEEKO-8F3K2A`. */
const codigoVisivel = codigo => `${PREFIXO}-${codigo}`;

const primeiroNome = nome => String(nome ?? '').trim().split(/\s+/)[0]?.slice(0, 30) || null;

/** Link de partilha (Universal Link / App Link; ver functions/partilha e docs). */
const ligacaoConvite = (dominio, codigo) => `https://${dominio}/convite/${codigo}`;

const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
};

module.exports = {
  ESTADO, MOTIVO, DIA_MS, CONFIG_OMISSAO, LIMITES_CONFIG, DECIMAIS, ALFABETO, TAMANHO, PREFIXO,
  normalizarConfig, validarConfig, gerarCodigo, normalizarCodigo, codigoVisivel, primeiroNome, ligacaoConvite, emMs,
};
