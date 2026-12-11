'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { Link } from '@/i18n/routing';
import {
  UserPlus,
  Edit3,
  Trash2,
  Loader2,
  ShieldCheck,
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
  return mobileCache.getOrFetch(
    'users:list',
    async () => (await getUsers()) as UserRow[],
    { ttlMs: 45_000, tags: [MOBILE_CACHE_TAGS.USERS, MOBILE_CACHE_TAGS.STAFF], force },
  );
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
      {users.map((u) => (
        <div
          key={u.id}
          className="cv-auto p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{u.name || u.username}</p>
            <p className="text-xs text-muted-foreground truncate mt-0.5">
              {u.username} ·{' '}
              <strong className="text-primary dark:text-[#FB923C]">{u.role}</strong>
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Link
              href={`/m/logs?user=${u.id}` as any}
              aria-label={isAr ? `سجل نشاط ${u.username}` : `View logs for ${u.username}`}
              className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center"
            >
              <ScrollText size={15} />
            </Link>
            <button
              type="button"
              onClick={() => onEdit(u)}
              aria-label={`Edit ${u.username}`}
              className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
            >
              <Edit3 size={15} />
            </button>
            {u.role !== 'ROOT' && (
              <button
                type="button"
                onClick={() => onDelete(u)}
                aria-label={`Delete ${u.username}`}
                className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 flex items-center justify-center"
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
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
  const editTitle = isAr ? 'تعديل المستخدم والصلاحيات' : 'Edit User & Permissions';
  const createTitle = isAr ? 'إنشاء حساب موظف جديد' : 'Create Team Member';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editing ? editTitle : createTitle}
      footer={
        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="w-full h-12 rounded-2xl bg-brand text-white font-bold text-sm flex items-center justify-center gap-2"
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
      <div className="space-y-3.5">
        {!editing && (
          <>
            <div className="space-y-1">
              <label htmlFor="u-email" className="text-xs font-bold text-muted-foreground">
                {isAr ? 'البريد الإلكتروني' : 'Email'}
              </label>
              <input
                id="u-email"
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="u-pass" className="text-xs font-bold text-muted-foreground">
                {isAr ? 'كلمة المرور' : 'Password'}
              </label>
              <input
                id="u-pass"
                type="password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
              />
            </div>
          </>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="u-name" className="text-xs font-bold text-muted-foreground">
              {isAr ? 'الاسم' : 'Name'}
            </label>
            <input
              id="u-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="u-role" className="text-xs font-bold text-muted-foreground">
              {isAr ? 'الدور' : 'Role'}
            </label>
            <select
              id="u-role"
              value={role}
              onChange={(e) => onRoleChange(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="u-phone" className="text-xs font-bold text-muted-foreground">
            {isAr ? 'الهاتف' : 'Phone'}
          </label>
          <input
            id="u-phone"
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-700 text-sm"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold text-muted-foreground">
            {isAr ? 'صلاحيات الشاشات' : 'Module Permissions'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {ALL_PERMISSIONS.map((p) => (
              <label
                key={p.key}
                className="min-h-[42px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center gap-2 text-xs font-semibold cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={perms.includes(p.key)}
                  onChange={() => onTogglePerm(p.key)}
                  className="accent-[#EA580C] w-4 h-4"
                />
                <span className="truncate">{p.label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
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
      <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs leading-relaxed">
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

  const [users, setUsers] = useState<UserRow[]>(
    () => mobileCache.peek<UserRow[]>('users:list') ?? [],
  );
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

  const openCreate = () => {
    setEditing(null);
    setEmail('');
    setPassword('');
    setName('');
    setPhone('');
    setRole('SALESPERSON');
    setPerms(getDefaultPermissions('SALESPERSON'));
    setSheetOpen(true);
  };

  const openEdit = (u: UserRow) => {
    setEditing(u);
    setEmail(u.username);
    setPassword('');
    setName(u.name || '');
    setPhone(u.phone || '');
    setRole(u.role);
    setPerms(u.permissions.length > 0 ? u.permissions : getDefaultPermissions(u.role));
    setSheetOpen(true);
  };

  const togglePerm = (key: string) => {
    setPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  };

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

      mobileCache.invalidateTags([
        MOBILE_CACHE_TAGS.USERS,
        MOBILE_CACHE_TAGS.STAFF,
        MOBILE_CACHE_TAGS.LOGS,
      ]);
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
      mobileCache.invalidateTags([
        MOBILE_CACHE_TAGS.USERS,
        MOBILE_CACHE_TAGS.STAFF,
        MOBILE_CACHE_TAGS.LOGS,
      ]);
      setDeleteTarget(null);
      showToast(isAr ? 'تم حذف المستخدم.' : 'User deleted.', 'success');
      await reloadUsers();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-muted-foreground">
          {users.length} {isAr ? 'عضو في الفريق' : 'team members'}
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void reloadUsers()}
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

      <UsersListSection
        users={users}
        loading={loading}
        isAr={isAr}
        onEdit={openEdit}
        onDelete={setDeleteTarget}
      />

      <UserFormSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        editing={editing}
        isAr={isAr}
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        name={name}
        setName={setName}
        role={role}
        onRoleChange={(next) => {
          setRole(next);
          setPerms(getDefaultPermissions(next));
        }}
        phone={phone}
        setPhone={setPhone}
        perms={perms}
        onTogglePerm={togglePerm}
        saving={saving}
        onSave={() => void handleSave()}
      />

      <DeleteUserSheet
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        deleting={deleting}
        isAr={isAr}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
