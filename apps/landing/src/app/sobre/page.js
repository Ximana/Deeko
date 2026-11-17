import Link from 'next/link';
import Chamada from '@/components/Chamada';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Sobre a Deeko',
  descricao: 'A Deeko é uma app angolana de desporto que transforma cada quilómetro em pontos e os pontos em recompensas reais.',
  caminho: '/sobre/',
});

export default function Sobre() {
  return (
    <>
      <header className="contentor pagina-topo">
        <h1>Sobre a Deeko</h1>
        <p className="lead">Uma app de desporto feita em Angola, em português, para quem quer mexer-se mais e ser reconhecido por isso.</p>
      </header>
      <section className="seccao">
        <div className="contentor estreito texto-corrido">
          <h2 className="seccao-titulo">Porque existe</h2>
          <p>Treinar é mais fácil quando alguém repara. A Deeko junta o registo de actividades por GPS, uma comunidade que se incentiva e uma loja onde o esforço se troca por coisas reais, oferecidas por parceiros locais.</p>
          <h2 className="seccao-titulo">No que acreditamos</h2>
          <ul className="lista-simples">
            <li><strong>Jogo justo.</strong> O servidor valida tudo. Ninguém sobe a fingir.</li>
            <li><strong>Transparência.</strong> As regras de pontuação, os limites e os preços estão à vista.</li>
            <li><strong>Privacidade.</strong> Sem venda de dados nem publicidade personalizada.</li>
            <li><strong>Feito para cá.</strong> Kwanzas, Multicaixa e a linguagem de quem corre em Luanda e no resto do país.</li>
          </ul>
          <p>Quer saber como as coisas funcionam por dentro? Começa por <Link href="/como-funciona/">Como funciona</Link>. Quer trabalhar connosco como parceiro? Vê <Link href="/parceiros/">Parceiros</Link>.</p>
        </div>
      </section>
      <Chamada id="descarregar" />
    </>
  );
}
