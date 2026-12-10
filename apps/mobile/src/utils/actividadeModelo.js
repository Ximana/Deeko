/**
 * Modelo de uma actividade (Fase 3) - formas que a mesma actividade toma:
 *
 *   1. MODELO LOCAL    o que se guarda no telemóvel logo ao concluir (AsyncStorage)
 *                      e que a fila de sincronização envia. Só JSON simples.
 *   2. DOCUMENTO       actividades/{id} no Firestore (ver `documentoParaEnvio`).
 *   3. MODELO DA APP   o que os ecrãs usam (`converterActividade`): mantém os nomes
 *                      de sempre (`data`, `duracaoMin`, `pontosPercurso`...) para a
 *                      lista, o Detalhe e o Resumo não terem de mudar de forma.
 *
 * QUEM ESCREVE O QUÊ (firestore.rules):
 *   cliente  - tudo o que vem do telemóvel, mais `estadoValidacao: 'PENDENTE'` e
 *              `eliminada: false` na criação; depois só pode marcar `eliminada`.
 *   servidor - `estadoValidacao` (VALIDA | SINALIZADA), `motivosValidacao` e
 *              `pontosGanhos` (Fase 4, Cloud Function com Admin SDK).
 *   Os campos `verificacaoLocal` e `pontosEstimados` são a verificação/cálculo
 *   feitos NO telemóvel: servem só para dar feedback imediato e NUNCA são
 *   autoridade - o servidor repete tudo a partir do percurso bruto.
 */
import { dividirEmSegmentos, limitarPontos, resumirPercurso } from './percurso';

export const TIPOS_ACTIVIDADE = ['CORRIDA', 'CICLISMO', 'CAMINHADA'];
export const ESTADO_VALIDACAO = { PENDENTE: 'PENDENTE', VALIDA: 'VALIDA', SINALIZADA: 'SINALIZADA' };
export const ORIGEM = { APP: 'APP', MIGRADA: 'MIGRADA' };

export const COLECAO_ACTIVIDADES = 'actividades';
export const SUBCOLECAO_SEGMENTOS = 'segmentos';

// Limites partilhados com firestore.rules (mantém os dois em sincronia).
export const LIMITES = {
  TITULO_MAX: 80,
  DURACAO_MAX_SEG: 48 * 3600,
  DISTANCIA_MAX_KM: 1000,
  SPLITS_MAX: 400,
  MOTIVOS_MAX: 10,
  PONTOS_ESTIMADOS_MAX: 100000,
  DESCRICAO_MAX: 300,
  DISPOSITIVOS_MAX: 5,
  DISPOSITIVO_MAX: 40,
};
export const DIFICULDADES_ACTIVIDADE = ['FACIL', 'MODERADA', 'DIFICIL', 'MUITO_DIFICIL'];

const TITULO_POR_PERIODO = {
  CORRIDA: { manha: 'Kibidi matinal', tarde: 'Kibidi à tarde', noite: 'Kibidi nocturna' },
  CICLISMO: { manha: 'Pedalada matinal', tarde: 'Pedalada da tarde', noite: 'Pedalada nocturna' },
  CAMINHADA: { manha: 'Matutinar matinal', tarde: 'Matutinar à tarde', noite: 'Matutinar nocturno' },
};

function periodoDoDia(data) {
  const hora = data.getHours();
  if (hora < 12) return 'manha';
  if (hora < 19) return 'tarde';
  return 'noite';
}

export function tituloAutomatico(tipo, quando) {
  const periodo = periodoDoDia(new Date(quando));
  return TITULO_POR_PERIODO[tipo]?.[periodo] ?? 'Actividade';
}

/**
 * Id gerado NO CLIENTE (é o que torna o reenvio idempotente: reenviar escreve o
 * mesmo documento, nunca um novo). Formato `{uid}-{instante em base 36}-{aleatório}`.
 * O prefixo `{uid}-` é o que as regras usam para saber de quem é o documento e os
 * segmentos (sem ler outros documentos). Os uids do Firebase Auth não têm "-".
 */
export function gerarIdActividade(uid, agoraMs = Date.now(), aleatorio = Math.random) {
  const sufixo = Math.floor(aleatorio() * 36 ** 6)
    .toString(36)
    .padStart(6, '0');
  return `${uid}-${agoraMs.toString(36)}-${sufixo}`;
}

/** Garante que o id tem o prefixo do utilizador actual (ex.: mudou de conta a meio). */
export const idPertenceAoUtilizador = (id, uid) => typeof id === 'string' && id.startsWith(`${uid}-`);

const numeroOuNulo = (v, casas) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const f = 10 ** casas;
  return Math.round(v * f) / f;
};

function limparSplits(splits = []) {
  return splits.slice(0, LIMITES.SPLITS_MAX).map(s => ({
    km: s.km,
    distanciaKm: numeroOuNulo(s.distanciaKm, 3),
    tempoSeg: numeroOuNulo(s.tempoSeg, 0),
    paceMinKm: numeroOuNulo(s.paceMinKm, 3),
    velocidadeKmH: numeroOuNulo(s.velocidadeKmH, 2),
    parcial: !!s.parcial,
  }));
}

