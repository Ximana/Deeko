import { collection, limit, onSnapshot, orderBy, query, where } from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { bd, funcoes } from './inicializacao';
import { codigoDoErro, criarErro } from './erros';

/**
 * Resgates da Fezada (Fase 10). A app LÊ os seus resgates e PEDE ao servidor para resgatar e cancelar:
 * o débito de pontos, o stock e o código nascem numa transacção das Cloud Functions (functions/fezada/);
 * as regras do Firestore negam qualquer escrita do cliente.
 *
 *   resgates/{uid}-{pedidoId}   codigo, estado (ACTIVO|UTILIZADO|CANCELADO|EXPIRADO), titulo, pontos (congelados),
 *                               parceiro{nome,logo}, validoAte, utilizadoEm...
 *
 * O `pedidoId` identifica UM toque em «Resgatar»: se a rede falhar a meio e a app repetir com o mesmo `pedidoId`,
 * o servidor devolve o mesmo resgate em vez de gastar duas vezes.
 */
export const ESTADO_RESGATE = { ACTIVO: 'ACTIVO', UTILIZADO: 'UTILIZADO', CANCELADO: 'CANCELADO', EXPIRADO: 'EXPIRADO' };
export const DIA_MS = 86400000;
const LIMITE_RESGATES = 100;

const paraMs = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : v && typeof v.toDate === 'function' ? v.toDate().getTime() : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : null);
const textoOu = (v, o = null) => (typeof v === 'string' && v.trim() ? v : o);

/** Documento -> o que os ecrãs usam. `estado` é o EFECTIVO: por usar mas já fora do prazo conta como expirado. */
export function converterResgate(id, d, agora = Date.now()) {
  if (!d || typeof d.codigo !== 'string' || typeof d.titulo !== 'string') {return null;}
  const validoAteMs = paraMs(d.validoAte);
  const estadoServidor = Object.values(ESTADO_RESGATE).includes(d.estado) ? d.estado : ESTADO_RESGATE.ACTIVO;
  const expiradoPorPrazo = estadoServidor === ESTADO_RESGATE.ACTIVO && validoAteMs != null && validoAteMs <= agora;
  return {
    id,
    codigo: d.codigo,
    estado: expiradoPorPrazo ? ESTADO_RESGATE.EXPIRADO : estadoServidor,
    recompensaId: textoOu(d.recompensaId),
    titulo: d.titulo,
    condicoes: textoOu(d.condicoes),
    parceiroId: textoOu(d.parceiroId),
    parceiro: textoOu(d.parceiro?.nome, ''),
    marca: { nome: textoOu(d.parceiro?.nome, d.titulo), logoUrl: textoOu(d.parceiro?.logoUrl), logo: d.parceiro?.logo ?? null },
    pontos: typeof d.pontos === 'number' ? d.pontos : 0,
    criadoEmMs: paraMs(d.criadoEm),
    validoAteMs,
    utilizadoEmMs: paraMs(d.utilizadoEm),
    canceladoEmMs: paraMs(d.canceladoEm),
    canceladoPor: textoOu(d.canceladoPor),
    motivoCancelamento: textoOu(d.motivoCancelamento),
  };
}

export const resgatePorUsar = r => r?.estado === ESTADO_RESGATE.ACTIVO;
/** Só se cancela (e recupera os pontos) o que ainda está por usar e dentro do prazo. */
export const podeCancelarResgate = r => resgatePorUsar(r);

/** Dias inteiros até expirar (arredondado para cima); null se não aplicável. */
export const diasParaExpirar = (r, agora = Date.now()) => (resgatePorUsar(r) && r.validoAteMs != null ? Math.max(0, Math.ceil((r.validoAteMs - agora) / DIA_MS)) : null);

/** «Expira hoje», «Expira amanhã», «Expira em 5 dias». */
export function textoValidade(r, agora = Date.now()) {
  const dias = diasParaExpirar(r, agora);
  if (dias == null) {return null;}
  const horas = (r.validoAteMs - agora) / 3600000;
  if (horas <= 24) {return horas <= 1 ? 'Expira dentro de 1 hora' : 'Expira hoje';}
  if (dias === 2) {return 'Expira amanhã';}
  return `Expira em ${dias} dias`;
}

/** Os mais recentes primeiro; por usar antes do resto. */
export const ordenarResgates = lista => [...lista].sort((a, b) => (resgatePorUsar(b) - resgatePorUsar(a)) || ((b.criadoEmMs ?? 0) - (a.criadoEmMs ?? 0)));

/** Resgates do utilizador em TEMPO REAL (quando o parceiro valida, o ecrã muda sozinho). `aoReceber({ itens, daCache })`. */
export function observarResgates(uid, aoReceber, aoErro) {
  return onSnapshot(
    query(collection(bd(), 'resgates'), where('utilizadorId', '==', uid), orderBy('criadoEm', 'desc'), limit(LIMITE_RESGATES)),
    snapshot => aoReceber({
      itens: ordenarResgates(snapshot.docs.map(s => converterResgate(s.id, s.data())).filter(Boolean)),
      daCache: !!snapshot.metadata?.fromCache,
    }),
    aoErro,
  );
}

// ------------------------------------------------------------------- chamadas ao servidor
const CODIGOS_DO_SERVIDOR = [
  'functions/failed-precondition', 'functions/not-found', 'functions/permission-denied',
  'functions/invalid-argument', 'functions/resource-exhausted',
];

async function chamar(nome, dados) {
  try {
    const r = await httpsCallable(funcoes(), nome)(dados);
    return r.data;
  } catch (erro) {
    // O servidor explica o motivo em português («Esgotada», «Pontos insuficientes», limites): mostra-se tal e qual.
    if (CODIGOS_DO_SERVIDOR.includes(codigoDoErro(erro)) && erro.message) {throw criarErro('app/servidor', erro.message);}
    throw erro;
  }
}

const LETRAS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
/** Um por toque em «Resgatar» (8 a 40 letras/números). Não precisa de ser criptográfico: só de não repetir. */
export function novoPedidoId(agora = Date.now(), aleatorio = Math.random) {
  let s = '';
  for (let i = 0; i < 16; i += 1) {s += LETRAS[Math.floor(aleatorio() * LETRAS.length)];}
  return `p${agora.toString(36)}${s}`.slice(0, 40);
}

/** @returns {{resultado:'CRIADO'|'JA_RESGATADO', resgate:object, saldo:number|null}} */
export const resgatarRecompensa = (recompensaId, pedidoId) => chamar('resgatarRecompensa', { recompensaId, pedidoId });

/** @returns {{resultado:'CANCELADO'|'JA_CANCELADO', pontosDevolvidos?:number, saldo?:number}} */
export const cancelarResgate = resgateId => chamar('cancelarResgate', { resgateId });
