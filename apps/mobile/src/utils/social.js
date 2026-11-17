import { descodificarPolilinha } from './percurso';
import { formatarPaceCurto } from './formatosActividade';

/**
 * Social (Fase 7) - parte PURA (sem React nem Firebase): conversões dos documentos do Firestore para o
 * que os ecrãs usam, e as constantes que espelham `functions/social/modelo.js` e `firestore.rules`.
 */
export const LIMITES_SOCIAL = {
  MAX_TEXTO_PUBLICACAO: 500,
  MAX_TEXTO_COMENTARIO: 300,
  MAX_MIDIA: 6,
  TAMANHO_PAGINA_FEED: 15,
  TAMANHO_PAGINA_COMENTARIOS: 20,
  TAMANHO_PAGINA_AMIGOS: 30,
  MIN_LETRAS_PESQUISA: 3,
  TAMANHO_TOP_RANKING: 100,
};

export const VISIBILIDADE = { AMIGOS: 'AMIGOS', PUBLICA: 'PUBLICA' };
export const ROTULO_VISIBILIDADE = { AMIGOS: 'Só amigos', PUBLICA: 'Público' };

export const RELACAO = { NENHUMA: 'NENHUMA', AMIGO: 'AMIGO', PEDIDO_ENVIADO: 'PEDIDO_ENVIADO', PEDIDO_RECEBIDO: 'PEDIDO_RECEBIDO' };

export const PERIODOS_RANKING = [
  { chave: 'semanal', rotulo: 'Semana' },
  { chave: 'mensal', rotulo: 'Mês' },
  { chave: 'geral', rotulo: 'Geral' },
];

// Mesmos códigos de functions/social/modelo.js (MOTIVOS_DENUNCIA).
export const MOTIVOS_DENUNCIA = [
  { chave: 'SPAM', rotulo: 'Spam ou publicidade' },
  { chave: 'ASSEDIO', rotulo: 'Assédio, ameaças ou bullying' },
  { chave: 'ODIO', rotulo: 'Discurso de ódio ou discriminação' },
  { chave: 'IMPROPRIO', rotulo: 'Nudez ou conteúdo impróprio' },
  { chave: 'VIOLENCIA', rotulo: 'Violência ou conteúdo perigoso' },
  { chave: 'FALSO', rotulo: 'Informação falsa ou perfil falso' },
  { chave: 'FRAUDE', rotulo: 'Batota ou fraude nos pontos' },
  { chave: 'OUTRO', rotulo: 'Outro motivo' },
];

export const MARCAS_DISTANCIAS = [
  { chave: '1', rotulo: '1 km' },
  { chave: '5', rotulo: '5 km' },
  { chave: '10', rotulo: '10 km' },
  { chave: '21', rotulo: 'Meia maratona (21 km)' },
];

// ---------------------------------------------------------------------------------------- datas
export const paraMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
};
export const paraISO = v => {
  const ms = paraMs(v);
  return ms == null ? null : new Date(ms).toISOString();
};
const numeroOu = (v, o = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : o);

// ----------------------------------------------------------------------------------- publicações
/**
 * Documento `publicacoes/{id}` -> publicação do cartão (<CartaoPublicacao>). Devolve `null` se o documento
 * não serve (em falta, apagado, oculto...). `uidActual`: para marcar `propria`.
 *
 * Numa actividade o TÍTULO sai em destaque (`desafioTitulo`, o campo a negrito do cartão) e a legenda que a
 * pessoa escreveu fica em `descricao`. Os números são os VALIDADOS pelo servidor.
 */
