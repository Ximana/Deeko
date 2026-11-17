/**
 * Motor de pesquisa SIMULADO da conta de demonstração (Fase 14: deixou de ser o motor da app).
 *
 * As contas reais pesquisam no servidor (functions/pesquisa, via `services/firebase/pesquisa.js`); este ficheiro só serve o modo
 * demonstração (sem rede nem conta) com os dados de `dadosSimulados`, e `obterPessoa`, que os ecrãs de perfil de demonstração usam.
 * Texto e categorias vivem em `utils/pesquisa.js`.
 */
import {
  amigos,
  ranking,
  pedidosAmizade,
  feedInicio,
  feedAmigos,
  comentariosSimulados,
  membrosClubePorId,
  desafios,
  parceiros,
  recompensas,
  CATEGORIAS_PARCEIRO,
} from './dadosSimulados';

import { CATEGORIAS_PESQUISA, ROTULO_TIPO_ACTIVIDADE, dividirTermos, normalizar } from './pesquisa';

// Palavras que também devem encontrar cada tipo de actividade (inclui a
// gíria usada na app: Kibidi = corrida, Matutinar = caminhada).
const PALAVRAS_TIPO = {
  CORRIDA: 'corrida correr kibidi',
  CICLISMO: 'ciclismo bicicleta pedalar pedalada',
  CAMINHADA: 'caminhada caminhar matutinar',
};

const PALAVRAS_TIPO_DESAFIO = {
  DISTANCIA: 'distancia quilometros km',
  NUMERO_ACTIVIDADES: 'actividades treinos',
  TEMPO_ACTIVO: 'tempo horas minutos',
};

/**
 * Relevância de um item para os termos pesquisados (0 = não corresponde).
 * `principal` é o título/nome; `apoio` são os campos secundários.
 * Cada termo tem de aparecer em algum lado; começar uma palavra do título
 * vale mais do que aparecer a meio, e o título vale mais do que o apoio.
 */
function pontuar({ principal = '', apoio = [] }, termos) {
  if (termos.length === 0) return 1; // sem termos = "listar tudo", ordem original
  const p = normalizar(principal);
  const a = normalizar(apoio.filter(Boolean).join(' '));
  let total = 0;
  for (const t of termos) {
    let pontos = 0;
    if (p.startsWith(t)) pontos = 4;
    else if (p.includes(` ${t}`)) pontos = 3;
    else if (p.includes(t)) pontos = 2;
    else if (a.startsWith(t) || a.includes(` ${t}`)) pontos = 1.5;
    else if (a.includes(t)) pontos = 1;
    if (pontos === 0) return 0;
    total += pontos;
  }
  return total;
}

function filtrar(lista, termos, campos) {
  return lista
    .map((item, indice) => ({ item, indice, pontos: pontuar(campos(item), termos) }))
    .filter(r => r.pontos > 0)
    .sort((x, y) => y.pontos - x.pontos || x.indice - y.indice)
    .map(r => r.item);
}

// ---------------------------------------------------------------------
// Pessoas - índice único, sem repetidos, juntando todas as fontes
// ---------------------------------------------------------------------
let cachePessoas = null;

function construirPessoas() {
  const mapa = new Map();
  const juntar = (u, extra = {}) => {
    if (!u?.id) return;
    const actual = mapa.get(u.id) ?? { id: u.id, nome: u.nome, avatarUrl: u.avatarUrl ?? null };
    mapa.set(u.id, { ...actual, ...extra });
  };

  feedInicio.forEach(p => juntar(p.utilizador));
  feedAmigos.forEach(p => juntar(p.utilizador));
  Object.values(comentariosSimulados).flat().forEach(c => juntar(c.utilizador));
  Object.values(membrosClubePorId).flat().forEach(m => juntar(m));
  ranking.forEach(r => juntar({ id: r.id, nome: r.nome }, { pontos: r.pontos, posicao: r.posicao }));
  pedidosAmizade.forEach(p => juntar(p.utilizador, { relacao: 'PEDIDO' }));
  amigos.forEach(a => juntar(a, { nivel: a.nivel, mutuos: a.mutuos, relacao: 'AMIGO' }));

  return Array.from(mapa.values());
}

