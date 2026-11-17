import { deInputData, paraData, paraInputData } from './formatos.js';

/**
 * Documento do Firestore <-> formulário <-> dados para a Function. Um sítio só, para que
 * "criar", "editar", "duplicar" e as acções rápidas (activar/arquivar) enviem sempre o mesmo formato.
 */

// ------------------------------------------------------------------ desafio
export const desafioVazio = () => ({
  titulo: '', descricao: '', tipo: 'DISTANCIA', ambito: 'INDIVIDUAL', meta: '',
  tiposActividade: ['CORRIDA', 'CICLISMO', 'CAMINHADA'], inicio: '', fim: '', pontosBonus: '', estado: 'RASCUNHO',
});

export const desafioParaForm = d => ({
  titulo: d.titulo ?? '', descricao: d.descricao ?? '', tipo: d.tipo, ambito: d.ambito ?? 'INDIVIDUAL', meta: String(d.meta ?? ''),
  tiposActividade: d.tiposActividade ?? ['CORRIDA', 'CICLISMO', 'CAMINHADA'],
  inicio: paraInputData(d.inicio), fim: paraInputData(d.fim), pontosBonus: d.pontosBonus == null ? '' : String(d.pontosBonus), estado: d.estado ?? 'RASCUNHO',
});

export const desafioParaDados = f => ({
  titulo: f.titulo, descricao: f.descricao, tipo: f.tipo, ambito: f.ambito, meta: f.meta === '' ? null : Number(f.meta),
  tiposActividade: f.tiposActividade, inicio: deInputData(f.inicio), fim: deInputData(f.fim),
  pontosBonus: f.pontosBonus === '' ? null : Number(f.pontosBonus), estado: f.estado,
});

// ----------------------------------------------------------------- conquista
export const conquistaVazia = () => ({
  titulo: '', descricao: '', icone: 'award', tipo: 'TOTAL_ACTIVIDADES', limiar: '', ordem: '0', estado: 'RASCUNHO',
  categoria: 'BRONZE', cor: '', mensagem: '', imagemUrl: '', oculta: false,
});
export const conquistaParaForm = c => ({
  titulo: c.titulo ?? '', descricao: c.descricao ?? '', icone: c.icone ?? 'award', tipo: c.tipo, limiar: String(c.limiar ?? ''),
  ordem: String(c.ordem ?? 0), estado: c.estado ?? 'RASCUNHO',
  categoria: c.categoria ?? 'BRONZE', cor: c.cor ?? '', mensagem: c.mensagem ?? '', imagemUrl: c.imagemUrl ?? '', oculta: c.oculta === true,
});
export const conquistaParaDados = f => ({
  titulo: f.titulo, descricao: f.descricao, icone: f.icone, tipo: f.tipo, limiar: f.limiar === '' ? null : Number(f.limiar),
  ordem: f.ordem === '' ? 0 : Number(f.ordem), estado: f.estado,
  categoria: f.categoria, cor: f.cor.trim() === '' ? null : f.cor.trim(), mensagem: f.mensagem.trim() === '' ? null : f.mensagem.trim(),
  imagemUrl: f.imagemUrl.trim() === '' ? null : f.imagemUrl.trim(), oculta: f.oculta === true,
});

/** Com participantes, estes campos do desafio já não se podem mudar (o servidor também o recusa). */
export const CAMPOS_BLOQUEADOS_DESAFIO = ['tipo', 'ambito', 'meta', 'inicio', 'tiposActividade'];
export const desafioBloqueado = d => (d?.numParticipantes ?? 0) > 0;

