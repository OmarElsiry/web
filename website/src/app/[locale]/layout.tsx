import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { LocaleDocumentSync } from '@/components/LocaleDocumentSync';
import { MobileThemeProvider } from '@/components/ThemeProvider';
import { ChunkRecoveryGuard } from '@/components/ChunkRecoveryGuard';
import { AppUpdateManager } from '@/components/AppUpdateManager';

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as (typeof routing.locales)[number])) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <NextIntlClientProvider messages={messages}>
      <MobileThemeProvider>
        <ChunkRecoveryGuard />
        <LocaleDocumentSync locale={locale} />
        <AppUpdateManager />
        {children}
      </MobileThemeProvider>
    </NextIntlClientProvider>
  );
}