/** Todas as pessoas conhecidas da app (amigos, comunidade, autores...). */
export function obterPessoas() {
  if (!cachePessoas) cachePessoas = construirPessoas();
  return cachePessoas;
}

/** Uma pessoa pelo id (ou `null`). `relacao`: 'AMIGO' | 'PEDIDO' | undefined. */
export function obterPessoa(id) {
  return obterPessoas().find(p => p.id === id) ?? null;
}

// ---------------------------------------------------------------------
// Pesquisa
// ---------------------------------------------------------------------
/**
 * @param {object}   args
 * @param {string}   args.consulta  texto escrito (pode ser vazio = listar tudo)
 * @param {object}   args.dados     fontes que vivem fora deste ficheiro:
 *   - utilizadorId  id de quem pesquisa (é excluído das pessoas)
 *   - publicacoes   publicações visíveis no feed
 *   - clubes        clubes já com o estado de adesão
 *   - eventos       eventos já com o estado de inscrição
 *   - actividades   actividades do utilizador (reais + exemplos)
 * @returns {{ grupos: object, contagem: object, total: number }}
 *   `grupos` tem uma lista ordenada por cada tipo de resultado.
 */
export function pesquisar({ consulta = '', dados = {} }) {
  const termos = dividirTermos(consulta);
  const {
    utilizadorId = null,
    publicacoes = [],
    clubes = [],
    eventos = [],
    actividades = [],
  } = dados;

  const grupos = {
    pessoas: filtrar(
      obterPessoas().filter(p => p.id !== utilizadorId),
      termos,
      p => ({ principal: p.nome, apoio: [p.nivel ? `nivel ${p.nivel}` : '', p.relacao === 'AMIGO' ? 'amigo' : ''] }),
    ),
    publicacoes: filtrar(publicacoes, termos, p => ({
      principal: p.utilizador?.nome,
      apoio: [p.descricao, p.local, p.desafioTitulo, p.tag, 'publicacao dica'],
    })),
    desafios: filtrar(desafios, termos, d => ({
      principal: d.titulo,
      apoio: [
        'babulo desafio',
        d.ambito === 'EQUIPA' ? 'equipa' : 'individual',
        PALAVRAS_TIPO_DESAFIO[d.tipo],
      ],
    })),
    clubes: filtrar(clubes, termos, c => ({
      principal: c.nome,
      apoio: ['matanga clube grupo', c.descricao, PALAVRAS_TIPO[c.tipo]],
    })),
    eventos: filtrar(eventos, termos, e => ({
      principal: e.titulo,
      apoio: ['evento', e.local, e.organizador, e.descricao, PALAVRAS_TIPO[e.tipo], e.patrocinado ? 'patrocinado' : ''],
    })),
    parceiros: filtrar(parceiros, termos, p => ({
      principal: p.nome,
      apoio: ['parceiro fezada', CATEGORIAS_PARCEIRO[p.categoria]?.rotulo, p.descricao],
    })),
    recompensas: filtrar(recompensas, termos, r => ({
      principal: r.titulo,
      apoio: ['recompensa fezada loja', r.parceiro, r.categoria],
    })),
    actividades: filtrar(actividades, termos, a => ({
      principal: a.titulo,
      apoio: ['actividade', ROTULO_TIPO_ACTIVIDADE[a.tipo], PALAVRAS_TIPO[a.tipo]],
    })),
  };

  // Quantos resultados tem cada separador (mostrado nos chips).
  const contagem = {};
  let total = 0;
  CATEGORIAS_PESQUISA.forEach(cat => {
    if (!cat.grupos) return;
    contagem[cat.id] = cat.grupos.reduce((soma, g) => soma + grupos[g].length, 0);
    total += contagem[cat.id];
  });
  contagem.TUDO = total;

  return { grupos, contagem, total };
}

export default { pesquisar, obterPessoas, obterPessoa };
