import { SITE, DATA_TEXTOS_LEGAIS, ligacaoEmail } from '@/lib/site';
import { formatarData } from '@/lib/formatos';
import { EM_PRODUCAO } from '@/lib/ambientes';

/** Estrutura das páginas legais: título, data, aviso de rascunho (fora de produção), índice e secções. */
export default function PaginaLegal({ titulo, resumo, seccoes, contacto = 'privacidade', rodape = null, children }) {
  const email = SITE.contactos[contacto] ?? SITE.contactos.apoio;
  const t = SITE.titular;
  return (
    <article className="contentor leitura">
      <header className="pagina-topo">
        <h1>{titulo}</h1>
        <p className="lead">{resumo}</p>
        <p className="mudo">Última actualização: {formatarData(DATA_TEXTOS_LEGAIS)}</p>
        {!SITE.textosLegaisRevistos && !EM_PRODUCAO && (
          <p className="aviso" role="note"><strong>Rascunho.</strong> Este texto ainda não foi revisto pelo jurídico e só está visível fora de produção.</p>
        )}
      </header>

      {seccoes.length > 3 && (
        <nav aria-label="Nesta página" className="indice">
          <ol>{seccoes.map(s => <li key={s.id}><a href={`#${s.id}`}>{s.titulo}</a></li>)}</ol>
        </nav>
      )}

      {seccoes.map(s => (
        <section key={s.id} id={s.id} className="legal-seccao">
          <h2>{s.titulo}</h2>
          {s.paragrafos.map(p => <p key={p}>{p}</p>)}
          {s.lista && <ul>{s.lista.map(i => <li key={i}>{i}</li>)}</ul>}
        </section>
      ))}

      {children}

      <section id="contacto" className="legal-seccao">
        <h2>Contactos</h2>
        <p>{t.nome ?? 'Titular: a indicar antes do lançamento'}{t.nif ? ` · NIF ${t.nif}` : ''}{t.morada ? ` · ${t.morada}` : ''}</p>
        <p>{email ? <>Escreve-nos para <a href={ligacaoEmail(email)}>{email}</a>.</> : 'Email de contacto: a indicar antes do lançamento.'}</p>
        {rodape}
      </section>
    </article>
  );
}
