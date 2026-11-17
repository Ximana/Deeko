/**
 * Back-office Deeko: aplicação 100 % cliente (login + Firestore + Functions), exportada como site
 * estático e servida pelo Firebase Hosting - um deploy por ambiente (dev / staging / prod).
 * Sem servidor Next: a segurança está nas regras do Firestore e nas Cloud Functions `admin*`.
 */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
