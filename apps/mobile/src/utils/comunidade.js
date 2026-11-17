import { paraMs, paraISO } from './social';
import { formatarKz } from './subscricao';

/**
 * Matanga (clubes) e eventos (gratuitos e, desde a Fase 13, pagos). Funções PURAS (sem Firebase): conversão dos documentos para o que os ecrãs
 * usam, regras de apresentação e validações de formulários. Os limites espelham functions/comunidade/modelo.js e firestore.rules.
 *
 * Vocabulário: quem está numa Matanga chama-se KAMONE (nunca "membro" no ecrã).
 */
export const LIMITES_COMUNIDADE = {
  PRECO_MIN: 100, // Kz (Fase 13)
  PRECO_MAX: 500000,
  FECHO_INSCRICAO_PAGA_MS: 60 * 60 * 1000, // as inscrições pagas fecham 1 h antes do início
  REEMBOLSO_ANTES_MS: 24 * 60 * 60 * 1000, // o participante só pede reembolso até 24 h antes
  NOME_MIN: 3,
  NOME_MAX: 40,
  DESCRICAO_MAX: 200,
  LOCAL_MAX: 80,
  TITULO_MAX: 80,
  EVENTO_DESCRICAO_MAX: 1000,
  REGULAMENTO_MAX: 2000,
  CAPACIDADE_MAX: 100000,
  CHECKIN_ANTES_MS: 60 * 60 * 1000,
  CHECKIN_DEPOIS_MS: 3 * 60 * 60 * 1000,
  DURACAO_OMISSAO_MS: 3 * 60 * 60 * 1000,
  RAIO_CHECKIN_METROS: 300,
};

export const PAPEL_KAMONE = { DONO: 'DONO', ADMIN: 'ADMIN', MEMBRO: 'MEMBRO' };
export const ROTULO_PAPEL = { DONO: 'Dono', ADMIN: 'Administrador', MEMBRO: 'Kamone' };
export const ESTADO_INSCRICAO = { CONFIRMADA: 'CONFIRMADA', PENDENTE: 'PENDENTE' };
export const METODO_PRESENCA = { LOCALIZACAO: 'LOCALIZACAO', CODIGO: 'CODIGO' };

export const rotuloKamonesDe = n => `${n} ${n === 1 ? 'kamone' : 'kamones'}`;

/** Ids novos começam pelo uid de quem os cria (regras do Storage e do servidor). */
const sufixo = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const novoIdMatanga = uid => `${uid}-m${sufixo()}`;
export const novoIdEvento = uid => `${uid}-e${sufixo()}`;

export const podeGerir = papel => papel === PAPEL_KAMONE.DONO || papel === PAPEL_KAMONE.ADMIN;

/** Normaliza o código de convite escrito pelo utilizador ("mat 7qk2xd" -> "MAT-7QK2XD"); `null` se não tiver 6 caracteres. */
export function normalizarCodigoMatanga(texto) {
  const limpo = String(texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MAT/, '');
  return limpo.length === 6 ? `MAT-${limpo}` : null;
}

// ---------------------------------------------------------------------------------- Matanga
/** Documento `matangas/{id}` -> o que o ecrã usa. `papel`/`aMembro` vêm de fora (o documento de Kamone do próprio). */
export function converterMatanga(id, d, { papel = null, convite = null, pedido = false } = {}) {
  if (!d) return null;
  return {
    id,
    nome: d.nome ?? 'Matanga',
    tipo: d.tipo ?? 'CORRIDA',
    descricao: d.descricao ?? '',
    local: d.local ?? '',
    privada: d.privada === true,
    capaUri: d.capaUrl ?? null,
    capaUrl: d.capaUrl ?? null,
    membros: Number.isFinite(d.numKamones) ? d.numKamones : 0, // contador de Kamones (nome histórico do campo)
    numPedidos: Number.isFinite(d.numPedidos) ? d.numPedidos : 0,
    donoId: d.donoId ?? null,
    donoNome: d.donoNome ?? null,
    estado: d.estado ?? 'ACTIVA',
    emRevisao: d.estado === 'EM_REVISAO',
    aMembro: papel != null,
    papel,
    conviteDe: convite?.porNome ?? null,
    temConvite: !!convite,
    pedidoEnviado: pedido === true,
    criadoEmMs: paraMs(d.criadoEm),
  };
}

