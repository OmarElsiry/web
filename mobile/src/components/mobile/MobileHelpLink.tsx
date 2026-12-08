'use client';

import { type ReactNode } from 'react';
import { useMobileSession } from '@/components/mobile/MobileShell';
import { Link } from '@/i18n/routing';

export function MobileHelpLink({
  href,
  permission,
  children,
}: {
  href: string;
  permission: string | readonly string[] | null;
  children: ReactNode;
}) {
  const { user, permissions } = useMobileSession();
  const required = typeof permission === 'string' ? [permission] : permission;
  if (required && (!user || !required.some((item) => permissions.includes(item)))) return null;

  return (
    <Link href={href} className="inline-flex min-h-[44px] items-center rounded-xl border border-orange-200 px-3 text-sm font-bold text-orange-800 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-orange-700 dark:border-orange-900 dark:text-orange-200 dark:hover:bg-orange-950/40">
      {children}
    </Link>
  );
}
