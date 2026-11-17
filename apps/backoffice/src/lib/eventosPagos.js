import { paraData } from './formatos.js';

/**
 * Eventos pagos (Fase 13) no back-office: funções PURAS (testam-se sem browser). Quem decide é sempre a Function
 * (functions/eventospagos/): aqui só se prepara o que se mostra e se confere o que se digita antes de a chamar.
 *
 * Modelo comercial (decidido na Fase 13, tudo configurável): a plataforma cobra tudo e fica com uma COMISSÃO (omissão 10 %,
 * global, com excepção por organizador); só organizadores APROVADOS criam eventos pagos; o REPASSE faz-se 3 dias depois do fim do
 * evento por transferência manual, bloqueado enquanto houver reembolsos por decidir; evento cancelado = reembolso total, sem repasse.
 */
export const COMISSAO_OMISSAO = 10;
export const COMISSAO_MAX = 50;

const ms = v => paraData(v)?.getTime() ?? null;
const tiraAcentos = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ------------------------------------------------------------------------------ eventos
export const eventoPago = e => Number(e?.preco) > 0;

/** Evento cancelado com dinheiro a devolver que o sistema ainda não tratou (o trigger/varredura repete até conseguir). */
export const cancelamentoPorTratar = e => e?.estado === 'CANCELADO' && e?.reembolsosPorTratar === true;

export const ROTULO_BLOQUEIO = {
  PAGAMENTO_POR_DECIDIR: 'há pagamentos por decidir (transferência em validação)',
  REEMBOLSO_POR_DECIDIR: 'há reembolsos por decidir',
  PAGAMENTO_A_REVER: 'há pagamentos a rever',
};

/** Texto do que bloqueia o repasse de um evento (vazio = nada). */
export const textoBloqueios = e => (e?.repasseBloqueadoPor ?? []).map(b => ROTULO_BLOQUEIO[b] ?? b).join('; ');

/**
 * Resumo dos pagamentos de UM evento (a lista vem de `pagamentos` com origem.id = evento): quantos por estado, o que se recebeu
 * e o estado dos reembolsos. O dinheiro certo é o do repasse (calculado no servidor); isto serve para a equipa se orientar.
 */
export function resumirPagamentosDoEvento(pagamentos) {
  const r = { total: 0, pagos: 0, porPagar: 0, expirados: 0, outros: 0, recebido: 0, reembolsosPedidos: 0, reembolsosConcluidos: 0, valorPorDevolver: 0, valorDevolvido: 0, aRever: 0 };
  for (const p of pagamentos ?? []) {
    if (p.origem?.tipo && p.origem.tipo !== 'EVENTO') continue;
    r.total += 1;
    if (p.estado === 'PAGO') {
      r.pagos += 1;
      if (p.reembolso?.estado === 'CONCLUIDO') { r.reembolsosConcluidos += 1; r.valorDevolvido += Number(p.valor) || 0; } else {
        r.recebido += Number(p.valor) || 0;
        if (p.reembolso?.estado === 'SOLICITADO') { r.reembolsosPedidos += 1; r.valorPorDevolver += Number(p.valor) || 0; }
      }
      if (p.requerRevisao === true) r.aRever += 1;
    } else if (p.estado === 'PENDENTE') r.porPagar += 1;
    else if (p.estado === 'EXPIRADO') r.expirados += 1;
    else r.outros += 1;
  }
  return r;
}

/** Pode a equipa concluir os reembolsos em lote deste evento? (há pedidos por concluir) */
export const podeConcluirReembolsosEmLote = resumo => (resumo?.reembolsosPedidos ?? 0) > 0;

// ------------------------------------------------------------------------------ repasses
export const podeLiquidar = r => r?.estado === 'POR_LIQUIDAR' && r?.requerRevisao !== true;
export const podeRecalcular = r => r?.estado === 'POR_LIQUIDAR';
export const precisaRevisao = r => r?.estado === 'POR_LIQUIDAR' && (r?.requerRevisao === true || r?.conferido === false);

export const ROTULO_REVISAO = { REEMBOLSO_POSTERIOR: 'Houve um reembolso depois de o repasse ser calculado: recalcula antes de pagar.' };

