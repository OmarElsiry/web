import { RESET_CONFIRMATION_WORD } from './reset-confirmation';

export type GuideCategoryId =
  | 'all'
  | 'getting-started'
  | 'sales-pos'
  | 'customers-debts'
  | 'suppliers'
  | 'inventory'
  | 'reports-admin'
  | 'android-app';

export interface GuideScreenshot {
  src: string;
  srcAr?: string;
  step?: number;
  captionAr: string;
  captionEn: string;
}

export interface GuideFaqItem {
  id: string;
  category: Exclude<GuideCategoryId, 'all'>;
  questionAr: string;
  questionEn: string;
  summaryAr: string;
  summaryEn: string;
  stepsAr: string[];
  stepsEn: string[];
  tipAr?: string;
  tipEn?: string;
  keywords: string;
  screenshots?: GuideScreenshot[];
  href?: string;
  linkAr?: string;
  linkEn?: string;
}

export interface GuideCategoryMeta {
  id: GuideCategoryId;
  labelAr: string;
  labelEn: string;
}

export const GUIDE_CATEGORIES: GuideCategoryMeta[] = [
  { id: 'all', labelAr: 'الكل', labelEn: 'All' },
  { id: 'getting-started', labelAr: 'البداية والتنقل', labelEn: 'Getting Started' },
  { id: 'sales-pos', labelAr: 'المبيعات والفواتير', labelEn: 'Sales & Invoices' },
  { id: 'customers-debts', labelAr: 'العملاء والدفعات', labelEn: 'Customers & Payments' },
  { id: 'suppliers', labelAr: 'الوارد والموردون', labelEn: 'Purchasing & Suppliers' },
  { id: 'inventory', labelAr: 'المخزون والمنتجات', labelEn: 'Inventory & Stock' },
  { id: 'reports-admin', labelAr: 'التقارير والإدارة', labelEn: 'Reports & Admin' },
  { id: 'android-app', labelAr: 'تطبيق الأندرويد', labelEn: 'Android App' },
];

