import { SITE } from '@/lib/site';

export const dynamic = 'force-static';

export default function manifest() {
  return {
    name: SITE.nome,
    short_name: SITE.nome,
    description: SITE.descricao,
    lang: 'pt-PT',
    start_url: '/',
    display: 'browser',
    background_color: '#ffffff',
    theme_color: '#ff073a',
    icons: [{ src: '/img/icone-app.png', sizes: '1024x1024', type: 'image/png' }],
  };
}
