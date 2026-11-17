'use strict';
const V = require('./validacao');

/** Lista de textos curtos (benefícios...): vazios saem, repetidos saem, máximo `max` linhas. */
function listaTextos(v, nome, { max = 8, maxTexto = 80 } = {}) {
  if (v == null) return [];
  if (!Array.isArray(v)) throw V.invalido(`${nome}: tem de ser uma lista.`);
  const linhas = v.map(x => (typeof x === 'string' ? x.trim().replace(/\s+/g, ' ') : '')).filter(Boolean);
  if (linhas.length > max) throw V.invalido(`${nome}: no máximo ${max} linhas.`);
  linhas.forEach(l => V.texto(l, nome, { max: maxTexto }));
  return [...new Set(linhas)];
}

/** Preço "de" (riscado): opcional; se existir tem de ser MAIOR que o preço actual. */
function precoOriginalDe(v, preco) {
  const n = V.numero(v, 'precoOriginal', { min: 1, max: 100000000, inteiro: true, opcional: true });
  if (n != null && n <= preco) throw V.invalido('precoOriginal: tem de ser maior do que o preço actual.');
  return n;
}

/** Cor `#RRGGBB` opcional (sem valor = `null`). */
function corOpcional(v, nome) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(v)) throw V.invalido(`${nome}: usa o formato #RRGGBB.`);
  return v.toUpperCase();
}
const { HttpsError } = require('firebase-functions/v2/https');
const { REGRAS_OMISSAO } = require('../pontuacao/regras');
const M = require('../desafios/modelo');
const M2 = require('../fezada/modelo');

/**
 * Esquemas do catálogo gerido no back-office. Cada `normalizar` devolve TODOS os campos do
 * documento (os opcionais vão a null), validados com rigor: o que for inválido é RECUSADO (nunca
 * corrigido em silêncio). Quem escreve é só o servidor (as regras do Firestore negam o cliente).
 *
 * Os valores permitidos espelham a app (src/utils/dadosSimulados.js) - mantém-nos em sincronia.
 */
const { TIPOS_ACTIVIDADE, TIPOS_DESAFIO, TIPOS_CONQUISTA, ICONES_CONQUISTA } = M;
const CATEGORIAS_PARCEIRO = ['DESPORTO', 'CALCADO', 'CICLISMO', 'GINASIO', 'ALIMENTACAO', 'SAUDE'];
const CATEGORIAS_RECOMPENSA = ['DESCONTOS', 'ALIMENTACAO', 'SAUDE'];
const MAX_DURACAO_DESAFIO_MS = 366 * 24 * 3600 * 1000;

const METAS_MAXIMAS = { DISTANCIA: 10000, NUMERO_ACTIVIDADES: 10000, TEMPO_ACTIVO: 100000 };

/**
 * Com participantes, o que define O QUE CONTA (tipo, meta, âmbito, início, tipos de actividade)
 * deixa de se poder mudar: o progresso já guardado deixaria de fazer sentido (e uma meta mais
 * baixa concluiria desafios com pontos à pressa). Título, descrição, fim, bónus e estado podem.
 */
function bloquearSeTemParticipantes(antes, novo) {
  const n = antes?.numParticipantes ?? 0;
  if (!antes || n <= 0) return;
  const ms = v => { const x = M.emMs(v); return x == null ? null : Math.floor(x / 60000); }; // o formulário só tem minutos
  const tipos = v => JSON.stringify([...(v ?? [])].sort());
  const mudados = [];
  if (antes.tipo !== novo.tipo) mudados.push('tipo');
  if ((antes.ambito ?? 'INDIVIDUAL') !== novo.ambito) mudados.push('âmbito');
  if (antes.meta !== novo.meta) mudados.push('meta');
  if (ms(antes.inicio) !== ms(novo.inicio)) mudados.push('início');
  if (tipos(antes.tiposActividade ?? TIPOS_ACTIVIDADE) !== tipos(novo.tiposActividade)) mudados.push('tipos de actividade');
  if (mudados.length) {
    throw new HttpsError('failed-precondition', `O desafio já tem ${n} participante(s): não se pode alterar ${mudados.join(', ')}. Arquiva-o e cria outro.`);
  }
  if (novo.estado === 'RASCUNHO') throw new HttpsError('failed-precondition', 'Um desafio com participantes não volta a rascunho: arquiva-o.');
}

