// ---------------------------------------------------------------------
// SUBSCRIÇÃO - catálogo de reserva, benefícios e métodos de pagamento
// ---------------------------------------------------------------------
// Os planos reais vêm do Firestore (`planosSubscricao`, geridos no back-office › Planos). Este ficheiro tem:
//  - `PLANOS_PADRAO`: catálogo de reserva, usado se a leitura falhar (e na sessão
//    demo). O back-office é sempre a autoridade: o valor cobrado é o que o SERVIDOR
//    decide ao criar o pagamento, nunca o que a app mostra.
//  - `BENEFICIOS`: o que a subscrição inclui. `estado: 'EM_BREVE'` mostra
//    um selo "Em breve" - só passa a 'ACTIVO' quando a funcionalidade existir.
//  - `METODOS_PAGAMENTO`: as duas formas de pagar (Multicaixa Express e pagamento por referência).
//  - `DADOS_DEMO`: dados FICTÍCIOS usados só na sessão demo. Os dados
//    bancários e a entidade reais NUNCA ficam na app: vêm da API, para
//    ninguém pagar para uma conta desactualizada.
// Contrato da API e instruções: ver docs/SUBSCRICAO.md .

export const MOEDA = 'AOA';

export const PLANOS_PADRAO = [
  { id: 'mensal', nome: 'Mensal', duracaoDias: 30, preco: 1500 },
  { id: 'trimestral', nome: 'Trimestral', duracaoDias: 90, preco: 4000 },
  { id: 'anual', nome: 'Anual', duracaoDias: 365, preco: 14000 },
];

// true = se a API de planos falhar, mostra `PLANOS_PADRAO`.
// false = mostra erro com "Tentar novamente" (mais seguro se os preços mudam muito).
export const USAR_PLANOS_PADRAO_SE_API_FALHAR = true;

// A subscrição NÃO renova sozinha: a partir de quantos dias do fim o ecrã Subscrição avisa «prolonga agora».
// (O servidor envia ainda um lembrete push 3 dias antes: functions/subscricao/modelo.js, `DIAS_AVISO_RENOVACAO`.)
export const DIAS_AVISO_RENOVACAO = 7;

// REGRA: um benefício só passa a 'ACTIVO' quando a funcionalidade EXISTE na app (e o código que a bloqueia usa
// `temBeneficio(id)` do ContextoSubscricao). Hoje só «sem-anuncios». `EM_BREVE` mostra o selo "Em breve" e nunca dá nada.
// O teste __tests__/subscricaoFase12.test.js falha se alguém activar um benefício sem actualizar a lista de «implementados».
export const BENEFICIOS = [
  {
    id: 'sem-anuncios',
    icone: 'slash',
    titulo: 'Experiência sem anúncios',
    texto: 'O espaço de publicidade desaparece de todas as telas.',
    estado: 'ACTIVO',
  },
  {
    id: 'estatisticas',
    icone: 'bar-chart-2',
    titulo: 'Estatísticas avançadas',
    texto: 'Mais detalhe sobre o teu ritmo, percursos e evolução.',
    estado: 'EM_BREVE',
  },
  {
    id: 'fezada',
    icone: 'gift',
    titulo: 'Vantagens na Fezada',
    texto: 'Recompensas e ofertas extra dos parceiros.',
    estado: 'EM_BREVE',
  },
];

export const METODOS_PAGAMENTO = [
  {
    id: 'MULTICAIXA_EXPRESS',
    titulo: 'Multicaixa Express',
    descricao: 'Pagas com o teu número: aprovas o pedido na app Multicaixa Express.',
    icone: 'smartphone',
  },
  {
    id: 'REFERENCIA',
    titulo: 'Pagamento por referência',
    descricao: 'Geramos uma referência para pagares num ATM, no Multicaixa Express ou no internet banking.',
    icone: 'hash',
  },
];

// De quanto em quanto tempo o ecrã de pagamento pergunta à API se já pagou.
export const INTERVALO_VERIFICACAO_MS = 4000;

// Só para a sessão demo (ver utils/subscricaoSimulada.js). Tudo fictício.
export const DADOS_DEMO = {
  banco: 'Banco Demo (simulação)',
  titular: 'Deeko (demonstração)',
  iban: 'AO06 0000 0000 0000 0000 0000 0',
  entidade: '00000',
};
