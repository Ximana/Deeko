'use strict';

/**
 * Modelo da pesquisa global (Fase 14, decisão D3).
 *
 * MOTOR: um índice próprio em `indicePesquisa/{tipo}.{id}` mantido por Functions (gatilhos sobre as colecções de origem + reconstrução
 * pelo back-office). Só o servidor lê e escreve: o cliente NUNCA lista o índice (as regras negam tudo) e consulta-o através da chamada
 * `pesquisar`, que aplica a privacidade e os bloqueios de QUEM pergunta. Não há serviço externo (Algolia/Typesense): o Firestore faz
 * correspondência por PREFIXO de palavra (`prefixos` + array-contains) e o servidor afina (todas as palavras, pontuação, filtros).
 * Se um dia a pesquisa precisar de mais (tolerância a erros, correspondência a meio da palavra), troca-se o motor em `servico.js`; o
 * modelo (o que se indexa e quem pode ver) mantém-se.
 *
 * PRIVACIDADE - só entra no índice o que é descobrível por quem não é amigo:
 *   PESSOA       perfil público e não suspenso => visibilidade PUBLICO. Perfil PRIVADO => visibilidade AMIGOS (só os amigos o encontram;
 *                a pesquisa de nomes para pedir amizade continua a ser `procurarPessoas`).
 *   PUBLICACAO   só visibilidade PUBLICA e estado ACTIVA. Publicações para amigos NÃO se indexam (a app pesquisa o feed já carregado).
 *   DESAFIO      estado ACTIVO e ainda não terminado.
 *   MATANGA      estado ACTIVA (as privadas também aparecem na lista da app: nome, tipo e local; entra-se por convite) .
 *   EVENTO       visibilidade PUBLICO, estado ACTIVO e ainda não terminado (eventos só para Kamones nunca saem).
 *   PARCEIRO / RECOMPENSA   estado ACTIVO (recompensa: dentro da validade).
 * Tudo o resto (rascunho, em revisão, removido, cancelado, arquivado, expirado) SAI do índice: `entradaDe*` devolve `null` e o serviço apaga.
 *
 * O que se guarda para MOSTRAR (`dados`) é o mínimo para desenhar a linha do resultado; nunca texto privado, contactos nem localização exacta.
 */

const TIPO = {
  PESSOA: 'PESSOA',
  PUBLICACAO: 'PUBLICACAO',
  DESAFIO: 'DESAFIO',
  MATANGA: 'MATANGA',
  EVENTO: 'EVENTO',
  PARCEIRO: 'PARCEIRO',
  RECOMPENSA: 'RECOMPENSA',
};
const TIPOS = Object.values(TIPO);

/** Colecção de origem de cada tipo (para a reconstrução e os gatilhos). */
const ORIGEM = {
  [TIPO.PESSOA]: 'perfisPublicos',
  [TIPO.PUBLICACAO]: 'publicacoes',
  [TIPO.DESAFIO]: 'desafios',
  [TIPO.MATANGA]: 'matangas',
  [TIPO.EVENTO]: 'eventos',
  [TIPO.PARCEIRO]: 'parceiros',
  [TIPO.RECOMPENSA]: 'recompensas',
};

const VISIBILIDADE = { PUBLICO: 'PUBLICO', AMIGOS: 'AMIGOS' };

/** Categorias da app (separadores do ecrã) -> tipos do índice. */
const CATEGORIA = {
  TUDO: 'TUDO',
  PESSOAS: 'PESSOAS',
  PUBLICACOES: 'PUBLICACOES',
  DESAFIOS: 'DESAFIOS',
  MATANGAS: 'MATANGAS',
  EVENTOS: 'EVENTOS',
  FEZADA: 'FEZADA',
};
const TIPOS_DA_CATEGORIA = {
  [CATEGORIA.PESSOAS]: [TIPO.PESSOA],
  [CATEGORIA.PUBLICACOES]: [TIPO.PUBLICACAO],
  [CATEGORIA.DESAFIOS]: [TIPO.DESAFIO],
  [CATEGORIA.MATANGAS]: [TIPO.MATANGA],
  [CATEGORIA.EVENTOS]: [TIPO.EVENTO],
  [CATEGORIA.FEZADA]: [TIPO.PARCEIRO, TIPO.RECOMPENSA],
  [CATEGORIA.TUDO]: TIPOS,
};