/**
 * Patrocínio de um parceiro (Fase 10): enquanto estiver activo e a janela cobrir o instante em que uma actividade
 * terminou, ela ganha o bónus `bonusActividadePatrocinada` das regras de pontuação (1,5× por omissão).
 *   { activo, inicio, fim, tiposActividade }   inicio/fim opcionais; tiposActividade vazio/null = todos
 */
function normalizarPatrocinio(bruto, agora, antes = null) {
  if (bruto == null) return { activo: false, inicio: null, fim: null, tiposActividade: null };
  const p = V.objecto(bruto, 'patrocinio');
  V.soChaves(p, ['activo', 'inicio', 'fim', 'tiposActividade'], 'patrocinio');
  const activo = V.booleano(p.activo, 'patrocinio.activo', false);
  const inicio = V.data(p.inicio, 'patrocinio.inicio', { opcional: true });
  const fim = V.data(p.fim, 'patrocinio.fim', { opcional: true });
  if (inicio && fim && fim <= inicio) throw V.invalido('patrocinio.fim: tem de ser depois do início.');
  if (inicio && fim && fim - inicio > MAX_DURACAO_DESAFIO_MS) throw V.invalido('O patrocínio não pode durar mais de 366 dias seguidos: renova-o.');
  // Só se recusa um fim no passado quando é NOVO (senão um patrocínio que acabou impedia qualquer outra edição do parceiro).
  const fimAnterior = antes?.patrocinio?.fim != null ? M2.emMs(antes.patrocinio.fim) : null;
  if (activo && fim && fim.getTime() <= agora && fim.getTime() !== fimAnterior) throw V.invalido('patrocinio.fim: já passou (muda a data ou desliga o patrocínio).');
  let tipos = p.tiposActividade ?? null;
  if (tipos != null) {
    if (!Array.isArray(tipos) || tipos.some(t => !TIPOS_ACTIVIDADE.includes(t))) throw V.invalido(`patrocinio.tiposActividade: lista com valores de ${TIPOS_ACTIVIDADE.join(', ')}.`);
    tipos = [...new Set(tipos)].sort();
    if (!tipos.length || tipos.length === TIPOS_ACTIVIDADE.length) tipos = null; // todos = sem restrição
  }
  return { activo, inicio, fim, tiposActividade: tipos };
}

/**
 * Stock editado no back-office sem perder resgates que aconteceram enquanto o formulário estava aberto: o formulário envia
 * o `stock` que o administrador quer e o `stockBase` que leu; o servidor aplica a DIFERENÇA ao valor actual
 * (`antes.stock + stock - stockBase`). Sem `stockBase` (ou com stock ilimitado) vale o valor enviado, como antes.
 */
function stockResultante(d, antes) {
  const novo = V.numero(d.stock, 'stock', { min: 0, max: 1000000, inteiro: true, opcional: true });
  const base = V.numero(d.stockBase, 'stockBase', { min: 0, max: 1000000, inteiro: true, opcional: true });
  if (novo == null || base == null || antes?.stock == null) return novo;
  return Math.max(0, antes.stock + (novo - base));
}

