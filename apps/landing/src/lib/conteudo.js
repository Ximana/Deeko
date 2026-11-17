import { REGRAS } from './pontos.js';

/** Níveis: espelho de apps/mobile/src/utils/niveis.js (test/conteudo.test.mjs confere). Dependem só dos quilómetros. */
export const NIVEIS = [
  { chave: 'MONAMI', nome: 'Monami', km: 0 },
  { chave: 'KOTA', nome: 'Kota', km: 50 },
  { chave: 'MAU', nome: 'Mau', km: 150 },
  { chave: 'DURO', nome: 'Duro', km: 400 },
  { chave: 'EXTREMAMENTE_DURO', nome: 'Extremamente duro', km: 900 },
  { chave: 'CASCA_GROSSA', nome: 'Casca grossa', km: 2000 },
];

/** Planos de referência: espelho de PLANOS_PADRAO da app. O preço cobrado é o que o servidor decide no momento do pagamento. */
export const PLANOS = [
  { id: 'mensal', nome: 'Mensal', duracaoDias: 30, preco: 1500, meses: 1 },
  { id: 'trimestral', nome: 'Trimestral', duracaoDias: 90, preco: 4000, meses: 3 },
  { id: 'anual', nome: 'Anual', duracaoDias: 365, preco: 14000, meses: 12 },
];

export const poupancaFace = plano => {
  const base = PLANOS[0].preco * plano.meses;
  return Math.max(0, Math.round((1 - plano.preco / base) * 100));
};

export const BENEFICIOS = [
  { id: 'sem-anuncios', titulo: 'Experiência sem anúncios', texto: 'A faixa de publicidade desaparece de todos os ecrãs, logo que o pagamento é confirmado.', activo: true },
  { id: 'estatisticas', titulo: 'Estatísticas avançadas', texto: 'Mais detalhe sobre o teu ritmo, percursos e evolução.', activo: false },
  { id: 'fezada', titulo: 'Vantagens na Fezada', texto: 'Recompensas e ofertas extra dos parceiros.', activo: false },
];

export const METODOS_PAGAMENTO = [
  { titulo: 'Multicaixa Express', texto: 'Indicas o teu número e aprovas o pedido na app Multicaixa Express (tens 10 minutos). O ecrã actualiza-se sozinho quando o pagamento é confirmado.' },
  { titulo: 'Referência', texto: 'Geramos uma entidade e uma referência para pagares num ATM, no Multicaixa Express ou no internet banking (prazo de 3 dias).' },
  { titulo: 'Transferência bancária', texto: 'Transferes para a conta da Deeko, com a descrição que a app te mostra, e envias a foto do comprovativo. A nossa equipa confere o valor e aprova.' },
];

export const PASSOS = [
  { titulo: 'Grava a actividade', texto: 'Corre, caminha ou pedala com a app aberta ou em segundo plano. O percurso é registado por GPS, com mapa.' },
  { titulo: 'A Deeko confirma', texto: 'O servidor volta a medir o percurso e procura sinais de batota: velocidade impossível, saltos de posição, GPS falso.' },
  { titulo: 'Ganhas pontos', texto: `Pela distância, pelo tempo e por cada actividade concluída. Treina ${REGRAS.consistencia.diasSeguidosMinimo} dias seguidos e há bónus de consistência.` },
  { titulo: 'Trocas por recompensas', texto: 'Na Fezada escolhes uma recompensa de um parceiro, resgatas com os teus pontos e apresentas o código no balcão.' },
];