const LIMITES = {
  CONSULTA_MIN: 2,
  CONSULTA_MAX: 60,
  MAX_TERMOS: 5,
  PREFIXO_MIN: 2,
  PREFIXO_MAX: 10,
  /** Palavras distintas indexadas por documento (um texto de 500 letras não enche o documento de prefixos). */
  MAX_PALAVRAS: 48,
  /** Candidatos lidos por tipo: na vista «Tudo» (poucos por secção) e num separador (lista completa). */
  CANDIDATOS_TUDO: 12,
  CANDIDATOS_SEPARADOR: 45,
  RESULTADOS_TUDO: 4,
  RESULTADOS_SEPARADOR: 30,
  /** Pesquisas por pessoa e por minuto (cada uma lê dezenas de documentos). */
  PESQUISAS_POR_MINUTO: 30,
  LOTE_RECONSTRUCAO: 200,
  TITULO_MAX: 120,
  SUBTITULO_MAX: 140,
};

// -------------------------------------------------------------------------------------- texto
/** Minúsculas, sem acentos, só letras e dígitos separados por espaços. */
function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Palavras da pesquisa (normalizadas, sem repetidas), no máximo MAX_TERMOS. Palavras de 1 letra ficam de fora. */
function termosDaConsulta(consulta) {
  const vistos = new Set();
  const termos = [];
  normalizar(consulta).split(' ').forEach(p => {
    if (p.length < 2 || vistos.has(p)) return;
    vistos.add(p);
    termos.push(p);
  });
  return termos.slice(0, LIMITES.MAX_TERMOS);
}

/** `abc` em «abcdef» -> prefixos `ab`, `abc`, ... `abcdef` (até PREFIXO_MAX). */
function prefixosDe(palavra) {
  const p = [];
  const max = Math.min(palavra.length, LIMITES.PREFIXO_MAX);
  for (let i = LIMITES.PREFIXO_MIN; i <= max; i += 1) p.push(palavra.slice(0, i));
  return p;
}

/** Palavras distintas de um texto (por ordem de aparição), cortadas em MAX_PALAVRAS. */
function palavrasDe(texto) {
  const vistos = new Set();
  const palavras = [];
  normalizar(texto).split(' ').forEach(p => {
    if (p.length < 2 || vistos.has(p)) return;
    vistos.add(p);
    palavras.push(p);
  });
  return palavras.slice(0, LIMITES.MAX_PALAVRAS);
}

const cortar = (v, max) => {
  const t = String(v ?? '').trim().replace(/\s+/g, ' ');
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
};

const n = v => (Number.isFinite(v) ? v : 0);

// ------------------------------------------------------------------------------ construção
/**
 * Monta o documento do índice. `titulo` pesa mais do que `apoio` (texto auxiliar que também se pesquisa).
 * `dono` é quem manda no conteúdo (autor, organizador, dono da Matanga): serve para os bloqueios.
 */
