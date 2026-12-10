import { PERFIS } from '../assets/images/perfis';

/**
 * Dados de demonstração usados pelos ecrãs enquanto a API real não está
 * ligada. Cada ecrã já importa os serviços de src/services/api - basta
 * substituir estes arrays pelas respostas dos pedidos (ver comentários TODO).
 */


// Fotos de perfil dos utilizadores de demonstração: imagens ESTÁTICAS do próprio
// projecto (src/assets/images/perfis) - nada de rostos de serviços externos.
// Para pôr a foto real, substitui o ficheiro com o mesmo nome (ver LEIA-ME.md).
const AVATAR_DEMO = PERFIS;

// Pessoas de demonstração (sugestões para convidar para uma Matanga, pesquisa...).
// Saem na Fase 7, com o módulo social a sério.
export const pessoasDemo = [
  { id: 'u2', nome: 'Bruno Silva', avatarUrl: AVATAR_DEMO.u2 },
  { id: 'u3', nome: 'Sofia Lima', avatarUrl: AVATAR_DEMO.u3 },
  { id: 'u4', nome: 'Diogo Ramos', avatarUrl: AVATAR_DEMO.u4 },
  { id: 'u5', nome: 'Inês Costa', avatarUrl: AVATAR_DEMO.u5 },
  { id: 'u6', nome: 'Paulo Cassoma', avatarUrl: AVATAR_DEMO.u6 },
  { id: 'u7', nome: 'Ana Mateus', avatarUrl: AVATAR_DEMO.u7 },
  { id: 'u8', nome: 'Kiala Domingos', avatarUrl: AVATAR_DEMO.u8 },
  { id: 'u9', nome: 'Euclides Joaquim', avatarUrl: AVATAR_DEMO.u9 },
];

export const estatisticasSemana = {
  distanciaKm: 40,
  tempoActivoMin: 132,
  actividades: 4,
  pontosGanhos: 320,
};

export const actividades = [
  {
    id: 'a1',
    tipo: 'CORRIDA',
    titulo: 'Kibidi matinal',
    distanciaKm: 5.2,
    duracaoMin: 28,
    pontosGanhos: 104,
    data: '2026-09-04T07:15:00Z',
    estado: 'CONCLUIDA',
  },
  {
    id: 'a2',
    tipo: 'CICLISMO',
    titulo: 'Pedalada no parque',
    distanciaKm: 14.8,
    duracaoMin: 51,
    pontosGanhos: 148,
    data: '2026-09-02T18:00:00Z',
    estado: 'CONCLUIDA',
  },
  {
    id: 'a3',
    tipo: 'CAMINHADA',
    titulo: 'Matutinar à tarde',
    distanciaKm: 3.1,
    duracaoMin: 40,
    pontosGanhos: 62,
    data: '2026-08-31T16:30:00Z',
    estado: 'CONCLUIDA',
  },
];

export const feedAmigos = [
  {
    id: 'f1',
    utilizador: { id: 'u2', nome: 'Bruno Silva', avatarUrl: AVATAR_DEMO.u2 },
    tipo: 'CICLISMO',
    distanciaKm: 22.3,
    duracaoMin: 68,
    data: '2026-09-05T08:00:00Z',
    reaccoes: 6,
    comentarios: 2,
    reagiu: false,
  },
  {
    id: 'f2',
    utilizador: { id: 'u3', nome: 'Sofia Lima', avatarUrl: AVATAR_DEMO.u3 },
    tipo: 'CORRIDA',
    distanciaKm: 8.1,
    duracaoMin: 44,
    data: '2026-09-04T19:20:00Z',
    reaccoes: 11,
    comentarios: 4,
    reagiu: true,
  },
  {
    id: 'f3',
    utilizador: { id: 'u4', nome: 'Diogo Ramos', avatarUrl: AVATAR_DEMO.u4 },
    tipo: 'CAMINHADA',
    distanciaKm: 5.0,
    duracaoMin: 55,
    data: '2026-09-03T12:00:00Z',
    reaccoes: 3,
    comentarios: 0,
    reagiu: false,
  },
];

