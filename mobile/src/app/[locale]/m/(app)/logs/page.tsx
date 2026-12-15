'use client';

import { ChangeJournal } from '@/components/ChangeJournal';
import React, { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Loader2, CheckCircle2, XCircle, RefreshCw, X } from 'lucide-react';
import clsx from 'clsx';
import { getAuditLogs } from '@/app/actions/audit';
import { getStaffList } from '@/app/actions/staff';
import { formatShortDate } from '@/lib/mobile-erp';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';
import { SearchInput } from '@/components/ui/SearchInput';

interface AuditLogRow {
  id: string;
  action: string;
  details?: string | null;
  status: boolean;
  timestamp: string | Date;
  user?: { name: string | null; username: string; role: string } | null;
}

interface StaffOption {
  id: string;
  name: string | null;
  username: string;
  role: string;
}

type ActionTypeFilter = 'ALL' | 'CREATE' | 'UPDATE' | 'DELETE' | 'SALE' | 'REFUND' | 'BULK';

const ACTION_FILTERS: { id: ActionTypeFilter; ar: string; en: string }[] = [
  { id: 'ALL', ar: 'الكل', en: 'All' },
  { id: 'SALE', ar: 'مبيعات', en: 'Sales' },
  { id: 'REFUND', ar: 'مرتجعات', en: 'Refunds' },
  { id: 'CREATE', ar: 'إضافة', en: 'Create' },
  { id: 'UPDATE', ar: 'تعديل', en: 'Update' },
  { id: 'DELETE', ar: 'حذف', en: 'Delete' },
  { id: 'BULK', ar: 'جماعي', en: 'Bulk' },
];

interface LogsPayload {
  logs: AuditLogRow[];
  pages: number;
}

async function fetchAuditLogsPage(
  queryKey: string,
  page: number,
  selectedUserId: string,
  force = false,
): Promise<LogsPayload> {
  return mobileCache.getOrFetch<LogsPayload>(
    queryKey,
    async () => {
      const res = await getAuditLogs(page, 40, selectedUserId || undefined);
      if (res.success && 'logs' in res && res.logs) {
        return {
          logs: res.logs as AuditLogRow[],
          pages: res.pagination?.pages || 1,
        };
      }
      return { logs: [], pages: 1 };
    },
    { ttlMs: 15_000, tags: [MOBILE_CACHE_TAGS.LOGS], force },
  );
}

