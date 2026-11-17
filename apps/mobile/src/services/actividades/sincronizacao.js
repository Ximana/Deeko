import {
  consultarActividadeNoServidor,
  enviarActividade,
  marcarActividadeEliminada,
} from '../firebase/actividades';
import { utilizadorFirebase } from '../firebase/autenticacao';
import { codigoDoErro } from '../firebase/erros';
import { registarEvento, EVENTOS } from '../firebase/telemetria';
import { converterActividade, resumoParaCache } from '../../utils/actividadeModelo';
import {
  ACCAO,
  actualizarEntrada,
  adicionarEntrada,
  alterarIndice,
  ESTADO_FILA,
  guardarActividadeLocal,
  lerActividadeLocal,
  lerIndice,
  lerSegmentosLocais,
  mesclarNaCache,
  removerActividadeLocal,
  removerDaCache,
  removerEntrada,
} from './armazenamentoLocal';

/**
 * Sincronização OFFLINE-FIRST das actividades (Fase 3) - resolve a dívida do
 * antigo `redeActividade.js` ("se falhar, guardar numa fila para reenviar").
 *
 * FLUXO
 *   1. Ao concluir, `registarConcluida` grava a actividade NO TELEMÓVEL e põe-na
 *      na fila (persistente: sobrevive a fechar a app e a reiniciar o telemóvel).
 *   2. `processarFila` envia o que está pendente. Pode ser chamada tantas vezes
 *      quantas se quiser (ao concluir, ao abrir a app, ao voltar ao 1.º plano, num
 *      temporizador com espera crescente, ou à mão): só corre uma de cada vez.
 *   3. Cada envio é uma SONDA + um LOTE ATÓMICO:
 *        a) `consultarActividadeNoServidor` (lê do servidor). Sem rede falha logo e
 *           NÃO se tenta enviar - assim a fila interna do Firestore nunca acumula
 *           várias cópias do mesmo lote de ~0,5 MB. Se já existir, está feito.
 *        b) `enviarActividade`: documento + todos os segmentos num só lote.
 *
 * IDEMPOTÊNCIA ("uma só vez"): o id é gerado no telemóvel. Reenviar escreve os mesmos
 * documentos; se um envio anterior chegou a concluir mas a app morreu antes de o
 * saber, a sonda vê que já existe e a entrada sai da fila sem escrever nada.
 *
 * ERROS
 *   transitórios (sem rede, tempo esgotado, servidor ocupado...): fica PENDENTE e volta
 *       a tentar com espera crescente (15 s, 30 s, 1 min... até 10 min).
 *   definitivos (regras recusam, dados inválidos): fica REJEITADA - os dados continuam
 *       no telemóvel e o utilizador pode tentar de novo ou eliminar.
 */

export const ESPERA_BASE_MS = 15 * 1000;
export const ESPERA_MAXIMA_MS = 10 * 60 * 1000;

/** Espera (ms) antes da tentativa seguinte, depois de `tentativas` falhadas. */
export const esperaApos = tentativas => Math.min(ESPERA_MAXIMA_MS, ESPERA_BASE_MS * 2 ** Math.max(0, tentativas - 1));

// Códigos de erro que NÃO se resolvem repetindo.
const DEFINITIVOS = new Set([
  'firestore/permission-denied',
  'firestore/invalid-argument',
  'firestore/failed-precondition',
  'firestore/already-exists',
  'firestore/out-of-range',
  'firestore/not-found',
  'firestore/data-loss',
]);
// Sem rede: as restantes entradas da fila falhariam do mesmo modo - pára a ronda.
const SEM_REDE = new Set(['firestore/unavailable', 'firestore/deadline-exceeded']);

export const eDefinitivo = erro => DEFINITIVOS.has(codigoDoErro(erro));
export const eSemRede = erro => SEM_REDE.has(codigoDoErro(erro));

// ---------------------------------------------------------------------------
// Observadores (a interface actualiza-se quando a fila muda)
// ---------------------------------------------------------------------------
const ouvintes = new Set();
export const observarFila = fn => {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
};
const notificar = () => ouvintes.forEach(fn => {
  try {
    fn();
  } catch {
    // um ouvinte com erro não pode travar a sincronização
  }
});

// ---------------------------------------------------------------------------
// Estado da fila
// ---------------------------------------------------------------------------

/** { pendentes, rejeitadas, proximaTentativaMs } - para a interface e para o temporizador. */
export async function estadoDaFila(uid) {
  const indice = await lerIndice(uid);
  const pendentes = indice.filter(e => e.estado === ESTADO_FILA.PENDENTE);
  return {
    pendentes: pendentes.length,
    rejeitadas: indice.filter(e => e.estado === ESTADO_FILA.REJEITADA).length,
    proximaTentativaMs: pendentes.length ? Math.min(...pendentes.map(e => e.proximaTentativaMs ?? 0)) : null,
  };
}