// ----------------------------------------------------------------- parceiro
export const TIPOS_PATROCINIO = ['CORRIDA', 'CICLISMO', 'CAMINHADA'];
export const parceiroVazio = () => ({
  nome: '', categoria: 'DESPORTO', descricao: '', logoUrl: '', cor: '#191919', icone: 'gift', estado: 'ACTIVO',
  patrocinioActivo: false, patrocinioInicio: '', patrocinioFim: '', patrocinioTipos: [...TIPOS_PATROCINIO],
});
export const parceiroParaForm = p => ({
  nome: p.nome ?? '', categoria: p.categoria, descricao: p.descricao ?? '', logoUrl: p.logoUrl ?? '',
  cor: p.logo?.cor ?? '#191919', icone: p.logo?.icone ?? 'gift', estado: p.estado ?? 'ACTIVO',
  patrocinioActivo: p.patrocinio?.activo === true,
  patrocinioInicio: paraInputData(p.patrocinio?.inicio), patrocinioFim: paraInputData(p.patrocinio?.fim),
  patrocinioTipos: p.patrocinio?.tiposActividade?.length ? p.patrocinio.tiposActividade : [...TIPOS_PATROCINIO],
});
export const parceiroParaDados = f => ({
  nome: f.nome, categoria: f.categoria, descricao: f.descricao, logoUrl: f.logoUrl.trim() || null,
  logo: { cor: f.cor, icone: f.icone.trim() }, estado: f.estado,
  // Fase 10: actividades patrocinadas (×1,5 das regras). Todos os tipos marcados = sem restrição.
  patrocinio: {
    activo: f.patrocinioActivo === true,
    inicio: deInputData(f.patrocinioInicio), fim: deInputData(f.patrocinioFim),
    tiposActividade: f.patrocinioTipos.length && f.patrocinioTipos.length < TIPOS_PATROCINIO.length ? f.patrocinioTipos : null,
  },
});

/** Texto para a lista de parceiros: «Patrocina até 30/11/2026», «Patrocínio terminou»... (null se não patrocina). */
export function situacaoPatrocinio(p, agora = Date.now()) {
  const pat = p?.patrocinio;
  if (!pat?.activo) return null;
  if (p.estado !== 'ACTIVO') return { rotulo: 'Patrocínio parado (parceiro inactivo)', tom: 'aviso' };
  const ini = paraData(pat.inicio)?.getTime();
  const fim = paraData(pat.fim)?.getTime();
  if (fim && fim <= agora) return { rotulo: 'Patrocínio terminou', tom: 'aviso' };
  if (ini && ini > agora) return { rotulo: 'Patrocínio ainda não começou', tom: 'info' };
  return { rotulo: 'Patrocina actividades', tom: 'ok' };
}

// --------------------------------------------------------------- recompensa
export const recompensaVazia = () => ({
  titulo: '', descricao: '', condicoes: '', pontosNecessarios: '', categoria: 'DESCONTOS', parceiroId: '', stock: '', stockBase: '', validaAte: '',
  limitePorUtilizador: '', validadeResgateDias: '30', estado: 'RASCUNHO',
});
export const recompensaParaForm = r => ({
  titulo: r.titulo ?? '', descricao: r.descricao ?? '', condicoes: r.condicoes ?? '', pontosNecessarios: String(r.pontosNecessarios ?? ''),
  categoria: r.categoria, parceiroId: r.parceiroId ?? '', stock: r.stock == null ? '' : String(r.stock),
  // O stock mexe-se sozinho (resgates/cancelamentos): o servidor aplica a diferença entre `stock` e `stockBase` ao valor actual.
  stockBase: r.stock == null ? '' : String(r.stock),
  validaAte: paraInputData(r.validaAte),
  limitePorUtilizador: r.limitePorUtilizador == null ? '' : String(r.limitePorUtilizador),
  validadeResgateDias: String(r.validadeResgateDias ?? 30), estado: r.estado ?? 'RASCUNHO',
});
export const recompensaParaDados = f => ({
  titulo: f.titulo, descricao: f.descricao, condicoes: f.condicoes,
  pontosNecessarios: f.pontosNecessarios === '' ? null : Number(f.pontosNecessarios),
  categoria: f.categoria, parceiroId: f.parceiroId, stock: f.stock === '' ? null : Number(f.stock),
  stockBase: f.stockBase === '' ? null : Number(f.stockBase),
  validaAte: deInputData(f.validaAte),
  limitePorUtilizador: f.limitePorUtilizador === '' ? null : Number(f.limitePorUtilizador),
  validadeResgateDias: f.validadeResgateDias === '' ? 30 : Number(f.validadeResgateDias), estado: f.estado,
});

