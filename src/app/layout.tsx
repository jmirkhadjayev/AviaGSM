import './globals.css';
import type { ReactNode } from 'react';
import { Inter } from 'next/font/google';
import { getLang } from '@/lib/i18n/server';

// 17-dizayn: Inter (o'zbek kirilli uchun cyrillic-ext — ў қ ғ ҳ), build paytida yuklab olinadi va o'zimizdan beriladi
const inter = Inter({ subsets: ['latin', 'cyrillic', 'cyrillic-ext'], variable: '--font-inter', display: 'swap' });

export const metadata = { title: 'AviaGMS', description: 'Авиация ёқилғиси таъминоти, омбор ҳисоби, логистика ва таннарх', applicationName: 'AviaGMS' };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#1e3a5f' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={(await getLang()) === 'ru' ? 'ru' : 'uz-Cyrl'} className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
