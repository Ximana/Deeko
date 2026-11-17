/** Regras de pontuação: valores por omissão (iguais a functions/pontuacao/regras.js) e descrição dos campos. */
export const REGRAS_OMISSAO = {
  versao: 1,
  pontosPorKm: { CORRIDA: 20, CICLISMO: 10, CAMINHADA: 20 },
  pontosPorKmOmissao: 15,
  pontosPorMinuto: 1,
  pontosPorActividadeConcluida: 5,
  pontosPorConsistencia: { diasSeguidosMinimo: 3, pontos: 15 },
  pontosPorDesafio: 50,
  pontosPorParticipacaoEvento: 30,
  bonusActividadePatrocinada: { multiplicador: 1.5 },
  sinalizadas: { pagaTempo: true },
  limites: { minutosMaxPorActividade: 300, pontosMaxPorActividade: 2500, pontosMaxPorDia: 4000 },
};

export const GRUPOS_REGRAS = [
  {
    titulo: 'Por actividade',
    campos: [
      { caminho: ['pontosPorKm', 'CORRIDA'], rotulo: 'Pontos por km — Corrida', min: 0, max: 1000, passo: 0.5 },
      { caminho: ['pontosPorKm', 'CICLISMO'], rotulo: 'Pontos por km — Ciclismo', min: 0, max: 1000, passo: 0.5 },
      { caminho: ['pontosPorKm', 'CAMINHADA'], rotulo: 'Pontos por km — Caminhada', min: 0, max: 1000, passo: 0.5 },
      { caminho: ['pontosPorKmOmissao'], rotulo: 'Pontos por km — outros tipos', min: 0, max: 1000, passo: 0.5 },
      { caminho: ['pontosPorMinuto'], rotulo: 'Pontos por minuto activo', min: 0, max: 100, passo: 0.1 },
      { caminho: ['pontosPorActividadeConcluida'], rotulo: 'Bónus por actividade concluída', min: 0, max: 10000, passo: 1 },
    ],
  },
  {
    titulo: 'Bónus',
    campos: [
      { caminho: ['pontosPorConsistencia', 'diasSeguidosMinimo'], rotulo: 'Dias seguidos para o bónus de consistência', min: 1, max: 366, passo: 1 },
      { caminho: ['pontosPorConsistencia', 'pontos'], rotulo: 'Pontos do bónus de consistência', min: 0, max: 10000, passo: 1 },
      { caminho: ['pontosPorDesafio'], rotulo: 'Pontos por desafio concluído (omissão)', min: 0, max: 100000, passo: 1, ajuda: 'Cada desafio pode ter o seu valor próprio.' },
      { caminho: ['pontosPorParticipacaoEvento'], rotulo: 'Pontos por participar num evento', min: 0, max: 100000, passo: 1 },
      { caminho: ['bonusActividadePatrocinada', 'multiplicador'], rotulo: 'Multiplicador em actividades patrocinadas', min: 1, max: 10, passo: 0.1, ajuda: '1 = sem bónus.' },
    ],
  },
  {
    titulo: 'Limites anti-abuso',
    campos: [
      { caminho: ['limites', 'minutosMaxPorActividade'], rotulo: 'Minutos máximos que contam por actividade', min: 1, max: 2880, passo: 1 },
      { caminho: ['limites', 'pontosMaxPorActividade'], rotulo: 'Pontos máximos por actividade', min: 1, max: 1000000, passo: 1 },
      { caminho: ['limites', 'pontosMaxPorDia'], rotulo: 'Pontos máximos por dia', min: 1, max: 1000000, passo: 1 },
    ],
  },
];

export const CAMPO_PAGA_TEMPO = ['sinalizadas', 'pagaTempo'];
export const ler = (o, caminho) => caminho.reduce((a, k) => (a == null ? undefined : a[k]), o);
export function pôr(o, caminho, valor) {
  const copia = structuredClone(o);
  let alvo = copia;
  caminho.slice(0, -1).forEach(k => { alvo[k] = alvo[k] ?? {}; alvo = alvo[k]; });
  alvo[caminho.at(-1)] = valor;
  return copia;
}
export const nomeCaminho = c => c.join('.');

/** Documento do Firestore (ou nada) -> regras completas, só com os campos editáveis. */
export function regrasDoDocumento(doc) {
  const base = structuredClone(REGRAS_OMISSAO);
  const todos = [...GRUPOS_REGRAS.flatMap(g => g.campos.map(c => c.caminho)), CAMPO_PAGA_TEMPO];
  let r = base;
  todos.forEach(c => {
    const v = ler(doc, c);
    if (v !== undefined && v !== null) r = pôr(r, c, v);
  });
  delete r.versao;
  return r;
}

/** Texto -> número; devolve null se vazio/inválido (o formulário mostra o erro). */
export const paraNumero = t => (t === '' || t == null || Number.isNaN(Number(t)) ? null : Number(t));

/** Valida no cliente (o servidor valida outra vez, com os mesmos limites). Devolve { [nomeCaminho]: erro }. */
export function validarRegras(r) {
  const erros = {};
  GRUPOS_REGRAS.forEach(g => g.campos.forEach(c => {
    const v = ler(r, c.caminho);
    if (typeof v !== 'number' || !Number.isFinite(v)) erros[nomeCaminho(c.caminho)] = 'Indica um número.';
    else if (v < c.min || v > c.max) erros[nomeCaminho(c.caminho)] = `Entre ${c.min} e ${c.max}.`;
    else if (c.passo === 1 && !Number.isInteger(v)) erros[nomeCaminho(c.caminho)] = 'Número inteiro.';
  }));
  if (!erros['limites.pontosMaxPorActividade'] && !erros['limites.pontosMaxPorDia'] && r.limites.pontosMaxPorActividade > r.limites.pontosMaxPorDia) {
    erros['limites.pontosMaxPorActividade'] = 'Não pode ser maior do que o limite diário.';
  }
  return erros;
}

/** Diferenças entre duas regras, para mostrar antes de confirmar. */
export function diferencas(antes, depois) {
  const campos = [...GRUPOS_REGRAS.flatMap(g => g.campos), { caminho: CAMPO_PAGA_TEMPO, rotulo: 'Paga o tempo das actividades sinalizadas' }];
  return campos
    .map(c => ({ rotulo: c.rotulo, de: ler(antes, c.caminho), para: ler(depois, c.caminho) }))
    .filter(d => d.de !== d.para);
}

/** Estimativa ilustrativa (sem tectos, bónus nem consistência): `km`, `minutos`, tipo. */
export const estimar = (r, tipo, km, minutos) =>
  Math.round(km * (r.pontosPorKm[tipo] ?? r.pontosPorKmOmissao) + minutos * r.pontosPorMinuto + r.pontosPorActividadeConcluida);
