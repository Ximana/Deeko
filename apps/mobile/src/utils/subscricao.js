import { METODOS_PAGAMENTO } from '../config/subscricao';

/**
 * Funções puras da subscrição (formatação, validação, estados). Não importam
 * nada de React Native, por isso são fáceis de testar (ver
 * __tests__/subscricao.test.js).
 */

const DIA_MS = 24 * 60 * 60 * 1000;

// ---------- Estados ----------

// Os cinco estados do servidor (functions/pagamentos/modelo.js). `EM_ANALISE` NÃO é um estado do servidor: é «PENDENTE com
// o comprovativo da transferência por decidir» (ver `emAnalise`/`estadoEfectivo`).
export const ESTADOS_PAGAMENTO = {
  PENDENTE: { rotulo: 'Por pagar', tom: 'neutral' },
  EM_ANALISE: { rotulo: 'Em validação', tom: 'neutral' },
  PAGO: { rotulo: 'Pago', tom: 'primary' },
  RECUSADO: { rotulo: 'Recusado', tom: 'error' },
  EXPIRADO: { rotulo: 'Expirado', tom: 'error' },
  CANCELADO: { rotulo: 'Cancelado', tom: 'neutral' },
};

const ESTADOS_FINAIS = ['PAGO', 'RECUSADO', 'EXPIRADO', 'CANCELADO'];

export const estadoFinal = estado => ESTADOS_FINAIS.includes(estado);
export const rotuloEstado = estado => ESTADOS_PAGAMENTO[estado]?.rotulo ?? 'Desconhecido';
export const tomEstado = estado => ESTADOS_PAGAMENTO[estado]?.tom ?? 'neutral';
// «Transferência bancária» já não se oferece, mas pagamentos antigos continuam no histórico com o nome certo.
const ROTULOS_ANTIGOS = { TRANSFERENCIA: 'Transferência bancária' };
export const rotuloMetodo = metodo => METODOS_PAGAMENTO.find(m => m.id === metodo)?.titulo ?? ROTULOS_ANTIGOS[metodo] ?? metodo;

/** Transferência com o comprovativo já enviado e à espera da decisão da equipa. */
export const emAnalise = pagamento => pagamento?.estado === 'PENDENTE' && pagamento?.comprovativo?.estado === 'EM_ANALISE';

/** Pagamento ainda por concluir (e que não passou do prazo). */
export function pagamentoEmCurso(pagamento, agora = Date.now()) {
  if (!pagamento || estadoFinal(pagamento.estado)) return false;
  // Em validação (transferência já enviada) não expira: depende de nós.
  if (emAnalise(pagamento)) return true;
  return !pagamento.expiraEm || new Date(pagamento.expiraEm).getTime() > agora;
}

/** Estado a mostrar: «Em validação» (comprovativo por decidir) e um «Por pagar» que já passou do prazo aparece como expirado. */
export function estadoEfectivo(pagamento, agora = Date.now()) {
  if (emAnalise(pagamento)) return 'EM_ANALISE';
  if (pagamento?.estado === 'PENDENTE' && !pagamentoEmCurso(pagamento, agora)) return 'EXPIRADO';
  return pagamento?.estado;
}

// ---------- Reembolsos (política: pedido até 7 dias depois de pagar; a equipa devolve o dinheiro à mão) ----------

export const REEMBOLSO_JANELA_DIAS = 7;

/** Se o utilizador ainda pode pedir reembolso. O servidor volta a conferir (functions/pagamentos/modelo.js). */
export function podePedirReembolso(pagamento, agora = Date.now()) {
  if (pagamento?.estado !== 'PAGO' || pagamento.reembolso || !pagamento.pagoEm) return false;
  // Eventos pagos (Fase 13): além dos 7 dias, só até 24 h antes do início (functions/eventospagos/origem.js).
  if (pagamento.origem === 'EVENTO' && pagamento.eventoInicioMs != null && agora > pagamento.eventoInicioMs - EVENTO_REEMBOLSO_ANTES_MS) return false;
  return agora - new Date(pagamento.pagoEm).getTime() <= REEMBOLSO_JANELA_DIAS * DIA_MS;
}

export const EVENTO_REEMBOLSO_ANTES_MS = 24 * 60 * 60 * 1000;

export const ESTADOS_REEMBOLSO = {
  SOLICITADO: 'Pedido de reembolso em análise',
  CONCLUIDO: 'Reembolsado',
  REJEITADO: 'Pedido de reembolso recusado',
};