export const desafios = [
  {
    id: 'd1',
    titulo: 'Corre 30km este mês',
    tipo: 'DISTANCIA',
    ambito: 'INDIVIDUAL',
    meta: 30,
    progresso: 18.4,
    unidade: 'km',
    participantes: 214,
    diasRestantes: 12,
    aInscrito: true,
  },
  {
    id: 'd2',
    titulo: 'Equipa Verde vs Equipa Azul',
    tipo: 'NUMERO_ACTIVIDADES',
    ambito: 'EQUIPA',
    meta: 50,
    progresso: 31,
    unidade: 'actividades',
    participantes: 96,
    diasRestantes: 5,
    aInscrito: true,
  },
  {
    id: 'd3',
    titulo: '10 horas activas',
    tipo: 'TEMPO_ACTIVO',
    ambito: 'INDIVIDUAL',
    meta: 600,
    progresso: 132,
    unidade: 'min',
    participantes: 402,
    diasRestantes: 20,
    aInscrito: false,
  },
];

export const conquistas = [
  { id: 'c1', titulo: 'Primeira actividade', descricao: 'Completa a tua primeira actividade', obtida: true, icon: 'flag' },
  { id: 'c2', titulo: '7 dias seguidos', descricao: 'Treina 7 dias seguidos', obtida: true, icon: 'zap' },
  { id: 'c3', titulo: '100km percorridos', descricao: 'Acumula 100km em todas as actividades', obtida: false, icon: 'map' },
  { id: 'c4', titulo: 'Madrugador', descricao: '10 actividades antes das 8h', obtida: false, icon: 'sunrise' },
];

// Vitrine de troféus/medalhas do ecrã Explorar - galeria decorativa dos
// tipos de distinção que o utilizador pode ganhar (diferente da lista de
// progresso em `conquistas`, acima, usada no ecrã de Conquistas do Perfil).
export const totalTrofeus = 30;

export const trofeus = [
  { id: 't1', nome: 'Medalha', icon: 'medal', iconSet: 'materialCommunity' },
  { id: 't2', nome: 'Distintivo', icon: 'certificate', iconSet: 'materialCommunity' },
  { id: 't3', nome: 'Troféu', icon: 'trophy-award', iconSet: 'materialCommunity' },
  { id: 't4', nome: 'Diploma', icon: 'file-certificate-outline', iconSet: 'materialCommunity' },
  { id: 't5', nome: 'Selo', icon: 'seal-variant', iconSet: 'materialCommunity' },
  { id: 't6', nome: 'Formatura', icon: 'school', iconSet: 'materialCommunity' },
  { id: 't7', nome: 'Pódio', icon: 'podium-gold', iconSet: 'materialCommunity' },
  { id: 't8', nome: 'Certificado', icon: 'certificate-outline', iconSet: 'materialCommunity' },
  { id: 't9', nome: 'Medalha ao peito', icon: 'medal-outline', iconSet: 'materialCommunity' },
];

export const amigos = [
  { id: 'u2', nome: 'Bruno Silva', avatarUrl: AVATAR_DEMO.u2, nivel: 'Duro', mutuos: 4 },
  { id: 'u3', nome: 'Sofia Lima', avatarUrl: AVATAR_DEMO.u3, nivel: 'Kota', mutuos: 2 },
  { id: 'u4', nome: 'Diogo Ramos', avatarUrl: AVATAR_DEMO.u4, nivel: 'Mau', mutuos: 7 },
];

export const pedidosAmizade = [
  { id: 'p1', utilizador: { id: 'u5', nome: 'Inês Costa', avatarUrl: AVATAR_DEMO.u5 } },
];

