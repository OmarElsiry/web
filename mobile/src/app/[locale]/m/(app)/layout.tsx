import { DraftGuard } from '@/components/DraftGuard';
import React from 'react';
import { MobileToastProvider } from '@/components/mobile/ToastProvider';
import { MobileShell } from '@/components/mobile/MobileShell';

export default function MobileAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <MobileToastProvider>
      <MobileShell><DraftGuard />{children}</MobileShell>
    </MobileToastProvider>
  );
}