export function converterKamone(uid, d) {
  return {
    id: uid,
    nome: d?.nome ?? 'Atleta',
    avatarUrl: d?.avatarUrl ?? null,
    papel: d?.papel ?? PAPEL_KAMONE.MEMBRO,
    desdeMs: paraMs(d?.desde),
  };
}

/** Donos e administradores primeiro; depois por antiguidade. */
export function ordenarKamones(lista) {
  const peso = { DONO: 0, ADMIN: 1, MEMBRO: 2 };
  return [...lista].sort((a, b) => (peso[a.papel] ?? 3) - (peso[b.papel] ?? 3) || (a.desdeMs ?? 0) - (b.desdeMs ?? 0));
}

/** O que `uid` pode fazer a `alvo` numa Matanga, segundo o seu papel (o servidor volta a validar). */
export function accoesSobreKamone(meuPapel, alvo, meuUid) {
  if (!alvo || alvo.id === meuUid || alvo.papel === PAPEL_KAMONE.DONO) return { remover: false, promover: false, despromover: false, transferir: false };
  const dono = meuPapel === PAPEL_KAMONE.DONO;
  return {
    remover: dono || (meuPapel === PAPEL_KAMONE.ADMIN && alvo.papel === PAPEL_KAMONE.MEMBRO),
    promover: dono && alvo.papel === PAPEL_KAMONE.MEMBRO,
    despromover: dono && alvo.papel === PAPEL_KAMONE.ADMIN,
    transferir: dono,
  };
}

/** Qual o botão principal do detalhe da Matanga. */
export function accaoPrincipalMatanga(m) {
  if (!m) return null;
  if (m.aMembro) return m.papel === PAPEL_KAMONE.DONO ? 'GERIR' : 'SAIR';
  if (m.temConvite) return 'ACEITAR_CONVITE';
  if (m.privada) return m.pedidoEnviado ? 'CANCELAR_PEDIDO' : 'PEDIR_ENTRADA';
  return 'ENTRAR';
}

export function validarFormularioMatanga({ nome, descricao = '', local = '' }) {
  const erros = {};
  const n = String(nome ?? '').trim();
  if (!n) erros.nome = 'Dá um nome à Matanga.';
  else if (n.length < LIMITES_COMUNIDADE.NOME_MIN) erros.nome = `O nome precisa de pelo menos ${LIMITES_COMUNIDADE.NOME_MIN} letras.`;
  else if (n.length > LIMITES_COMUNIDADE.NOME_MAX) erros.nome = `O nome pode ter no máximo ${LIMITES_COMUNIDADE.NOME_MAX} caracteres.`;
  if (String(descricao ?? '').trim().length > LIMITES_COMUNIDADE.DESCRICAO_MAX) erros.descricao = `No máximo ${LIMITES_COMUNIDADE.DESCRICAO_MAX} caracteres.`;
  if (String(local ?? '').trim().length > LIMITES_COMUNIDADE.LOCAL_MAX) erros.local = `No máximo ${LIMITES_COMUNIDADE.LOCAL_MAX} caracteres.`;
  return erros;
}