/** O que a app tem, por área. Os nomes são os da app. */
export const FUNCIONALIDADES = [
  {
    id: 'actividades', titulo: 'Actividades com GPS', imagem: '/img/ilustracao-corrida.png',
    resumo: 'Corrida, caminhada e ciclismo com percurso no mapa, mesmo com o ecrã apagado.',
    pontos: [
      'Gravação em segundo plano, com uma notificação que te leva de volta à actividade.',
      'Pausa automática, resumo com ritmo e parciais, e exportação de imagem para partilhares.',
      'Mapas offline e fila de envio: se não houver rede, a actividade espera e segue depois.',
    ],
  },
  {
    id: 'pontos', titulo: 'Pontos e níveis', imagem: '/img/ilustracao-celebracao.png',
    resumo: 'Cada quilómetro conta. O teu nível só sobe: depende dos quilómetros, não do saldo de pontos.',
    pontos: [
      'Pontos validados no servidor, com tectos para ninguém ganhar horas a fingir.',
      'Seis níveis, de Monami a Casca grossa, com barra de progresso até ao seguinte.',
      'Carteira e histórico: vês de onde veio cada ponto e para onde foi.',
    ],
  },
  {
    id: 'desafios', titulo: 'Pra cima deles', imagem: '/img/ilustracao-conquista.png',
    resumo: 'Desafios com meta, conquistas e medalhas para quem gosta de ir mais longe.',
    pontos: [
      `Cada desafio cumprido paga ${REGRAS.pontosPorDesafio} pontos.`,
      'Conquistas por marcos: actividades, quilómetros, dias seguidos e desafios concluídos.',
      'As conquistas obtidas ficam tuas, mesmo que a equipa as retire do catálogo.',
    ],
  },
  {
    id: 'comunidade', titulo: 'Mbanje e amigos', imagem: '/img/ilustracao-amigos.png',
    resumo: 'Um feed para partilhar actividades, dicas e comentários com quem treina contigo.',
    pontos: [
      'Pedidos de amizade, perfil público e ranking semanal, mensal e geral.',
      'Tu decides quem vê cada publicação: público, amigos ou só tu.',
      'Denuncia e bloqueia em dois toques. Publicações denunciadas por vários utilizadores ficam ocultas até revisão.',
    ],
  },
  {
    id: 'matanga', titulo: 'Matanga e eventos', imagem: '/img/ilustracao-vazio-social.png',
    resumo: 'Cria o teu clube, convida os kamones e organiza corridas e passeios.',
    pontos: [
      'Clubes (Matanga) com pedidos de entrada e convites.',
      `Eventos com vagas limitadas, check-in no local e ${REGRAS.pontosPorParticipacaoEvento} pontos de participação.`,
      'Eventos pagos: a vaga só fica confirmada quando o pagamento é confirmado.',
    ],
  },
  {
    id: 'fezada', titulo: 'Fezada', imagem: '/img/ilustracao-vazio-recompensas.png',
    resumo: 'A loja onde os pontos viram recompensas de parceiros.',
    pontos: [
      'Parceiros, recompensas e uma carteira com tudo o que já resgataste.',
      'Cada resgate gera um código (e QR) que o parceiro valida no balcão.',
      'Se cancelares um resgate, recebes de volta exactamente os pontos que gastaste.',
    ],
  },
];

