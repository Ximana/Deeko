/** Dados estruturados (schema.org) para os motores de pesquisa. */
export default function JsonLd({ dados }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(dados).replace(/</g, '\\u003c') }} />;
}
