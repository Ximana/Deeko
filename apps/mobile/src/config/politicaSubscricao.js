// ---------------------------------------------------------------------
// POLÍTICA DE CANCELAMENTO E REEMBOLSO DA SUBSCRIÇÃO (visível na app)
// ---------------------------------------------------------------------
// O texto é construído a partir das MESMAS constantes que o código usa (`REEMBOLSO_JANELA_DIAS`), para o que se lê no ecrã nunca
// divergir do que o servidor faz (functions/pagamentos/modelo.js e functions/subscricao/). O __tests__/subscricaoFase12.test.js confere.
// ⚠️ Texto operacional escrito a partir do comportamento do sistema: o jurídico deve revê-lo antes do lançamento (docs/SUBSCRICAO.md).
import { REEMBOLSO_JANELA_DIAS } from '../utils/subscricao';

export const RESUMO_POLITICA =
  'Pagamento único por período, sem renovação automática. Reembolso até '
  + `${REEMBOLSO_JANELA_DIAS} dias depois de pagar.`;

export const POLITICA_SUBSCRICAO = [
  {
    id: 'funcionamento',
    titulo: 'Como funciona',
    paragrafos: [
      'Pagas cada período (mensal, trimestral ou anual) de uma só vez. Não há renovação automática: nunca cobramos nada sem tu pagares.',
      'Quando o prazo acaba, a subscrição fica expirada e os anúncios voltam. Se renovares antes de acabar, os dias novos somam-se aos que ainda tens.',
      'Avisamos-te alguns dias antes de a subscrição acabar.',
    ],
  },
  {
    id: 'cancelar',
    titulo: 'Cancelar',
    paragrafos: [
      'Como não há renovação automática, não há nada para cancelar: basta não renovares e a subscrição termina no fim do prazo, mantendo os benefícios até lá.',
      'Um pagamento que ainda não fizeste (por pagar) podes cancelá-lo no ecrã do pagamento. Se já enviaste o comprovativo de uma transferência e está em validação, já não se cancela.',
      'Se pagares depois de cancelares ou de o prazo passar, o pagamento é aceite e a subscrição fica activa; se não era isso que querias, pede o reembolso.',
    ],
  },
  {
    id: 'reembolso',
    titulo: 'Reembolso',
    paragrafos: [
      `Podes pedir o reembolso de um pagamento até ${REEMBOLSO_JANELA_DIAS} dias depois de pagar, uma vez por pagamento, no ecrã desse pagamento (Subscrição › Pagamentos recentes), indicando o motivo.`,
      'O reembolso é total. A nossa equipa analisa o pedido e, se for aceite, devolve o valor por transferência bancária; pode demorar alguns dias a aparecer na tua conta. Avisamos-te quando for decidido.',
      'Ao ser reembolsado, a subscrição perde os dias desse pagamento: se não sobrarem dias, termina e os anúncios voltam.',
      `Passados os ${REEMBOLSO_JANELA_DIAS} dias já não podes pedir pela app; casos excepcionais ficam ao critério da nossa equipa.`,
    ],
  },
  {
    id: 'outros',
    titulo: 'Outras situações',
    paragrafos: [
      'Se eliminares a tua conta, a subscrição termina nesse momento e o tempo que faltava não é devolvido. Se estiveres dentro do prazo de reembolso, pede-o antes de eliminar a conta.',
      'A nossa equipa pode terminar uma subscrição que viole as regras de utilização da app. Nesse caso és avisado.',
    ],
  },
];
