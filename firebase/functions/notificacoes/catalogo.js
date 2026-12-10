'use strict';

/**
 * Catálogo das notificações (Fase 8): é aqui, e SÓ aqui, que se acrescenta um tipo novo (as Fases 9-13
 * acrescentam os seus: convite para Matanga, evento, recompensa, pagamento).
 *
 * Cada tipo define:
 *   preferencia  chave de `utilizadores/{uid}.preferencias` que o utilizador pode desligar (null = não se
 *                desliga: avisos da conta). Desligada => NEM entrada na lista NEM push.
 *   canal        canal Android (e `thread-id` no iOS). Os ids têm de coincidir com src/services/notificacoesCanais.js
 *                na app (e com o AndroidManifest): o utilizador também os pode silenciar nas definições do telemóvel.
 *   ecra         identificador LÓGICO do destino ao tocar (a app traduz em src/utils/notificacoesLigacao.js).
 *                Não são nomes de rotas: o servidor não depende da navegação da app.
 *   parametros   campos do `dados` que seguem como parâmetros do destino.
 *   texto(dados) { titulo, mensagem }
 *
 * A preferência geral `notificacoesPush` liga/desliga só o PUSH (a lista na app mantém-se).
 * Preferências em falta (contas antigas, ou as acrescentadas depois) valem o valor por omissão (true).
 */
const TIPO = {
  PEDIDO_AMIZADE: 'PEDIDO_AMIZADE',
  AMIZADE_ACEITE: 'AMIZADE_ACEITE',
  ACTIVIDADE_AMIGO: 'ACTIVIDADE_AMIGO',
  KULE: 'KULE',
  DICA: 'DICA',
  DESAFIO_CONCLUIDO: 'DESAFIO_CONCLUIDO',
  CONQUISTA_NOVA: 'CONQUISTA_NOVA',
  ACTIVIDADE_SINALIZADA: 'ACTIVIDADE_SINALIZADA',
  ACTIVIDADE_APROVADA: 'ACTIVIDADE_APROVADA',
  BENEFICIO: 'BENEFICIO',
  COMUNICADO: 'COMUNICADO',
  // Fase 9 - Matanga e eventos
  CONVITE_MATANGA: 'CONVITE_MATANGA',
  PEDIDO_ENTRADA_MATANGA: 'PEDIDO_ENTRADA_MATANGA',
  PEDIDO_MATANGA_ACEITE: 'PEDIDO_MATANGA_ACEITE',
  EVENTO_LEMBRETE: 'EVENTO_LEMBRETE',
  EVENTO_CANCELADO: 'EVENTO_CANCELADO',
  EVENTO_ALTERADO: 'EVENTO_ALTERADO',
  INSCRICAO_EVENTO_ACEITE: 'INSCRICAO_EVENTO_ACEITE',
  PRESENCA_EVENTO: 'PRESENCA_EVENTO',
  // Fase 10 - Fezada
  BENEFICIO_DESBLOQUEADO: 'BENEFICIO_DESBLOQUEADO',
  RESGATE_A_EXPIRAR: 'RESGATE_A_EXPIRAR',
  RESGATE_UTILIZADO: 'RESGATE_UTILIZADO',
  RESGATE_EXPIRADO: 'RESGATE_EXPIRADO',
  RESGATE_CANCELADO: 'RESGATE_CANCELADO',
  // Fase 11 - Pagamentos
  PAGAMENTO_CONFIRMADO: 'PAGAMENTO_CONFIRMADO',
  PAGAMENTO_RECUSADO: 'PAGAMENTO_RECUSADO',
  PAGAMENTO_EXPIRADO: 'PAGAMENTO_EXPIRADO',
  COMPROVATIVO_REJEITADO: 'COMPROVATIVO_REJEITADO',
  REEMBOLSO_CONCLUIDO: 'REEMBOLSO_CONCLUIDO',
  REEMBOLSO_REJEITADO: 'REEMBOLSO_REJEITADO',
  // Fase 13 - Eventos pagos
  REPASSE_LIQUIDADO: 'REPASSE_LIQUIDADO',
  // Fase 14 - Convites
  CONVITE_RECOMPENSADO: 'CONVITE_RECOMPENSADO',
  CONVITE_BONUS: 'CONVITE_BONUS',
  // Fase 12 - Subscrição
  SUBSCRICAO_A_EXPIRAR: 'SUBSCRICAO_A_EXPIRAR',
  SUBSCRICAO_EXPIRADA: 'SUBSCRICAO_EXPIRADA',
  SUBSCRICAO_CANCELADA: 'SUBSCRICAO_CANCELADA',
};

