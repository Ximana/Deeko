import { collection, getDocs, limit, orderBy, query, Timestamp, where } from '@react-native-firebase/firestore';
import { bd } from './inicializacao';
import { comLimite } from './limite';
import { estatisticasDaSemana, inicioDaSemana } from '../../utils/resumoSemanal';

/**
 * Resumo semanal com DADOS DO SERVIDOR (Fase 6) - só leitura:
 *   actividades (validadas pelo servidor) da semana + movimentos do livro de pontos da semana.
 * A semana é a de Angola (segunda 00:00 -> agora). Os índices são os de firestore.indexes.json
 * (utilizadorId + eliminada + inicio) e o automático de `ocorreuEm`.
 */
const LIMITE_MS = 12000;
const MAX_ACTIVIDADES = 100;
const MAX_MOVIMENTOS = 300;

export async function lerResumoSemana(uid, agoraMs = Date.now()) {
  const desde = Timestamp.fromMillis(inicioDaSemana(agoraMs));
  const [actividades, movimentos] = await Promise.all([
    comLimite(getDocs(query(
      collection(bd(), 'actividades'),
      where('utilizadorId', '==', uid),
      where('eliminada', '==', false),
      where('inicio', '>=', desde),
      orderBy('inicio', 'desc'),
      limit(MAX_ACTIVIDADES),
    )), LIMITE_MS),
    comLimite(getDocs(query(
      collection(bd(), 'utilizadores', uid, 'transaccoes'),
      where('ocorreuEm', '>=', desde),
      limit(MAX_MOVIMENTOS),
    )), LIMITE_MS),
  ]);
  return estatisticasDaSemana({
    actividades: actividades.docs.map(s => s.data()),
    movimentos: movimentos.docs.map(s => s.data()),
  });
}
