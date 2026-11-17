/**
 * Pesquisa da app (Fase 14: substitui o motor local por uma pesquisa no servidor).
 *
 * QUEM FAZ O QUÊ
 *   - Contas reais: `services/firebase/pesquisa.js` chama a Function `pesquisar` (functions/pesquisa), que só devolve o que ESTA pessoa
 *     pode ver (bloqueios, perfis privados, publicações só-para-amigos, eventos só-para-Kamones ficam de fora).
 *   - O que NUNCA se indexa no servidor continua a pesquisar-se AQUI, no telemóvel: as publicações do feed já carregado (incluem as dos
 *     amigos) e as actividades do próprio utilizador.
 *   - Demonstração: o motor simulado está em `utils/pesquisaDemo.js`.
 *
 * Este ficheiro só tem o que é comum: normalização de texto, separadores, tradução dos resultados do servidor para os grupos do ecrã e
 * os filtros locais.
 *
 * A comparação ignora maiúsculas e acentos ("ines" encontra "Inês") e todas as palavras escritas têm de aparecer (E lógico). O servidor
 * casa por PREFIXO de palavra ("kero run" encontra "Kero Runners"); o filtro local também aceita o meio da palavra.
 */

/** Separadores do ecrã. `servidor` é a categoria da Function (`null` = só local). */
export const CATEGORIAS_PESQUISA = [
  { id: 'TUDO', rotulo: 'Tudo', grupos: null, servidor: 'TUDO' },
  { id: 'PESSOAS', rotulo: 'Pessoas', grupos: ['pessoas'], servidor: 'PESSOAS' },
  { id: 'PUBLICACOES', rotulo: 'Publicações', grupos: ['publicacoes'], servidor: 'PUBLICACOES' },
  { id: 'BABULO', rotulo: 'Babulo', grupos: ['desafios'], servidor: 'DESAFIOS' },
  { id: 'MATANGA', rotulo: 'Matanga', grupos: ['clubes'], servidor: 'MATANGAS' },
  { id: 'EVENTOS', rotulo: 'Eventos', grupos: ['eventos'], servidor: 'EVENTOS' },
  { id: 'FEZADA', rotulo: 'Fezada', grupos: ['parceiros', 'recompensas'], servidor: 'FEZADA' },
  { id: 'ACTIVIDADES', rotulo: 'Actividades', grupos: ['actividades'], servidor: null },
];

export const ROTULO_TIPO_ACTIVIDADE = { CORRIDA: 'Corrida', CICLISMO: 'Ciclismo', CAMINHADA: 'Caminhada' };

/** Tipo do índice do servidor -> grupo do ecrã. */
export const GRUPO_DO_TIPO = {
  PESSOA: 'pessoas',
  PUBLICACAO: 'publicacoes',
  DESAFIO: 'desafios',
  MATANGA: 'clubes',
  EVENTO: 'eventos',
  PARCEIRO: 'parceiros',
  RECOMPENSA: 'recompensas',
};

export const GRUPOS = ['pessoas', 'publicacoes', 'desafios', 'clubes', 'eventos', 'parceiros', 'recompensas', 'actividades'];
export const gruposVazios = () => Object.fromEntries(GRUPOS.map(g => [g, []]));

/** Mínimo de letras de uma palavra para pesquisar no servidor (igual ao do servidor: functions/pesquisa/modelo.js). */
export const MIN_LETRAS = 2;
export const MAX_CONSULTA = 60;

