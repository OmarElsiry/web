'use client';

import { localizedText } from '@/lib/localized-text';
import React, { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import {
  UserPlus,
  Edit3,
  Trash2,
  Loader2,
  ShieldCheck,
  ChevronDown,
  LockKeyhole,
  RefreshCw,
  ScrollText,
  AlertTriangle,
} from 'lucide-react';
import clsx from 'clsx';
import { getUsers, createUser, updateUser, deleteUser } from '@/app/actions/users';
import { ALL_PERMISSIONS, getDefaultPermissions } from '@/lib/permissions';
import { BottomSheet } from '@/components/mobile/BottomSheet';
import { useMobileToast } from '@/components/mobile/ToastProvider';
import { mobileCache, MOBILE_CACHE_TAGS } from '@/lib/mobile-cache';

interface UserRow {
  id: string;
  username: string;
  name: string | null;
  role: string;
  phone: string | null;
  address: string | null;
  permissions: string[];
}

const ROLES = ['ROOT', 'ADMIN', 'ACCOUNTANT', 'SALESPERSON', 'READ_ONLY'] as const;

async function fetchUsersList(force = false): Promise<UserRow[]> {
  return mobileCache.getOrFetch('users:list', async () => (await getUsers()) as UserRow[], {
    ttlMs: 45_000,
    tags: [MOBILE_CACHE_TAGS.USERS, MOBILE_CACHE_TAGS.STAFF],
    force,
  });
}

function UsersListSection({
  users,
  loading,
  isAr,
  onEdit,
  onDelete,
}: {
  users: UserRow[];
  loading: boolean;
  isAr: boolean;
  onEdit: (u: UserRow) => void;
  onDelete: (u: UserRow) => void;
}) {
  if (loading) {
    return (
      <div className="py-10 flex justify-center">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      {users.map((u) => {
        function handleOnEdit() {
          return onEdit(u);
        }
        function handleOnDelete() {
          return onDelete(u);
        }
        return (
          <div
            key={u.id}
            className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold wrap-anywhere">{u.name || u.username}</p>
              <p className="text-sm text-muted-foreground wrap-anywhere mt-0.5">
                {u.username} · <strong className="text-primary dark:text-[#FB923C]">{u.role}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href={`/m/logs?user=${u.id}`}
                aria-label={isAr ? `سجل نشاط ${u.username}` : `View logs for ${u.username}`}
                className="px-3 min-h-11 gap-1 text-sm font-semibold rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center"
              >
                <ScrollText size={16} /> {isAr ? 'السجل' : 'Logs'}
              </Link>
              <button
                type="button"
                onClick={handleOnEdit}
                aria-label={`Edit ${u.username}`}
                className="px-3 min-h-11 gap-1 text-sm font-semibold rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
              >
                <Edit3 size={16} /> {isAr ? 'تعديل' : 'Edit'}
              </button>
              {u.role !== 'ROOT' && (
                <button
                  type="button"
                  onClick={handleOnDelete}
                  aria-label={`Delete ${u.username}`}
                  className="px-3 min-h-11 gap-1 text-sm font-semibold rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 flex items-center justify-center"
                >
                  <Trash2 size={16} /> {isAr ? 'حذف' : 'Delete'}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const staffField =
  'block min-h-[44px] w-full rounded-xl border border-neutral-300 bg-background px-3 text-base font-medium dark:border-neutral-600';

function StaffPermissions({
  perms,
  onTogglePerm,
  isAr,
}: {
  perms: string[];
  onTogglePerm: (key: string) => void;
  isAr: boolean;
}) {
  const t = useTranslations('Users');
  return (
    <details className="group rounded-xl border border-border">
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2">
        <ShieldCheck size={19} className="shrink-0 text-primary" aria-hidden />
        <span className="flex-1 text-base font-semibold">{isAr ? 'صلاحيات الشاشات' : 'Module permissions'}</span>
        <span className="text-sm font-semibold text-muted-foreground">
          {isAr ? `${perms.length} من ${ALL_PERMISSIONS.length}` : `${perms.length} of ${ALL_PERMISSIONS.length}`}
        </span>
        <ChevronDown size={19} className="shrink-0 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="divide-y divide-border px-3">
        {ALL_PERMISSIONS.map(({ key }) => {
          function handleOnTogglePerm() {
            return onTogglePerm(key);
          }
          return (
            <label key={key} className="flex min-h-[48px] cursor-pointer items-center gap-3 py-2 text-base">
              <input
                type="checkbox"
                checked={perms.includes(key)}
                onChange={handleOnTogglePerm}
                className="size-6 shrink-0 accent-primary"
              />
              {key === 'adjust_balances'
                ? localizedText(isAr, 'تسوية الأرصدة', 'Adjust balances')
                : t(`permissions.${key}`)}
            </label>
          );
        })}
      </div>
    </details>
  );
}

function UserFormSheet({
  open,
  onClose,
  editing,
  isAr,
  email,
  setEmail,
  password,
  setPassword,
  name,
  setName,
  role,
  onRoleChange,
  phone,
  setPhone,
  perms,
  onTogglePerm,
  saving,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  editing: UserRow | null;
  isAr: boolean;
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  name: string;
  setName: (v: string) => void;
  role: string;
  onRoleChange: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  perms: string[];
  onTogglePerm: (key: string) => void;
  saving: boolean;
  onSave: () => void;
}) {
  const t = useTranslations('Users');

  function handleFormSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave();
  }
  function handleSetEmail(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setEmail(event.target.value);
  }
  function handleSetPassword(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPassword(event.target.value);
  }
  function handleSetName(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setName(event.target.value);
  }
  function handleSetPhone(event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) {
    return setPhone(event.target.value);
  }
  function handleOnRoleChange(event: React.ChangeEvent<HTMLSelectElement, HTMLSelectElement>) {
    return onRoleChange(event.target.value);
  }
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editing ? t('modal.editTitle') : t('modal.createTitle')}
      footer={
        <button
          type="submit"
          form="team-account"
          disabled={saving}
          className="w-full min-h-[46px] rounded-xl bg-brand text-white font-bold text-sm flex items-center justify-center gap-2"
        >
          {saving ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <>
              <ShieldCheck size={16} />
              <span>{isAr ? 'حفظ الحساب' : 'Save User'}</span>
            </>
          )}
        </button>
      }
    >
      <form id="team-account" className="space-y-3.5" onSubmit={handleFormSubmit}>
        {editing ? (
          <div className="rounded-xl border border-border bg-secondary/50 px-3 py-2.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <LockKeyhole size={15} aria-hidden />
              {isAr ? 'البريد الإلكتروني للحساب (للقراءة فقط)' : 'Account email (read-only)'}
            </p>
            <bdi className="mt-1 block text-base font-semibold wrap-anywhere">{email}</bdi>
          </div>
        ) : (
          <>
            <label htmlFor="u-email" className="block space-y-1 text-base font-semibold">
              <span>{isAr ? 'البريد الإلكتروني (مطلوب)' : 'Email (required)'}</span>
              <input
                id="u-email"
                type="email"
                value={email}
                onChange={handleSetEmail}
                dir="ltr"
                autoComplete="off"
                required
                className={staffField}
              />
            </label>
            <label htmlFor="u-pass" className="block space-y-1 text-base font-semibold">
              <span>{isAr ? 'كلمة المرور (مطلوبة)' : 'Password (required)'}</span>
              <input
                id="u-pass"
                type="password"
                value={password}
                onChange={handleSetPassword}
                dir="ltr"
                autoComplete="new-password"
                required
                className={staffField}
              />
            </label>
          </>
        )}
        <label htmlFor="u-name" className="block space-y-1 text-base font-semibold">
          <span>{isAr ? 'الاسم (اختياري)' : 'Name (optional)'}</span>
          <input id="u-name" value={name} onChange={handleSetName} className={staffField} />
        </label>
        <label htmlFor="u-phone" className="block space-y-1 text-base font-semibold">
          <span>{isAr ? 'الهاتف (اختياري)' : 'Phone (optional)'}</span>
          <input
            id="u-phone"
            type="tel"
            dir="ltr"
            inputMode="tel"
            value={phone}
            onChange={handleSetPhone}
            className={staffField}
          />
        </label>
        <div className="space-y-3 border-t border-border pt-3">
          <label htmlFor="u-role" className="block space-y-1 text-base font-semibold">
            <span>{isAr ? 'دور المستخدم' : 'Role'}</span>
            <select id="u-role" value={role} onChange={handleOnRoleChange} className={staffField}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`roles.${r}`)}
                </option>
              ))}
            </select>
          </label>
          <StaffPermissions perms={perms} onTogglePerm={onTogglePerm} isAr={isAr} />
        </div>
      </form>
    </BottomSheet>
  );
}

function DeleteUserSheet({
  target,
  onClose,
  deleting,
  isAr,
  onConfirm,
}: {
  target: UserRow | null;
  onClose: () => void;
  deleting: boolean;
  isAr: boolean;
  onConfirm: () => void;
}) {
  const displayName = target?.name || target?.username || '';
  return (
    <BottomSheet
      open={Boolean(target)}
      onClose={onClose}
      title={isAr ? 'تأكيد حذف المستخدم' : 'Confirm User Deletion'}
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 font-bold text-sm"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="h-12 rounded-2xl bg-red-600 text-white font-bold text-sm flex items-center justify-center gap-1.5"
          >
            {deleting ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <>
                <Trash2 size={15} />
                <span>{isAr ? 'حذف نهائي' : 'Delete'}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 text-base leading-relaxed leading-relaxed">
        <AlertTriangle size={18} className="shrink-0 mt-0.5" />
        <p>
          {isAr
            ? `هل أنت متأكد من حذف حساب "${displayName}"؟ لا يمكن التراجع عن هذا الإجراء.`
            : `Are you sure you want to delete "${displayName}"? This cannot be undone.`}
        </p>
      </div>
    </BottomSheet>
  );
}

export default function MobileUsersPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { showToast } = useMobileToast();

  const [users, setUsers] = useState<UserRow[]>(() => mobileCache.peek<UserRow[]>('users:list') ?? []);
  const [loading, setLoading] = useState(() => !mobileCache.peek<UserRow[]>('users:list'));
  const [refreshing, setRefreshing] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<string>('SALESPERSON');
  const [perms, setPerms] = useState<string[]>(getDefaultPermissions('SALESPERSON'));
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const reloadUsers = useCallback(async () => {
    setRefreshing(true);
    try {
      const list = await fetchUsersList(true);
      setUsers(list);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchUsersList(false)
      .then((list) => {
        if (!cancelled) setUsers(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function openCreate() {
    setEditing(null);
    setEmail('');
    setPassword('');
    setName('');
    setPhone('');
    setRole('SALESPERSON');
    setPerms(getDefaultPermissions('SALESPERSON'));
    setSheetOpen(true);
  }

  function openEdit(u: UserRow) {
    setEditing(u);
    setEmail(u.username);
    setPassword('');
    setName(u.name || '');
    setPhone(u.phone || '');
    setRole(u.role);
    setPerms(u.permissions.length > 0 ? u.permissions : getDefaultPermissions(u.role));
    setSheetOpen(true);
  }

  function togglePerm(key: string) {
    setPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  }

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.set('name', name.trim());
      fd.set('role', role);
      fd.set('phone', phone.trim());
      fd.set('permissions', JSON.stringify(perms));

      if (!editing) {
        fd.set('email', email.trim());
        fd.set('username', email.trim());
        fd.set('password', password);
      }

      const res = editing ? await updateUser(editing.id, fd) : await createUser(fd);
      if (res.error) {
        showToast(res.error, 'error');
        return;
      }

      mobileCache.invalidateTags([MOBILE_CACHE_TAGS.USERS, MOBILE_CACHE_TAGS.STAFF, MOBILE_CACHE_TAGS.LOGS]);
      setSheetOpen(false);
      showToast(isAr ? 'تم حفظ بيانات المستخدم والصلاحيات.' : 'User & permissions saved.', 'success');
      await reloadUsers();
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteUser(deleteTarget.id);
      if ('error' in res && res.error) {
        showToast(res.error, 'error');
        return;
      }
      mobileCache.invalidateTags([MOBILE_CACHE_TAGS.USERS, MOBILE_CACHE_TAGS.STAFF, MOBILE_CACHE_TAGS.LOGS]);
      setDeleteTarget(null);
      showToast(isAr ? 'تم حذف المستخدم.' : 'User deleted.', 'success');
      await reloadUsers();
    } finally {
      setDeleting(false);
    }
  };

  function handleReloadUsers() {
    return void reloadUsers();
  }
  function handleSetSheetOpen() {
    return setSheetOpen(false);
  }
  function handleUserFormSheetRoleChange(next: string) {
    setRole(next);
    setPerms(getDefaultPermissions(next));
  }
  function triggerSave() {
    return void handleSave();
  }
  function handleSetDeleteTarget() {
    return setDeleteTarget(null);
  }
  function handleConfirmDelete() {
    return void confirmDelete();
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-muted-foreground">
          {users.length} {isAr ? 'عضو في الفريق' : 'team members'}
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleReloadUsers}
            aria-label={isAr ? 'تحديث المستخدمين' : 'Refresh users'}
            className="w-11 h-11 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center"
          >
            <RefreshCw size={15} className={clsx(refreshing && 'animate-spin text-primary')} />
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[44px] px-4 rounded-2xl bg-brand text-white text-xs font-bold flex items-center gap-1.5"
          >
            <UserPlus size={16} />
            <span>{isAr ? 'إضافة مستخدم' : 'Add User'}</span>
          </button>
        </div>
      </div>

      <UsersListSection users={users} loading={loading} isAr={isAr} onEdit={openEdit} onDelete={setDeleteTarget} />

      <UserFormSheet
        open={sheetOpen}
        onClose={handleSetSheetOpen}
        editing={editing}
        isAr={isAr}
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        name={name}
        setName={setName}
        role={role}
        onRoleChange={handleUserFormSheetRoleChange}
        phone={phone}
        setPhone={setPhone}
        perms={perms}
        onTogglePerm={togglePerm}
        saving={saving}
        onSave={triggerSave}
      />

      <DeleteUserSheet
        target={deleteTarget}
        onClose={handleSetDeleteTarget}
        deleting={deleting}
        isAr={isAr}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