function montarEntrada({ tipo, id, titulo, subtitulo = '', apoio = [], visibilidade = VISIBILIDADE.PUBLICO, dono = null, ordem = 0, validoAte = null, dados = {} }) {
  const tituloLimpo = cortar(titulo, LIMITES.TITULO_MAX);
  const palavrasTitulo = palavrasDe(tituloLimpo);
  const palavrasApoio = palavrasDe([subtitulo, ...apoio].filter(Boolean).join(' '));
  const todas = [...new Set([...palavrasTitulo, ...palavrasApoio])].slice(0, LIMITES.MAX_PALAVRAS);
  const prefixos = [...new Set(todas.flatMap(prefixosDe))];
  return {
    tipo,
    refId: id,
    titulo: tituloLimpo,
    subtitulo: cortar(subtitulo, LIMITES.SUBTITULO_MAX),
    tituloBusca: normalizar(tituloLimpo),
    apoioBusca: palavrasApoio.join(' '),
    prefixos,
    visibilidade,
    donoId: dono ?? null,
    ordem: n(ordem),
    validoAte: validoAte ?? null,
    dados,
  };
}

const idDoIndice = (tipo, id) => `${tipo}.${id}`;

/** perfisPublicos/{uid}. */
function entradaPessoa(uid, p) {
  if (!p || !p.nome || p.suspenso === true) return null;
  const publico = p.perfilPublico !== false;
  return montarEntrada({
    tipo: TIPO.PESSOA,
    id: uid,
    titulo: p.nome,
    subtitulo: p.cidade ?? '',
    visibilidade: publico ? VISIBILIDADE.PUBLICO : VISIBILIDADE.AMIGOS,
    dono: uid,
    ordem: n(p.numAmigos) + n(p.numSeguidores),
    dados: { nome: cortar(p.nome, 80), avatarUrl: p.avatarUrl ?? null, cidade: p.cidade ?? null, kmTotais: Math.round(n(p.estatisticas?.kmTotais) * 10) / 10 },
  });
}

const ROTULO_ACTIVIDADE = { CORRIDA: 'corrida', CAMINHADA: 'caminhada', CICLISMO: 'ciclismo' };

/** publicacoes/{id}: só PUBLICA + ACTIVA. */
function entradaPublicacao(id, p) {
  if (!p || p.estado !== 'ACTIVA' || p.visibilidade !== 'PUBLICA' || !p.autorId) return null;
  const texto = cortar(p.texto, 300);
  const tipoActividade = ROTULO_ACTIVIDADE[p.tipoActividade] ?? '';
  const titulo = cortar(p.titulo || texto || (p.tipo === 'ACTIVIDADE' ? `Actividade de ${tipoActividade || 'treino'}` : 'Publicação'), LIMITES.TITULO_MAX);
  const primeira = Array.isArray(p.midia) ? p.midia.find(m => m?.tipo === 'imagem' && typeof m.url === 'string') : null;
  return montarEntrada({
    tipo: TIPO.PUBLICACAO,
    id,
    titulo,
    subtitulo: p.autor?.nome ?? '',
    apoio: [texto, tipoActividade, p.autor?.nome ?? ''],
    dono: p.autorId,
    ordem: emMs(p.criadoEm) ?? 0,
    dados: {
      texto: texto || null,
      tipoPublicacao: p.tipo ?? null,
      tipoActividade: p.tipoActividade ?? null,
      distanciaKm: Number.isFinite(p.distanciaKm) ? p.distanciaKm : null,
      autorId: p.autorId,
      autorNome: p.autor?.nome ?? null,
      autorAvatarUrl: p.autor?.avatarUrl ?? null,
      imagemUrl: primeira?.url ?? null,
    },
  });
}

/** desafios/{id}: ACTIVO e a decorrer (ou ainda por começar). */
function entradaDesafio(id, d, agoraMs) {
  if (!d || d.estado !== 'ACTIVO' || !d.titulo) return null;
  const fim = emMs(d.fim);
  if (fim != null && fim <= agoraMs) return null;
  return montarEntrada({
    tipo: TIPO.DESAFIO,
    id,
    titulo: d.titulo,
    subtitulo: d.descricao ?? '',
    apoio: [d.tipo === 'DISTANCIA' ? 'distancia' : '', ...(Array.isArray(d.tiposActividade) ? d.tiposActividade.map(t => ROTULO_ACTIVIDADE[t] ?? '') : [])],
    validoAte: fim,
    ordem: n(d.numParticipantes),
    dados: { descricao: cortar(d.descricao, 140) || null, tipo: d.tipo ?? null, unidade: d.unidade ?? null, meta: Number.isFinite(d.meta) ? d.meta : null, ambito: d.ambito ?? null, fimMs: fim },
  });
}