export const GUIDE_FAQ_ITEMS: GuideFaqItem[] = [
  {
    id: 'appearance',
    category: 'getting-started',
    questionAr: 'إزاي أغيّر المظهر أو الاستايل؟',
    questionEn: 'How do I change the appearance or theme?',
    summaryAr: 'بدّل بين الوضع الفاتح والليلي من أيقونة الشمس أو القمر.',
    summaryEn: 'Switch between light and dark mode using the sun or moon icon.',
    stepsAr: [
      'دور على أيقونة الشمس أو القمر في الشريط العلوي.',
      'اضغط عليها للتبديل بين الوضع الفاتح والليلي.',
      'تقدر كمان تفتح البحث السريع بـ Ctrl + K وتبحث عن «الوضع الليلي» أو «الوضع الفاتح».',
    ],
    stepsEn: [
      'Find the sun or moon icon in the top bar.',
      'Select it to switch between light and dark mode.',
      'You can also open Quick Search with Ctrl + K and search for Light or Dark Theme.',
    ],
    keywords: 'appearance style styles theme dark mode light mode color scheme مظهر شكل ستايل استايل ثيم الوان',
  },
  {
    id: 'login-and-dashboard',
    category: 'getting-started',
    questionAr: 'كيف أسجل الدخول وأقرأ لوحة التحكم الرئيسية؟',
    questionEn: 'How do I sign in and read the main Dashboard?',
    summaryAr:
      'سجّل الدخول بالبريد الإلكتروني وكلمة المرور للوصول فوراً إلى ملخص المبيعات والمديونيات والمخزون.',
    summaryEn:
      'Sign in with your account email and password to immediately view daily sales, debts, and stock alerts.',
    stepsAr: [
      'افتح شاشة تسجيل الدخول وأدخل بريدك الإلكتروني وكلمة المرور ثم اضغط «تسجيل الدخول».',
      'بعد الدخول ستظهر «لوحة التحكم» وفيها بطاقات إجمالي المبيعات، صافي الأرباح، إجمالي المديونيات، وتنبيهات النواقص.',
      'يمكنك تبديل اللغة (عربي / EN) أو الوضع الليلي والنهاري من الشريط العلوي في أي وقت.',
      'اضغط Ctrl + K (أو أيقونة البحث في الأعلى) للانتقال الفوري لأي شاشة أو تقرير دون تصفح القوائم.',
    ],
    stepsEn: [
      'Open the sign-in screen, enter your email and password, and tap Sign In.',
      'The Dashboard opens with live KPI cards for total sales, profit, outstanding customer debts, and low-stock alerts.',
      'Use the top header bar anytime to switch between Arabic/English or Light/Dark mode.',
      'Press Ctrl + K (or tap the Search icon) to jump straight to any screen, report, or CSV/PDF export.',
    ],
    tipAr: 'على الموبايل يمكنك التنقل بضغطة واحدة من الشريط السفلي أو فتح القائمة الجانبية الكاملة من زر «القائمة».',
    tipEn: 'On mobile, tap anywhere inside a bottom bar cell to switch tabs, or open the full drawer via the Menu tab.',
    keywords: 'login dashboard start navigation dark light theme language ctrl+k بحث لوحة التحكم دخول تنقل',
    screenshots: [{
      step: 2,
      src: '/guide/dashboard-en.png',
      srcAr: '/guide/dashboard-ar.png',
      captionAr: 'لوحة التحكم الرئيسية وبطاقات المؤشرات السريعة',
      captionEn: 'Main Dashboard overview and live KPI cards',
    }],
  },
  {
    id: 'pos-create-sale',
    category: 'sales-pos',
    questionAr: 'كيف أنشئ فاتورة بيع جديدة (كاش أو آجل أو دفع جزئي)؟',
    questionEn: 'How do I create a new POS sale (Cash, Credit, or Partial payment)?',
    summaryAr:
      'من شاشة المبيعات اختر المنتجات والعميل وطريقة الدفع، وسيخصم النظام المخزون ويسجل أي متبقي كمديونية تلقائياً.',
    summaryEn:
      'Pick products, select or add a customer, choose the payment method, and the system automatically deducts stock and updates debt.',
    stepsAr: [
      'افتح شاشة «البيع» من «المبيعات والمالية» أو اضغط «أوردر جديد» من الشريط العلوي.',
      'ابحث عن المنتج بالاسم أو الكود (SKU) واضغط عليه لإضافته للسلة وعدّل الكمية أو السعر عند الحاجة.',
      'اختر العميل من القائمة أو أنشئ عميلاً جديداً، وحدد نسبة الخصم إن وجدت.',
      'من خانة «المدفوع» اختر «نقداً» للدفع النقدي أو «آجل» للبيع الآجل. لو العميل دفع جزءاً من القيمة، أدخل المبلغ المدفوع ليُضاف المتبقي لمديونيته.',
      'اضغط «إصدار وطباعة الفاتورة» لحفظ الفاتورة وفتح الطباعة.',
    ],
    stepsEn: [
      'Open POS in Sales & Finance or choose New Sale in the top header.',
      'Search products by name or SKU, click to add to the cart, and adjust quantities or discounts.',
      'Select an existing customer or create one directly.',
      'In the paid section (المدفوع), select cash (نقداً) or credit (آجل). For a partial payment, enter the paid amount so the remainder is added to the customer balance.',
      'Choose إصدار وطباعة الفاتورة (Issue and print invoice) to save and print the invoice.',
    ],
    tipAr: 'عند البيع الآجل أو الجزئي لا تحتاج لتعديل رصيد العميل يدوياً؛ النظام يضيف المبلغ المتبقي تلقائياً.',
    tipEn: 'For credit or partial sales, customer balances update automatically—no manual adjustment needed.',
    keywords: 'sales pos cart invoice cash credit partial discount بيع فاتورة كاش آجل جزئي سلة خصم',
    href: '/sales',
    linkAr: 'افتح البيع',
    linkEn: 'Open POS',
    screenshots: [{
      step: 5,
      src: '/guide/pos-sales.jpg',
      captionAr: 'معاينة الفاتورة بعد الحفظ وقبل الطباعة',
      captionEn: 'Invoice preview after checkout and before printing',
    }],
  },
  {
    id: 'invoices-and-refunds',
    category: 'sales-pos',
    questionAr: 'كيف أبحث عن فاتورة سابقة أو أعمل مرتجع (سليم أو تالف)؟',
    questionEn: 'How do I search past invoices or process a Refund (New vs Defective)?',
    summaryAr:
      'يمكنك استعراض كل الفواتير وطباعتها في أي وقت، كما تتيح شاشة المرتجعات إرجاع أصناف للمخزون أو تصنيفها كتالف.',
    summaryEn:
      'Browse and reprint past invoices anytime, and process item refunds back into active stock or defective inventory.',
    stepsAr: [
      'افتح شاشة «الفواتير» وابحث برقم الفاتورة أو اسم العميل أو الفترة الزمنية.',
      'اضغط على الفاتورة لعرض تفاصيل الأصناف أو طباعة نسخة جديدة للعميل.',
      'لعمل مرتجع، افتح الفاتورة من «الفواتير» واضغط «بدء عملية استرجاع»، ثم حدّد الكمية المرتجعة من كل صنف.',
      'اختر حالة المرتجع: «سليم / NEW» ليُعاد تلقائياً للمخزون القابل للبيع، أو «تالف / DEFECTIVE» لتسجيله دون إضافته للمخزون السليم.',
      'اضغط «Process Refund» لتسجيل المرتجع. لمراجعته بعد الحفظ، افتح «المرتجعات» وابحث برقم الفاتورة أو اسم العميل.',
    ],
    stepsEn: [
      'Open Invoices and search by invoice code, customer name, or date.',
      'Open any invoice to inspect line items or reprint.',
      'To process a return, open the original invoice in Invoices, choose Process Item Refund, and enter the quantities being returned.',
      'Mark each returned item as NEW (restocks automatically) or DEFECTIVE (tracked separately without restocking sellable inventory).',
      'Choose Process Refund to record it. To review it afterwards, open Refunds and search by invoice number or customer name.',
    ],
    keywords: 'invoices refunds return defective print فاتورة فواتير مرتجع طباعة تالف سليم',
    href: '/invoices',
    linkAr: 'افتح الفواتير',
    linkEn: 'Open Invoices',
    screenshots: [{
      step: 1,
      src: '/guide/invoices.jpg',
      captionAr: 'شاشة الفواتير والبحث والطباعة',
      captionEn: 'Invoices archive with search and printing',
    }],
  },
  {
    id: 'customer-record-payment',
    category: 'customers-debts',
    questionAr: 'كيف أسجل دفعة من مديونية عميل؟ (مثال: عليه 1000 ودفع 200 ← يصبح 800)',
    questionEn: 'How do I record a customer debt payment? (e.g. owes 1000, pays 200 -> 800 left)',
    summaryAr:
      'استخدم زر «تسجيل دفعة» من بطاقة العميل أو ملفه الشخصي؛ يحسب النظام المتبقي فورياً ويحفظ الدفعة في كشف الحساب وسجل النشاطات.',
    summaryEn:
      'Click Record Payment on any indebted customer card or inside their profile—remaining debt updates instantly and is saved in Payment History and Audit Logs.',
    stepsAr: [
      'افتح شاشة «العملاء» (ويمكنك الضغط على بطاقة «عملاء عليهم مديونية» لفلترة العملاء المدينين فقط).',
      'اضغط على الزر الأخضر «تسجيل دفعة» في بطاقة العميل (أو ادخل لملف العميل واضغط «تسجيل دفعة»).',
      'أدخل المبلغ الذي دفعه العميل (مثلاً: إذا كانت مديونيته 1,000 وأدخلت 200 سيظهر لك فوراً أن المتبقي سيصبح 800).',
      'يمكنك استخدام أزرار التعبئة السريعة (25% / 50% / سداد كامل) لتسريع الإدخال.',
      'اختر طريقة الدفع (كاش، إنستا باي، تحويل بنكي، أخرى) وأضف ملاحظة اختيارية ثم اضغط «تأكيد تسجيل الدفعة».',
      'ستنخفض المديونية فوراً إلى 800 في شاشة العملاء وكشف المديونيات وملف العميل مع توثيق الدفعة في «سجل الدفعات المسددة» وكشف الحساب المطبوع.',
    ],
    stepsEn: [
      'Open Customers (optionally click the With Debt stat card to filter indebted customers only).',
      'Click the green Record Payment button on the customer card (or open the customer profile and click Record Payment).',
      'Enter the payment amount (for example: if they owe 1,000 and pay 200, the live preview immediately shows 800 remaining).',
      'Use quick-fill shortcuts (25%, 50%, or Full) for faster entry.',
      'Select the payment method (Cash, InstaPay, Bank Transfer, Other), optionally add notes, and click Confirm Payment.',
      'Their balance drops immediately to 800 across Customers, Debts Ledger, and Profile—and the receipt is logged in Debt Payments History and the Printable Statement.',
    ],
    tipAr: 'لا يسمح النظام بإدخال مبلغ أكبر من المديونية الحالية لحماية الحسابات من الأخطاء، وكل دفعة مسجلة بالتاريخ واسم الموظف في سجل النشاطات.',
    tipEn: 'The system automatically blocks overpayments above the current balance and audits every payment with timestamp and staff user.',
    keywords:
      'تسجيل دفعة دفعة سداد مديونية عميل 1000 200 800 كاش انستا باي تحويل customer debt payment partial settlement balance',
    screenshots: [{
      step: 3,
      src: '/guide/record-payment.jpg',
      captionAr: 'نافذة «تسجيل دفعة» مع حساب المديونية المتبقية تلقائياً (1,000 ← 800)',
      captionEn: 'Record Payment modal with live remaining balance calculation (1,000 -> 800)',
    }],
  },
  {
    id: 'customers-profile-and-debts-ledger',
    category: 'customers-debts',
    questionAr: 'كيف أراجع كشف حساب عميل أو أطبع كشف المديونيات الكامل؟',
    questionEn: 'How do I view a Customer Statement or print the full Debts Ledger?',
    summaryAr:
      'ملف كل عميل يعرض فواتيره وسجل دفعاته مع زر طباعة كشف حساب شامل، كما يعرض «كشف المديونيات» كل العملاء المدينين في صفحة واحدة.',
    summaryEn:
      'Each customer profile combines invoices, debt payment history, and a printable statement; Debts Ledger summarizes every indebted account.',
    stepsAr: [
      'من شاشة «العملاء»، اضغط «عرض الملف» لأي عميل لرؤية إجمالي مشترياته، المديونية الحالية، جدول الفواتير، و«سجل الدفعات المسددة».',
      'اضغط «طباعة كشف الحساب» لطباعة كشف رسمي يشمل الفواتير والدفعات المسددة والرصيد النهائي.',
      'لمراجعة كل المديونيات دفعة واحدة: اضغط «كشف المديونيات» من شاشة العملاء أو من قائمة «التقارير» في الشريط العلوي.',
      'يمكنك أيضاً استيراد قائمة عملاء دفعة واحدة عبر زر «استيراد CSV».',
    ],
    stepsEn: [
      'From Customers, click View Profile on any customer to see lifetime spend, current balance, invoices, and Debt Payments History.',
      'Click Print Statement for a clean formatted ledger including both invoices and recorded debt payments.',
      'To review all balances at once, click Debts Ledger from Customers or the top Reports menu.',
      'Use Import CSV on the Customers page to bulk-import customer lists in seconds.',
    ],
    keywords: 'customer profile statement print debts ledger csv import ملف عميل كشف حساب مديونيات طباعة استيراد',
    screenshots: [{
      step: 1,
      src: '/guide/customer-profile.jpg',
      captionAr: 'ملف العميل وسجل الدفعات المسددة وكشف الحساب',
      captionEn: 'Customer profile with Debt Payments History and printable statement',
    }],
  },
  {
    id: 'supplier-directory',
    category: 'suppliers',
    questionAr: 'إزاي أضيف مورد وأشوف كشف حسابه؟',
    questionEn: 'How do I add a supplier and open their account statement?',
    summaryAr: 'دليل الموردين يعرض الاسم والتوريدات والمدفوع والمتبقي لكل مورد.',
    summaryEn: 'The supplier directory shows receipts, paid amounts, and the outstanding balance for each supplier.',
    stepsAr: [
      'من مجموعة «الوارد والموردين» في القائمة، افتح «الموردون». في تطبيق الويب للموبايل، افتح «المزيد» ثم «الموردون».',
      'اضغط «مورد جديد» واكتب الاسم. رقم الهاتف والعنوان اختياريان.',
      'ابحث عن المورد وافتح اسمه لمشاهدة الرصيد الحالي وسجل التوريدات والدفعات.',
    ],
    stepsEn: [
      'Open Suppliers in Incoming & Suppliers. In the mobile web app, open More and then Suppliers.',
      'Choose New Supplier and enter the name. Phone and address are optional.',
      'Search for the supplier and open their name to see the balance, receipts, and payments.',
    ],
    keywords: 'supplier vendor create account statement مورد اضافة مورد كشف الحساب الوارد',
    href: '/suppliers',
  },
  {
    id: 'supplier-record-receipt',
    category: 'suppliers',
    questionAr: 'إزاي أسجّل استلام بضاعة من مورد وأدفع جزء منها؟',
    questionEn: 'How do I receive goods from a supplier and log the initial payment?',
    summaryAr: 'سجّل قيمة البضاعة والمدفوع عند الاستلام، واربط الكمية بالمخزون لو محتاج.',
    summaryEn: 'Record the value and amount paid at receipt, and link the quantities to stock when needed.',
    stepsAr: [
      'من «الموردون» اضغط «استلام بضاعة»، أو افتح كشف المورد واضغط «استلام بضاعة جديدة». اختر المورد لو النموذج طلبه.',
      'اكتب إجمالي القيمة. اختر «مدفوع بالكامل» أو «دفعة جزئية» واكتب المبلغ المدفوع، أو اختر «آجل». التاريخ والوصف والملاحظات اختيارية.',
      'لو محتاج تزود كمية المخزون، فعّل خيار إضافة الكمية وحدد الصنف والمخزن والكمية. نفّذ الخطوة مرة واحدة من نموذج التوريدة.',
      'راجع المدفوع والمتبقي وإجمالي الرصيد قبل الحفظ. راجع العملية بعد الحفظ من «توريدات الموردين» أو كشف المورد.',
    ],
    stepsEn: [
      'On the Suppliers page or in the supplier statement, choose “Receive Goods”. Select the supplier if the form asks for one.',
      'Enter the total value. Choose Paid in full, Partial payment and enter the paid amount, or Unpaid. Date, description, and notes are optional.',
      'To increase stock, enable stock linkage and select the product, warehouse, and quantity in the receipt form.',
      'Review the paid amount and updated balance before saving. Find the record in Supplier Receipts or the supplier statement.',
    ],
    keywords: 'supplier receipt goods credit initial payment inventory توريد استلام بضاعة دفعة جزئية آجل مخزون',
    href: '/suppliers',
    linkAr: 'افتح الموردين لتسجيل الاستلام',
    linkEn: 'Open Suppliers to record a receipt',
    screenshots: [
      {
        step: 1, src: '/guide/supplier-receipt-1-en.webp', srcAr: '/guide/supplier-receipt-1-ar.webp',
        captionAr: '١ — افتح شاشة الموردين واضغط «استلام بضاعة».',
        captionEn: '1 — Open Suppliers and choose Receive goods.',
      },
      {
        step: 2, src: '/guide/supplier-receipt-2-en.webp', srcAr: '/guide/supplier-receipt-2-ar.webp',
        captionAr: '٢ — في المثال، إجمالي الاستلام ١٬٠٠٠ جنيه والمدفوع وقت الاستلام ٥٠٠ جنيه.',
        captionEn: '2 — In this example, the receipt totals EGP 1,000 and EGP 500 is paid up front.',
      },
    ],
  },
  {
    id: 'supplier-payables-and-payment',
    category: 'suppliers',
    questionAr: 'فين زر سداد دفعة للمورد؟',
    questionEn: 'How do I pay a supplier?',
    summaryAr: 'افتح «مستحقات الموردين» واضغط «تسجيل دفعة» بجانب اسم المورد. تقدر كمان تسجّل الدفعة من كشف حسابه.',
    summaryEn: 'Open Supplier Payables and choose Record payment next to the supplier. You can also pay from their statement.',
    stepsAr: [
      'من القائمة، افتح «الوارد والموردين» ثم «مستحقات الموردين». على شاشة ضيقة اضغط «القائمة» أولاً. ابحث باسم المورد أو رقمه واضغط «تسجيل دفعة» بجانبه، أو اضغط على اسمه لفتح كشف الحساب وتسجيل الدفعة من هناك.',
      'لدفع جزء من الرصيد، اكتب المبلغ المدفوع. لسداد الرصيد كله، فعّل «دفع كامل المبلغ المستحق». اختَر طريقة السداد، وأضف تاريخاً أو ملاحظة لو محتاج.',
      'راجع المتبقي واضغط «تأكيد الدفع». لو الرصيد اتغيّر أثناء السداد الكامل، راجع المبلغ المحدّث، وفعّل «دفع كامل المبلغ المستحق» مرة تانية واضغط «تأكيد الدفع».',
      'راجع الدفعة في «سجل التوريدات والدفعات». لو المورد مش ظاهر في المستحقات، افتح «كل الموردين» وابحث عنه. لما الرصيد يبقى صفر، بيظهر «لا توجد مستحقات» في كشفه.',
      'مثال: بضاعة بـ١٬٠٠٠ جنيه، دفعت وقتها ٥٠٠، وبعدها دفعت ١٠٠. المتبقي في كشف الحساب ٤٠٠ جنيه.',
    ],
    stepsEn: [
      'In the sidebar, open Incoming & Suppliers, then Supplier Payables. On a narrow screen, tap Menu first. Search by supplier name or phone number and choose Record payment next to their name, or open their statement and record payment there.',
      'For a partial payment, enter the amount paid. For full settlement, select Pay full balance. Choose a payment method and add a date or note if needed.',
      'Review the remainder and choose Confirm payment. If the balance changes during full settlement, review the updated amount, select Pay full balance again, and choose Confirm payment.',
      'Check Receipts and payments on the statement for the recorded payment. If the supplier is missing from Payables, find them under All suppliers. A zero-balance statement shows No outstanding balance.',
      'For example, a 1,000 EGP receipt with 500 paid initially and 100 paid later leaves 400 EGP outstanding.',
    ],
    keywords: 'supplier payment pay supplier vendor payment accounts payable missing settled zero outstanding partial full balance 1000 500 100 400 إزاي أدفع للمورد دفع مورد فلوس تسجيل دفعة تسديد سداد فاتورة مورد مديونية الموردين',
    href: '/suppliers/payables',
    linkAr: 'افتح مستحقات الموردين',
    linkEn: 'Open Supplier Payables',
    screenshots: [
      {
        step: 1, src: '/guide/supplier-payables-1-en.webp', srcAr: '/guide/supplier-payables-1-ar.webp',
        captionAr: '١ — افتح مستحقات الموردين، واضغط تسجيل دفعة بجانب اسم المورد.',
        captionEn: '1 — Open Supplier Payables and choose Record payment beside the supplier.',
      },
      {
        step: 2, src: '/guide/supplier-payables-2-en.webp', srcAr: '/guide/supplier-payables-2-ar.webp',
        captionAr: '٢ — اكتب ١٠٠ جنيه كمثال للدفعة الجزئية، أو اختر دفع كامل المبلغ المستحق.',
        captionEn: '2 — Enter EGP 100 as an example partial payment, or select Pay full balance.',
      },
      {
        step: 3, src: '/guide/supplier-payables-3-en.webp', srcAr: '/guide/supplier-payables-3-ar.webp',
        captionAr: '٣ — راجع المتبقي، ٤٠٠ جنيه في المثال، ثم اضغط تأكيد الدفع.',
        captionEn: '3 — Review the remaining EGP 400 in this example and confirm payment.',
      },
      {
        step: 4, src: '/guide/supplier-payables-4-en.webp', srcAr: '/guide/supplier-payables-4-ar.webp',
        captionAr: '٤ — افتح كشف المورد وراجع الدفعة في سجل التوريدات والدفعات.',
        captionEn: '4 — Open the supplier statement and find the payment in Receipts and payments.',
      },
    ],
  },
  {
    id: 'find-guide-and-navigation-groups',
    category: 'getting-started',
    questionAr: 'إزاي أفتح مجموعات القائمة وألاقي الخطوات اللي محتاجها؟',
    questionEn: 'How do I use the navigation groups and find a guide topic?',
    summaryAr: 'مجموعات القائمة والدليل بتظهر محتوياتها من أول مرة، وتقدر تطوي أي مجموعة.',
    summaryEn: 'Navigation and guide groups show their contents by default, and you can collapse any group.',
    stepsAr: [
      'افتح القائمة الجانبية، واضغط اسم المجموعة لطي روابطها أو فتحها تاني. على شاشة ضيقة افتح «القائمة» أولاً.',
      'افتح «دليل الاستخدام» أسفل القائمة. اختَر القسم أو اكتب اسم العملية في البحث بالعربي أو بالإنجليزي.',
      'اضغط عنوان السؤال لرؤية الخطوات. استخدم «فتح الكل» لو عايز تعرض خطوات كل النتائج الحالية.',
    ],
    stepsEn: [
      'Open the sidebar. Select a group name to collapse or reopen its links. On narrow screens, open Menu first.',
      'Find User Guide in the sidebar footer. Filter by category or search for the operation in Arabic or English.',
      'Select a question to read the steps, or use Expand All to show the steps for the current results.',
    ],
    keywords: 'manual guide help sidebar group collapse expand filter مساعدة دليل قائمة مجموعة طي بحث',
  },
  {
    id: 'missing-screen-or-permission',
    category: 'getting-started',
    questionAr: 'ليه شاشة مستحقات الموردين أو شاشة تانية مش ظاهرة في القائمة؟',
    questionEn: 'Why are Supplier Payables or another screen missing from my menu?',
    summaryAr: 'افتح مجموعة الشاشة في القائمة أولاً. لو الرابط مش موجود، اطلب من مسؤول النظام مراجعة صلاحيات حسابك.',
    summaryEn: 'Expand the screen’s menu group first. If the link is missing, ask your administrator to check your account permissions.',
    stepsAr: [
      'على الموبايل افتح «القائمة»، ثم وسّع «الوارد والموردين» وابحث عن «مستحقات الموردين».',
      'لو الرابط مش موجود أو ظهرت رسالة صلاحية، ابعت لمسؤول النظام اسم الشاشة وبريد حسابك. الموردون والتوريدات والمستحقات مرتبطة بصلاحية «تدقيق حركات المخزن» في شاشة «الفريق».',
      'لو الشاشة موجودة لكن المورد مش ظاهر فيها، افتح «كل الموردين» وابحث عنه. شاشة المستحقات تعرض الموردين اللي لسه ليهم مبالغ مستحقة فقط.',
    ],
    stepsEn: [
      'On a narrow screen, open Menu. Expand Incoming & Suppliers and look for Supplier Payables.',
      'If the link is missing or you see a permissions error, tell your administrator which screen and account email you are using. Suppliers, Supplier Receipts, and Supplier Payables require Audit Stock Movements in Team.',
      'If the screen opens but a supplier is missing, look under All suppliers. Payables only lists suppliers with an outstanding balance.',
    ],
    keywords: 'permission access missing menu cannot find pay supplier payables denied role sidebar الصلاحيات ممنوع مش لاقي مش ظاهر شاشة سداد الموردين دفع مورد',
  },
  {
    id: 'inventory-products-stocktake',
    category: 'inventory',
    questionAr: 'كيف أضيف منتجات وأدير الوارد وحركات المخزون والجرد والتسعير؟',
    questionEn: 'How do I manage Products, Pricing, Incoming stock, Movements, and Stocktake?',
    summaryAr:
      'قسم المخزون يغطي دورة البضاعة كاملة: تعريف الأصناف، تسعيرها، إضافة الوارد، متابعة كل حركة، وإجراء الجرد الدوري.',
    summaryEn:
      'The Inventory suite tracks your full stock lifecycle: product catalog, price updates, incoming shipments, stock movements, and audits.',
    stepsAr: [
      '«المنتجات»: أضف الأصناف الجديدة (الاسم، الفئة، كود SKU، التكلفة، وسعر البيع) وتابع الكمية المتاحة.',
      '«التسعير»: حدّث أسعار البيع أو التكلفة بسرعة لعدة أصناف من شاشة واحدة.',
      '«وارد المخزون»: سجّل كميات داخلة للمخزن. لو العملية تخص حساب مورد، سجّلها من «الموردون» ← «استلام بضاعة» واربطها بالمخزون من نفس النموذج.',
      '«حركات المخزون»: راجع السجل الزمني لكل زيادة أو خصم أو بيع أو مرتجع على أي صنف.',
      '«الجرد»: أدخل الكميات الفعلية الموجودة في المخزن ليحسب النظام الفروقات ويصحح الأرصدة بدقة.',
    ],
    stepsEn: [
      'Products: create items with category, SKU, cost, and selling price, and monitor live stock.',
      'Pricing: update selling prices and margins quickly from one dedicated table.',
      'Stock Receipts: add quantities to a warehouse. For a supplier account, choose Suppliers → Receive goods and link the stock from that form.',
      'Movements: audit every stock-in, sale deduction, transfer, or refund chronologically.',
      'Stocktake: enter physical shelf counts to spot discrepancies and reconcile inventory.',
    ],
    keywords: 'products inventory pricing incoming movements stocktake sku منتجات مخزون تسعير وارد حركات جرد',
    screenshots: [{
      step: 2,
      src: '/guide/inventory.jpg',
      captionAr: 'شاشة المنتجات والمخزون والتسعير',
      captionEn: 'Products, stock levels, and inventory management',
    }],
  },
  {
    id: 'submit-stock-count',
    category: 'inventory',
    questionAr: 'إزاي أصحّح الكمية بعد الجرد؟',
    questionEn: 'How do I reconcile inventory after a stock count?',
    summaryAr: 'اكتب الكمية اللي عدّيتها وراجع الفرق قبل تقديم تعديلات الجرد.',
    summaryEn: 'Enter the quantity you counted and review the difference before submitting stock adjustments.',
    stepsAr: [
      'من «المخزون» افتح «الجرد». ابحث عن الصنف أو فلتر النتائج حسب الفئة.',
      'اكتب العدد اللي عدّيته في عمود «العد الفعلي» وراجع عمود «الفرق» لمعرفة الزيادة أو النقص.',
      'اضغط «تقديم» بجوار عدد التعديلات ووافق على رسالة التأكيد. راجع الكمية المحدّثة في شاشة الجرد.',
    ],
    stepsEn: [
      'In Inventory, open Stock Count. Search for a product or filter by category.',
      'Enter the quantity you counted in Actual Count and check Diff to see how much stock will be added or removed.',
      'Choose Submit Adjustments and confirm. Check the updated quantity on the Stock Count screen.',
    ],
    keywords: 'adjust stock count correct quantities stock discrepancy physical inventory تسوية تعديل كمية نقص زيادة جرد فرق',
    href: '/stocktake',
    linkAr: 'افتح الجرد',
    linkEn: 'Open Stock Count',
  },
  {
    id: 'reports-profits-users-logs',
    category: 'reports-admin',
    questionAr: 'كيف أتابع الأرباح والمصروفات وأصدّر تقارير PDF/CSV وأدير صلاحيات الموظفين؟',
    questionEn: 'How do I track Profits & Expenses, export PDF/CSV reports, and manage Users & Logs?',
    summaryAr:
      'راجع تقدير ربح المبيعات، وحمّل تقارير المخزون والمبيعات، وتابع صلاحيات المستخدمين وسجل النشاط.',
    summaryEn:
      'Review estimated sales profit, download stock and sales reports, and manage staff access and audit activity.',
    stepsAr: [
      'في «الأرباح» اختَر «نطاق التاريخ» لمراجعة الإيرادات ناقص التكلفة التقديرية للأصناف المباعة. راجع مصروفات التشغيل في شاشة «المصروفات».',
      'من قائمة «التقارير» في الأعلى يمكنك تحميل «تقرير المخزون الكامل (PDF)» أو «مبيعات اليوم / الشهر (CSV)» للفتح في Excel.',
      'من شاشة «الفريق» أنشئ حسابات للموظفين وحدد الدور وصلاحيات الوصول.',
      'من «سجل النظام» راجع الحركات المسجّلة، زي المبيعات وتعديلات المخزون ودفعات العملاء.',
    ],
    stepsEn: [
      'In Profits, use Date Range to review revenue minus the estimated cost of items sold. Review operating expenses in Expenses.',
      'Open the top Reports menu to download Inventory Stock (PDF), Daily Sales (CSV), or Monthly Sales (CSV).',
      'In Team, manage staff accounts, roles, and permissions.',
      'In Audit Logs, review recorded activity such as sales, stock updates, and customer payments.',
    ],
    keywords: 'profits expenses analytics staff users logs pdf csv export ارباح مصروفات تحليلات مستخدمين صلاحيات سجل نشاطات تصدير',
    screenshots: [{
      step: 4,
      src: '/guide/reports-logs.jpg',
      captionAr: 'التقارير وسجل النشاطات وصلاحيات المستخدمين',
      captionEn: 'Reports, exports, and system activity audit logs',
    }],
  },
  {
    id: 'record-expenses-and-salaries',
    category: 'reports-admin',
    questionAr: 'إزاي أسجّل مصروف أو مرتب وأراجع الإجمالي؟',
    questionEn: 'How do I record an expense or salary and check the total?',
    summaryAr: 'صنّف كل مصروف عشان تقدر تراجع المرتبات وباقي مصروفات التشغيل.',
    summaryEn: 'Categorize each entry to review salaries and other operating expenses separately.',
    stepsAr: [
      'من «المبيعات والمالية» افتح «المصروفات» واضغط «مصروف جديد».',
      'اكتب وصف المصروف وقيمته، وحدد الموظف والفئة والتاريخ، ثم احفظ.',
      'فلتر القائمة حسب الفترة والفئة. لطباعة تقرير المرتبات أو حفظه كملف، حدّد تاريخ البداية والنهاية، واضغط «ملف رواتب PDF» ثم اختَر من نافذة الطباعة.',
    ],
    stepsEn: [
      'Open Expenses from Sales & Finance, then choose New Expense.',
      'Enter the description and amount, select the staff member and category, set the date, and save.',
      'Filter the list by period and category. Set both dates and use Salary PDF to open the print dialog, then print or save the report as a PDF.',
    ],
    keywords: 'add expenses salary report payment spent مرتب رواتب مصروف مصروفات إضافة',
    href: '/expenses',
  },
  {
    id: 'filter-analytics-and-staff-sales',
    category: 'reports-admin',
    questionAr: 'إزاي أراجع أفضل المنتجات والعملاء أو مبيعات موظف لفترة محددة؟',
    questionEn: 'How do I check top products, buyers, or staff sales for a period?',
    summaryAr: 'في «التحليلات» حدّد التاريخين، وفي «مبيعات الاشخاص» اختَر الفترة والموظف.',
    summaryEn: 'Choose a date range in Analytics or select a period and employee in Staff Sales.',
    stepsAr: [
      'من «نظرة عامة» افتح «التحليلات» وحدد تاريخ البداية والنهاية. تنقّل بين «أفضل المشترين» و«أفضل المنتجات».',
      'اضغط «تصدير التقرير» علشان تطبع التبويب المعروض أو تحفظه PDF من نافذة الطباعة.',
      'لمراجعة موظف، افتح «المبيعات والمالية» ثم «مبيعات الاشخاص». اختَر الفترة واضغط «عرض التفاصيل» أمام اسمه لمراجعة المعاملات. اضغط «تصدير PDF» لطباعة تقريره أو حفظه.',
    ],
    stepsEn: [
      'In Overview, open Analytics and set the start and end dates. Switch between Top Buyers and Top Products.',
      'Choose Export Report to print the current tab or save it as a PDF from the print dialog.',
      'For an employee, open Sales & Finance, then Staff Sales. Choose a period and select View Details next to their name to review transactions. Use Export PDF to print or save their report.',
    ],
    keywords: 'analytics sales reports date range best selling export staff salesperson performance تحليلات اكثر مبيعا فترة تقرير مبيعات الموظفين موظف تصدير',
    href: '/analytics',
    linkAr: 'افتح التحليلات',
    linkEn: 'Open Analytics',
  },
  {
    id: 'manage-team-access-and-audit',
    category: 'reports-admin',
    questionAr: 'إزاي أضيف موظف أو أغيّر صلاحياته وأراجع نشاطه؟',
    questionEn: 'How do I add staff, change their access, or check what they did?',
    summaryAr: 'استخدم «الفريق» لإدارة الحسابات و«سجل النظام» لمراجعة النشاط وتوقيته.',
    summaryEn: 'Use Team for staff accounts and Audit Logs to review who did what and when.',
    stepsAr: [
      'من «الإدارة» افتح «الفريق». اضغط «إضافة موظف»، واكتب بياناته واختَر «دور النظام»، ثم اضغط «تأكيد الإضافة».',
      'لتعديل حساب، اختَر «تعديل الملف». لو الموظف محتاج صلاحيات مختلفة عن دوره، فعّل «تفعيل التجاوز المخصص»، وحدّد «صلاحيات الموديولات» واضغط «حفظ التغييرات».',
      'لمراجعة النشاط، استخدم «تدقيق النشاط» بجانب اسم الموظف، أو افتح «سجل النظام» وفلتر حسب المستخدم. راجع الإجراء والحالة والتوقيت في الجدول.',
    ],
    stepsEn: [
      'In Management, open Team. Choose Onboard Staff, enter the employee details, set System Role, and select Confirm Onboarding.',
      'For an existing account, choose Modify Profile. If the employee needs a different set of permissions from their role defaults, check Enable Custom Override, choose the Module Permissions, and select Save Access Changes.',
      'Choose Audit Activity next to an employee, or open Audit Logs and use Filter User. Review the action, status, and timestamp in the table.',
    ],
    keywords: 'staff users team employee role access permissions profile audit logs history actions اضافة موظف مستخدم فريق ادارة حساب صلاحيات سجل نشاط',
    href: '/users',
    linkAr: 'افتح الفريق',
    linkEn: 'Open Team',
  },
  {
    id: 'reset-business-data',
    category: 'reports-admin',
    questionAr: 'إزاي أصفّر بيانات التشغيل وأحتفظ بحسابات الفريق؟',
    questionEn: 'How do I reset operational data and keep staff accounts?',
    summaryAr: 'التصفير متاح لمسؤولي النظام من شاشة الفريق، وبيحتفظ بالحسابات والإيميلات والأدوار والصلاحيات.',
    summaryEn: 'Administrators can clear business records from Team while keeping staff accounts, emails, roles, and permissions.',
    stepsAr: [
      'من «الإدارة»، افتح «الفريق» وانزل لقسم «صيانة بيانات النظام».',
      'اضغط «تصفير بيانات التشغيل» واكتب رمز أمان التصفير اللي أعدّه مسؤول النشر.',
      `راجع البيانات الموضحة في شاشة التأكيد، واكتب ${RESET_CONFIRMATION_WORD}، ثم اضغط «تصفير جميع البيانات الآن».`,
      'راجع نتيجة التصفير وعدد حسابات الفريق المحفوظة. بيتسجّل إجراء التصفير نفسه في سجل النشاط.',
    ],
    stepsEn: [
      'In Management, open Team and scroll to System data maintenance.',
      'Select Reset operational data and enter the reset security code configured by your deployment administrator.',
      `Review the data listed for deletion, type ${RESET_CONFIRMATION_WORD}, and select Reset All Data Now.`,
      'Review the result and preserved staff account count. A new audit entry records the reset.',
    ],
    keywords: 'reset wipe operational business data accounts permissions تصفير مسح بيانات تشغيل تهيئة اعضاء اكونتات صلاحيات',
    href: '/users#data-maintenance',
    linkAr: 'افتح صيانة بيانات النظام',
    linkEn: 'Open system data maintenance',
    screenshots: [
      {
        step: 1, src: '/guide/reset-data-1-en.webp', srcAr: '/guide/reset-data-1-ar.webp',
        captionAr: '١ — زر «تصفير بيانات التشغيل» في قسم صيانة بيانات النظام أسفل شاشة الفريق.',
        captionEn: '1 — Find Reset operational data in System data maintenance at the bottom of Team.',
      },
      {
        step: 2, src: '/guide/reset-data-2-en.webp', srcAr: '/guide/reset-data-2-ar.webp',
        captionAr: '٢ — أدخل رمز الأمان ثم اضغط «تحقق ومتابعة».',
        captionEn: '2 — Enter the security passcode and select Verify & Continue.',
      },
      {
        step: 3, src: '/guide/reset-data-3-en.webp', srcAr: '/guide/reset-data-3-ar.webp',
        captionAr: `٣ — راجع البيانات المطلوب تصفيرها، واكتب ${RESET_CONFIRMATION_WORD}، ثم أكّد.`,
        captionEn: `3 — Review the data listed for deletion, type ${RESET_CONFIRMATION_WORD}, then confirm.`,
      },
    ],
  },
  {
    id: 'android-apk-and-auto-update',
    category: 'android-app',
    questionAr: 'كيف أثبّت تطبيق الأندرويد وأستخدم التحديث التلقائي من داخل التطبيق؟',
    questionEn: 'How do I install the Android APK and use built-in in-app Auto-Updates?',
    summaryAr:
      'تحديثات واجهة الموبايل بتظهر عند فتح التطبيق أو إعادة تحميله. تحديث ملف APK نفسه يحتاج إصدار جديد بنفس توقيع النسخة المثبّتة.',
    summaryEn:
      'Mobile interface changes load when you open or refresh the app. Updating the APK itself requires a new build signed with the same key as the installed copy.',
    stepsAr: [
      'للتثبيت لأول مرة: افتح الموقع من هاتف الأندرويد واضغط زر «تحميل Android APK» من القائمة الجانبية أو صفحة الدخول ثم ثبّت الملف.',
      'الـAPK اللي بيفتح الموقع فيه تنبيه تلقائي لما يتوفر إصدار جديد. تقدر تفحص يدويًا من «التحقق من التحديثات» أسفل القائمة الجانبية.',
      'لو الـAPK بيفتح واجهة الموبايل المخصّصة، تغييرات الواجهة بتنزل مع إعادة فتح التطبيق. تثبيت إصدار APK جديد يتم من ملف التثبيت.',
      'اضغط «تحديث الآن»؛ إذا طلب أندرويد السماح بتثبيت التطبيقات من هذا المصدر ففعّل الإذن مرة واحدة ثم عُد واضغط «تحديث الآن».',
      'في شاشة تثبيت أندرويد، اضغط «تحديث». أندرويد يسمح بالتحديث فوق النسخة الحالية لما يكون توقيع الإصدار الجديد مطابق.',
    ],
    stepsEn: [
      'First-time install: open the website on Android, tap Download Android APK from the sidebar or login screen, and install.',
      'The APK that opens the website checks for new builds automatically. You can also choose Check for Updates in the sidebar footer.',
      'If the APK opens the dedicated mobile interface, your web changes load on reopening the app. Use the APK installer for new Android builds.',
      'Tap Update Now; if Android prompts for "Install unknown apps" permission, grant it once and return to complete installation.',
      'Choose Update in the Android installer. Android accepts an in-place update when the new build matches the installed copy’s signing key.',
    ],
    tipAr: 'التطبيق مزوّد بمساحة علوية آمنة تمنع تداخل الساعة وأيقونات الشبكة مع زر القائمة على كل أجهزة أندرويد.',
    tipEn: 'The app includes a clean top safe-area inset so status-bar icons never overlap the menu button.',
    keywords: 'android apk update auto-update install mobile تطبيق اندرويد تحديث تلقائي تثبيت موبايل',
    screenshots: [{
      step: 1,
      src: '/guide/android-mobile.jpg',
      captionAr: 'واجهة الموبايل وتطبيق الأندرويد مع الشريط السفلي السهل',
      captionEn: 'Android mobile layout with full-cell bottom navigation bar',
    }],
  },
];

