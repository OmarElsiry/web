'use client';

import { useState } from 'react';
import { downloadFile } from '@/lib/download';

export function BusinessBackup({ ar }: { ar: boolean }) {
  const [state, setState] = useState<'ready' | 'busy' | 'failed' | 'done'>('ready');
  const pending = ar ? 'جارٍ تجهيز النسخة…' : 'Preparing…';
  const label = ar ? 'تحميل النسخة الاحتياطية' : 'Download backup';
  async function save() {
    setState('busy');
    try {
      const response = await fetch('/api/backup', { cache: 'no-store', redirect: 'error' });
      if (!response.ok) throw new Error();
      const file = await response.blob();
      const snapshot = JSON.parse(await file.text());
      if (snapshot.version !== 1 || !Array.isArray(snapshot.data?.Invoice)) throw new Error();
      downloadFile(file, `zone-backup-${snapshot.exportedAt.replaceAll(':', '-')}.json`);
      setState('done');
    } catch {
      setState('failed');
    }
  }
  return (
    <section className="mt-6 space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-bold">{ar ? 'نسخة احتياطية لبيانات الشركة' : 'Business data backup'}</h2>
      <p className="text-sm text-muted-foreground">
        {ar ? 'ملف JSON يشمل الفواتير والمخزون والحسابات وسجل العمليات بدون كلمات المرور. احفظه في مكان آمن. الاسترجاع يدوي.'
          : 'A JSON file with invoices, stock, accounts and activity history. Passwords are excluded. Store securely. Recovery is manual.'}
      </p>
      <button type="button" disabled={state === 'busy'} onClick={save} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-60">
        {state === 'busy' ? pending : label}
      </button>
      <p role="status" className="text-sm">
        {state === 'failed' && (ar ? 'تعذّر تجهيز نسخة كاملة. حاول مرة أخرى.' : 'Could not prepare a complete backup. Try again.')}
        {state === 'done' && (ar ? 'تم تجهيز الملف وبدء التنزيل.' : 'Backup ready. Download started.')}
      </p>
    </section>
  );
}
