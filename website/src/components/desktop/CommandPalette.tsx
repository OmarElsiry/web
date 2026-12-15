'use client';

import { Modal } from '@/components/ui/Modal';
import React, { useEffect, useMemo, useRef, useState, useDeferredValue, memo } from 'react';
import {
  Search,
  X,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  ArrowLeft,
  Sun,
  Moon,
  Globe,
  Smartphone,
  FileDown,
  FileSpreadsheet,
  FileText,
  CornerDownLeft,
  HelpCircle,
} from 'lucide-react';
import clsx from 'clsx';
import { downloadFileFromApi } from '@/components/ui/PrintExport';
import { filterGuideItems, GUIDE_CATEGORIES, GUIDE_FAQ_ITEMS } from '@/lib/guide-content';

export interface CommandPaletteItem {
  id: string;
  label: string;
  subtitle?: string;
  context?: string;
  group: string;
  icon: React.ElementType;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  locale: string;
  showInventory: boolean;
  navItems: Array<{
    to: string;
    label: string;
    group: string;
    icon: React.ElementType;
  }>;
  onNavigate: (to: string) => void;
  onToggleTheme: () => void;
  theme: 'light' | 'dark';
  onToggleLocale: () => void;
  onSwitchToMobile?: () => void;
}

const PAGE_SEARCH_TERMS: Record<string, string> = {
  '/suppliers/payables':
    'pay supplier pay a supplier supplier payment record payment vendor payment supplier debt دفع للمورد ادفع للمورد أدفع للمورد سداد المورد سداد للمورد تسجيل دفعة للمورد مديونية المورد',
  '/suppliers/incoming':
    'receive from supplier supplier receipt supplier delivery استلام بضاعة من مورد تسجيل توريد فاتورة مورد',
  '/customers': 'customer balance customer payment collect payment رصيد العميل تحصيل من العميل دفعة من عميل',
  '/stocktake': 'stock count stocktaking inventory count جرد المخزن جرد المخزون عد المخزون',
};

function buildPreferenceItems(params: {
  isAr: boolean;
  theme: 'light' | 'dark';
  prefsGroup: string;
  onClose: () => void;
  onNavigate: (to: string) => void;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
  onSwitchToMobile?: () => void;
}): CommandPaletteItem[] {
  const { isAr, theme, prefsGroup, onClose, onNavigate, onToggleTheme, onToggleLocale, onSwitchToMobile } = params;
  const lightLabel = isAr ? 'التبديل إلى الوضع الفاتح' : 'Switch to Light Theme';
  const darkLabel = isAr ? 'التبديل إلى الوضع الليلي' : 'Switch to Dark Theme';

  const preferences: CommandPaletteItem[] = [
    {
      id: 'pref:theme',
      label: theme === 'dark' ? lightLabel : darkLabel,
      group: prefsGroup,
      icon: theme === 'dark' ? Sun : Moon,
      keywords: 'theme dark light مظهر ليلي فاتح',
      onSelect: () => {
        onToggleTheme();
        onClose();
      },
    },
    {
      id: 'pref:locale',
      label: isAr ? 'تبديل اللغة إلى الإنجليزية (English)' : 'Switch Language to Arabic (العربية)',
      group: prefsGroup,
      icon: Globe,
      keywords: 'language arabic english لغة عربي انجليزي',
      onSelect: () => {
        onClose();
        onToggleLocale();
      },
    },
    {
      id: 'pref:guide',
      label: isAr ? 'دليل الاستخدام والأسئلة الشائعة' : 'System Guide & FAQ',
      subtitle: '/guide',
      group: prefsGroup,
      icon: HelpCircle,
      keywords: 'help faq guide manual tutorial how to دليل شرح اسئلة مساعدة',
      onSelect: () => {
        onClose();
        onNavigate('/guide');
      },
    },
  ];

  if (onSwitchToMobile) {
    preferences.push({
      id: 'pref:android',
      label: isAr ? 'فتح واجهة تطبيق الأندرويد' : 'Open Android App Interface',
      group: prefsGroup,
      icon: Smartphone,
      keywords: 'mobile android app موبايل اندرويد تطبيق',
      onSelect: () => {
        onClose();
        onSwitchToMobile();
      },
    });
  }

  return preferences;
}

