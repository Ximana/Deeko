/**
 * Fila de publicações de actividades no feed (Fase 7).
 *
 * PORQUÊ: "Concluir" grava a actividade no telemóvel e a fila de sincronização envia-a quando houver rede
 * (Fase 3); o servidor só a valida depois (Fase 4) - e só se publica o que o servidor validou. Por isso o
 * pedido de publicar fica GUARDADO aqui e é tentado até a actividade estar validada:
 *
 *   EM_VALIDACAO / ainda não chegou ao servidor / sem rede   -> fica na fila, tenta-se mais tarde
 *   NAO_PUBLICAVEL (sinalizada, antiga, eliminada...)         -> descarta-se (e avisa-se)
 *   publicada                                                  -> sai da fila
 *   passados 7 dias                                            -> descarta-se (o servidor também o recusaria)
 *
 * A fila é do utilizador (um telemóvel partilhado não mistura contas) e sobrevive ao fecho da app. Tem de ser
 * processada: ao concluir, ao abrir a app, quando a sincronização acaba e ao puxar o feed (ver ContextoPublicacoes).
 *
 * Puro (sem React nem Firebase): `armazem` e `servico` são injectados.
 */
export const VALIDADE_PEDIDO_MS = 7 * 24 * 3600 * 1000;
export const chaveFila = uid => `@deeko/publicacoesPendentes/${uid}`;

const RECUPERAVEL = new Set(['functions/unavailable', 'functions/deadline-exceeded', 'functions/internal', 'functions/unknown', 'firestore/unavailable', 'storage/retry-limit-exceeded', 'storage/unknown']);

export function criarFilaPublicacao({ armazem, servico, agora = Date.now }) {
  const emCurso = new Set();

  async function ler(uid) {
    try {
      const bruto = await armazem.getItem(chaveFila(uid));
      const lista = bruto ? JSON.parse(bruto) : [];
      return Array.isArray(lista) ? lista : [];
    } catch {
      return [];
    }
  }
  const gravar = (uid, lista) => armazem.setItem(chaveFila(uid), JSON.stringify(lista));

  /** Acrescenta (ou substitui) o pedido de publicar uma actividade. */
  async function pedir(uid, { actividadeId, texto = null, visibilidade = 'AMIGOS', midia = [], detalhes = null }) {
    const lista = (await ler(uid)).filter(p => p.actividadeId !== actividadeId);
    lista.push({ actividadeId, texto, visibilidade, midia, detalhes, midiaEnviada: null, criadoEmMs: agora() });
    await gravar(uid, lista);
    return lista.length;
  }

  const pendentes = uid => ler(uid);
  const cancelar = async (uid, actividadeId) => gravar(uid, (await ler(uid)).filter(p => p.actividadeId !== actividadeId));

  /**
   * Tenta publicar tudo o que está pendente.
   * @returns {{ publicadas: string[], descartadas: {actividadeId, motivo}[], pendentes: number }}
   */
  async function processar(uid) {
    const resultado = { publicadas: [], descartadas: [], pendentes: 0 };
    if (!uid || emCurso.has(uid)) return { ...resultado, pendentes: (await ler(uid)).length };
    emCurso.add(uid);
    try {
      const restantes = [];
      for (const pedido of await ler(uid)) {
        if (agora() - pedido.criadoEmMs > VALIDADE_PEDIDO_MS) {
          resultado.descartadas.push({ actividadeId: pedido.actividadeId, motivo: 'Passou o prazo para publicar.' });
          continue;
        }
        try {
          // A média envia-se UMA vez (se a Function falhar depois, não se repete o envio).
          if (pedido.midia?.length && !pedido.midiaEnviada) {
            // eslint-disable-next-line no-await-in-loop
            pedido.midiaEnviada = await servico.enviarMidiaPublicacao(pedido.actividadeId, pedido.midia);
            // eslint-disable-next-line no-await-in-loop
            await gravar(uid, (await ler(uid)).map(p => (p.actividadeId === pedido.actividadeId ? pedido : p)));
          }
          // eslint-disable-next-line no-await-in-loop
          await servico.publicarActividadeNoFeed({
            actividadeId: pedido.actividadeId, texto: pedido.texto, visibilidade: pedido.visibilidade, midia: pedido.midiaEnviada ?? [], detalhes: pedido.detalhes ?? null,
          });
          resultado.publicadas.push(pedido.actividadeId);
        } catch (erro) {
          const codigo = erro?.detalhes?.codigo ?? null;
          const original = erro?.originalCode ?? erro?.code ?? '';
          const aguardar = codigo === 'EM_VALIDACAO' || /ainda não chegou/i.test(erro?.message ?? '') || RECUPERAVEL.has(original) || /network|offline|unavailable/i.test(`${original} ${erro?.message}`);
          if (aguardar) restantes.push(pedido);
          else resultado.descartadas.push({ actividadeId: pedido.actividadeId, motivo: erro?.message ?? 'Não foi possível publicar.' });
        }
      }
      await gravar(uid, restantes);
      resultado.pendentes = restantes.length;
      return resultado;
    } finally {
      emCurso.delete(uid);
    }
  }

  return { pedir, pendentes, cancelar, processar };
}

export default criarFilaPublicacao;
