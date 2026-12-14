'use client';

import { ChangeJournal } from '@/components/ChangeJournal';
import { Suspense, useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { getAuditLogs } from '@/app/actions/audit';
import { getUsers } from '@/app/actions/users';
import { ScrollText, RefreshCcw, Loader2, User, ChevronLeft, ChevronRight, Filter } from 'lucide-react';
import clsx from 'clsx';
import { useTranslations, useLocale } from 'next-intl';
import { getPaymentMethodLabel, parsePaymentMetadata } from '@/lib/customer-payments';

interface LogUser {
    id?: string;
    name: string | null;
    username: string;
    role: string;
}

interface LogEntry {
    id: string;
    action: string;
    details: string | null;
    status: boolean;
    reason: string | null;
    timestamp: string | Date;
    user?: LogUser;
}

const ITEMS_PER_PAGE = 50;

function LogsContent() {
    const t = useTranslations('Logs');
    const locale = useLocale();

    const searchParams = useSearchParams();
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [users, setUsers] = useState<LogUser[]>([]);
    const [selectedUserId, setSelectedUserId] = useState<string>(searchParams.get('user') || '');
    const [page, setPage] = useState(1);
    const queryKey = `${page}|${selectedUserId}`;
    const [loadedKey, setLoadedKey] = useState('');
    const [refreshing, setRefreshing] = useState(false);
    const loading = refreshing || loadedKey !== queryKey;
    const [pagination, setPagination] = useState({ total: 0, pages: 1, current: 1 });

    const fetchLogs = useCallback(async () => {
        setRefreshing(true);
        try {
            const res = await getAuditLogs(page, ITEMS_PER_PAGE, selectedUserId || undefined);
            if (res.success && res.logs) {
                setLogs(res.logs);
                setPagination(res.pagination || { total: 0, pages: 1, current: 1 });
            }
        } catch {
            setLogs([]);
        } finally {
            setRefreshing(false);
            setLoadedKey(`${page}|${selectedUserId}`);
        }
    }, [page, selectedUserId]);

    useEffect(() => {
        getUsers().then(setUsers).catch(() => setUsers([]));
    }, []);

    useEffect(() => {
        let cancelled = false;
        getAuditLogs(page, ITEMS_PER_PAGE, selectedUserId || undefined)
            .then((res) => {
                if (cancelled) return;
                if (res.success && res.logs) {
                    setLogs(res.logs);
                    setPagination(res.pagination || { total: 0, pages: 1, current: 1 });
                }
            })
            .catch(() => {
                if (!cancelled) setLogs([]);
            })
            .finally(() => {
                if (!cancelled) setLoadedKey(queryKey);
            });
        return () => {
            cancelled = true;
        };
    }, [page, selectedUserId, queryKey]);

    const getActionColor = (action: string) => {
        if (action.includes('PAYMENT')) return 'bg-emerald-100 text-emerald-700 border-emerald-200';
        if (action.includes('SALE')) return 'bg-green-100 text-green-700 border-green-200';
        if (action.includes('DELETE')) return 'bg-red-100 text-red-700 border-red-200';
        if (action.includes('UPDATE')) return 'bg-blue-100 text-blue-700 border-blue-200';
        if (action.includes('CREATE')) return 'bg-purple-100 text-purple-700 border-purple-200';
        return 'bg-secondary text-secondary-foreground border-border';
    };

    const formatLogReason = (reason: string | null) => {
        if (!reason) return '-';
        const paymentMeta = parsePaymentMetadata(reason);
        if (paymentMeta) {
            const isAr = locale === 'ar';
            const methodLabel = getPaymentMethodLabel(paymentMeta.method, isAr);
            return paymentMeta.notes ? `${methodLabel} — ${paymentMeta.notes}` : methodLabel;
        }
        return reason;
    };

    const handleUserFilterChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        setSelectedUserId(e.target.value);
        setPage(1);
    }, []);

    const handleClearFilter = useCallback(() => {
        setSelectedUserId('');
        setPage(1);
    }, []);

    const handlePrevPage = useCallback(() => setPage(p => Math.max(1, p - 1)), []);
    const handleNextPage = useCallback(() => setPage(p => Math.min(pagination.pages, p + 1)), [pagination.pages]);

    return (
        <div className="space-y-4" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <ChangeJournal />
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-[clamp(1.125rem,1.2vw+0.45rem,1.5rem)] font-bold tracking-tight text-foreground flex items-center gap-2.5 leading-tight">
                        <ScrollText size={20} className="text-primary shrink-0" />
                        <span>{t('title')}</span>
                    </h2>
                    <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
                </div>
                <button
                    onClick={fetchLogs}
                    disabled={loading}
                    className="h-9 flex items-center gap-1.5 px-3 bg-secondary hover:bg-secondary/80 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                    <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
                    {t('refresh')}
                </button>
            </div>

            {/* User Filter */}
            <div className="flex flex-wrap items-center gap-2.5 bg-card p-3 rounded-xl border border-border">
                <Filter size={15} className="text-muted-foreground" />
                <span className="text-xs font-medium">{t('filters.user')}</span>
                <select
                    value={selectedUserId}
                    onChange={handleUserFilterChange}
                    className="bg-secondary/50 border border-border rounded-lg px-2.5 py-1 text-xs outline-none focus:ring-2 ring-primary/20"
                >
                    <option value="">{t('filters.allUsers')}</option>
                    {users.map((u) => (
                        <option key={u.id} value={u.id}>
                            {u.name || u.username} ({u.role})
                        </option>
                    ))}
                </select>
                {selectedUserId && (
                    <button
                        onClick={handleClearFilter}
                        className="text-xs text-primary hover:underline"
                    >
                        {t('filters.clear')}
                    </button>
                )}
            </div>

            <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-start">
                        <thead className="bg-secondary/30 text-muted-foreground font-semibold border-b border-border text-[11px] uppercase tracking-wider">
                            <tr>
                                <th className="px-4 py-2.5 whitespace-nowrap">{t('table.action')}</th>
                                <th className="px-4 py-2.5 whitespace-nowrap">{t('table.status')}</th>
                                <th className="px-4 py-2.5 whitespace-nowrap">{t('table.details')}</th>
                                <th className="px-4 py-2.5 whitespace-nowrap">{t('table.reason')}</th>
                                <th className="px-4 py-2.5 whitespace-nowrap">{t('table.user')}</th>
                                <th className="px-4 py-2.5 whitespace-nowrap">{t('table.email')}</th>
                                <th className={clsx("px-4 py-2.5 whitespace-nowrap", locale === 'ar' ? "text-left" : "text-right")}>{t('table.time')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {loading ? (
                                <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground"><Loader2 className="animate-spin mx-auto" /></td></tr>
                            ) : logs.length === 0 ? (
                                <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-muted-foreground">{t('empty')}</td></tr>
                            ) : (
                                logs.map((log) => (
                                    <tr key={log.id} className="cv-row hover:bg-muted/50 transition-colors text-xs sm:text-sm">
                                        <td className="px-4 py-2.5 whitespace-nowrap">
                                            <span className={clsx("px-2 py-0.5 rounded-full text-[11px] font-bold border", getActionColor(log.action))}>
                                                {log.action}
                                            </span>
                                        </td>
                                        <td className="px-4 py-2.5 whitespace-nowrap">
                                            {log.status === false ? (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-red-100 text-red-700 border-red-200">{t('status.failed')}</span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-green-100 text-green-700 border-green-200">{t('status.success')}</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-2.5 font-medium text-foreground/80 text-xs">{log.details}</td>
                                        <td className="px-4 py-2.5 text-muted-foreground text-xs">{formatLogReason(log.reason)}</td>
                                        <td className="px-4 py-2.5">
                                            <div className="flex items-center gap-1.5 text-muted-foreground whitespace-nowrap text-xs">
                                                <User size={13} />
                                                {log.user?.name || 'System'}
                                                {log.user?.role && <span className="text-[10px] bg-secondary px-1 rounded">{log.user.role}</span>}
                                            </div>
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground text-xs whitespace-nowrap">{log.user?.username || '-'}</td>
                                        <td className={clsx("px-4 py-2.5 tabular-nums text-muted-foreground text-xs whitespace-nowrap", locale === 'ar' ? "text-left" : "text-right")}>
                                            {new Date(log.timestamp).toLocaleString(locale)}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {pagination.pages > 1 && (
                    <div className="px-6 py-4 border-t border-border flex items-center justify-between bg-secondary/10">
                        <div className="text-sm text-muted-foreground">
                            {t('pagination.status', { page: page.toLocaleString(locale), total: pagination.pages.toLocaleString(locale), count: pagination.total.toLocaleString(locale) })}
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={handlePrevPage}
                                disabled={page === 1}
                                className="p-2 rounded-lg border border-border hover:bg-secondary disabled:opacity-30"
                            >
                                {locale === 'ar' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                            </button>
                            <button
                                onClick={handleNextPage}
                                disabled={page === pagination.pages}
                                className="p-2 rounded-lg border border-border hover:bg-secondary disabled:opacity-30"
                            >
                                {locale === 'ar' ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function LogsPage() {
    return (
        <Suspense fallback={<div className="flex justify-center py-12"><Loader2 className="animate-spin" /></div>}>
            <LogsContent />
        </Suspense>
    );
}
