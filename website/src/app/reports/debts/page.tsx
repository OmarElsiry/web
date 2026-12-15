'use client';

import { useState, useEffect, useCallback, useMemo, useDeferredValue } from 'react';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, Filter, Upload, Printer, Edit2, Search } from 'lucide-react';
import { printElement } from '@/components/ui/PrintExport';

const BulkImportDropzone = dynamic(() => import('@/components/BulkImportDropzone'), { ssr: false });
const PrePrintEditModal = dynamic(() => import('@/components/PrePrintEditModal'), { ssr: false });

interface Customer {
  id: string;
  name: string;
  address?: string | null;
  governorate?: string | null;
  phone?: string | null;
  balance: number;
}

export default function DebtsReportPage() {
  const ar = !usePathname().startsWith('/en/');
  const label = (arabic: string, english: string) => (ar ? arabic : english);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [governorates, setGovernorates] = useState<string[]>([]);
  const [selectedGov, setSelectedGov] = useState<string>('');
  const [searchName, setSearchName] = useState<string>('');
  const deferredSearch = useDeferredValue(searchName);
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const fetchDebts = useCallback(
    async (showLoading = false) => {
      if (showLoading) setIsLoading(true);
      try {
        const url = new URL('/api/reports/debts', window.location.origin);
        if (selectedGov) url.searchParams.append('governorate', selectedGov);

        const res = await fetch(url.toString());
        if (!res.ok) {
          setCustomers([]);
          return;
        }
        const data = await res.json();
        setCustomers(Array.isArray(data?.customers) ? data.customers : []);
        if (Array.isArray(data?.governorates)) setGovernorates(data.governorates);
      } catch (e) {
        console.error(e);
        setCustomers([]);
      } finally {
        setIsLoading(false);
      }
    },
    [selectedGov],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDebts(false);
  }, [fetchDebts]);

  const filteredCustomers = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => c.name.toLowerCase().includes(q));
  }, [customers, deferredSearch]);

  const totalDebt = useMemo(
    () => filteredCustomers.reduce((sum, c) => sum + Number(c.balance), 0),
    [filteredCustomers],
  );

  const handlePrintTable = useCallback(() => {
    const subtitle = document.createElement('p');
    subtitle.textContent = selectedGov || (ar ? 'جميع المحافظات' : 'All governorates');
    printElement(
      ar ? 'تقرير المديونيات' : 'Customer debts',
      'print-debts-table',
      subtitle.outerHTML,
      ar ? 'ar' : 'en',
    );
  }, [ar, selectedGov]);

  const handlePrintSingle = useCallback(() => {
    handlePrintTable();
  }, [handlePrintTable]);

  const handleShowBulkImport = useCallback(() => setShowBulkImport(true), []);
  const handleCloseBulkImport = useCallback(() => setShowBulkImport(false), []);
  const handleBulkImportSuccess = useCallback(() => {
    setShowBulkImport(false);
    void fetchDebts(true);
  }, [fetchDebts]);

  const handleSearchNameChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setSearchName(e.target.value),
    [],
  );
  const handleGovChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => setSelectedGov(e.target.value),
    [],
  );

  const handleEditCustomerClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      const id = e.currentTarget.dataset.id;
      if (id) {
        const cust = customers.find((c) => c.id === id);
        if (cust) setEditingCustomer(cust);
      }
    },
    [customers],
  );

  const handleCloseEditModal = useCallback(() => setEditingCustomer(null), []);
  const handlePrintEditModal = useCallback(() => handlePrintSingle(), [handlePrintSingle]);

  function resolveFilteredCustomers() {
    if (filteredCustomers.length === 0)
      return (
        <tr>
          <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
            {label('لا يوجد عملاء', 'No matching customers')}
          </td>
        </tr>
      );
    return filteredCustomers.map((customer) => (
      <tr key={customer.id} className="debt-row cv-row hover:bg-accent/30 transition-colors group">
        <td className="px-6 py-4">
          <div className="font-semibold text-foreground">{customer.name}</div>
          <div className="text-xs text-muted-foreground hidden print:block mt-1">{customer.address}</div>
        </td>
        <td className="px-6 py-4 text-muted-foreground">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-secondary text-foreground">
            {customer.governorate || label('غير محدد', 'Unspecified')}
          </span>
        </td>
        <td className="px-6 py-4 text-muted-foreground text-sm" dir="ltr">
          {customer.phone || '-'}
        </td>
        <td
          data-label={label('المديونية (ج.م)', 'Balance (EGP)')}
          className="px-6 py-4 text-end font-bold text-foreground"
        >
          {Number(customer.balance).toFixed(2)}
        </td>
        <td className="px-6 py-4 text-center print:hidden">
          <div className="flex items-center justify-center gap-2 opacity-100 transition-opacity">
            <button
              data-id={customer.id}
              onClick={handleEditCustomerClick}
              className="inline-flex items-center gap-2 min-h-11 px-3 bg-secondary text-sm font-semibold text-primary hover:bg-accent rounded-lg transition-colors"
              title={label('تعديل قبل الطباعة', 'Edit before printing')}
            >
              <Edit2 className="w-4 h-4" aria-hidden /> {label('تعديل للطباعة', 'Edit for print')}
            </button>
          </div>
        </td>
      </tr>
    ));
  }
  return (
    <div className="debt-report min-h-screen bg-background text-foreground p-4 md:p-8">
      <div className="mx-auto mb-3 max-w-7xl print:hidden">
        <Link
          href={`/${ar ? 'ar' : 'en'}/dashboard`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-bold text-primary hover:bg-secondary"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          {label('الرئيسية', 'Home')}
        </Link>
      </div>
      {/* Header section */}
      <div className="max-w-7xl mx-auto mb-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            {label('تقرير المديونيات', 'Customer debts')}
          </h1>
          <p className="text-muted-foreground mt-1">
            {label('عرض مديونيات العملاء حسب المحافظة', 'Review outstanding balances by governorate.')}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleShowBulkImport}
            className="flex items-center gap-2 bg-card border border-border text-foreground px-4 py-2 rounded-xl hover:bg-secondary transition-colors shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>{label('إضافة بالجملة', 'Import CSV')}</span>
          </button>

          <button
            onClick={handlePrintTable}
            className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2 rounded-xl hover:opacity-90 transition-colors shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span>{label('طباعة الجدول', 'Print report')}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="max-w-7xl mx-auto mb-8 grid grid-cols-1 md:grid-cols-3 gap-4 print:hidden">
        <div className="bg-card border border-border p-1 rounded-2xl shadow-sm flex items-center">
          <div className="ps-3 text-muted-foreground">
            <Search className="w-5 h-5" />
          </div>
          <input
            type="text"
            aria-label={label('بحث باسم العميل', 'Search customers')}
            placeholder={label('بحث باسم العميل...', 'Search by customer name')}
            value={searchName}
            onChange={handleSearchNameChange}
            className="w-full bg-transparent border-none focus:ring-0 px-3 py-2 text-foreground"
          />
        </div>

        <div className="bg-card border border-border p-1 rounded-2xl shadow-sm flex items-center">
          <div className="ps-3 text-muted-foreground">
            <Filter className="w-5 h-5" />
          </div>
          <select
            aria-label={label('المحافظة', 'Governorate')}
            value={selectedGov}
            onChange={handleGovChange}
            className="w-full bg-transparent border-none focus:ring-0 px-3 py-2 text-foreground"
          >
            <option value="">{label('كل المحافظات', 'All governorates')}</option>
            {governorates.map((gov) => (
              <option key={gov} value={gov}>
                {gov}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Data Table */}
      <div className="max-w-7xl mx-auto bg-card border border-border rounded-3xl shadow-sm overflow-hidden print:shadow-none print:border-none">
        {/* Print Header (Only visible in print) */}
        <div className="hidden print:block p-8 text-center border-b border-border">
          <h1 className="text-2xl font-bold">{label('كشف مديونيات العملاء', 'Outstanding customer balances')}</h1>
          <p className="text-muted-foreground">{selectedGov || label('جميع المحافظات', 'All governorates')}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start">
            <thead>
              <tr className="bg-secondary text-muted-foreground text-sm">
                <th className="px-6 py-4 text-start font-semibold">{label('اسم العميل', 'Customer')}</th>
                <th className="px-6 py-4 text-start font-semibold">{label('المحافظة', 'Governorate')}</th>
                <th className="px-6 py-4 text-start font-semibold">{label('رقم الهاتف', 'Phone')}</th>
                <th className="px-6 py-4 font-medium text-end">{label('إجمالي المديونية', 'Balance (EGP)')}</th>
                <th className="px-6 py-4 font-medium text-center print:hidden">{label('إجراءات', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                    {label('جاري التحميل...', 'Loading balances…')}
                  </td>
                </tr>
              ) : (
                resolveFilteredCustomers()
              )}
            </tbody>
            {/* Total Footer */}
            {!isLoading && filteredCustomers.length > 0 && (
              <tfoot className="bg-secondary">
                <tr>
                  <td colSpan={3} className="px-6 py-4 font-bold text-foreground">
                    {label('الإجمالي العام', 'Total (EGP)')}
                  </td>
                  <td className="px-6 py-4 text-end font-bold text-primary text-lg">{totalDebt.toFixed(2)}</td>
                  <td className="print:hidden"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Hidden Clean Printable Table for Export Preview Modal */}
      <div id="print-debts-table" className="hidden">
        <table dir="rtl">
          <thead>
            <tr>
              <th>{label('اسم العميل', 'Customer')}</th>
              <th>{label('المحافظة', 'Governorate')}</th>
              <th>{label('رقم الهاتف', 'Phone')}</th>
              <th className="text-end">{label('إجمالي المديونية', 'Balance (EGP)')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredCustomers.map((customer) => (
              <tr key={customer.id}>
                <td>{customer.name}</td>
                <td>{customer.governorate || label('غير محدد', 'Unspecified')}</td>
                <td>{customer.phone || '-'}</td>
                <td className="text-end font-bold">{Number(customer.balance).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} className="font-bold">
                {label('الإجمالي العام', 'Total (EGP)')}
              </td>
              <td className="text-end font-bold">{totalDebt.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Modals */}
      {showBulkImport && (
        <BulkImportDropzone onClose={handleCloseBulkImport} onSuccess={handleBulkImportSuccess} />
      )}

      {editingCustomer && (
        <PrePrintEditModal
          customer={editingCustomer}
          onClose={handleCloseEditModal}
          onPrint={handlePrintEditModal}
        />
      )}
    </div>
  );
}