export function converterPublicacao(id, d, uidActual = null) {
  if (!d || typeof d !== 'object' || !d.autorId) return null;
  if (d.estado && d.estado !== 'ACTIVA' && d.autorId !== uidActual) return null;
  const eActividade = d.tipo === 'ACTIVIDADE';
  const duracaoSeg = numeroOu(d.duracaoSeg, 0);
  const distanciaKm = eActividade ? numeroOu(d.distanciaKm, 0) : null;
  const midia = (Array.isArray(d.midia) ? d.midia : [])
    .filter(m => m && typeof m.url === 'string')
    .map((m, i) => ({
      id: `${id}-m${i}`,
      tipo: m.tipo === 'video' ? 'video' : 'imagem',
      uri: m.url,
      largura: m.largura ?? null,
      altura: m.altura ?? null,
      duracaoSeg: m.duracaoSeg ?? null,
    }));
  return {
    id,
    propria: d.autorId === uidActual,
    utilizador: { id: d.autorId, nome: d.autor?.nome ?? 'Atleta', avatarUrl: d.autor?.avatarUrl ?? null },
    data: paraISO(d.criadoEm) ?? new Date().toISOString(),
    tipoPublicacao: d.tipo ?? 'DICA',
    visibilidade: d.visibilidade === 'PUBLICA' ? 'PUBLICA' : 'AMIGOS',
    estado: d.estado ?? 'ACTIVA',
    desafioTitulo: eActividade ? d.titulo ?? null : null,
    descricao: d.texto ?? null,
    actividadeId: d.actividadeId ?? null,
    tipo: eActividade ? d.tipoActividade ?? null : undefined,
    distanciaKm,
    duracaoSeg: eActividade ? duracaoSeg : undefined,
    calorias: eActividade ? numeroOu(d.calorias, 0) : undefined,
    // Só aparecem no detalhe da actividade (o cartão mostra distância, ritmo e tempo).
    elevacaoGanhoM: eActividade ? numeroOu(d.elevacaoGanhoM, null) : undefined,
    velocidadeMediaKmH: eActividade ? numeroOu(d.velocidadeMediaKmH, null) : undefined,
    velocidadeMaximaKmH: eActividade ? numeroOu(d.velocidadeMaximaKmH, null) : undefined,
    detalhes: eActividade && d.detalhes && typeof d.detalhes === 'object'
      ? { dificuldade: d.detalhes.dificuldade ?? null, dispositivos: Array.isArray(d.detalhes.dispositivos) ? d.detalhes.dispositivos : [] }
      : null,
    pontosGanhos: eActividade ? numeroOu(d.pontosGanhos, 0) : undefined,
    ritmo: eActividade && distanciaKm > 0 && duracaoSeg > 0 ? formatarPaceCurto(duracaoSeg, distanciaKm).replace(',', ':') : null,
    percurso: eActividade ? descodificarPolilinha(d.polilinha ?? []) : [],
    midia,
    originalId: d.originalId ?? null,
    kule: numeroOu(d.numKule, 0),
    dicas: numeroOu(d.numDicas, 0),
  };
}

/** Comentário (dica) -> `{ id, utilizador, texto, data }`. */
export function converterComentario(id, d) {
  if (!d || typeof d.texto !== 'string') return null;
  return {
    id,
    utilizador: { id: d.autorId, nome: d.autor?.nome ?? 'Atleta', avatarUrl: d.autor?.avatarUrl ?? null },
    texto: d.texto,
    data: paraISO(d.criadoEm) ?? new Date().toISOString(),
  };
}

/** `perfisPublicos/{uid}` -> o que o perfil de outra pessoa mostra. */
export function converterPerfilPublico(uid, d) {
  if (!d) return null;
  const e = d.estatisticas ?? {};
  return {
    id: uid,
    nome: d.nome ?? 'Atleta',
    avatarUrl: d.avatarUrl ?? null,
    cidade: d.cidade ?? null,
    pais: d.pais ?? null,
    perfilPublico: d.perfilPublico !== false,
    numAmigos: numeroOu(d.numAmigos),
    numSeguidores: numeroOu(d.numSeguidores),
    numASeguir: numeroOu(d.numASeguir),
    numPublicacoes: numeroOu(d.numPublicacoes),
    estatisticas: {
      kmTotais: numeroOu(e.kmTotais),
      totalActividades: numeroOu(e.totalActividades),
      tempoActivoSeg: numeroOu(e.tempoActivoSeg),
      ritmoMedioSegKm: typeof e.ritmoMedioSegKm === 'number' ? e.ritmoMedioSegKm : null,
      diasConsistentesSeguidos: numeroOu(e.diasConsistentesSeguidos),
      desafiosConcluidos: numeroOu(e.desafiosConcluidos),
    },
    marcas: d.marcas && typeof d.marcas === 'object' ? d.marcas : {},
  };
}

