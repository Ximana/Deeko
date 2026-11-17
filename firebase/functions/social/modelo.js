'use strict';
const { HttpsError } = require('firebase-functions/v2/https');

/**
 * Modelo e regras puras do módulo social (Fase 7). Sem Firebase: testa-se à parte.
 *
 *   amizades/{A}_{B}            SIMÉTRICA: existem sempre os DOIS documentos (A_B e B_A), criados
 *                               pelo servidor na mesma transacção. Assim a regra "só vê quem é amigo"
 *                               é um único `exists(amizades/{eu}_{autor})`, sem ordenar ids.
 *   pedidosAmizade/{de}_{para}  pedido pendente (ou recusado, durante o período de espera)
 *   seguidores/{a}_{b}          a segue b (seta única)
 *   bloqueios/{a}_{b}           a bloqueou b
 *   publicacoes/{id}            + reaccoes/{uid}, comentarios/{id}
 *   feeds/{uid}/itens/{pubId}   fan-out on write
 *   denuncias/{id}              fila de moderação
 *   rankings/{periodo}          + posicoes/{uid}
 *
 * Os limites daqui espelham as regras do Firestore (firestore.rules) e a app (src/utils/social.js):
 * mantém os três em sincronia.
 */

const LIMITES = {
  MAX_AMIGOS: 500,
  MAX_PEDIDOS_PENDENTES_ENVIADOS: 100,
  ESPERA_DEPOIS_DE_RECUSA_MS: 14 * 24 * 3600 * 1000,
  MAX_SEGUIDORES_FANOUT: 5000, // acima disto o feed dos seguidores deixa de ser preenchido (limite conhecido)
  MAX_TEXTO_PUBLICACAO: 500,
  MAX_TEXTO_COMENTARIO: 300,
  MAX_MIDIA: 6,
  MAX_DETALHE_DENUNCIA: 500,
  // Nº de denúncias de pessoas DIFERENTES a partir do qual o conteúdo sai do ar à espera de moderador.
  LIMIAR_OCULTACAO_AUTOMATICA: 3,
  TAMANHO_TOP_RANKING: 100,
  LOTE_ESCRITAS: 400,
  MAX_POLILINHA: 400,
};

// Detalhes facultativos que a pessoa dá ao terminar a actividade (ver `detalhesLimpos`).
const DIFICULDADES = ['FACIL', 'MODERADA', 'DIFICIL', 'MUITO_DIFICIL'];
const DETALHES = { MAX_DISPOSITIVOS: 5, MAX_NOME_DISPOSITIVO: 40 };

/**
 * Valida os detalhes facultativos de uma actividade publicada: dificuldade (uma das DIFICULDADES) e
 * dispositivos usados (até 5 nomes curtos). Devolve `null` se não houver nada; recusa o resto (não corrige em silêncio).
 */
function detalhesLimpos(d) {
  if (d == null) return null;
  if (typeof d !== 'object' || Array.isArray(d)) throw new HttpsError('invalid-argument', 'detalhes: formato inválido.');
  const extra = Object.keys(d).filter(k => !['dificuldade', 'dispositivos'].includes(k));
  if (extra.length) throw new HttpsError('invalid-argument', `detalhes: campos desconhecidos (${extra.join(', ')}).`);
  let dificuldade = null;
  if (d.dificuldade != null && d.dificuldade !== '') {
    if (!DIFICULDADES.includes(d.dificuldade)) throw new HttpsError('invalid-argument', 'detalhes.dificuldade inválida.');
    dificuldade = d.dificuldade;
  }
  let dispositivos = [];
  if (d.dispositivos != null) {
    if (!Array.isArray(d.dispositivos) || d.dispositivos.length > DETALHES.MAX_DISPOSITIVOS) {
      throw new HttpsError('invalid-argument', `detalhes.dispositivos: no máximo ${DETALHES.MAX_DISPOSITIVOS}.`);
    }
    dispositivos = d.dispositivos.map(x => {
      if (typeof x !== 'string') throw new HttpsError('invalid-argument', 'detalhes.dispositivos: só texto.');
      const t = x.trim().replace(/\s+/g, ' ');
      if (!t || t.length > DETALHES.MAX_NOME_DISPOSITIVO || /[\u0000-\u001F\u007F]/.test(t)) throw new HttpsError('invalid-argument', 'detalhes.dispositivos: nome inválido.');
      return t;
    });
    dispositivos = [...new Set(dispositivos)];
  }
  return dificuldade || dispositivos.length ? { dificuldade, dispositivos } : null;
}