function buildCommandItems(params: {
  navItems: CommandPaletteProps['navItems'];
  showInventory: boolean;
  isAr: boolean;
  theme: 'light' | 'dark';
  onClose: () => void;
  onNavigate: (to: string) => void;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
  onSwitchToMobile?: () => void;
}): CommandPaletteItem[] {
  const { navItems, isAr, theme, onClose, onNavigate, onToggleTheme, onToggleLocale, onSwitchToMobile } = params;
  const pagesGroup = isAr ? 'التنقل السريع' : 'Pages';
  const reportsGroup = isAr ? 'التقارير والتصدير' : 'Reports & Exports';
  const prefsGroup = isAr ? 'الإعدادات السريعة' : 'Quick Preferences';

  const pages: CommandPaletteItem[] = navItems.map((item) => ({
    id: `nav:${item.to}`,
    label: item.label,
    subtitle: item.to,
    group: pagesGroup,
    icon: item.icon,
    keywords: `${item.label} ${item.to} ${item.group} ${PAGE_SEARCH_TERMS[item.to] ?? ''}`,
    onSelect: () => {
      onClose();
      onNavigate(item.to);
    },
  }));

  const reports: CommandPaletteItem[] = [
    {
      id: 'report:inventory-pdf',
      label: isAr ? 'تحميل تقرير المخزون الكامل (PDF)' : 'Download Inventory Stock PDF',
      subtitle: '/api/reports/inventory/pdf',
      group: reportsGroup,
      icon: FileDown,
      keywords: 'pdf stock inventory report جرد مخزون تقرير',
      onSelect: () => {
        onClose();
        void downloadFileFromApi('/api/reports/inventory/pdf', 'inventory-valuation.pdf');
      },
    },
    {
      id: 'report:debts',
      label: isAr ? 'فتح كشف المديونيات للطباعة' : 'Open Printable Debts Ledger',
      subtitle: '/reports/debts',
      group: reportsGroup,
      icon: FileText,
      keywords: 'debts ledger customers مديونيات عملاء كشف',
      onSelect: () => {
        onClose();
        onNavigate('/reports/debts');
      },
    },
    {
      id: 'report:daily-csv',
      label: isAr ? 'تصدير مبيعات اليوم (CSV)' : 'Export Daily Sales CSV',
      subtitle: '/api/exports?type=daily',
      group: reportsGroup,
      icon: FileSpreadsheet,
      keywords: 'csv excel daily sales مبيعات اليوم تصدير',
      onSelect: () => {
        onClose();
        void downloadFileFromApi('/api/exports?type=daily', 'sales_export_daily.csv');
      },
    },
    {
      id: 'report:monthly-csv',
      label: isAr ? 'تصدير المبيعات الشهرية (CSV)' : 'Export Monthly Sales CSV',
      subtitle: '/api/exports?type=monthly',
      group: reportsGroup,
      icon: FileSpreadsheet,
      keywords: 'csv excel monthly sales مبيعات الشهر تصدير',
      onSelect: () => {
        onClose();
        void downloadFileFromApi('/api/exports?type=monthly', 'sales_export_monthly.csv');
      },
    },
  ];

  const preferences = buildPreferenceItems({
    isAr,
    theme,
    prefsGroup,
    onClose,
    onNavigate,
    onToggleTheme,
    onToggleLocale,
    onSwitchToMobile,
  });

  return [
    ...pages,
    ...reports.filter(({ id }) => params.showInventory || id !== 'report:inventory-pdf'),
    ...preferences,
  ];
}