// ---------------------------------------------------------------------------
// Registar / eliminar
// ---------------------------------------------------------------------------

/**
 * Grava a actividade concluída no telemóvel e põe-na na fila.
 * LANÇA se o telemóvel não a conseguir guardar - quem chama NÃO deve então apagar a
 * gravação em curso (é a única cópia). Não espera pela rede.
 */
export async function registarConcluida(uid, actividade, segmentos, { semSincronizar = false } = {}) {
  await guardarActividadeLocal(actividade, segmentos);
  if (!semSincronizar) await adicionarEntrada(uid, { id: actividade.id, accao: ACCAO.ENVIAR });
  notificar();
}

const processamentos = new Map(); // uid -> Promise em curso

/**
 * Elimina uma actividade.
 *  - Ainda não enviada (e a fila não a está a enviar agora): cancela tudo localmente.
 *  - Já no servidor (ou a ser enviada): sai logo da cache e fica um pedido
 *    ELIMINAR na fila (marca `eliminada: true` quando houver rede).
 * @returns {Promise<{ sincronizada: boolean }>}
 */
export async function eliminarActividade(uid, id) {
  const indice = await lerIndice(uid);
  const aEnviar = indice.find(e => e.id === id && e.accao === ACCAO.ENVIAR);
  const aCorrer = processamentos.has(uid);

  if (aEnviar && !aCorrer) {
    await alterarIndice(uid, actual => actual.filter(e => e.id !== id));
    await removerActividadeLocal(id);
    await removerDaCache(uid, id);
    notificar();
    registarEvento(EVENTOS.ACTIVIDADE_ELIMINADA, { sincronizada: false });
    return { sincronizada: false };
  }

  await removerDaCache(uid, id);
  await adicionarEntrada(uid, { id, accao: ACCAO.ELIMINAR });
  notificar();
  registarEvento(EVENTOS.ACTIVIDADE_ELIMINADA, { sincronizada: true });
  return { sincronizada: true };
}

/** Põe as entradas REJEITADAS (todas, ou só `id`) de volta como PENDENTES. */
export async function tentarNovamente(uid, id = null) {
  await alterarIndice(uid, actual =>
    actual.map(e =>
      e.estado === ESTADO_FILA.REJEITADA && (id == null || e.id === id)
        ? { ...e, estado: ESTADO_FILA.PENDENTE, tentativas: 0, proximaTentativaMs: 0, erro: null }
        : e,
    ),
  );
  notificar();
}

// ---------------------------------------------------------------------------
// Processamento
// ---------------------------------------------------------------------------

async function concluirEnvio(uid, local, tentativas, eliminadaNoServidor) {
  if (eliminadaNoServidor) {
    await removerDaCache(uid, local.id);
  } else {
    // A cache já tem o item ANTES de a entrada sair da fila: a lista nunca "perde" a actividade.
    const item = converterActividade(local.id, local, { sincronizada: true });
    await mesclarNaCache(uid, [resumoParaCache(item)]);
  }
  await removerEntrada(uid, local.id, ACCAO.ENVIAR);
  await removerActividadeLocal(local.id);
  registarEvento(EVENTOS.ACTIVIDADE_SINCRONIZADA, { tentativas: tentativas + 1, pontos: local.resumoPercurso?.numPontos ?? 0 });
}

async function tratarEnvio(uid, entrada) {
  // Pediram para eliminar antes de ser enviada: cancela, não gasta rede.
  const indice = await lerIndice(uid);
  if (indice.some(e => e.id === entrada.id && e.accao === ACCAO.ELIMINAR)) {
    await alterarIndice(uid, actual => actual.filter(e => e.id !== entrada.id));
    await removerActividadeLocal(entrada.id);
    await removerDaCache(uid, entrada.id);
    return;
  }

  const local = await lerActividadeLocal(entrada.id);
  if (!local) {
    // Sem dados locais não há o que enviar (apagados à mão ou já enviada): limpa a entrada.
    await removerEntrada(uid, entrada.id, ACCAO.ENVIAR);
    return;
  }

  const estado = await consultarActividadeNoServidor(entrada.id); // lança sem rede
  if (!estado.existe) {
    const segmentos = await lerSegmentosLocais(entrada.id, local.resumoPercurso?.numSegmentos ?? 0);
    if (segmentos.some(s => s == null)) {
      const erro = new Error('O percurso guardado no telemóvel está incompleto.');
      erro.code = 'app/dados-locais-incompletos';
      throw erro;
    }
    try {
      await enviarActividade(local, segmentos);
    } catch (erro) {
      // Pode ter ficado criada entretanto (envio anterior que só agora confirmou): confirma.
      if (!eDefinitivo(erro)) throw erro;
      const depois = await consultarActividadeNoServidor(entrada.id);
      if (!depois.existe) throw erro;
      return concluirEnvio(uid, local, entrada.tentativas ?? 0, depois.eliminada);
    }
  }
  return concluirEnvio(uid, local, entrada.tentativas ?? 0, estado.eliminada);
}

