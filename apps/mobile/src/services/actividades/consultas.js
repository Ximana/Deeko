import { converterActividade } from '../../utils/actividadeModelo';
import { descodificarPolilinha, pontosDeSegmentos } from '../../utils/percurso';
import { obterActividadeRemota, obterPercursoRemoto } from '../firebase/actividades';
import {
  ACCAO,
  lerActividadeLocal,
  lerCache,
  lerIndice,
  lerSegmentosLocais,
} from './armazenamentoLocal';
import { historicoLegadoParaApp } from './migracao';

/**
 * Leituras que juntam o que está no telemóvel (fila + cache) com o servidor.
 * Os ecrãs usam isto através de `utils/useListaActividades.js` e do Detalhe.
 */

/** Actividades ainda por sincronizar (ou rejeitadas), já no formato da app. */
export async function lerPendentes(uid) {
  const indice = await lerIndice(uid);
  const entradas = indice.filter(e => e.accao === ACCAO.ENVIAR);
  const itens = await Promise.all(
    entradas.map(async entrada => {
      const local = await lerActividadeLocal(entrada.id);
      if (!local) return null;
      return converterActividade(local.id, local, {
        sincronizada: false,
        estadoSync: entrada.estado, // PENDENTE | REJEITADA
        erroSync: entrada.erro ?? null,
      });
    }),
  );
  return itens.filter(Boolean);
}

/** Tudo o que a lista mostra sem precisar de rede. */
export async function lerLocais(uid) {
  const [pendentes, cache, indice] = await Promise.all([lerPendentes(uid), lerCache(uid), lerIndice(uid)]);
  const ocultos = new Set(indice.filter(e => e.accao === ACCAO.ELIMINAR).map(e => e.id));
  return { pendentes, cache, ocultos };
}

/**
 * Detalhe de uma actividade, em fases (cada fase é melhor que a anterior):
 *   1. no telemóvel, ainda por enviar  -> tudo, incluindo o percurso completo;
 *   2. na cache da lista               -> resumo + polilinha simplificada (mostra logo o mapa);
 *   3. no servidor                     -> documento + todos os segmentos.
 * `aoActualizar({ actividade, percurso, completo })` é chamado a cada fase.
 * Rejeita só se não encontrar a actividade em lado nenhum (`app/actividade-nao-encontrada`).
 */
export async function obterActividadeCompleta(uid, id, aoActualizar) {
  // 1. local (inclui sessão demo, que nunca vai ao servidor)
  const local = await lerActividadeLocal(id);
  if (local) {
    const segmentos = await lerSegmentosLocais(id, local.resumoPercurso?.numSegmentos ?? 0);
    if (segmentos.every(Boolean)) {
      const indice = await lerIndice(uid);
      const entrada = indice.find(e => e.id === id && e.accao === ACCAO.ENVIAR);
      const resultado = {
        actividade: converterActividade(id, local, { sincronizada: !entrada, estadoSync: entrada?.estado ?? null }),
        percurso: pontosDeSegmentos(segmentos),
        completo: true,
      };
      aoActualizar?.(resultado);
      return resultado;
    }
  }

  // 2. cache (pré-visualização)
  const emCache = (await lerCache(uid)).find(i => i.id === id);
  if (emCache) {
    aoActualizar?.({
      actividade: emCache,
      percurso: descodificarPolilinha(emCache.resumoPercurso?.polilinha),
      completo: false,
    });
  }

  // 3. servidor
  const actividade = await obterActividadeRemota(id);
  if (!actividade) {
    const erro = new Error('Actividade não encontrada.');
    erro.code = 'app/actividade-nao-encontrada';
    throw erro;
  }
  aoActualizar?.({ actividade, percurso: descodificarPolilinha(actividade.resumoPercurso?.polilinha), completo: false });
  const percurso = await obterPercursoRemoto(id);
  const resultado = { actividade, percurso, completo: true };
  aoActualizar?.(resultado);
  return resultado;
}

/** Sessão demo: histórico antigo (só leitura) para a lista e o Detalhe. */
export { historicoLegadoParaApp };