/** Filtra por estado ('' = todos; 'A_REVER' = por liquidar mas a precisar de revisão) e por texto (evento, organizador). */
export function filtrarRepasses(lista, { estado = '', termo = '' } = {}) {
  const t = tiraAcentos(termo).trim();
  return (lista ?? []).filter(r => {
    if (estado === 'A_REVER' ? !precisaRevisao(r) : estado && r.estado !== estado) return false;
    return !t || [r.eventoTitulo, r.organizadorNome, r.eventoId, r.organizadorId].some(c => tiraAcentos(c).includes(t));
  });
}

export function resumirRepasses(lista) {
  const r = { porLiquidar: 0, valorPorLiquidar: 0, aRever: 0, liquidados: 0, valorLiquidado: 0, comissaoTotal: 0 };
  for (const x of lista ?? []) {
    const liquido = Number(x.liquido) || 0;
    r.comissaoTotal += Number(x.comissao) || 0;
    if (x.estado === 'LIQUIDADO') { r.liquidados += 1; r.valorLiquidado += liquido; } else {
      r.porLiquidar += 1;
      r.valorPorLiquidar += liquido;
      if (precisaRevisao(x)) r.aRever += 1;
    }
  }
  return r;
}

// ------------------------------------------------------------------------------ organizadores e condições
export const normalizarIban = v => String(v ?? '').replace(/\s+/g, '').toUpperCase();
/** Angola: «AO» + 23 dígitos (25 caracteres). */
export const ibanValido = v => /^AO\d{23}$/.test(normalizarIban(v));
export const ibanMascarado = v => {
  const i = normalizarIban(v);
  return i.length >= 8 ? `${i.slice(0, 4)} •••• ${i.slice(-4)}` : '—';
};
/** «AO06 0000 0000 0000 0000 0000 0» (grupos de 4) para ler e copiar. */
export const ibanEmGrupos = v => normalizarIban(v).replace(/(.{4})/g, '$1 ').trim();

/** Comissão escrita pelo utilizador: '' = nenhuma (null); número entre 0 e 50 com até 2 casas. `NaN` se for inválido. */
export function lerComissao(texto) {
  const t = String(texto ?? '').trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= COMISSAO_MAX && Math.round(n * 100) === n * 100 ? n : Number.NaN;
}

/** Erros do formulário «Aprovar organizador» (mapa campo -> mensagem; vazio = pode enviar). */
export function validarOrganizador({ uid, activo = true, banco, titular, iban, comissao }) {
  const e = {};
  if (!String(uid ?? '').trim()) e.uid = 'Escolhe o utilizador.';
  if (Number.isNaN(lerComissao(comissao))) e.comissao = `Entre 0 e ${COMISSAO_MAX} (até 2 casas) ou deixa vazio para usar a comissão geral.`;
  if (activo) {
    if (!String(banco ?? '').trim()) e.banco = 'Indica o banco.';
    if (!String(titular ?? '').trim()) e.titular = 'Indica o titular da conta.';
    if (!ibanValido(iban)) e.iban = 'IBAN inválido: em Angola tem 25 caracteres (AO + 23 dígitos).';
  }
  return e;
}

/** O que a Function recebe (comissão vazia = null = usa a geral). */
export const organizadorParaDados = f => ({
  uid: String(f.uid).trim(), activo: f.activo !== false, comissaoPct: lerComissao(f.comissao),
  banco: String(f.banco ?? '').trim(), titular: String(f.titular ?? '').trim(), iban: normalizarIban(f.iban),
});

/** Organizador (documento) -> formulário. */
export const organizadorParaForm = o => ({
  uid: o.uid ?? o.id, activo: o.activo === true, banco: o.banco ?? '', titular: o.titular ?? '', iban: ibanEmGrupos(o.iban),
  comissao: o.comissaoPct == null ? '' : String(o.comissaoPct),
});

/** Simula a divisão de um pagamento (para a equipa ver o efeito da taxa): { comissao, liquido } em Kz inteiros. */
export function simularComissao(valor, pct) {
  const v = Number(valor) || 0;
  const taxa = Number.isFinite(pct) ? pct : COMISSAO_OMISSAO;
  const comissao = Math.round(v * taxa / 100);
  return { comissao, liquido: v - comissao };
}

export const idadeDias = (v, agora = Date.now()) => (ms(v) == null ? null : Math.floor((agora - ms(v)) / 86400e3));
