import { SITE, INDEXAVEL, urlAbsoluto } from './site';

/** Metadados de uma página (título, descrição, canónico, Open Graph). `caminho` com barras: '/planos/'. */
export function metaPagina({ titulo, descricao = SITE.descricao, caminho = '/' }) {
  const url = urlAbsoluto(caminho);
  const completo = titulo ? `${titulo} · ${SITE.nome}` : `${SITE.nome}: ${SITE.slogan}`;
  return {
    title: titulo ? titulo : { absolute: completo },
    description: descricao,
    alternates: { canonical: url },
    robots: INDEXAVEL ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: { type: 'website', locale: 'pt_PT', siteName: SITE.nome, title: completo, description: descricao, url, images: [{ url: urlAbsoluto('/og-padrao.png'), width: 1200, height: 630, alt: 'Deeko sport' }] },
    twitter: { card: 'summary_large_image', title: completo, description: descricao, images: [urlAbsoluto('/og-padrao.png')] },
  };
}
