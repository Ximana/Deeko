import Link from 'next/link';
import BotoesLoja from '@/components/BotoesLoja';
import Calculadora from '@/components/Calculadora';
import Chamada from '@/components/Chamada';
import Faq from '@/components/Faq';
import JsonLd from '@/components/JsonLd';
import { FUNCIONALIDADES, NIVEIS, PLANOS, FAQ, PASSOS, poupancaFace } from '@/lib/conteudo';
import { formatarKz, formatarInteiro } from '@/lib/formatos';
import { metaPagina } from '@/lib/meta';
import { SITE } from '@/lib/site';

export const metadata = metaPagina({ descricao: SITE.descricao, caminho: '/' });

const MAX_KM = NIVEIS[NIVEIS.length - 1].km;
const DESTAQUES = ['Como ganho pontos?', 'Se gastar pontos, desço de nível?', 'A subscrição renova sozinha?', 'Como troco os pontos?'];
const PERGUNTAS = [{ grupo: 'Perguntas rápidas', itens: FAQ.flatMap(g => g.itens).filter(i => DESTAQUES.includes(i.p)) }];

export default function Inicio() {
  return (
    <>
      <section className="heroi">
        <div className="contentor heroi-grelha">
          <div className="heroi-texto">
            <h1>Cada quilómetro vale pontos. Troca-os por recompensas.</h1>
            <p className="lead">A Deeko regista as tuas actividades de kibidi, matutinar e pedalar, valida o percurso e paga-te em pontos. Depois é só escolher a recompensa de um parceiro.</p>
            <BotoesLoja />
            <p className="heroi-nota">Gratuita. Em português, feita em Angola.</p>
          </div>
          <Calculadora />
        </div>
      </section>

      <section className="seccao" aria-labelledby="passos-t">
        <div className="contentor">
          <h2 id="passos-t" className="seccao-titulo">Da actividade à recompensa em quatro passos</h2>
          <ol className="passos">
            {PASSOS.map((p, i) => (
              <li key={p.titulo}>
                <span className="passo-n" aria-hidden="true">{i + 1}</span>
                <h3>{p.titulo}</h3>
                <p>{p.texto}</p>
              </li>
            ))}
          </ol>
          <p className="seccao-ligacao"><Link href="/como-funciona/">Ver as regras de pontuação</Link></p>
        </div>
      </section>

      <section className="seccao seccao-suave" aria-labelledby="func-t">
        <div className="contentor">
          <h2 id="func-t" className="seccao-titulo">Mais do que um contador de quilómetros</h2>
          <ul className="sem-lista func-grelha">
            {FUNCIONALIDADES.map(f => (
              <li key={f.id} className="func-item">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.imagem} alt="" width="72" height="72" loading="lazy" />
                <div>
                  <h3>{f.titulo}</h3>
                  <p>{f.resumo}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="seccao-ligacao"><Link href="/funcionalidades/">Ver todas as funcionalidades</Link></p>
        </div>
      </section>

      <section className="seccao" aria-labelledby="niveis-t">
        <div className="contentor niveis-bloco">
          <div>
            <h2 id="niveis-t" className="seccao-titulo">Seis níveis. Só se sobe.</h2>
            <p className="lead">O teu nível depende apenas dos quilómetros que percorres. Gastar pontos na Fezada nunca te faz descer.</p>
          </div>
          <ol className="niveis">
            {NIVEIS.map(n => (
              <li key={n.chave}>
                <span className="nivel-nome">{n.nome}</span>
                <span className="nivel-barra" aria-hidden="true"><span style={{ width: `${Math.max(4, Math.round((n.km / MAX_KM) * 100))}%` }} /></span>
                <span className="nivel-km">{n.km === 0 ? 'Ao entrar' : `${formatarInteiro(n.km)} km`}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="seccao seccao-escura" aria-labelledby="fezada-t">
        <div className="contentor fezada-bloco">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/ilustracao-vazio-recompensas.png" alt="" width="260" height="260" loading="lazy" className="ilustracao-grande" />
          <div>
            <h2 id="fezada-t" className="seccao-titulo">Pontos que se trocam por coisas reais</h2>
            <p className="lead">Na Fezada escolhes uma recompensa de um parceiro, resgatas e apresentas o código no balcão. Se desistires, os pontos voltam todos.</p>
            <p className="botoes-linha">
              <Link href="/funcionalidades/#fezada" className="botao botao-marca">Conhecer a Fezada</Link>
              <Link href="/parceiros/" className="botao botao-contorno-claro">Sou um parceiro</Link>
            </p>
          </div>
        </div>
      </section>

      <section className="seccao" aria-labelledby="planos-t">
        <div className="contentor">
          <h2 id="planos-t" className="seccao-titulo">A app é gratuita. A subscrição é opcional.</h2>
          <p className="lead">Tira os anúncios da app. Pagas um período de cada vez e nunca renova sozinha.</p>
          <ul className="sem-lista planos-mini">
            {PLANOS.map(p => (
              <li key={p.id}>
                <h3>{p.nome}</h3>
                <p className="plano-preco">{formatarKz(p.preco)}</p>
                {poupancaFace(p) > 0 && <p className="mudo">Poupas {poupancaFace(p)}% face ao mensal</p>}
              </li>
            ))}
          </ul>
          <p className="seccao-ligacao"><Link href="/planos/">Ver planos e formas de pagamento</Link></p>
        </div>
      </section>

      <section className="seccao seccao-suave" aria-labelledby="faq-inicio">
        <div className="contentor estreito">
          <h2 id="faq-inicio" className="seccao-titulo">Dúvidas habituais</h2>
          <Faq grupos={PERGUNTAS} />
          <p className="seccao-ligacao"><Link href="/ajuda/">Todas as perguntas frequentes</Link></p>
        </div>
      </section>

      <Chamada id="descarregar" />

      <JsonLd dados={{
        '@context': 'https://schema.org',
        '@type': 'MobileApplication',
        name: SITE.nome,
        applicationCategory: 'HealthApplication',
        operatingSystem: 'Android, iOS',
        description: SITE.descricao,
        inLanguage: 'pt-PT',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'AOA' },
      }} />
    </>
  );
}
