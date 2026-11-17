/**
 * Convites (Fase 14) no back-office: funções PURAS (testam-se sem browser). Quem decide é sempre o servidor (functions/convites/):
 * aqui só se prepara o que se mostra e se valida o formulário (o servidor volta a validar). Espelha functions/convites/modelo.js.
 */

/** Limites da configuração: [mínimo, máximo, inteiro?]. Iguais aos do servidor (LIMITES_CONFIG). */
export const LIMITES_CONFIG = {
  pontosConvidante: { min: 0, max: 5000, inteiro: true, rotulo: 'Pontos para quem convida' },
  pontosConvidado: { min: 0, max: 5000, inteiro: true, rotulo: 'Pontos de boas-vindas para quem entra' },
  distanciaMinimaKm: { min: 0.1, max: 50, inteiro: false, rotulo: 'Distância mínima da 1.ª actividade (km)' },
  janelaAtribuicaoDias: { min: 1, max: 60, inteiro: true, rotulo: 'Dias para aplicar o código após o registo' },
  janelaRecompensaDias: { min: 1, max: 180, inteiro: true, rotulo: 'Dias para fazer a 1.ª actividade' },
  maxRecompensasConvidante: { min: 0, max: 1000, inteiro: true, rotulo: 'Máximo de recompensas por convidante (total)' },
  maxRecompensasPorDia: { min: 0, max: 100, inteiro: true, rotulo: 'Máximo de recompensas por convidante em 24 h' },
  maxRegistosPorDia: { min: 1, max: 500, inteiro: true, rotulo: 'Máximo de registos por código em 24 h (acima disto, revisão)' },
};

export const CONFIG_OMISSAO = {
  activo: true, pontosConvidante: 100, pontosConvidado: 50, distanciaMinimaKm: 1, janelaAtribuicaoDias: 7, janelaRecompensaDias: 30,
  maxRecompensasConvidante: 20, maxRecompensasPorDia: 3, maxRegistosPorDia: 15,
};

/** Configuração do servidor -> formulário (texto). */
export function configParaForm(c) {
  const base = { ...CONFIG_OMISSAO, ...(c ?? {}) };
  const f = { activo: base.activo !== false };
  Object.keys(LIMITES_CONFIG).forEach(k => { f[k] = String(base[k]); });
  return f;
}

/** Valida o formulário. Devolve `{ erros }` (por campo) ou `{ config }` pronta a enviar. */
export function validarConfig(f) {
  const erros = {};
  const config = { activo: f?.activo === true };
  Object.entries(LIMITES_CONFIG).forEach(([k, l]) => {
    const texto = String(f?.[k] ?? '').trim().replace(',', '.');
    const v = Number(texto);
    if (texto === '' || !Number.isFinite(v)) erros[k] = 'Número inválido.';
    else if (v < l.min || v > l.max) erros[k] = `Entre ${l.min} e ${l.max}.`;
    else if (l.inteiro && !Number.isInteger(v)) erros[k] = 'Tem de ser inteiro.';
    else config[k] = v;
  });
  return Object.keys(erros).length ? { erros } : { config };
}

/** O que a recompensa custa, no pior caso, por cada convidante: usa-se para o ecrã de configuração avisar a equipa. */
export function custoMaximoPorConvidante(c) {
  return (Number(c?.pontosConvidante) + Number(c?.pontosConvidado)) * Number(c?.maxRecompensasConvidante);
}

/** Só se decide o que está à espera da equipa: aprovar paga (uma vez) os dois; recusar fecha. */
export const podeAprovar = i => i?.estado === 'REVISAO';
export const podeRecusar = i => i?.estado === 'REVISAO' || i?.estado === 'PENDENTE';

const tiraAcentos = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function filtrarIndicacoes(lista, { termo = '', estado = '' } = {}) {
  const t = tiraAcentos(termo).trim();
  return (lista ?? []).filter(i => {
    if (estado && i.estado !== estado) return false;
    if (!t) return true;
    return [i.convidadoNome, i.convidanteNome, i.codigo, i.convidadoId, i.convidanteId].some(c => tiraAcentos(c).includes(t));
  });
}

export function resumirIndicacoes(contagens) {
  const c = contagens ?? {};
  const n = k => (Number.isFinite(c[k]) ? c[k] : 0);
  return {
    total: ['PENDENTE', 'REVISAO', 'RECOMPENSADA', 'RECUSADA', 'EXPIRADA'].reduce((s, k) => s + n(k), 0),
    pendentes: n('PENDENTE'), aRever: n('REVISAO'), recompensadas: n('RECOMPENSADA'), recusadas: n('RECUSADA'), expiradas: n('EXPIRADA'),
  };
}
