import { rotuloPrazo } from './desafios';

const DIA_MS = 86400000;
const FUSO_MS = 3600000; // Angola, UTC+1 (o mesmo "dia" do servidor - ver consistencia.js)

/** Instante (ms) da segunda-feira 00:00 de Angola da semana de `agoraMs`. */
export function inicioDaSemana(agoraMs = Date.now()) {
  const local = new Date(agoraMs + FUSO_MS); // relógio de Angola, lido como UTC
  const diasDesdeSegunda = (local.getUTCDay() + 6) % 7;
  const meiaNoiteLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return meiaNoiteLocal - diasDesdeSegunda * DIA_MS - FUSO_MS;
}

// Movimentos do livro que contam como "ganhos" (o estorno entra com sinal negativo, na semana da actividade).
const TIPOS_GANHO = ['GANHO_ACTIVIDADE', 'BONUS_STREAK', 'BONUS_META_DESAFIO', 'BONUS_PARTICIPACAO_EVENTO', 'BONUS_ACTIVIDADE_PATROCINADA', 'BONUS_CONVITE', 'BONUS_CONVIDADO', 'ESTORNO'];

/**
 * Estatísticas da semana a partir de DADOS DO SERVIDOR (Fase 6):
 *   - actividades da semana: só as VALIDADAS (distância e duração recalculadas pelo servidor);
 *   - movimentos do livro de pontos da semana (os pontos incluem bónus de sequência e de desafios).
 * Devolve o mesmo formato que a sessão demo usa: { distanciaKm, tempoActivoMin, actividades, pontosGanhos }.
 */
export function estatisticasDaSemana({ actividades = [], movimentos = [] }) {
  const validas = actividades.filter(a => a.estadoValidacao === 'VALIDA' && a.eliminada !== true && a.origem !== 'MIGRADA');
  const distanciaKm = validas.reduce((s, a) => s + (a.distanciaValidadaKm ?? 0), 0);
  const segundos = validas.reduce((s, a) => s + (a.duracaoValidadaSeg ?? 0), 0);
  const pontos = movimentos.filter(m => TIPOS_GANHO.includes(m.tipo)).reduce((s, m) => s + (m.pontos ?? 0), 0);
  return {
    distanciaKm: Math.round(distanciaKm * 100) / 100,
    tempoActivoMin: Math.round(segundos / 60),
    actividades: validas.length,
    pontosGanhos: Math.max(0, Math.round(pontos)),
  };
}

const dec = n => String(Math.round(n * 10) / 10).replace('.', ',');

/**
 * Páginas do carrossel de resumo da Mbanje (ver CarrosselResumoSemanal).
 * Ordem pensada do mais "imediato" para o mais "motivacional":
 *   1. Distância da semana        → o número que o utilizador mais quer ver
 *   2. Tempo activo + actividades → esforço da semana
 *   3. Pontos ganhos              → recompensa (liga à aba Fezada)
 *   4. Desafio em curso           → progresso + dias que faltam, com barra
 *   5. Sequência de dias          → hábito / streak
 * Cada página: { id, icone, iconeSet?, destaque, legenda, progresso? }.
 * Páginas sem dados (ex.: sem desafio inscrito) são simplesmente omitidas.
 */
export function construirPaginasResumo({ estatisticas, desafio, diasSeguidos }) {
  const paginas = [];

  paginas.push({
    id: 'distancia',
    iconeSet: 'materialCommunity',
    icone: 'shoe-print',
    destaque: `${dec(estatisticas.distanciaKm)} Km`,
    legenda: 'nesta semana',
  });

  const horas = Math.floor(estatisticas.tempoActivoMin / 60);
  const minutos = estatisticas.tempoActivoMin % 60;
  paginas.push({
    id: 'tempo',
    icone: 'clock',
    destaque: horas > 0 ? `${horas}h ${String(minutos).padStart(2, '0')}min` : `${minutos}min`,
    legenda: `activo em ${estatisticas.actividades} ${estatisticas.actividades === 1 ? 'actividade' : 'actividades'}`,
  });

  paginas.push({
    id: 'pontos',
    icone: 'award',
    destaque: `${estatisticas.pontosGanhos} pontos`,
    legenda: 'ganhos esta semana',
  });

  if (desafio) {
    const fraccao = Math.min(1, desafio.progresso / desafio.meta);
    paginas.push({
      id: 'desafio',
      icone: 'target',
      destaque: `${dec(desafio.progresso)}/${dec(desafio.meta)} ${desafio.unidade}`,
      legenda: `${desafio.titulo} · ${rotuloPrazo(desafio).toLowerCase()}`,
      progresso: fraccao,
      desafioId: desafio.id, // toque -> abre o detalhe do desafio
    });
  }

  if (diasSeguidos > 0) {
    paginas.push({
      id: 'sequencia',
      icone: 'zap',
      destaque: `${diasSeguidos} ${diasSeguidos === 1 ? 'dia' : 'dias'} seguidos`,
      legenda: 'a treinar sem falhar. Não quebres a sequência!',
    });
  }

  return paginas;
}

export default { construirPaginasResumo, estatisticasDaSemana, inicioDaSemana };
