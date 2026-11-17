import Link from 'next/link';

export const metadata = { title: 'Página não encontrada', robots: { index: false, follow: false } };

export default function NaoEncontrada() {
  return (
    <section className="contentor leitura pagina-topo centro">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/img/ilustracao-vazio-recompensas.png" alt="" width="220" height="220" className="ilustracao-pequena" />
      <h1>Esta página não existe</h1>
      <p className="lead">O endereço pode estar errado ou a página mudou de sítio.</p>
      <p><Link href="/" className="botao botao-marca">Ir para o início</Link></p>
    </section>
  );
}
