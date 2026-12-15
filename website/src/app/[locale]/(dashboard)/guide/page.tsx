'use client';

import Image from 'next/image';
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import {
  BookOpen,
  ChevronDown,
  Search,
  X,
  ZoomIn,
  ZoomOut,
  Lightbulb,
  CheckCircle2,
  ChevronsUpDown,
} from 'lucide-react';
import clsx from 'clsx';
import {
  GUIDE_CATEGORIES,
  GUIDE_FAQ_ITEMS,
  filterGuideItems,
  type GuideCategoryId,
  type GuideCategoryMeta,
  type GuideFaqItem,
  type GuideScreenshot,
} from '@/lib/guide-content';
import { Link, usePathname } from '@/i18n/routing';

function GuideScreenshotThumb({
  screenshot,
  isAr,
  onZoom,
}: {
  screenshot: GuideScreenshot;
  isAr: boolean;
  onZoom: (shot: GuideScreenshot) => void;
}) {
  const [failed, setFailed] = useState(false);
  const caption = isAr ? screenshot.captionAr : screenshot.captionEn;

  if (failed) return null;

  function handleOnZoom() {
    return onZoom(screenshot);
  }
  function handleSetFailed() {
    return setFailed(true);
  }
  return (
    <figure className="mt-3 max-w-3xl">
      <button
        type="button"
        onClick={handleOnZoom}
        aria-label={isAr ? `تكبير الصورة: ${caption}` : `Zoom screenshot: ${caption}`}
        className="group relative block w-full overflow-hidden rounded-xl border border-border bg-secondary/30 text-start transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Image
          unoptimized
          width={0}
          height={0}
          src={isAr ? (screenshot.srcAr ?? screenshot.src) : screenshot.src}
          alt={caption}
          loading="lazy"
          decoding="async"
          onError={handleSetFailed}
          className="block h-auto w-full"
        />
        <span className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-foreground px-4 py-2 text-sm font-semibold text-white backdrop-blur-xs">
          <ZoomIn size={18} />
          <span>{isAr ? 'تكبير' : 'Zoom'}</span>
        </span>
      </button>
      <figcaption className="mt-1.5 text-[11px] text-muted-foreground font-medium">{caption}</figcaption>
    </figure>
  );
}

function GuideAccordionCard({
  item,
  isAr,
  isOpen,
  onToggle,
  onZoom,
}: {
  item: GuideFaqItem;
  isAr: boolean;
  isOpen: boolean;
  onToggle: (id: string) => void;
  onZoom: (shot: GuideScreenshot) => void;
}) {
  const question = isAr ? item.questionAr : item.questionEn;
  const summary = isAr ? item.summaryAr : item.summaryEn;
  const steps = isAr ? item.stepsAr : item.stepsEn;
  const tip = isAr ? item.tipAr : item.tipEn;

  function handleOnToggle() {
    return onToggle(item.id);
  }
  return (
    <article
      id={item.id}
      data-testid={`guide-item-${item.id}`}
      className={clsx(
        'scroll-mt-24 rounded-2xl border bg-card transition-colors overflow-hidden',
        isOpen ? 'border-primary/40 shadow-xs' : 'border-border hover:border-primary/25',
      )}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={`guide-steps-${item.id}`}
        onClick={handleOnToggle}
        className="w-full px-4 sm:px-5 py-3.5 sm:py-4 flex items-start justify-between gap-3 text-start cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
      >
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm sm:text-[15px] font-bold text-foreground leading-snug">{question}</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">{summary}</p>
        </div>
        <span
          className={clsx(
            'mt-0.5 h-7 w-7 rounded-lg bg-secondary/70 text-muted-foreground flex items-center justify-center shrink-0 transition-transform duration-150',
            isOpen && 'rotate-180 bg-primary/12 text-primary',
          )}
        >
          <ChevronDown size={16} />
        </span>
      </button>

      <div
        id={`guide-steps-${item.id}`}
        hidden={!isOpen}
        className="px-4 sm:px-5 pb-5 pt-1 border-t border-border/70 space-y-3.5 bg-background/40"
      >
        {item.href && (
          <Link
            href={item.href}
            className="inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline"
          >
            {isAr ? (item.linkAr ?? 'افتح الشاشة') : (item.linkEn ?? 'Open this screen')}
          </Link>
        )}

        <ol className="space-y-2 pt-2">
          {steps.map((step, idx) => (
            <li
              key={step}
              className="flex items-start gap-2.5 text-xs sm:text-sm text-foreground/90 leading-relaxed"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 rounded-md bg-primary/12 text-primary font-extrabold text-[11px] flex items-center justify-center shrink-0 m3-num"
              >
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p>{step}</p>
                {isOpen &&
                  item.screenshots
                    ?.filter((shot) => shot.step === idx + 1)
                    .map((shot) => (
                      <GuideScreenshotThumb key={shot.src} screenshot={shot} isAr={isAr} onZoom={onZoom} />
                    ))}
              </div>
            </li>
          ))}
        </ol>

        {tip && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-foreground">
            <Lightbulb size={15} className="text-amber-800 dark:text-amber-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{tip}</span>
          </div>
        )}

        {isOpen &&
          item.screenshots
            ?.filter((shot) => shot.step === undefined)
            .map((shot) => <GuideScreenshotThumb key={shot.src} screenshot={shot} isAr={isAr} onZoom={onZoom} />)}
      </div>
    </article>
  );
}