const CANAL = {
  AMIGOS: 'amigos',
  INTERACCOES: 'interaccoes',
  DESAFIOS: 'desafios',
  CONTA: 'conta',
  NOVIDADES: 'novidades',
  COMUNIDADE: 'comunidade',
};

/** Destinos (identificadores lógicos) que a app sabe abrir. */
const ECRA = {
  PEDIDOS_AMIZADE: 'PEDIDOS_AMIZADE',
  PERFIL_UTILIZADOR: 'PERFIL_UTILIZADOR',
  PUBLICACAO: 'PUBLICACAO',
  DETALHE_DESAFIO: 'DETALHE_DESAFIO',
  CONQUISTAS: 'CONQUISTAS',
  DETALHE_ACTIVIDADE: 'DETALHE_ACTIVIDADE',
  FEZADA: 'FEZADA',
  INICIO: 'INICIO',
  NOTIFICACOES: 'NOTIFICACOES',
  DETALHE_CLUBE: 'DETALHE_CLUBE',
  DETALHE_EVENTO: 'DETALHE_EVENTO',
  DETALHE_RECOMPENSA: 'DETALHE_RECOMPENSA',
  DETALHE_RESGATE: 'DETALHE_RESGATE',
  MEUS_RESGATES: 'MEUS_RESGATES',
  ESTADO_PAGAMENTO: 'ESTADO_PAGAMENTO',
  SUBSCRICAO: 'SUBSCRICAO',
  CONVIDAR_AMIGOS: 'CONVIDAR_AMIGOS',
};

/** Destinos que um comunicado do back-office pode apontar (lista fechada: nunca texto livre). */
const ECRAS_COMUNICADO = [ECRA.INICIO, ECRA.FEZADA, ECRA.CONQUISTAS, ECRA.NOTIFICACOES];

/** Preferências que governam notificações (espelham PREFERENCIAS_OMISSAO na app e `preferenciasValidas` nas regras). */
const PREFERENCIA = {
  PUSH: 'notificacoesPush',
  AMIGOS: 'notificacoesAmigos',
  INTERACCOES: 'notificacoesInteraccoes',
  DESAFIOS: 'notificacoesDesafios',
  BENEFICIOS: 'notificarBeneficios',
  COMUNIDADE: 'notificacoesComunidade',
};

const LIMITES = {
  TITULO: 60,
  MENSAGEM: 160,
  MAX_PARAMETRO: 200,
  /** A lista de cada utilizador esquece as notificações passado este tempo (TTL do Firestore em `expiraEm`). */
  RETENCAO_DIAS: 90,
  /** Amigos/seguidores avisados por cada actividade concluída (protege de um perfil com milhares de seguidores). */
  MAX_DESTINATARIOS_ACTIVIDADE: 200,
  /** Tokens sem actividade há mais do que isto deixam de receber push (o FCM expira-os aos 270 dias). */
  TOKEN_INACTIVO_DIAS: 60,
};