export const ranking = [
  { id: 'u2', nome: 'Bruno Silva', pontos: 4210, posicao: 1 },
  { id: 'u3', nome: 'Sofia Lima', pontos: 3870, posicao: 2 },
  { id: 'u1', nome: 'Marta Vaz', pontos: 1280, posicao: 3 },
  { id: 'u4', nome: 'Diogo Ramos', pontos: 980, posicao: 4 },
];

// "Matanga" (clubes) - grupos de treino que o utilizador pode integrar.
// `aMembro` é só o valor de partida da demonstração; o estado real de
// cada utilizador vive no AsyncStorage (ver utils/clubes.js), sobreposto
// a isto quando os ecrãs carregam a lista.
export const clubes = [
  {
    id: 'cl1',
    nome: 'Kero Runners',
    tipo: 'CORRIDA',
    descricao: 'Grupo de corrida para todos os níveis, com treinos guiados 3x por semana na Marginal.',
    membros: 128,
    aMembro: true,
  },
  {
    id: 'cl2',
    nome: 'Pedaleiros de Luanda',
    tipo: 'CICLISMO',
    descricao: 'Saídas de bicicleta aos fins-de-semana, sempre com apoio mecânico no percurso.',
    membros: 76,
    aMembro: false,
  },
  {
    id: 'cl3',
    nome: 'Matutinar em Grupo',
    tipo: 'CAMINHADA',
    descricao: 'Caminhadas matinais leves, ideais para quem está a começar a mexer-se mais.',
    membros: 54,
    aMembro: false,
  },
];

// Membros em destaque de cada clube, só para o ecrã de detalhe mostrar
// "quem" está lá dentro (reaproveita os nomes de `amigos`, acima, como
// amostra - um clube real teria a sua própria lista de membros vinda da API).
export const membrosClubePorId = {
  cl1: [
    { id: 'u2', nome: 'Bruno Silva', avatarUrl: AVATAR_DEMO.u2 },
    { id: 'u3', nome: 'Sofia Lima', avatarUrl: AVATAR_DEMO.u3 },
    { id: 'u4', nome: 'Diogo Ramos', avatarUrl: AVATAR_DEMO.u4 },
  ],
  cl2: [{ id: 'u3', nome: 'Sofia Lima', avatarUrl: AVATAR_DEMO.u3 }],
  cl3: [{ id: 'u2', nome: 'Bruno Silva', avatarUrl: AVATAR_DEMO.u2 }],
};