// -------------------------------------------------------------------- plano
export const planoVazio = () => ({
  id: '', nome: '', duracaoDias: '', preco: '', ordem: '0', destaque: false, estado: 'ACTIVO',
  descricao: '', etiqueta: '', precoOriginal: '', beneficios: '',
});
export const planoParaForm = p => ({
  id: p.id, nome: p.nome ?? '', duracaoDias: String(p.duracaoDias ?? ''), preco: String(p.preco ?? ''),
  ordem: String(p.ordem ?? 0), destaque: p.destaque === true, estado: p.estado ?? 'ACTIVO',
  descricao: p.descricao ?? '', etiqueta: p.etiqueta ?? '', precoOriginal: p.precoOriginal != null ? String(p.precoOriginal) : '',
  beneficios: Array.isArray(p.beneficios) ? p.beneficios.join('\n') : '', // um benefício por linha
});
export const planoParaDados = f => ({
  id: f.id, nome: f.nome, duracaoDias: f.duracaoDias === '' ? null : Number(f.duracaoDias),
  preco: f.preco === '' ? null : Number(f.preco), ordem: f.ordem === '' ? 0 : Number(f.ordem), destaque: f.destaque, estado: f.estado,
  descricao: f.descricao.trim() === '' ? null : f.descricao.trim(), etiqueta: f.etiqueta.trim() === '' ? null : f.etiqueta.trim(),
  precoOriginal: f.precoOriginal === '' ? null : Number(f.precoOriginal),
  beneficios: f.beneficios.split('\n').map(l => l.trim()).filter(Boolean),
});

// ------------------------------------------------------------------ anúncio (faixa de publicidade, Fase 12)
export const anuncioVazio = () => ({ anunciante: '', texto: '', link: '', inicio: '', fim: '', ordem: '0', estado: 'ACTIVO' });
export const anuncioParaForm = a => ({
  anunciante: a.anunciante ?? '', texto: a.texto ?? '', link: a.link ?? '', inicio: paraInputData(a.inicio), fim: paraInputData(a.fim),
  ordem: String(a.ordem ?? 0), estado: a.estado ?? 'ACTIVO',
});
export const anuncioParaDados = f => ({
  anunciante: f.anunciante, texto: f.texto, link: f.link.trim() === '' ? null : f.link.trim(),
  inicio: deInputData(f.inicio), fim: deInputData(f.fim), ordem: f.ordem === '' ? 0 : Number(f.ordem), estado: f.estado,
});

/** Onde está uma campanha agora: «A aparecer», «Agendada», «Terminou», «Inactiva» (para a lista). `primeiraId` = a que a app mostra. */
export function situacaoAnuncio(a, agora = Date.now(), primeiraId = null) {
  if (a.estado !== 'ACTIVO') return { rotulo: 'Inactivo', tom: '' };
  const ini = paraData(a.inicio)?.getTime();
  const fim = paraData(a.fim)?.getTime();
  if (fim && fim <= agora) return { rotulo: 'Terminou (não aparece na app)', tom: 'aviso' };
  if (ini && ini > agora) return { rotulo: 'Agendado', tom: 'info' };
  return primeiraId && a.id !== primeiraId ? { rotulo: 'Em espera (outra aparece primeiro)', tom: 'info' } : { rotulo: 'A aparecer na app', tom: 'ok' };
}

/** A campanha que a app mostra: dentro da janela, a primeira por ordem (depois pelo id). Espelha src/services/firebase/anuncios.js. */
export function primeiroAnuncio(lista, agora = Date.now()) {
  return [...(lista ?? [])]
    .filter(a => a.estado === 'ACTIVO' && (!paraData(a.inicio) || paraData(a.inicio).getTime() <= agora) && (!paraData(a.fim) || paraData(a.fim).getTime() > agora))
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.id).localeCompare(String(b.id)))[0] ?? null;
}

/** Estado de um desafio/recompensa com datas: "A decorrer", "Terminou"... para o painel. */
export function situacaoPeriodo(d, agora = Date.now()) {
  const ini = paraData(d.inicio)?.getTime();
  const fim = paraData(d.fim)?.getTime();
  if (d.estado !== 'ACTIVO') return null;
  if (fim && fim <= agora) return { rotulo: 'Terminou (não aparece na app)', tom: 'aviso' };
  if (ini && ini > agora) return { rotulo: 'Ainda não começou', tom: 'info' };
  return { rotulo: 'A decorrer', tom: 'ok' };
}