// ---------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------
/** Minúsculas, sem acentos e sem espaços nas pontas. */
export function normalizar(texto = '') {
  return String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** "  Kero  runners " -> ['kero', 'runners'] */
export function dividirTermos(consulta = '') {
  return normalizar(consulta).split(/\s+/).filter(Boolean);
}

/** O servidor só responde a consultas com pelo menos uma palavra de 2 letras e até 60 caracteres. */
export function consultaValida(consulta = '') {
  const t = String(consulta).trim();
  return t.length <= MAX_CONSULTA && dividirTermos(t).some(p => p.length >= MIN_LETRAS);
}

/** Consulta pronta a enviar: espaços simples e no máximo MAX_CONSULTA caracteres. */
export const limparConsulta = (consulta = '') => String(consulta).trim().replace(/\s+/g, ' ').slice(0, MAX_CONSULTA);

// ---------------------------------------------------------------------
// Filtros locais (feed já carregado e actividades do próprio)
// ---------------------------------------------------------------------
/**
 * Relevância de um item para os termos (0 = não corresponde). `principal` é o título/nome; `apoio` os campos secundários.
 * Cada termo tem de aparecer em algum lado; começar uma palavra do título vale mais do que aparecer a meio.
 */
export function pontuarLocal({ principal = '', apoio = [] }, termos) {
  if (termos.length === 0) {return 1;}
  const p = normalizar(principal);
  const a = normalizar(apoio.filter(Boolean).join(' '));
  let total = 0;
  for (const t of termos) {
    let pontos = 0;
    if (p.startsWith(t)) {pontos = 4;}
    else if (p.includes(` ${t}`)) {pontos = 3;}
    else if (p.includes(t)) {pontos = 2;}
    else if (a.startsWith(t) || a.includes(` ${t}`)) {pontos = 1.5;}
    else if (a.includes(t)) {pontos = 1;}
    if (pontos === 0) {return 0;}
    total += pontos;
  }
  return total;
}

export function filtrarLocal(lista, termos, campos) {
  return lista
    .map((item, indice) => ({ item, indice, pontos: pontuarLocal(campos(item), termos) }))
    .filter(r => r.pontos > 0)
    .sort((x, y) => y.pontos - x.pontos || x.indice - y.indice)
    .map(r => r.item);
}

const PALAVRAS_TIPO = {
  CORRIDA: 'corrida correr kibidi',
  CICLISMO: 'ciclismo bicicleta pedalar pedalada',
  CAMINHADA: 'caminhada caminhar matutinar',
};

/**
 * O que só se pesquisa no telemóvel: as publicações do feed (visíveis a esta pessoa, incluem as de amigos) e as suas actividades.
 * @returns {{ publicacoes: object[], actividades: object[] }}
 */
export function pesquisarLocal({ consulta = '', publicacoes = [], actividades = [] }) {
  const termos = dividirTermos(consulta);
  if (termos.length === 0) {return { publicacoes: [], actividades: [] };}
  return {
    publicacoes: filtrarLocal(publicacoes, termos, p => ({
      principal: p.utilizador?.nome,
      apoio: [p.descricao, p.local, p.desafioTitulo, p.tag, 'publicacao dica'],
    })),
    actividades: filtrarLocal(actividades, termos, a => ({
      principal: a.titulo,
      apoio: ['actividade', ROTULO_TIPO_ACTIVIDADE[a.tipo], PALAVRAS_TIPO[a.tipo]],
    })),
  };
}

// ---------------------------------------------------------------------
// Resultados do servidor -> grupos do ecrã
// ---------------------------------------------------------------------
const doTipo = {
  PESSOA: r => ({ id: r.id, nome: r.dados?.nome ?? r.titulo, avatarUrl: r.dados?.avatarUrl ?? null, cidade: r.dados?.cidade ?? null, kmTotais: r.dados?.kmTotais ?? null }),
  PUBLICACAO: r => ({
    id: r.id,
    utilizador: { id: r.dados?.autorId ?? null, nome: r.dados?.autorNome ?? 'Alguém', avatarUrl: r.dados?.autorAvatarUrl ?? null },
    descricao: r.dados?.texto ?? null,
    distanciaKm: r.dados?.distanciaKm ?? null,
    tipoPublicacao: r.dados?.tipoPublicacao ?? null,
  }),
  DESAFIO: r => ({ id: r.id, titulo: r.titulo, descricao: r.dados?.descricao ?? null, fimMs: r.dados?.fimMs ?? null }),
  MATANGA: r => ({ id: r.id, nome: r.titulo, tipo: r.dados?.tipo ?? null, local: r.dados?.local ?? null, privada: r.dados?.privada === true, membros: r.dados?.numKamones ?? 0 }),
  EVENTO: r => ({ id: r.id, titulo: r.titulo, local: r.dados?.local ?? '', dataMs: r.dados?.dataMs ?? null }),
  PARCEIRO: r => ({ id: r.id, nome: r.titulo, categoria: r.dados?.categoria ?? null, logoUrl: r.dados?.logoUrl ?? null }),
  RECOMPENSA: r => ({ id: r.id, titulo: r.titulo, categoria: r.dados?.categoria ?? null, parceiroId: r.dados?.parceiroId ?? null, pontosNecessarios: r.dados?.pontosNecessarios ?? 0 }),
};

/** `resultados` da Function (lista plana ordenada) -> { pessoas: [...], publicacoes: [...], ... }. */
export function agruparResultadosServidor(resultados = []) {
  const grupos = gruposVazios();
  (Array.isArray(resultados) ? resultados : []).forEach(r => {
    const grupo = GRUPO_DO_TIPO[r?.tipo];
    const converter = doTipo[r?.tipo];
    if (!grupo || !converter || typeof r.id !== 'string') {return;}
    grupos[grupo].push(converter(r));
  });
  return grupos;
}

/** Junta o que veio do servidor com o que é só local. As publicações do feed vêm primeiro e não se repetem. */
export function fundirGrupos(servidor, local) {
  const grupos = { ...gruposVazios(), ...servidor };
  const locais = local?.publicacoes ?? [];
  const ids = new Set(locais.map(p => p.id));
  grupos.publicacoes = [...locais, ...(servidor?.publicacoes ?? []).filter(p => !ids.has(p.id))];
  grupos.actividades = local?.actividades ?? [];
  return grupos;
}

/** Quantos resultados tem cada separador (mostrado nos chips). */
export function contarPorCategoria(grupos) {
  const contagem = {};
  let total = 0;
  CATEGORIAS_PESQUISA.forEach(cat => {
    if (!cat.grupos) {return;}
    contagem[cat.id] = cat.grupos.reduce((soma, g) => soma + (grupos[g]?.length ?? 0), 0);
    total += contagem[cat.id];
  });
  contagem.TUDO = total;
  return contagem;
}

/** Resultados por pessoa e secção na vista «Tudo» (functions/pesquisa/modelo.js: RESULTADOS_TUDO). */
export const LIMITE_TUDO = 4;

/**
 * Números dos separadores que se SABEM com certeza (`null` = ainda não se sabe, não se mostra número):
 *   - actividades: só locais, sempre exacto;
 *   - separador já carregado: exacto;
 *   - vista «Tudo» carregada e secção abaixo do limite por secção: exacto (se atingiu o limite pode haver mais).
 */
export function contagensConhecidas({ porCategoria = {}, local = { publicacoes: [], actividades: [] } }) {
  const contagem = {};
  CATEGORIAS_PESQUISA.forEach(cat => {
    if (cat.id === 'TUDO') {return;}
    if (cat.servidor === null) {
      contagem[cat.id] = local.actividades.length;
      return;
    }
    const carregado = porCategoria[cat.servidor];
    const tudo = porCategoria.TUDO;
    let fonte = null;
    if (carregado) {fonte = carregado;}
    else if (tudo && cat.grupos.every(g => g === 'publicacoes' || (tudo[g]?.length ?? 0) < LIMITE_TUDO)) {fonte = tudo;}
    if (!fonte) {
      contagem[cat.id] = null;
      return;
    }
    const fundido = fundirGrupos(fonte, local);
    contagem[cat.id] = cat.grupos.reduce((soma, g) => soma + (fundido[g]?.length ?? 0), 0);
  });
  return contagem;
}

export default {
  CATEGORIAS_PESQUISA, ROTULO_TIPO_ACTIVIDADE, normalizar, dividirTermos, consultaValida, limparConsulta,
  pesquisarLocal, agruparResultadosServidor, fundirGrupos, contarPorCategoria,
};
