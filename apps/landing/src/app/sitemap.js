import { ROTAS } from '@/lib/rotas';
import { urlAbsoluto } from '@/lib/site';

export const dynamic = 'force-static';

export default function sitemap() {
  return ROTAS.map(r => ({ url: urlAbsoluto(r.caminho), changeFrequency: 'monthly', priority: r.prioridade }));
}
