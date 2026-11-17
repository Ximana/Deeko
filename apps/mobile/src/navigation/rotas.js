// Nomes de rotas centralizados - evita strings "soltas" espalhadas pelo código.
export const ROTAS = {
  // Autenticação
  INTRODUCAO: 'Introducao',
  LOGIN: 'Login',
  REGISTO: 'Registo',
  ACTIVIDADE_PRINCIPAL: 'ActividadePrincipal',
  OBJECTIVO: 'Objectivo',
  RECUPERAR_SENHA: 'RecuperarSenha',

  // Raiz (acima das abas - abre por cima do menu inferior)
  ABAS_PRINCIPAIS: 'AbasPrincipais',
  SUBSCRICAO: 'Subscricao',
  SUBSCRICAO_PAGAMENTO: 'SubscricaoPagamento',
  SUBSCRICAO_ESTADO: 'SubscricaoEstado', // estado de QUALQUER pagamento (subscrição ou inscrição em evento pago)
  PAGAMENTO_EVENTO: 'PagamentoEvento', // Fase 13: escolher a forma de pagar a inscrição num evento pago (contas reais; pilha raiz)
  SUBSCRICAO_POLITICA: 'SubscricaoPolitica',

  // Abas
  TAB_INICIO: 'TabInicio',
  TAB_ACTIVIDADES: 'TabActividades',
  TAB_DESAFIOS: 'TabDesafios',
  TAB_FEZADA: 'TabFezada',
  TAB_PERFIL: 'TabPerfil',

  // Pilha Início
  INICIO: 'Inicio',
  PESQUISA: 'Pesquisa',
  PUBLICACAO: 'Publicacao',

  // Pilha Explorar (aba "Explorar" - descoberta + comunidade; inclui
  // também o fluxo de registo/acompanhamento de uma actividade em
  // curso, despoletado a partir daqui, do Início ou de notificações)
  EXPLORAR: 'Explorar',
  DETALHE_ACTIVIDADE: 'DetalheActividade',
  INICIAR_ACTIVIDADE: 'IniciarActividade',
  ACOMPANHAMENTO_ACTIVIDADE: 'AcompanhamentoActividade',
  RESUMO_ACTIVIDADE: 'ResumoActividade',
  LISTA_AMIGOS: 'ListaAmigos',
  LISTA_SEGUIDORES: 'ListaSeguidores', // quem me segue / quem eu sigo (só no meu perfil)
  DETALHE_PUBLICACAO_ACTIVIDADE: 'DetalhePublicacaoActividade', // detalhe completo da actividade de uma publicação
  PEDIDOS_AMIZADE: 'PedidosAmizade',
  ENCONTRAR_PESSOAS: 'EncontrarPessoas', // procurar pessoas por nome e pedir amizade (Fase 7)
  PERFIL_UTILIZADOR: 'PerfilUtilizador',
  CONVIDAR_AMIGOS: 'ConvidarAmigos',
  RANKING: 'Ranking',
  LISTA_CLUBES: 'ListaClubes',
  DETALHE_CLUBE: 'DetalheClube',
  CRIAR_CLUBE: 'CriarClube', // criar Matanga (folha em ecrã inteiro)
  CONVIDAR_KAMONES: 'ConvidarKamones', // convidar/adicionar kamones a uma Matanga
  LISTA_EVENTOS: 'ListaEventos',
  DETALHE_EVENTO: 'DetalheEvento',
  CRIAR_EVENTO: 'CriarEvento',
  LISTA_INSCRITOS: 'ListaInscritos', // inscritos de um evento (confirmados / pendentes)
  PAGAMENTO_INSCRICAO: 'PagamentoInscricao', // só DEMO: pagamento simulado de eventos de exemplo (as contas reais usam PAGAMENTO_EVENTO)
  CHECKIN_EVENTO: 'CheckinEvento', // confirmar presença num evento (localização ou código) - Fase 9

  // Pilha Desafios
  LISTA_DESAFIOS: 'ListaDesafios',
  DETALHE_DESAFIO: 'DetalheDesafio',
  CONQUISTAS: 'Conquistas',
  NIVEIS: 'Niveis',

  // Pilha Fezada (aba "Fezada" - benefícios desbloqueados pelo utilizador)
  FEZADA: 'Fezada',
  CARTEIRA_PONTOS: 'CarteiraPontos',
  LOJA: 'Loja',
  PARCEIROS: 'Parceiros',
  DETALHE_PARCEIRO: 'DetalheParceiro',
  DETALHE_RECOMPENSA: 'DetalheRecompensa',
  MEUS_RESGATES: 'MeusResgates',
  DETALHE_RESGATE: 'DetalheResgate',

  // Pilha Perfil
  PERFIL: 'Perfil',
  ACTIVIDADES: 'Actividades',
  EDITAR_PERFIL: 'EditarPerfil',
  DEFINICOES: 'Definicoes',
  SESSOES: 'Sessoes',
  ALTERAR_SENHA: 'AlterarSenha',
  GUARDADAS: 'Guardadas', // publicações guardadas (Fase 7)
  BLOQUEADOS: 'Bloqueados', // utilizadores bloqueados (Fase 7)

  // Notificações
  NOTIFICACOES: 'Notificacoes',
};

export default ROTAS;
