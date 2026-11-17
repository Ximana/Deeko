/** Valores permitidos - espelham functions/admin/esquemas.js e a app (src/utils/dadosSimulados.js). */
export const TIPOS_DESAFIO = {
  DISTANCIA: { rotulo: 'Distância', unidade: 'km', inteiro: false },
  NUMERO_ACTIVIDADES: { rotulo: 'Número de actividades', unidade: 'actividades', inteiro: true },
  TEMPO_ACTIVO: { rotulo: 'Tempo activo', unidade: 'min', inteiro: true },
};
export const AMBITOS = { INDIVIDUAL: 'Individual', EQUIPA: 'Equipa' };
export const CATEGORIAS_PARCEIRO = {
  DESPORTO: 'Material desportivo', CALCADO: 'Calçado e corrida', CICLISMO: 'Ciclismo',
  GINASIO: 'Ginásio e fitness', ALIMENTACAO: 'Nutrição e hidratação', SAUDE: 'Saúde e recuperação',
};
export const CATEGORIAS_RECOMPENSA = { DESCONTOS: 'Descontos', ALIMENTACAO: 'Alimentação', SAUDE: 'Saúde' };
export const TIPOS_CONQUISTA = {
  TOTAL_ACTIVIDADES: { rotulo: 'Número de actividades', unidade: 'actividades', inteiro: true },
  DISTANCIA_TOTAL: { rotulo: 'Distância acumulada', unidade: 'km', inteiro: false },
  DISTANCIA_ACTIVIDADE: { rotulo: 'Distância numa só actividade', unidade: 'km', inteiro: false },
  SEQUENCIA_DIAS: { rotulo: 'Dias seguidos com actividade', unidade: 'dias', inteiro: true },
  DESAFIOS_CONCLUIDOS: { rotulo: 'Desafios concluídos', unidade: 'desafios', inteiro: true },
};
/** Ícones (Feather) que a app sabe desenhar - espelha functions/desafios/modelo.js. */
export const CATEGORIAS_CONQUISTA = { BRONZE: 'Bronze', PRATA: 'Prata', OURO: 'Ouro', ESPECIAL: 'Especial' };
export const ICONES_CONQUISTA = [
  'flag', 'zap', 'map', 'map-pin', 'sunrise', 'sun', 'moon', 'award', 'target', 'star', 'heart', 'trending-up',
  'clock', 'calendar', 'compass', 'navigation', 'shield', 'thumbs-up', 'activity', 'users', 'gift', 'bar-chart-2',
  'anchor', 'feather', 'coffee', 'smile',
];
export const ESTADOS_CONQUISTA = { RASCUNHO: 'Rascunho', ACTIVO: 'Activa', INACTIVO: 'Inactiva' };
export const ESTADOS_DESAFIO = { RASCUNHO: 'Rascunho', ACTIVO: 'Activo', ARQUIVADO: 'Arquivado' };
export const ESTADOS_RECOMPENSA = { RASCUNHO: 'Rascunho', ACTIVO: 'Activa', INACTIVO: 'Inactiva' };
export const ESTADOS_SIMPLES = { ACTIVO: 'Activo', INACTIVO: 'Inactivo' };
/** Subscrição do utilizador (Fase 12): espelha functions/subscricao/modelo.js. */
export const ESTADOS_SUBSCRICAO = { ACTIVA: 'Activa', EXPIRADA: 'Expirada', CANCELADA: 'Cancelada' };
export const TOM_SUBSCRICAO = { ACTIVA: 'ok', EXPIRADA: 'aviso', CANCELADA: '' };

export const PAPEIS = {
  admin: { rotulo: 'Administrador', ajuda: 'Tudo: regras de pontos, planos, subscrições, publicidade, desafios, equipa, utilizadores, pagamentos (comprovativos e reembolsos) e eventos pagos (organizadores, comissão, repasses).' },
  moderador: { rotulo: 'Moderador', ajuda: 'Actividades sinalizadas, denúncias de publicações/dicas/utilizadores e utilizadores (consultar/desactivar).' },
  parceiros: { rotulo: 'Parceiros', ajuda: 'Parceiros e recompensas.' },
};

/** Também o `balcao`, que não se atribui em «Equipa» (vem de ser operador de um parceiro): só para mostrar. */
export const ROTULO_PAPEL = { ...Object.fromEntries(Object.entries(PAPEIS).map(([k, v]) => [k, v.rotulo])), balcao: 'Balcão (parceiro)' };

