import { getQuotedRefundAmount } from './invoice-refunds';

export type PaymentMethodType = 'CASH' | 'INSTAPAY' | 'CREDIT';
export type DiscountType = 'PERCENTAGE' | 'FIXED';
export type RefundConditionType = 'NEW' | 'DEFECTIVE';

export interface MobileCartItem {
  productId: string;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  maxStock: number;
}

export interface CartTotalsInput {
  items: MobileCartItem[];
  discountType?: DiscountType;
  discountValue?: number;
  paymentMethod: PaymentMethodType;
  previousBalance?: number;
  customAmountPaid?: number | null;
}

export interface CartTotalsResult {
  itemCount: number;
  subtotal: number;
  discountAmount: number;
  netTotal: number;
  effectiveUnitPrices: Record<string, number>;
  amountPaid: number;
  previousBalance: number;
  currentBalance: number;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateMobileCartTotals(input: CartTotalsInput): CartTotalsResult {
  const safeItems = input.items.filter((item) => item.quantity > 0 && item.unitPrice >= 0);
  const itemCount = safeItems.reduce((sum, item) => sum + item.quantity, 0);
  const lines = safeItems.map((item) => ({
    ...item,
    cents: Math.round(roundMoney(item.quantity * item.unitPrice) * 100),
  }));
  const subtotalCents = lines.reduce((sum, line) => sum + line.cents, 0);
  const subtotal = subtotalCents / 100;

  const rawDiscount = Math.max(0, Number(input.discountValue) || 0);
  let discountAmount = 0;
  if (input.discountType === 'PERCENTAGE') {
    const clampedPct = Math.min(100, rawDiscount);
    discountAmount = roundMoney((subtotal * clampedPct) / 100);
  } else if (input.discountType === 'FIXED') {
    discountAmount = roundMoney(Math.min(subtotal, rawDiscount));
  }

  const netTotal = roundMoney(Math.max(0, subtotal - discountAmount));
  const netCents = Math.round(netTotal * 100);
  const effectiveUnitPrices: Record<string, number> = {};
  let grossAllocated = 0;
  let netAllocated = 0;
  for (const line of lines) {
    grossAllocated += line.cents;
    const netThroughLine = subtotalCents > 0 ? Math.round(netCents * (grossAllocated / subtotalCents)) : 0;
    // PostgreSQL rounds each subtotal. Allocate cents to lines before deriving unit prices.
    effectiveUnitPrices[line.productId] = (netThroughLine - netAllocated) / 100 / line.quantity;
    netAllocated = netThroughLine;
  }

  const previousBalance = roundMoney(Number(input.previousBalance) || 0);
  const defaultPaid = input.paymentMethod === 'CREDIT' ? 0 : netTotal;
  const amountPaid =
    input.customAmountPaid !== undefined &&
    input.customAmountPaid !== null &&
    Number.isFinite(input.customAmountPaid)
      ? roundMoney(Math.max(0, input.customAmountPaid))
      : defaultPaid;

  const currentBalance = roundMoney(previousBalance + netTotal - amountPaid);

  return {
    itemCount,
    subtotal,
    discountAmount,
    netTotal,
    effectiveUnitPrices,
    amountPaid,
    previousBalance,
    currentBalance,
  };
}

export interface RefundDraftLine {
  itemId?: string;
  soldQuantity?: number;
  productId: string;
  productName: string;
  maxQuantity: number;
  quantity: number;
  unitPrice: number;
  condition: RefundConditionType;
}

export interface RefundValidationResult {
  valid: boolean;
  error?: string;
  selectedItems: Array<{
    itemId?: string;
    expectedAvailable?: number;
    productId: string;
    quantity: number;
    unitPrice: number;
    condition: RefundConditionType;
  }>;
  totalAmount: number;
  restockCount: number;
  defectiveCount: number;
}

export function validateRefundDraft(lines: RefundDraftLine[]): RefundValidationResult {
  const selected = lines.filter((line) => line.quantity > 0);

  if (selected.length === 0) {
    return {
      valid: false,
      error: 'SELECT_AT_LEAST_ONE',
      selectedItems: [],
      totalAmount: 0,
      restockCount: 0,
      defectiveCount: 0,
    };
  }

  for (const line of selected) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      return {
        valid: false,
        error: 'INVALID_QUANTITY',
        selectedItems: [],
        totalAmount: 0,
        restockCount: 0,
        defectiveCount: 0,
      };
    }
    if (line.quantity > line.maxQuantity) {
      return {
        valid: false,
        error: 'EXCEEDS_REFUNDABLE_QTY',
        selectedItems: [],
        totalAmount: 0,
        restockCount: 0,
        defectiveCount: 0,
      };
    }
  }

  const totalAmount = roundMoney(
    selected.reduce((sum, item) => {
      const returned = item.soldQuantity === undefined ? 0 : item.soldQuantity - item.maxQuantity;
      return sum + getQuotedRefundAmount(item.unitPrice, item.quantity, returned);
    }, 0),
  );
  const restockCount = selected
    .filter((i) => i.condition === 'NEW')
    .reduce((sum, i) => sum + i.quantity, 0);
  const defectiveCount = selected
    .filter((i) => i.condition === 'DEFECTIVE')
    .reduce((sum, i) => sum + i.quantity, 0);

  return {
    valid: true,
    selectedItems: selected.map((item) => ({
      ...(item.itemId ? { itemId: item.itemId, expectedAvailable: item.maxQuantity } : {}),
      productId: item.productId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      condition: item.condition,
    })),
    totalAmount,
    restockCount,
    defectiveCount,
  };
}

