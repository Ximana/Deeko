/**
 * Site público da Deeko: 100 % estático (output: 'export'), servido pelo Firebase Hosting no domínio da app
 * (o mesmo site que serve /convite/** e /p/** e os ficheiros .well-known: ver firebase/firebase.json e docs/adr/0004-landing.md).
 * Sem servidor Next e sem chamadas a Firebase: não há segredos neste app.
 */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
