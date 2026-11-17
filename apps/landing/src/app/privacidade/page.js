import PaginaLegal from '@/components/PaginaLegal';
import { PRIVACIDADE } from '@/lib/legal';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Política de privacidade',
  descricao: 'Que dados a Deeko recolhe, para que os usa, com quem os partilha e como exerces os teus direitos.',
  caminho: '/privacidade/',
});

export default function Privacidade() {
  return <PaginaLegal titulo="Política de privacidade" resumo="Explicamos, em linguagem simples, que dados tratamos e porquê." seccoes={PRIVACIDADE} />;
}
