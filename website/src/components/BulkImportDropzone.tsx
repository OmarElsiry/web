'use client';

import { Modal } from '@/components/ui/Modal';
import { useLocale } from 'next-intl';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { useState, useCallback, memo } from 'react';
import { UploadCloud, CheckCircle, AlertCircle, X } from 'lucide-react';

interface ParsedCustomer {
  name: string;
  phone?: string;
  address?: string;
  governorate?: string;
  balance?: string | number;
}

interface BulkImportDropzoneProps {
  onSuccess: () => void;
  onClose: () => void;
}

export default memo(function BulkImportDropzone({ onSuccess, onClose }: BulkImportDropzoneProps) {
  const [dragActive, setDragActive] = useState(false);
  const [parsedData, setParsedData] = useState<ParsedCustomer[] | null>(null);
  const locale = useLocale();
  const isAr = locale === 'ar';
  const confirmDiscard = useUnsavedChanges(Boolean(parsedData), locale);
  const localize = (ar: string, en: string) => (isAr ? ar : en);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }, []);

  const processFile = useCallback(async (file: File) => {
    const Papa = (await import('papaparse')).default;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const data = results.data as ParsedCustomer[];
        // Filter out completely empty rows
        const validData = data.filter((r) => r.name && r.name.trim() !== '');
        if (validData.length === 0) {
          setError("No valid data found. Ensure your CSV has a 'name' column.");
          return;
        }
        setParsedData(validData);
        setError(null);
      },
      error: (error) => {
        setError('Error parsing CSV: ' + error.message);
      },
    });
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        processFile(e.dataTransfer.files[0]);
      }
    },
    [processFile],
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      e.preventDefault();
      if (e.target.files && e.target.files[0]) {
        processFile(e.target.files[0]);
      }
    },
    [processFile],
  );

  const handleUpload = useCallback(async () => {
    if (!parsedData) return;
    setIsUploading(true);
    try {
      const res = await fetch('/api/customers/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsedData),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Upload failed');

      onSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setIsUploading(false);
    }
  }, [parsedData, onSuccess]);

  const handleCancelParse = useCallback(() => {
    if (confirmDiscard()) setParsedData(null);
  }, [confirmDiscard]);

  function handleModalDismiss() {
    return !isUploading && confirmDiscard() && onClose();
  }
  function discardDraft() {
    if (confirmDiscard()) onClose();
  }
  return (
    <Modal
      onDismiss={handleModalDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 zone-fade-in"
    >
      <div className="bg-card text-card-foreground border border-border shadow-lg rounded-2xl w-full max-w-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-border flex justify-between items-center">
          <h2 className="text-lg font-bold text-foreground">
            {localize('إضافة عملاء بالجملة (Bulk Import)', 'Import customers')}
          </h2>
          <button
            type="button"
            aria-label={localize('إغلاق', 'Close')}
            disabled={isUploading}
            onClick={discardDraft}
            className="min-h-11 min-w-11 grid place-items-center border border-border hover:bg-secondary rounded-xl transition-colors"
          >
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <div className="p-4 sm:p-5">
          {!parsedData ? (
            <div
              className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors duration-200 ${dragActive ? 'border-primary bg-accent' : 'border-input hover:border-primary'}`}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
            >
              <UploadCloud className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground mb-1.5">
                {localize('اسحب وأفلت ملف CSV هنا', 'Drop your CSV file here')}
              </p>
              <p className="text-xs text-muted-foreground mb-3">
                {localize('أو انقر لاختيار ملف', 'or select a file from your device')}
              </p>
              <label className="inline-flex min-h-11 items-center focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 bg-primary hover:opacity-90 text-primary-foreground text-xs font-semibold px-5 py-2 rounded-lg cursor-pointer transition-colors shadow-sm">
                {localize('اختيار ملف', 'Choose CSV file')}
                <input type="file" accept=".csv" className="sr-only" onChange={handleChange} />
              </label>
              <div className="mt-4 text-sm font-semibold text-foreground text-start">
                <p>{localize('الحقول المدعومة (Header):', 'Supported columns')}</p>
                <ul dir="ltr" className="mt-2 flex flex-wrap gap-2 text-sm">
                  {['name', 'phone', 'address', 'governorate', 'balance'].map((column) => (
                    <li key={column} className="rounded-md border border-border bg-secondary px-2 py-1"><code>{column}</code></li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="zone-fade-in">
              <div className="flex items-center gap-2.5 mb-3 text-green-800 bg-green-50 p-3 rounded-lg">
                <CheckCircle className="w-5 h-5 shrink-0" />
                <div>
                  <p className="font-semibold text-sm">
                    {localize('تم قراءة الملف بنجاح', 'File ready for review')}
                  </p>
                  <p className="text-xs text-green-700">
                    {parsedData.length} {localize('سجل جاهز للرفع', 'records ready to import')}
                  </p>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto overflow-x-auto border border-border rounded-lg mb-4 shadow-inner">
                <table className="w-full text-sm text-start">
                  <thead className="bg-secondary text-muted-foreground sticky top-0">
                    <tr>
                      <th className="px-3 py-2">{localize('الاسم', 'Name')}</th>
                      <th className="px-3 py-2">{localize('المحافظة', 'Governorate')}</th>
                      <th className="px-3 py-2">{localize('المديونية', 'Balance due')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsedData.slice(0, 50).map((row, i) => (
                      <tr key={i} className="border-t border-border hover:bg-secondary/50 cv-row">
                        <td className="px-3 py-2">{row.name}</td>
                        <td className="px-3 py-2">{row.governorate || '-'}</td>
                        <td className="px-3 py-2">{row.balance || '0'}</td>
                      </tr>
                    ))}
                    {parsedData.length > 50 && (
                      <tr>
                        <td
                          colSpan={3}
                          className="px-3 py-2 text-center text-muted-foreground italic bg-secondary"
                        >
                          {localize('... و', '… and')} {parsedData.length - 50}{' '}
                          {localize('سجل آخر', 'more records')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2.5">
                <button
                  onClick={handleCancelParse}
                  className="px-4 py-2 text-xs text-muted-foreground hover:bg-secondary rounded-lg transition-colors"
                  disabled={isUploading}
                >
                  {localize('إلغاء', 'Cancel')}
                </button>
                <button
                  onClick={handleUpload}
                  disabled={isUploading}
                  className="bg-primary hover:opacity-90 text-primary-foreground px-6 py-2 rounded-lg transition-colors shadow-sm flex items-center gap-2"
                >
                  {isUploading ? (
                    <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                  ) : null}
                  {isUploading
                    ? localize('جاري الرفع...', 'Importing…')
                    : localize('تأكيد وحفظ', 'Confirm import')}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="mt-4 flex items-center gap-2 text-red-700 bg-red-50 p-3 rounded-lg">
              <AlertCircle className="w-5 h-5" />
              <p className="text-sm">{error}</p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
});