// ---------- Subscrição ----------

export function diasRestantes(fim, agora = Date.now()) {
  if (!fim) return 0;
  const restante = new Date(fim).getTime() - agora;
  return restante > 0 ? Math.ceil(restante / DIA_MS) : 0;
}

/**
 * Estado a mostrar AGORA: 'ACTIVA' | 'EXPIRADA' | 'CANCELADA' | null (nunca subscreveu). Decide pela DATA, não só pelo estado gravado:
 * uma ACTIVA que já passou do `fim` é EXPIRADA (o job do servidor grava-o até 15 min depois; a app não espera por ele).
 * Espelha functions/subscricao/modelo.js (`estadoEfectivo`).
 */
export function estadoDaSubscricao(subscricao, agora = Date.now()) {
  if (!subscricao?.fim) return null;
  if (subscricao.estado === 'CANCELADA') return 'CANCELADA';
  if (subscricao.estado === 'EXPIRADA') return 'EXPIRADA';
  return new Date(subscricao.fim).getTime() > agora ? 'ACTIVA' : 'EXPIRADA';
}

/** Milissegundos até a subscrição activa acabar (para re-avaliar na hora certa); null se não estiver activa. */
export function msAteAoFim(subscricao, agora = Date.now()) {
  if (estadoDaSubscricao(subscricao, agora) !== 'ACTIVA') return null;
  return Math.max(0, new Date(subscricao.fim).getTime() - agora);
}

export function subscricaoEstaActiva(subscricao, agora = Date.now()) {
  if (!subscricao?.fim) return false;
  if (subscricao.estado && subscricao.estado !== 'ACTIVA') return false;
  return new Date(subscricao.fim).getTime() > agora;
}

export function adicionarDias(dataIso, dias) {
  return new Date(new Date(dataIso).getTime() + dias * DIA_MS).toISOString();
}

// ---------- Planos ----------

export function normalizarPlano(bruto) {
  const preco = Number(bruto?.preco ?? bruto?.valor);
  const duracaoDias = Number(bruto?.duracaoDias ?? bruto?.dias);
  if (!bruto?.id || !Number.isFinite(preco) || !Number.isFinite(duracaoDias) || duracaoDias <= 0) return null;
  const plano = { id: String(bruto.id), nome: bruto.nome ?? String(bruto.id), preco, duracaoDias };
  // Personalização do back-office: só se vier preenchida (planos sem ela ficam exactamente como antes).
  if (typeof bruto.descricao === 'string' && bruto.descricao) plano.descricao = bruto.descricao;
  if (typeof bruto.etiqueta === 'string' && bruto.etiqueta) plano.etiqueta = bruto.etiqueta;
  if (Number(bruto.precoOriginal) > preco) plano.precoOriginal = Number(bruto.precoOriginal);
  if (Array.isArray(bruto.beneficios) && bruto.beneficios.length) plano.beneficios = bruto.beneficios.filter(b => typeof b === 'string' && b).slice(0, 8);
  return plano;
}

export const precoMensal = plano => plano.preco / (plano.duracaoDias / 30);

/** % de poupança face ao plano mais curto (a base de comparação). 0 se não houver. */
export function poupancaPercentual(plano, planos) {
  const base = [...planos].sort((a, b) => a.duracaoDias - b.duracaoDias)[0];
  if (!base || base.id === plano.id) return 0;
  const poupanca = 1 - precoMensal(plano) / precoMensal(base);
  return poupanca > 0.01 ? Math.round(poupanca * 100) : 0;
}

export function duracaoTexto(dias) {
  if (dias === 30) return '1 mês';
  if (dias === 90) return '3 meses';
  if (dias === 180) return '6 meses';
  if (dias === 365) return '12 meses';
  return `${dias} dias`;
}

// ---------- Formatação ----------

export function formatarKz(valor) {
  const inteiro = String(Math.round(Number(valor) || 0));
  return `${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0')}\u00A0Kz`;
}

const dois = n => String(n).padStart(2, '0');

