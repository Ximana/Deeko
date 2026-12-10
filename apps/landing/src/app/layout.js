import '@fontsource-variable/manrope';
import './globals.css';
import Cabecalho from '@/components/Cabecalho';
import Rodape from '@/components/Rodape';
import JsonLd from '@/components/JsonLd';
import { SITE, INDEXAVEL, urlAbsoluto } from '@/lib/site';

export const metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.nome}: ${SITE.slogan}`, template: `%s · ${SITE.nome}` },
  description: SITE.descricao,
  applicationName: SITE.nome,
  robots: INDEXAVEL ? { index: true, follow: true } : { index: false, follow: false },
};

export const viewport = { themeColor: '#ff073a', colorScheme: 'light' };

export default function RootLayout({ children }) {
  return (
    <html lang="pt-PT">
      <body>
        <a href="#conteudo" className="saltar">Saltar para o conteúdo</a>
        <Cabecalho />
        <main id="conteudo">{children}</main>
        <Rodape />
        <JsonLd dados={{
          '@context': 'https://schema.org',
          '@type': 'Organization',
          name: SITE.nome,
          url: SITE.url,
          logo: urlAbsoluto('/img/icone-app.png'),
          areaServed: 'AO',
          ...(SITE.contactos.apoio ? { email: SITE.contactos.apoio } : {}),
        }} />
      </body>
    </html>
  );
}
