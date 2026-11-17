import { INDEXAVEL, urlAbsoluto } from '@/lib/site';

export const dynamic = 'force-static';

/** Só a produção é indexável: dev e staging não aparecem nos motores de pesquisa. */
export default function robots() {
  return INDEXAVEL
    ? { rules: [{ userAgent: '*', allow: '/', disallow: ['/convite/', '/p/'] }], sitemap: urlAbsoluto('/sitemap.xml') }
    : { rules: [{ userAgent: '*', disallow: '/' }] };
}