function normalizeGuideSearch(value: string): string {
  return value.toLowerCase().normalize('NFKD')
    .replace(/[\p{M}ـ]/gu, '')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/(?<=\d)[,٬](?=\d)/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function filterGuideItems(
  items: GuideFaqItem[],
  category: GuideCategoryId,
  query: string,
): GuideFaqItem[] {
  const categoryItems = category === 'all' ? items : items.filter((item) => item.category === category);
  const normalizedQuery = normalizeGuideSearch(query);
  if (!normalizedQuery) return categoryItems;

  const terms = normalizedQuery.split(' ');
  return categoryItems.flatMap((item) => {
    const titles = normalizeGuideSearch(`${item.questionAr} ${item.questionEn}`);
    const keywords = normalizeGuideSearch(item.keywords);
    const content = normalizeGuideSearch([
      item.summaryAr,
      item.summaryEn,
      ...item.stepsAr,
      ...item.stepsEn,
      item.tipAr ?? '',
      item.tipEn ?? '',
    ].join(' '));
    const searchable = `${titles} ${content} ${keywords}`;
    if (!terms.every((term) => searchable.includes(term))) return [];

    const relevance = Number(titles.includes(normalizedQuery)) * 3
      + Number(keywords.includes(normalizedQuery)) * 2
      + Number(terms.every((term) => titles.includes(term)));
    return [{ item, relevance }];
  }).sort((a, b) => b.relevance - a.relevance).map(({ item }) => item);
}