const ESQUEMAS = {
  // ------------------------------------------------------------------------ desafios
  desafio: {
    colecao: 'desafios',
    rotulo: 'desafio',
    estados: ['RASCUNHO', 'ACTIVO', 'ARQUIVADO'],
    campos: ['titulo', 'descricao', 'tipo', 'ambito', 'meta', 'tiposActividade', 'inicio', 'fim', 'pontosBonus', 'estado'],
    async normalizar(d, { agora, antes }) {
      const tipo = V.opcao(d.tipo, 'tipo', Object.keys(TIPOS_DESAFIO));
      const inteiroMeta = tipo !== 'DISTANCIA';
      const inicio = V.data(d.inicio, 'inicio');
      const fim = V.data(d.fim, 'fim');
      if (fim <= inicio) throw V.invalido('fim: tem de ser depois do início.');
      if (fim - inicio > MAX_DURACAO_DESAFIO_MS) throw V.invalido('O desafio não pode durar mais de 366 dias.');
      const estado = V.opcao(d.estado ?? 'RASCUNHO', 'estado', ['RASCUNHO', 'ACTIVO', 'ARQUIVADO']);
      if (estado === 'ACTIVO' && fim.getTime() <= agora) throw V.invalido('Não se pode activar um desafio que já terminou (muda a data de fim).');
      const tipos = d.tiposActividade ?? TIPOS_ACTIVIDADE;
      if (!Array.isArray(tipos) || !tipos.length || tipos.some(t => !TIPOS_ACTIVIDADE.includes(t))) {
        throw V.invalido(`tiposActividade: lista com valores de ${TIPOS_ACTIVIDADE.join(', ')}.`);
      }
      const resultado = {
        titulo: V.texto(d.titulo, 'titulo', { min: 3, max: 80 }),
        descricao: V.textoLongo(d.descricao, 'descricao', { max: 500 }),
        tipo,
        unidade: TIPOS_DESAFIO[tipo],
        ambito: V.opcao(d.ambito ?? 'INDIVIDUAL', 'ambito', ['INDIVIDUAL', 'EQUIPA']),
        meta: V.numero(d.meta, 'meta', { min: 0.1, max: METAS_MAXIMAS[tipo], inteiro: inteiroMeta }),
        tiposActividade: [...new Set(tipos)].sort(),
        inicio,
        fim,
        // null = usa `pontosPorDesafio` das regras de pontuação.
        pontosBonus: V.numero(d.pontosBonus, 'pontosBonus', { min: 0, max: 100000, inteiro: true, opcional: true }),
        estado,
      };
      bloquearSeTemParticipantes(antes, resultado);
      return resultado;
    },
  },


  // ---------------------------------------------------------------------- conquistas
  conquista: {
    colecao: 'conquistas',
    rotulo: 'conquista',
    estados: M.ESTADOS_CONQUISTA,
    campos: ['titulo', 'descricao', 'icone', 'tipo', 'limiar', 'ordem', 'estado', 'categoria', 'cor', 'mensagem', 'imagemUrl', 'oculta'],
    async normalizar(d) {
      const tipo = V.opcao(d.tipo, 'tipo', Object.keys(TIPOS_CONQUISTA));
      const def = TIPOS_CONQUISTA[tipo];
      return {
        titulo: V.texto(d.titulo, 'titulo', { min: 3, max: 60 }),
        descricao: V.textoLongo(d.descricao, 'descricao', { max: 200 }),
        icone: V.opcao(d.icone ?? 'award', 'icone', ICONES_CONQUISTA),
        tipo,
        unidade: def.unidade,
        limiar: V.numero(d.limiar, 'limiar', { min: def.inteiro ? 1 : 0.1, max: def.max, inteiro: def.inteiro }),
        ordem: V.numero(d.ordem ?? 0, 'ordem', { min: 0, max: 999, inteiro: true }),
        estado: V.opcao(d.estado ?? 'RASCUNHO', 'estado', M.ESTADOS_CONQUISTA),
        // Personalização total do troféu (tudo opcional; sem valor = aspecto por omissão da app).
        categoria: V.opcao(d.categoria ?? 'BRONZE', 'categoria', M.CATEGORIAS_CONQUISTA),
        cor: corOpcional(d.cor, 'cor'),
        mensagem: V.textoLongo(d.mensagem, 'mensagem', { max: 160 }), // texto de parabéns quando é ganha
        imagemUrl: V.urlHttps(d.imagemUrl, 'imagemUrl'), // substitui o ícone
        oculta: V.booleano(d.oculta, 'oculta', false), // só aparece na lista depois de ganha
      };
    },
  },

  // ---------------------------------------------------------------------- parceiros
  parceiro: {
    colecao: 'parceiros',
    rotulo: 'parceiro',
    estados: ['ACTIVO', 'INACTIVO'],
    campos: ['nome', 'categoria', 'descricao', 'logoUrl', 'logo', 'patrocinio', 'estado'],
    async normalizar(d, { agora, antes }) {
      const logo = d.logo == null ? {} : V.objecto(d.logo, 'logo');
      const cor = logo.cor ?? '#E63946';
      if (typeof cor !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(cor)) throw V.invalido('logo.cor: usa o formato #RRGGBB.');
      const icone = logo.icone ?? 'gift';
      if (typeof icone !== 'string' || !/^[a-z0-9-]{2,40}$/.test(icone)) throw V.invalido('logo.icone: nome de ícone inválido.');
      const estado = V.opcao(d.estado ?? 'ACTIVO', 'estado', ['ACTIVO', 'INACTIVO']);
      const patrocinio = normalizarPatrocinio(d.patrocinio, agora, antes);
      return {
        nome: V.texto(d.nome, 'nome', { min: 2, max: 60 }),
        categoria: V.opcao(d.categoria, 'categoria', CATEGORIAS_PARCEIRO),
        descricao: V.textoLongo(d.descricao, 'descricao', { max: 400 }),
        logoUrl: V.urlHttps(d.logoUrl, 'logoUrl'),
        logo: { cor: cor.toUpperCase(), icone },
        patrocinio,
        // Cópia booleana para o servidor de pontos consultar (`where patrocinioActivo == true`); inactivo nunca patrocina.
        patrocinioActivo: patrocinio.activo && estado === 'ACTIVO',
        estado,
      };
    },
  },

  // -------------------------------------------------------------------- recompensas
  recompensa: {
    colecao: 'recompensas',
    rotulo: 'recompensa',
    estados: ['RASCUNHO', 'ACTIVO', 'INACTIVO'],
    campos: ['titulo', 'descricao', 'condicoes', 'pontosNecessarios', 'categoria', 'parceiroId', 'stock', 'validaAte', 'limitePorUtilizador', 'validadeResgateDias', 'estado'],
    async normalizar(d, { lerDoc, agora, antes }) {
      const parceiroId = V.texto(d.parceiroId, 'parceiroId', { min: 1, max: 80 });
      if (parceiroId.includes('/')) throw V.invalido('parceiroId inválido.');
      const parceiro = await lerDoc('parceiros', parceiroId);
      if (!parceiro) throw new HttpsError('failed-precondition', 'O parceiro não existe.');
      const estado = V.opcao(d.estado ?? 'RASCUNHO', 'estado', ['RASCUNHO', 'ACTIVO', 'INACTIVO']);
      if (estado === 'ACTIVO' && parceiro.estado !== 'ACTIVO') {
        throw new HttpsError('failed-precondition', 'Não se pode activar uma recompensa de um parceiro inactivo.');
      }
      const validaAte = V.data(d.validaAte, 'validaAte', { opcional: true });
      if (estado === 'ACTIVO' && validaAte && validaAte.getTime() <= agora) throw V.invalido('validaAte: já passou.');
      return {
        titulo: V.texto(d.titulo, 'titulo', { min: 3, max: 80 }),
        descricao: V.textoLongo(d.descricao, 'descricao', { max: 400 }),
        condicoes: V.textoLongo(d.condicoes, 'condicoes', { max: 300 }),
        pontosNecessarios: V.numero(d.pontosNecessarios, 'pontosNecessarios', { min: 1, max: 1000000, inteiro: true }),
        categoria: V.opcao(d.categoria, 'categoria', CATEGORIAS_RECOMPENSA),
        parceiroId,
        // null = sem limite de unidades. O stock desce com cada resgate e sobe com cada cancelamento (só o servidor).
        stock: stockResultante(d, antes),
        validaAte,
        // Fase 10: quantas vezes cada pessoa pode resgatar (activos + usados). null = sem limite.
        limitePorUtilizador: V.numero(d.limitePorUtilizador, 'limitePorUtilizador', { min: 1, max: 100, inteiro: true, opcional: true }),
        // Dias que o código do resgate fica válido depois de resgatado.
        validadeResgateDias: V.numero(d.validadeResgateDias ?? 30, 'validadeResgateDias', { min: 1, max: 365, inteiro: true }),
        estado,
      };
    },
  },

  // ------------------------------------------------------------------------- planos
  plano: {
    colecao: 'planosSubscricao',
    rotulo: 'plano de subscrição',
    estados: ['ACTIVO', 'INACTIVO'],
    idFornecido: true,
    motivoObrigatorio: true, // preços: auditoria obrigatória
    naoSeElimina: true, // há subscrições que o referenciam: desactiva-se
    campos: ['nome', 'duracaoDias', 'preco', 'moeda', 'ordem', 'destaque', 'estado', 'descricao', 'etiqueta', 'precoOriginal', 'beneficios'],
    validarId(id) {
      if (typeof id !== 'string' || !/^[a-z0-9-]{2,30}$/.test(id)) throw V.invalido('id do plano: 2 a 30 caracteres, só a-z, 0-9 e hífen.');
      return id;
    },
    async normalizar(d) {
      const preco = V.numero(d.preco, 'preco', { min: 0, max: 100000000, inteiro: true });
      return {
        nome: V.texto(d.nome, 'nome', { min: 2, max: 40 }),
        duracaoDias: V.numero(d.duracaoDias, 'duracaoDias', { min: 1, max: 3650, inteiro: true }),
        preco,
        moeda: 'AOA',
        ordem: V.numero(d.ordem ?? 0, 'ordem', { min: 0, max: 99, inteiro: true }),
        destaque: V.booleano(d.destaque, 'destaque', false),
        estado: V.opcao(d.estado ?? 'ACTIVO', 'estado', ['ACTIVO', 'INACTIVO']),
        // Personalização total do plano (tudo opcional): texto de apoio, selo ("Mais popular"), preço antigo (riscado)
        // e a lista de benefícios mostrada na app. O valor COBRADO é sempre `preco` (o servidor nunca usa `precoOriginal`).
        descricao: V.textoLongo(d.descricao, 'descricao', { max: 160 }),
        etiqueta: V.texto(d.etiqueta, 'etiqueta', { max: 24, opcional: true }),
        precoOriginal: precoOriginalDe(d.precoOriginal, preco),
        beneficios: listaTextos(d.beneficios, 'beneficios', { max: 8, maxTexto: 80 }),
      };
    },
  },

  // ------------------------------------------------------------------ anúncios (faixa de publicidade, Fase 12)
  /**
   * Campanhas da faixa «Publicite aqui!» (decisão da Fase 12: faixa PRÓPRIA, vendida directamente — ver docs/PUBLICIDADE.md).
   * A app mostra UMA campanha de cada vez: a primeira por `ordem` que esteja ACTIVA e dentro da janela `inicio`–`fim`. Sem campanhas
   * vale o texto da casa (config/publicidade.js). Quem tem subscrição activa não vê nenhuma. O `link` é https ou mailto (nunca outro
   * esquema: é aberto no telemóvel do utilizador).
   */
  anuncio: {
    colecao: 'anuncios',
    rotulo: 'anúncio',
    estados: ['ACTIVO', 'INACTIVO'],
    campos: ['anunciante', 'texto', 'link', 'inicio', 'fim', 'ordem', 'estado'],
    async normalizar(d) {
      const inicio = V.data(d.inicio, 'inicio', { opcional: true });
      const fim = V.data(d.fim, 'fim', { opcional: true });
      if (inicio && fim && fim <= inicio) throw V.invalido('fim: tem de ser depois do início.');
      const estado = V.opcao(d.estado ?? 'ACTIVO', 'estado', ['ACTIVO', 'INACTIVO']);
      return {
        anunciante: V.texto(d.anunciante, 'anunciante', { min: 2, max: 60 }),
        texto: V.texto(d.texto, 'texto', { min: 3, max: 80 }),
        link: ligacaoAnuncio(d.link),
        inicio,
        fim,
        ordem: V.numero(d.ordem ?? 0, 'ordem', { min: 0, max: 99, inteiro: true }),
        estado,
      };
    },
  },
};

