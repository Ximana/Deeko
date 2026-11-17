'use strict';
const { patrocinioCobre } = require('./modelo');

/**
 * Actividades patrocinadas (Fase 10) - o `resolverPatrocinio` que o serviço de pontos (Fase 4) chama.
 *
 * Quem decide é SEMPRE o servidor, a partir de `parceiros/{id}.patrocinio`, gerido no back-office:
 *   { activo, inicio, fim, tiposActividade }   (`patrocinioActivo` é a cópia booleana que se consulta)
 * O telemóvel nunca diz se uma actividade é patrocinada (o campo é ignorado e as regras do Firestore recusam-no).
 *
 * Uma actividade é patrocinada se ALGUM parceiro activo, com patrocínio ligado, cobre o INSTANTE EM QUE ELA TERMINOU
 * (não o momento em que chegou ao servidor: uma actividade gravada offline conta no dia em que foi feita) e o seu tipo.
 * Com vários patrocinadores o bónus paga-se UMA vez (multiplicador de `regrasPontuacao.bonusActividadePatrocinada`), atribuído
 * ao primeiro por ordem alfabética - determinístico, para o reprocessamento nunca mudar de ideias.
 *
 * Cache de 60 s por instância: a lista de patrocinadores é pequena e cada actividade validada consultava-a.
 */
const CACHE_MS = 60 * 1000;

function criarResolvedorPatrocinio({ db, agora = Date.now, log = console }) {
  let cache = null; // { em, parceiros }

  async function patrocinadores() {
    if (cache && agora() - cache.em < CACHE_MS) return cache.parceiros;
    const snap = await db.collection('parceiros').where('patrocinioActivo', '==', true).limit(100).get();
    const parceiros = snap.docs
      .map(s => ({ id: s.id, ...s.data() }))
      .filter(p => p.estado === 'ACTIVO')
      .sort((a, b) => String(a.nome).localeCompare(String(b.nome)) || a.id.localeCompare(b.id));
    cache = { em: agora(), parceiros };
    return parceiros;
  }

  /** (uid, actividade) -> { patrocinada, parceiroId, parceiroNome }. Nunca lança: sem patrocínio é só um bónus a menos. */
  async function resolverPatrocinio({ actividade }) {
    try {
      const lista = await patrocinadores();
      const p = lista.find(x => patrocinioCobre(x, { fimMs: actividade.fimMs, tipo: actividade.tipo }));
      return p ? { patrocinada: true, parceiroId: p.id, parceiroNome: p.nome } : { patrocinada: false, parceiroId: null, parceiroNome: null };
    } catch (erro) {
      log.error?.('[patrocinio] consulta falhou:', erro?.message ?? erro);
      return { patrocinada: false, parceiroId: null, parceiroNome: null };
    }
  }

  return { resolverPatrocinio, patrocinadores, limparCache: () => { cache = null; } };
}

module.exports = { criarResolvedorPatrocinio, CACHE_MS };
