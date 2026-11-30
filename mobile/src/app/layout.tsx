import type { Metadata, Viewport } from 'next';
import { getLocale } from 'next-intl/server';
import {
  Cairo,
  IBM_Plex_Sans_Arabic,
  Plus_Jakarta_Sans,
  JetBrains_Mono,
} from 'next/font/google';
import { routing } from '@/i18n/routing';
import './globals.css';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['600', '700', '800'],
  variable: '--font-cairo',
  display: 'swap',
});

const ibmArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '700'],
  variable: '--font-ibm-arabic',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
  preload: false,
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '600'],
  variable: '--font-jetbrains',
  display: 'swap',
  preload: false,
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F8F9FA' },
    { media: '(prefers-color-scheme: dark)', color: '#0F1115' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'ZONE ERP — المبيعات والمخازن',
  description:
    'نظام ZONE ERP لإدارة نقطة البيع، الفواتير، المرتجعات، المخزون، العملاء، والحسابات بتجربة أندرويد مخصصة.',
  applicationName: 'ZONE ERP',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ZONE ERP',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
  openGraph: {
    title: 'ZONE ERP — المبيعات والمخازن',
    description:
      'نظام ZONE ERP لإدارة نقطة البيع، الفواتير، المرتجعات، المخزون، العملاء، والحسابات.',
    type: 'website',
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let locale: string = routing.defaultLocale;
  try {
    const resolved = await getLocale();
    if (routing.locales.includes(resolved as (typeof routing.locales)[number])) {
      locale = resolved;
    }
  } catch {
    locale = routing.defaultLocale;
  }

  const direction = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <html
      lang={locale}
      dir={direction}
      suppressHydrationWarning
      className={`${cairo.variable} ${ibmArabic.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="antialiased text-foreground bg-background">{children}</body>
    </html>
  );
}
