'use client';

import { localizedText } from '@/lib/localized-text';
import Image from 'next/image';
import React, { useState, type FormEvent } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from '@/i18n/routing';
import { Eye, EyeOff, Loader2, Sun, Moon, Monitor, AlertCircle, ExternalLink } from 'lucide-react';
import { MobileThemeProvider, useMobileTheme } from '@/components/mobile/ThemeProvider';

async function authenticateMobileLogin(
  email: string,
  password: string,
  rememberDevice: boolean,
  isAr: boolean,
): Promise<{ ok: true } | { ok: false; error: string; cookiesBlocked: boolean }> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    credentials: 'same-origin',
    body: JSON.stringify({ email: email.trim(), password, rememberDevice }),
  });

  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    error?: string;
  } | null;

  if (!response.ok || !payload?.success) {
    return {
      ok: false,
      cookiesBlocked: false,
      error:
        payload?.error ||
        (isAr
          ? 'تعذر تسجيل الدخول. تأكد من البريد الإلكتروني وكلمة المرور.'
          : 'Sign in failed. Please verify your email and password.'),
    };
  }

  const sessionRes = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const sessionData = (await sessionRes.json().catch(() => null)) as {
    authenticated?: boolean;
  } | null;

  if (!sessionData?.authenticated) {
    return {
      ok: false,
      cookiesBlocked: true,
      error: isAr
        ? 'تم التحقق من الحساب، لكن المتصفح منع حفظ الجلسة داخل الإطار المدمج. افتح التطبيق في تبويب مستقل.'
        : 'Credentials verified, but cookies are blocked inside the embedded frame. Open in a standalone tab.',
    };
  }

  return { ok: true };
}

function MobileLoginTopBar({
  websiteUrl,
  locale,
  isAr,
  theme,
  onToggleTheme,
  onToggleLocale,
}: {
  websiteUrl: string;
  locale: string;
  isAr: boolean;
  theme: string;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
}) {
  function handleButtonClick() {
    return window.location.assign(`${websiteUrl}/${locale}/login`);
  }
  return (
    <div className="max-w-md w-full mx-auto flex items-center justify-between">
      {websiteUrl ? (
        <button
          type="button"
          onClick={handleButtonClick}
          className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 flex items-center gap-1.5 transition-colors"
        >
          <Monitor size={15} />
          <span>{isAr ? 'نسخة سطح المكتب' : 'Desktop Web'}</span>
        </button>
      ) : (
        <span />
      )}

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 transition-colors"
        >
          {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </button>
        <button
          type="button"
          onClick={onToggleLocale}
          className="min-h-[44px] px-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-sm font-bold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 transition-colors"
        >
          {isAr ? 'EN' : 'عربي'}
        </button>
      </div>
    </div>
  );
}

function getLoginCopy(isAr: boolean, showPassword: boolean) {
  return {
    title: isAr ? 'أهلاً بك في ZONE ERP' : 'Welcome to ZONE ERP',
    subtitle: isAr
      ? 'تطبيق المبيعات والمخازن السريع لأجهزة أندرويد'
      : 'Fast field sales & inventory app for Android',
    emailLabel: isAr ? 'البريد الإلكتروني' : 'Email address',
    passwordLabel: isAr ? 'كلمة المرور' : 'Password',
    togglePasswordLabel: showPassword
      ? localizedText(isAr, 'إخفاء كلمة المرور', 'Hide password')
      : localizedText(isAr, 'إظهار كلمة المرور', 'Show password'),
    submitLabel: isAr ? 'تسجيل الدخول' : 'Sign In',
    rememberDeviceLabel: isAr ? 'البقاء مسجّل الدخول على هذا الجهاز' : 'Keep me signed in on this device',
    networkError: isAr
      ? 'حدث خطأ في الاتصال بالخادم. حاول مرة أخرى.'
      : 'Network error while signing in. Please try again.',
    footerNote: isAr ? 'ZONE ERP — نظام إدارة المبيعات والمخازن' : 'ZONE ERP — Sales & Inventory System',
    openNewTabLabel: isAr ? 'فتح في تبويب مستقل' : 'Open in new tab',
  };
}

function MobileLoginHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-col items-center text-center mb-8">
      <div className="w-20 h-20 rounded-3xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 p-2 shadow-sm mb-4">
        <Image
          unoptimized
          src="/zone-logo.png"
          alt="ZONE ERP"
          width={64}
          height={64}
          loading="eager"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain rounded-2xl"
        />
      </div>
      <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">{title}</h1>
      <p className="text-sm text-muted-foreground dark:text-neutral-400 mt-1.5">{subtitle}</p>
    </div>
  );
}