export const ACCOES = {
  DESAFIO_CRIAR: 'Desafio criado', DESAFIO_EDITAR: 'Desafio editado', DESAFIO_ELIMINAR: 'Desafio eliminado',
  DESAFIO_RECONSTRUIR: 'Progresso de participante reconstruído',
  CONQUISTA_CRIAR: 'Conquista criada', CONQUISTA_EDITAR: 'Conquista editada', CONQUISTA_ELIMINAR: 'Conquista eliminada',
  PARCEIRO_CRIAR: 'Parceiro criado', PARCEIRO_EDITAR: 'Parceiro editado', PARCEIRO_ELIMINAR: 'Parceiro eliminado',
  RECOMPENSA_CRIAR: 'Recompensa criada', RECOMPENSA_EDITAR: 'Recompensa editada', RECOMPENSA_ELIMINAR: 'Recompensa eliminada',
  PLANO_CRIAR: 'Plano criado', PLANO_EDITAR: 'Plano editado',
  SUBSCRICAO_CANCELAR: 'Subscrição cancelada pela equipa',
  ANUNCIO_CRIAR: 'Anúncio criado', ANUNCIO_EDITAR: 'Anúncio editado', ANUNCIO_ELIMINAR: 'Anúncio eliminado',
  REGRAS_PONTUACAO_EDITAR: 'Regras de pontos editadas',
  PAPEIS_DEFINIR: 'Papéis alterados',
  UTILIZADOR_DESACTIVAR: 'Conta desactivada', UTILIZADOR_ACTIVAR: 'Conta reactivada', UTILIZADOR_CONSULTAR: 'Ficha consultada',
  PONTOS_AJUSTAR: 'Pontos ajustados', SALDO_CORRIGIR: 'Saldo corrigido',
  DENUNCIA_RESOLVER: 'Denúncia resolvida', RANKING_RECALCULAR: 'Ranking recalculado', RANKING_CONFERIR: 'Ranking conferido com o livro',
  COMUNICADO_ENVIAR: 'Comunicado enviado',
  RESGATE_CANCELAR: 'Resgate cancelado (pontos devolvidos)', OPERADOR_ADICIONAR: 'Operador de balcão adicionado', OPERADOR_REMOVER: 'Operador de balcão removido',
  MATANGA_MODERAR: 'Matanga moderada', EVENTO_CANCELAR: 'Evento cancelado pela moderação',
  PAGAMENTO_APROVAR_COMPROVATIVO: 'Comprovativo aprovado (pagamento confirmado)', PAGAMENTO_REJEITAR_COMPROVATIVO: 'Comprovativo rejeitado',
  PAGAMENTO_VER_COMPROVATIVO: 'Comprovativo consultado', PAGAMENTO_REVISTO: 'Pagamento dado por revisto', PAGAMENTO_RECONCILIAR: 'Pagamento reconciliado com o fornecedor',
  REEMBOLSO_CONCLUIR: 'Reembolso concluído', REEMBOLSO_REJEITAR: 'Pedido de reembolso recusado',
  ORGANIZADOR_DEFINIR: 'Organizador de eventos pagos definido', EVENTOS_PAGOS_CONFIGURAR: 'Comissão dos eventos pagos alterada',
  REPASSE_LIQUIDAR: 'Repasse liquidado ao organizador', REPASSE_RECALCULAR: 'Repasse recalculado',
  CONVITE_DECIDIR: 'Indicação de convite decidida', CONVITES_CONFIGURAR: 'Convites: recompensa e limites alterados', PESQUISA_RECONSTRUIR: 'Índice de pesquisa reconstruído',
  EVENTO_REEMBOLSOS_CONCLUIR: 'Reembolsos de um evento concluídos em lote', EVENTO_REEMBOLSOS_REPROCESSAR: 'Cancelamento de evento pago reprocessado',
  ACTIVIDADE_APROVAR: 'Actividade aprovada', ACTIVIDADE_REJEITAR: 'Actividade rejeitada', ACTIVIDADE_RECALCULAR: 'Actividade recalculada',
};

export const TIPOS_ENTIDADE_AUDITORIA = {
  regras: 'Regras de pontos', plano: 'Planos', desafio: 'Desafios', conquista: 'Conquistas', parceiro: 'Parceiros',
  recompensa: 'Recompensas', utilizador: 'Utilizadores', actividade: 'Actividades', denuncia: 'Denúncias', ranking: 'Ranking', comunicado: 'Comunicados', matanga: 'Matangas', evento: 'Eventos', organizador: 'Organizadores', repasse: 'Repasses', configuracao: 'Configuração', resgate: 'Resgates', pagamento: 'Pagamentos', subscricao: 'Subscrições', anuncio: 'Anúncios', indicacao: 'Convites', indice: 'Pesquisa',
};