// Eventos organizados (inscrição livre, ou criados pelos próprios
// utilizadores - ver utils/eventos.js para os criados localmente, que se
// juntam a esta lista de exemplo quando os ecrãs carregam).
export const eventos = [
  {
    id: 'ev1',
    titulo: 'Corrida da Independência',
    tipo: 'CORRIDA',
    data: '2026-11-11T07:00:00Z',
    local: 'Marginal de Luanda',
    descricao: 'Corrida comemorativa de 10km, aberta a todos os níveis, com hidratação a cada 2,5km.',
    organizador: 'Deeko',
    patrocinado: true,
    patrocinadorId: 'p5', // Hidrata+ - ver `parceiros`
    capacidade: 500,
    participantes: 340,
    inscrito: false,
    preco: 3000, // Kz; 0 = inscrição gratuita
    distanciaKm: 10,
    bannerUrl: 'https://picsum.photos/seed/deeko-ev1/800/450',
    regulamento: [
      { titulo: 'Participação', texto: 'Aberta a maiores de 16 anos. Menores precisam da autorização do encarregado de educação, entregue no levantamento do kit.' },
      { titulo: 'Inscrição e pagamento', texto: 'A inscrição só fica confirmada depois de pagares por referência (Multicaixa). A referência vale 48 horas; passado esse prazo a vaga é libertada.' },
      { titulo: 'Kit e dorsal', texto: 'O kit (dorsal e t-shirt) levanta-se na véspera, com documento de identificação. O dorsal usa-se visível, à frente.' },
      { titulo: 'Tempo e segurança', texto: 'Tempo máximo de 90 minutos. Há hidratação a cada 2,5 km e apoio médico ao longo do percurso. Não é permitido acompanhar com veículos.' },
    ],
  },
  {
    id: 'ev2',
    titulo: 'Pedalada Solidária',
    tipo: 'CICLISMO',
    data: '2026-10-04T06:30:00Z',
    local: 'Ilha de Luanda',
    descricao: 'Volta de bicicleta de 20km com angariação de fundos para uma instituição local.',
    organizador: 'Pedaleiros de Luanda',
    patrocinado: true,
    patrocinadorId: 'p4', // Bike Zone Luanda
    capacidade: 150,
    participantes: 92,
    inscrito: true,
    preco: 2000,
    distanciaKm: 20,
    bannerUrl: 'https://picsum.photos/seed/deeko-ev2/800/450',
    regulamento: [
      { titulo: 'Participação', texto: 'Bicicleta em bom estado e capacete obrigatório. Participação a título solidário: parte do valor da inscrição reverte para a instituição apoiada.' },
      { titulo: 'Inscrição e pagamento', texto: 'A inscrição só fica confirmada depois de pagares por referência (Multicaixa). A referência vale 48 horas.' },
      { titulo: 'Segurança', texto: 'Respeitar o código da estrada e as indicações da organização. O pelotão segue em ritmo controlado com apoio mecânico.' },
    ],
  },
  {
    id: 'ev3',
    titulo: 'Matutinar em Comunidade',
    tipo: 'CAMINHADA',
    data: '2026-09-27T07:00:00Z',
    local: 'Parque da Cidadela',
    descricao: 'Caminhada em grupo de 5km, ritmo tranquilo, seguida de alongamentos.',
    organizador: 'Matutinar em Grupo',
    patrocinado: false,
    capacidade: 80,
    participantes: 41,
    inscrito: false,
    preco: 0,
    distanciaKm: 5,
    bannerUrl: 'https://picsum.photos/seed/deeko-ev3/800/450',
    regulamento: [
      { titulo: 'Participação', texto: 'Aberta a todos, sem custo. Ritmo tranquilo, pensado para quem está a começar.' },
      { titulo: 'O que levar', texto: 'Água, calçado confortável e protector solar. Os alongamentos no final são em grupo.' },
    ],
  },
];

// Categorias de parceiro - rótulo mostrado na app + ícone (MaterialCommunity).
export const CATEGORIAS_PARCEIRO = {
  DESPORTO: { rotulo: 'Material desportivo', icone: 'run-fast' },
  CALCADO: { rotulo: 'Calçado e corrida', icone: 'shoe-sneaker' },
  CICLISMO: { rotulo: 'Ciclismo', icone: 'bike' },
  GINASIO: { rotulo: 'Ginásio e fitness', icone: 'dumbbell' },
  ALIMENTACAO: { rotulo: 'Nutrição e hidratação', icone: 'food-apple-outline' },
  SAUDE: { rotulo: 'Saúde e recuperação', icone: 'heart-pulse' },
};

