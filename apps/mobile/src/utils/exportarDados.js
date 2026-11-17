import { Share } from 'react-native';
import { listarActividades } from '../services/firebase/actividades';
import { preferenciasDe } from '../services/firebase/perfil';

const MAX_PAGINAS = 25; // 25 x 20 = 500 actividades; mais do que isso seria um ficheiro enorme para partilhar como texto
const CAMPOS_PRIVADOS = new Set(['pushToken', 'fcmToken', 'senha', 'password']);

const limpar = valor => {
  if (valor == null || typeof valor !== 'object') return valor;
  if (Array.isArray(valor)) return valor.map(limpar);
  const saida = {};
  Object.keys(valor).forEach(k => { if (!CAMPOS_PRIVADOS.has(k)) saida[k] = limpar(valor[k]); });
  return saida;
};

/**
 * Reúne os dados da PRÓPRIA pessoa (direito de portabilidade): perfil, preferências e actividades (sem o percurso
 * ponto a ponto). Só lê o que as regras já deixam a pessoa ler; nunca inclui tokens nem palavras passe.
 * @returns {Promise<{ json: string, totalActividades: number, truncado: boolean }>}
 */
export async function reunirDadosDaConta(utilizador) {
  const actividades = [];
  let depoisDe = null;
  let truncado = false;
  for (let i = 0; i < MAX_PAGINAS; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const pagina = await listarActividades({ uid: utilizador.id, depoisDe, limite: 20 });
    actividades.push(...pagina.itens);
    if (pagina.fim || !pagina.ultimo) break;
    depoisDe = pagina.ultimo;
    if (i === MAX_PAGINAS - 1) truncado = true;
  }
  const pacote = {
    exportadoEm: new Date().toISOString(),
    formato: 'deeko-exportacao-v1',
    perfil: limpar(utilizador),
    preferencias: preferenciasDe(utilizador),
    actividades: limpar(actividades).map(({ pontosPercurso, percurso, ...resto }) => resto),
    aviso: truncado ? 'Só estão incluídas as 500 actividades mais recentes.' : undefined,
  };
  return { json: JSON.stringify(pacote, null, 2), totalActividades: actividades.length, truncado };
}

/** Abre a folha de partilha do sistema (guardar em Ficheiros, enviar por email...). */
export async function partilharDadosDaConta(utilizador) {
  const { json, totalActividades, truncado } = await reunirDadosDaConta(utilizador);
  await Share.share({ title: 'Os meus dados do Deeko', message: json });
  return { totalActividades, truncado };
}

export default { reunirDadosDaConta, partilharDadosDaConta };
