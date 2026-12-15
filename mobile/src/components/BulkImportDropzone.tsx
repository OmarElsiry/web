'use client';

import { usePathname } from 'next/navigation';
import { Modal } from '@/components/ui/Modal';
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
  const isAr = !usePathname().startsWith('/en/');
  const [dragActive, setDragActive] = useState(false);
  const [parsedData, setParsedData] = useState<ParsedCustomer[] | null>(null);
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
    setParsedData(null);
  }, []);

  function handleModalDismiss() {
    return !isUploading && onClose();
  }
  return (
    <Modal
      onDismiss={handleModalDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 zone-fade-in"
    >
      <div className="bg-card text-card-foreground border border-border shadow-lg rounded-2xl w-full max-w-2xl overflow-hidden zone-sheet-in">
        <div className="p-6 border-b border-border flex justify-between items-center">
          <h2 className="text-xl font-bold text-foreground">
            {localize('إضافة عملاء بالجملة (Bulk Import)', 'Import customers')}
          </h2>
          <button
            type="button"
            disabled={isUploading}
            aria-label={localize('إغلاق', 'Close')}
            onClick={onClose}
            className="min-h-11 min-w-11 grid place-items-center border border-border hover:bg-secondary rounded-xl transition-colors"
          >
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>

        <div className="p-6">
          {!parsedData ? (
            <div
              className={`border-2 border-dashed rounded-xl p-10 text-center transition-colors duration-200 ${dragActive ? 'border-blue-500 bg-accent' : 'border-input hover:border-primary'}`}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
            >
              <UploadCloud className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground mb-2">
                {localize('اسحب وأفلت ملف CSV هنا', 'Drop your CSV file here')}
              </p>
              <p className="text-sm text-muted-foreground mb-4">
                {localize('أو انقر لاختيار ملف', 'or select a file from your device')}
              </p>
              <label className="inline-flex min-h-11 items-center focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 bg-primary hover:opacity-90 text-primary-foreground px-6 py-2 rounded-lg cursor-pointer transition-colors shadow-lg shadow-blue-500/30">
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
            <div className="animate-in slide-in-from-bottom-4 duration-500">
              <div className="flex items-center gap-3 mb-4 text-green-800 bg-green-50 p-4 rounded-lg">
                <CheckCircle className="w-6 h-6" />
                <div>
                  <p className="font-semibold">{localize('تم قراءة الملف بنجاح', 'File ready for review')}</p>
                  <p className="text-sm text-green-700">
                    {parsedData.length} {localize('سجل جاهز للرفع', 'records ready to import')}
                  </p>
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto border border-border rounded-lg mb-6 shadow-inner">
                <table className="w-full text-sm text-start">
                  <thead className="bg-secondary text-muted-foreground sticky top-0">
                    <tr>
                      <th className="px-4 py-2">{localize('الاسم', 'Name')}</th>
                      <th className="px-4 py-2">{localize('المحافظة', 'Governorate')}</th>
                      <th className="px-4 py-2">{localize('المديونية', 'Balance due')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsedData.slice(0, 50).map((row, i) => (
                      <tr key={i} className="cv-row border-t border-border hover:bg-secondary/50">
                        <td className="px-4 py-2">{row.name}</td>
                        <td className="px-4 py-2">{row.governorate || '-'}</td>
                        <td className="px-4 py-2">{row.balance || '0'}</td>
                      </tr>
                    ))}
                    {parsedData.length > 50 && (
                      <tr>
                        <td
                          colSpan={3}
                          className="px-4 py-2 text-center text-muted-foreground italic bg-secondary"
                        >
                          {localize('... و', '… and')} {parsedData.length - 50}{' '}
                          {localize('سجل آخر', 'more records')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={handleCancelParse}
                  className="px-4 py-2 text-muted-foreground hover:bg-secondary rounded-lg transition-colors"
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
            <div className="mt-4 flex items-center gap-2 text-red-700 bg-red-50 p-3 rounded-lg animate-in shake">
              <AlertCircle className="w-5 h-5" />
              <p className="text-sm">{error}</p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
});