/**
 * Constrói o MODELO LOCAL de uma actividade concluída + os segmentos do percurso.
 *
 * @returns {{ actividade: object, segmentos: Array }}
 */
export function construirActividade({
  id,
  utilizadorId,
  tipo,
  titulo,
  inicioMs,
  fimMs,
  duracaoSeg,
  distanciaKm,
  velocidadeMediaKmH = null,
  velocidadeMaximaKmH = null,
  elevacaoGanhoM = null,
  calorias = null,
  splits = [],
  pontos = [],
  percursoJaReduzido = false,
  contadoresGps = null,
  verificacaoLocal = { valida: true, motivos: [] },
  pontosEstimados = 0,
  origem = ORIGEM.APP,
  versaoApp = null,
  plataforma = null,
  // Facultativos, dados ao terminar (só entram no documento se preenchidos).
  descricao = null,
  dificuldade = null,
  dispositivos = [],
}) {
  const { pontos: pontosFinais, reduzido } = limitarPontos(pontos);
  const segmentos = dividirEmSegmentos(pontosFinais);
  const duracao = Math.max(1, Math.round(duracaoSeg));
  const distancia = numeroOuNulo(distanciaKm, 3) ?? 0;

  const actividade = {
    id,
    utilizadorId,
    tipo,
    // Título escrito pela pessoa (folha "Terminar actividade"); em branco/ausente -> título automático.
    titulo: (String(titulo ?? '').trim() || tituloAutomatico(tipo, fimMs)).slice(0, LIMITES.TITULO_MAX),
    inicioMs: Math.round(inicioMs),
    fimMs: Math.round(fimMs),
    duracaoSeg: duracao,
    duracaoMin: Math.max(1, Math.round(duracao / 60)),
    distanciaKm: distancia,
    // Ritmo médio em segundos por km (null enquanto a distância for irrelevante).
    ritmoMedioSegKm: distancia > 0.01 ? Math.round(duracao / distancia) : null,
    velocidadeMediaKmH: numeroOuNulo(velocidadeMediaKmH, 2),
    velocidadeMaximaKmH: numeroOuNulo(velocidadeMaximaKmH, 2),
    elevacaoGanhoM: numeroOuNulo(elevacaoGanhoM, 0),
    calorias: numeroOuNulo(calorias, 0),
    splits: limparSplits(splits),
    resumoPercurso: resumirPercurso(pontosFinais, segmentos.length),
    percursoReduzido: reduzido || percursoJaReduzido,
    contadoresGps: {
      recebidos: Math.max(0, Math.round(contadoresGps?.recebidos ?? pontos.length)),
      ficticios: Math.max(0, Math.round(contadoresGps?.ficticios ?? 0)),
    },
    verificacaoLocal: {
      valida: verificacaoLocal?.valida !== false,
      motivos: (verificacaoLocal?.motivos ?? []).slice(0, LIMITES.MOTIVOS_MAX),
    },
    pontosEstimados: Math.max(0, Math.min(LIMITES.PONTOS_ESTIMADOS_MAX, Math.round(pontosEstimados ?? 0))),
    origem,
    versaoApp: versaoApp ? String(versaoApp).slice(0, 40) : null,
    plataforma: plataforma === 'android' || plataforma === 'ios' ? plataforma : null,
  };
  const descricaoLimpa = typeof descricao === 'string' ? descricao.trim().slice(0, LIMITES.DESCRICAO_MAX) : '';
  if (descricaoLimpa) actividade.descricao = descricaoLimpa;
  if (DIFICULDADES_ACTIVIDADE.includes(dificuldade)) actividade.dificuldade = dificuldade;
  const dispositivosLimpos = [...new Set((Array.isArray(dispositivos) ? dispositivos : [])
    .filter(d => typeof d === 'string').map(d => d.trim().replace(/\s+/g, ' ').slice(0, LIMITES.DISPOSITIVO_MAX)).filter(Boolean))]
    .slice(0, LIMITES.DISPOSITIVOS_MAX);
  if (dispositivosLimpos.length) actividade.dispositivos = dispositivosLimpos;
  return { actividade, segmentos };
}

/**
 * Campos do documento `actividades/{id}` a partir do modelo local, SEM os que
 * dependem do Firebase (`inicio`, `fim`, `criadoEm`: Timestamps - ver
 * services/firebase/actividades.js). Nunca inclui campos do servidor.
 */
