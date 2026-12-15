import type { Metadata, Viewport } from 'next';
import { getLocale } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import './globals.css';

const fontSizeScript = {
  __html: `try {
    document.documentElement.dataset.fontSize = localStorage.getItem('zone_font_size') || '100';
  } catch {}`,
};

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;700&family=JetBrains+Mono:wght@400;600&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap';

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
    <html lang={locale} dir={direction} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={fontSizeScript} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
      </head>
      <body className="antialiased text-foreground bg-background">{children}</body>
    </html>
  );
}