/** https://… ou mailto:…; vazio = o anúncio não leva a lado nenhum. */
function ligacaoAnuncio(v) {
  if (v == null || (typeof v === 'string' && !v.trim())) return null;
  if (typeof v !== 'string') throw V.invalido('link: tem de ser texto.');
  const t = v.trim();
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(t) && t.length <= 200) return t;
  return V.urlHttps(t, 'link');
}

// ------------------------------------------------------------- regras de pontuação (estrito)
/**
 * Valida o documento COMPLETO de regras de pontuação. Os intervalos são os de
 * `normalizarRegras` (functions/pontuacao/regras.js) e os das regras do Firestore; aqui, em vez de
 * corrigir para o valor por omissão, RECUSA-SE - quem edita tem de ver o erro.
 */
function validarRegrasPontuacao(d) {
  V.objecto(d, 'regras');
  V.soChaves(d, ['pontosPorKm', 'pontosPorKmOmissao', 'pontosPorMinuto', 'pontosPorActividadeConcluida', 'pontosPorConsistencia',
    'pontosPorDesafio', 'pontosPorParticipacaoEvento', 'bonusActividadePatrocinada', 'sinalizadas', 'limites'], 'regras');
  const pk = V.objecto(d.pontosPorKm, 'pontosPorKm');
  const cons = V.objecto(d.pontosPorConsistencia, 'pontosPorConsistencia');
  const pat = V.objecto(d.bonusActividadePatrocinada, 'bonusActividadePatrocinada');
  const sin = V.objecto(d.sinalizadas, 'sinalizadas');
  const lim = V.objecto(d.limites, 'limites');
  const regras = {
    pontosPorKm: Object.fromEntries(TIPOS_ACTIVIDADE.map(t => [t, V.numero(pk[t], `pontosPorKm.${t}`, { min: 0, max: 1000 })])),
    pontosPorKmOmissao: V.numero(d.pontosPorKmOmissao, 'pontosPorKmOmissao', { min: 0, max: 1000 }),
    pontosPorMinuto: V.numero(d.pontosPorMinuto, 'pontosPorMinuto', { min: 0, max: 100 }),
    pontosPorActividadeConcluida: V.numero(d.pontosPorActividadeConcluida, 'pontosPorActividadeConcluida', { min: 0, max: 10000 }),
    pontosPorConsistencia: {
      diasSeguidosMinimo: V.numero(cons.diasSeguidosMinimo, 'pontosPorConsistencia.diasSeguidosMinimo', { min: 1, max: 366, inteiro: true }),
      pontos: V.numero(cons.pontos, 'pontosPorConsistencia.pontos', { min: 0, max: 10000 }),
    },
    pontosPorDesafio: V.numero(d.pontosPorDesafio, 'pontosPorDesafio', { min: 0, max: 100000 }),
    pontosPorParticipacaoEvento: V.numero(d.pontosPorParticipacaoEvento, 'pontosPorParticipacaoEvento', { min: 0, max: 100000 }),
    bonusActividadePatrocinada: { multiplicador: V.numero(pat.multiplicador, 'bonusActividadePatrocinada.multiplicador', { min: 1, max: 10 }) },
    sinalizadas: { pagaTempo: V.booleano(sin.pagaTempo, 'sinalizadas.pagaTempo') },
    limites: {
      minutosMaxPorActividade: V.numero(lim.minutosMaxPorActividade, 'limites.minutosMaxPorActividade', { min: 1, max: 2880 }),
      pontosMaxPorActividade: V.numero(lim.pontosMaxPorActividade, 'limites.pontosMaxPorActividade', { min: 1, max: 1000000 }),
      pontosMaxPorDia: V.numero(lim.pontosMaxPorDia, 'limites.pontosMaxPorDia', { min: 1, max: 1000000 }),
    },
  };
  if (regras.limites.pontosMaxPorActividade > regras.limites.pontosMaxPorDia) {
    throw V.invalido('O tecto por actividade não pode ser maior do que o tecto diário.');
  }
  return regras;
}

module.exports = {
  ESQUEMAS, validarRegrasPontuacao, REGRAS_OMISSAO,
  TIPOS_ACTIVIDADE, TIPOS_DESAFIO, TIPOS_CONQUISTA, ICONES_CONQUISTA, CATEGORIAS_PARCEIRO, CATEGORIAS_RECOMPENSA,
};
