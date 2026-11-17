import { collection, getDocs, query, where } from '@react-native-firebase/firestore';
import { bd } from './inicializacao';
import { comLimite } from './limite';

/**
 * Catálogo gerido no back-office (Fase 5) - SÓ LEITURA. Quem escreve é o back-office, através de
 * Cloud Functions que auditam (ver functions/admin/). Regras: firestore.rules.
 *
 *   desafios/{id}            titulo, tipo, ambito, meta, unidade, inicio, fim, pontosBonus, estado...
 *   parceiros/{id}           nome, categoria, descricao, logoUrl, logo{cor,icone}, estado
 *   recompensas/{id}         titulo, pontosNecessarios, categoria, parceiroId, stock, validaAte, estado
 *   planosSubscricao/{id}    nome, duracaoDias, preco, moeda, ordem, destaque, estado + descricao, etiqueta, precoOriginal, beneficios (opcionais)
 *
 * A app só pede e só pode ler documentos `estado == 'ACTIVO'` (rascunhos e inactivos nunca chegam
 * ao telemóvel: as regras negam). Filtros que dependem do relógio (prazo, stock) fazem-se aqui.
 */
export const LIMITE_CATALOGO_MS = 12000;
const DIA_MS = 86400000;

const paraMs = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : v && typeof v.toDate === 'function' ? v.toDate().getTime() : v instanceof Date ? v.getTime() : null);
const numeroOu = (v, omissao) => (typeof v === 'number' && Number.isFinite(v) ? v : omissao);
const textoOu = (v, omissao = null) => (typeof v === 'string' && v.trim() ? v : omissao);

// ------------------------------------------------------------------ conversores (puros)
/** Documento -> o que os ecrãs de desafios usam (sem a participação do utilizador). */
export function converterDesafio(id, d, agora = Date.now()) {
  if (!d || typeof d.titulo !== 'string' || !(numeroOu(d.meta, 0) > 0)) return null;
  const inicioMs = paraMs(d.inicio);
  const fimMs = paraMs(d.fim);
  if (fimMs == null) return null;
  return {
    id,
    titulo: d.titulo,
    descricao: textoOu(d.descricao),
    tipo: d.tipo,
    ambito: d.ambito === 'EQUIPA' ? 'EQUIPA' : 'INDIVIDUAL',
    meta: d.meta,
    unidade: textoOu(d.unidade, ''),
    tiposActividade: Array.isArray(d.tiposActividade) ? d.tiposActividade : [],
    pontosBonus: numeroOu(d.pontosBonus, null),
    inicioMs,
    fimMs,
    participantes: numeroOu(d.numParticipantes, 0),
    concluidos: numeroOu(d.numConcluidos, 0),
    // Desafios de equipa: o que a equipa toda já somou (escrito só pelo servidor).
    progressoEquipa: numeroOu(d.progressoEquipa, 0),
    // O progresso e a participação do utilizador juntam-se em `utils/desafios.js` (Fase 6).
    progresso: 0,
    aInscrito: false,
    diasRestantes: Math.max(0, Math.ceil((fimMs - agora) / DIA_MS)),
  };
}

/** Só se mostra o que já começou e ainda não acabou. */
export const desafioEmCurso = (d, agora = Date.now()) => d != null && (d.inicioMs == null || d.inicioMs <= agora) && d.fimMs > agora;

export function converterParceiro(id, d) {
  if (!d || typeof d.nome !== 'string') return null;
  return {
    id,
    nome: d.nome,
    categoria: d.categoria,
    descricao: textoOu(d.descricao, ''),
    logoUrl: textoOu(d.logoUrl),
    logo: { cor: textoOu(d.logo?.cor, '#191919'), icone: textoOu(d.logo?.icone, 'gift') },
    // Fase 10: actividades patrocinadas (quem decide é o servidor; aqui só se mostra).
    patrocinio: d.patrocinio?.activo === true
      ? {
        inicioMs: paraMs(d.patrocinio.inicio),
        fimMs: paraMs(d.patrocinio.fim),
        tiposActividade: Array.isArray(d.patrocinio.tiposActividade) && d.patrocinio.tiposActividade.length ? d.patrocinio.tiposActividade : null,
      }
      : null,
  };
}

