import PaginaLegal from '@/components/PaginaLegal';
import { SITE, ligacaoEmail } from '@/lib/site';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Eliminar conta e dados',
  descricao: 'Como eliminar a tua conta Deeko e que dados são apagados ou anonimizados.',
  caminho: '/eliminar-conta/',
});

const SECCOES = [
  {
    id: 'na-app', titulo: 'Na app',
    paragrafos: ['A forma mais rápida é pela própria app, com a sessão iniciada:'],
    lista: ['Abre a Deeko e vai ao teu Perfil.', 'Entra em Definições.', 'Escolhe Eliminar conta e confirma (se a conta tiver palavra-passe, pedimos-a).'],
  },
  {
    id: 'apagado', titulo: 'O que é apagado',
    paragrafos: ['A eliminação apaga o teu perfil e tudo o que está ligado a ti na comunidade:'],
    lista: [
      'as tuas actividades e percursos;',
      'as tuas publicações, comentários e reacções;',
      'as tuas amizades, pedidos e bloqueios;',
      'a tua participação em clubes e eventos (se eras dono de um clube, a posse passa a outro administrador; se não houver, o clube é eliminado);',
      'a tua subscrição, que termina no momento. O tempo que faltava não é devolvido: se estiveres dentro do prazo de reembolso, pede-o antes.',
    ],
  },
  {
    id: 'fica', titulo: 'O que fica',
    paragrafos: ['Os registos de pagamentos ficam sem ligação a ti (anonimizados), porque a contabilidade os exige, e as fotos de comprovativo são apagadas. Podem existir cópias de segurança durante um período limitado.'],
  },
  {
    id: 'sem-app', titulo: 'Sem acesso à app?',
    paragrafos: ['Se já não consegues entrar na conta, pede-nos a eliminação pelo email de privacidade, a partir do endereço com que te registaste, e indica o teu nome. Poderemos pedir uma confirmação de identidade.'],
  },
];

export default function EliminarConta() {
  const email = SITE.contactos.privacidade;
  return (
    <PaginaLegal titulo="Eliminar conta e dados" resumo="Podes apagar a tua conta quando quiseres. Eis como e o que acontece."
      seccoes={SECCOES} rodape={email ? <p><a className="botao botao-contorno" href={ligacaoEmail(email, 'Pedido de eliminação de conta')}>Pedir eliminação por email</a></p> : null} />
  );
}
