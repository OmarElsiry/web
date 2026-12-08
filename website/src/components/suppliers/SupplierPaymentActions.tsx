import { Banknote } from 'lucide-react';
import { Link } from '@/i18n/routing';

const paymentActionClass = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-[14px] font-bold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';

function PaymentActionContent({ isAr }: { isAr: boolean }) {
  return (
    <>
      <Banknote aria-hidden="true" size={16} className="shrink-0" />
      <span>{isAr ? 'تسجيل دفعة' : 'Record payment'}</span>
    </>
  );
}

export function SupplierPayablesLink({ isAr }: { isAr: boolean }) {
  return (
    <Link href="/suppliers/payables" className={paymentActionClass}>
      <PaymentActionContent isAr={isAr} />
    </Link>
  );
}

export function SupplierPaymentButton({ isAr, onClick, testId, supplierName }: {
  isAr: boolean;
  onClick: () => void;
  testId: string;
  supplierName?: string;
}) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} className={paymentActionClass}>
      <PaymentActionContent isAr={isAr} />
      {supplierName && <span className="sr-only">{isAr ? ` للمورد ${supplierName}` : ` for ${supplierName}`}</span>}
    </button>
  );
}