// Parceiros de EXEMPLO (marcas fictícias, todas ligadas ao desporto, à
// actividade física ou à venda de material desportivo). O logótipo é
// desenhado pelo componente <LogoMarca> a partir de `logo` (cor + ícone);
// quando houver o logótipo real, basta preencher `logoUrl` - ver LOGOTIPOS.md.
export const parceiros = [
  {
    id: 'p1', nome: 'FitStore', categoria: 'DESPORTO', logoUrl: null,
    descricao: 'Loja de material desportivo e acessórios de treino: halteres, tapetes, bandas elásticas e muito mais.',
    logo: { cor: '#E63946', icone: 'dumbbell' },
  },
  {
    id: 'p2', nome: 'NutriBar', categoria: 'ALIMENTACAO', logoUrl: null,
    descricao: 'Barras proteicas, suplementos e consultas de nutrição para quem treina.',
    logo: { cor: '#2A9D8F', icone: 'food-apple-outline' },
  },
  {
    id: 'p3', nome: 'Passada Running', categoria: 'CALCADO', logoUrl: null,
    descricao: 'Sapatilhas de corrida, meias técnicas e vestuário leve para treinos e provas.',
    logo: { cor: '#F77F00', icone: 'shoe-sneaker' },
  },
  {
    id: 'p4', nome: 'Bike Zone Luanda', categoria: 'CICLISMO', logoUrl: null,
    descricao: 'Bicicletas, capacetes, peças e oficina de revisão para ciclistas de estrada e de passeio.',
    logo: { cor: '#1D3557', icone: 'bike' },
  },
  {
    id: 'p5', nome: 'Hidrata+', categoria: 'ALIMENTACAO', logoUrl: null,
    descricao: 'Bebidas isotónicas, água e géis energéticos para hidratação durante o treino.',
    logo: { cor: '#0096C7', icone: 'water' },
  },
  {
    id: 'p6', nome: 'PowerGym', categoria: 'GINASIO', logoUrl: null,
    descricao: 'Ginásio com musculação, treino funcional e aulas de grupo.',
    logo: { cor: '#7F1D1D', icone: 'weight-lifter' },
  },
  {
    id: 'p7', nome: 'FisioMove', categoria: 'SAUDE', logoUrl: null,
    descricao: 'Fisioterapia desportiva, massagem de recuperação e prevenção de lesões.',
    logo: { cor: '#0891B2', icone: 'heart-pulse' },
  },
  {
    id: 'p8', nome: 'Kilamba Sports', categoria: 'DESPORTO', logoUrl: null,
    descricao: 'Equipamentos e roupa técnica para futebol, basquetebol, natação e outras modalidades.',
    logo: { cor: '#7B2CBF', icone: 'trophy-outline' },
  },
];

export const obterParceiro = id => parceiros.find(p => p.id === id) ?? null;

// `parceiroId` liga a recompensa à marca (logótipo); `parceiro` mantém o nome
// para mostrar em texto.
export const recompensas = [
  { id: 'r1', titulo: '10% desconto FitStore', pontosNecessarios: 300, categoria: 'DESCONTOS', parceiro: 'FitStore', parceiroId: 'p1' },
  { id: 'r2', titulo: 'Barra proteica grátis', pontosNecessarios: 150, categoria: 'ALIMENTACAO', parceiro: 'NutriBar', parceiroId: 'p2' },
  { id: 'r3', titulo: 'Consulta de nutrição', pontosNecessarios: 800, categoria: 'SAUDE', parceiro: 'NutriBar', parceiroId: 'p2' },
  { id: 'r4', titulo: '15% desconto em sapatilhas', pontosNecessarios: 500, categoria: 'DESCONTOS', parceiro: 'Passada Running', parceiroId: 'p3' },
  { id: 'r5', titulo: 'Revisão gratuita da bicicleta', pontosNecessarios: 600, categoria: 'DESCONTOS', parceiro: 'Bike Zone Luanda', parceiroId: 'p4' },
  { id: 'r6', titulo: 'Garrafa isotónica grátis', pontosNecessarios: 120, categoria: 'ALIMENTACAO', parceiro: 'Hidrata+', parceiroId: 'p5' },
  { id: 'r7', titulo: 'Aula experimental de funcional', pontosNecessarios: 250, categoria: 'DESCONTOS', parceiro: 'PowerGym', parceiroId: 'p6' },
  { id: 'r8', titulo: 'Sessão de fisioterapia desportiva', pontosNecessarios: 900, categoria: 'SAUDE', parceiro: 'FisioMove', parceiroId: 'p7' },
  { id: 'r9', titulo: 'Camisola técnica de treino', pontosNecessarios: 700, categoria: 'DESCONTOS', parceiro: 'Kilamba Sports', parceiroId: 'p8' },
];

