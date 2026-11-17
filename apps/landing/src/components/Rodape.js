import Link from 'next/link';
import { SITE, ligacaoEmail } from '@/lib/site';

const COLUNAS = [
  { titulo: 'A app', itens: [['/como-funciona/', 'Como funciona'], ['/funcionalidades/', 'Funcionalidades'], ['/planos/', 'Planos']] },
  { titulo: 'Deeko', itens: [['/sobre/', 'Sobre'], ['/parceiros/', 'Parceiros'], ['/contactos/', 'Contactos'], ['/ajuda/', 'Perguntas frequentes']] },
  { titulo: 'Legal', itens: [['/privacidade/', 'Privacidade'], ['/termos/', 'Termos de uso'], ['/reembolso/', 'Cancelamento e reembolso'], ['/eliminar-conta/', 'Eliminar conta e dados']] },
];

export default function Rodape() {
  const email = SITE.contactos.apoio;
  return (
    <footer className="rodape">
      <div className="contentor rodape-grelha">
        <div className="rodape-marca">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/logo-deeko-branco.png" alt="Deeko" width="120" height="45" className="logo" />
          <p>{SITE.slogan}</p>
          {email && <p><a href={ligacaoEmail(email)}>{email}</a></p>}
        </div>
        {COLUNAS.map(c => (
          <nav key={c.titulo} aria-label={c.titulo}>
            <h2 className="rodape-titulo">{c.titulo}</h2>
            <ul className="sem-lista">
              {c.itens.map(([href, texto]) => <li key={href}><Link href={href}>{texto}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
      <div className="contentor rodape-fim">
        <small>© {new Date().getFullYear()} Deeko. Feito em Angola.</small>
      </div>
    </footer>
  );
}