const nomeCurto = nome => {
  const t = String(nome ?? '').trim().replace(/\s+/g, ' ');
  return t || 'Alguém';
};
const cortar = (texto, max) => {
  const t = String(texto ?? '').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

// Mesmas palavras que a app (src/utils/actividadeTextos.js).
const NOME_NA_FRASE = { CORRIDA: 'kibidi', CICLISMO: 'pedalada', CAMINHADA: 'matutinar' };
const nomeNaFrase = tipo => NOME_NA_FRASE[tipo] ?? 'actividade';

const formatarKm = km => (Number.isFinite(km) ? `${(Math.round(km * 100) / 100).toLocaleString('pt-PT', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} km` : null);
const formatarDuracao = seg => {
  if (!Number.isFinite(seg) || seg <= 0) return null;
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = Math.floor(seg % 60);
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};

// Os mesmos textos que o ecrã de actividade sinalizada mostra (src/components/AvisoFraude.js), em forma curta.
const MOTIVOS_SINALIZACAO = {
  velocidade_impossivel: 'velocidade impossível para a modalidade',
  gps_inconsistente: 'sinal de GPS inconsistente',
  distancia_incompativel: 'distância incompatível com o tempo',
  teletransporte: 'saltos bruscos no percurso',
  fake_gps: 'localização simulada',
  actividade_duplicada: 'actividade duplicada',
  manipulacao_ficheiro: 'dados do percurso inconsistentes',
  padrao_anormal: 'padrão de movimento anormal',
  sobreposicao_temporal: 'sobrepõe-se a outra actividade',
  revisao_administrador: 'rejeitada na revisão da equipa',
};
const textoMotivos = motivos => {
  const lista = [...new Set((Array.isArray(motivos) ? motivos : []).map(m => MOTIVOS_SINALIZACAO[m] ?? null).filter(Boolean))];
  return lista.length ? lista.slice(0, 2).join('; ') : 'foi sinalizada para revisão';
};

/** Data/hora em Luanda (UTC+1, sem hora de verão): "11/11 às 07:00". */
/** 1500 -> «1 500 Kz» (espaço fino não separável, como na app). */
const formatarKz = valor => `${String(Math.round(Number(valor) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0')}\u00A0Kz`;

function quandoEmLuanda(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 3600 * 1000);
  const p = v => String(v).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} às ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** Só o dia e o mês em Luanda: "12/11". */