export const trocas = [
  { id: 't1', recompensa: 'Barra proteica grátis', parceiroId: 'p2', estado: 'CONFIRMADA', data: '2026-08-20T10:00:00Z' },
  { id: 't2', recompensa: '10% desconto FitStore', parceiroId: 'p1', estado: 'UTILIZADA', data: '2026-07-11T10:00:00Z' },
  { id: 't3', recompensa: 'Garrafa isotónica grátis', parceiroId: 'p5', estado: 'UTILIZADA', data: '2026-06-02T10:00:00Z' },
];

export const transaccoesPontos = [
  { id: 'tp1', tipo: 'GANHO_ACTIVIDADE', pontos: 104, descricao: 'Kibidi matinal', data: '2026-09-04T07:15:00Z' },
  { id: 'tp2', tipo: 'BONUS_STREAK', pontos: 30, descricao: 'Bónus de 7 dias seguidos', data: '2026-09-03T09:00:00Z' },
  { id: 'tp3', tipo: 'GASTO_RECOMPENSA', pontos: -150, descricao: 'Barra proteica grátis', data: '2026-08-20T10:00:00Z' },
];

export const notificacoes = [
  { id: 'n1', tipo: 'CONQUISTA', titulo: 'Nova conquista!', mensagem: 'Desbloqueaste "7 dias seguidos"', lida: false, data: '2026-09-05T08:00:00Z' },
  { id: 'n2', tipo: 'AMIZADE', titulo: 'Pedido de amizade', mensagem: 'Inês Costa quer ser tua amiga', lida: false, data: '2026-09-04T20:00:00Z' },
  { id: 'n3', tipo: 'DESAFIO', titulo: 'Desafio a terminar', mensagem: 'Faltam 5 dias para "Equipa Verde vs Equipa Azul"', lida: true, data: '2026-09-03T09:00:00Z' },
  { id: 'n4', tipo: 'ACTIVIDADE_AMIGO', titulo: 'Bruno Silva treinou', mensagem: 'Fez 22.3km de ciclismo', lida: true, data: '2026-09-02T18:30:00Z' },
];

// Percurso de amostra (Luanda, zona da Marginal) - usado só nas
// actividades de DEMONSTRAÇÃO que vêm com a app, para o mapa não
// aparecer vazio. Nunca é usado para uma actividade real do utilizador
// - ver EcraDetalheActividade.js.
// `timestamp` (ms) e `altitude` (metros) foram acrescentados só para este
// percurso de amostra servir de demonstração completa das estatísticas
// derivadas do percurso - pace/velocidade por split e ganho de elevação
// (ver utils/splitsActividade.js e utils/metricasActividade.js). Um
// percurso real tem estes dois campos gravados pelo próprio GPS durante
// a actividade (ver EcraAcompanhamentoActividade.js); aqui são só valores
// plausíveis para uma corrida de ~28 min, começando a uma hora fixa para
// os splits ficarem sempre iguais entre execuções da demo.
const INICIO_DEMO_MS = new Date('2026-09-04T07:15:00Z').getTime();
export const percursoExemplo = [
  { latitude: -8.8137, longitude: 13.2302, timestamp: INICIO_DEMO_MS + 0, altitude: 12 },
  { latitude: -8.8118, longitude: 13.2319, timestamp: INICIO_DEMO_MS + 150000, altitude: 14 },
  { latitude: -8.81, longitude: 13.2347, timestamp: INICIO_DEMO_MS + 300000, altitude: 19 },
  { latitude: -8.8083, longitude: 13.2381, timestamp: INICIO_DEMO_MS + 460000, altitude: 23 },
  { latitude: -8.8068, longitude: 13.2416, timestamp: INICIO_DEMO_MS + 620000, altitude: 21 },
  { latitude: -8.8049, longitude: 13.2444, timestamp: INICIO_DEMO_MS + 780000, altitude: 17 },
  { latitude: -8.8031, longitude: 13.2432, timestamp: INICIO_DEMO_MS + 940000, altitude: 15 },
  { latitude: -8.8047, longitude: 13.2394, timestamp: INICIO_DEMO_MS + 1140000, altitude: 16 },
  { latitude: -8.8073, longitude: 13.2359, timestamp: INICIO_DEMO_MS + 1340000, altitude: 14 },
  { latitude: -8.81, longitude: 13.233, timestamp: INICIO_DEMO_MS + 1540000, altitude: 13 },
  { latitude: -8.8123, longitude: 13.2308, timestamp: INICIO_DEMO_MS + 1680000, altitude: 12 },
];

