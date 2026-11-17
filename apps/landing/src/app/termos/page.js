import PaginaLegal from '@/components/PaginaLegal';
import { TERMOS } from '@/lib/legal';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Termos de uso',
  descricao: 'As regras para usar a Deeko: conta, actividades, pontos, recompensas, subscrição e conteúdo.',
  caminho: '/termos/',
});

export default function Termos() {
  return <PaginaLegal titulo="Termos de uso" resumo="As regras do jogo, para todos jogarem em igualdade." seccoes={TERMOS} contacto="apoio" />;
}
