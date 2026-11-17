import './globals.css';
import { ProvedorAuth } from '@/lib/auth';
import { ProvedorAvisos } from '@/components/Avisos';

export const metadata = {
  title: 'Deeko Back-office',
  description: 'Gestão de conteúdo e regras da Deeko',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="pt-PT">
      <body>
        <ProvedorAvisos>
          <ProvedorAuth>{children}</ProvedorAuth>
        </ProvedorAvisos>
      </body>
    </html>
  );
}