// Segundo percurso de amostra (mesma zona, traçado diferente) - usado só
// para variar visualmente os cartões do feed da Home (Mbanje) na demo.
export const percursoExemplo2 = [
  { latitude: -8.8390, longitude: 13.2280 },
  { latitude: -8.8375, longitude: 13.2320 },
  { latitude: -8.8368, longitude: 13.2365 },
  { latitude: -8.8372, longitude: 13.2410 },
  { latitude: -8.8355, longitude: 13.2440 },
  { latitude: -8.8330, longitude: 13.2425 },
  { latitude: -8.8320, longitude: 13.2380 },
  { latitude: -8.8340, longitude: 13.2340 },
  { latitude: -8.8360, longitude: 13.2300 },
];

// Feed de publicações da Home (Mbanje) - cada actividade partilhada por
// um amigo/atleta, com a "vibe"/dificuldade (tag), o desafio associado,
// as reacções ("deram kule" = gostos, "meteram dica" = comentários, gíria
// local) e o percurso para o mapa do cartão.
// Nota: os ids de `utilizador` aqui (u6 Paulo, u9 Euclides) são únicos - antes
// partilhavam u2/u5 com outras pessoas, o que baralhava perfis e pesquisa.
export const feedInicio = [
  {
    id: 'fi1',
    utilizador: { id: 'u6', nome: 'Paulo Cassoma', avatarUrl: AVATAR_DEMO.u6 },
    tag: 'Mau',
    data: '2026-08-28T20:30:00Z',
    local: 'Morro Bento',
    desafioTitulo: 'Desafio Deeko Movement 31/100 km',
    descricao: 'Amanhã tem mais.',
    distanciaKm: 6.01,
    ritmo: '6:00',
    kule: 75,
    dicas: 102,
    concluido: false,
    percurso: percursoExemplo,
  },
  {
    id: 'fi2',
    utilizador: { id: 'u9', nome: 'Euclides Joaquim', avatarUrl: AVATAR_DEMO.u9 },
    tag: 'Duro',
    data: '2026-08-31T06:00:00Z',
    local: 'Nas europas',
    desafioTitulo: 'Desafio Deeko Movement 31/100 km',
    descricao: 'Desafio concluído com sucesso!',
    distanciaKm: 45.10,
    ritmo: '5:00',
    kule: 255,
    dicas: 52,
    concluido: true,
    percurso: percursoExemplo2,
  },
];

// Comentários ("dicas") de exemplo por publicação do feed - enquanto não
// há API (ver `apiSocial.listarComentarios`). Datas relativas a "agora"
// para a demo mostrar sempre tempos plausíveis ("há 12 min", "há 3 h"...).
const haMinutos = m => new Date(Date.now() - m * 60000).toISOString();
export const comentariosSimulados = {
  fi1: [
    { id: 'c1', utilizador: { id: 'u9', nome: 'Euclides Joaquim', avatarUrl: AVATAR_DEMO.u9 }, texto: 'Grande ritmo, continua assim!', data: haMinutos(180) },
    { id: 'c2', utilizador: { id: 'u7', nome: 'Ana Mateus', avatarUrl: AVATAR_DEMO.u7 }, texto: 'Amanhã vou contigo, combinado?', data: haMinutos(45) },
    { id: 'c3', utilizador: { id: 'u8', nome: 'Kiala Domingos', avatarUrl: AVATAR_DEMO.u8 }, texto: 'Esse percurso no Morro Bento é duro, parabéns.', data: haMinutos(12) },
  ],
  fi2: [
    { id: 'c4', utilizador: { id: 'u6', nome: 'Paulo Cassoma', avatarUrl: AVATAR_DEMO.u6 }, texto: '45 km é outro nível. Respeito!', data: haMinutos(1500) },
    { id: 'c5', utilizador: { id: 'u7', nome: 'Ana Mateus', avatarUrl: AVATAR_DEMO.u7 }, texto: 'Qual foi a dica de hidratação?', data: haMinutos(600) },
  ],
};

