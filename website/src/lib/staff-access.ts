import { z } from 'zod';
import { ALL_PERMISSIONS, getDefaultPermissions, hasBusinessPermission } from './permissions';

const staffRole = z.enum(['ROOT', 'ADMIN', 'ACCOUNTANT', 'SALESPERSON', 'READ_ONLY']);
const knownPermissions = new Set([...ALL_PERMISSIONS.map(option => option.key), 'adjust_balances']);
type Staff = { role: string; permissions: readonly string[] };

export function parseStaffAccess(form: FormData) {
  const role = staffRole.safeParse(form.get('role'));
  if (!role.success) return null;
  try {
    const permissions = z.array(z.string()).safeParse(JSON.parse(String(form.get('permissions') || '[]')));
    if (!permissions.success || !permissions.data.every(key => knownPermissions.has(key))) return null;
    return { role: role.data, permissions: [...new Set(permissions.data)] };
  } catch {
    return null;
  }
}

export function canManageStaff(actor: Staff, target: Staff) {
  if (actor.role === 'ROOT') return true;
  if (actor.role !== 'ADMIN' || !hasBusinessPermission(actor, 'users') || target.role === 'ROOT') return false;
  const effective = target.permissions.length ? target.permissions : getDefaultPermissions(target.role);
  return effective.every(permission => hasBusinessPermission(actor, permission));
}