/** matangas/{id}: ACTIVA (a privada mostra-se com o selo: entra-se por convite). */
function entradaMatanga(id, m) {
  if (!m || m.estado !== 'ACTIVA' || !m.nome) return null;
  return montarEntrada({
    tipo: TIPO.MATANGA,
    id,
    titulo: m.nome,
    subtitulo: m.local ?? '',
    apoio: [m.descricao, m.tipo],
    dono: m.donoId ?? null,
    ordem: n(m.numKamones),
    dados: { tipo: m.tipo ?? null, local: m.local ?? null, privada: m.privada === true, numKamones: n(m.numKamones), capaUrl: m.capaUrl ?? null },
  });
}

/** eventos/{id}: PUBLICO + ACTIVO e ainda não terminado. */
function entradaEvento(id, e, agoraMs) {
  if (!e || e.estado !== 'ACTIVO' || e.visibilidade === 'KAMONES' || !e.titulo) return null;
  const inicio = emMs(e.data);
  const fim = emMs(e.fim) ?? (inicio != null ? inicio + 6 * 3600 * 1000 : null);
  if (fim != null && fim <= agoraMs) return null;
  return montarEntrada({
    tipo: TIPO.EVENTO,
    id,
    titulo: e.titulo,
    subtitulo: e.local ?? '',
    apoio: [e.descricao, e.tipo],
    dono: e.organizadorId ?? null,
    // Os que começam mais cedo primeiro (ordem decrescente: valor maior = mais cedo).
    ordem: inicio != null ? Math.max(0, 4102444800000 - inicio) : 0,
    validoAte: fim,
    dados: { tipo: e.tipo ?? null, local: e.local ?? null, dataMs: inicio, preco: n(e.preco), bannerUrl: e.bannerUrl ?? null },
  });
}

/** parceiros/{id}: ACTIVO. */
function entradaParceiro(id, p) {
  if (!p || p.estado !== 'ACTIVO' || !p.nome) return null;
  return montarEntrada({
    tipo: TIPO.PARCEIRO,
    id,
    titulo: p.nome,
    subtitulo: p.categoria ?? '',
    apoio: [p.descricao],
    ordem: 0,
    dados: { categoria: p.categoria ?? null, logoUrl: p.logoUrl ?? null },
  });
}

/** recompensas/{id}: ACTIVO e dentro da validade. */
function entradaRecompensa(id, r, agoraMs) {
  if (!r || r.estado !== 'ACTIVO' || !r.titulo) return null;
  const validaAte = emMs(r.validaAte);
  if (validaAte != null && validaAte <= agoraMs) return null;
  return montarEntrada({
    tipo: TIPO.RECOMPENSA,
    id,
    titulo: r.titulo,
    subtitulo: r.categoria ?? '',
    apoio: [r.descricao],
    validoAte: validaAte,
    ordem: 0,
    dados: { categoria: r.categoria ?? null, parceiroId: r.parceiroId ?? null, pontosNecessarios: n(r.pontosNecessarios) },
  });
}

/** Constrói a entrada de qualquer tipo a partir do documento de origem (ou `null` = não se indexa / retirar). */
function entradaDe(tipo, id, dados, agoraMs) {
  switch (tipo) {
    case TIPO.PESSOA: return entradaPessoa(id, dados);
    case TIPO.PUBLICACAO: return entradaPublicacao(id, dados);
    case TIPO.DESAFIO: return entradaDesafio(id, dados, agoraMs);
    case TIPO.MATANGA: return entradaMatanga(id, dados);
    case TIPO.EVENTO: return entradaEvento(id, dados, agoraMs);
    case TIPO.PARCEIRO: return entradaParceiro(id, dados);
    case TIPO.RECOMPENSA: return entradaRecompensa(id, dados, agoraMs);
    default: return null;
  }
}

