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
  screenshot?: GuideScreenshot;
  href?: string;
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
    screenshot: {
      src: '/guide/dashboard.jpg',
      captionAr: 'لوحة التحكم الرئيسية وبطاقات المؤشرات السريعة',
      captionEn: 'Main Dashboard overview and live KPI cards',
    },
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
      'افتح شاشة «المبيعات» (أو اضغط «أوردر جديد» من الشريط العلوي).',
      'ابحث عن المنتج بالاسم أو الكود (SKU) واضغط عليه لإضافته للسلة وعدّل الكمية أو السعر عند الحاجة.',
      'اختر العميل من القائمة أو أنشئ عميلاً جديداً، وحدد نسبة الخصم إن وجدت.',
      'اختر طريقة الدفع: «كاش» للدفع الكامل، أو «آجل / دفع جزئي» وأدخل المبلغ المدفوع ليُضاف المتبقي تلقائياً لمديونية العميل.',
      'اضغط «إتمام البيع» لحفظ الفاتورة وإمكانية طباعتها مباشرة.',
    ],
    stepsEn: [
      'Open Sales (POS) or click New Sale in the top header.',
      'Search products by name or SKU, click to add to the cart, and adjust quantities or discounts.',
      'Select an existing customer or create one directly.',
      'Choose Cash for full payment, or Credit / Partial and enter the paid amount so the remainder is automatically added to the customer balance.',
      'Click Complete Sale to save the invoice and print a receipt.',
    ],
    tipAr: 'عند البيع الآجل أو الجزئي لا تحتاج لتعديل رصيد العميل يدوياً؛ النظام يضيف المبلغ المتبقي تلقائياً.',
    tipEn: 'For credit or partial sales, customer balances update automatically—no manual adjustment needed.',
    keywords: 'sales pos cart invoice cash credit partial discount بيع فاتورة كاش آجل جزئي سلة خصم',
    screenshot: {
      src: '/guide/pos-sales.jpg',
      captionAr: 'شاشة نقطة البيع (POS) وإضافة الأصناف للسلة',
      captionEn: 'Point of Sale (POS) cart and checkout screen',
    },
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
      'لعمل مرتجع: افتح شاشة «المرتجعات»، اختر الفاتورة، وحدد الكمية المرتجعة من كل صنف.',
      'اختر حالة المرتجع: «سليم / NEW» ليُعاد تلقائياً للمخزون القابل للبيع، أو «تالف / DEFECTIVE» لتسجيله دون إضافته للمخزون السليم.',
      'أكّد المرتجع ليتم تحديث الفاتورة وحساب الأرباح ورصيد العميل.',
    ],
    stepsEn: [
      'Open Invoices and search by invoice code, customer name, or date.',
      'Open any invoice to inspect line items or reprint.',
      'To process a return, go to Refunds, pick the invoice, and choose returned item quantities.',
      'Mark each returned item as NEW (restocks automatically) or DEFECTIVE (tracked separately without restocking sellable inventory).',
      'Confirm the refund to update profits and customer balances.',
    ],
    keywords: 'invoices refunds return defective print فاتورة فواتير مرتجع طباعة تالف سليم',
    screenshot: {
      src: '/guide/invoices.jpg',
      captionAr: 'شاشة الفواتير والبحث والطباعة',
      captionEn: 'Invoices archive with search and printing',
    },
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
    screenshot: {
      src: '/guide/record-payment.jpg',
      captionAr: 'نافذة «تسجيل دفعة» مع حساب المديونية المتبقية تلقائياً (1,000 ← 800)',
      captionEn: 'Record Payment modal with live remaining balance calculation (1,000 -> 800)',
    },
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
    screenshot: {
      src: '/guide/customer-profile.jpg',
      captionAr: 'ملف العميل وسجل الدفعات المسددة وكشف الحساب',
      captionEn: 'Customer profile with Debt Payments History and printable statement',
    },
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
      'من «الموردون» اضغط «استلام بضاعة من مورد»، أو افتح كشف المورد واضغط «استلام بضاعة جديدة». اختر المورد لو النموذج طلبه.',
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
    href: '/suppliers/incoming',
  },
  {
    id: 'supplier-payables-and-payment',
    category: 'suppliers',
    questionAr: 'إزاي أعرف عليّ كام للموردين وأسجّل دفعة لاحقة؟',
    questionEn: 'How do I review supplier payables and record a later payment?',
    summaryAr: 'شاشة المستحقات تجمع الأرصدة المفتوحة. كل دفعة تظهر كحركة مستقلة في كشف المورد.',
    summaryEn: 'Payables totals the open balances. Each later payment appears as a separate statement entry.',
    stepsAr: [
      'افتح «مستحقات الموردين» لمراجعة الإجمالي. اضغط على اسم المورد لفتح كشف حسابه.',
      'اضغط «سداد دفعة للمورد»، واكتب مبلغ الدفعة أو فعّل سداد كامل الرصيد. اختَر طريقة السداد، وأضف تاريخاً أو ملاحظة لو محتاج.',
      'راجع المتبقي قبل التأكيد. لو كنت بتسدّد الرصيد كله واتغيّر من جهاز تاني، راجع المبلغ المحدّث، وحدد «سداد كل اللي عليّ للمورد بالكامل» مرة تانية واضغط «تأكيد السداد».',
      'مثال: بضاعة بـ١٬٠٠٠ جنيه، دفعت وقتها ٥٠٠، وبعدها دفعت ١٠٠. المتبقي في كشف الحساب ٤٠٠ جنيه.',
    ],
    stepsEn: [
      'Open Supplier Payables to see the total. Select a supplier to open their statement.',
      'Choose Pay Supplier, enter the payment or select the full remaining balance, and choose a payment method. A date and note are optional.',
      'Review the remainder before confirming. If you are paying the full balance and it changes on another device, review the updated amount, select “Pay entire remaining balance” again, and choose “Confirm Payment”.',
      'For example, a 1,000 EGP receipt with 500 paid initially and 100 paid later leaves 400 EGP outstanding.',
    ],
    keywords: 'supplier payables balance payment account reconcile 1000 500 100 400 مستحقات الموردين سداد دفعة كشف حساب',
    href: '/suppliers/payables',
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
      '«وارد المخزون»: سجّل كميات داخلة للمخزن. لو العملية تخص حساب مورد، سجّلها من «توريدات الموردين» واربطها بالمخزون من نفس النموذج.',
      '«حركات المخزون»: راجع السجل الزمني لكل زيادة أو خصم أو بيع أو مرتجع على أي صنف.',
      '«الجرد»: أدخل الكميات الفعلية الموجودة في المخزن ليحسب النظام الفروقات ويصحح الأرصدة بدقة.',
    ],
    stepsEn: [
      'Products: create items with category, SKU, cost, and selling price, and monitor live stock.',
      'Pricing: update selling prices and margins quickly from one dedicated table.',
      'Stock Receipts: add quantities to a warehouse. For a supplier account, use Supplier Receipts and link the stock from that form.',
      'Movements: audit every stock-in, sale deduction, transfer, or refund chronologically.',
      'Stocktake: enter physical shelf counts to spot discrepancies and reconcile inventory.',
    ],
    keywords: 'products inventory pricing incoming movements stocktake sku منتجات مخزون تسعير وارد حركات جرد',
    screenshot: {
      src: '/guide/inventory.jpg',
      captionAr: 'شاشة المنتجات والمخزون والتسعير',
      captionEn: 'Products, stock levels, and inventory management',
    },
  },
  {
    id: 'reports-profits-users-logs',
    category: 'reports-admin',
    questionAr: 'كيف أتابع الأرباح والمصروفات وأصدّر تقارير PDF/CSV وأدير صلاحيات الموظفين؟',
    questionEn: 'How do I track Profits & Expenses, export PDF/CSV reports, and manage Users & Logs?',
    summaryAr:
      'تابع الأرباح الصافية بعد المصروفات، حمّل تقارير المخزون والمبيعات بضغطة واحدة، وتحكم بصلاحيات كل مستخدم مع سجل نشاطات كامل.',
    summaryEn:
      'Track net profits after expenses, export PDF/CSV reports in one click, and enforce role-based access with full audit trails.',
    stepsAr: [
      'افتح «الأرباح» و«التحليلات» و«مبيعات الموظفين» لمتابعة الأداء اليومي والشهري، وأضف المصروفات التشغيلية من شاشة «المصروفات».',
      'من قائمة «التقارير» في الأعلى يمكنك تحميل «تقرير المخزون الكامل (PDF)» أو «مبيعات اليوم / الشهر (CSV)» للفتح في Excel.',
      'من شاشة «المستخدمين» (للمديرين) أنشئ حسابات للموظفين وحدد صلاحية كل دور (ROOT / ADMIN / STAFF / READ_ONLY).',
      'من شاشة «سجل النشاطات» راجع كل عملية تمت في النظام بما فيها المبيعات وتعديلات المخزون ودفعات العملاء (CUSTOMER_PAYMENT).',
    ],
    stepsEn: [
      'Use Profits, Analytics, Staff Sales, and Expenses to monitor revenue, margins, and operating costs.',
      'Open the top Reports menu to export Inventory Valuation (PDF) or Daily/Monthly Sales (CSV for Excel).',
      'In Users (admin access), manage team accounts and roles (ROOT, ADMIN, STAFF, READ_ONLY).',
      'In Activity Logs, inspect every audited action including sales, stock updates, and customer payments (CUSTOMER_PAYMENT).',
    ],
    keywords: 'profits expenses analytics staff users logs pdf csv export ارباح مصروفات تحليلات مستخدمين صلاحيات سجل نشاطات تصدير',
    screenshot: {
      src: '/guide/reports-logs.jpg',
      captionAr: 'التقارير وسجل النشاطات وصلاحيات المستخدمين',
      captionEn: 'Reports, exports, and system activity audit logs',
    },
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
      'فلتر القائمة حسب الفترة والفئة. لطباعة تقرير المرتبات أو حفظه كملف، اضغط «ملف رواتب PDF» ثم اختَر من نافذة الطباعة.',
    ],
    stepsEn: [
      'Open Expenses from Sales & Finance, then choose New Expense.',
      'Enter the description and amount, select the staff member and category, set the date, and save.',
      'Filter the list by period and category. Use Salary PDF to open the print dialog, then print or save the report as a PDF.',
    ],
    keywords: 'add expenses salary report payment spent مرتب رواتب مصروف مصروفات إضافة',
    href: '/expenses',
  },
  {
    id: 'android-apk-and-auto-update',
    category: 'android-app',
    questionAr: 'كيف أثبّت تطبيق الأندرويد وأستخدم التحديث التلقائي من داخل التطبيق؟',
    questionEn: 'How do I install the Android APK and use built-in in-app Auto-Updates?',
    summaryAr:
      'حمّل التطبيق من الموقع وثبّته مرة واحدة، وبعدها سيخبرك التطبيق تلقائياً بأي إصدار جديد ويحمّله ويثبّته من داخله.',
    summaryEn:
      'Download the APK once from the website; afterwards, the app automatically checks for new releases and installs updates directly inside the app.',
    stepsAr: [
      'للتثبيت لأول مرة: افتح الموقع من هاتف الأندرويد واضغط زر «تحميل Android APK» من القائمة الجانبية أو صفحة الدخول ثم ثبّت الملف.',
      'عند صدور إصدار جديد ستظهر لك نافذة «تحديث جديد متاح» تلقائياً داخل التطبيق مع تفاصيل التحديث.',
      'يمكنك أيضاً الفحص اليدوي في أي وقت من زر «التحقق من التحديثات» أسفل القائمة الجانبية.',
      'اضغط «تحديث الآن»؛ إذا طلب أندرويد السماح بتثبيت التطبيقات من هذا المصدر ففعّل الإذن مرة واحدة ثم عُد واضغط «تحديث الآن».',
      'سيقوم التطبيق بتحميل التحديث والتحقق من سلامته وفتح شاشة التثبيت مباشرة دون فقدان بياناتك أو تسجيل خروجك.',
    ],
    stepsEn: [
      'First-time install: open the website on Android, tap Download Android APK from the sidebar or login screen, and install.',
      'Whenever a new release is published, an Update Available dialog appears automatically inside the app with release notes.',
      'You can also check manually anytime via Check for Updates in the sidebar footer.',
      'Tap Update Now; if Android prompts for "Install unknown apps" permission, grant it once and return to complete installation.',
      'The app downloads, verifies SHA-256 integrity, and launches the Android installer seamlessly without wiping your session.',
    ],
    tipAr: 'التطبيق مزوّد بمساحة علوية آمنة تمنع تداخل الساعة وأيقونات الشبكة مع زر القائمة على كل أجهزة أندرويد.',
    tipEn: 'The app includes a clean top safe-area inset so status-bar icons never overlap the menu button.',
    keywords: 'android apk update auto-update install mobile تطبيق اندرويد تحديث تلقائي تثبيت موبايل',
    screenshot: {
      src: '/guide/android-mobile.jpg',
      captionAr: 'واجهة الموبايل وتطبيق الأندرويد مع الشريط السفلي السهل',
      captionEn: 'Android mobile layout with full-cell bottom navigation bar',
    },
  },
];

export function filterGuideItems(
  items: GuideFaqItem[],
  category: GuideCategoryId,
  query: string,
): GuideFaqItem[] {
  const normalizedQuery = query.trim().toLowerCase();
  return items.filter((item) => {
    if (category !== 'all' && item.category !== category) {
      return false;
    }
    if (!normalizedQuery) return true;
    const haystack = [
      item.questionAr,
      item.questionEn,
      item.summaryAr,
      item.summaryEn,
      ...item.stepsAr,
      ...item.stepsEn,
      item.tipAr ?? '',
      item.tipEn ?? '',
      item.keywords,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}
