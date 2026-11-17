import AsyncStorage from '@react-native-async-storage/async-storage';
import { DADOS_DEMO } from '../config/subscricao';

const CHAVE = '@deeko/eventosPagamentos';

// Prazos da referência de pagamento da inscrição.
const VALIDADE_REFERENCIA_MS = 48 * 60 * 60 * 1000;
// SÓ DEMO: a referência é dada como paga passado este tempo. Com a API,
// o estado passa a PAGO quando o Multicaixa notificar o pagamento.
const DEMO_CONFIRMA_MS = 30 * 1000;

/**
 * Pagamento da inscrição num evento, por referência Multicaixa. A inscrição só
 * fica CONFIRMADA depois de paga; até lá está PENDENTE.
 *
 * Estados do pagamento: PENDENTE → PAGO | EXPIRADO.
 * Estados da inscrição (ver `estadoInscricao`): NAO_INSCRITO | PENDENTE |
 * CONFIRMADA | EXPIRADA.
 *
 * TODO API: `POST /eventos/:id/inscricoes` devolve a referência real
 * (entidade, número, montante, validade) e `GET` o estado. A entidade real
 * nunca fica na app (ver config/subscricao.js → DADOS_DEMO).
 */

async function lerTudo() {
  try {
    const texto = await AsyncStorage.getItem(CHAVE);
    return texto ? JSON.parse(texto) : {};
  } catch {
    return {};
  }
}

const gravar = tudo => AsyncStorage.setItem(CHAVE, JSON.stringify(tudo)).catch(() => {});
const digitos = n => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');

/** Avança o pagamento conforme o tempo (demo). Devolve o pagamento actualizado. */
function avancar(pagamento, agora = Date.now()) {
  if (!pagamento || pagamento.estado !== 'PENDENTE') return pagamento;
  if (agora - new Date(pagamento.criadoEm).getTime() >= DEMO_CONFIRMA_MS) {
    return { ...pagamento, estado: 'PAGO', pagoEm: new Date(agora).toISOString() };
  }
  if (agora > new Date(pagamento.expiraEm).getTime()) return { ...pagamento, estado: 'EXPIRADO' };
  return pagamento;
}

/** Pagamento do evento (já com o estado em dia), ou null se não houver. */
export async function obterPagamentoEvento(eventoId) {
  const tudo = await lerTudo();
  const actual = tudo[eventoId];
  if (!actual) return null;
  const novo = avancar(actual);
  if (novo !== actual) await gravar({ ...tudo, [eventoId]: novo });
  return novo;
}

/** Cria (ou substitui) a referência de pagamento da inscrição num evento pago. */
export async function criarPagamentoEvento(evento) {
  const agora = Date.now();
  const pagamento = {
    eventoId: evento.id,
    estado: 'PENDENTE',
    valor: evento.preco,
    criadoEm: new Date(agora).toISOString(),
    expiraEm: new Date(agora + VALIDADE_REFERENCIA_MS).toISOString(),
    referencia: { entidade: DADOS_DEMO.entidade, numero: digitos(9) },
    simulado: true,
  };
  const tudo = await lerTudo();
  await gravar({ ...tudo, [evento.id]: pagamento });
  return pagamento;
}

export async function removerPagamentoEvento(eventoId) {
  const { [eventoId]: _removido, ...resto } = await lerTudo();
  await gravar(resto);
}

/**
 * Estado da inscrição do utilizador num evento.
 * Quem já vinha inscrito de origem (sem pagamento registado) e eventos
 * gratuitos contam como CONFIRMADA.
 */
export function estadoInscricao(evento, pagamento) {
  if (!evento?.inscrito) return 'NAO_INSCRITO';
  if (!(evento.preco > 0) || !pagamento) return 'CONFIRMADA';
  if (pagamento.estado === 'PAGO') return 'CONFIRMADA';
  if (pagamento.estado === 'EXPIRADO') return 'EXPIRADA';
  return 'PENDENTE';
}

export default { obterPagamentoEvento, criarPagamentoEvento, removerPagamentoEvento, estadoInscricao };