async function tratarEliminacao(uid, entrada) {
  const estado = await consultarActividadeNoServidor(entrada.id); // lança sem rede
  if (!estado.existe) {
    // Nunca chegou ao servidor: não há nada para marcar - e o envio pendente (se ainda
    // existir, por estar em espera) tem de ser cancelado, senão a actividade "ressuscitava".
    await alterarIndice(uid, actual => actual.filter(e => e.id !== entrada.id));
    await removerActividadeLocal(entrada.id);
    await removerDaCache(uid, entrada.id);
    return;
  }
  if (!estado.eliminada) {
    try {
      await marcarActividadeEliminada(entrada.id);
    } catch (erro) {
      if (!eDefinitivo(erro)) throw erro;
      const depois = await consultarActividadeNoServidor(entrada.id);
      if (depois.existe && !depois.eliminada) throw erro;
    }
  }
  await removerEntrada(uid, entrada.id, ACCAO.ELIMINAR);
  await removerDaCache(uid, entrada.id);
}

async function registarFalha(uid, entrada, erro, agora) {
  const tentativas = (entrada.tentativas ?? 0) + 1;
  const codigo = codigoDoErro(erro) ?? 'desconhecido';
  if (eDefinitivo(erro) || codigo === 'app/dados-locais-incompletos') {
    await actualizarEntrada(uid, entrada.id, entrada.accao, { estado: ESTADO_FILA.REJEITADA, tentativas, erro: codigo });
  } else {
    await actualizarEntrada(uid, entrada.id, entrada.accao, {
      tentativas,
      erro: codigo,
      proximaTentativaMs: agora + esperaApos(tentativas),
    });
  }
}

/**
 * Processa a fila deste utilizador. Só corre uma de cada vez (chamadas simultâneas
 * recebem a mesma promessa). Nunca lança erro.
 *
 * @param {string} uid
 * @param {{ forcar?: boolean, agora?: () => number }} [opcoes] `forcar` ignora a espera entre tentativas.
 * @returns {Promise<{ processadas: number, falhadas: number, semRede: boolean }>}
 */
export function processarFila(uid, { forcar = false, agora = Date.now } = {}) {
  if (processamentos.has(uid)) return processamentos.get(uid);

  const trabalho = (async () => {
    const resultado = { processadas: 0, falhadas: 0, semRede: false };
    try {
      // Duas rondas no máximo: apanha pedidos feitos durante a primeira (ex.: eliminar a meio do envio).
      for (let ronda = 0; ronda < 2 && !resultado.semRede; ronda += 1) {
        const indice = await lerIndice(uid);
        const devidas = indice
          .filter(e => e.estado === ESTADO_FILA.PENDENTE && (forcar || (e.proximaTentativaMs ?? 0) <= agora()))
          // Envios primeiro (por ordem de conclusão), eliminações depois.
          .sort((a, b) => (a.accao === b.accao ? a.criadoMs - b.criadoMs : a.accao === ACCAO.ENVIAR ? -1 : 1));
        if (!devidas.length) break;

        for (const entrada of devidas) {
          // Mudou de conta (ou terminou sessão) a meio: não escrever em nome de outro utilizador.
          if (utilizadorFirebase()?.uid !== uid) return resultado;
          try {
            if (entrada.accao === ACCAO.ELIMINAR) await tratarEliminacao(uid, entrada);
            else await tratarEnvio(uid, entrada);
            resultado.processadas += 1;
          } catch (erro) {
            resultado.falhadas += 1;
            await registarFalha(uid, entrada, erro, agora());
            if (eSemRede(erro)) {
              resultado.semRede = true;
              break;
            }
          }
        }
      }
    } catch {
      // Falha a ler o armazenamento local: tenta-se na próxima vez.
    } finally {
      processamentos.delete(uid);
      notificar();
    }
    return resultado;
  })();

  processamentos.set(uid, trabalho);
  return trabalho;
}

export const aSincronizar = uid => processamentos.has(uid);

export default { registarConcluida, eliminarActividade, tentarNovamente, processarFila, estadoDaFila, observarFila, esperaApos };
