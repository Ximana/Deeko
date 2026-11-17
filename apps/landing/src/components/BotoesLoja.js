import { SITE } from '@/lib/site';

function Botao({ href, titulo, subtitulo }) {
  const conteudo = (<><span className="loja-pequeno">{subtitulo}</span><span className="loja-grande">{titulo}</span></>);
  if (!href) return <span className="loja loja-breve" aria-disabled="true">{conteudo}</span>;
  return <a className="loja" href={href} rel="noopener">{conteudo}</a>;
}

/** Botões das lojas. Sem link configurado, aparecem como «Em breve» (não são ligações mortas). */
export default function BotoesLoja({ escuro = false }) {
  const { playStore, appStore } = SITE.lojas;
  return (
    <div className={`lojas${escuro ? ' lojas-escuro' : ''}`}>
      <Botao href={playStore} titulo="Google Play" subtitulo={playStore ? 'Disponível no' : 'Em breve no'} />
      <Botao href={appStore} titulo="App Store" subtitulo={appStore ? 'Disponível na' : 'Em breve na'} />
    </div>
  );
}