function searchCommands(
  allItems: CommandPaletteItem[],
  query: string,
  isAr: boolean,
  onClose: CommandPaletteProps['onClose'],
  onNavigate: CommandPaletteProps['onNavigate'],
): CommandPaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return allItems;
  const matches = allItems.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      (item.keywords && item.keywords.toLowerCase().includes(q)) ||
      (item.subtitle && item.subtitle.toLowerCase().includes(q)),
  );
  const helpGroup = isAr ? 'دليل الاستخدام' : 'Help';
  const helpTopics = filterGuideItems(GUIDE_FAQ_ITEMS, 'all', q).map((topic): CommandPaletteItem => {
    const category = GUIDE_CATEGORIES.find(({ id }) => id === topic.category);
    const categoryLabel = isAr ? category?.labelAr : category?.labelEn;

    return {
      id: `help:${topic.id}`,
      label: isAr ? topic.questionAr : topic.questionEn,
      context: categoryLabel ? `${helpGroup} › ${categoryLabel}` : helpGroup,
      group: helpGroup,
      icon: HelpCircle,
      onSelect: () => {
        onClose();
        onNavigate(`/guide?topic=${topic.id}`);
      },
    };
  });
  return [...matches, ...helpTopics];
}

export const CommandPalette = memo(function CommandPalette({
  open,
  onClose,
  locale,
  navItems,
  showInventory,
  onNavigate,
  onToggleTheme,
  theme,
  onToggleLocale,
  onSwitchToMobile,
}: CommandPaletteProps) {
  const isAr = locale === 'ar';
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [open]);

  const allItems = useMemo<CommandPaletteItem[]>(
    () =>
      buildCommandItems({
        navItems,
        showInventory,
        isAr,
        theme,
        onClose,
        onNavigate,
        onToggleTheme,
        onToggleLocale,
        onSwitchToMobile,
      }),
    [navItems, showInventory, isAr, theme, onClose, onNavigate, onToggleTheme, onToggleLocale, onSwitchToMobile],
  );

  const filtered = useMemo(
    () => searchCommands(allItems, deferredQuery, isAr, onClose, onNavigate),
    [allItems, deferredQuery, isAr, onClose, onNavigate],
  );

  const clampedIdx = Math.max(0, Math.min(activeIdx, filtered.length - 1));

  useEffect(() => {
    if (open) selectionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, clampedIdx, deferredQuery]);

  const activeResultId = filtered.length ? `quick-result-${clampedIdx}` : undefined;

  function moveSelection(step: number) {
    if (!filtered.length) return;
    setActiveIdx((index) => (Math.min(index, filtered.length - 1) + step + filtered.length) % filtered.length);
    inputRef.current?.focus({ preventScroll: true });
  }

  function handleSearchKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey)
      return;
    if (!filtered.length) return;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        moveSelection(step);
        break;
      }
      case 'Enter':
        event.preventDefault();
        if (!event.repeat && query === deferredQuery) filtered[clampedIdx].onSelect();
        break;
    }
  }

  if (!open) return null;

  const ActionArrow = isAr ? ArrowLeft : ArrowRight;

  function handleEStopPropagation(e: React.MouseEvent<HTMLDivElement, MouseEvent>) {
    return e.stopPropagation();
  }
  function handleSetQuery(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    setQuery(e.target.value);
    setActiveIdx(0);
  }
  function handleMoveSelection() {
    return moveSelection(-1);
  }
  function handleMoveSelection2() {
    return moveSelection(1);
  }
  function openSelectedResult() {
    return filtered[clampedIdx]?.onSelect();
  }
  return (
    <Modal
      onDismiss={onClose}
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 zone-fade-in"
      onClick={onClose}
      aria-label={isAr ? 'البحث السريع في النظام' : 'Quick Command Search'}
    >
      <div
        className="flex w-full max-w-xl max-h-[90dvh] flex-col rounded-2xl bg-card border border-border shadow-lg overflow-hidden"
        onClick={handleEStopPropagation}
        dir={isAr ? 'rtl' : 'ltr'}
      >
        <div className="flex items-center gap-3 shrink-0 px-4 py-3.5 border-b border-border">
          <Search size={18} className="text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            onKeyDown={handleSearchKey}
            role="combobox"
            aria-autocomplete="list"
            aria-controls="quick-search-results"
            aria-expanded="true"
            aria-activedescendant={activeResultId}
            type="text"
            value={query}
            aria-label={
              isAr ? 'ابحث عن شاشة أو إجراء أو موضوع مساعدة' : 'Search screens, actions, and help topics'
            }
            onChange={handleSetQuery}
            placeholder={
              isAr ? 'ابحث عن شاشة أو إجراء أو موضوع مساعدة…' : 'Search screens, actions, and help topics…'
            }
            className="min-w-0 flex-1 rounded-lg bg-transparent py-2 text-base text-foreground placeholder:text-muted-foreground outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="size-[44px] shrink-0 rounded-lg hover:bg-secondary flex items-center justify-center text-muted-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div
          id="quick-search-results"
          role="listbox"
          aria-label={isAr ? 'النتائج' : 'Results'}
          className="min-h-0 max-h-[min(62dvh,462px)] overflow-y-auto overscroll-y-contain p-2 space-y-1 [scrollbar-gutter:stable]"
        >
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              {isAr ? 'لا توجد نتائج مطابقة.' : 'No matching results.'}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === clampedIdx;
              const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
              function handleButtonPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
                if (event.pointerType === 'mouse' && !isSelected) setActiveIdx(idx);
              }
              return (
                <React.Fragment key={item.id}>
                  {item.group !== prevGroup && (
                    <div
                      role="presentation"
                      className="flex min-h-7 items-center px-3 text-sm font-semibold text-muted-foreground"
                    >
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    id={`quick-result-${idx}`}
                    ref={isSelected ? selectionRef : undefined}
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={-1}
                    onPointerMove={handleButtonPointerMove}
                    onClick={item.onSelect}
                    className={clsx(
                      'min-h-12 w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-start transition-colors',
                      isSelected ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-secondary',
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={clsx(
                          'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                          isSelected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground',
                        )}
                      >
                        <Icon size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold wrap-anywhere">{item.label}</p>
                        {item.context && (
                          <p className="mt-0.5 wrap-anywhere text-xs text-muted-foreground">{item.context}</p>
                        )}
                      </div>
                    </div>
                    <ActionArrow
                      size={15}
                      className={clsx(
                        'shrink-0 transition-opacity',
                        isSelected ? 'opacity-100 text-primary' : 'opacity-0',
                      )}
                    />
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-border bg-secondary/40 px-3 py-2 text-sm">
          <button
            type="button"
            aria-label={isAr ? 'النتيجة السابقة' : 'Previous result'}
            aria-controls="quick-search-results"
            disabled={filtered.length < 2}
            onClick={handleMoveSelection}
            className="grid size-[44px] place-items-center rounded-xl border border-border bg-card hover:bg-secondary disabled:opacity-50"
          >
            <ArrowUp size={18} aria-hidden />
          </button>
          <span className="font-semibold tabular-nums" dir="ltr" aria-live="polite">
            {Math.min(clampedIdx + 1, filtered.length)} / {filtered.length}
          </span>
          <button
            type="button"
            aria-label={isAr ? 'النتيجة التالية' : 'Next result'}
            aria-controls="quick-search-results"
            disabled={filtered.length < 2}
            onClick={handleMoveSelection2}
            className="grid size-[44px] place-items-center rounded-xl border border-border bg-card hover:bg-secondary disabled:opacity-50"
          >
            <ArrowDown size={18} aria-hidden />
          </button>
          <button
            type="button"
            disabled={!filtered.length || query !== deferredQuery}
            onClick={openSelectedResult}
            className="ms-auto inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {isAr ? 'فتح' : 'Open'}
            <CornerDownLeft size={16} aria-hidden />
          </button>
        </div>
      </div>
    </Modal>
  );
});