/** JSON com as chaves por ordem: o Firestore não garante a ordem dos campos de um mapa ao devolvê-lo. */
function estavel(v) {
  if (Array.isArray(v)) return `[${v.map(estavel).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${estavel(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}

const CAMPOS_ASSINATURA = ['tipo', 'refId', 'titulo', 'subtitulo', 'tituloBusca', 'apoioBusca', 'prefixos', 'visibilidade', 'donoId', 'dados'];

/**
 * Assinatura do que é pesquisável/visível: se não mudou, o gatilho não reescreve o índice (contadores de kules, amigos... mudam a todo o
 * instante e não devem custar uma escrita cada). `ordem` só conta quando muda de ordem de grandeza. Compara só os campos da entrada
 * (o documento guardado tem também `actualizadoEm`).
 */
function assinatura(entrada) {
  if (!entrada) return null;
  const base = Object.fromEntries(CAMPOS_ASSINATURA.map(c => [c, entrada[c] ?? null]));
  base.validoAte = emMs(entrada.validoAte);
  return estavel([base, Math.floor(Math.log2(Math.max(0, n(entrada.ordem)) + 1))]);
}

// --------------------------------------------------------------------------------- pontuação
/**
 * Pontua um candidato para os termos pedidos (todos têm de casar, por prefixo de palavra). 0 = não serve.
 * Título pesa mais do que o texto de apoio; título que COMEÇA pela pesquisa e correspondência exacta sobem.
 */
function pontuar(entrada, termos) {
  if (!termos.length) return 0;
  const palavrasTitulo = String(entrada.tituloBusca ?? '').split(' ').filter(Boolean);
  const palavrasApoio = String(entrada.apoioBusca ?? '').split(' ').filter(Boolean);
  let total = 0;
  for (const t of termos) {
    const noTitulo = palavrasTitulo.some(p => p.startsWith(t));
    const noApoio = !noTitulo && palavrasApoio.some(p => p.startsWith(t));
    if (!noTitulo && !noApoio) return 0;
    total += noTitulo ? 10 : 3;
    if (palavrasTitulo.includes(t)) total += 4;
  }
  if (String(entrada.tituloBusca ?? '').startsWith(termos.join(' '))) total += 8;
  return total;
}

/** Valida a consulta: devolve { consulta, termos } ou lança com mensagem em português (o chamador transforma em HttpsError). */
function validarConsulta(bruta) {
  if (typeof bruta !== 'string') return { erro: 'Escreve o que queres procurar.' };
  const consulta = bruta.trim().replace(/\s+/g, ' ');
  if (consulta.length < LIMITES.CONSULTA_MIN) return { erro: `Escreve pelo menos ${LIMITES.CONSULTA_MIN} letras.` };
  if (consulta.length > LIMITES.CONSULTA_MAX) return { erro: 'Pesquisa demasiado longa.' };
  const termos = termosDaConsulta(consulta);
  if (!termos.length) return { erro: 'Escreve pelo menos uma palavra com 2 letras.' };
  return { consulta, termos };
}

module.exports = {
  TIPO, TIPOS, ORIGEM, VISIBILIDADE, CATEGORIA, TIPOS_DA_CATEGORIA, LIMITES,
  normalizar, termosDaConsulta, prefixosDe, palavrasDe, montarEntrada, idDoIndice,
  entradaPessoa, entradaPublicacao, entradaDesafio, entradaMatanga, entradaEvento, entradaParceiro, entradaRecompensa, entradaDe,
  assinatura, pontuar, validarConsulta, emMs,
};
