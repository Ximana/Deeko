import Link from 'next/link';
import { SITE, ligacaoEmail, ligacaoWhatsapp } from '@/lib/site';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Contactos',
  descricao: 'Como falar com a equipa da Deeko: apoio, privacidade e parcerias.',
  caminho: '/contactos/',
});

export default function Contactos() {
  const c = SITE.contactos;
  const linhas = [
    { titulo: 'Apoio', texto: 'Dúvidas sobre a app, pontos, pagamentos ou a tua conta.', email: c.apoio, assunto: 'Apoio Deeko' },
    { titulo: 'Privacidade', texto: 'Pedidos sobre os teus dados pessoais.', email: c.privacidade, assunto: 'Privacidade Deeko' },
    { titulo: 'Parcerias e anúncios', texto: 'Recompensas, eventos e a faixa de publicidade.', email: c.parceiros, assunto: 'Parceria com a Deeko' },
  ];
  const zap = ligacaoWhatsapp(c.whatsapp, 'Olá, Deeko!');
  return (
    <>
      <header className="contentor pagina-topo">
        <h1>Contactos</h1>
        <p className="lead">Escolhe o assunto e escreve-nos. Respondemos em português.</p>
      </header>
      <section className="seccao">
        <div className="contentor estreito">
          <ul className="sem-lista contactos">
            {linhas.map(l => (
              <li key={l.titulo}>
                <h2>{l.titulo}</h2>
                <p>{l.texto}</p>
                <p>{l.email ? <a href={ligacaoEmail(l.email, l.assunto)}>{l.email}</a> : <span className="mudo">Email a indicar antes do lançamento</span>}</p>
              </li>
            ))}
            {zap && <li><h2>WhatsApp</h2><p>Para conversas rápidas.</p><p><a href={zap} rel="noopener">Abrir conversa</a></p></li>}
          </ul>
          <p className="mudo">Antes de escrever, vê as <Link href="/ajuda/">perguntas frequentes</Link>: a resposta pode estar lá.</p>
        </div>
      </section>
    </>
  );
}