// Rotas guardadas/sugeridas que a pessoa pode escolher em "Adicionar
// rota" antes de começar a gravar uma actividade - aparecem no mapa como
// referência tracejada (ver `coordenadasReferencia` em MapaPercurso).
export const rotasGuardadas = [
  { id: 'r1', nome: 'Marginal de Luanda', distanciaKm: 6.4, pontos: percursoExemplo },
  { id: 'r2', nome: 'Volta ao Kinaxixi', distanciaKm: 4.1, pontos: percursoExemplo2 },
];

// Percurso da prova dos eventos de exemplo (reaproveita os percursos de amostra
// acima; um evento criado traz o seu próprio `percurso`, ver EcraCriarEvento).
export const percursoEventoPorId = {
  ev1: percursoExemplo,
  ev2: percursoExemplo2,
  ev3: percursoExemplo,
};

// Lista de inscritos de EXEMPLO por evento. `estado`: CONFIRMADA (já pagou) |
// PENDENTE (tem referência por pagar). É só uma amostra - o total real é
// `participantes` do evento. TODO API: `GET /eventos/:id/inscritos`.
const haDias = d => new Date(Date.now() - d * 86400000).toISOString();
export const inscritosEventoPorId = {
  ev1: [
    { id: 'u2', nome: 'Bruno Silva', avatarUrl: AVATAR_DEMO.u2, estado: 'CONFIRMADA', data: haDias(9) },
    { id: 'u3', nome: 'Sofia Lima', avatarUrl: AVATAR_DEMO.u3, estado: 'CONFIRMADA', data: haDias(7) },
    { id: 'u6', nome: 'Paulo Cassoma', avatarUrl: AVATAR_DEMO.u6, estado: 'CONFIRMADA', data: haDias(6) },
    { id: 'u7', nome: 'Ana Mateus', avatarUrl: AVATAR_DEMO.u7, estado: 'PENDENTE', data: haDias(1) },
    { id: 'u4', nome: 'Diogo Ramos', avatarUrl: AVATAR_DEMO.u4, estado: 'CONFIRMADA', data: haDias(4) },
    { id: 'u8', nome: 'Kiala Domingos', avatarUrl: AVATAR_DEMO.u8, estado: 'PENDENTE', data: haDias(0) },
    { id: 'u9', nome: 'Euclides Joaquim', avatarUrl: AVATAR_DEMO.u9, estado: 'CONFIRMADA', data: haDias(3) },
  ],
  ev2: [
    { id: 'u2', nome: 'Bruno Silva', avatarUrl: AVATAR_DEMO.u2, estado: 'CONFIRMADA', data: haDias(12) },
    { id: 'u5', nome: 'Inês Costa', avatarUrl: AVATAR_DEMO.u5, estado: 'CONFIRMADA', data: haDias(10) },
    { id: 'u4', nome: 'Diogo Ramos', avatarUrl: AVATAR_DEMO.u4, estado: 'PENDENTE', data: haDias(2) },
  ],
  ev3: [
    { id: 'u3', nome: 'Sofia Lima', avatarUrl: AVATAR_DEMO.u3, estado: 'CONFIRMADA', data: haDias(5) },
    { id: 'u7', nome: 'Ana Mateus', avatarUrl: AVATAR_DEMO.u7, estado: 'CONFIRMADA', data: haDias(2) },
  ],
};
