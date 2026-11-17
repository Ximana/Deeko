'use strict';

/**
 * Firestore em memória para testar o serviço de pontos SEM emuladores.
 *
 * Reproduz o que importa a este serviço - e que é onde os erros costumam esconder-se:
 *   - transacções com CONCORRÊNCIA OPTIMISTA: se alguém escrever um documento (ou uma
 *     colecção consultada) entre a leitura e a confirmação, a transacção REPETE-SE, como a real;
 *   - `create` falha se o documento já existir (ALREADY_EXISTS);
 *   - consultas com where (==, <, <=, >, >=), orderBy, limit e startAfter;
 *   - datas (Date) comparáveis.
 * Não reproduz índices (a consulta real precisa dos de firestore.indexes.json).
 */

const clone = v => structuredClone(v);
const valor = v => (v instanceof Date ? v.getTime() : v && typeof v.toMillis === 'function' ? v.toMillis() : v);
const pai = caminho => caminho.split('/').slice(0, -1).join('/');
const idDe = caminho => caminho.split('/').pop();
// Campos aninhados («origem.id»), como no Firestore real.
const campoDe = (d, campo) => (campo.includes('.') ? campo.split('.').reduce((o, k) => (o == null ? undefined : o[k]), d) : d[campo]);

class ErroFirestore extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function criarBd({ relogio = () => Date.now() } = {}) {
  const docs = new Map(); // caminho -> dados
  const versoes = new Map(); // caminho -> n.º (só sobe; também em apagar)
  const versoesColecao = new Map(); // caminho da colecção -> n.º
  const estatisticas = { transaccoes: 0, repeticoes: 0, escritas: 0 };

  const versao = c => versoes.get(c) ?? 0;
  // `grupo:nome` = soma das versões de todas as colecções com esse nome (consultas de grupo).
  const versaoCol = c => {
    if (!c.startsWith('grupo:')) return versoesColecao.get(c) ?? 0;
    const nome = c.slice(6);
    return [...versoesColecao].filter(([k]) => k.split('/').pop() === nome).reduce((s, [, v]) => s + v, 0);
  };

  function escreverAgora(op, caminho, dados) {
    if (op === 'delete') docs.delete(caminho);
    else if (op === 'update') {
      if (!docs.has(caminho)) throw new ErroFirestore(5, `NOT_FOUND: ${caminho}`);
      docs.set(caminho, { ...docs.get(caminho), ...clone(dados) });
    } else if (op === 'create') {
      if (docs.has(caminho)) throw new ErroFirestore(6, `ALREADY_EXISTS: ${caminho}`);
      docs.set(caminho, clone(dados));
    } else docs.set(caminho, clone(dados));
    versoes.set(caminho, versao(caminho) + 1);
    versoesColecao.set(pai(caminho), versaoCol(pai(caminho)) + 1);
    estatisticas.escritas += 1;
  }

  const snapshot = caminho => ({
    id: idDe(caminho),
    exists: docs.has(caminho),
    ref: referencia(caminho),
    data: () => (docs.has(caminho) ? clone(docs.get(caminho)) : undefined),
  });

  function referencia(caminho) {
    return {
      id: idDe(caminho),
      path: caminho,
      get: async () => snapshot(caminho),
      set: async d => escreverAgora('set', caminho, d),
      create: async d => escreverAgora('create', caminho, d),
      update: async d => escreverAgora('update', caminho, d),
      delete: async () => escreverAgora('delete', caminho),
      collection: nome => consulta(`${caminho}/${nome}`),
      parent: { id: caminho.split('/').slice(-2, -1)[0], path: pai(caminho) },
    };
  }

  function consulta(colecao, filtros = [], ordem = null, limite = null, depois = null) {
    const seguinte = (...args) => consulta(colecao, ...args);
    return {
      colecao,
      doc: id => referencia(`${colecao}/${id}`),
      // Agregação count(): idempotente (é o que os contadores do módulo social usam).
      count: () => ({
        colecao,
        get: async () => ({ data: () => ({ count: executar(colecao, filtros, ordem, null, null).size }) }),
      }),
      where: (campo, op, v) => seguinte([...filtros, { campo, op, v: Array.isArray(v) && op === 'in' ? v : valor(v) }], ordem, limite, depois),
      orderBy: (campo, sentido = 'asc') => seguinte(filtros, { campo, sentido }, limite, depois),
      limit: n => seguinte(filtros, ordem, n, depois),
      startAfter: s => seguinte(filtros, ordem, limite, s),
      get: async () => executar(colecao, filtros, ordem, limite, depois),
    };
  }

