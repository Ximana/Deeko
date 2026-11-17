import AsyncStorage from '@react-native-async-storage/async-storage';
import { membrosClubePorId } from './dadosSimulados';

const CHAVE = '@deeko/clubesMembro';
const CHAVE_CRIADOS = '@deeko/matangasCriadas';
const CHAVE_KAMONES = '@deeko/matangasKamones';
const MAX_MATANGAS_CRIADAS = 50;

/** Nome do tipo de actividade como aparece na app. */
export const ROTULO_TIPO = { CORRIDA: 'Kibidi', CICLISMO: 'Pedalada', CAMINHADA: 'Matutinar' };
export const rotuloKamones = n => `${n} ${n === 1 ? 'kamone' : 'kamones'}`;

/**
 * "Matanga" (clubes de treino em grupo). Quem lá está chama-se KAMONE - nunca
 * "membro" (ex.: "450 kamones"). Por baixo, o campo de dados continua a
 * chamar-se `membros` (é o contador de kamones) para não mexer na API/dados
 * de exemplo; só o que o utilizador vê é que diz "kamones".
 *
 * Guardado à parte da lista de exemplo em dadosSimulados.js, que é só o
 * ponto de partida da demonstração:
 *   1) adesão (`aMembro`) - só se guardam DESVIOS ao valor de origem;
 *   2) Matangas CRIADAS pelo utilizador;
 *   3) Kamones ADICIONADOS/convidados a cada Matanga.
 *
 * TODO API: `POST /matangas` (criar), `POST/DELETE /matangas/:id/kamones`
 * (adicionar/remover) e `POST /matangas/:id/convites` (convite por link), com
 * o `GET /matangas` a devolver já `aMembro`, `membros` e kamones correctos.
 */

async function ler(chave, vazio) {
  try {
    const guardado = await AsyncStorage.getItem(chave);
    return guardado ? JSON.parse(guardado) : vazio;
  } catch {
    return vazio;
  }
}

const obterDesvios = () => ler(CHAVE, {});
const obterCriadas = () => ler(CHAVE_CRIADOS, []);
const obterKamonesPorMatanga = () => ler(CHAVE_KAMONES, {});

/**
 * Lista completa de Matangas (as do utilizador primeiro, depois as de exemplo)
 * com o estado de adesão e o contador de kamones já certos.
 */
export async function obterClubesComEstado(clubesBase) {
  const [desvios, criadas, kamones] = await Promise.all([obterDesvios(), obterCriadas(), obterKamonesPorMatanga()]);
  return [...criadas, ...clubesBase].map(clube => {
    const aMembro = clube.id in desvios ? desvios[clube.id] : clube.aMembro;
    // Entrar/sair mexe no contador relativamente ao valor de origem.
    const ajusteAdesao = aMembro === clube.aMembro ? 0 : aMembro ? 1 : -1;
    const adicionados = (kamones[clube.id] ?? []).length;
    return { ...clube, aMembro, membros: Math.max(0, clube.membros + ajusteAdesao + adicionados) };
  });
}

export async function definirMembroClube(id, aMembro, valorOrigem) {
  const desvios = await obterDesvios();
  const actualizados = { ...desvios };
  if (aMembro === valorOrigem) {
    // Voltou ao estado original - não vale a pena continuar a guardar.
    delete actualizados[id];
  } else {
    actualizados[id] = aMembro;
  }
  await AsyncStorage.setItem(CHAVE, JSON.stringify(actualizados));
}

/** Código curto e estável para convidar por link/mensagem (ex.: MAT-7QK2XD). */
export function codigoConvite(id) {
  let h = 7;
  for (let i = 0; i < id.length; i += 1) h = (h * 33 + id.charCodeAt(i)) >>> 0;
  return `MAT-${h.toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
}

/**
 * Cria uma Matanga. O criador fica logo como primeiro kamone (membros: 1).
 * `criador`: { id, nome, avatarUrl } - aparece na lista de kamones.
 */
export async function criarClube({ nome, tipo, descricao, local, privada, capaUri, criador }) {
  const actuais = await obterCriadas();
  const novo = {
    id: `matanga-local-${Date.now()}`,
    nome: nome.trim(),
    tipo,
    descricao: descricao?.trim() || '',
    local: local?.trim() || '',
    privada: !!privada,
    capaUri: capaUri ?? null,
    membros: 1,
    aMembro: true,
    criadoPeloUtilizador: true,
    criador: criador ?? null,
  };
  await AsyncStorage.setItem(CHAVE_CRIADOS, JSON.stringify([novo, ...actuais].slice(0, MAX_MATANGAS_CRIADAS)));
  return novo;
}

/** Kamones acrescentados pelo utilizador a uma Matanga: [{ id, nome, avatarUrl }]. */
export async function obterKamonesAdicionados(id) {
  const todos = await obterKamonesPorMatanga();
  return todos[id] ?? [];
}

export async function adicionarKamone(id, pessoa) {
  const todos = await obterKamonesPorMatanga();
  const actuais = todos[id] ?? [];
  if (actuais.some(p => p.id === pessoa.id)) return actuais;
  const novos = [...actuais, { id: pessoa.id, nome: pessoa.nome, avatarUrl: pessoa.avatarUrl ?? null }];
  await AsyncStorage.setItem(CHAVE_KAMONES, JSON.stringify({ ...todos, [id]: novos }));
  return novos;
}

export async function removerKamone(id, pessoaId) {
  const todos = await obterKamonesPorMatanga();
  const novos = (todos[id] ?? []).filter(p => p.id !== pessoaId);
  await AsyncStorage.setItem(CHAVE_KAMONES, JSON.stringify({ ...todos, [id]: novos }));
  return novos;
}

/**
 * Todos os kamones conhecidos de uma Matanga: o criador (se for dela), os de
 * exemplo e os adicionados - sem repetidos, os mais recentes no fim.
 */
export async function obterKamones(clube) {
  const adicionados = await obterKamonesAdicionados(clube.id);
  const base = clube.criador ? [clube.criador] : membrosClubePorId[clube.id] ?? [];
  const vistos = new Set();
  return [...base, ...adicionados].filter(p => p && !vistos.has(p.id) && vistos.add(p.id));
}

export default {
  obterClubesComEstado,
  definirMembroClube,
  criarClube,
  codigoConvite,
  obterKamones,
  obterKamonesAdicionados,
  adicionarKamone,
  removerKamone,
};
