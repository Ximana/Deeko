'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

export const NAVEGACAO = [
  { href: '/como-funciona/', texto: 'Como funciona' },
  { href: '/funcionalidades/', texto: 'Funcionalidades' },
  { href: '/planos/', texto: 'Planos' },
  { href: '/parceiros/', texto: 'Parceiros' },
  { href: '/ajuda/', texto: 'Ajuda' },
];

export default function Cabecalho() {
  const caminho = usePathname();
  const [aberto, setAberto] = useState(false);
  const fechar = () => setAberto(false);

  return (
    <header className="cabecalho">
      <div className="contentor cabecalho-linha">
        <Link href="/" className="marca-ligacao" onClick={fechar} aria-label="Deeko, página inicial">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/logo-deeko-preto.png" alt="" width="120" height="45" className="logo" />
        </Link>
        <nav id="menu" className={`menu${aberto ? ' aberto' : ''}`} aria-label="Principal">
          {NAVEGACAO.map(i => (
            <Link key={i.href} href={i.href} onClick={fechar} aria-current={caminho === i.href ? 'page' : undefined}>{i.texto}</Link>
          ))}
          <Link href="/#descarregar" className="botao botao-marca menu-cta" onClick={fechar}>Descarregar</Link>
        </nav>
        <button type="button" className="menu-botao" aria-expanded={aberto} aria-controls="menu" onClick={() => setAberto(v => !v)}>
          <span className="so-leitores">{aberto ? 'Fechar menu' : 'Abrir menu'}</span>
          <span aria-hidden="true" className="menu-icone" />
        </button>
      </div>
    </header>
  );
}
