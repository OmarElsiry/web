"use client";

import { useState, useMemo, memo, useCallback } from "react";
import { X, Calculator, Printer } from "lucide-react";

interface CustomerData {
  balance?: number | string;
  name?: string;
  governorate?: string | null;
}

interface PrePrintEditModalProps {
  customer: CustomerData;
  onClose: () => void;
  onPrint: () => void;
}

export default memo(function PrePrintEditModal({ customer, onClose, onPrint }: PrePrintEditModalProps) {
  const [balance, setBalance] = useState<number>(Number(customer.balance || 0));
  const [discountType, setDiscountType] = useState<"PERCENTAGE" | "FIXED">("FIXED");
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [isSaving, setIsSaving] = useState(false);

  const handleBalanceChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setBalance(Number(e.target.value));
  }, []);

  const handleDiscountTypeFixed = useCallback(() => {
    setDiscountType("FIXED");
  }, []);

  const handleDiscountTypePercentage = useCallback(() => {
    setDiscountType("PERCENTAGE");
  }, []);

  const handleDiscountValueChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setDiscountValue(Number(e.target.value));
  }, []);

  const finalTotal = useMemo(() => {
    const computed =
      discountType === 'PERCENTAGE'
        ? balance - balance * (discountValue / 100)
        : balance - discountValue;
    return Math.max(0, computed);
  }, [balance, discountType, discountValue]);

  const handlePrint = useCallback(async () => {
    setIsSaving(true);
    try {
      onPrint();
    } catch (e) {
      console.error(e);
    } finally {
      setIsSaving(false);
      onClose();
    }
  }, [onPrint, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 zone-fade-in">
      <div className="bg-white border border-gray-200 shadow-lg rounded-2xl w-full max-w-md overflow-hidden">
        
        <div className="px-4 py-3.5 bg-gray-50 border-b border-gray-100">
          <div className="flex justify-between items-start gap-2">
            <div>
              <h2 className="text-lg font-bold text-gray-800">تعديل الفاتورة قبل الطباعة</h2>
              <p className="text-xs text-gray-500 mt-0.5">{customer.name} - {customer.governorate}</p>
            </div>
            <button onClick={onClose} className="p-1.5 hover:bg-gray-200/50 rounded-full transition-colors">
              <X className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-gray-700">إجمالي المديونية (قبل الخصم)</label>
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-gray-200 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 transition-colors bg-white">
              <input 
                type="number" 
                value={balance}
                onChange={handleBalanceChange}
                className="flex-1 min-w-0 bg-transparent outline-none text-sm"
              />
              <span className="text-gray-400 text-xs font-bold shrink-0">EGP</span>
            </div>
          </div>

          <div className="bg-blue-50/70 rounded-xl p-3.5 border border-blue-100">
            <div className="flex items-center gap-2 mb-3">
              <Calculator className="w-4 h-4 text-blue-600" />
              <h3 className="text-xs font-semibold text-blue-800">تطبيق خصم</h3>
            </div>
            
            <div className="flex gap-2 p-1 bg-white rounded-lg border border-gray-200 mb-3">
              <button 
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${discountType === 'FIXED' ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'}`}
                onClick={handleDiscountTypeFixed}
              >
                مبلغ ثابت ($)
              </button>
              <button 
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${discountType === 'PERCENTAGE' ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'}`}
                onClick={handleDiscountTypePercentage}
              >
                نسبة مئوية (%)
              </button>
            </div>

            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 bg-white">
              <input 
                type="number" 
                value={discountValue}
                onChange={handleDiscountValueChange}
                className="flex-1 min-w-0 bg-transparent outline-none text-sm"
              />
              <span className="text-gray-400 text-xs font-bold shrink-0">
                {discountType === 'PERCENTAGE' ? '%' : 'EGP'}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-gray-100 flex justify-between items-end">
            <div>
              <p className="text-xs text-gray-500">الإجمالي النهائي</p>
              <p className="text-2xl font-bold text-gray-900 mt-0.5">{finalTotal.toFixed(2)}</p>
            </div>
          </div>

        </div>

        <div className="p-3.5 bg-gray-50 flex gap-2.5">
          <button 
            onClick={onClose}
            className="flex-1 py-2.5 text-xs text-gray-600 font-medium hover:bg-gray-200/50 rounded-xl transition-colors"
          >
            إلغاء
          </button>
          <button 
            onClick={handlePrint}
            disabled={isSaving}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium py-2.5 rounded-xl transition-colors shadow-sm flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            طباعة
          </button>
        </div>

      </div>
    </div>
  );
});
