/**
 * Textos legais. ⚠️ Rascunho técnico escrito a partir do comportamento real do sistema (functions, regras, app):
 * o jurídico tem de os rever antes do lançamento (roadmap, decisão D11; Lei n.º 22/11, de 17 de Junho, a confirmar).
 * Cada secção: { id, titulo, paragrafos: [string], lista?: [string] }.
 * O reembolso espelha apps/mobile/src/config/politicaSubscricao.js (test/conteudo.test.mjs confere o prazo).
 */
export const REEMBOLSO_DIAS = 7;

export const PRIVACIDADE = [
  {
    id: 'quem-somos', titulo: 'Quem é o responsável',
    paragrafos: ['A Deeko é uma aplicação de desporto e exercício para Angola. O responsável pelo tratamento dos teus dados pessoais é o titular identificado no fim desta página, que também indica como o contactar.'],
  },
  {
    id: 'dados', titulo: 'Que dados tratamos',
    paragrafos: ['Tratamos só o que a app precisa para funcionar:'],
    lista: [
      'Conta e perfil: nome, NIF, email, contacto de telemóvel, género, país, cidade ou província e, se quiseres, foto de perfil e nome de utilizador.',
      'Actividades: tipo, data, distância, duração e o percurso por GPS (ponto a ponto), enquanto gravas uma actividade com a permissão de localização concedida.',
      'Comunidade: publicações, comentários, reacções, amizades, clubes (Matanga), eventos e inscrições, e as denúncias e bloqueios que fizeres.',
      'Pontos e recompensas: saldo e histórico de pontos, níveis, conquistas, resgates e convites.',
      'Subscrição e pagamentos: plano, estado, valores, referência do pagamento e, nas transferências, a foto do comprovativo e o número da operação. Não guardamos dados de cartões.',
      'Dispositivo: o identificador necessário para te enviarmos notificações push (podes desligá-las nas Definições).',
    ],
  },
  {
    id: 'para-que', titulo: 'Para que usamos os dados',
    paragrafos: ['Usamos os dados para criar e proteger a tua conta, registar e validar actividades, calcular pontos e níveis, mostrar rankings e o feed aos amigos que escolheres, processar resgates, inscrições e pagamentos, enviar notificações e detectar fraude e abusos (por exemplo, GPS falso).', 'Não vendemos os teus dados e não os usamos para publicidade personalizada.'],
  },
  {
    id: 'localizacao', titulo: 'Localização',
    paragrafos: ['A localização só é usada para gravar as tuas actividades e verificar o percurso. Pedimos a permissão do sistema e podes retirá-la quando quiseres, sabendo que sem ela não é possível gravar actividades. Para mostrares o mapa, a app pede imagens do mapa a um serviço aberto (OpenFreeMap), o que revela o endereço IP do telemóvel a esse serviço.'],
  },
  {
    id: 'partilha', titulo: 'Com quem partilhamos',
    paragrafos: ['Com outros utilizadores: o teu perfil público, o ranking e as publicações que definires como públicas ou para amigos. Tu escolhes a visibilidade de cada publicação.', 'Com prestadores que tratam dados por nossa conta: a Google (Firebase: autenticação, base de dados, ficheiros, funções e notificações) e o fornecedor de pagamentos Multicaixa, para processar pagamentos. Cada um só pode usar os dados para nos prestar o serviço.', 'Com parceiros da Fezada: ao validar um resgate, o parceiro vê o código do resgate e a recompensa, não o teu histórico.', 'Com autoridades, quando a lei o exigir.'],
  },
  {
    id: 'publicidade', titulo: 'Publicidade e rastreio',
    paragrafos: ['A faixa «Publicite aqui!» é um espaço próprio da Deeko, com anúncios de texto e uma ligação, igual para todos. Não usamos redes de anúncios, identificadores de publicidade nem rastreio entre aplicações. Este site não usa cookies de rastreio nem ferramentas de análise de terceiros.'],
  },
  {
    id: 'conservacao', titulo: 'Quanto tempo guardamos',
    paragrafos: ['Guardamos os dados enquanto tiveres conta. Quando a eliminas, apagamos o teu perfil, actividades, publicações, comentários, reacções, amizades e o que criaste na comunidade. Os registos de pagamentos ficam anonimizados (sem ligação a ti) e as fotos de comprovativo são apagadas. Podem ficar cópias de segurança por um período limitado.'],
  },
  {
    id: 'direitos', titulo: 'Os teus direitos',
    paragrafos: ['Podes aceder aos teus dados, corrigi-los, exportá-los, opor-te a certos tratamentos e eliminar a tua conta. Muitos destes direitos exerces-os na própria app (editar perfil, exportar dados, definições de privacidade e eliminar conta). Para o resto, ou se achares que os teus direitos não foram respeitados, escreve-nos. Também podes apresentar reclamação à autoridade de protecção de dados de Angola.'],
  },
  {
    id: 'seguranca', titulo: 'Segurança',
    paragrafos: ['Os pontos, os pagamentos e a subscrição só são escritos pelo servidor, e o acesso à base de dados é limitado por regras. Os acessos da equipa ao painel de administração ficam registados. Nenhum sistema é infalível: se houver um incidente que te afecte, avisamos-te.'],
  },
  {
    id: 'menores', titulo: 'Menores',
    paragrafos: ['A Deeko destina-se a maiores de idade. Se és responsável por um menor que criou conta, contacta-nos e eliminamo-la.'],
  },
  {
    id: 'alteracoes', titulo: 'Alterações',
    paragrafos: ['Quando mudarmos esta política de forma relevante, avisamos-te na app. A data desta versão está no topo da página.'],
  },
];

