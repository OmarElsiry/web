'use client';

import Image from 'next/image';
import { useState, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  ExternalLink,
  Info,
  Loader2,
  AlertCircle,
  Sun,
  Moon,
  Globe,
  Smartphone,
  ShieldCheck,
  BarChart3,
  Package,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, usePathname } from '@/i18n/routing';
import { useMobileTheme } from '@/components/ThemeProvider';
import { ApkDownloadButton } from '@/components/ApkDownloadButton';

function TopUtilityBar({
  isRtl,
  mobileAppUrl,
  onSwitchToAndroid,
  theme,
  onToggleTheme,
  onToggleLocale,
}: {
  isRtl: boolean;
  mobileAppUrl: string;
  onSwitchToAndroid: () => void;
  theme: string;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
}) {
  return (
    <header className="w-full bg-white dark:bg-card border-b border-border/60 pt-safe shrink-0">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-card border border-border p-1 flex items-center justify-center overflow-hidden">
            <Image
              unoptimized
              src="/zone-logo.png"
              alt="ZONE ERP"
              width={36}
              height={36}
              loading="eager"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <span className="text-base font-extrabold tracking-tight whitespace-nowrap">ZONE ERP</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ApkDownloadButton isAr={isRtl} variant="toolbar" />
          {mobileAppUrl && (
            <button
              type="button"
              onClick={onSwitchToAndroid}
              className="h-10 px-3.5 rounded-xl bg-card border border-border hover:bg-secondary text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Smartphone size={15} className="text-primary" />
              <span>{isRtl ? 'نسخة الأندرويد' : 'Android App'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="w-10 h-10 rounded-xl bg-card border border-border hover:bg-secondary flex items-center justify-center transition-colors"
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            onClick={onToggleLocale}
            className="h-10 px-3 rounded-xl bg-card border border-border hover:bg-secondary text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Globe size={15} />
            <span>{isRtl ? 'EN' : 'عربي'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}

function BrandCapabilitiesPanel({ isRtl }: { isRtl: boolean }) {
  return (
    <section className="hidden lg:flex lg:col-span-6 flex-col justify-center space-y-8 pe-6">
      <div className="space-y-4">
        <p className="text-sm font-semibold text-primary">
          {isRtl ? 'منصة إدارة الأعمال المتكاملة' : 'Unified Operations Platform'}
        </p>
        <h1 className="text-4xl font-extrabold tracking-tight leading-tight text-balance">
          {isRtl
            ? 'إدارة المبيعات والمخازن والحسابات بدقة وسرعة في مكان واحد'
            : 'Run sales, inventory, and accounts with clarity and speed'}
        </h1>
        <p className="text-base text-muted-foreground leading-relaxed max-w-lg">
          {isRtl
            ? 'نقطة بيع فورية، تتبع دقيق لحركة المخزون عبر المخازن والسيارات، وتقارير أرباح ومديونيات محدثة لحظياً.'
            : 'Fast point of sale, multi-location stock control across warehouses and vans, and real-time profit and receivables reporting.'}
        </p>
      </div>

      <div className="space-y-4 pt-4 border-t border-border max-w-lg">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Package size={18} />
          </div>
          <div>
            <h2 className="text-sm font-bold">
              {isRtl ? 'جرد ومخزون لحظي متعدد المواقع' : 'Multi-Location Real-Time Inventory'}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
              {isRtl
                ? 'متابعة الوارد والحركات والتسعير الجماعي وتحديث الكميات تلقائياً مع كل فاتورة ومرتجع.'
                : 'Track incoming stock, transfers, bulk pricing adjustments, and automatic stock updates per sale or refund.'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <BarChart3 size={18} />
          </div>
          <div>
            <h2 className="text-sm font-bold">
              {isRtl ? 'تقارير أرباح ومديونيات جاهزة للطباعة' : 'Print-Ready Profits & Receivables'}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
              {isRtl
                ? 'كشوفات حسابات العملاء وتقارير المخزون PDF وتصدير المبيعات اليومية والشهرية بضغطة واحدة.'
                : 'Customer statements, warehouse PDF stock sheets, and daily or monthly CSV exports in one click.'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck size={18} />
          </div>
          <div>
            <h2 className="text-sm font-bold">
              {isRtl ? 'صلاحيات دقيقة وسجل تدقيق كامل' : 'Role-Based Access & Full Audit Trail'}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
              {isRtl
                ? 'تحكم كامل بصلاحيات كل موظف ومتابعة كل عملية بيع أو تعديل أو استرجاع.'
                : 'Granular screen permissions per team role with complete operational audit logs.'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function LoginPage() {
  const t = useTranslations('Login');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const isRtl = locale === 'ar';
  const { theme, toggleTheme } = useMobileTheme();

  const [error, setError] = useState<string | null>(null);
  const [cookiesBlocked, setCookiesBlocked] = useState(false);
  const [hintMessage, setHintMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;

    setError(null);
    setCookiesBlocked(false);
    setHintMessage(null);
    setPending(true);

    const formData = new FormData(e.currentTarget);
    const email = String(formData.get('email') || '').trim();
    const password = String(formData.get('password') || '');

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password }),
      });

      const payload = (await response.json().catch(() => null)) as { success?: boolean; error?: string } | null;

      if (!response.ok || !payload?.success) {
        setError(payload?.error || t('invalidCredentials'));
        setPending(false);
        return;
      }

      const sessionResponse = await fetch('/api/auth/session', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const sessionPayload = (await sessionResponse.json().catch(() => null)) as {
        authenticated?: boolean;
      } | null;

      if (!sessionPayload?.authenticated) {
        setCookiesBlocked(true);
        setError(t('cookiesBlockedError'));
        setPending(false);
        return;
      }

      window.location.assign(`/${locale}/dashboard`);
    } catch {
      setError(t('invalidCredentials'));
      setPending(false);
    }
  }

  const rawMobileAppUrl = (process.env.NEXT_PUBLIC_MOBILE_APP_URL || '').trim();
  const mobileAppUrl = rawMobileAppUrl.endsWith('/') ? rawMobileAppUrl.slice(0, -1) : rawMobileAppUrl;

  function switchToAndroid() {
    if (!mobileAppUrl) return;
    window.location.assign(`${mobileAppUrl}/${locale}/m/login`);
  }

  function handleRouterReplace() {
    return router.replace(pathname, { locale: isRtl ? 'en' : 'ar' });
  }
  function handleSetHintMessage() {
    return setHintMessage(t('forgotPasswordHint'));
  }
  function handleSetShowPassword() {
    return setShowPassword((prev) => !prev);
  }
  function handleSetHintMessage2() {
    return setHintMessage(t('contactAdminHint'));
  }
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col" dir={isRtl ? 'rtl' : 'ltr'}>
      <TopUtilityBar
        isRtl={isRtl}
        mobileAppUrl={mobileAppUrl}
        onSwitchToAndroid={switchToAndroid}
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleLocale={handleRouterReplace}
      />

      {/* Main Split Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-8 lg:py-12 grid lg:grid-cols-12 gap-10 items-center">
        <BrandCapabilitiesPanel isRtl={isRtl} />

        {/* Sign-In Card */}
        <section className="lg:col-span-6 flex justify-center lg:justify-end">
          <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-sm overflow-hidden">
            <div className="p-7 sm:p-8">
              <div className="mb-7 space-y-2">
                <div className="w-14 h-14 rounded-2xl bg-secondary border border-border p-2 flex items-center justify-center mb-4 lg:hidden">
                  <Image
                    unoptimized
                    src="/zone-logo.png"
                    alt="ZONE ERP"
                    width={56}
                    height={56}
                    loading="eager"
                    className="w-full h-full object-contain rounded-lg"
                  />
                </div>
                <h2 className="text-2xl font-extrabold tracking-tight text-foreground">{t('title')}</h2>
                <p className="text-sm text-muted-foreground">{t('description')}</p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                {error && (
                  <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm font-medium space-y-2">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle size={17} className="shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                    {cookiesBlocked && (
                      <a
                        href={`/${locale}/login`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold underline"
                      >
                        <ExternalLink size={13} />
                        {t('openFullTab')}
                      </a>
                    )}
                  </div>
                )}

                {hintMessage && (
                  <div className="p-3.5 rounded-xl bg-primary/10 text-primary text-xs font-medium flex items-start gap-2">
                    <Info size={16} className="shrink-0 mt-0.5" />
                    <span>{hintMessage}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="text-xs font-bold text-foreground">
                    {t('emailLabel')}
                  </label>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    dir="ltr"
                    className="w-full h-11 px-4 bg-background border border-input rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-ring transition-colors placeholder:text-muted-foreground/60"
                    placeholder={t('emailPlaceholder')}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="text-xs font-bold text-foreground">
                      {t('passwordLabel')}
                    </label>
                    <button
                      type="button"
                      onClick={handleSetHintMessage}
                      className="text-xs text-primary hover:underline font-semibold"
                    >
                      {t('forgotPassword')}
                    </button>
                  </div>
                  <div
                    dir="ltr"
                    className="flex items-center h-11 bg-background border border-input rounded-xl focus-within:ring-2 focus-within:ring-ring focus-within:border-primary overflow-hidden transition-colors"
                  >
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      dir="ltr"
                      className="flex-1 min-w-0 h-full px-4 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
                      placeholder={t('passwordPlaceholder')}
                    />
                    <button
                      type="button"
                      onClick={handleSetShowPassword}
                      aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                      title={showPassword ? t('hidePassword') : t('showPassword')}
                      className="h-full px-3.5 shrink-0 flex items-center text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={pending}
                  className="w-full h-11 bg-primary text-primary-foreground font-bold text-sm rounded-xl hover:opacity-95 transition-opacity flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {pending ? <Loader2 size={18} className="animate-spin" /> : t('submit')}
                </button>
              </form>
            </div>

            <div className="bg-secondary/50 px-6 py-4 text-center text-xs text-muted-foreground border-t border-border">
              {t('noAccount')}{' '}
              <button
                type="button"
                onClick={handleSetHintMessage2}
                className="text-primary font-bold hover:underline cursor-pointer"
              >
                {t('contactAdmin')}
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