// ---------------------------------------------------------------------------------- Evento
/** Documento `eventos/{id}` -> o que o ecrã usa (mesmo desenho dos eventos de exemplo). */
export function converterEvento(id, d, { inscricao = null, uid = null } = {}) {
  if (!d) return null;
  const dataMs = paraMs(d.data);
  const fimMs = paraMs(d.fim);
  return {
    id,
    titulo: d.titulo ?? 'Evento',
    tipo: d.tipo ?? 'CAMINHADA',
    data: paraISO(d.data),
    dataMs,
    fimMs,
    local: d.local ?? '',
    latitude: Number.isFinite(d.latitude) ? d.latitude : null,
    longitude: Number.isFinite(d.longitude) ? d.longitude : null,
    descricao: d.descricao ?? '',
    bannerUrl: d.bannerUrl ?? null,
    preco: Number.isInteger(d.preco) && d.preco > 0 ? d.preco : 0, // Kz; 0 = gratuito (Fase 13)
    regulamento: Array.isArray(d.regulamento) ? d.regulamento : [],
    distanciaKm: Number.isFinite(d.distanciaKm) ? d.distanciaKm : null,
    percurso: null,
    organizador: d.organizadorNome ?? 'Organizador',
    organizadorId: d.organizadorId ?? null,
    patrocinado: false,
    capacidade: Number.isFinite(d.capacidade) ? d.capacidade : 0,
    participantes: Number.isFinite(d.numInscritos) ? d.numInscritos : 0,
    numPendentes: Number.isFinite(d.numPendentes) ? d.numPendentes : 0,
    numPresentes: Number.isFinite(d.numPresentes) ? d.numPresentes : 0,
    aprovacao: d.aprovacao === true,
    visibilidade: d.visibilidade ?? 'PUBLICO',
    matangaId: d.matangaId ?? null,
    matangaNome: d.matangaNome ?? null,
    estado: d.estado ?? 'ACTIVO',
    cancelado: d.estado === 'CANCELADO',
    motivoCancelamento: d.motivoCancelamento ?? null,
    eOrganizador: !!uid && d.organizadorId === uid,
    inscrito: !!inscricao,
    estadoInscricao: inscricao?.estado ?? null,
    // Fase 13: inscrição de evento pago. PENDENTE + aguarda PAGAMENTO = vaga reservada até `pagarAte`; `pago` = o webhook confirmou.
    aguardaPagamento: inscricao?.aguarda === 'PAGAMENTO',
    pagamentoId: inscricao?.pagamentoId ?? null,
    pagarAteMs: paraMs(inscricao?.pagarAte),
    pago: inscricao?.pago === true,
    presente: inscricao?.presente === true,
    pontosCreditados: Number.isFinite(inscricao?.pontosCreditados) ? inscricao.pontosCreditados : 0,
  };
}

export function converterInscrito(uid, d) {
  return {
    id: uid,
    nome: d?.nome ?? 'Atleta',
    avatarUrl: d?.avatarUrl ?? null,
    estado: d?.estado ?? ESTADO_INSCRICAO.CONFIRMADA,
    organizador: d?.organizador === true,
    presente: d?.presente === true,
    inscritoEmMs: paraMs(d?.inscritoEm),
    aguardaPagamento: d?.aguarda === 'PAGAMENTO',
    pago: d?.pago === true,
    pagarAteMs: paraMs(d?.pagarAte),
  };
}

export const vagasLivres = e => Math.max(0, (e?.capacidade ?? 0) - (e?.participantes ?? 0));
export const eventoCheio = e => vagasLivres(e) === 0;

const fimDoEvento = e => e.fimMs ?? (e.dataMs ?? 0) + LIMITES_COMUNIDADE.DURACAO_OMISSAO_MS;

/** O evento já terminou (não se inscreve nem se faz check-in depois do check-in fechar). */
export const eventoTerminado = (e, agoraMs = Date.now()) => e?.dataMs != null && agoraMs > fimDoEvento(e);

/** Janela do check-in, em ms (igual ao servidor). */
export function janelaCheckin(e) {
  return { abre: (e.dataMs ?? 0) - LIMITES_COMUNIDADE.CHECKIN_ANTES_MS, fecha: fimDoEvento(e) + LIMITES_COMUNIDADE.CHECKIN_DEPOIS_MS };
}

/**
 * Que botão mostrar a quem vê o evento:
 *   CANCELADO · TERMINADO · INSCREVER · LISTA_CHEIA · PEDIR_INSCRICAO · AGUARDAR_APROVACAO · CANCELAR_INSCRICAO ·
 *   CHECKIN (inscrito confirmado dentro da janela) · PRESENCA_CONFIRMADA · GERIR (organizador)
 * Eventos pagos (Fase 13): INSCREVER_PAGO (escolher a forma de pagamento) · PAGAR (vaga reservada, falta pagar) ·
 *   INSCRITO_PAGO (pago: cancelar = pedir reembolso)
 */