export const TERMOS = [
  {
    id: 'aceitacao', titulo: 'Aceitação',
    paragrafos: ['Ao criar conta ou usar a Deeko, aceitas estes termos e a Política de privacidade. Se não concordas, não uses a app.'],
  },
  {
    id: 'conta', titulo: 'A tua conta',
    paragrafos: ['Tens de dar dados verdadeiros e manter a conta segura. A conta é pessoal: não a partilhes nem a vendas. Cada pessoa só pode ter uma conta, e o NIF identifica-a.'],
  },
  {
    id: 'regras', titulo: 'Regras de uso',
    paragrafos: ['Para o jogo ser justo, não é permitido:'],
    lista: [
      'falsificar actividades (GPS falso, veículos, atalhos ou qualquer forma de simular o percurso);',
      'usar a app para assediar, ameaçar, discriminar ou expor outras pessoas, ou publicar conteúdo ilegal;',
      'tentar aceder a dados de outras pessoas, contornar regras do servidor ou abusar dos convites;',
      'fazer engenharia inversa ou automatizar a app.',
    ],
  },
  {
    id: 'pontos', titulo: 'Pontos, níveis e recompensas',
    paragrafos: ['Os pontos são validados pelo servidor e não têm valor em dinheiro nem se transferem entre contas. As regras de pontuação, os limites e os níveis podem ser ajustados pela equipa; as alterações aplicam-se a actividades futuras. Actividades sinalizadas podem ser revistas, e os pontos ganhos de forma indevida podem ser retirados.', 'As recompensas da Fezada são oferecidas por parceiros, sujeitas à sua disponibilidade e às condições indicadas em cada uma. O resgate fica pendente até o parceiro o validar.'],
  },
  {
    id: 'saude', titulo: 'Saúde e segurança',
    paragrafos: ['O exercício tem riscos. Usa a app de acordo com a tua condição física, respeita o trânsito e os locais onde treinas e, em caso de dúvida, fala com um profissional de saúde. A Deeko não presta aconselhamento médico.'],
  },
  {
    id: 'subscricao', titulo: 'Subscrição',
    paragrafos: ['A subscrição é opcional, paga por período (mensal, trimestral ou anual) e sem renovação automática. O preço que vale é o que a app mostra no momento do pagamento. Condições de cancelamento e reembolso em Cancelamento e reembolso.'],
  },
  {
    id: 'conteudo', titulo: 'O teu conteúdo',
    paragrafos: ['O que publicas continua a ser teu. Ao publicar, deixas-nos mostrá-lo a quem escolheste na app, pelo tempo em que o mantiveres. Podes apagá-lo quando quiseres. Podemos ocultar ou remover conteúdo que viole estes termos, depois de denúncias ou revisão da equipa.'],
  },
  {
    id: 'suspensao', titulo: 'Suspensão e encerramento',
    paragrafos: ['Podemos suspender ou terminar contas que violem estes termos, avisando-te sempre que possível. Podes eliminar a tua conta quando quiseres.'],
  },
  {
    id: 'responsabilidade', titulo: 'Responsabilidade',
    paragrafos: ['Fazemos o possível para a app funcionar sem falhas, mas ela é fornecida no estado em que está, e pode haver interrupções. Na medida permitida pela lei, não respondemos por danos indirectos nem por actos de parceiros ou outros utilizadores.'],
  },
  {
    id: 'lei', titulo: 'Lei aplicável',
    paragrafos: ['Estes termos regem-se pela lei angolana. Em caso de litígio, os tribunais competentes são os de Luanda, sem prejuízo dos teus direitos de consumidor.'],
  },
];

export const REEMBOLSO = [
  {
    id: 'funcionamento', titulo: 'Como funciona',
    paragrafos: ['Pagas cada período (mensal, trimestral ou anual) de uma só vez. Não há renovação automática: nunca cobramos nada sem tu pagares.', 'Quando o prazo acaba, a subscrição fica expirada e os anúncios voltam. Se renovares antes de acabar, os dias novos somam-se aos que ainda tens.', 'Avisamos-te alguns dias antes de a subscrição acabar.'],
  },
  {
    id: 'cancelar', titulo: 'Cancelar',
    paragrafos: ['Como não há renovação automática, não há nada para cancelar: basta não renovares e a subscrição termina no fim do prazo, mantendo os benefícios até lá.', 'Um pagamento que ainda não fizeste podes cancelá-lo no ecrã do pagamento. Se já enviaste o comprovativo de uma transferência e está em validação, já não se cancela.', 'Se pagares depois de cancelares ou de o prazo passar, o pagamento é aceite e a subscrição fica activa; se não era isso que querias, pede o reembolso.'],
  },
  {
    id: 'reembolso', titulo: 'Reembolso',
    paragrafos: [`Podes pedir o reembolso de um pagamento até ${REEMBOLSO_DIAS} dias depois de pagar, uma vez por pagamento, no ecrã desse pagamento (Subscrição › Pagamentos recentes), indicando o motivo.`, 'O reembolso é total. A nossa equipa analisa o pedido e, se for aceite, devolve o valor por transferência bancária; pode demorar alguns dias a aparecer na tua conta. Avisamos-te quando for decidido.', 'Ao ser reembolsado, a subscrição perde os dias desse pagamento: se não sobrarem dias, termina e os anúncios voltam.', `Passados os ${REEMBOLSO_DIAS} dias já não podes pedir pela app; casos excepcionais ficam ao critério da nossa equipa.`],
  },
  {
    id: 'outros', titulo: 'Outras situações',
    paragrafos: ['Se eliminares a tua conta, a subscrição termina nesse momento e o tempo que faltava não é devolvido. Se estiveres dentro do prazo de reembolso, pede-o antes de eliminar a conta.', 'A nossa equipa pode terminar uma subscrição que viole as regras de utilização da app. Nesse caso és avisado.'],
  },
];
