'use client';

import { useState, useCallback } from 'react';
import { Loader2, Check, AlertCircle } from 'lucide-react';
import { downloadFileFromApi } from './PrintExport';

interface ReportDownloadButtonProps {
  url: string;
  fallbackFilename: string;
  label: string;
  icon: React.ReactNode;
  className?: string;
  onComplete?: () => void;
}

export function ReportDownloadButton({
  url,
  fallbackFilename,
  label,
  icon,
  className,
  onComplete,
}: ReportDownloadButtonProps) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');

  const handleClick = useCallback(async () => {
    if (status === 'loading') return;
    setStatus('loading');
    const result = await downloadFileFromApi(url, fallbackFilename);
    if (result.ok) {
      setStatus('done');
      onComplete?.();
      window.setTimeout(() => setStatus('idle'), 2500);
    } else {
      setStatus('error');
      window.setTimeout(() => setStatus('idle'), 3500);
    }
  }, [fallbackFilename, onComplete, status, url]);

  let activeIcon = icon;
  if (status === 'loading') {
    activeIcon = <Loader2 size={14} className="animate-spin shrink-0 text-primary" />;
  } else if (status === 'done') {
    activeIcon = <Check size={14} className="shrink-0 text-emerald-800" />;
  } else if (status === 'error') {
    activeIcon = <AlertCircle size={14} className="shrink-0 text-destructive" />;
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={status === 'loading'}
      className={className}
    >
      {activeIcon}
      <span>{label}</span>
    </button>
  );
}
