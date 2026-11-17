import Link from 'next/link';
import Faq from '@/components/Faq';
import JsonLd from '@/components/JsonLd';
import { FAQ } from '@/lib/conteudo';
import { SITE, ligacaoEmail } from '@/lib/site';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Perguntas frequentes',
  descricao: 'Respostas sobre pontos, níveis, recompensas, subscrição, pagamentos, privacidade e como apagar a conta na Deeko.',
  caminho: '/ajuda/',
});

export default function Ajuda() {
  const email = ligacaoEmail(SITE.contactos.apoio, 'Ajuda com a Deeko');
  return (
    <>
      <header className="contentor pagina-topo">
        <h1>Perguntas frequentes</h1>
        <p className="lead">Se não encontrares aqui o que procuras, escreve-nos.</p>
      </header>
      <section className="seccao"><div className="contentor estreito"><Faq grupos={FAQ} /></div></section>
      <section className="seccao seccao-suave">
        <div className="contentor estreito centro">
          <h2 className="seccao-titulo">Ainda com dúvidas?</h2>
          <p>{email ? <a className="botao botao-marca" href={email}>Escrever à equipa</a> : <Link className="botao botao-marca" href="/contactos/">Ver contactos</Link>}</p>
        </div>
      </section>
      <JsonLd dados={{
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: FAQ.flatMap(g => g.itens).map(i => ({ '@type': 'Question', name: i.p, acceptedAnswer: { '@type': 'Answer', text: i.r } })),
      }} />
    </>
  );
}
