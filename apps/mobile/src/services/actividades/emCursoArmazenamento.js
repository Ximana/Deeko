import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Persistência da actividade EM CURSO, pensada para gravações longas (Fase 3).
 *
 * ANTES: a cada ponto de GPS gravava-se a actividade INTEIRA numa só chave. Numa corrida
 * de 3 h isso são milhares de reescritas de centenas de KB (e acima de ~2 MB o Android
 * nem consegue ler o valor de volta - a gravação perdia-se justo quando era preciso).
 *
 * AGORA:
 *   @deeko/actividadeEmCurso                 estado SEM pontos (poucas centenas de bytes)
 *   @deeko/actividadeEmCurso/pontos/{b}      blocos de 100 pontos (~12 KB cada)
 *
 * A cada alteração reescreve-se o estado + só o(s) bloco(s) ainda abertos, numa única
 * `multiSet` (atómica): estado e pontos nunca ficam desencontrados. Custo por ponto ≈ 12 KB,
 * constante, seja a actividade de 5 minutos ou de 5 horas.
 *
 * Lê também o formato antigo (um único objecto com `pontos`), para quem actualiza a app a
 * meio de uma gravação.
 */
export const CHAVE_EM_CURSO = '@deeko/actividadeEmCurso';
export const PONTOS_POR_BLOCO = 100;
const FORMATO = 2;

const chaveBloco = b => `${CHAVE_EM_CURSO}/pontos/${b}`;

export function criarPersistidor() {
  let persistidos = 0; // pontos já gravados
  let blocos = 0; // blocos existentes no armazenamento
  let cadeia = Promise.resolve();
  let ultimo = null;
  let agendado = false;

  async function escrever(actividade) {
    const pontos = actividade.pontos ?? [];
    const n = pontos.length;
    if (n < persistidos) persistidos = 0; // lista encolheu (não deveria): regrava tudo
    const { pontos: _ignorado, ...resto } = actividade; // eslint-disable-line no-unused-vars
    const pares = [[CHAVE_EM_CURSO, JSON.stringify({ ...resto, _v: FORMATO, _nPontos: n, _guardadoMs: Date.now() })]];
    const totalBlocos = Math.ceil(n / PONTOS_POR_BLOCO);
    for (let b = Math.floor(persistidos / PONTOS_POR_BLOCO); b < totalBlocos; b += 1) {
      pares.push([chaveBloco(b), JSON.stringify(pontos.slice(b * PONTOS_POR_BLOCO, (b + 1) * PONTOS_POR_BLOCO))]);
    }
    await AsyncStorage.multiSet(pares);
    persistidos = n;
    blocos = Math.max(blocos, totalBlocos);
  }

  return {
    /** Agenda a gravação do estado mais recente (várias chamadas seguidas fundem-se numa). */
    guardar(actividade) {
      ultimo = actividade;
      if (agendado) return cadeia;
      agendado = true;
      cadeia = cadeia
        .catch(() => {})
        .then(async () => {
          agendado = false;
          const a = ultimo;
          if (a) await escrever(a);
        })
        .catch(() => {
          // Sem armazenamento: a actividade continua em memória.
        });
      return cadeia;
    },

    async limpar() {
      ultimo = null;
      cadeia = cadeia
        .catch(() => {})
        .then(async () => {
          const ks = [CHAVE_EM_CURSO, ...Array.from({ length: blocos }, (_, b) => chaveBloco(b))];
          persistidos = 0;
          blocos = 0;
          await AsyncStorage.multiRemove(ks);
        })
        .catch(() => {});
      return cadeia;
    },

    /** Devolve `{ actividade, guardadoMs }` ou null. Nunca lança. */
    async carregar() {
      try {
        const texto = await AsyncStorage.getItem(CHAVE_EM_CURSO);
        if (!texto) return null;
        const dados = JSON.parse(texto);
        if (dados._v !== FORMATO) {
          // formato antigo: tudo numa chave
          persistidos = dados.pontos?.length ?? 0;
          return { actividade: dados, guardadoMs: null };
        }
        const { _v, _nPontos, _guardadoMs, ...actividade } = dados; // eslint-disable-line no-unused-vars
        const totalBlocos = Math.ceil(_nPontos / PONTOS_POR_BLOCO);
        const pares = totalBlocos ? await AsyncStorage.multiGet(Array.from({ length: totalBlocos }, (_, b) => chaveBloco(b))) : [];
        const pontos = [];
        for (const [, bloco] of pares) {
          if (!bloco) break; // bloco em falta: fica o que está contíguo
          pontos.push(...JSON.parse(bloco));
        }
        persistidos = pontos.length;
        blocos = totalBlocos;
        return { actividade: { ...actividade, pontos }, guardadoMs: _guardadoMs ?? null };
      } catch {
        return null;
      }
    },
  };
}

export default criarPersistidor;