function AuditLogList({
  loading,
  filtered,
  isAr,
  locale,
}: {
  loading: boolean;
  filtered: AuditLogRow[];
  isAr: boolean;
  locale: string;
}) {
  if (loading) {
    return (
      <div className="py-10 flex justify-center">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }
  if (filtered.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground bg-white dark:bg-[#181B21] rounded-2xl border border-neutral-200 dark:border-neutral-800">
        {isAr ? 'لا توجد سجلات نشاط مطابقة.' : 'No audit logs found.'}
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      {filtered.map((log) => (
        <div
          key={log.id}
          className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-primary dark:text-[#FB923C] flex items-center gap-1.5">
              {log.status ? (
                <CheckCircle2 size={14} className="text-emerald-800" />
              ) : (
                <XCircle size={14} className="text-red-700" />
              )}
              <span>{log.action}</span>
            </span>
            <span className="text-muted-foreground">{formatShortDate(log.timestamp, locale)}</span>
          </div>
          {log.details && (
            <p className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed">{log.details}</p>
          )}
          <p className="text-[11px] text-muted-foreground">
            {log.user?.name || log.user?.username || 'System'}
            {log.user?.role ? ` · ${log.user.role}` : ''}
          </p>
        </div>
      ))}
    </div>
  );
}

function AuditLogsContent() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const searchParams = useSearchParams();
  const initialUserId = searchParams.get('user') || '';

  const [selectedUserId, setSelectedUserId] = useState(initialUserId);
  const [actionFilter, setActionFilter] = useState<ActionTypeFilter>('ALL');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const queryKey = `logs:page:${page}:${selectedUserId}`;
  const cachedInitial = mobileCache.peek<LogsPayload>(queryKey);
  const [staff, setStaff] = useState<StaffOption[]>(() => mobileCache.peek<StaffOption[]>('staff:list') ?? []);
  const [logs, setLogs] = useState<AuditLogRow[]>(cachedInitial?.logs ?? []);
  const [totalPages, setTotalPages] = useState<number>(cachedInitial?.pages ?? 1);
  const [loadedKey, setLoadedKey] = useState<string | null>(cachedInitial ? queryKey : null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    mobileCache
      .getOrFetch('staff:list', async () => (await getStaffList()) as StaffOption[], {
        ttlMs: 45_000,
        tags: [MOBILE_CACHE_TAGS.STAFF, MOBILE_CACHE_TAGS.USERS],
      })
      .then((rows) => setStaff(rows))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchAuditLogsPage(queryKey, page, selectedUserId, false)
      .then((payload) => {
        if (cancelled) return;
        setLogs(payload.logs);
        setTotalPages(payload.pages);
        setLoadedKey(queryKey);
      })
      .catch(() => {
        if (!cancelled) setLoadedKey(queryKey);
      });
    return () => {
      cancelled = true;
    };
  }, [queryKey, page, selectedUserId]);

  const handleForceRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const payload = await fetchAuditLogsPage(queryKey, page, selectedUserId, true);
      setLogs(payload.logs);
      setTotalPages(payload.pages);
      setLoadedKey(queryKey);
    } finally {
      setRefreshing(false);
    }
  }, [queryKey, page, selectedUserId]);

  const loading = loadedKey !== queryKey && !mobileCache.peek<LogsPayload>(queryKey);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && !l.action.toUpperCase().includes(actionFilter)) {
        return false;
      }
      if (!q) return true;
      const actor = l.user?.name || l.user?.username || '';
      return (
        l.action.toLowerCase().includes(q) ||
        (l.details || '').toLowerCase().includes(q) ||
        actor.toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, deferredSearch]);

  const hasFilters = Boolean(selectedUserId || actionFilter !== 'ALL' || search.trim());

  function triggerForceRefresh() {
    return void handleForceRefresh();
  }
  function handleSelectChange(e: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    setSelectedUserId(e.target.value);
    setPage(1);
  }
  function clearUserFilter() {
    setSelectedUserId('');
    setActionFilter('ALL');
    setSearch('');
    setPage(1);
  }
  function handleSetPage() {
    return setPage((p) => Math.max(1, p - 1));
  }
  function handleSetPage2() {
    return setPage((p) => Math.min(totalPages, p + 1));
  }
  return (
    <div className="workspace-content space-y-3.5">
      <ChangeJournal />
      <div className="flex items-center gap-2">
        <SearchInput
          variant="mobile"
          value={search}
          onChange={setSearch}
          placeholder={isAr ? 'العملية أو الموظف' : 'Action or user'}
          clearLabel={isAr ? 'مسح البحث' : 'Clear search'}
          className="min-w-0 flex-1"
        />
        <button
          type="button"
          onClick={triggerForceRefresh}
          aria-label={isAr ? 'تحديث السجل' : 'Refresh logs'}
          className="min-h-[44px] shrink-0 gap-1.5 px-2 text-sm font-semibold rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center shrink-0"
        >
          <RefreshCw size={16} className={clsx(refreshing && 'animate-spin text-primary')} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <select
          aria-label={isAr ? 'تصفية حسب الموظف' : 'Filter by staff'}
          value={selectedUserId}
          onChange={handleSelectChange}
          className="flex-1 min-h-[44px] px-3.5 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold"
        >
          <option value="">{isAr ? 'كل الموظفين' : 'All Staff Members'}</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name || s.username} ({s.role})
            </option>
          ))}
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={clearUserFilter}
            className="h-11 px-3.5 rounded-2xl bg-neutral-200/80 dark:bg-neutral-800 text-xs font-bold flex items-center gap-1 shrink-0"
          >
            <X size={14} />
            <span>{isAr ? 'مسح' : 'Clear'}</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {ACTION_FILTERS.map((f) => {
          function handleSetActionFilter() {
            return setActionFilter(f.id);
          }
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={actionFilter === f.id}
              onClick={handleSetActionFilter}
              className={clsx(
                'min-h-[44px] px-4 rounded-xl text-sm font-bold whitespace-nowrap shrink-0',
                actionFilter === f.id
                  ? 'bg-brand text-white'
                  : 'bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300',
              )}
            >
              {isAr ? f.ar : f.en}
            </button>
          );
        })}
      </div>

      <AuditLogList loading={loading} filtered={filtered} isAr={isAr} locale={locale} />

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={handleSetPage}
            className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold disabled:opacity-40"
          >
            {isAr ? 'السابق' : 'Previous'}
          </button>
          <span className="text-xs font-bold text-muted-foreground m3-num">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={handleSetPage2}
            className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 text-xs font-bold disabled:opacity-40"
          >
            {isAr ? 'التالي' : 'Next'}
          </button>
        </div>
      )}
    </div>
  );
}

export default function MobileAuditLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 flex justify-center">
          <Loader2 size={24} className="animate-spin text-primary" />
        </div>
      }
    >
      <AuditLogsContent />
    </Suspense>
  );
}