  function executar(colecao, filtros, ordem, limite, depois) {
    const eGrupo = colecao.startsWith('grupo:');
    let lista = [...docs.entries()]
      .filter(([c]) => (eGrupo ? c.split('/').length % 2 === 0 && c.split('/').slice(-2, -1)[0] === colecao.slice(6) : pai(c) === colecao))
      .map(([c, d]) => ({ caminho: c, d }));
    filtros.forEach(({ campo, op, v }) => {
      lista = lista.filter(({ d }) => {
        const x = valor(campoDe(d, campo));
        if (x === undefined || x === null) return false;
        if (op === '==') return x === v;
        if (op === '>=') return x >= v;
        if (op === '<=') return x <= v;
        if (op === '>') return x > v;
        if (op === '<') return x < v;
        if (op === '!=') return x !== v;
        if (op === 'in') return v.includes(x);
        if (op === 'array-contains') return Array.isArray(campoDe(d, campo)) && campoDe(d, campo).includes(v);
        throw new Error(`operador não suportado: ${op}`);
      });
    });
    const campo = ordem?.campo ?? null;
    lista.sort((a, b) => {
      const x = campo ? valor(campoDe(a.d, campo)) : a.caminho;
      const y = campo ? valor(campoDe(b.d, campo)) : b.caminho;
      const r = x < y ? -1 : x > y ? 1 : a.caminho < b.caminho ? -1 : 1;
      return ordem?.sentido === 'desc' ? -r : r;
    });
    if (depois) {
      const i = lista.findIndex(x => x.caminho === depois.ref.path);
      lista = lista.slice(i + 1);
    }
    if (limite != null) lista = lista.slice(0, limite);
    const resultado = lista.map(({ caminho }) => snapshot(caminho));
    return { docs: resultado, size: resultado.length, empty: resultado.length === 0 };
  }

  async function runTransaction(fn, { tentativas = 8 } = {}) {
    estatisticas.transaccoes += 1;
    for (let i = 0; i < tentativas; i += 1) {
      const lidosDocs = new Map();
      const lidosColecoes = new Map();
      const escritas = [];
      const t = {
        get: async alvo => {
          await Promise.resolve(); // dá ocasião a outras transacções se intrometerem (como na rede)
          if (alvo.colecao) {
            lidosColecoes.set(alvo.colecao, versaoCol(alvo.colecao));
            return alvo.get();
          }
          lidosDocs.set(alvo.path, versao(alvo.path));
          return alvo.get();
        },
        create: (ref, d) => escritas.push(['create', ref.path, d]),
        set: (ref, d) => escritas.push(['set', ref.path, d]),
        update: (ref, d) => escritas.push(['update', ref.path, d]),
        delete: ref => escritas.push(['delete', ref.path]),
      };
      const resultado = await fn(t);

      // Confirmação: se algo lido mudou entretanto, repete.
      const conflito =
        [...lidosDocs].some(([c, v]) => versao(c) !== v) ||
        [...lidosColecoes].some(([c, v]) => versaoCol(c) !== v);
      if (conflito) {
        estatisticas.repeticoes += 1;
        continue;
      }
      // Atómico: valida tudo antes de escrever (um `create` repetido não deixa meia transacção).
      const novos = new Set();
      escritas.forEach(([op, c]) => {
        if (op === 'create' && (docs.has(c) || novos.has(c))) throw new ErroFirestore(6, `ALREADY_EXISTS: ${c}`);
        if (op === 'update' && !docs.has(c) && !novos.has(c)) throw new ErroFirestore(5, `NOT_FOUND: ${c}`);
        if (op === 'create' || op === 'set') novos.add(c);
      });
      escritas.forEach(([op, c, d]) => escreverAgora(op, c, d));
      return resultado;
    }
    throw new ErroFirestore(10, 'ABORTED: demasiados conflitos');
  }

  /** Lote atómico (como `db.batch()`): valida tudo antes de escrever. */
  function batch() {
    const escritas = [];
    const lote = {
      set: (ref, d) => (escritas.push(['set', ref.path, d]), lote),
      create: (ref, d) => (escritas.push(['create', ref.path, d]), lote),
      update: (ref, d) => (escritas.push(['update', ref.path, d]), lote),
      delete: ref => (escritas.push(['delete', ref.path]), lote),
      commit: async () => {
        if (escritas.length > 500) throw new ErroFirestore(3, 'INVALID_ARGUMENT: um lote tem no máximo 500 escritas');
        const novos = new Set();
        escritas.forEach(([op, c]) => {
          if (op === 'create' && (docs.has(c) || novos.has(c))) throw new ErroFirestore(6, `ALREADY_EXISTS: ${c}`);
          if (op === 'update' && !docs.has(c) && !novos.has(c)) throw new ErroFirestore(5, `NOT_FOUND: ${c}`);
          if (op === 'create' || op === 'set') novos.add(c);
        });
        escritas.forEach(([op, c, d]) => escreverAgora(op, c, d));
        return escritas.length;
      },
    };
    return lote;
  }

  async function recursiveDelete(ref) {
    const prefixo = `${ref.path}/`;
    [...docs.keys()].filter(c => c === ref.path || c.startsWith(prefixo)).forEach(c => escreverAgora('delete', c));
  }

  return {
    docs,
    estatisticas,
    relogio,
    doc: referencia,
    collection: c => consulta(c),
    collectionGroup: nome => consulta(`grupo:${nome}`),
    getAll: async (...refs) => refs.map(r => snapshot(r.path)),
    batch,
    recursiveDelete,
    runTransaction,
    // atalhos de teste
    escrever: (caminho, dados) => escreverAgora('set', caminho, dados),
    ler: caminho => (docs.has(caminho) ? clone(docs.get(caminho)) : undefined),
    listar: colecao => [...docs.entries()].filter(([c]) => pai(c) === colecao).map(([c, d]) => ({ id: idDe(c), ...clone(d) })),
  };
}

module.exports = { criarBd, ErroFirestore };