/** O patrocínio do parceiro está a decorrer agora? (para o selo «Actividades patrocinadas ×1,5»). */
export function patrocinioEmCurso(parceiro, agora = Date.now()) {
  const p = parceiro?.patrocinio;
  if (!p) return false;
  return (p.inicioMs == null || p.inicioMs <= agora) && (p.fimMs == null || p.fimMs > agora);
}

export function converterRecompensa(id, d) {
  if (!d || typeof d.titulo !== 'string' || !(numeroOu(d.pontosNecessarios, 0) >= 1) || typeof d.parceiroId !== 'string') return null;
  return {
    id,
    titulo: d.titulo,
    descricao: textoOu(d.descricao),
    condicoes: textoOu(d.condicoes),
    pontosNecessarios: d.pontosNecessarios,
    categoria: d.categoria,
    parceiroId: d.parceiroId,
    stock: numeroOu(d.stock, null),
    validaAteMs: paraMs(d.validaAte),
    limitePorUtilizador: numeroOu(d.limitePorUtilizador, null),
    validadeResgateDias: numeroOu(d.validadeResgateDias, 30),
  };
}

/** Recompensa visível: parceiro activo, dentro da validade e com unidades (stock `null` = sem limite). */
export function recompensaDisponivel(r, parceirosPorId, agora = Date.now()) {
  if (!r || !parceirosPorId[r.parceiroId]) return false;
  if (r.validaAteMs != null && r.validaAteMs <= agora) return false;
  return r.stock == null || r.stock > 0;
}

/** Junta cada recompensa ao seu parceiro (`parceiro` = nome, `marca` = o parceiro, para o logótipo). */
export function juntarRecompensas(recompensas, parceiros, agora = Date.now()) {
  const porId = Object.fromEntries(parceiros.map(p => [p.id, p]));
  return recompensas
    .filter(r => recompensaDisponivel(r, porId, agora))
    .map(r => ({ ...r, parceiro: porId[r.parceiroId].nome, marca: porId[r.parceiroId] }))
    .sort((a, b) => a.pontosNecessarios - b.pontosNecessarios);
}

export function converterPlano(id, d) {
  if (!d || typeof d.nome !== 'string' || !(numeroOu(d.duracaoDias, 0) >= 1) || !(numeroOu(d.preco, -1) >= 0)) return null;
  return {
    id, nome: d.nome, duracaoDias: d.duracaoDias, preco: d.preco, ordem: numeroOu(d.ordem, 0), destaque: d.destaque === true,
    // Personalização do back-office (opcionais): texto de apoio, selo, preço antigo riscado e benefícios.
    descricao: typeof d.descricao === 'string' && d.descricao ? d.descricao : null,
    etiqueta: typeof d.etiqueta === 'string' && d.etiqueta ? d.etiqueta : null,
    precoOriginal: numeroOu(d.precoOriginal, 0) > d.preco ? d.precoOriginal : null,
    beneficios: Array.isArray(d.beneficios) ? d.beneficios.filter(b => typeof b === 'string' && b).slice(0, 8) : [],
  };
}

// ------------------------------------------------------------------------- leituras
async function lerActivos(colecao, converter) {
  const snap = await comLimite(getDocs(query(collection(bd(), colecao), where('estado', '==', 'ACTIVO'))), LIMITE_CATALOGO_MS);
  return snap.docs.map(s => converter(s.id, s.data())).filter(Boolean);
}

export const listarDesafios = async (agora = Date.now()) =>
  (await lerActivos('desafios', (id, d) => converterDesafio(id, d, agora)))
    .filter(d => desafioEmCurso(d, agora))
    .sort((a, b) => a.fimMs - b.fimMs);

export const listarParceiros = async () => (await lerActivos('parceiros', converterParceiro)).sort((a, b) => a.nome.localeCompare(b.nome));
export const listarRecompensasBrutas = () => lerActivos('recompensas', converterRecompensa);
export const listarPlanosCatalogo = async () => (await lerActivos('planosSubscricao', converterPlano)).sort((a, b) => a.ordem - b.ordem || a.duracaoDias - b.duracaoDias);