export interface MobileNavTab {
  id: 'home' | 'sales' | 'invoices' | 'inventory' | 'more';
  href: string;
  labelAr: string;
  labelEn: string;
  requiredAnyPermissions: string[];
}

export interface MobileMoreModule {
  id: string;
  href: string;
  group: 'customers' | 'procurement' | 'finance' | 'management';
  labelAr: string;
  labelEn: string;
  subtitleAr: string;
  subtitleEn: string;
  requiredPermission: string;
}

const ALL_BOTTOM_TABS: MobileNavTab[] = [
  {
    id: 'home',
    href: '/m',
    labelAr: 'الرئيسية',
    labelEn: 'Home',
    requiredAnyPermissions: ['dashboard'],
  },
  {
    id: 'sales',
    href: '/m/sales',
    labelAr: 'البيع',
    labelEn: 'POS',
    requiredAnyPermissions: ['sales'],
  },
  {
    id: 'invoices',
    href: '/m/invoices',
    labelAr: 'الفواتير',
    labelEn: 'Invoices',
    requiredAnyPermissions: ['invoices'],
  },
  {
    id: 'inventory',
    href: '/m/inventory',
    labelAr: 'المخزون',
    labelEn: 'Stock',
    requiredAnyPermissions: ['products', 'stocktake', 'movements'],
  },
  {
    id: 'more',
    href: '/m/more',
    labelAr: 'المزيد',
    labelEn: 'More',
    requiredAnyPermissions: [],
  },
];

const ALL_MORE_MODULES: MobileMoreModule[] = [
  {
    id: 'incoming',
    href: '/m/suppliers/incoming',
    group: 'procurement',
    labelAr: 'البضاعة الواردة',
    labelEn: 'Incoming Stock',
    subtitleAr: 'سجل الاستلام وتسجيل توريد جديد',
    subtitleEn: 'Receipt history and new deliveries',
    requiredPermission: 'movements',
  },
  {
    id: 'suppliers',
    href: '/m/suppliers',
    group: 'procurement',
    labelAr: 'الموردون',
    labelEn: 'Suppliers',
    subtitleAr: 'بيانات الموردين وكشوف حساباتهم',
    subtitleEn: 'Supplier contacts and statements',
    requiredPermission: 'movements',
  },
  {
    id: 'supplier-debts',
    href: '/m/suppliers/debts',
    group: 'procurement',
    labelAr: 'مستحقات الموردين',
    labelEn: 'Supplier Payables',
    subtitleAr: 'الأرصدة المستحقة وتسجيل دفعة لمورد',
    subtitleEn: 'Outstanding balances and supplier payments',
    requiredPermission: 'movements',
  },
  {
    id: 'customers',
    href: '/m/customers',
    group: 'customers',
    labelAr: 'العملاء والمديونيات',
    labelEn: 'Customers & Debts',
    subtitleAr: 'ملفات العملاء، الأرصدة، وتقرير المديونيات',
    subtitleEn: 'Client accounts, balances & debt ledger',
    requiredPermission: 'customers',
  },
  {
    id: 'analytics',
    href: '/m/analytics',
    group: 'finance',
    labelAr: 'التحليلات',
    labelEn: 'Analytics',
    subtitleAr: 'أكثر الأصناف والعملاء مبيعاً بالفترة',
    subtitleEn: 'Top selling products & buyer reports',
    requiredPermission: 'dashboard',
  },
  {
    id: 'profits',
    href: '/m/profits',
    group: 'finance',
    labelAr: 'الأرباح والهوامش',
    labelEn: 'Profits & Margins',
    subtitleAr: 'صافي الربح وتكلفة المبيعات لكل فاتورة',
    subtitleEn: 'Net profit, cost of goods & margins',
    requiredPermission: 'profits',
  },
  {
    id: 'expenses',
    href: '/m/expenses',
    group: 'finance',
    labelAr: 'المصروفات والمرتبات',
    labelEn: 'Expenses & Payroll',
    subtitleAr: 'تسجيل المصروفات اليومية والمرتبات',
    subtitleEn: 'Track operating expenses & salaries',
    requiredPermission: 'expenses',
  },
  {
    id: 'staff-sales',
    href: '/m/staff-sales',
    group: 'finance',
    labelAr: 'مبيعات الموظفين',
    labelEn: 'Staff Sales',
    subtitleAr: 'أداء المندوبين والمبيعات حسب الفترة',
    subtitleEn: 'Salesperson performance by period',
    requiredPermission: 'staff_sales',
  },
  {
    id: 'users',
    href: '/m/users',
    group: 'management',
    labelAr: 'فريق العمل والصلاحيات',
    labelEn: 'Team & Roles',
    subtitleAr: 'إدارة الحسابات والأدوار وصلاحيات الشاشات',
    subtitleEn: 'Manage staff accounts & permissions',
    requiredPermission: 'users',
  },
  {
    id: 'logs',
    href: '/m/logs',
    group: 'management',
    labelAr: 'سجل نشاط النظام',
    labelEn: 'Audit Logs',
    subtitleAr: 'تتبع كافة العمليات والتعديلات لحظياً',
    subtitleEn: 'Full chronological activity audit trail',
    requiredPermission: 'logs',
  },
];

