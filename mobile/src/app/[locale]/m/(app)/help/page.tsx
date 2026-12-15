import {
  ChevronDown,
  ClipboardList,
  FileText,
  Package,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { MobileHelpLink } from '@/components/mobile/MobileHelpLink';

const topics = [
  {
    id: 'receipts',
    permission: 'movements',
    icon: Truck,
    href: '/m/suppliers/incoming',
    ar: {
      title: 'الموردون واستلام البضاعة',
      link: 'افتح البضاعة الواردة',
      steps: [
        'من «المزيد» ← «الوارد والموردون» ← «الموردون»، أضف اسم المورد. يمكنك ترك الهاتف والعنوان فارغين.',
        'افتح حساب المورد أو «البضاعة الواردة» واضغط «تسجيل استلام». اكتب القيمة الإجمالية للبضاعة واختر حالة السداد: كامل، جزئي، أو آجل.',
        'في السداد الجزئي، اكتب المبلغ الذي دفعته. راجع المتبقي من الاستلام والرصيد بعد الحفظ. يمكنك إضافة تاريخ الاستلام ووصف البضاعة والملاحظات.',
        'إذا أردت إضافة صنف للمخزون مع نفس الاستلام، فعّل «إضافة صنف إلى المخزون» واختر الصنف والمخزن والكمية.',
      ],
    },
    en: {
      title: 'Suppliers and stock receipts',
      link: 'Open incoming stock',
      steps: [
        'Go to More → Purchasing & Suppliers → Suppliers and add a supplier name. Phone and address are optional.',
        'From the supplier account or Incoming Stock, choose Record receipt. Enter the receipt total and select Paid in full, Part paid, or Unpaid.',
        'For a partial payment, enter what you paid. Review the unpaid portion and updated balance. The receipt date, goods description, and notes are optional.',
        'To update inventory from the same receipt, enable Add a product to inventory, then choose the product, warehouse, and quantity.',
      ],
    },
  },
  {
    id: 'payables',
    permission: 'movements',
    icon: Wallet,
    href: '/m/suppliers/debts',
    ar: {
      title: 'مستحقات الموردين والدفعات',
      link: 'افتح مستحقات الموردين',
      steps: [
        'افتح «مستحقات الموردين» من الرئيسية، أو من «المزيد» ← «الوارد والموردون». يظهر إجمالي المستحق والمبلغ المطلوب لكل مورد.',
        'اضغط «تسجيل دفعة» بجوار اسم المورد في قائمة المستحقات، أو افتح حسابه واضغط الزر هناك. يظهر الزر عندما يكون للمورد رصيد مستحق.',
        'للسداد الجزئي، اختر «إدخال مبلغ» واكتب المبلغ المدفوع. للسداد بالكامل، اختر «سداد كامل الرصيد». تاريخ الدفع اختياري. راجع «الرصيد بعد الحفظ» ثم اضغط «تأكيد الدفع».',
        'تظهر كل دفعة كحركة في كشف حساب المورد. بعد سداد الرصيد بالكامل يختفي المورد من قائمة المستحقات، ويظل حسابه وكشف حركاته متاحين في «الموردون».',
        'مثال: استلام بقيمة ١٬٠٠٠ ج.م مع سداد ٥٠٠ ج.م يترك ٥٠٠ ج.م مستحقة. عند تسجيل دفعة لاحقة بقيمة ١٠٠ ج.م يصبح الرصيد ٤٠٠ ج.م.',
        'إذا تغير الرصيد أثناء السداد الكامل، يظهر الرصيد الحالي. راجع المبلغ ثم اضغط «تأكيد المبلغ المحدّث والسداد» لإكمال الدفعة.',
      ],
    },
    en: {
      title: 'Supplier payables and payments',
      link: 'Open supplier payables',
      steps: [
        'Open Supplier Payables from Home or from More → Purchasing & Suppliers. The page shows the total owed and each supplier’s outstanding amount.',
        'Tap Record payment beside the supplier in Payables or open their account and tap it there. The action appears when a supplier has an outstanding balance.',
        'For a partial payment, choose Enter an amount and type the amount paid. For full settlement, choose Pay the full balance. The payment date is optional. Review Balance after saving, then tap Confirm payment.',
        'Each payment appears in the supplier statement. A fully paid supplier leaves the Payables list and remains available, with their statement, in Suppliers.',
        'Example: a receipt of EGP 1,000 with EGP 500 paid leaves EGP 500 due. A later payment of EGP 100 reduces the balance to EGP 400.',
        'If the balance changes during a full settlement, the current balance appears on screen. Review it and select Confirm updated amount and pay to complete the payment.',
      ],
    },
  },
  {
    id: 'sales',
    permission: 'sales',
    icon: ShoppingBag,
    href: '/m/sales',
    ar: {
      title: 'نقطة البيع وإصدار فاتورة',
      link: 'افتح نقطة البيع',
      steps: [
        'من «البيع»، ابحث عن الصنف وأضفه للسلة، واضبط الكمية حسب المخزون المتاح.',
        'اضغط «مراجعة وإتمام الأوردر» لمراجعة الأصناف والكميات. اختر العميل عند الحاجة وحدد طريقة الدفع والخصم أو المبلغ المدفوع حسب الحالة.',
        'راجع المبلغ المتبقي ثم اضغط «تأكيد الأوردر وإصدار الفاتورة». يمكنك فتح الفاتورة أو طباعتها بعد الحفظ.',
      ],
    },
    en: {
      title: 'Point of sale and invoicing',
      link: 'Open point of sale',
      steps: [
        'In POS, find a product, add it to the cart, and set the quantity within available stock.',
        'Choose Review & Checkout to review items and quantities. Select a customer when needed and enter the payment method, discount, or amount paid as applicable.',
        'Review the remaining balance, then select Confirm Order & Issue Invoice. You can open or print the invoice after saving.',
      ],
    },
  },
  {
    id: 'invoices',
    permission: 'invoices',
    icon: FileText,
    href: '/m/invoices',
    ar: {
      title: 'الفواتير والمرتجعات',
      link: 'افتح الفواتير',
      steps: [
        'ابحث عن الفاتورة واضغط عليها لمراجعة الأصناف والمبالغ. افتح الطباعة من تفاصيل الفاتورة.',
        'اختر «إجراء مرتجع»، وحدد الأصناف والكميات وحالة كل صنف. راجع ما سيعود إلى المخزون قبل التأكيد.',
        'من تبويب «المرتجعات» راجع الحركات المسجلة أو اختر «مرتجع مباشر جديد» عند الحاجة.',
      ],
    },
    en: {
      title: 'Invoices and refunds',
      link: 'Open invoices',
      steps: [
        'Find and open an invoice to review its items and amounts. Use Print from the invoice details.',
        'Choose Process Refund, then set the items, quantities, and condition. Review what will return to stock before confirming.',
        'Use the Refunds tab to review recorded refunds or start a New Direct Refund.',
      ],
    },
  },
  {
    id: 'stock',
    permission: ['products', 'stocktake', 'movements'],
    icon: Package,
    href: '/m/inventory',
    ar: {
      title: 'المخزون والجرد',
      link: 'افتح المخزون',
      steps: [
        'راجع الكميات من «المخزون» ← «الأصناف». استخدم تبويب «التسعير» عند مراجعة أسعار الأصناف.',
        'في «الجرد»، أدخل الكمية الفعلية لكل صنف يحتاج تعديلًا وراجع الفروق قبل الحفظ.',
        'افتح «الحركات» لمراجعة حركة المخزون واستخدم مرشح التاريخ عند البحث عن حركة سابقة.',
      ],
    },
    en: {
      title: 'Inventory and stocktake',
      link: 'Open inventory',
      steps: [
        'Review quantities in Stock → Products. Use the Pricing tab to review product prices.',
        'In Stocktake, enter the quantity you counted for each affected product and review the differences before saving.',
        'Open Movements to review stock activity. Use the date filter to find an earlier movement.',
      ],
    },
  },
  {
    id: 'customers',
    permission: 'customers',
    icon: Users,
    href: '/m/customers',
    ar: {
      title: 'حسابات العملاء والمديونيات',
      link: 'افتح العملاء',
      steps: [
        'من «المزيد» ← «العملاء والمديونيات»، ابحث بالاسم أو الهاتف أو أضف عميلًا.',
        'اضغط «كشف الحساب والفواتير» أمام العميل لعرض بياناته ورصيده والفواتير المرتبطة به. يمكنك طباعة كشف الحساب.',
        'افتح تبويب «المديونيات» للتركيز على الأرصدة المستحقة على العملاء.',
      ],
    },
    en: {
      title: 'Customer accounts and debts',
      link: 'Open customers',
      steps: [
        'Go to More → Customers & Debts to search by name or phone, or add a customer.',
        'Choose Account & Invoices for a customer to review their contact details, balance, and invoices. You can print the account statement.',
        'Use the Debts tab to focus on outstanding customer balances.',
      ],
    },
  },
  {
    id: 'reports',
    permission: null,
    icon: ClipboardList,
    href: '/m/more',
    ar: {
      title: 'التقارير والتصدير',
      link: 'افتح المزيد',
      steps: [
        'في «المزيد» ← «المالية والتقارير»، افتح القسم المناسب مثل التحليلات أو الأرباح أو المصروفات وفق صلاحياتك.',
        'من «مركز التقارير والتصدير»، افتح كشف المديونيات للطباعة أو حمّل تقرير المخزون PDF أو المبيعات اليومية والشهرية بصيغة CSV.',
      ],
    },
    en: {
      title: 'Reports and exports',
      link: 'Open More',
      steps: [
        'In More → Finance & Reports, open the section you need, such as Analytics, Profits & Margins, or Expenses & Payroll, according to your permissions.',
        'In the Reports & Exports Center, open the printable customer debts ledger, download the stock report as a PDF, or export daily or monthly sales as CSV.',
      ],
    },
  },
  {
    id: 'team',
    permission: 'users',
    icon: ShieldCheck,
    href: '/m/users',
    ar: {
      title: 'فريق العمل والصلاحيات',
      link: 'افتح فريق العمل',
      steps: [
        'إذا كانت لديك الصلاحية، افتح «المزيد» ← «الإدارة والرقابة» ← «فريق العمل والصلاحيات». اختر «إضافة مستخدم» أو افتح تعديل حساب موجود.',
        'راجع الدور وصلاحيات الشاشات عند الحفظ. للبحث عن عملية سابقة، افتح «سجل نشاط النظام» واستخدم البحث أو مرشحات الموظف ونوع العملية.',
      ],
    },
    en: {
      title: 'Team permissions and activity',
      link: 'Open team & roles',
      steps: [
        'If you have access, go to More → Administration → Team & Roles. Choose Add User or edit an existing account.',
        'Review the role and module permissions before saving. To look up an earlier action, open Audit Logs and use search or filter by staff and action type.',
      ],
    },
  },
  {
    id: 'install',
    permission: null,
    icon: Smartphone,
    href: '/m/more',
    ar: {
      title: 'تثبيت التطبيق والاتصال',
      link: 'افتح خيارات التطبيق',
      steps: [
        'من Chrome على أندرويد، افتح «المزيد» واضغط «تثبيت» في بطاقة تثبيت التطبيق. يمكنك أيضًا اختيار «تثبيت التطبيق» أو «الإضافة إلى الشاشة الرئيسية» من قائمة المتصفح.',
        'إذا انقطع الاتصال قبل أن ترى نتيجة الحفظ، اتصل مجددًا وراجع الفاتورة أو كشف الحساب قبل إعادة تسجيل نفس العملية.',
      ],
    },
    en: {
      title: 'Install the app and reconnect',
      link: 'Open app options',
      steps: [
        'In Chrome on Android, open More and tap Install on the app install card. You can also choose Install app or Add to Home screen from Chrome’s menu.',
        'If the connection drops before you see a save result, reconnect and check the invoice or account statement before recording the same operation again.',
      ],
    },
  },
] as const;

const paymentScreenshots = {
  2: {
    ar: '٢ — اضغط «تسجيل دفعة» بجانب المورد اللي عليك له رصيد.',
    en: '2 — Tap Record payment beside a supplier with an outstanding balance.',
  },
  3: {
    ar: '٣ — اختَر مبلغ الدفعة أو سداد كامل الرصيد، ثم راجع الرصيد واضغط «تأكيد الدفع».',
    en: '3 — Enter an amount or pay the full balance. Review the balance and confirm the payment.',
  },
  4: {
    ar: '٤ — افتح كشف المورد للتأكد من تسجيل الدفعة والرصيد المتبقي.',
    en: '4 — Open the supplier statement to verify the payment and remaining balance.',
  },
} as const;

type Topic = (typeof topics)[number];

function HelpTopic({ topic, language }: { topic: Topic; language: 'ar' | 'en' }) {
  const Icon = topic.icon;
  const copy = topic[language];

  return (
    <details id={topic.id} open={topic.id === 'payables'} className="group scroll-mt-16 overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#181B21]">
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-orange-700 [&::-webkit-details-marker]:hidden">
        <span className="rounded-xl bg-orange-50 p-2 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200">
          <Icon aria-hidden size={18} />
        </span>
        <h2 className="flex-1 text-sm font-bold">{copy.title}</h2>
        <ChevronDown aria-hidden size={16} className="shrink-0 text-muted-foreground group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-neutral-100 px-4 py-3 dark:border-neutral-800">
        <ol className="list-decimal space-y-2 ps-6 text-base leading-relaxed text-neutral-700 dark:text-neutral-200">
          {copy.steps.map((step, index) => {
            const stepNumber = index + 1;
            const screenshot = topic.id === 'payables' && paymentScreenshots[stepNumber as keyof typeof paymentScreenshots];
            const imageUrl = `/guide/supplier-payables-${stepNumber}-${language}.webp`;

            return (
              <li key={step} className="ps-1">
                <p>{step}</p>
                {screenshot && (
                  <figure className="my-3 max-w-sm">
                    <a className="mb-2 inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-bold underline" href={imageUrl} target="_blank" rel="noopener noreferrer">
                      {language === 'ar' ? 'فتح الصورة بالحجم الكامل ↗' : 'Open full-size image ↗'}
                    </a>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageUrl} alt={screenshot[language]} loading="lazy" className="h-auto w-full rounded-lg border border-neutral-200 dark:border-neutral-700" />
                  </figure>
                )}
              </li>
            );
          })}
        </ol>
        <MobileHelpLink href={topic.href} permission={topic.permission}>
          {copy.link}
        </MobileHelpLink>
      </div>
    </details>
  );
}

export default async function MobileHelpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const language = locale === 'ar' ? 'ar' : 'en';
  const isAr = language === 'ar';

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <header className="space-y-1 pb-1">
        <h1 className="text-xl font-extrabold text-neutral-900 dark:text-neutral-50">{isAr ? 'دليل الاستخدام' : 'User Guide'}</h1>
        <p className="text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
          {isAr ? 'افتح الموضوع الذي تحتاجه. إذا لم تجد شاشة في قائمتك، راجع مسؤول النظام لتأكيد صلاحيتك.' : 'Open a topic for step-by-step help. If a screen is missing from your menu, check your permissions with an administrator.'}
        </p>
      </header>
      {topics.map((topic) => <HelpTopic key={topic.id} topic={topic} language={language} />)}
    </div>
  );
}
