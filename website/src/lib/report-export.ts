export interface ReportExportOptions {
  title?: string;
  locale?: string;
  filenameBase?: string;
}

const HTML_ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/gi, (match) => {
      return HTML_ENTITY_MAP[match.toLowerCase()] ?? match;
    })
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function removeBlocksByTag(input: string, tagName: string): string {
  const lower = input.toLowerCase();
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let out = '';
  let cursor = 0;

  while (cursor < input.length) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) {
      out += input.slice(cursor);
      break;
    }
    out += input.slice(cursor, start);
    const end = lower.indexOf(closeToken, start + openToken.length);
    if (end === -1) {
      break;
    }
    cursor = end + closeToken.length;
  }

  return out;
}

export function stripHtmlTags(htmlFragment: string): string {
  const withoutStyleAndScript = removeBlocksByTag(removeBlocksByTag(htmlFragment, 'style'), 'script');
  let text = '';
  let inTag = false;

  for (let i = 0; i < withoutStyleAndScript.length; i += 1) {
    const ch = withoutStyleAndScript[i];
    if (ch === '<') {
      inTag = true;
      text += ' ';
    } else if (ch === '>') {
      inTag = false;
    } else if (!inTag) {
      text += ch;
    }
  }

  return decodeHtmlEntities(text).replace(/\s+/g, ' ').trim();
}

export function sanitizeCsvValue(rawValue: string): string {
  const cleaned = rawValue.replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Extracts all HTML tables from a report document into a single Excel-ready
 * UTF-8 CSV (with BOM so Arabic characters open cleanly in Microsoft Excel).
 */
export function extractTablesToCsv(html: string): string | null {
  const tableRegex = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRegex = /<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi;

  function readCells(row: string) {
    const cells: string[] = [];
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(row)) !== null) {
      cells.push(sanitizeCsvValue(stripHtmlTags(cellMatch[3])));
      const span = /\bcolspan\s*=\s*["']?(\d+)/i.exec(cellMatch[2]);
      if (span) cells.push(...Array(Math.max(0, Math.min(100, Number(span[1])) - 1)).fill(''));
    }
    return cells;
  }
  const csvLines: string[] = [];
  let tableMatch: RegExpExecArray | null;

  while ((tableMatch = tableRegex.exec(html)) !== null) {
    if (csvLines.length > 0) {
      csvLines.push('');
    }
    const tableBody = tableMatch[1];
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRegex.exec(tableBody)) !== null) {
      const cells = readCells(rowMatch[1]);
      if (cells.length > 0 && cells.some((c) => c !== '' && c !== '""')) {
        csvLines.push(cells.join(','));
      }
    }
  }

  if (csvLines.length === 0) return null;
  return `\uFEFF${csvLines.join('\r\n')}`;
}

export function sanitizeExportFilename(
  title: string | undefined,
  extension: 'html' | 'csv' | 'pdf',
  now: Date = new Date(),
): string {
  const datePart = now.toISOString().split('T')[0];
  const base = (title || 'zone-erp-report')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 60);

  const safeBase = base.length > 0 ? base : 'zone-erp-report';
  return `${safeBase}-${datePart}.${extension}`;
}

export function extractTitleFromHtml(html: string): string | undefined {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    const decoded = stripHtmlTags(titleMatch[1]);
    if (decoded) return decoded;
  }
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match?.[1]) {
    const decoded = stripHtmlTags(h1Match[1]);
    if (decoded) return decoded;
  }
  return undefined;
}

export function detectLocaleFromHtml(html: string): 'ar' | 'en' {
  if (/dir\s*=\s*["']rtl["']/i.test(html)) return 'ar';
  if (/[\u0600-\u06FF]/.test(html)) return 'ar';
  return 'en';
}

export function buildStandaloneReportHtml(html: string, options?: ReportExportOptions): string {
  const hasHtmlTag = /<html[\s>]/i.test(html);
  const isAr = (options?.locale ?? detectLocaleFromHtml(html)) === 'ar';
  const printBtnLabel = isAr ? 'طباعة / حفظ كـ PDF' : 'Print / Save as PDF';

  const helperStyle = `
    <style data-zone-export-helper="true">
      @page { margin: 14mm; }
      body { margin: 0; background: #ffffff; color: #18181b; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .zone-standalone-toolbar {
        position: sticky; top: 0; z-index: 50;
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 10px 20px; background: #fafafa; border-bottom: 1px solid #e4e4e7;
        font-family: system-ui, -apple-system, sans-serif; font-size: 13px;
      }
      .zone-standalone-print-btn {
        background: #ea580c; color: #ffffff; border: 0; border-radius: 8px;
        padding: 8px 14px; font-weight: 700; font-size: 12px; cursor: pointer;
      }
      @media print {
        .zone-standalone-toolbar, .no-print, button { display: none !important; }
      }
    </style>
  `;

  const toolbarMarkup = `
    <div class="zone-standalone-toolbar" dir="${isAr ? 'rtl' : 'ltr'}">
      <strong>${(options?.title || extractTitleFromHtml(html) || 'ZONE ERP').replace(/</g, '&lt;')}</strong>
      <button type="button" class="zone-standalone-print-btn" onclick="window.print()">${printBtnLabel}</button>
    </div>
  `;

  if (hasHtmlTag) {
    let out = html;
    if (/<\/head>/i.test(out)) {
      out = out.replace(/<\/head>/i, `${helperStyle}</head>`);
    }
    if (/<body[^>]*>/i.test(out)) {
      out = out.replace(/<body([^>]*)>/i, `<body$1>${toolbarMarkup}`);
    }
    return out;
  }

  return `<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>${(options?.title || 'ZONE ERP Report').replace(/</g, '&lt;')}</title>
  ${helperStyle}
</head>
<body>
  ${toolbarMarkup}
  <div style="padding: 24px;">${html}</div>
</body>
</html>`;
}
