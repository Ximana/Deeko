import PaginaLegal from '@/components/PaginaLegal';
import { REEMBOLSO } from '@/lib/legal';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Cancelamento e reembolso',
  descricao: 'A subscrição da Deeko não renova sozinha. Vê como cancelar e como pedir reembolso até 7 dias depois de pagar.',
  caminho: '/reembolso/',
});

export default function Reembolso() {
  return <PaginaLegal titulo="Cancelamento e reembolso" resumo="Pagamento único por período, sem renovação automática. Reembolso até 7 dias depois de pagar." seccoes={REEMBOLSO} contacto="apoio" />;
}
