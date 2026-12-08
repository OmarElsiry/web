'use client';

import { useState, useEffect, useCallback } from 'react';
import { getUsers, deleteUser, createUser, updateUser } from '@/app/actions/users';
import { getCanAccessSystemResetAction } from '@/app/actions/system-reset';
import { SystemResetModal } from '@/components/users/SystemResetModal';
import { getDefaultPermissions, ALL_PERMISSIONS } from '@/lib/permissions';
import { UserPlus, Trash2, Shield, Eye, Phone, MapPin, Settings, AlertCircle, X, Lock } from 'lucide-react';
import { Link, useRouter } from '@/i18n/routing';
import { useTranslations, useLocale } from 'next-intl';

interface User {
    id: string;
    username: string | null;
    name: string | null;
    role: string;
    phone: string | null;
    address: string | null;
    permissions: string[];
    createdAt: Date | null;
}

const ROLE_COLORS: Record<string, string> = {
    ROOT: 'bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60',
    ADMIN: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
    ACCOUNTANT: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    SALESPERSON: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
    READ_ONLY: 'bg-secondary text-muted-foreground border-border',
};

export default function UsersPage() {
    const t = useTranslations('Users');
    const locale = useLocale();
    const [users, setUsers] = useState<User[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [selectedRole, setSelectedRole] = useState('SALESPERSON');
    const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
    const [useCustomPermissions, setUseCustomPermissions] = useState(false);
    const [error, setError] = useState('');
    const [bannerError, setBannerError] = useState<string | null>(null);
    const [pendingDeleteUserId, setPendingDeleteUserId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [canResetSystem, setCanResetSystem] = useState(false);
    const [isResetModalOpen, setIsResetModalOpen] = useState(false);
    const router = useRouter();

    const fetchUsers = useCallback(async (showLoading = false) => {
        if (showLoading) setIsLoading(true);
        try {
            const data = await getUsers();
            setUsers(Array.isArray(data) ? (data as User[]) : []);
        } catch {
            setUsers([]);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void fetchUsers(false);
        void getCanAccessSystemResetAction()
            .then((res) => setCanResetSystem(Boolean(res?.allowed)))
            .catch(() => setCanResetSystem(false));
    }, [fetchUsers]);

    const handleConfirmDelete = async () => {
        if (!pendingDeleteUserId) return;
        setDeleting(true);
        setBannerError(null);
        try {
            const res = await deleteUser(pendingDeleteUserId);
            setPendingDeleteUserId(null);
            if (res.success) {
                fetchUsers(true);
            } else {
                setBannerError(res.error || t('alerts.updateFailed'));
            }
        } catch {
            setPendingDeleteUserId(null);
            setBannerError(t('alerts.updateFailed'));
        } finally {
            setDeleting(false);
        }
    };

    const handleDeleteClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) setPendingDeleteUserId(id);
    }, []);

    const openCreateModal = useCallback(() => {
        setEditingUser(null);
        setSelectedRole('SALESPERSON');
        setSelectedPermissions(getDefaultPermissions('SALESPERSON'));
        setUseCustomPermissions(false);
        setError('');
        setIsModalOpen(true);
    }, []);

    const openEditModal = (user: User) => {
        setEditingUser(user);
        setSelectedRole(user.role);
        setSelectedPermissions(user.permissions.length > 0 ? user.permissions : getDefaultPermissions(user.role));
        setUseCustomPermissions(user.permissions.length > 0);
        setError('');
        setIsModalOpen(true);
    };

    const handleEditClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.dataset.id;
        if (id) {
            const found = users.find(u => u.id === id);
            if (found) openEditModal(found);
        }
    }, [users]);

    const handleSubmit = useCallback(async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setError('');
        const formData = new FormData(e.currentTarget);

        // Add permissions to form data
        formData.set('permissions', JSON.stringify(useCustomPermissions ? selectedPermissions : []));

        if (editingUser) {
            const res = await updateUser(editingUser.id, formData);
            if (res.success) {
                setIsModalOpen(false);
                fetchUsers();
            } else {
                setError(res.error || t('alerts.updateFailed'));
            }
        } else {
            const res = await createUser(formData);
            if (res.success) {
                setIsModalOpen(false);
                fetchUsers();
            } else {
                setError(res.error || t('alerts.createFailed'));
            }
        }
    }, [editingUser, fetchUsers, useCustomPermissions, selectedPermissions, t]);

    const togglePermission = (key: string) => {
        setSelectedPermissions(prev =>
            prev.includes(key)
                ? prev.filter(p => p !== key)
                : [...prev, key]
        );
    };

    const handleRoleChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => setSelectedRole(e.target.value), []);
    const handleCustomPermissionsChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => setUseCustomPermissions(e.target.checked), []);
    const handleTogglePermissionClick = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const key = e.target.dataset.key;
        if (key) togglePermission(key);
    }, []);
    const handleCloseModalClick = useCallback(() => setIsModalOpen(false), []);
    const handleOpenResetModal = useCallback(() => setIsResetModalOpen(true), []);
    const handleCloseResetModal = useCallback(() => setIsResetModalOpen(false), []);
    const handleResetCompleted = useCallback(() => {
        void fetchUsers(true);
        router.refresh();
    }, [fetchUsers, router]);

    return (
        <div className="space-y-4" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
            <div className="flex flex-wrap justify-between items-end gap-3 mb-4">
                <div className="min-w-0">
                    <h2 className="text-[10px] font-black uppercase tracking-[0.2em] opacity-50 mb-0.5">{t('title')}</h2>
                    <h1 className="text-[clamp(1.2rem,1.4vw+0.55rem,1.65rem)] font-black leading-tight">{t('subtitle')}</h1>
                </div>
                <button
                    onClick={openCreateModal}
                    className="flex items-center gap-2 bg-primary text-primary-foreground h-9 px-4 rounded-xl font-bold text-xs hover:opacity-90 transition-opacity shadow-sm whitespace-nowrap shrink-0"
                >
                    <UserPlus size={16} />
                    <span>{t('addMember')}</span>
                </button>
            </div>

            {bannerError && (
                <div role="alert" className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300 text-sm font-medium">
                    <div className="flex items-center gap-2">
                        <AlertCircle size={18} />
                        <span>{bannerError}</span>
                    </div>
                    <button type="button" onClick={() => setBannerError(null)} className="p-1 rounded hover:bg-black/10">
                        <X size={16} />
                    </button>
                </div>
            )}

            {/* Role Legend */}
            <div className="flex flex-wrap gap-2 mb-4">
                {Object.entries(ROLE_COLORS).map(([role, color]) => (
                    <span key={role} className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full border shadow-sm whitespace-nowrap ${color}`}>
                        {t(`roles.${role}` as any)}
                    </span>
                ))}
            </div>

            <div className="@container bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-secondary/30">
                                <th className="px-2.5 @[640px]:px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-muted-foreground whitespace-nowrap">{t('table.employee')}</th>
                                <th className="hidden @[560px]:table-cell px-2.5 @[640px]:px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-muted-foreground whitespace-nowrap">{t('table.contact')}</th>
                                <th className="px-2.5 @[640px]:px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-muted-foreground whitespace-nowrap">{t('table.role')}</th>
                                <th className="hidden @[700px]:table-cell px-2.5 @[640px]:px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-muted-foreground whitespace-nowrap">{t('table.joined')}</th>
                                <th className="px-2.5 @[640px]:px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-muted-foreground text-right whitespace-nowrap">{t('table.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">{t('table.loading')}</td>
                                </tr>
                            ) : users.map((user) => (
                                <tr key={user.id} className="cv-row hover:bg-secondary/20 transition-colors">
                                    <td className="px-2.5 @[640px]:px-3 py-2.5">
                                        <div className="flex items-center gap-2 min-w-0 max-w-[155px] @[640px]:max-w-[190px]">
                                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-white font-black text-xs shrink-0 shadow-sm ${user.role === 'ROOT' ? 'bg-purple-500' :
                                                user.role === 'ADMIN' ? 'bg-blue-500' :
                                                    user.role === 'ACCOUNTANT' ? 'bg-green-500' :
                                                        user.role === 'SALESPERSON' ? 'bg-orange-500' :
                                                            'bg-gray-500'
                                                }`}>
                                                {(user.name?.trim() || user.username?.trim() || t('table.anonymous')).charAt(0).toLocaleUpperCase(locale)}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-xs @[640px]:text-sm font-black tracking-tight truncate">{user.name?.trim() || t('table.anonymous')}</div>
                                                {user.username?.trim() && (
                                                    <div className="text-[10px] font-bold text-muted-foreground/60 font-mono truncate">@{user.username}</div>
                                                )}
                                                {user.phone && (
                                                    <div className="@[560px]:hidden text-[10px] text-muted-foreground truncate mt-0.5">{user.phone}</div>
                                                )}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="hidden @[560px]:table-cell px-2.5 @[640px]:px-3 py-2.5">
                                        <div className="space-y-1">
                                            {user.phone && (
                                                <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground whitespace-nowrap">
                                                    <Phone size={11} className="opacity-40" /> {user.phone}
                                                </div>
                                            )}
                                            {user.address && (
                                                <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground">
                                                    <MapPin size={11} className="opacity-40 shrink-0" /> {user.address}
                                                </div>
                                            )}
                                            {!user.phone && !user.address && (
                                                <span className="text-[10px] font-bold text-muted-foreground/40 italic">---</span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-2.5 @[640px]:px-3 py-2.5 whitespace-nowrap">
                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider border shadow-sm ${ROLE_COLORS[user.role] || ROLE_COLORS.READ_ONLY}`}>
                                            <Shield size={10} />
                                            {t(`roles.${user.role}` as any)}
                                        </span>
                                    </td>
                                    <td className="hidden @[700px]:table-cell px-2.5 @[640px]:px-3 py-2.5 whitespace-nowrap">
                                        <div className="text-[11px] font-black text-muted-foreground/80">
                                            {user.createdAt
                                                ? new Date(user.createdAt).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })
                                                : '—'}
                                        </div>
                                    </td>
                                    <td className="px-2 @[640px]:px-3 py-2.5 text-right whitespace-nowrap">
                                        <div className="flex items-center justify-end gap-0.5">
                                            <Link prefetch={false}
                                                href={`/logs?user=${user.id}`}
                                                className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                                                title={t('table.viewActivity')}
                                            >
                                                <Eye size={15} />
                                            </Link>
                                            {user.role !== 'ROOT' && (
                                                <>
                                                    <button
                                                        data-id={user.id}
                                                        onClick={handleEditClick}
                                                        className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                                                        title={t('table.edit')}
                                                    >
                                                        <Settings size={15} />
                                                    </button>
                                                    <button
                                                        data-id={user.id}
                                                        onClick={handleDeleteClick}
                                                        className="p-1.5 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                                                        title={t('table.delete')}
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Create/Edit User Modal */}
            {isModalOpen && (
                <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
                    <div className="bg-card w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 rounded-2xl shadow-md border border-border zone-sheet-in">
                        <div className="flex flex-col gap-0.5 mb-5">
                            <div className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">{editingUser ? t('modal.editTitle') : t('modal.createTitle')}</div>
                            <h2 className="text-2xl font-black">
                                {editingUser ? editingUser.name : t('addMember')}
                            </h2>
                        </div>
                        {error && (
                            <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm dark:bg-red-900/20 dark:text-red-400 border border-red-200 dark:border-red-800">
                                {error}
                            </div>
                        )}
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1 rtl:mr-1">{t('modal.fullName')}</label>
                                    <input
                                        name="name"
                                        type="text"
                                        defaultValue={editingUser?.name || ''}
                                        className="w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 ring-primary/20 transition-colors"
                                        required
                                        placeholder="John Doe"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1 rtl:mr-1">{t('modal.username')}</label>
                                    <input
                                        name="username"
                                        type="text"
                                        defaultValue={editingUser?.username || ''}
                                        className="w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 ring-primary/20 transition-colors disabled:opacity-50"
                                        required
                                        placeholder="johndoe"
                                        disabled={!!editingUser}
                                    />
                                </div>
                            </div>

                            {!editingUser && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1 rtl:mr-1">{t('modal.email')}</label>
                                        <input name="email" type="email" className="w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 ring-primary/20 transition-colors" required placeholder="john@coffee.com" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1 rtl:mr-1">{t('modal.password')}</label>
                                        <input name="password" type="password" className="w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 ring-primary/20 transition-colors" required placeholder="••••••••" minLength={6} />
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1 rtl:mr-1">{t('modal.phone')}</label>
                                    <input
                                        name="phone"
                                        type="tel"
                                        defaultValue={editingUser?.phone || ''}
                                        className="w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 ring-primary/20 transition-colors"
                                        placeholder="01xxxxxxxxx"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1 rtl:mr-1">{t('modal.address')}</label>
                                    <input
                                        name="address"
                                        type="text"
                                        defaultValue={editingUser?.address || ''}
                                        className="w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 ring-primary/20 transition-colors"
                                        placeholder="Cairo, Egypt"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1 rtl:mr-1">{t('modal.role')}</label>
                                <select
                                    name="role"
                                    value={selectedRole}
                                    onChange={handleRoleChange}
                                    className="w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 ring-primary/20 transition-colors appearance-none cursor-pointer"
                                >
                                    <option value="SALESPERSON">{t('roles.SALESPERSON')}</option>
                                    <option value="ACCOUNTANT">{t('roles.ACCOUNTANT')}</option>
                                    <option value="ADMIN">{t('roles.ADMIN')}</option>
                                    <option value="READ_ONLY">{t('roles.READ_ONLY')}</option>
                                </select>
                                <p className="text-[9px] font-black uppercase tracking-tighter text-muted-foreground/60 italic mt-1">{t('modal.rootWarning')}</p>
                            </div>

                            {/* Permissions Section */}
                            <div className="space-y-3 p-4 bg-secondary/20 rounded-xl border border-border">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-primary">{t('modal.pagePermissions')}</label>
                                    <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest cursor-pointer group">
                                        <input
                                            type="checkbox"
                                            checked={useCustomPermissions}
                                            onChange={handleCustomPermissionsChange}
                                            className="w-4 h-4 rounded border-border text-primary focus:ring-primary/20"
                                        />
                                        <span className="opacity-60 group-hover:opacity-100 transition-opacity">{t('modal.customPermissions')}</span>
                                    </label>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {ALL_PERMISSIONS.map(perm => (
                                        <label
                                            key={perm.key}
                                            className={`flex items-center gap-2.5 text-[11px] font-bold p-2.5 rounded-xl cursor-pointer transition-colors border ${selectedPermissions.includes(perm.key)
                                                ? 'bg-primary/5 text-primary border-primary/20 shadow-sm'
                                                : 'bg-transparent text-muted-foreground border-transparent'
                                                } ${!useCustomPermissions ? 'opacity-40 grayscale pointer-events-none' : 'hover:bg-secondary/40'}`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={selectedPermissions.includes(perm.key)}
                                                data-key={perm.key}
                                                onChange={handleTogglePermissionClick}
                                                disabled={!useCustomPermissions}
                                                className="w-4 h-4 rounded border-border text-primary focus:ring-primary/20"
                                            />
                                            {t(`permissions.${perm.key}` as any)}
                                        </label>
                                    ))}
                                </div>
                                {!useCustomPermissions && (
                                    <p className="text-[10px] font-black uppercase tracking-tighter text-muted-foreground/60 text-center">{t('modal.defaultPermissions', { role: t(`roles.${selectedRole}` as any) })}</p>
                                )}
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={handleCloseModalClick} className="flex-1 px-4 py-2.5 rounded-xl border border-border hover:bg-secondary text-sm font-semibold transition-colors">{t('modal.cancel')}</button>
                                <button type="submit" className="flex-1 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-sm font-bold hover:bg-primary/90 transition-colors shadow-sm">
                                    {editingUser ? t('modal.update') : t('modal.create')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {pendingDeleteUserId && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
                    <div className="bg-card w-full max-w-md rounded-2xl border border-border shadow-md p-6 space-y-5 zone-sheet-in">
                        <div className="flex items-start gap-3">
                            <div className="p-2.5 rounded-xl bg-red-500/10 text-red-600 shrink-0">
                                <AlertCircle size={22} />
                            </div>
                            <p className="text-sm font-semibold text-foreground leading-relaxed">
                                {t('alerts.deleteConfirm')}
                            </p>
                        </div>
                        <div className="flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setPendingDeleteUserId(null)}
                                disabled={deleting}
                                className="px-4 py-2 rounded-xl border border-border hover:bg-secondary text-sm font-bold"
                            >
                                {t('modal.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmDelete}
                                disabled={deleting}
                                className="px-4 py-2 rounded-xl bg-red-600 text-white hover:bg-red-700 text-sm font-bold disabled:opacity-60"
                            >
                                {locale === 'ar' ? 'حذف' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {canResetSystem && (
                <section id="data-maintenance" aria-labelledby="data-maintenance-heading" className="mt-6 scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-5">
                    <h2 id="data-maintenance-heading" className="font-bold">
                        {locale === 'ar' ? 'صيانة بيانات النظام' : 'System data maintenance'}
                    </h2>
                    <p className="my-2 text-sm text-muted-foreground">
                        {locale === 'ar'
                            ? 'تصفير بيانات التشغيل يحذف السجلات التجارية ويحتفظ بحسابات الفريق وبريدهم وأدوارهم وصلاحياتهم.'
                            : 'Resetting operational data clears business records and keeps staff accounts, email addresses, roles, and permissions.'}
                    </p>
                    <button
                        type="button"
                        data-testid="hidden-system-reset-trigger"
                        onClick={handleOpenResetModal}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-600/30 px-3 text-sm font-semibold text-red-700 hover:bg-red-600/10 focus-visible:outline-red-600 dark:text-red-300"
                    >
                        <Lock size={15} aria-hidden="true" />
                        {locale === 'ar' ? 'تصفير بيانات التشغيل' : 'Reset operational data'}
                    </button>
                </section>
            )}

            <SystemResetModal
                isOpen={isResetModalOpen}
                isAr={locale === 'ar'}
                onClose={handleCloseResetModal}
                onCompleted={handleResetCompleted}
            />
        </div>
    );
}