export function camposDoDocumento(a) {
  return {
    utilizadorId: a.utilizadorId,
    tipo: a.tipo,
    titulo: a.titulo,
    duracaoSeg: a.duracaoSeg,
    duracaoMin: a.duracaoMin,
    distanciaKm: a.distanciaKm,
    ritmoMedioSegKm: a.ritmoMedioSegKm,
    velocidadeMediaKmH: a.velocidadeMediaKmH,
    velocidadeMaximaKmH: a.velocidadeMaximaKmH,
    elevacaoGanhoM: a.elevacaoGanhoM,
    calorias: a.calorias,
    splits: a.splits,
    resumoPercurso: a.resumoPercurso,
    percursoReduzido: a.percursoReduzido,
    contadoresGps: a.contadoresGps,
    verificacaoLocal: a.verificacaoLocal,
    pontosEstimados: a.pontosEstimados,
    origem: a.origem,
    versaoApp: a.versaoApp,
    plataforma: a.plataforma,
    // Opcionais: só existem no documento se a pessoa os preencheu (as regras não os exigem).
    ...(a.descricao ? { descricao: a.descricao } : {}),
    ...(a.dificuldade ? { dificuldade: a.dificuldade } : {}),
    ...(a.dispositivos?.length ? { dispositivos: a.dispositivos } : {}),
    estadoValidacao: ESTADO_VALIDACAO.PENDENTE,
    eliminada: false,
  };
}

const paraMs = valor => {
  if (valor == null) return null;
  if (typeof valor === 'number') return valor;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  if (typeof valor.toDate === 'function') return valor.toDate().getTime();
  const analisado = Date.parse(valor);
  return Number.isNaN(analisado) ? null : analisado;
};

/**
 * Valida/pontos que a UI deve mostrar. Enquanto o servidor não decidiu
 * (`PENDENTE`), vale a verificação feita no telemóvel; quando decidiu, vale o servidor.
 */
export function leituraDeValidacao(d) {
  const estado = d.estadoValidacao ?? ESTADO_VALIDACAO.PENDENTE;
  if (estado === ESTADO_VALIDACAO.VALIDA) return { estado, valida: true, motivos: [] };
  if (estado === ESTADO_VALIDACAO.SINALIZADA) {
    return { estado, valida: false, motivos: d.motivosValidacao ?? d.verificacaoLocal?.motivos ?? [] };
  }
  return { estado, valida: d.verificacaoLocal?.valida !== false, motivos: d.verificacaoLocal?.motivos ?? [] };
}

/**
 * Documento do Firestore (ou modelo local) → MODELO DA APP.
 * `dados` pode vir de `snapshot.data()` (com Timestamps) ou do modelo local (com `inicioMs`/`fimMs`).
 */
export function converterActividade(id, dados, extra = {}) {
  const inicioMs = paraMs(dados.inicio) ?? dados.inicioMs ?? null;
  const fimMs = paraMs(dados.fim) ?? dados.fimMs ?? inicioMs;
  const { estado, valida, motivos } = leituraDeValidacao(dados);
  return {
    id,
    utilizadorId: dados.utilizadorId ?? null,
    tipo: dados.tipo,
    titulo: dados.titulo,
    // `data` = quando terminou (como sempre foi no histórico antigo).
    data: fimMs != null ? new Date(fimMs).toISOString() : null,
    inicioMs,
    fimMs,
    estado: 'CONCLUIDA',
    duracaoSeg: dados.duracaoSeg ?? null,
    duracaoMin: dados.duracaoMin ?? (dados.duracaoSeg != null ? Math.max(1, Math.round(dados.duracaoSeg / 60)) : 0),
    distanciaKm: dados.distanciaKm ?? 0,
    ritmoMedioSegKm: dados.ritmoMedioSegKm ?? null,
    velocidadeMediaKmH: dados.velocidadeMediaKmH ?? null,
    velocidadeMaximaKmH: dados.velocidadeMaximaKmH ?? null,
    elevacaoGanhoM: dados.elevacaoGanhoM ?? null,
    calorias: dados.calorias ?? null,
    splits: dados.splits ?? [],
    resumoPercurso: dados.resumoPercurso ?? null,
    percursoReduzido: !!dados.percursoReduzido,
    // O valor oficial (servidor, Fase 4) tem prioridade sobre a estimativa local.
    pontosGanhos: dados.pontosGanhos ?? dados.pontosEstimados ?? 0,
    pontosConfirmados: dados.pontosGanhos != null,
    // Fase 10: o servidor pagou o bónus de actividade patrocinada (`credito.patrocinada`). A app só mostra.
    patrocinada: dados.credito?.patrocinada === true,
    estadoValidacao: estado,
    valida,
    motivosFraude: motivos,
    origem: dados.origem ?? ORIGEM.APP,
    eliminada: !!dados.eliminada,
    ...extra,
  };
}

/** Versão leve para a cache local da lista (sem `splits` nem o percurso completo: ~4 KB cada). */
export function resumoParaCache(item) {
  const { splits, pontosPercurso, ...resto } = item; // eslint-disable-line no-unused-vars
  return resto;
}

export default {
  TIPOS_ACTIVIDADE,
  ESTADO_VALIDACAO,
  ORIGEM,
  LIMITES,
  tituloAutomatico,
  gerarIdActividade,
  idPertenceAoUtilizador,
  construirActividade,
  camposDoDocumento,
  leituraDeValidacao,
  converterActividade,
  resumoParaCache,
};
