import type { Metadata, Viewport } from 'next';
import { Poppins } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { Toaster } from '@/components/client';
import { FLASH_COOKIE } from '@/lib/session-cookies';
import './globals.css';

// Poppins is not a variable font: load only the weights the design uses.
const poppins = Poppins({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-poppins',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Cauri', template: '%s · Cauri' },
  description: 'Vos tontines, claires pour tout le monde.',
  robots: { index: false },
};

export const viewport: Viewport = {
  themeColor: '#0E4D64',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const flash = (await cookies()).get(FLASH_COOKIE)?.value ?? null;
  return (
    <html lang="fr" className={poppins.variable}>
      <body>
        {children}
        <Toaster flash={flash === '' ? null : flash} />
      </body>
    </html>
  );
}
