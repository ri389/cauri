import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { Toaster } from '@/components/client';
import { FLASH_COOKIE } from '@/lib/session-cookies';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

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
    <html lang="fr" className={inter.variable}>
      <body>
        {children}
        <Toaster flash={flash === '' ? null : flash} />
      </body>
    </html>
  );
}
