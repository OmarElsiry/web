import { Capacitor, registerPlugin } from '@capacitor/core';

type ExportOutcome = 'saved' | 'opened' | 'cancelled';

const zoneExport = registerPlugin<{
  saveText(options: { filename: string; text: string; mime: 'text/csv' | 'text/html' }): Promise<{ outcome: ExportOutcome }>;
  openPdf(options: { filename: string; base64: string }): Promise<{ outcome: ExportOutcome }>;
  printHtml(options: { title: string; html: string }): Promise<void>;
}>('ZoneExport');

export function getAndroidExport() {
  return Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('ZoneExport') ? zoneExport : null;
}

export async function openAndroidInvoicePdf(
  native: NonNullable<ReturnType<typeof getAndroidExport>>,
  invoiceId: string,
): Promise<ExportOutcome> {
  const response = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/pdf`, {
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
  });
  if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'application/pdf') {
    throw new Error('Invoice PDF unavailable');
  }

  const blob = await response.blob();
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const { outcome } = await native.openPdf({ filename: `invoice-${invoiceId}.pdf`, base64 });
  return outcome;
}
