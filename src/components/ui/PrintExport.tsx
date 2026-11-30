'use client';

import {
  buildStandaloneReportHtml,
  detectLocaleFromHtml,
  extractTablesToCsv,
  extractTitleFromHtml,
  sanitizeExportFilename,
  type ReportExportOptions,
} from '@/lib/report-export';

const MODAL_ROOT_ID = 'zone-report-export-modal-root';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  triggerBlobDownload(blob, filename);
}

/**
 * Fetches a binary or text report from an internal API route using same-origin
 * cookies and downloads it as a Blob (works reliably inside embedded iframes).
 */
export async function downloadFileFromApi(
  url: string,
  fallbackFilename: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status}` };
    }
    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
    const filename = match?.[1] ? decodeURIComponent(match[1]) : fallbackFilename;
    const blob = await response.blob();
    triggerBlobDownload(blob, filename);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Download failed',
    };
  }
}

function isEmbeddedInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function openExportPreviewModal(
  rawHtml: string,
  options?: ReportExportOptions,
): void {
  if (typeof document === 'undefined') return;

  const existing = document.getElementById(MODAL_ROOT_ID);
  if (existing) existing.remove();

  const locale = options?.locale ?? detectLocaleFromHtml(rawHtml);
  const isAr = locale === 'ar';
  const title = options?.title || extractTitleFromHtml(rawHtml) || (isAr ? 'تقرير ZONE ERP' : 'ZONE ERP Report');
  const standaloneHtml = buildStandaloneReportHtml(rawHtml, { title, locale });
  const csvContent = extractTablesToCsv(rawHtml);
  const htmlFilename = sanitizeExportFilename(options?.filenameBase || title, 'html');
  const csvFilename = sanitizeExportFilename(options?.filenameBase || title, 'csv');

  const overlay = document.createElement('div');
  overlay.id = MODAL_ROOT_ID;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', title);
  overlay.setAttribute('dir', isAr ? 'rtl' : 'ltr');
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.65);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';

  const card = document.createElement('div');
  card.style.cssText =
    'width:100%;max-width:960px;height:min(88vh,820px);background:#ffffff;color:#0f172a;border-radius:20px;box-shadow:0 25px 50px -12px rgba(0,0,0,0.35);display:flex;flex-direction:column;overflow:hidden;border:1px solid #e2e8f0;';

  const header = document.createElement('div');
  header.style.cssText =
    'padding:14px 18px;border-bottom:1px solid #e2e8f0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:#f8fafc;';

  const titleWrap = document.createElement('div');
  titleWrap.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-width:0;';
  const heading = document.createElement('h2');
  heading.textContent = title;
  heading.style.cssText = 'margin:0;font-size:16px;font-weight:800;color:#0f172a;';
  const subtitle = document.createElement('span');
  subtitle.textContent = isAr
    ? 'معاينة التقرير الجاهز للتصدير والطباعة'
    : 'Export-ready report preview';
  subtitle.style.cssText = 'font-size:12px;color:#64748b;';
  titleWrap.append(heading, subtitle);

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;';

  const statusBanner = document.createElement('div');
  statusBanner.style.cssText =
    'display:none;padding:8px 18px;background:#ecfdf5;color:#065f46;border-bottom:1px solid #a7f3d0;font-size:12px;font-weight:600;';

  const showStatus = (msg: string, isHint = false) => {
    statusBanner.textContent = msg;
    statusBanner.style.display = 'block';
    statusBanner.style.background = isHint ? '#fffbeb' : '#ecfdf5';
    statusBanner.style.color = isHint ? '#92400e' : '#065f46';
    statusBanner.style.borderBottomColor = isHint ? '#fde68a' : '#a7f3d0';
  };

  const makeButton = (text: string, primary: boolean, onClick: () => void) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    btn.style.cssText = primary
      ? 'padding:8px 14px;border-radius:10px;border:0;background:#ea580c;color:#ffffff;font-size:12px;font-weight:700;cursor:pointer;'
      : 'padding:8px 12px;border-radius:10px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;font-size:12px;font-weight:700;cursor:pointer;';
    btn.addEventListener('click', onClick);
    return btn;
  };

  const previewIframe = document.createElement('iframe');
  previewIframe.title = title;
  previewIframe.style.cssText = 'flex:1;width:100%;border:0;background:#ffffff;';
  previewIframe.srcdoc = rawHtml;

  if (csvContent) {
    actions.appendChild(
      makeButton(isAr ? 'تحميل Excel (CSV)' : 'Download CSV (Excel)', true, () => {
        downloadTextFile(csvContent, csvFilename, 'text/csv;charset=utf-8');
        showStatus(
          isAr ? `تم تحميل الملف: ${csvFilename}` : `Downloaded: ${csvFilename}`,
        );
      }),
    );
  }

  actions.appendChild(
    makeButton(isAr ? 'تحميل التقرير (HTML)' : 'Download Report (HTML)', !csvContent, () => {
      downloadTextFile(standaloneHtml, htmlFilename, 'text/html;charset=utf-8');
      showStatus(
        isAr
          ? `تم تحميل التقرير: ${htmlFilename} — يمكنك فتحه وطباعته كـ PDF في أي وقت.`
          : `Downloaded: ${htmlFilename} — open it in any browser to print or save as PDF.`,
      );
    }),
  );

  actions.appendChild(
    makeButton(isAr ? 'طباعة / PDF' : 'Print / PDF', false, () => {
      try {
        previewIframe.contentWindow?.focus();
        previewIframe.contentWindow?.print();
      } catch {
        // Ignore blocked print inside sandboxed iframe
      }
      if (isEmbeddedInIframe()) {
        showStatus(
          isAr
            ? 'إذا لم تفتح نافذة الطباعة داخل المعاينة المضمّنة، استخدم زر "تحميل التقرير (HTML)" أو "تحميل Excel (CSV)".'
            : 'If the browser preview blocks print dialogs, click "Download Report (HTML)" or "Download CSV (Excel)" above.',
          true,
        );
      }
    }),
  );

  const closeModal = () => {
    document.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') closeModal();
  };

  const closeBtn = makeButton(isAr ? 'إغلاق' : 'Close', false, closeModal);
  closeBtn.setAttribute('aria-label', isAr ? 'إغلاق نافذة التصدير' : 'Close export dialog');
  actions.appendChild(closeBtn);

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeModal();
  });
  document.addEventListener('keydown', onKeyDown);

  header.append(titleWrap, actions);
  card.append(header, statusBanner, previewIframe);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
}

/**
 * Shared utility to preview, export (CSV / HTML), and print HTML reports
 * reliably both inside embedded iframes and standalone browsers.
 */
export function printHtmlDocument(html: string, options?: ReportExportOptions): boolean {
  if (typeof document === 'undefined') return false;
  openExportPreviewModal(html, options);
  return true;
}

export const printElement = (
  title: string,
  contentId: string,
  extraHeader?: string,
  locale: string = 'ar',
) => {
  const element = document.getElementById(contentId);
  if (!element) return;

  const printContent = element.innerHTML;
  const isRtl = locale === 'ar';

  const html = `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      padding: 32px;
      color: #1e293b;
      background: #ffffff;
      direction: ${isRtl ? 'rtl' : 'ltr'};
    }
    h1 { font-size: 22px; color: #0f172a; margin: 0 0 6px; border-bottom: 2px solid #ea580c; padding-bottom: 10px; }
    .print-header { margin-bottom: 24px; }
    .print-header p { margin: 4px 0; font-size: 13px; color: #64748b; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
    th, td { border: 1px solid #e2e8f0; padding: 9px 10px; text-align: ${isRtl ? 'right' : 'left'}; }
    th { background-color: #f8fafc; font-weight: 700; text-transform: uppercase; font-size: 11px; color: #334155; }
    tr:nth-child(even) { background-color: #fafafa; }
    tfoot td { background-color: #f8fafc; font-weight: 800; border-top: 2px solid #cbd5e1; }
    .text-right { text-align: right; }
    .text-left { text-align: left; }
    .font-bold { font-weight: 700; }
    .text-lg { font-size: 16px; }
    .text-sm { font-size: 12px; }
    .uppercase { text-transform: uppercase; }
    button, .no-print { display: none !important; }
  </style>
</head>
<body>
  <div class="print-header">
    <h1>${title}</h1>
    <p>${isRtl ? 'تم الإنشاء في' : 'Generated'}: ${new Date().toLocaleString(locale)}</p>
    ${extraHeader || ''}
  </div>
  ${printContent}
</body>
</html>`;

  printHtmlDocument(html, { title, locale });
};
