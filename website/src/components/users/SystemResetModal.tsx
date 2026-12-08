'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Lock,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  Eye,
  EyeOff,
  RotateCcw,
} from 'lucide-react';
import {
  verifySystemResetPasscodeAction,
  executeSystemDataResetAction,
  type SystemResetErrorCode,
} from '@/app/actions/system-reset';
import { mobileCache } from '@/lib/mobile-cache';
import type { SystemResetSummary } from '@/lib/system-reset';

interface SystemResetModalProps {
  isOpen: boolean;
  isAr: boolean;
  onClose: () => void;
  onCompleted?: () => void;
}

type ResetStep = 'passcode' | 'confirm' | 'success';

function resolveErrorMessage(
  code: SystemResetErrorCode,
  isAr: boolean,
  retryAfterSeconds?: number,
): string {
  switch (code) {
    case 'NOT_CONFIGURED':
      return isAr
        ? 'رمز أمان التصفير غير مهيأ. اطلب من مسؤول النشر إعداده.'
        : 'Ask your deployment administrator to configure the reset security code.';
    case 'INVALID_PASSCODE':
      return isAr
        ? 'كلمة المرور غير صحيحة. يرجى التحقق والمحاولة مرة أخرى.'
        : 'Incorrect passcode. Please check and try again.';
    case 'RATE_LIMITED':
      return isAr
        ? `محاولات كثيرة خاطئة. يرجى الانتظار ${retryAfterSeconds ?? 60} ثانية.`
        : `Too many failed attempts. Please wait ${retryAfterSeconds ?? 60}s.`;
    case 'INVALID_CONFIRMATION':
      return isAr
        ? 'يرجى كتابة كلمة "تصفير" أو "RESET" بشكل صحيح للتأكيد.'
        : 'Please type "RESET" or "تصفير" exactly to confirm.';
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
      return isAr
        ? 'هذا الإجراء متاح لحسابات الإدارة (ROOT / ADMIN) فقط.'
        : 'This action is restricted to ROOT / ADMIN accounts only.';
    default:
      return isAr
        ? 'تعذر تنفيذ التصفير. يرجى المحاولة مرة أخرى.'
        : 'Could not complete reset. Please try again.';
  }
}