const VISIBILIDADE = { AMIGOS: 'AMIGOS', PUBLICA: 'PUBLICA' };
const TIPO_PUBLICACAO = { ACTIVIDADE: 'ACTIVIDADE', DICA: 'DICA', PARTILHA: 'PARTILHA' };
const ESTADO_PUBLICACAO = { ACTIVA: 'ACTIVA', EM_REVISAO: 'EM_REVISAO', REMOVIDA: 'REMOVIDA' };
const ESTADO_COMENTARIO = { ACTIVO: 'ACTIVO', EM_REVISAO: 'EM_REVISAO', REMOVIDO: 'REMOVIDO' };
const RELACAO = { NENHUMA: 'NENHUMA', AMIGO: 'AMIGO', PEDIDO_ENVIADO: 'PEDIDO_ENVIADO', PEDIDO_RECEBIDO: 'PEDIDO_RECEBIDO' };

const ALVO_DENUNCIA = { PUBLICACAO: 'PUBLICACAO', COMENTARIO: 'COMENTARIO', UTILIZADOR: 'UTILIZADOR', MATANGA: 'MATANGA' }; // MATANGA: Fase 9
const MOTIVOS_DENUNCIA = {
  SPAM: 'Spam ou publicidade',
  ASSEDIO: 'Assédio, ameaças ou bullying',
  ODIO: 'Discurso de ódio ou discriminação',
  IMPROPRIO: 'Nudez ou conteúdo impróprio',
  VIOLENCIA: 'Violência ou conteúdo perigoso',
  FALSO: 'Informação falsa ou perfil falso',
  FRAUDE: 'Batota ou fraude nos pontos',
  OUTRO: 'Outro motivo',
};
const ESTADO_DENUNCIA = { PENDENTE: 'PENDENTE', RESOLVIDA: 'RESOLVIDA' };
const DECISAO_DENUNCIA = { REMOVER: 'REMOVER', MANTER: 'MANTER' };

const PERIODOS = ['semanal', 'mensal', 'geral'];

// Pontos que NÃO contam para o ranking (gastar pontos não faz ninguém descer na classificação).
// O estorno de um resgate cancelado devolve o que foi gasto: fica de fora pela mesma razão (senão cancelar e
// resgatar de novo, ou simplesmente cancelar, subiria a pessoa no ranking sem ter feito uma única actividade).
// Os bónus de convite (Fase 14) também ficam de fora: senão convidar contas subia a pessoa no ranking sem uma única actividade.
const TIPOS_FORA_DO_RANKING = ['GASTO_RECOMPENSA', 'ESTORNO_RESGATE', 'BONUS_CONVITE', 'BONUS_CONVIDADO'];

// ------------------------------------------------------------------------------------ ids
const par = (a, b) => `${a}_${b}`;
const idAmizade = par;
const idPedido = par;
const idSeguidor = par;
const idBloqueio = par;
const idDenuncia = (denuncianteId, alvoTipo, alvoId) => `${denuncianteId}_${alvoTipo}_${alvoId}`;
const idPublicacaoPartilha = (uid, originalId) => `${uid}-partilha-${originalId}`;

/** Id de utilizador/documento seguro (sem barras, sem espaços, sem '_' que quebre os pares). */
const idSimples = v => typeof v === 'string' && v.length >= 1 && v.length <= 128 && !/[/\s]/.test(v);

function exigirUid(v, nome = 'uid') {
  if (!idSimples(v)) throw new HttpsError('invalid-argument', `${nome} inválido.`);
  return v;
}

// -------------------------------------------------------------------------------- texto
const CONTROLO = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function textoLimpo(v, { max, nome = 'texto', obrigatorio = false } = {}) {
  if (v == null || v === '') {
    if (obrigatorio) throw new HttpsError('invalid-argument', `${nome}: obrigatório.`);
    return null;
  }
  if (typeof v !== 'string') throw new HttpsError('invalid-argument', `${nome}: tem de ser texto.`);
  const t = v.replace(/\r\n/g, '\n').trim();
  if (CONTROLO.test(t)) throw new HttpsError('invalid-argument', `${nome}: caracteres inválidos.`);
  if (t.length > max) throw new HttpsError('invalid-argument', `${nome}: máximo ${max} caracteres.`);
  if (!t) {
    if (obrigatorio) throw new HttpsError('invalid-argument', `${nome}: obrigatório.`);
    return null;
  }
  return t;
}