export function accaoPrincipalEvento(e, agoraMs = Date.now()) {
  if (!e) return null;
  if (e.cancelado) return 'CANCELADO';
  if (e.eOrganizador) return 'GERIR';
  if (e.inscrito) {
    if (e.presente) return 'PRESENCA_CONFIRMADA';
    if (e.estadoInscricao === ESTADO_INSCRICAO.PENDENTE) return e.aguardaPagamento ? 'PAGAR' : 'AGUARDAR_APROVACAO';
    const { abre, fecha } = janelaCheckin(e);
    if (agoraMs >= abre && agoraMs <= fecha) return 'CHECKIN';
    return e.preco > 0 ? 'INSCRITO_PAGO' : 'CANCELAR_INSCRICAO';
  }
  if (eventoTerminado(e, agoraMs)) return 'TERMINADO';
  if (eventoCheio(e)) return 'LISTA_CHEIA';
  if (e.preco > 0) return inscricoesPagasFechadas(e, agoraMs) ? 'INSCRICOES_FECHADAS' : 'INSCREVER_PAGO';
  return e.aprovacao ? 'PEDIR_INSCRICAO' : 'INSCREVER';
}

/** «1 500 Kz» ou «Gratuito». */
export const formatarPreco = preco => (preco > 0 ? formatarKz(preco) : 'Gratuito');

/** As inscrições pagas fecham 1 h antes do início (uma referência demora a pagar). */
export const inscricoesPagasFechadas = (e, agoraMs = Date.now()) => e?.dataMs != null && agoraMs > e.dataMs - LIMITES_COMUNIDADE.FECHO_INSCRICAO_PAGA_MS;

/** O participante só pede reembolso até 24 h antes do início (política do servidor; a equipa pode sempre reembolsar à mão). */
export const podePedirReembolsoEvento = (e, agoraMs = Date.now()) => e?.dataMs != null && agoraMs <= e.dataMs - LIMITES_COMUNIDADE.REEMBOLSO_ANTES_MS;

/** Mensagem do preço: erro em texto ou `null`. `podePagos`: o utilizador é organizador aprovado. Espelha functions/comunidade/modelo.js. */
export function validarPreco(texto, { podePagos = false, aprovacao = false } = {}) {
  const t = String(texto ?? '').replace(/[\s\u00A0]/g, '');
  if (!t) return null;
  const n = Number(t);
  if (!Number.isInteger(n) || n < 0) return 'Indica o preço em Kz, só com números inteiros (ou deixa vazio se for gratuito).';
  if (n === 0) return null;
  if (n < LIMITES_COMUNIDADE.PRECO_MIN || n > LIMITES_COMUNIDADE.PRECO_MAX) return `O preço tem de estar entre ${LIMITES_COMUNIDADE.PRECO_MIN} e ${LIMITES_COMUNIDADE.PRECO_MAX} Kz.`;
  if (!podePagos) return 'Para criares eventos pagos precisas de ser organizador aprovado pela equipa Deeko.';
  if (aprovacao) return 'Um evento pago não tem aprovação: a inscrição confirma-se com o pagamento.';
  return null;
}

const REGEX_DATA = /^\d{4}-\d{2}-\d{2}$/;
const REGEX_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "2026-11-11" + "07:00" (hora de Luanda, UTC+1) -> ms UTC; `null` se inválido. */
export function dataHoraParaMs(dataTexto, horaTexto) {
  if (!REGEX_DATA.test(String(dataTexto ?? '').trim()) || !REGEX_HORA.test(String(horaTexto ?? '').trim())) return null;
  const [a, m, d] = dataTexto.trim().split('-').map(Number);
  const [h, min] = horaTexto.trim().split(':').map(Number);
  const ms = Date.UTC(a, m - 1, d, h - 1, min);
  const volta = new Date(ms + 3600 * 1000);
  if (volta.getUTCFullYear() !== a || volta.getUTCMonth() !== m - 1 || volta.getUTCDate() !== d) return null; // 31 de Fevereiro...
  return ms;
}