function dataEmLuanda(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 3600 * 1000);
  const p = v => String(v).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`;
}

const DEFINICOES = {
  [TIPO.PEDIDO_AMIZADE]: {
    preferencia: PREFERENCIA.AMIGOS,
    canal: CANAL.AMIGOS,
    ecra: ECRA.PEDIDOS_AMIZADE,
    texto: d => ({ titulo: 'Novo pedido de amizade', mensagem: `${nomeCurto(d.nome)} quer ser teu amigo.` }),
  },
  [TIPO.AMIZADE_ACEITE]: {
    preferencia: PREFERENCIA.AMIGOS,
    canal: CANAL.AMIGOS,
    ecra: ECRA.PERFIL_UTILIZADOR,
    parametros: ['utilizadorId'],
    texto: d => ({ titulo: 'Pedido aceite', mensagem: `${nomeCurto(d.nome)} aceitou o teu pedido de amizade.` }),
  },
  [TIPO.ACTIVIDADE_AMIGO]: {
    preferencia: PREFERENCIA.AMIGOS,
    canal: CANAL.AMIGOS,
    ecra: ECRA.PUBLICACAO,
    parametros: ['publicacaoId'],
    texto: d => ({
      titulo: `${nomeCurto(d.nome)} acabou de concluir uma ${nomeNaFrase(d.tipoActividade)}`,
      mensagem: [formatarKm(d.distanciaKm), formatarDuracao(d.duracaoSeg)].filter(Boolean).join(' · ') || 'Vê a actividade.',
    }),
  },
  [TIPO.KULE]: {
    preferencia: PREFERENCIA.INTERACCOES,
    canal: CANAL.INTERACCOES,
    ecra: ECRA.PUBLICACAO,
    parametros: ['publicacaoId'],
    texto: d => ({ titulo: 'Novo kule', mensagem: `${nomeCurto(d.nome)} deu kule à tua publicação.` }),
  },
  [TIPO.DICA]: {
    preferencia: PREFERENCIA.INTERACCOES,
    canal: CANAL.INTERACCOES,
    ecra: ECRA.PUBLICACAO,
    parametros: ['publicacaoId'],
    texto: d => ({ titulo: `${nomeCurto(d.nome)} deixou uma dica`, mensagem: cortar(d.excerto, 100) || 'Vê o comentário.' }),
  },
  [TIPO.DESAFIO_CONCLUIDO]: {
    preferencia: PREFERENCIA.DESAFIOS,
    canal: CANAL.DESAFIOS,
    ecra: ECRA.DETALHE_DESAFIO,
    parametros: ['desafioId'],
    texto: d => ({
      titulo: 'Desafio concluído!',
      mensagem: Number(d.pontos) > 0
        ? `Concluíste “${cortar(d.titulo, 60)}” e ganhaste ${Math.round(Number(d.pontos))} pontos.`
        : `Concluíste “${cortar(d.titulo, 60)}”.`,
    }),
  },
  [TIPO.CONQUISTA_NOVA]: {
    preferencia: PREFERENCIA.DESAFIOS,
    canal: CANAL.DESAFIOS,
    ecra: ECRA.CONQUISTAS,
    texto: d => ({ titulo: 'Nova conquista!', mensagem: `Desbloqueaste “${cortar(d.titulo, 60)}”.` }),
  },
  // Fase 9 - Matanga e eventos. Desligam-se com `notificacoesComunidade`.
  [TIPO.CONVITE_MATANGA]: {
    preferencia: PREFERENCIA.COMUNIDADE,
    canal: CANAL.COMUNIDADE,
    ecra: ECRA.DETALHE_CLUBE,
    parametros: ['matangaId'],
    texto: d => ({ titulo: 'Convite para uma Matanga', mensagem: `${nomeCurto(d.nome)} convidou-te para a Matanga “${cortar(d.matangaNome, 50)}”.` }),
  },
  [TIPO.PEDIDO_ENTRADA_MATANGA]: {
    preferencia: PREFERENCIA.COMUNIDADE,
    canal: CANAL.COMUNIDADE,
    ecra: ECRA.DETALHE_CLUBE,
    parametros: ['matangaId'],
    texto: d => ({ titulo: 'Pedido para entrar na Matanga', mensagem: `${nomeCurto(d.nome)} quer entrar em “${cortar(d.matangaNome, 50)}”.` }),
  },
  [TIPO.PEDIDO_MATANGA_ACEITE]: {
    preferencia: PREFERENCIA.COMUNIDADE,
    canal: CANAL.COMUNIDADE,
    ecra: ECRA.DETALHE_CLUBE,
    parametros: ['matangaId'],
    texto: d => ({ titulo: 'Já és Kamone!', mensagem: `O teu pedido para entrar em “${cortar(d.matangaNome, 50)}” foi aceite.` }),
  },
  [TIPO.EVENTO_LEMBRETE]: {
    preferencia: PREFERENCIA.COMUNIDADE,
    canal: CANAL.COMUNIDADE,
    ecra: ECRA.DETALHE_EVENTO,
    parametros: ['eventoId'],
    texto: d => ({
      titulo: d.janela === 'H1' ? 'O teu evento começa daqui a pouco' : 'Amanhã tens um evento',
      mensagem: `“${cortar(d.titulo, 50)}” · ${d.quando}${d.local ? ` · ${cortar(d.local, 40)}` : ''}`,
    }),
  },
  [TIPO.EVENTO_CANCELADO]: {
    preferencia: PREFERENCIA.COMUNIDADE,
    canal: CANAL.COMUNIDADE,
    ecra: ECRA.DETALHE_EVENTO,
    parametros: ['eventoId'],
    texto: d => ({
      titulo: 'Evento cancelado',
      // Fase 13: quem já pagou sabe logo que vai ser reembolsado; quem só tinha a referência, que não paga nada.
      mensagem: `“${cortar(d.titulo, 50)}” foi cancelado${d.motivo ? `: ${cortar(d.motivo, 70)}` : '.'}${d.reembolso === true ? ' Vamos reembolsar o valor da inscrição.' : ''}`,
    }),
  },
  [TIPO.EVENTO_ALTERADO]: {
    preferencia: PREFERENCIA.COMUNIDADE,
    canal: CANAL.COMUNIDADE,
    ecra: ECRA.DETALHE_EVENTO,
    parametros: ['eventoId'],
    texto: d => ({ titulo: 'Evento alterado', mensagem: `“${cortar(d.titulo, 50)}” mudou: ${d.quando}${d.local ? ` · ${cortar(d.local, 40)}` : ''}` }),
  },
  [TIPO.INSCRICAO_EVENTO_ACEITE]: {
    preferencia: PREFERENCIA.COMUNIDADE,
    canal: CANAL.COMUNIDADE,
    ecra: ECRA.DETALHE_EVENTO,
    parametros: ['eventoId'],
    texto: d => ({ titulo: 'Inscrição confirmada', mensagem: `O organizador aceitou a tua inscrição em “${cortar(d.titulo, 60)}”.` }),
  },
  [TIPO.PRESENCA_EVENTO]: {
    preferencia: PREFERENCIA.COMUNIDADE,
    canal: CANAL.COMUNIDADE,
    ecra: ECRA.DETALHE_EVENTO,
    parametros: ['eventoId'],
    texto: d => ({
      titulo: 'Presença confirmada!',
      mensagem: Number(d.pontos) > 0 ? `Ganhaste ${Math.round(Number(d.pontos))} pontos por participares em “${cortar(d.titulo, 50)}”.` : `A tua presença em “${cortar(d.titulo, 60)}” ficou registada.`,
    }),
  },
  // Fase 10 - Fezada. «Novo benefício desbloqueado» e o aviso de expiração desligam-se com `notificarBeneficios` (o interruptor
  // da Fezada). Os avisos sobre o ESTADO de um resgate (usado, expirado, cancelado com estorno) não se desligam: é dinheiro (pontos).
  [TIPO.BENEFICIO_DESBLOQUEADO]: {
    preferencia: PREFERENCIA.BENEFICIOS,
    canal: CANAL.NOVIDADES,
    ecra: ECRA.DETALHE_RECOMPENSA,
    parametros: ['recompensaId'],
    texto: d => ({
      titulo: 'Novo benefício desbloqueado!',
      mensagem: `Já tens pontos para “${cortar(d.titulo, 50)}”${d.parceiroNome ? ` (${cortar(d.parceiroNome, 30)})` : ''}${Number(d.outros) > 0 ? ` e mais ${Math.round(Number(d.outros))}` : ''}. Vai à Fezada.`,
    }),
  },
  [TIPO.RESGATE_A_EXPIRAR]: {
    preferencia: PREFERENCIA.BENEFICIOS,
    canal: CANAL.NOVIDADES,
    ecra: ECRA.DETALHE_RESGATE,
    parametros: ['resgateId'],
    texto: d => ({
      titulo: 'O teu resgate está quase a expirar',
      mensagem: `“${cortar(d.titulo, 50)}” expira ${d.quando ? `a ${d.quando}` : 'em breve'}. Mostra o código ao parceiro antes disso.`,
    }),
  },
  [TIPO.RESGATE_UTILIZADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.DETALHE_RESGATE,
    parametros: ['resgateId'],
    texto: d => ({ titulo: 'Resgate validado', mensagem: `Usaste “${cortar(d.titulo, 60)}”${d.parceiroNome ? ` em ${cortar(d.parceiroNome, 30)}` : ''}. Aproveita!` }),
  },
  [TIPO.RESGATE_EXPIRADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.DETALHE_RESGATE,
    parametros: ['resgateId'],
    texto: d => ({ titulo: 'Resgate expirado', mensagem: `“${cortar(d.titulo, 60)}” expirou sem ser usado. Os pontos não são devolvidos.` }),
  },
  [TIPO.RESGATE_CANCELADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.DETALHE_RESGATE,
    parametros: ['resgateId'],
    texto: d => ({
      titulo: 'Resgate cancelado',
      mensagem: `A equipa cancelou “${cortar(d.titulo, 50)}” e devolveu-te ${Math.round(Number(d.pontos) || 0)} pontos${d.motivo ? `: ${cortar(d.motivo, 70)}` : '.'}`,
    }),
  },
  // Fase 11 - pagamentos. Avisos da conta (dinheiro): não se desligam. O push respeita `notificacoesPush`.
  [TIPO.PAGAMENTO_CONFIRMADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.ESTADO_PAGAMENTO,
    parametros: ['pagamentoId'],
    texto: d => ({ titulo: 'Pagamento confirmado', mensagem: `Recebemos o teu pagamento de ${formatarKz(d.valor)} (${cortar(d.titulo, 50)}). Obrigado!` }),
  },
  [TIPO.PAGAMENTO_RECUSADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.ESTADO_PAGAMENTO,
    parametros: ['pagamentoId'],
    texto: d => ({ titulo: 'Pagamento recusado', mensagem: `O pagamento de “${cortar(d.titulo, 50)}” não foi concluído${d.motivo ? `: ${cortar(d.motivo, 80)}` : '.'} Não foi cobrado nada.` }),
  },
  [TIPO.PAGAMENTO_EXPIRADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.ESTADO_PAGAMENTO,
    parametros: ['pagamentoId'],
    texto: d => ({
      titulo: 'Pagamento expirado',
      mensagem: d.origem === 'EVENTO'
        ? `Passou o prazo para pagar “${cortar(d.titulo, 50)}”: a vaga foi libertada. Não foi cobrado nada. Se ainda houver vagas, podes inscrever-te de novo.`
        : `Passou o prazo para pagar “${cortar(d.titulo, 50)}”. Não foi cobrado nada: podes tentar de novo.`,
    }),
  },
  [TIPO.COMPROVATIVO_REJEITADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.ESTADO_PAGAMENTO,
    parametros: ['pagamentoId'],
    texto: d => ({ titulo: 'Comprovativo rejeitado', mensagem: `A equipa não aceitou o comprovativo${d.motivo ? `: ${cortar(d.motivo, 90)}` : '.'} Envia outro para concluir o pagamento.` }),
  },
  [TIPO.REEMBOLSO_CONCLUIDO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.ESTADO_PAGAMENTO,
    parametros: ['pagamentoId'],
    texto: d => ({ titulo: 'Reembolso concluído', mensagem: `Devolvemos ${formatarKz(d.valor)} de “${cortar(d.titulo, 50)}”. Pode demorar alguns dias a aparecer na tua conta.` }),
  },
  // Fase 13 - o organizador recebe o repasse do evento (transferência feita pela equipa).
  [TIPO.REPASSE_LIQUIDADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.DETALHE_EVENTO,
    parametros: ['eventoId'],
    texto: d => ({ titulo: 'Repasse efectuado', mensagem: `Transferimos ${formatarKz(d.valor)} das inscrições de “${cortar(d.titulo, 50)}” para a tua conta.` }),
  },
  [TIPO.REEMBOLSO_REJEITADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.ESTADO_PAGAMENTO,
    parametros: ['pagamentoId'],
    texto: d => ({ titulo: 'Pedido de reembolso recusado', mensagem: `Não foi possível reembolsar “${cortar(d.titulo, 50)}”${d.motivo ? `: ${cortar(d.motivo, 90)}` : '.'}` }),
  },
  // Fase 14 - convites: a recompensa foi paga (a 1.ª actividade válida do convidado). Avisos da conta: não se desligam; o push
  // respeita `notificacoesPush`. Abrem o ecrã Convidar amigos, onde se vê o resumo.
  [TIPO.CONVITE_RECOMPENSADO]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.CONVIDAR_AMIGOS,
    texto: d => ({ titulo: 'O teu convite deu frutos', mensagem: `${cortar(nomeCurto(d.nome), 30)} fez a primeira actividade e ganhaste ${d.pontos} pontos.` }),
  },
  [TIPO.CONVITE_BONUS]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.CONVIDAR_AMIGOS,
    texto: d => ({ titulo: 'Bónus de boas-vindas', mensagem: `Ganhaste ${d.pontos} pontos pelo convite de ${cortar(nomeCurto(d.nome), 30)}. Continua a mexer-te!` }),
  },
  // Fase 12 - subscrição. Avisos da conta (serviço pago): não se desligam; o push respeita `notificacoesPush`. Abrem o ecrã Subscrição,
  // onde se renova. O motivo interno de um cancelamento pela equipa NUNCA vai no texto (fica na auditoria do back-office).
  [TIPO.SUBSCRICAO_A_EXPIRAR]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.SUBSCRICAO,
    texto: d => ({ titulo: 'A tua subscrição está quase a acabar', mensagem: `O plano “${cortar(d.planoNome, 40)}” termina a ${d.fim}. Renova para não perderes os benefícios.` }),
  },
  [TIPO.SUBSCRICAO_EXPIRADA]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.SUBSCRICAO,
    texto: d => ({ titulo: 'Subscrição expirada', mensagem: `O plano “${cortar(d.planoNome, 40)}” terminou e os anúncios voltaram. Renova quando quiseres.` }),
  },
  [TIPO.SUBSCRICAO_CANCELADA]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.SUBSCRICAO,
    texto: d => ({ titulo: 'Subscrição cancelada', mensagem: `A equipa cancelou o teu plano “${cortar(d.planoNome, 40)}”. Se achas que foi engano, fala connosco.` }),
  },
  // Avisos da conta: não se desligam (o utilizador tem de saber porque não recebeu pontos). O push respeita `notificacoesPush`.
  [TIPO.ACTIVIDADE_SINALIZADA]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.DETALHE_ACTIVIDADE,
    parametros: ['actividadeId'],
    texto: d => ({
      titulo: 'Actividade sinalizada',
      mensagem: `A tua actividade “${cortar(d.titulo, 50) || 'sem título'}” não somou pontos: ${textoMotivos(d.motivos)}.`,
    }),
  },
  [TIPO.ACTIVIDADE_APROVADA]: {
    preferencia: null,
    canal: CANAL.CONTA,
    ecra: ECRA.DETALHE_ACTIVIDADE,
    parametros: ['actividadeId'],
    texto: d => ({
      titulo: 'Actividade aprovada',
      mensagem: `A equipa aprovou “${cortar(d.titulo, 50) || 'a tua actividade'}” e os pontos foram creditados.`,
    }),
  },
  // Enviados pelo back-office (Fase 8) - a Fezada (Fase 10) passa a usar BENEFICIO.
  [TIPO.BENEFICIO]: {
    preferencia: PREFERENCIA.BENEFICIOS,
    canal: CANAL.NOVIDADES,
    ecra: ECRA.FEZADA,
    texto: d => ({ titulo: cortar(d.titulo, LIMITES.TITULO), mensagem: cortar(d.mensagem, LIMITES.MENSAGEM) }),
  },
  [TIPO.COMUNICADO]: {
    preferencia: null,
    canal: CANAL.NOVIDADES,
    ecra: ECRA.NOTIFICACOES,
    texto: d => ({ titulo: cortar(d.titulo, LIMITES.TITULO), mensagem: cortar(d.mensagem, LIMITES.MENSAGEM) }),
  },
};

const definicaoDe = tipo => DEFINICOES[tipo] ?? null;
const TIPOS = Object.keys(DEFINICOES);

/** O utilizador quer receber este tipo? (em falta = sim) */
function tipoPermitido(preferencias, tipo) {
  const def = definicaoDe(tipo);
  if (!def) return false;
  if (!def.preferencia) return true;
  return preferencias?.[def.preferencia] !== false;
}

/** O utilizador quer push? (em falta = sim) */
const pushPermitido = preferencias => preferencias?.[PREFERENCIA.PUSH] !== false;

/** FCM só aceita `data` com valores em texto. */
function textoSeguro(v) {
  if (v == null) return null;
  const t = String(v);
  return t.length > LIMITES.MAX_PARAMETRO ? t.slice(0, LIMITES.MAX_PARAMETRO) : t;
}

module.exports = {
  TIPO, TIPOS, CANAL, ECRA, ECRAS_COMUNICADO, PREFERENCIA, LIMITES, MOTIVOS_SINALIZACAO,
  definicaoDe, tipoPermitido, pushPermitido, textoSeguro, textoMotivos, nomeNaFrase, cortar, quandoEmLuanda, dataEmLuanda, formatarKz,
};