function MobileLoginContent() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const router = useRouter();
  const { theme, toggleTheme } = useMobileTheme();

  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cookiesBlocked, setCookiesBlocked] = useState(false);

  const copy = getLoginCopy(isAr, showPassword);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);

    setError(null);
    setCookiesBlocked(false);
    setPending(true);

    try {
      const result = await authenticateMobileLogin(
        String(form.get('email') ?? ''),
        String(form.get('password') ?? ''),
        form.has('rememberDevice'),
        isAr,
      );
      if (!result.ok) {
        setCookiesBlocked(result.cookiesBlocked);
        setError(result.error);
        setPending(false);
        return;
      }

      document.cookie = 'zone_view=mobile; path=/; max-age=31536000; samesite=lax';
      window.location.assign(`/${locale}/m`);
    } catch {
      setError(copy.networkError);
      setPending(false);
    }
  }

  const rawWebsiteUrl = (process.env.NEXT_PUBLIC_WEBSITE_URL || '').trim();
  const websiteUrl = rawWebsiteUrl.endsWith('/') ? rawWebsiteUrl.slice(0, -1) : rawWebsiteUrl;

  function handleRouterReplace() {
    return router.replace('/m/login', { locale: isAr ? 'en' : 'ar' });
  }
  function handleSetShowPassword() {
    return setShowPassword((prev) => !prev);
  }
  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="m3-app min-h-dvh flex flex-col justify-between bg-[#F8F9FA] dark:bg-[#0F1115] text-neutral-900 dark:text-neutral-100 px-5 py-6"
    >
      <MobileLoginTopBar
        websiteUrl={websiteUrl}
        locale={locale}
        isAr={isAr}
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleLocale={handleRouterReplace}
      />

      <div className="max-w-md w-full mx-auto my-auto py-8">
        <MobileLoginHero title={copy.title} subtitle={copy.subtitle} />

        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 space-y-5"
        >
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs font-medium space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {cookiesBlocked && (
                <a
                  href={`/${locale}/m/login`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-bold underline"
                >
                  <ExternalLink size={14} />
                  {copy.openNewTabLabel}
                </a>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="m-login-email"
              className="block text-base font-bold text-neutral-800 dark:text-neutral-200"
            >
              {copy.emailLabel}
            </label>
            <input
              id="m-login-email"
              name="email"
              type="email"
              dir="ltr"
              autoComplete="username"
              required
              placeholder="name@zone.erp"
              className="w-full h-12 px-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="m-login-password"
              className="block text-base font-bold text-neutral-800 dark:text-neutral-200"
            >
              {copy.passwordLabel}
            </label>
            <div
              dir="ltr"
              className="flex items-center h-12 rounded-2xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 focus-within:ring-2 focus-within:ring-[#EA580C] focus-within:border-[#EA580C] overflow-hidden transition-colors"
            >
              <input
                id="m-login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete="current-password"
                required
                placeholder="••••••••"
                className="flex-1 min-w-0 h-full px-4 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
              />
              <button
                type="button"
                onClick={handleSetShowPassword}
                aria-label={copy.togglePasswordLabel}
                className="w-12 h-full shrink-0 flex items-center justify-center text-muted-foreground hover:text-neutral-800 dark:hover:text-neutral-200"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-neutral-200 dark:border-neutral-700 px-3 text-base font-semibold text-neutral-800 dark:text-neutral-200">
            <input type="checkbox" name="rememberDevice" className="size-6 accent-[#EA580C]" />
            {copy.rememberDeviceLabel}
          </label>

          <button
            type="submit"
            disabled={pending}
            className="w-full h-12 rounded-2xl bg-brand hover:bg-brand-hover text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-colors disabled:opacity-60"
          >
            {pending ? <Loader2 size={18} className="animate-spin" /> : copy.submitLabel}
          </button>
        </form>
      </div>

      <p className="text-center text-xs text-muted-foreground dark:text-neutral-500 pb-safe">{copy.footerNote}</p>
    </div>
  );
}

export default function MobileLoginPage() {
  return (
    <MobileThemeProvider>
      <MobileLoginContent />
    </MobileThemeProvider>
  );
}
