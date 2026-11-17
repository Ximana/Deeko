import Link from 'next/link';
import Chamada from '@/components/Chamada';
import { PLANOS, BENEFICIOS, METODOS_PAGAMENTO, poupancaFace } from '@/lib/conteudo';
import { formatarKz } from '@/lib/formatos';
import { metaPagina } from '@/lib/meta';
import { REEMBOLSO_DIAS } from '@/lib/legal';

export const metadata = metaPagina({
  titulo: 'Planos e preços',
  descricao: 'A Deeko é gratuita. A subscrição é opcional, sem renovação automática, e paga-se por Multicaixa Express, referência ou transferência.',
  caminho: '/planos/',
});

export default function Planos() {
  return (
    <>
      <header className="contentor pagina-topo">
        <h1>Planos e preços</h1>
        <p className="lead">A app é gratuita, com todos os pontos, desafios e recompensas. A subscrição é um extra opcional e nunca renova sozinha.</p>
      </header>

      <section className="seccao" aria-labelledby="precos-t">
        <div className="contentor">
          <h2 id="precos-t" className="so-leitores">Preços</h2>
          <ul className="sem-lista planos">
            {PLANOS.map(p => {
              const poupa = poupancaFace(p);
              return (
                <li key={p.id} className={`plano${p.id === 'anual' ? ' plano-destaque' : ''}`}>
                  <h3>{p.nome}</h3>
                  <p className="plano-preco">{formatarKz(p.preco)}</p>
                  <p className="mudo">{p.duracaoDias} dias de acesso{p.meses > 1 ? ` · ${formatarKz(p.preco / p.meses)} por mês` : ''}</p>
                  {poupa > 0 && <p className="selo selo-marca">Poupas {poupa}%</p>}
                </li>
              );
            })}
          </ul>
          <p className="mudo">Preços de referência em kwanzas (AOA). O valor que pagas é sempre o que a app mostra no momento do pagamento.</p>
        </div>
      </section>

      <section className="seccao seccao-suave" aria-labelledby="inclui-t">
        <div className="contentor">
          <h2 id="inclui-t" className="seccao-titulo">O que inclui</h2>
          <ul className="sem-lista beneficios">
            {BENEFICIOS.map(b => (
              <li key={b.id}><h3>{b.titulo} {!b.activo && <span className="selo">Em breve</span>}</h3><p>{b.texto}</p></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="seccao" aria-labelledby="pagar-t">
        <div className="contentor">
          <h2 id="pagar-t" className="seccao-titulo">Como pagar</h2>
          <ul className="sem-lista metodos">
            {METODOS_PAGAMENTO.map(m => <li key={m.titulo}><h3>{m.titulo}</h3><p>{m.texto}</p></li>)}
          </ul>
        </div>
      </section>

      <section className="seccao seccao-suave" aria-labelledby="regras-t">
        <div className="contentor estreito">
          <h2 id="regras-t" className="seccao-titulo">Sem surpresas</h2>
          <ul className="lista-simples">
            <li>Não há renovação automática: nunca cobramos sem tu pagares.</li>
            <li>Se renovares antes de acabar, os dias novos somam-se aos que ainda tens.</li>
            <li>Avisamos-te alguns dias antes de a subscrição acabar.</li>
            <li>Reembolso total até {REEMBOLSO_DIAS} dias depois de pagar, no ecrã do pagamento.</li>
          </ul>
          <p><Link href="/reembolso/">Ler a política de cancelamento e reembolso</Link></p>
        </div>
      </section>

      <Chamada id="descarregar" titulo="Experimenta primeiro, subscreve depois." texto="Descarrega a app gratuita. A subscrição está lá dentro, quando quiseres." />
    </>
  );
}
