/** Perguntas e respostas com <details>: funciona sem JavaScript e com teclado. */
export default function Faq({ grupos }) {
  return (
    <div className="faq">
      {grupos.map(g => (
        <section key={g.grupo} aria-labelledby={`faq-${g.grupo}`}>
          <h2 id={`faq-${g.grupo}`} className="faq-grupo">{g.grupo}</h2>
          {g.itens.map(i => (
            <details key={i.p} className="faq-item">
              <summary>{i.p}</summary>
              <p>{i.r}</p>
            </details>
          ))}
        </section>
      ))}
    </div>
  );
}
