'use client';

import { BusinessBackup } from '@/components/BusinessBackup';
import { getCurrentUser } from '@/app/actions/permissions';
import { localizedText } from '@/lib/localized-text';
import { Modal } from '@/components/ui/Modal';
import { useState, useEffect, useCallback } from 'react';
import { getUsers, deleteUser, createUser, updateUser } from '@/app/actions/users';
import { getCanAccessSystemResetAction } from '@/app/actions/system-reset';
import { SystemResetModal } from '@/components/users/SystemResetModal';
import { getDefaultPermissions, ALL_PERMISSIONS } from '@/lib/permissions';
import {
  UserPlus,
  Trash2,
  Shield,
  Check,
  Minus,
  Eye,
  Phone,
  MapPin,
  Settings,
  AlertCircle,
  X,
  Lock,
} from 'lucide-react';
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
  ADMIN:
    'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
  ACCOUNTANT:
    'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  SALESPERSON:
    'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
  READ_ONLY: 'bg-secondary text-muted-foreground border-border',
};

export default function UsersPage() {
  const t = useTranslations('Users');
  const locale = useLocale();
  const requiredHint = (
    <span className="ms-1 text-muted-foreground">{locale === 'ar' ? '(مطلوب)' : '(required)'}</span>
  );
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
  const [owner, setOwner] = useState(false);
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
    void getCurrentUser().then(user => setOwner(user?.role === 'ROOT')).catch(() => setOwner(false));
    void getCanAccessSystemResetAction()
      .then((res) => setCanResetSystem(Boolean(res?.allowed)))
      .catch(() => setCanResetSystem(false));
  }, [fetchUsers]);

  async function handleConfirmDelete() {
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
  }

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

  const handleEditClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      const id = e.currentTarget.dataset.id;
      if (id) {
        const found = users.find((u) => u.id === id);
        if (found) openEditModal(found);
      }
    },
    [users],
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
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
    },
    [editingUser, fetchUsers, useCustomPermissions, selectedPermissions, t],
  );

  const togglePermission = (key: string) => {
    setSelectedPermissions((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  };

  const permissionHighlighted = (key: string) => useCustomPermissions && selectedPermissions.includes(key);
  const visiblePermissions = useCustomPermissions ? selectedPermissions : getDefaultPermissions(selectedRole);
  const handleRoleChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      setSelectedRole(e.target.value);
      if (!useCustomPermissions) setSelectedPermissions(getDefaultPermissions(e.target.value));
    },
    [useCustomPermissions],
  );
  const handleCustomPermissionsChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setUseCustomPermissions(e.target.checked),
    [],
  );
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

  function handleSetBannerError() {
    return setBannerError(null);
  }
  function handleModalDismiss() {
    return !deleting && setPendingDeleteUserId(null);
  }
  function handleSetPendingDeleteUserId() {
    return setPendingDeleteUserId(null);
  }
  return (
    <div className="space-y-4" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap justify-between items-end gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-muted-foreground mb-0.5">{t('title')}</h2>
          <h1 className="text-[clamp(1.2rem,1.4vw+0.55rem,1.65rem)] font-black leading-tight">{t('subtitle')}</h1>
        </div>
        <button
          onClick={openCreateModal}
          className="flex items-center gap-2 bg-primary text-primary-foreground min-h-[44px] px-4 rounded-xl font-bold text-xs hover:opacity-90 transition-opacity shadow-sm whitespace-nowrap shrink-0"
        >
          <UserPlus size={16} />
          <span>{t('addMember')}</span>
        </button>
      </div>

      {bannerError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300 text-sm font-medium"
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={18} />
            <span>{bannerError}</span>
          </div>
          <button type="button" onClick={handleSetBannerError} className="p-1 rounded hover:bg-black/10">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Role Legend */}
      <div className="flex flex-wrap gap-2 mb-4">
        {Object.entries(ROLE_COLORS).map(([role, color]) => (
          <span
            key={role}
            className={`text-sm font-semibold px-3 py-1 rounded-full border shadow-sm whitespace-nowrap ${color}`}
          >
            {t(`roles.${role}`)}
          </span>
        ))}
      </div>

      <div className="@container bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-secondary/30">
                <th className="px-2.5 @[640px]:px-3 py-2.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  {t('table.employee')}
                </th>
                <th className="hidden @[560px]:table-cell px-2.5 @[640px]:px-3 py-2.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  {t('table.contact')}
                </th>
                <th className="px-2.5 @[640px]:px-3 py-2.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  {t('table.role')}
                </th>
                <th className="hidden @[700px]:table-cell px-2.5 @[640px]:px-3 py-2.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  {t('table.joined')}
                </th>
                <th className="px-2.5 @[640px]:px-3 py-2.5 text-xs font-semibold text-muted-foreground text-right whitespace-nowrap">
                  {t('table.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                    {t('table.loading')}
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  function resolveUser() {
                    if (user.role === 'SALESPERSON') return 'bg-orange-500';
                    return 'bg-gray-500';
                  }
                  function resolveUser2() {
                    if (user.role === 'ACCOUNTANT') return 'bg-green-500';
                    return resolveUser();
                  }
                  function resolveUser3() {
                    if (user.role === 'ADMIN') return 'bg-blue-500';
                    return resolveUser2();
                  }
                  return (
                    <tr key={user.id} className="cv-row hover:bg-secondary/20 transition-colors">
                      <td className="px-2.5 @[640px]:px-3 py-2.5">
                        <div className="flex items-center gap-2 min-w-0 max-w-[190px] @[850px]:max-w-[350px]">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center text-white font-black text-xs shrink-0 shadow-sm ${
                              user.role === 'ROOT' ? 'bg-purple-500' : resolveUser3()
                            }`}
                          >
                            {(user.name?.trim() || user.username?.trim() || t('table.anonymous'))
                              .charAt(0)
                              .toLocaleUpperCase(locale)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs @[640px]:text-sm font-semibold wrap-anywhere">
                              {user.name?.trim() || t('table.anonymous')}
                            </div>
                            {user.username?.trim() && (
                              <div className="text-sm text-muted-foreground wrap-anywhere" dir="ltr">
                                {user.username.includes('@') ? user.username : `@${user.username}`}
                              </div>
                            )}
                            {user.phone && (
                              <div className="@[560px]:hidden text-[10px] text-muted-foreground truncate mt-0.5">
                                {user.phone}
                              </div>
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
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold border shadow-sm ${ROLE_COLORS[user.role] || ROLE_COLORS.READ_ONLY}`}
                        >
                          <Shield size={10} />
                          {t(`roles.${user.role}`)}
                        </span>
                      </td>
                      <td className="hidden @[700px]:table-cell px-2.5 @[640px]:px-3 py-2.5 whitespace-nowrap">
                        <div className="text-[11px] font-black text-muted-foreground">
                          {user.createdAt
                            ? new Date(user.createdAt).toLocaleDateString(locale, {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '—'}
                        </div>
                      </td>
                      <td className="px-2 @[640px]:px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            prefetch={false}
                            href={`/logs?user=${user.id}`}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-2.5 text-sm font-semibold rounded-lg bg-secondary hover:bg-primary/10 hover:text-primary transition-colors"
                            aria-label={t('table.viewActivity')}
                            title={t('table.viewActivity')}
                          >
                            <Eye aria-hidden size={16} />
                            <span className="hidden @[930px]:inline">
                              {locale === 'ar' ? 'النشاط' : 'Activity'}
                            </span>
                          </Link>
                          {user.role !== 'ROOT' && (
                            <>
                              <button
                                data-id={user.id}
                                onClick={handleEditClick}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-2.5 text-sm font-semibold rounded-lg bg-secondary hover:bg-primary/10 hover:text-primary transition-colors"
                                aria-label={t('table.edit')}
                                title={t('table.edit')}
                              >
                                <Settings aria-hidden size={16} />
                                <span className="hidden @[930px]:inline">
                                  {locale === 'ar' ? 'تعديل' : 'Edit'}
                                </span>
                              </button>
                              <button
                                data-id={user.id}
                                onClick={handleDeleteClick}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-2.5 text-sm font-semibold rounded-lg text-red-700 dark:text-red-300 hover:bg-red-500/10 transition-colors"
                                aria-label={t('table.delete')}
                                title={t('table.delete')}
                              >
                                <Trash2 aria-hidden size={16} />
                                <span className="hidden @[930px]:inline">
                                  {locale === 'ar' ? 'إزالة' : 'Remove'}
                                </span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit User Modal */}
      {isModalOpen && (
        <Modal
          onDismiss={handleCloseModalClick}
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
        >
          <div className="flex max-h-[94dvh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-card shadow-md zone-sheet-in">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3">
              <h2 className="text-xl font-bold">{editingUser ? t('modal.editTitle') : t('addMember')}</h2>
              <button
                type="button"
                onClick={handleCloseModalClick}
                aria-label={locale === 'ar' ? 'إغلاق' : 'Close'}
                className="grid size-[44px] shrink-0 place-items-center rounded-xl border border-border bg-secondary hover:bg-muted"
              >
                <X size={22} />
              </button>
            </header>
            {error && (
              <div
                role="alert"
                className="bg-red-50 text-red-700 p-3 rounded-lg mx-4 mt-2 text-sm dark:bg-red-900/20 dark:text-red-400 border border-red-200 dark:border-red-800"
              >
                {error}
              </div>
            )}
            <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
              <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-5 py-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="staff-name" className="text-sm font-semibold text-foreground">
                      {t('modal.fullName')}
                      {requiredHint}
                    </label>
                    <input
                      id="staff-name"
                      name="name"
                      data-initial-focus
                      type="text"
                      defaultValue={editingUser?.name || ''}
                      className="min-h-11 w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-medium outline-none focus:ring-2 ring-primary/20 transition-colors"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="staff-username" className="text-sm font-semibold text-foreground">
                      {t('modal.username')}
                      {!editingUser && requiredHint}
                    </label>
                    <input
                      id="staff-username"
                      name="username"
                      dir="ltr"
                      aria-describedby={editingUser ? undefined : 'staff-username-hint'}
                      type="text"
                      defaultValue={editingUser?.username || ''}
                      className="min-h-11 w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-medium outline-none focus:ring-2 ring-primary/20 transition-colors disabled:opacity-100 disabled:text-foreground"
                      required
                      disabled={!!editingUser}
                    />
                    {!editingUser && (
                      <p id="staff-username-hint" className="text-sm text-muted-foreground">
                        {t('modal.usernameHint')}
                      </p>
                    )}
                  </div>
                </div>

                {!editingUser && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="staff-email" className="text-sm font-semibold text-foreground">
                        {t('modal.email')}
                        {requiredHint}
                      </label>
                      <input
                        id="staff-email"
                        name="email"
                        type="email"
                        className="min-h-11 w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-medium outline-none focus:ring-2 ring-primary/20 transition-colors"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="staff-password" className="text-sm font-semibold text-foreground">
                        {t('modal.password')}
                        {requiredHint}
                      </label>
                      <input
                        id="staff-password"
                        name="password"
                        type="password"
                        autoComplete="new-password"
                        className="min-h-11 w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-medium outline-none focus:ring-2 ring-primary/20 transition-colors"
                        required
                        minLength={6}
                        aria-describedby="password-help"
                      />
                      <p id="password-help" className="text-sm text-muted-foreground">
                        {locale === 'ar' ? '٦ أحرف على الأقل' : 'At least 6 characters'}
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="staff-phone" className="text-sm font-semibold text-foreground">
                      {t('modal.phone')}
                    </label>
                    <input
                      id="staff-phone"
                      name="phone"
                      type="tel"
                      defaultValue={editingUser?.phone || ''}
                      className="min-h-11 w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-medium outline-none focus:ring-2 ring-primary/20 transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="staff-address" className="text-sm font-semibold text-foreground">
                      {t('modal.address')}
                    </label>
                    <input
                      id="staff-address"
                      name="address"
                      type="text"
                      defaultValue={editingUser?.address || ''}
                      className="min-h-11 w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-medium outline-none focus:ring-2 ring-primary/20 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="staff-role" className="text-sm font-semibold text-foreground">
                    {t('modal.role')}
                  </label>
                  <select
                    id="staff-role"
                    name="role"
                    value={selectedRole}
                    onChange={handleRoleChange}
                    className="min-h-11 w-full bg-secondary/30 border border-border rounded-xl p-2.5 text-sm font-medium outline-none focus:ring-2 ring-primary/20 transition-colors cursor-pointer"
                  >
                    <option value="SALESPERSON">{t('roles.SALESPERSON')}</option>
                    <option value="ACCOUNTANT">{t('roles.ACCOUNTANT')}</option>
                    <option value="ADMIN">{t('roles.ADMIN')}</option>
                    <option value="READ_ONLY">{t('roles.READ_ONLY')}</option>
                  </select>
                  <p className="text-sm text-muted-foreground mt-1">{t('modal.rootWarning')}</p>
                </div>

                {/* Permissions Section */}
                <div className="space-y-3 p-4 bg-secondary/20 rounded-xl border border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label className="text-sm font-bold text-foreground">{t('modal.pagePermissions')}</label>
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:bg-secondary">
                      <input
                        type="checkbox"
                        checked={useCustomPermissions}
                        onChange={handleCustomPermissionsChange}
                        className="size-[22px] shrink-0 rounded border-border accent-primary focus:ring-primary/20"
                      />
                      <span className="text-foreground">{t('modal.customPermissions')}</span>
                      {!editingUser && (
                        <span className="block text-sm font-normal">{localizedText(locale === 'ar', 'شغّل لتحديد الصلاحيات بدل الإعدادات الافتراضية للدور.', 'Turn on to replace role defaults with your selection.')}</span>
                      )}
                    </label>
                  </div>
                  {editingUser && <p className="text-sm font-medium">{localizedText(locale === 'ar', 'الصلاحيات المخصصة تحل محل صلاحيات الدور. ✓ مسموح · − غير مسموح', 'Custom permissions replace role defaults. ✓ Allowed · − No access')}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {!editingUser && !useCustomPermissions && (
                      <p className="sm:col-span-2 text-sm font-semibold">
                        {localizedText(locale === 'ar', '✓ متاح للدور · − غير متاح', '✓ Included in role · − No access')}
                      </p>
                    )}
                    {ALL_PERMISSIONS.map((perm) => {
                      function resolveLocale() {
                        if (locale === 'ar') return 'مفعلة';
                        return 'Included';
                      }
                      function resolveLocale2() {
                        if (locale === 'ar') return 'غير مفعلة';
                        return 'Excluded';
                      }
                      function resolveVisiblePermissions() {
                        if (visiblePermissions.includes(perm.key))
                          return (
                            <Check aria-label={resolveLocale()} size={18} className="shrink-0 text-primary" />
                          );
                        return (
                          <Minus
                            aria-label={resolveLocale2()}
                            size={18}
                            className="shrink-0 text-muted-foreground"
                          />
                        );
                      }
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-center gap-2.5 text-sm font-medium min-h-10 px-2 py-1.5 rounded-lg transition-colors border ${
                            permissionHighlighted(perm.key)
                              ? 'bg-primary/10 text-foreground border-primary/30'
                              : 'bg-transparent text-foreground border-transparent'
                          } ${useCustomPermissions ? 'cursor-pointer hover:bg-secondary/60' : 'cursor-default'}`}
                        >
                          {useCustomPermissions ? (
                            <input
                              type="checkbox"
                              checked={visiblePermissions.includes(perm.key)}
                              data-key={perm.key}
                              onChange={handleTogglePermissionClick}
                              className="size-[22px] shrink-0 rounded border-border accent-primary focus:ring-primary/20"
                            />
                          ) : (
                            resolveVisiblePermissions()
                          )}
                          {t(`permissions.${perm.key}`)}
                        </label>
                      );
                    })}
                  </div>
                  {!useCustomPermissions && (
                    <p className="text-sm font-medium text-muted-foreground">
                      {t('modal.defaultPermissions', { role: t(`roles.${selectedRole}`) })}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 gap-3 border-t border-border px-5 py-3">
                <button
                  type="button"
                  onClick={handleCloseModalClick}
                  className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border border-border hover:bg-secondary text-sm font-semibold transition-colors"
                >
                  {t('modal.cancel')}
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] flex-1 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-sm font-bold hover:bg-primary/90 transition-colors shadow-sm"
                >
                  {editingUser ? t('modal.update') : t('modal.create')}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {pendingDeleteUserId && (
        <Modal
          onDismiss={handleModalDismiss}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
        >
          <div className="bg-card w-full max-w-md rounded-2xl border border-border shadow-md p-6 space-y-5 zone-sheet-in">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-500/10 text-red-700 shrink-0">
                <AlertCircle size={22} />
              </div>
              <div><h2 className="mb-2 text-xl font-bold">{localizedText(locale === 'ar', 'حذف حساب الموظف؟', 'Delete staff account?')}</h2>
              <p className="text-base font-semibold text-foreground leading-relaxed">
                {t('alerts.deleteConfirm')}
                <bdi className="block mt-2 text-base font-bold wrap-anywhere">
                  {users.find((user) => user.id === pendingDeleteUserId)?.username}
                </bdi>
              </p></div>
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={handleSetPendingDeleteUserId}
                disabled={deleting}
                className="px-4 py-2 rounded-xl border border-border hover:bg-secondary text-sm font-bold"
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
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
        </Modal>
      )}

      {owner && <BusinessBackup ar={locale === 'ar'} />}
      {canResetSystem && (
        <section
          id="data-maintenance"
          aria-labelledby="data-maintenance-heading"
          className="mt-6 scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-5"
        >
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