function PasscodeStepForm({
  isAr,
  passcode,
  showPasscode,
  submitting,
  onPasscodeChange,
  onToggleShow,
  onClose,
  onSubmit,
}: {
  isAr: boolean;
  passcode: string;
  showPasscode: boolean;
  submitting: boolean;
  onPasscodeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleShow: () => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  const verifyDefaultLabel = isAr ? 'تحقق ومتابعة' : 'Verify & Continue';
  const verifyingLabel = isAr ? 'جاري التحقق...' : 'Verifying...';
  const submitLabel = submitting ? verifyingLabel : verifyDefaultLabel;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <p className="text-xs text-muted-foreground leading-relaxed">
        {isAr
          ? 'أدخل رمز الأمان السري للمتابعة إلى خيارات تصفير بيانات النظام.'
          : 'Enter the security passcode to unlock system data reset options.'}
      </p>

      <div className="space-y-1.5">
        <label
          htmlFor="system-reset-passcode"
          className="block text-[11px] font-black text-muted-foreground"
        >
          {isAr ? 'الرمز السري' : 'Security Passcode'}
        </label>
        <div className="relative">
          <input
            id="system-reset-passcode"
            data-testid="system-reset-passcode-input"
            type={showPasscode ? 'text' : 'password'}
            autoComplete="off"
            required
            value={passcode}
            onChange={onPasscodeChange}
            placeholder="••••••"
            className="w-full h-11 px-3.5 pe-11 rounded-xl bg-secondary/40 border border-border text-sm font-black tracking-widest outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <button
            type="button"
            onClick={onToggleShow}
            aria-label={isAr ? 'إظهار أو إخفاء الرمز' : 'Toggle passcode visibility'}
            className="absolute top-1/2 -translate-y-1/2 end-2 p-1.5 rounded-lg text-muted-foreground hover:text-foreground"
          >
            {showPasscode ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="flex-1 h-10 rounded-xl border border-border text-xs font-bold hover:bg-secondary transition-colors"
        >
          {isAr ? 'إلغاء' : 'Cancel'}
        </button>
        <button
          type="submit"
          data-testid="system-reset-unlock-btn"
          disabled={submitting || !passcode.trim()}
          className="flex-1 h-10 rounded-xl bg-primary text-primary-foreground text-xs font-black hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

function ConfirmResetStepForm({
  isAr,
  preservedUsersCount,
  confirmationText,
  isConfirmationReady,
  submitting,
  onConfirmationChange,
  onBack,
  onSubmit,
}: {
  isAr: boolean;
  preservedUsersCount: number;
  confirmationText: string;
  isConfirmationReady: boolean;
  submitting: boolean;
  onConfirmationChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBack: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  const defaultActionLabel = isAr ? 'تصفير جميع البيانات الآن' : 'Reset All Data Now';
  const busyActionLabel = isAr ? 'جاري التصفير...' : 'Resetting...';
  const buttonLabel = submitting ? busyActionLabel : defaultActionLabel;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div
        data-testid="system-reset-protected-banner"
        className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200"
      >
        <ShieldCheck size={18} className="shrink-0 mt-0.5 text-emerald-600" />
        <div className="text-xs leading-relaxed">
          <p className="font-black">
            {isAr
              ? `حسابات المستخدمين محمية بالكامل (${preservedUsersCount} حساب)`
              : `User accounts are 100% protected (${preservedUsersCount} accounts)`}
          </p>
          <p className="opacity-85 mt-0.5">
            {isAr
              ? 'لن يتم حذف حسابك أو أي حساب لموظف آخر نهائياً.'
              : 'Your account and all staff login accounts will remain completely untouched.'}
          </p>
        </div>
      </div>

      <div className="p-3.5 rounded-xl bg-red-500/5 border border-red-500/20 space-y-2">
        <div className="flex items-center gap-2 text-xs font-black text-red-700 dark:text-red-300">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{isAr ? 'البيانات التي سيتم تصفيرها نهائياً:' : 'Operational data that will be wiped:'}</span>
        </div>
        <ul className="grid grid-cols-2 gap-1.5 text-[11px] font-semibold text-foreground/85 list-disc list-inside">
          <li>{isAr ? 'العملاء والديون' : 'Customers & Debts'}</li>
          <li>{isAr ? 'الفواتير والمرتجعات' : 'Invoices & Refunds'}</li>
          <li>{isAr ? 'الأصناف والمخزون' : 'Products & Stock'}</li>
          <li>{isAr ? 'الموردين والحركات' : 'Suppliers & Transfers'}</li>
          <li>{isAr ? 'المصروفات' : 'Expenses'}</li>
          <li>{isAr ? 'سجل الحركات القديم' : 'Old Audit Logs'}</li>
        </ul>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="system-reset-confirm-phrase"
          className="block text-[11px] font-bold text-foreground"
        >
          {isAr ? (
            <>
              اكتب كلمة <span className="font-black text-red-600">تصفير</span> للتأكيد:
            </>
          ) : (
            <>
              Type <span className="font-black text-red-600">RESET</span> to confirm:
            </>
          )}
        </label>
        <input
          id="system-reset-confirm-phrase"
          data-testid="system-reset-confirm-input"
          type="text"
          autoComplete="off"
          value={confirmationText}
          onChange={onConfirmationChange}
          placeholder={isAr ? 'تصفير' : 'RESET'}
          className="w-full h-10 px-3.5 rounded-xl bg-secondary/40 border border-border text-sm font-bold outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
        />
      </div>

      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          onClick={onBack}
          disabled={submitting}
          className="px-4 h-10 rounded-xl border border-border text-xs font-bold hover:bg-secondary transition-colors"
        >
          {isAr ? 'رجوع' : 'Back'}
        </button>
        <button
          type="submit"
          data-testid="system-reset-execute-btn"
          disabled={submitting || !isConfirmationReady}
          className="flex-1 h-10 rounded-xl bg-red-600 text-white text-xs font-black hover:bg-red-700 disabled:opacity-45 transition-colors inline-flex items-center justify-center gap-1.5"
        >
          <RotateCcw size={14} />
          <span>{buttonLabel}</span>
        </button>
      </div>
    </form>
  );
}

function SuccessStepView({
  isAr,
  summary,
  onDone,
}: {
  isAr: boolean;
  summary: SystemResetSummary;
  onDone: () => void;
}) {
  return (
    <div data-testid="system-reset-success" className="space-y-4">
      <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-xs">
        <p className="font-black text-emerald-800 dark:text-emerald-200 text-sm">
          {isAr ? 'تم تصفير بيانات النظام بنجاح' : 'System Data Reset Completed'}
        </p>
        <p className="text-foreground/85">
          {isAr
            ? `تم مسح ${summary.totalDeleted} سجل بيانات تشغيلي، وتم الإبقاء على ${summary.preservedUsersCount} حساب مستخدم بأمان تام.`
            : `Cleared ${summary.totalDeleted} operational records. All ${summary.preservedUsersCount} user accounts remain safely intact.`}
        </p>
      </div>

      <button
        type="button"
        data-testid="system-reset-done-btn"
        onClick={onDone}
        className="w-full h-10 rounded-xl bg-primary text-primary-foreground text-xs font-black hover:opacity-90 transition-opacity"
      >
        {isAr ? 'إغلاق وتحديث' : 'Close & Refresh'}
      </button>
    </div>
  );
}

export function SystemResetModal({
  isOpen,
  isAr,
  onClose,
  onCompleted,
}: SystemResetModalProps) {
  const [step, setStep] = useState<ResetStep>('passcode');
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [confirmationText, setConfirmationText] = useState('');
  const [preservedUsersCount, setPreservedUsersCount] = useState(0);
  const [summary, setSummary] = useState<SystemResetSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const resetLocalState = useCallback(() => {
    setStep('passcode');
    setPasscode('');
    setShowPasscode(false);
    setConfirmationText('');
    setPreservedUsersCount(0);
    setSummary(null);
    setErrorMessage(null);
    setSubmitting(false);
  }, []);

  const handleClose = useCallback(() => {
    if (submitting) return;
    dialogRef.current?.close();
    resetLocalState();
    onClose();
  }, [submitting, resetLocalState, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const focusTargets = {
      passcode: '#system-reset-passcode',
      confirm: '#system-reset-confirm-phrase',
      success: '[data-testid="system-reset-done-btn"]',
    };
    dialogRef.current?.querySelector<HTMLElement>(focusTargets[step])?.focus();
  }, [isOpen, step]);

  const handlePasscodeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setPasscode(e.target.value);
    setErrorMessage(null);
  }, []);

  const handleConfirmationChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setConfirmationText(e.target.value);
    setErrorMessage(null);
  }, []);

  const handleToggleShowPasscode = useCallback(() => {
    setShowPasscode((prev) => !prev);
  }, []);

  const handleVerifyPasscode = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (submitting || !passcode.trim()) return;
      setSubmitting(true);
      setErrorMessage(null);

      try {
        const res = await verifySystemResetPasscodeAction(passcode);
        if (res.ok) {
          setPreservedUsersCount(res.preservedUsersCount);
          setStep('confirm');
        } else {
          setErrorMessage(resolveErrorMessage(res.errorCode, isAr, res.retryAfterSeconds));
        }
      } catch {
        setErrorMessage(resolveErrorMessage('RESET_FAILED', isAr));
      } finally {
        setSubmitting(false);
      }
    },
    [passcode, submitting, isAr],
  );

  const isConfirmationReady = useMemo(() => {
    const clean = confirmationText.trim();
    return clean === 'تصفير' || clean.toUpperCase() === 'RESET';
  }, [confirmationText]);

  const handleExecuteReset = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (submitting || !isConfirmationReady) return;
      setSubmitting(true);
      setErrorMessage(null);

      try {
        const res = await executeSystemDataResetAction({
          passcode,
          confirmationText,
        });
        if (res.ok) {
          mobileCache.clear();
          setSummary(res.summary);
          setStep('success');
          onCompleted?.();
        } else {
          setErrorMessage(resolveErrorMessage(res.errorCode, isAr, res.retryAfterSeconds));
        }
      } catch {
        setErrorMessage(resolveErrorMessage('RESET_FAILED', isAr));
      } finally {
        setSubmitting(false);
      }
    },
    [passcode, confirmationText, submitting, isConfirmationReady, isAr, onCompleted],
  );

  const handleFinishAndClose = useCallback(() => {
    dialogRef.current?.close();
    resetLocalState();
    onClose();
  }, [resetLocalState, onClose]);

  const handleBackToPasscode = useCallback(() => {
    setErrorMessage(null);
    setConfirmationText('');
    setStep('passcode');
  }, []);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      dir={isAr ? 'rtl' : 'ltr'}
      aria-labelledby="system-reset-modal-title"
      data-testid="system-reset-modal"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-md space-y-4 overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/60 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-secondary text-foreground flex items-center justify-center shrink-0">
            {step === 'success' ? <CheckCircle2 size={18} className="text-emerald-600" /> : <Lock size={17} />}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
              {isAr ? 'صيانة النظام' : 'System Maintenance'}
            </p>
            <h2 id="system-reset-modal-title" className="text-base sm:text-lg font-black text-foreground">
              {isAr ? 'تصفير بيانات النظام' : 'Reset System Data'}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          disabled={submitting}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary transition-colors disabled:opacity-40"
        >
          <X size={18} />
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          data-testid="system-reset-error"
          className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-bold"
        >
          {errorMessage}
        </div>
      )}

      {step === 'passcode' && (
        <PasscodeStepForm
          isAr={isAr}
          passcode={passcode}
          showPasscode={showPasscode}
          submitting={submitting}
          onPasscodeChange={handlePasscodeChange}
          onToggleShow={handleToggleShowPasscode}
          onClose={handleClose}
          onSubmit={handleVerifyPasscode}
        />
      )}

      {step === 'confirm' && (
        <ConfirmResetStepForm
          isAr={isAr}
          preservedUsersCount={preservedUsersCount}
          confirmationText={confirmationText}
          isConfirmationReady={isConfirmationReady}
          submitting={submitting}
          onConfirmationChange={handleConfirmationChange}
          onBack={handleBackToPasscode}
          onSubmit={handleExecuteReset}
        />
      )}

      {step === 'success' && summary && (
        <SuccessStepView isAr={isAr} summary={summary} onDone={handleFinishAndClose} />
      )}
    </dialog>
  );
}