function LightboxModal({
  screenshot,
  isAr,
  onClose,
}: {
  screenshot: GuideScreenshot;
  isAr: boolean;
  onClose: () => void;
}) {
  const caption = isAr ? screenshot.captionAr : screenshot.captionEn;

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function handleDialogClick(event: React.MouseEvent<HTMLDialogElement, MouseEvent>) {
    if (event.target === event.currentTarget) event.currentTarget.close();
  }
  function handleSetZoom() {
    return setZoom((value) => Math.max(100, value - 50));
  }
  function handleSetZoom2() {
    return setZoom((value) => Math.min(300, value + 50));
  }
  function closePreview() {
    return dialogRef.current?.close();
  }
  function getStyle() {
    return { width: `${zoom}%` };
  }
  return (
    <dialog
      ref={dialogRef}
      aria-label={caption}
      data-testid="guide-lightbox"
      onClose={onClose}
      onClick={handleDialogClick}
      className="m-auto max-h-[94dvh] w-[calc(100%-1.5rem)] max-w-[1160px] overflow-hidden rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/80"
    >
      <div className="flex max-h-[93dvh] flex-col">
        <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2 border-b border-border">
          <div className="me-auto min-w-0">
            <p className="text-base font-semibold text-foreground">{caption}</p>
            <p className="text-sm text-muted-foreground">
              {isAr ? 'كبّر الصورة ثم مرّر لعرض التفاصيل' : 'Zoom in, then scroll to explore the details'}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={zoom === 100}
              onClick={handleSetZoom}
              aria-label={isAr ? 'تصغير' : 'Zoom out'}
              className="grid size-[44px] place-items-center rounded-xl bg-secondary disabled:opacity-50"
            >
              <ZoomOut size={18} />
            </button>
            <output dir="ltr" className="min-w-14 text-center text-sm font-semibold tabular-nums">
              {zoom}%
            </output>
            <button
              type="button"
              disabled={zoom === 300}
              onClick={handleSetZoom2}
              aria-label={isAr ? 'تكبير' : 'Zoom in'}
              className="grid size-[44px] place-items-center rounded-xl bg-secondary disabled:opacity-50"
            >
              <ZoomIn size={18} />
            </button>
          </div>
          <button
            type="button"
            onClick={closePreview}
            aria-label={isAr ? 'إغلاق الصورة' : 'Close image'}
            className="h-11 w-11 rounded-lg hover:bg-secondary flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
          >
            <X size={18} />
          </button>
        </div>
        <div
          tabIndex={0}
          role="region"
          aria-label={caption}
          className="min-h-0 overflow-auto overscroll-contain bg-secondary p-2 sm:p-3 focus-visible:outline-primary"
        >
          <Image
            unoptimized
            width={0}
            height={0}
            src={isAr ? (screenshot.srcAr ?? screenshot.src) : screenshot.src}
            alt={caption}
            style={getStyle()}
            className={clsx(
              'block max-w-none rounded-lg object-contain',
              zoom === 100 && 'max-h-[min(76dvh,calc(93dvh-11rem))] sm:max-h-[min(78dvh,calc(93dvh-6rem))]',
            )}
          />
        </div>
      </div>
    </dialog>
  );
}