export function formatarData(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatarDataHora(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${formatarData(iso)} às ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export function formatarContagem(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${dois(Math.floor(total / 60))}:${dois(total % 60)}`;
}

/** Agrupa a referência de 3 em 3 dígitos (como se lê num ATM). */
export function formatarReferencia(referencia) {
  return String(referencia ?? '').replace(/\D/g, '').replace(/(\d{3})(?=\d)/g, '$1 ');
}

// ---------- Telefone (Multicaixa Express) ----------

/** Devolve só os 9 dígitos nacionais (aceita +244 / 00244 / espaços). */
export function normalizarTelefone(texto) {
  let digitos = String(texto ?? '').replace(/\D/g, '');
  if (digitos.startsWith('00244')) digitos = digitos.slice(5);
  else if (digitos.startsWith('244') && digitos.length > 9) digitos = digitos.slice(3);
  return digitos;
}

/** Móvel angolano: 9 dígitos a começar por 9. */
export const telefoneValido = texto => /^9\d{8}$/.test(normalizarTelefone(texto));

export function formatarTelefone(texto) {
  const d = normalizarTelefone(texto);
  return d.replace(/^(\d{3})(\d{0,3})(\d{0,3}).*$/, (_, a, b, c) => [a, b, c].filter(Boolean).join(' '));
}

// ---------- Respostas da API ----------

/** A API devolve `{ dados }` (ou o objecto directo) - tira o envelope. */
export const extrairDados = resposta => resposta?.data?.dados ?? resposta?.data ?? null;

export function normalizarPagamento(bruto) {
  if (!bruto?.id) return null;
  return {
    id: String(bruto.id),
    origem: bruto.origem ?? 'SUBSCRICAO',
    origemId: bruto.origemId ?? bruto.planoId ?? null,
    origemAplicada: typeof bruto.origemAplicada === 'boolean' ? bruto.origemAplicada : null,
    eventoInicioMs: Number.isFinite(bruto.eventoInicioMs) ? bruto.eventoInicioMs : null, // eventos pagos: início do evento
    planoId: bruto.planoId ?? bruto.plano?.id ?? null,
    planoNome: bruto.planoNome ?? bruto.plano?.nome ?? 'Subscrição',
    titulo: bruto.titulo ?? null,
    valor: Number(bruto.valor) || 0,
    moeda: bruto.moeda ?? 'AOA',
    metodo: bruto.metodo,
    estado: bruto.estado ?? 'PENDENTE',
    motivo: bruto.motivo ?? null,
    criadoEm: bruto.criadoEm ?? null,
    expiraEm: bruto.expiraEm ?? null,
    pagoEm: bruto.pagoEm ?? null,
    tardio: !!bruto.tardio,
    simulado: !!bruto.simulado,
    telefone: bruto.telefone ?? null,
    referencia: bruto.referencia ?? null, // { entidade, numero, valor, validoAte }
    transferencia: bruto.transferencia ?? null, // { banco, titular, iban, descricao, valor }
    comprovativo: bruto.comprovativo ?? null, // { estado: EM_ANALISE|APROVADO|REJEITADO, motivo, tentativas, enviadoEm, numeroOperacao }
    reembolso: bruto.reembolso ?? null, // { estado: SOLICITADO|CONCLUIDO|REJEITADO, motivo, motivoDecisao, pedidoEm }
  };
}

export function normalizarSubscricao(bruta) {
  if (!bruta?.fim) return null;
  return {
    id: bruta.id ?? null,
    planoId: bruta.planoId ?? null,
    planoNome: bruta.planoNome ?? 'Subscrição',
    estado: ['ACTIVA', 'EXPIRADA', 'CANCELADA'].includes(bruta.estado) ? bruta.estado : 'ACTIVA',
    inicio: bruta.inicio ?? null,
    fim: bruta.fim,
    motivoFim: bruta.motivoFim ?? null, // REEMBOLSO | EQUIPA (só se CANCELADA)
  };
}

export function mensagemErro(erro, omissao = 'Algo correu mal. Tenta novamente.') {
  // 'app/servidor': a Function já explicou o motivo em português (ex.: «Este plano já não está disponível.»).
  if (erro?.code === 'app/servidor' && typeof erro.message === 'string' && erro.message) return erro.message;
  if (['functions/unavailable', 'firestore/unavailable', 'storage/retry-limit-exceeded', 'storage/unknown'].includes(erro?.code)) {
    return 'Sem ligação ao servidor. Verifica a internet e tenta novamente.';
  }
  const dados = erro?.response?.data;
  const daApi = dados?.mensagem ?? dados?.message ?? dados?.erro;
  if (daApi && typeof daApi === 'string') return daApi;
  // Axios sem `response` = não chegou ao servidor.
  if (erro?.isAxiosError && !erro.response) return 'Sem ligação ao servidor. Verifica a internet e tenta novamente.';
  return omissao;
}
