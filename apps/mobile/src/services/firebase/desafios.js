import { collection, collectionGroup, getDocs, onSnapshot, query, where } from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { bd, funcoes } from './inicializacao';
import { comLimite } from './limite';
import { codigoDoErro, criarErro } from './erros';

/**
 * Desafios e conquistas no Firestore (Fase 6) - a app só LÊ. Quem escreve é o servidor.
 *
 *   desafios/{id}/participantes/{uid}      progresso do utilizador (calculado pelo servidor)
 *   conquistas/{id}                        definições activas (back-office)
 *   utilizadores/{uid}/conquistas/{id}     o que o utilizador já obteve
 *
 * Participar e sincronizar passam pelas Cloud Functions `participarDesafio` e `sincronizarDesafio`
 * (as regras do Firestore negam a escrita do cliente): o servidor confirma que o desafio está
 * activo e em curso, e regista a hora de entrada (a partir da qual as actividades contam).
 */
export const LIMITE_LEITURA_DESAFIOS_MS = 12000;

const paraMs = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : v && typeof v.toDate === 'function' ? v.toDate().getTime() : v instanceof Date ? v.getTime() : null);
const numeroOu = (v, o) => (typeof v === 'number' && Number.isFinite(v) ? v : o);

// ---------------------------------------------------------------- participações
export function converterParticipacao(snapshot) {
  const d = snapshot.data() ?? {};
  return {
    desafioId: d.desafioId ?? snapshot.ref?.parent?.parent?.id ?? null,
    estado: d.estado === 'CONCLUIDO' ? 'CONCLUIDO' : 'EM_CURSO',
    progresso: numeroOu(d.progresso, 0),
    numActividades: numeroOu(d.numActividades, 0),
    pontosCreditados: numeroOu(d.pontosCreditados, null),
    entrouEmMs: paraMs(d.entrouEm),
    concluidoEmMs: paraMs(d.concluidoEm),
  };
}

/**
 * Todas as participações do utilizador, em TEMPO REAL (uma só consulta de grupo): quando o
 * servidor valida uma actividade, a barra de progresso mexe sozinha.
 * `aoReceber({ itens, daCache })`.
 */
export function observarParticipacoes(uid, aoReceber, aoErro) {
  return onSnapshot(
    query(collectionGroup(bd(), 'participantes'), where('uid', '==', uid)),
    snapshot => aoReceber({ itens: snapshot.docs.map(converterParticipacao).filter(p => p.desafioId), daCache: !!snapshot.metadata?.fromCache }),
    aoErro,
  );
}

const CODIGOS_DO_SERVIDOR = ['functions/failed-precondition', 'functions/not-found', 'functions/permission-denied', 'functions/invalid-argument'];

async function chamar(nome, dados) {
  try {
    const r = await httpsCallable(funcoes(), nome)(dados);
    return r.data;
  } catch (erro) {
    // O servidor explica o motivo em português: mostra-se tal e qual.
    if (CODIGOS_DO_SERVIDOR.includes(codigoDoErro(erro)) && erro.message) throw criarErro('app/servidor', erro.message);
    throw erro;
  }
}

/** Entrar num desafio. Idempotente. */
export const participarNoDesafio = desafioId => chamar('participarDesafio', { desafioId });

/** Pede ao servidor para recuperar o que faltar (e creditar o bónus de equipa, se for o caso). */
export const sincronizarDesafio = desafioId => chamar('sincronizarDesafio', { desafioId });

// ------------------------------------------------------------------- conquistas
export function converterConquista(id, d) {
  if (!d || typeof d.titulo !== 'string') return null;
  return {
    id,
    titulo: d.titulo,
    descricao: typeof d.descricao === 'string' ? d.descricao : null,
    icone: typeof d.icone === 'string' && d.icone ? d.icone : 'award',
    tipo: d.tipo,
    limiar: numeroOu(d.limiar, 0),
    unidade: typeof d.unidade === 'string' ? d.unidade : null,
    ordem: numeroOu(d.ordem, 0),
    // Personalização do back-office (todas opcionais).
    categoria: ['BRONZE', 'PRATA', 'OURO', 'ESPECIAL'].includes(d.categoria) ? d.categoria : 'BRONZE',
    cor: typeof d.cor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(d.cor) ? d.cor : null,
    mensagem: typeof d.mensagem === 'string' && d.mensagem ? d.mensagem : null,
    imagemUrl: typeof d.imagemUrl === 'string' && d.imagemUrl.startsWith('https://') ? d.imagemUrl : null,
    oculta: d.oculta === true,
    // Só nas obtidas (escritas pelo servidor): total de km acumulados no momento e km da actividade que a deu.
    kmNaConquista: typeof d.kmNaConquista === 'number' ? d.kmNaConquista : null,
    distanciaActividadeKm: typeof d.distanciaActividadeKm === 'number' ? d.distanciaActividadeKm : null,
  };
}

/** Definições activas (só as ACTIVAS passam nas regras). */
export async function listarDefinicoesConquistas() {
  const snap = await comLimite(getDocs(query(collection(bd(), 'conquistas'), where('estado', '==', 'ACTIVO'))), LIMITE_LEITURA_DESAFIOS_MS);
  return snap.docs.map(s => converterConquista(s.id, s.data())).filter(Boolean);
}

/** O que o utilizador já obteve, em tempo real. `aoReceber(itens)`. */
export function observarConquistasObtidas(uid, aoReceber, aoErro) {
  return onSnapshot(
    collection(bd(), 'utilizadores', uid, 'conquistas'),
    snapshot => aoReceber(
      snapshot.docs.map(s => {
        const d = s.data() ?? {};
        return { ...converterConquista(s.id, d), id: s.id, obtidaEmMs: paraMs(d.obtidaEm) };
      }).filter(c => c.titulo),
    ),
    aoErro,
  );
}