export const FAQ = [
  {
    grupo: 'Começar',
    itens: [
      { p: 'A Deeko é gratuita?', r: 'Sim. Gravar actividades, ganhar pontos, jogar com amigos e trocar recompensas é gratuito. A subscrição é opcional e, por agora, remove os anúncios da app.' },
      { p: 'Para que telemóveis está disponível?', r: 'Começamos pelo Android (Google Play) e a versão para iPhone segue-se. Quando as lojas estiverem abertas, os botões desta página passam a levar directamente à app.' },
      { p: 'Como crio conta?', r: 'Com email e palavra-passe, com a conta Google ou com o número de telemóvel (verificação por SMS). No iPhone também há Entrar com a Apple. Pedimos nome, NIF, contacto, género, país e cidade ou província.' },
    ],
  },
  {
    grupo: 'Pontos e níveis',
    itens: [
      { p: 'Como ganho pontos?', r: `Por distância (${REGRAS.pontosPorKm.CORRIDA} pontos por km na corrida e na caminhada, ${REGRAS.pontosPorKm.CICLISMO} no ciclismo), por tempo (${REGRAS.pontosPorMinuto} por minuto), por cada actividade concluída (${REGRAS.pontosPorActividadeConcluida}), por bónus de consistência, desafios (${REGRAS.pontosPorDesafio}), eventos (${REGRAS.pontosPorParticipacaoEvento}) e convites. São os valores actuais e a equipa pode ajustá-los.` },
      { p: 'Há limites de pontos?', r: `Sim, para manter o jogo justo: no máximo ${REGRAS.limites.minutosMaxPorActividade} minutos e ${REGRAS.limites.pontosMaxPorActividade} pontos por actividade, e ${REGRAS.limites.pontosMaxPorDia} pontos por dia.` },
      { p: 'Posso enganar a app?', r: 'É difícil e não compensa. O servidor volta a calcular a distância a partir do percurso e procura velocidades impossíveis, saltos de posição e GPS falso. Uma actividade sinalizada não paga distância nem bónus e pode ser revista pela equipa.' },
      { p: 'Se gastar pontos, desço de nível?', r: 'Não. O nível depende só dos quilómetros que percorreste. Os pontos gastam-se na Fezada; os quilómetros ficam.' },
    ],
  },
  {
    grupo: 'Recompensas',
    itens: [
      { p: 'Como troco os pontos?', r: 'Na Fezada escolhes a recompensa, resgatas e a app mostra um código com QR. Apresentas esse código ao parceiro, que o valida no balcão.' },
      { p: 'E se me arrepender do resgate?', r: 'Enquanto o resgate não for usado, podes cancelá-lo e os pontos voltam todos para a tua carteira.' },
      { p: 'Posso convidar amigos?', r: `Sim. Cada pessoa tem um código e um link. Quando o teu convidado faz a primeira actividade válida, os dois ganham pontos (${REGRAS.convite.pontosConvidante} para quem convida e ${REGRAS.convite.pontosConvidado} para quem entra, nos valores iniciais). Só registar-se não paga nada.` },
    ],
  },
  {
    grupo: 'Subscrição e pagamentos',
    itens: [
      { p: 'A subscrição renova sozinha?', r: 'Nunca. Pagas um período de cada vez e não cobramos nada sem tu pagares. Quando acaba, os anúncios voltam; se renovares antes, os dias novos somam-se aos que ainda tens. Avisamos-te alguns dias antes do fim.' },
      { p: 'Como posso pagar?', r: 'Por Multicaixa Express, por referência (ATM, Multicaixa Express ou internet banking) ou por transferência bancária com comprovativo.' },
      { p: 'Posso pedir o reembolso?', r: 'Sim, até 7 dias depois de pagar, uma vez por pagamento, no ecrã do pagamento. O reembolso é total e feito por transferência. Vê a política completa em Cancelamento e reembolso.' },
    ],
  },
  {
    grupo: 'Privacidade e conta',
    itens: [
      { p: 'A Deeko vende os meus dados ou mostra publicidade personalizada?', r: 'Não. A faixa de publicidade da app é própria, com anunciantes locais, e não usa rastreio de anúncios nem identificadores de publicidade.' },
      { p: 'Posso levar os meus dados comigo?', r: 'Sim. Nas Definições da app podes exportar o teu perfil, as preferências e as actividades.' },
      { p: 'Como apago a minha conta?', r: 'Nas Definições da app, em Eliminar conta. Explicamos tudo, incluindo o que acontece à subscrição, em Eliminar conta e dados.' },
    ],
  },
];

export const ORGANIZADORES = [
  { titulo: 'Recompensas na Fezada', texto: 'Põe produtos, descontos ou experiências à disposição de quem se mexe. A recompensa e o custo em pontos definem-se no painel de parceiros.' },
  { titulo: 'Validação no balcão', texto: 'O teu pessoal valida o código do cliente no painel de parceiros, com leitor de QR. Cada resgate fica registado.' },
  { titulo: 'A faixa «Publicite aqui!»', texto: 'Um espaço próprio sob o menu da app, com texto curto e ligação, para marcas locais. Sem redes de anúncios e sem rastreio dos utilizadores.' },
  { titulo: 'Eventos pagos', texto: 'Organizadores aprovados abrem eventos com inscrição paga: a vaga só fica confirmada quando o pagamento é confirmado, e os participantes fazem check-in no local.' },
];
