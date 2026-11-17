import AsyncStorage from '@react-native-async-storage/async-storage';
import { novoIdEvento, novoIdMatanga } from './comunidade';

/**
 * Migração (Fase 9): antes desta fase as Matangas e os eventos criados viviam só neste telemóvel (AsyncStorage). Numa conta
 * REAL passam a viver no servidor: isto cria no servidor o que a pessoa tinha criado e apaga o resto.
 *
 *   @deeko/matangasCriadas   -> criarMatanga (a pessoa fica como dona; a capa local é enviada se ainda existir)
 *   @deeko/eventosCriados    -> criarEvento (só os GRATUITOS e que ainda não aconteceram)
 *   @deeko/clubesMembro, @deeko/matangasKamones, @deeko/eventosInscricoes
 *                             -> apagados: referem-se às Matangas/eventos de EXEMPLO, que não existem no servidor
 *
 * Idempotente e à prova de falhas: cada item sai da lista local SÓ depois de criado no servidor; se algo falhar
 * (sem rede...) pára, mantém o resto e repete na próxima abertura da app. Itens inválidos (rejeitados pelo servidor)
 * são descartados em vez de bloquear a fila para sempre.
 */
export const CHAVES_LOCAIS_COMUNIDADE = {
  matangasCriadas: '@deeko/matangasCriadas',
  eventosCriados: '@deeko/eventosCriados',
  clubesMembro: '@deeko/clubesMembro',
  matangasKamones: '@deeko/matangasKamones',
  eventosInscricoes: '@deeko/eventosInscricoes',
};

const MOTIVOS_DE_DESCARTE = ['app/servidor', 'functions/invalid-argument', 'functions/failed-precondition', 'functions/already-exists', 'functions/resource-exhausted'];

const lerLista = async chave => {
  try {
    const t = await AsyncStorage.getItem(chave);
    const v = t ? JSON.parse(t) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

const guardarOuApagar = async (chave, lista) => (lista.length ? AsyncStorage.setItem(chave, JSON.stringify(lista)) : AsyncStorage.removeItem(chave));
const erroDefinitivo = erro => MOTIVOS_DE_DESCARTE.includes(erro?.originalCode ?? erro?.code);

/** `servicos`: { criarMatanga, criarEvento, enviarCapaDaMatanga, enviarBannerDoEvento, apagarImagemAntiga }. */
export async function migrarComunidadeLocal(uid, servicos, agoraMs = Date.now()) {
  const resumo = { matangas: 0, eventos: 0, descartados: 0, completo: true };
  if (!uid) return { ...resumo, completo: false };

  // ---- Matangas
  let matangas = await lerLista(CHAVES_LOCAIS_COMUNIDADE.matangasCriadas);
  for (const m of [...matangas]) {
    const id = novoIdMatanga(uid);
    let capa = null;
    try {
      if (typeof m.capaUri === 'string' && /^file:|^\//.test(m.capaUri)) capa = await servicos.enviarCapaDaMatanga(id, m.capaUri).catch(() => null);
      await servicos.criarMatanga({
        id, nome: m.nome, tipo: m.tipo, descricao: m.descricao ?? '', local: m.local ?? '', privada: m.privada === true, capaUrl: capa?.url ?? null,
      });
      resumo.matangas += 1;
    } catch (erro) {
      if (capa) servicos.apagarImagemAntiga?.(capa.url);
      if (!erroDefinitivo(erro)) { resumo.completo = false; break; }
      resumo.descartados += 1;
    }
    matangas = matangas.filter(x => x !== m && x.id !== m.id);
    await guardarOuApagar(CHAVES_LOCAIS_COMUNIDADE.matangasCriadas, matangas);
  }

  // ---- Eventos (só gratuitos e futuros)
  let eventos = await lerLista(CHAVES_LOCAIS_COMUNIDADE.eventosCriados);
  for (const e of [...eventos]) {
    const dataMs = Date.parse(e.data);
    const migravel = Number.isFinite(dataMs) && dataMs > agoraMs + 15 * 60 * 1000 && !(Number(e.preco) > 0);
    if (migravel) {
      const id = novoEventoId(uid);
      let banner = null;
      try {
        if (typeof e.bannerUrl === 'string' && /^file:|^\//.test(e.bannerUrl)) banner = await servicos.enviarBannerDoEvento(id, e.bannerUrl).catch(() => null);
        await servicos.criarEvento({
          id, titulo: e.titulo, tipo: e.tipo, dataMs, local: e.local, capacidade: Math.max(1, Number(e.capacidade) || 1), descricao: e.descricao ?? '',
          regulamento: Array.isArray(e.regulamento) ? e.regulamento : [], distanciaKm: e.distanciaKm ?? null, bannerUrl: banner?.url ?? null,
          aprovacao: false, visibilidade: 'PUBLICO', matangaId: null,
        });
        resumo.eventos += 1;
      } catch (erro) {
        if (banner) servicos.apagarImagemAntiga?.(banner.url);
        if (!erroDefinitivo(erro)) { resumo.completo = false; break; }
        resumo.descartados += 1;
      }
    } else {
      resumo.descartados += 1; // passado ou pago (os pagos são da Fase 13)
    }
    eventos = eventos.filter(x => x !== e && x.id !== e.id);
    await guardarOuApagar(CHAVES_LOCAIS_COMUNIDADE.eventosCriados, eventos);
  }

  // ---- O resto refere-se a dados de exemplo
  if (resumo.completo) {
    await Promise.all([CHAVES_LOCAIS_COMUNIDADE.clubesMembro, CHAVES_LOCAIS_COMUNIDADE.matangasKamones, CHAVES_LOCAIS_COMUNIDADE.eventosInscricoes]
      .map(c => AsyncStorage.removeItem(c).catch(() => {})));
  }
  return resumo;
}

const novoEventoId = novoIdEvento;

export default { migrarComunidadeLocal, CHAVES_LOCAIS_COMUNIDADE };
