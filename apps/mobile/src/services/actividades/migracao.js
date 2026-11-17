import { construirActividade, converterActividade, ORIGEM } from '../../utils/actividadeModelo';
import { obterHistoricoLegado, removerHistoricoLegado } from '../../utils/historicoActividades';
import { marcarMigracaoFeita, migracaoFeita } from './armazenamentoLocal';
import { registarConcluida } from './sincronizacao';

/**
 * Migração ÚNICA do histórico antigo (AsyncStorage `historicoActividades`) para o
 * Firestore, pela mesma fila das actividades novas (por isso também funciona sem rede).
 *
 *  - Os ids são determinísticos (`{uid}-legado-{id antigo}`): repetir a migração nunca duplica.
 *  - O percurso antigo já estava reduzido a 300 pontos: fica `percursoReduzido: true` e
 *    `origem: 'MIGRADA'`. O servidor (Fase 4) NÃO paga pontos nem soma quilómetros por
 *    estas actividades: são antigas, de percurso reduzido e impossíveis de verificar. Os pontos
 *    que o telemóvel somou na altura perderam-se (decisão da Fase 4, ainda é pré-lançamento).
 *    Ficam no histórico, marcadas como validadas e com 0 pontos.
 *  - A chave antiga só é apagada depois de TODAS estarem guardadas na fila. Se algo falhar a
 *    meio, nada se apaga e tenta-se outra vez no próximo arranque.
 */

const limparId = texto => String(texto ?? '').replace(/[^A-Za-z0-9]/g, '');

/** Entrada do histórico antigo → { actividade, segmentos } (ou null se for inutilizável). */
export function legadoParaLocal(uid, entrada) {
  const fimMs = Date.parse(entrada?.data);
  if (!entrada || Number.isNaN(fimMs) || !['CORRIDA', 'CICLISMO', 'CAMINHADA'].includes(entrada.tipo)) return null;

  const duracaoSeg = Math.max(1, Math.round(entrada.duracaoSeg ?? (entrada.duracaoMin ?? 1) * 60));
  const pontos = Array.isArray(entrada.pontosPercurso) ? entrada.pontosPercurso : [];
  const id = `${uid}-legado-${limparId(entrada.id) || fimMs}`;

  return construirActividade({
    id,
    utilizadorId: uid,
    tipo: entrada.tipo,
    titulo: entrada.titulo,
    inicioMs: fimMs - duracaoSeg * 1000,
    fimMs,
    duracaoSeg,
    distanciaKm: entrada.distanciaKm ?? 0,
    velocidadeMediaKmH: entrada.velocidadeMediaKmH,
    velocidadeMaximaKmH: entrada.velocidadeMaximaKmH,
    elevacaoGanhoM: entrada.elevacaoGanhoM,
    calorias: entrada.calorias,
    splits: entrada.splits ?? [],
    pontos,
    percursoJaReduzido: true,
    contadoresGps: { recebidos: pontos.length, ficticios: 0 },
    verificacaoLocal: { valida: entrada.valida !== false, motivos: entrada.motivosFraude ?? [] },
    pontosEstimados: entrada.pontosGanhos ?? 0,
    origem: ORIGEM.MIGRADA,
  });
}

/**
 * Para a sessão demo (que não tem servidor): o histórico antigo no formato que a lista e o
 * Detalhe usam, com o percurso original (já reduzido) em `pontosPercurso`.
 */
export async function historicoLegadoParaApp(uid = 'demo') {
  const legado = await obterHistoricoLegado();
  return legado
    .map(entrada => ({ entrada, convertida: legadoParaLocal(uid, entrada) }))
    .filter(x => x.convertida)
    .map(({ entrada, convertida }) => ({
      ...converterActividade(convertida.actividade.id, convertida.actividade, { sincronizada: false }),
      pontosPercurso: Array.isArray(entrada.pontosPercurso) ? entrada.pontosPercurso : [],
    }));
}

/**
 * @returns {Promise<{ migradas: number, ignoradas: number }>}
 */
export async function migrarHistoricoLegado(uid) {
  if (await migracaoFeita(uid)) return { migradas: 0, ignoradas: 0 };

  const legado = await obterHistoricoLegado();
  let migradas = 0;
  let ignoradas = 0;
  for (const entrada of legado) {
    const convertida = legadoParaLocal(uid, entrada);
    if (!convertida) {
      ignoradas += 1;
      continue;
    }
    // Se isto lançar (telemóvel sem espaço), a migração pára SEM apagar o histórico antigo.
    await registarConcluida(uid, convertida.actividade, convertida.segmentos);
    migradas += 1;
  }
  await removerHistoricoLegado();
  await marcarMigracaoFeita(uid);
  return { migradas, ignoradas };
}