export function validarFormularioEvento({ titulo, dataTexto, horaTexto, fimTexto = '', local, capacidade, descricao = '', preco = '', aprovacao = false, podePagos = false }, agoraMs = Date.now()) {
  const erros = {};
  const erroPreco = validarPreco(preco, { podePagos, aprovacao });
  if (erroPreco) erros.preco = erroPreco;
  const t = String(titulo ?? '').trim();
  if (!t) erros.titulo = 'Dá um nome ao evento.';
  else if (t.length < 3) erros.titulo = 'O título precisa de pelo menos 3 letras.';
  else if (t.length > LIMITES_COMUNIDADE.TITULO_MAX) erros.titulo = `No máximo ${LIMITES_COMUNIDADE.TITULO_MAX} caracteres.`;
  if (!REGEX_DATA.test(String(dataTexto ?? '').trim())) erros.dataTexto = 'Usa o formato AAAA-MM-DD, ex.: 2026-11-11.';
  if (!REGEX_HORA.test(String(horaTexto ?? '').trim())) erros.horaTexto = 'Usa o formato HH:MM, ex.: 07:00.';
  const inicio = dataHoraParaMs(dataTexto, horaTexto);
  if (!erros.dataTexto && !erros.horaTexto) {
    if (inicio == null) erros.dataTexto = 'Essa data não é válida.';
    else if (inicio < agoraMs - 10 * 60 * 1000) erros.dataTexto = 'Essa data e hora já passaram.';
  }
  if (String(fimTexto ?? '').trim()) {
    if (!REGEX_HORA.test(fimTexto.trim())) erros.fimTexto = 'Usa o formato HH:MM, ex.: 10:00.';
    else if (inicio != null) {
      const fim = dataHoraParaMs(dataTexto, fimTexto);
      if (fim != null && fim <= inicio) erros.fimTexto = 'O fim tem de ser depois do início.';
    }
  }
  const l = String(local ?? '').trim();
  if (!l) erros.local = 'Indica onde é o evento.';
  else if (l.length > LIMITES_COMUNIDADE.LOCAL_MAX) erros.local = `No máximo ${LIMITES_COMUNIDADE.LOCAL_MAX} caracteres.`;
  const c = Number(capacidade);
  if (!capacidade || !Number.isInteger(c) || c < 1) erros.capacidade = 'Indica quantas pessoas podem inscrever-se (mínimo 1).';
  else if (c > LIMITES_COMUNIDADE.CAPACIDADE_MAX) erros.capacidade = `No máximo ${LIMITES_COMUNIDADE.CAPACIDADE_MAX}.`;
  if (String(descricao ?? '').trim().length > LIMITES_COMUNIDADE.EVENTO_DESCRICAO_MAX) erros.descricao = `No máximo ${LIMITES_COMUNIDADE.EVENTO_DESCRICAO_MAX} caracteres.`;
  return erros;
}

/** Evento de exemplo (convidado/demo) ou real? Os de exemplo têm ids simples e não existem no servidor. */
export const eEventoReal = id => typeof id === 'string' && id.includes('-e') && id.length >= 12;

/** ms UTC -> { dataTexto: '2026-11-11', horaTexto: '07:00' } em hora de Luanda (o inverso de `dataHoraParaMs`). */
export function msParaDataHora(ms) {
  if (!Number.isFinite(ms)) return { dataTexto: '', horaTexto: '' };
  const d = new Date(ms + 3600 * 1000);
  const p = v => String(v).padStart(2, '0');
  return { dataTexto: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`, horaTexto: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` };
}

/** "11/11 às 07:00" em hora de Luanda. */
export function quandoEmLuanda(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 3600 * 1000);
  const p = v => String(v).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} às ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** Texto do estado em que o utilizador está relativamente ao evento. */
export function textoEstadoInscricao(e) {
  if (!e?.inscrito) return null;
  if (e.presente) return e.pontosCreditados > 0 ? `Presença confirmada · +${e.pontosCreditados} pontos` : 'Presença confirmada';
  if (e.estadoInscricao === ESTADO_INSCRICAO.PENDENTE) return e.aguardaPagamento ? 'A aguardar pagamento' : 'Inscrição pendente de aprovação';
  return e.pago ? 'Inscrição paga' : 'Inscrito';
}

export default {
  LIMITES_COMUNIDADE, PAPEL_KAMONE, ROTULO_PAPEL, normalizarCodigoMatanga, converterMatanga, converterKamone, ordenarKamones, accoesSobreKamone,
  accaoPrincipalMatanga, validarFormularioMatanga, converterEvento, converterInscrito, vagasLivres, accaoPrincipalEvento, validarFormularioEvento,
  dataHoraParaMs, quandoEmLuanda, textoEstadoInscricao, formatarPreco, validarPreco, inscricoesPagasFechadas, podePedirReembolsoEvento,
};