export function buildMobileNavModel(permissions: string[], role?: string) {
  const isRoot = role === 'ROOT';
  const permSet = new Set(permissions);
  const hasPerm = (p: string) => isRoot || permSet.has(p);

  const bottomTabs = ALL_BOTTOM_TABS.filter(
    (tab) =>
      tab.requiredAnyPermissions.length === 0 ||
      tab.requiredAnyPermissions.some((p) => hasPerm(p)),
  );

  const moreModules = ALL_MORE_MODULES.filter((mod) => hasPerm(mod.requiredPermission));

  const inventoryTabs = {
    products: hasPerm('products'),
    pricing: hasPerm('products'),
    stocktake: hasPerm('stocktake'),
    movements: hasPerm('movements'),
  };

  return {
    bottomTabs,
    moreModules,
    inventoryTabs,
  };
}

const EGP_FMT_AR = new Intl.NumberFormat('ar-EG', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const EGP_FMT_EN = new Intl.NumberFormat('en-EG', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const SHORT_DATE_FMT_AR = new Intl.DateTimeFormat('ar-EG', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const SHORT_DATE_FMT_EN = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const DATE_ONLY_FMT_AR = new Intl.DateTimeFormat('ar-EG', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const DATE_ONLY_FMT_EN = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

export function formatEgp(amount: number, locale: string = 'ar'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = (locale === 'ar' ? EGP_FMT_AR : EGP_FMT_EN).format(safe);
  return locale === 'ar' ? `${formatted} ج.م` : `EGP ${formatted}`;
}

export function formatShortDate(date: string | Date, locale: string = 'ar'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '—';
  return (locale === 'ar' ? SHORT_DATE_FMT_AR : SHORT_DATE_FMT_EN).format(d);
}

export function formatDateOnly(date: string | Date, locale: string = 'ar'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '—';
  return (locale === 'ar' ? DATE_ONLY_FMT_AR : DATE_ONLY_FMT_EN).format(d);
}

export function sliceVisibleItems<T>(
  allItems: readonly T[],
  visibleCount: number,
): { items: T[]; hasMore: boolean; remainingCount: number } {
  const safeCount = Math.max(0, Math.floor(visibleCount));
  if (allItems.length <= safeCount) {
    return {
      items: allItems as T[],
      hasMore: false,
      remainingCount: 0,
    };
  }
  return {
    items: allItems.slice(0, safeCount),
    hasMore: true,
    remainingCount: allItems.length - safeCount,
  };
}

export function isAndroidUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  return /android/i.test(userAgent);
}

export interface WebsiteMobileTab {
  id: 'dashboard' | 'sales' | 'invoices' | 'products' | 'customers' | 'menu';
  href?: string;
  labelAr: string;
  labelEn: string;
}

const WEBSITE_MOBILE_CANDIDATES: Array<WebsiteMobileTab & { href: string }> = [
  { id: 'dashboard', href: '/dashboard', labelAr: 'الرئيسية', labelEn: 'Home' },
  { id: 'sales', href: '/sales', labelAr: 'البيع', labelEn: 'POS' },
  { id: 'invoices', href: '/invoices', labelAr: 'الفواتير', labelEn: 'Invoices' },
  { id: 'products', href: '/products', labelAr: 'المنتجات', labelEn: 'Products' },
  { id: 'customers', href: '/customers', labelAr: 'العملاء', labelEn: 'Clients' },
];

/**
 * Builds up to 4 core quick-navigation links from the user's permitted website routes,
 * plus a permanent trailing `menu` trigger that opens the full ERP sidebar drawer.
 */
export function buildWebsiteMobileTabs(permittedPaths: string[]): WebsiteMobileTab[] {
  const pathSet = new Set(permittedPaths);
  const selected =
    permittedPaths.length === 0
      ? WEBSITE_MOBILE_CANDIDATES.slice(0, 4)
      : WEBSITE_MOBILE_CANDIDATES.filter((tab) => pathSet.has(tab.href)).slice(0, 4);

  return [
    ...selected,
    { id: 'menu', labelAr: 'القائمة', labelEn: 'Menu' },
  ];
}