/** Denúncias (Fase 7) - espelham functions/social/modelo.js. */
export const MOTIVOS_DENUNCIA = {
  SPAM: 'Spam ou publicidade', ASSEDIO: 'Assédio, ameaças ou bullying', ODIO: 'Discurso de ódio ou discriminação',
  IMPROPRIO: 'Nudez ou conteúdo impróprio', VIOLENCIA: 'Violência ou conteúdo perigoso', FALSO: 'Informação falsa ou perfil falso',
  FRAUDE: 'Batota ou fraude nos pontos', OUTRO: 'Outro motivo',
};
export const ALVOS_DENUNCIA = { PUBLICACAO: 'Publicação', COMENTARIO: 'Dica', UTILIZADOR: 'Utilizador', MATANGA: 'Matanga' };
export const DECISOES_DENUNCIA = { REMOVER: 'Conteúdo removido', MANTER: 'Mantido (sem infracção)' };
export const PERIODOS_RANKING = { semanal: 'Semanal', mensal: 'Mensal', geral: 'Geral' };

/** Matanga e eventos (Fase 9) - espelham functions/comunidade/modelo.js. */
export const ESTADOS_MATANGA = { ACTIVA: 'No ar', EM_REVISAO: 'Oculta (em revisão)', REMOVIDA: 'Removida' };
export const ESTADOS_EVENTO = { ACTIVO: 'Activo', CANCELADO: 'Cancelado' };
export const PAPEIS_KAMONE = { DONO: 'Dono', ADMIN: 'Administrador', MEMBRO: 'Kamone' };

/** Fezada (Fase 10) - espelha functions/fezada/modelo.js. */
export const ESTADOS_RESGATE = { ACTIVO: 'Por usar', UTILIZADO: 'Utilizado', CANCELADO: 'Cancelado', EXPIRADO: 'Expirado' };
export const TOM_RESGATE = { ACTIVO: 'info', UTILIZADO: 'ok', CANCELADO: 'aviso', EXPIRADO: '' };

/** Pagamentos (Fase 11) - espelham functions/pagamentos/modelo.js. EM_ANALISE é «PENDENTE com comprovativo por decidir» (ver lib/pagamentos.js). */
export const ESTADOS_PAGAMENTO = { PENDENTE: 'Por pagar', EM_ANALISE: 'Em validação', PAGO: 'Pago', RECUSADO: 'Recusado', EXPIRADO: 'Expirado', CANCELADO: 'Cancelado' };
export const TOM_PAGAMENTO = { PENDENTE: 'info', EM_ANALISE: 'aviso', PAGO: 'ok', RECUSADO: 'perigo', EXPIRADO: '', CANCELADO: '' };
export const METODOS_PAGAMENTO = { MULTICAIXA_EXPRESS: 'Multicaixa Express', REFERENCIA: 'Referência Multicaixa', TRANSFERENCIA: 'Transferência' };
export const ORIGENS_PAGAMENTO = { SUBSCRICAO: 'Subscrição', EVENTO: 'Evento pago' };
export const ESTADOS_COMPROVATIVO = { EM_ANALISE: 'Por rever', APROVADO: 'Aprovado', REJEITADO: 'Rejeitado' };
export const ESTADOS_REEMBOLSO = { SOLICITADO: 'Pedido', CONCLUIDO: 'Reembolsado', REJEITADO: 'Recusado' };

/** Eventos pagos (Fase 13) - espelham functions/eventospagos/modelo.js. */
/** Convites (Fase 14) - espelham functions/convites/modelo.js. */
export const ESTADOS_INDICACAO = { PENDENTE: 'À espera da 1.ª actividade', REVISAO: 'A rever', RECOMPENSADA: 'Recompensada', RECUSADA: 'Recusada', EXPIRADA: 'Expirada' };
export const TOM_INDICACAO = { PENDENTE: 'neutro', REVISAO: 'perigo', RECOMPENSADA: 'ok', RECUSADA: 'neutro', EXPIRADA: 'neutro' };
export const MOTIVOS_REVISAO = {
  DISPOSITIVO_PARTILHADO: 'Mesmo telemóvel em quem convidou e em quem entrou',
  LIMITE_DIARIO: 'Tecto diário de recompensas do convidante',
  LIMITE_TOTAL: 'Tecto total de recompensas do convidante',
  MUITOS_REGISTOS: 'Pico de registos com o mesmo código',
  CONTA_DESACTIVADA: 'Conta desactivada ou removida',
  CONVIDANTE_REMOVIDO: 'Quem convidou eliminou a conta',
  CONTA_REMOVIDA: 'Conta removida antes do pagamento',
};

/** Pesquisa global (Fase 14) - espelham functions/pesquisa/modelo.js. */
export const TIPOS_PESQUISA = {
  PESSOA: 'Pessoas', PUBLICACAO: 'Publicações', DESAFIO: 'Desafios', MATANGA: 'Matanga', EVENTO: 'Eventos', PARCEIRO: 'Parceiros', RECOMPENSA: 'Recompensas',
};

export const ESTADOS_REPASSE = { POR_LIQUIDAR: 'Por liquidar', LIQUIDADO: 'Liquidado', A_REVER: 'A rever' };
export const TOM_REPASSE = { POR_LIQUIDAR: 'aviso', LIQUIDADO: 'ok', A_REVER: 'perigo' };
