/** Como se desenha cada tipo de notificação (ícone e tom). Os tipos são os de functions/notificacoes/catalogo.js. */
const POR_TIPO = {
  PEDIDO_AMIZADE: { icone: 'user-plus', tom: 'primary' },
  AMIZADE_ACEITE: { icone: 'user-check', tom: 'primary' },
  ACTIVIDADE_AMIGO: { icone: 'activity', tom: 'primary' },
  KULE: { icone: 'heart', tom: 'primary' },
  DICA: { icone: 'message-circle', tom: 'primary' },
  DESAFIO_CONCLUIDO: { icone: 'flag', tom: 'success' },
  CONQUISTA_NOVA: { icone: 'award', tom: 'success' },
  ACTIVIDADE_SINALIZADA: { icone: 'alert-triangle', tom: 'warning' },
  ACTIVIDADE_APROVADA: { icone: 'check-circle', tom: 'success' },
  BENEFICIO: { icone: 'gift', tom: 'primary' },
  COMUNICADO: { icone: 'bell', tom: 'primary' },
  CONVITE_MATANGA: { icone: 'users', tom: 'primary' },
  PEDIDO_ENTRADA_MATANGA: { icone: 'user-plus', tom: 'primary' },
  PEDIDO_MATANGA_ACEITE: { icone: 'user-check', tom: 'success' },
  EVENTO_LEMBRETE: { icone: 'clock', tom: 'primary' },
  EVENTO_CANCELADO: { icone: 'x-circle', tom: 'warning' },
  EVENTO_ALTERADO: { icone: 'calendar', tom: 'warning' },
  INSCRICAO_EVENTO_ACEITE: { icone: 'check-circle', tom: 'success' },
  PRESENCA_EVENTO: { icone: 'map-pin', tom: 'success' },
  // Fase 10 - Fezada
  BENEFICIO_DESBLOQUEADO: { icone: 'gift', tom: 'success' },
  RESGATE_A_EXPIRAR: { icone: 'clock', tom: 'warning' },
  RESGATE_UTILIZADO: { icone: 'check-circle', tom: 'success' },
  RESGATE_EXPIRADO: { icone: 'x-circle', tom: 'warning' },
  RESGATE_CANCELADO: { icone: 'rotate-ccw', tom: 'primary' },
  // Fase 11 - pagamentos
  PAGAMENTO_CONFIRMADO: { icone: 'check-circle', tom: 'success' },
  PAGAMENTO_RECUSADO: { icone: 'alert-circle', tom: 'warning' },
  PAGAMENTO_EXPIRADO: { icone: 'clock', tom: 'warning' },
  COMPROVATIVO_REJEITADO: { icone: 'file-text', tom: 'warning' },
  REEMBOLSO_CONCLUIDO: { icone: 'rotate-ccw', tom: 'success' },
  REEMBOLSO_REJEITADO: { icone: 'x-circle', tom: 'primary' },
  // Fase 13 - eventos pagos
  REPASSE_LIQUIDADO: { icone: 'check-circle', tom: 'success' },
  // Fase 14 - convites
  CONVITE_RECOMPENSADO: { icone: 'user-plus', tom: 'success' },
  CONVITE_BONUS: { icone: 'gift', tom: 'success' },
  // Fase 12 - subscrição
  SUBSCRICAO_A_EXPIRAR: { icone: 'clock', tom: 'warning' },
  SUBSCRICAO_EXPIRADA: { icone: 'x-circle', tom: 'warning' },
  SUBSCRICAO_CANCELADA: { icone: 'slash', tom: 'primary' },
  // Tipos da lista de demonstração (antes da Fase 8).
  CONQUISTA: { icone: 'award', tom: 'success' },
  AMIZADE: { icone: 'user-plus', tom: 'primary' },
  DESAFIO: { icone: 'flag', tom: 'primary' },
};

export const apresentacaoDe = tipo => POR_TIPO[tipo] ?? POR_TIPO.COMUNICADO;
