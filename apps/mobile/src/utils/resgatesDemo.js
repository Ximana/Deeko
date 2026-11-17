import { ESTADO_RESGATE, converterResgate, novoPedidoId } from '../services/firebase/fezada';
import { marca } from '../theme/marca.gerada';

/**
 * Resgates da SESSÃO DEMO: guardados só em memória (nada toca no Firebase) e com as mesmas regras de produto
 * que o servidor (saldo, stock, limite de 3 por dia), para o fluxo poder ser mostrado de ponta a ponta.
 * Os pontos da conta demo são fixos: o saldo mostrado desconta o que se resgatou nesta sessão (`pontosGastosDemo`).
 */
const DIA_MS = 86400000;
const MAX_POR_DIA = 3;
let resgates = [];
const ouvintes = new Set();
const avisar = () => ouvintes.forEach(f => f());

export const reporResgatesDemo = () => { resgates = []; avisar(); };
export const observarResgatesDemo = f => { ouvintes.add(f); return () => ouvintes.delete(f); };
export const listarResgatesDemo = (agora = Date.now()) => resgates.map(r => converterResgate(r.id, r.doc, agora)).filter(Boolean);
export const pontosGastosDemo = () => resgates.filter(r => r.doc.estado !== ESTADO_RESGATE.CANCELADO).reduce((s, r) => s + r.doc.pontos, 0);

const codigoDemo = () => {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 10; i += 1) {s += A[Math.floor(Math.random() * A.length)];}
  return `${marca.negocio.codigoPrefixo}-${s.slice(0, 5)}-${s.slice(5)}`;
};

/** @throws Error com a mensagem que o servidor daria. */
export function resgatarDemo(recompensa, saldo, agora = Date.now()) {
  if (recompensa.stock != null && recompensa.stock - resgates.filter(r => r.doc.recompensaId === recompensa.id && r.doc.estado !== ESTADO_RESGATE.CANCELADO).length <= 0) {
    throw new Error('Esta recompensa esgotou. Fica atento: pode voltar a haver unidades.');
  }
  const disponivel = saldo - pontosGastosDemo();
  if (disponivel < recompensa.pontosNecessarios) {throw new Error(`Pontos insuficientes: faltam ${recompensa.pontosNecessarios - disponivel}.`);}
  if (resgates.filter(r => agora - r.doc.criadoEm.getTime() < DIA_MS).length >= MAX_POR_DIA) {throw new Error(`Atingiste o limite de ${MAX_POR_DIA} resgates por dia. Volta amanhã.`);}
  const id = `demo-${novoPedidoId(agora)}`;
  const doc = {
    codigo: codigoDemo(), titulo: recompensa.titulo, condicoes: recompensa.condicoes ?? null, recompensaId: recompensa.id,
    parceiroId: recompensa.parceiroId, parceiro: { nome: recompensa.parceiro ?? recompensa.marca?.nome, logo: recompensa.marca?.logo ?? null, logoUrl: recompensa.marca?.logoUrl ?? null },
    pontos: recompensa.pontosNecessarios, estado: ESTADO_RESGATE.ACTIVO, criadoEm: new Date(agora), validoAte: new Date(agora + (recompensa.validadeResgateDias ?? 30) * DIA_MS),
  };
  resgates = [{ id, doc }, ...resgates];
  avisar();
  return converterResgate(id, doc, agora);
}

export function cancelarDemo(id) {
  const r = resgates.find(x => x.id === id);
  if (!r) {throw new Error('Resgate não encontrado.');}
  if (r.doc.estado !== ESTADO_RESGATE.ACTIVO) {throw new Error('Este resgate já não se pode cancelar.');}
  r.doc = { ...r.doc, estado: ESTADO_RESGATE.CANCELADO, canceladoEm: new Date() };
  avisar();
  return { pontosDevolvidos: r.doc.pontos };
}