/** Normaliza para pesquisa: minúsculas, sem acentos, espaços simples. */
function normalizarNome(nome) {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const ultimoNome = nomeNormalizado => nomeNormalizado.split(' ').filter(Boolean).slice(-1)[0] ?? '';

// -------------------------------------------------------------------------------- tempo
const emMs = v => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
};

const FUSO_ANGOLA_MS = 3600 * 1000; // UTC+1, sem hora de verão

/** Início (ms UTC) do período, em hora de Angola. `geral` começa em 0. */
function inicioDoPeriodo(periodo, agoraMs) {
  if (periodo === 'geral') return 0;
  const local = new Date(agoraMs + FUSO_ANGOLA_MS); // "relógio de parede" de Angola, lido em UTC
  if (periodo === 'mensal') return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - FUSO_ANGOLA_MS;
  if (periodo === 'semanal') {
    const diasDesdeSegunda = (local.getUTCDay() + 6) % 7; // segunda = 0
    return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - diasDesdeSegunda) - FUSO_ANGOLA_MS;
  }
  throw new Error(`período desconhecido: ${periodo}`);
}

// ------------------------------------------------------------------------------ ranking
/**
 * Ordena e atribui posições ("1224": empatados partilham a posição). Só entram quem tem > 0 pontos.
 * `entradas`: [{ uid, pontos, ... }] -> mesmas entradas + `posicao`, por ordem.
 */
function classificar(entradas) {
  const ordenadas = entradas
    .filter(e => e.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || (a.uid < b.uid ? -1 : 1));
  let posicao = 0;
  return ordenadas.map((e, i) => {
    if (i === 0 || e.pontos !== ordenadas[i - 1].pontos) posicao = i + 1;
    return { ...e, posicao };
  });
}

// ----------------------------------------------------------------------- melhores marcas
const DISTANCIAS_MARCAS = [1, 5, 10, 21];
const MIN_SEGUNDOS_POR_KM = 120;
const TIPOS_COM_MARCAS = ['CORRIDA'];

/**
 * Melhor tempo (s) para cada distância, a partir dos PARCIAIS por km (`splits`). Procura a janela
 * de `d` parciais seguidos mais rápida. Só se contam parciais completos (1 km): a actividade tem de ter
 * pelo menos `d` quilómetros completos. Devolve { '1': segundos, '5': ... } só com as que existem.
 */
function melhoresMarcasDe(splits, distanciaKm, { duracaoSeg = null } = {}) {
  const tempos = (Array.isArray(splits) ? splits : [])
    .filter(s => s && s.parcial !== true && Number.isFinite(s.tempoSeg ?? s.segundos) && (s.distanciaKm ?? 1) >= 0.99)
    .map(s => s.tempoSeg ?? s.segundos);
  const resultado = {};
  if (!tempos.length || !(distanciaKm >= 1)) return resultado;
  // Os parciais vêm do telemóvel (o servidor só validou a distância e a duração totais): descarta o que
  // for fisicamente impossível (< 2 min/km é mais rápido do que o recorde do mundo) ou incoerente com a duração.
  if (tempos.some(t => t < MIN_SEGUNDOS_POR_KM)) return resultado;
  if (duracaoSeg != null && tempos.reduce((a, b) => a + b, 0) > duracaoSeg * 1.05 + 5) return resultado;
  DISTANCIAS_MARCAS.forEach(d => {
    if (tempos.length < d) return;
    let melhor = Infinity;
    let soma = 0;
    for (let i = 0; i < tempos.length; i += 1) {
      soma += tempos[i];
      if (i >= d) soma -= tempos[i - d];
      if (i >= d - 1 && soma < melhor) melhor = soma;
    }
    if (Number.isFinite(melhor) && melhor > 0) resultado[String(d)] = Math.round(melhor);
  });
  return resultado;
}

module.exports = {
  DIFICULDADES, DETALHES, detalhesLimpos,
  LIMITES, VISIBILIDADE, TIPO_PUBLICACAO, ESTADO_PUBLICACAO, ESTADO_COMENTARIO, RELACAO,
  ALVO_DENUNCIA, MOTIVOS_DENUNCIA, ESTADO_DENUNCIA, DECISAO_DENUNCIA, PERIODOS, TIPOS_FORA_DO_RANKING,
  idAmizade, idPedido, idSeguidor, idBloqueio, idDenuncia, idPublicacaoPartilha, idSimples, exigirUid,
  textoLimpo, normalizarNome, ultimoNome, emMs, inicioDoPeriodo, classificar,
  DISTANCIAS_MARCAS, TIPOS_COM_MARCAS, melhoresMarcasDe, FUSO_ANGOLA_MS,
};