function GuideHeaderControls({
  isAr,
  query,
  category,
  allExpanded,
  onQueryChange,
  onClearQuery,
  onCategoryChange,
  onToggleAll,
}: {
  isAr: boolean;
  query: string;
  category: GuideCategoryId;
  allExpanded: boolean;
  onQueryChange: (val: string) => void;
  onClearQuery: () => void;
  onCategoryChange: (cat: GuideCategoryId) => void;
  onToggleAll: () => void;
}) {
  let expandAllLabel = isAr ? 'فتح الكل' : 'Expand All';
  if (allExpanded) {
    expandAllLabel = isAr ? 'طي الكل' : 'Collapse All';
  }

  function handleOnQueryChange(e: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return onQueryChange(e.target.value);
  }
  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <BookOpen size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold text-foreground leading-tight">
              {isAr ? 'دليل استخدام النظام والأسئلة الشائعة' : 'System User Guide & FAQ'}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
              {isAr
                ? 'خطوات استخدام المبيعات والفواتير والعملاء والوارد والموردين والمخزون والتقارير.'
                : 'Step-by-step help for sales, invoices, customers, suppliers, inventory, and reports.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleAll}
          className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-semibold text-foreground inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <ChevronsUpDown size={14} />
          <span>{expandAllLabel}</span>
        </button>
      </div>

      <div className="relative">
        <Search
          size={15}
          className="absolute top-1/2 -translate-y-1/2 start-3.5 text-muted-foreground pointer-events-none"
        />
        <input
          type="text"
          role="searchbox"
          value={query}
          onChange={handleOnQueryChange}
          placeholder={
            isAr
              ? 'ابحث في الأسئلة... مثال: تسجيل دفعة، فاتورة، مرتجع، جرد، تحديث'
              : 'Search questions... e.g. record payment, invoice, refund, stocktake, update'
          }
          aria-label={isAr ? 'البحث في دليل الاستخدام' : 'Search user guide'}
          className="w-full h-10 ps-10 pe-9 rounded-xl bg-background border border-border text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={onClearQuery}
            aria-label={isAr ? 'مسح البحث' : 'Clear search'}
            className="absolute top-1/2 -translate-y-1/2 end-2.5 h-6 w-6 rounded-md hover:bg-secondary flex items-center justify-center text-muted-foreground"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div
        role="group"
        aria-label={isAr ? 'أقسام دليل الاستخدام' : 'Guide categories'}
        className="flex flex-wrap gap-1.5"
      >
        {GUIDE_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          function handleOnCategoryChange() {
            return onCategoryChange(cat.id);
          }
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={active}
              onClick={handleOnCategoryChange}
              className={clsx(
                'h-8 px-3 rounded-lg text-xs font-bold transition-colors border',
                active
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-secondary',
              )}
            >
              {isAr ? cat.labelAr : cat.labelEn}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function GuideTopicGroup({
  category,
  items,
  isAr,
  expanded,
  openIds,
  onToggleGroup,
  onToggleItem,
  onZoom,
}: {
  category: GuideCategoryMeta;
  items: GuideFaqItem[];
  isAr: boolean;
  expanded: boolean;
  openIds: Set<string>;
  onToggleGroup: (id: GuideCategoryId) => void;
  onToggleItem: (id: string) => void;
  onZoom: (shot: GuideScreenshot) => void;
}) {
  const panelId = `guide-group-${category.id}`;

  function handleOnToggleGroup() {
    return onToggleGroup(category.id);
  }
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card/60 p-3 sm:p-4">
      <h2>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={handleOnToggleGroup}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 text-start text-sm font-bold hover:bg-secondary focus-visible:outline-primary"
        >
          {isAr ? category.labelAr : category.labelEn}
          <ChevronDown
            aria-hidden="true"
            size={18}
            className={clsx('shrink-0 transition-transform', !expanded && '-rotate-90 rtl:rotate-90')}
          />
        </button>
      </h2>
      <div id={panelId} hidden={!expanded} className="space-y-2">
        {items.map((item) => (
          <GuideAccordionCard
            key={item.id}
            item={item}
            isAr={isAr}
            isOpen={openIds.has(item.id)}
            onToggle={onToggleItem}
            onZoom={onZoom}
          />
        ))}
      </div>
    </section>
  );
}

export default function SystemGuidePage() {
  const locale = useLocale();
  const pathname = usePathname();
  const requestedTopicId = useSearchParams().get('topic');
  const isAr = locale === 'ar';

  const [category, setCategory] = useState<GuideCategoryId>('all');
  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(
    () => new Set(['customer-record-payment', 'login-and-dashboard', 'supplier-payables-and-payment']),
  );
  const [closedGroups, setClosedGroups] = useState<Set<GuideCategoryId>>(() => new Set());
  const [closedSearchGroups, setClosedSearchGroups] = useState<Set<GuideCategoryId>>(() => new Set());
  const searching = Boolean(query.trim());
  const visibleClosedGroups = searching ? closedSearchGroups : closedGroups;
  const setVisibleClosedGroups = searching ? setClosedSearchGroups : setClosedGroups;
  const [lightboxShot, setLightboxShot] = useState<GuideScreenshot | null>(null);
  const [linkedTopic, setLinkedTopic] = useState<{ id: string } | null>(null);

  const filteredItems = useMemo(() => filterGuideItems(GUIDE_FAQ_ITEMS, category, query), [category, query]);

  const groups = useMemo(() => {
    const matches = GUIDE_CATEGORIES.flatMap((section) => {
      const items = filteredItems.filter((item) => item.category === section.id);
      return items.length > 0 ? [{ section, items }] : [];
    });
    return searching
      ? matches.sort((a, b) => filteredItems.indexOf(a.items[0]) - filteredItems.indexOf(b.items[0]))
      : matches;
  }, [filteredItems, searching]);

  const handleToggleGroup = useCallback(
    (id: GuideCategoryId) => {
      setVisibleClosedGroups((previous) => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [setVisibleClosedGroups],
  );

  const handleToggleItem = useCallback((id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allExpanded =
    filteredItems.length > 0 &&
    filteredItems.every((item) => openIds.has(item.id) && !visibleClosedGroups.has(item.category));

  const handleToggleAll = useCallback(() => {
    setOpenIds((previous) => {
      const next = new Set(previous);
      for (const item of filteredItems) {
        if (allExpanded) next.delete(item.id);
        else next.add(item.id);
      }
      return next;
    });
    if (!allExpanded) {
      setVisibleClosedGroups((previous) => {
        const next = new Set(previous);
        for (const item of filteredItems) next.delete(item.category);
        return next;
      });
    }
  }, [allExpanded, filteredItems, setVisibleClosedGroups]);

  const handleQueryChange = useCallback((next: string) => {
    setQuery(next);
    setClosedSearchGroups(new Set());
  }, []);
  const handleClearQuery = useCallback(() => handleQueryChange(''), [handleQueryChange]);
  const handleResetFilters = useCallback(() => {
    handleQueryChange('');
    setCategory('all');
  }, [handleQueryChange]);
  const handleCloseLightbox = useCallback(() => setLightboxShot(null), []);
  useEffect(() => {
    function revealLinkedTopic() {
      const topicId = window.location.hash.slice(1) || requestedTopicId;
      const topic = GUIDE_FAQ_ITEMS.find((item) => item.id === topicId);
      if (!topic) {
        setLinkedTopic(null);
        return;
      }
      setQuery('');
      setCategory('all');
      setClosedGroups((previous) => {
        if (!previous.has(topic.category)) return previous;
        const next = new Set(previous);
        next.delete(topic.category);
        return next;
      });
      setOpenIds((previous) => new Set([...previous, topic.id]));
      setLinkedTopic({ id: topic.id });
    }

    revealLinkedTopic();
    window.addEventListener('hashchange', revealLinkedTopic);
    return () => window.removeEventListener('hashchange', revealLinkedTopic);
  }, [pathname, requestedTopicId]);

  useEffect(() => {
    if (!linkedTopic) return;
    const article = document.getElementById(linkedTopic.id);
    article?.querySelector('button')?.focus({ preventScroll: true });
    article?.scrollIntoView({ block: 'start' });
  }, [linkedTopic]);

  return (
    <div data-testid="system-guide-page" className="max-w-4xl mx-auto space-y-5 pb-10" dir={isAr ? 'rtl' : 'ltr'}>
      <GuideHeaderControls
        isAr={isAr}
        query={query}
        category={category}
        allExpanded={allExpanded}
        onQueryChange={handleQueryChange}
        onClearQuery={handleClearQuery}
        onCategoryChange={setCategory}
        onToggleAll={handleToggleAll}
      />

      {/* Results Count */}
      <div className="flex items-center justify-between px-1 text-xs text-muted-foreground font-medium">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 size={14} className="text-emerald-800" />
          {isAr
            ? `عرض ${filteredItems.length} من أصل ${GUIDE_FAQ_ITEMS.length} موضوع`
            : `Showing ${filteredItems.length} of ${GUIDE_FAQ_ITEMS.length} topics`}
        </span>
        <span>{isAr ? 'اضغط على أي صورة لتكبيرها' : 'Click any screenshot to enlarge'}</span>
      </div>

      {/* FAQ Accordion List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card py-14 text-center space-y-2">
          <BookOpen size={36} className="mx-auto text-muted-foreground/30" />
          <p className="text-sm font-bold text-foreground">
            {isAr ? 'لا توجد نتائج مطابقة لبحثك' : 'No matching guide topics found'}
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-xs font-bold text-primary hover:underline"
          >
            {isAr ? 'عرض جميع الأسئلة' : 'Show all questions'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(({ section, items }) => (
            <GuideTopicGroup
              key={section.id}
              category={section}
              items={items}
              isAr={isAr}
              expanded={!visibleClosedGroups.has(section.id)}
              openIds={openIds}
              onToggleGroup={handleToggleGroup}
              onToggleItem={handleToggleItem}
              onZoom={setLightboxShot}
            />
          ))}
        </div>
      )}

      {lightboxShot && <LightboxModal screenshot={lightboxShot} isAr={isAr} onClose={handleCloseLightbox} />}
    </div>
  );
}
