import { ORGANIZADORES } from '@/lib/conteudo';
import { SITE, ligacaoEmail, ligacaoWhatsapp } from '@/lib/site';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Parceiros e anunciantes',
  descricao: 'Oferece recompensas na Fezada, valida resgates no balcão, anuncia na Deeko ou organiza eventos pagos para uma comunidade que se mexe.',
  caminho: '/parceiros/',
});

export default function Parceiros() {
  const email = ligacaoEmail(SITE.contactos.parceiros, 'Parceria com a Deeko');
  const zap = ligacaoWhatsapp(SITE.contactos.whatsapp, 'Olá! Quero saber mais sobre parcerias com a Deeko.');
  return (
    <>
      <header className="contentor pagina-topo">
        <h1>Chega a quem se mexe</h1>
        <p className="lead">Lojas de desporto, ginásios, restaurantes, marcas e organizadores de eventos: a Deeko liga-te a pessoas que treinam todas as semanas.</p>
        <p className="botoes-linha">
          {email ? <a className="botao botao-marca" href={email}>Falar connosco</a> : <span className="botao botao-marca botao-inactivo" aria-disabled="true">Contacto em breve</span>}
          {zap && <a className="botao botao-contorno" href={zap} rel="noopener">WhatsApp</a>}
        </p>
      </header>

      <section className="seccao" aria-labelledby="formas-t">
        <div className="contentor">
          <h2 id="formas-t" className="seccao-titulo">Quatro formas de participar</h2>
          <ul className="sem-lista parceiros-grelha">
            {ORGANIZADORES.map(o => <li key={o.titulo}><h3>{o.titulo}</h3><p>{o.texto}</p></li>)}
          </ul>
        </div>
      </section>

      <section className="seccao seccao-suave" aria-labelledby="comeco-t">
        <div className="contentor estreito">
          <h2 id="comeco-t" className="seccao-titulo">Como começar</h2>
          <ol className="lista-simples">
            <li>Conta-nos quem és e o que queres oferecer ou anunciar.</li>
            <li>A equipa Deeko analisa e combina contigo as condições.</li>
            <li>Recebes acesso ao painel de parceiros para gerir recompensas e validar resgates.</li>
          </ol>
          <p className="mudo">Sem rastreio de utilizadores: a faixa de publicidade e a Fezada não usam dados pessoais para segmentar.</p>
        </div>
      </section>
    </>
  );
}