/** Melhores marcas -> linhas para a lista (só as que existem). */
export function linhasDeMarcas(marcas = {}) {
  return MARCAS_DISTANCIAS.filter(m => marcas[m.chave]?.segundos > 0).map(m => ({
    chave: m.chave,
    distancia: m.rotulo,
    segundos: marcas[m.chave].segundos,
    actividadeId: marcas[m.chave].actividadeId ?? null,
  }));
}

/** Segundos -> `h:mm:ss` ou `m:ss`. */
export function formatarMarca(segundos) {
  const s = Math.max(0, Math.round(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Ritmo médio (s/km) -> `m:ss /km`. */
export const formatarRitmoMedio = segKm => (segKm > 0 ? `${formatarMarca(segKm)} /km` : '—');

/** Horas activas com uma casa decimal. */
export const horasActivas = segundos => `${(Math.max(0, segundos) / 3600).toFixed(1).replace('.', ',')} h`;

// -------------------------------------------------------------------------------- ranking
/**
 * Estado do ranking para o ecrã: a lista (sem bloqueados), a posição de quem está a ver (a do top, ou a do
 * documento `posicoes/{uid}` se estiver fora do top) e se essa posição pertence ao período actual.
 */
export function prepararRanking({ ranking, minhaPosicao, uid, bloqueados = new Set() }) {
  const lista = (ranking?.top ?? []).filter(e => e && !bloqueados.has(e.uid));
  const noTop = lista.find(e => e.uid === uid) ?? null;
  const inicioMs = paraMs(ranking?.inicio);
  const cicloMs = paraMs(minhaPosicao?.ciclo);
  const actual = minhaPosicao && (inicioMs == null || cicloMs === inicioMs) ? minhaPosicao : null;
  return {
    lista,
    eu: noTop
      ? { posicao: noTop.posicao, pontos: noTop.pontos, noTop: true }
      : actual && actual.posicao != null
        ? { posicao: actual.posicao, pontos: actual.pontos, noTop: false }
        : actual
          ? { posicao: null, pontos: actual.pontos, noTop: false }
          : null,
    total: ranking?.total ?? 0,
    actualizadoEmMs: paraMs(ranking?.actualizadoEm),
    inicioMs,
  };
}

/** Texto curto "há 5 min" para "actualizado". */
export function haQuanto(ms, agora = Date.now()) {
  if (ms == null) return '';
  const min = Math.max(0, Math.floor((agora - ms) / 60000));
  if (min < 1) return 'agora mesmo';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`;
}

// ---------------------------------------------------------------------------------- relações
/**
 * Texto e acção principal do botão de amizade, a partir da relação.
 * `acao`: 'ENVIAR' | 'CANCELAR' | 'ACEITAR' | 'REMOVER'
 */
export function botaoAmizade(relacao) {
  switch (relacao) {
    case RELACAO.AMIGO: return { rotulo: 'Amigos', acao: 'REMOVER', cheio: true };
    case RELACAO.PEDIDO_ENVIADO: return { rotulo: 'Pedido enviado', acao: 'CANCELAR', cheio: false };
    case RELACAO.PEDIDO_RECEBIDO: return { rotulo: 'Aceitar pedido', acao: 'ACEITAR', cheio: true };
    default: return { rotulo: 'Adicionar', acao: 'ENVIAR', cheio: false };
  }
}

/** Erros dos Firebase Functions -> mensagem curta. O servidor já explica em português. */
export const mensagemDoErro = (erro, omissao = 'Não foi possível concluir. Tenta novamente.') => {
  const codigo = erro?.code ?? '';
  if (/unavailable|deadline|network/i.test(codigo) || /network/i.test(erro?.message ?? '')) return 'Sem ligação. Tenta novamente quando tiveres rede.';
  if (codigo === 'app/servidor' && erro.message) return erro.message;
  return omissao;
};

export default {
  LIMITES_SOCIAL, converterPublicacao, converterComentario, converterPerfilPublico, linhasDeMarcas, formatarMarca,
  prepararRanking, botaoAmizade, mensagemDoErro,
};
