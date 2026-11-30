import crypto from 'node:crypto';
import getPrisma from '@/lib/prisma';

export interface AuthUserLike {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}

/**
 * Ensures an authenticated Supabase Auth user has a corresponding row in
 * public."User" so foreign-key relations (Refund, Expense, AuditLog, Invoice)
 * always succeed cleanly. Server-only helper (never exposed as a Server Action).
 */
export async function ensureAuthUserProfile(authUser: AuthUserLike) {
  const username = (authUser.email || authUser.id).trim();
  const displayName =
    (typeof authUser.user_metadata?.full_name === 'string' &&
      authUser.user_metadata.full_name.trim()) ||
    (typeof authUser.user_metadata?.name === 'string' &&
      authUser.user_metadata.name.trim()) ||
    (authUser.email ? authUser.email.split('@')[0] : 'Admin');

  const fallbackUser = {
    id: authUser.id,
    username,
    name: displayName,
    role: 'ADMIN',
  };

  const prisma = getPrisma();
  try {
    const byId = await prisma.user.findUnique({
      where: { id: authUser.id },
    });
    if (byId) return byId;

    const byUsername = await prisma.user.findUnique({
      where: { username },
    });
    if (byUsername) return byUsername;

    const authManagedToken = `supabase-oauth:${crypto.randomBytes(24).toString('hex')}`;
    return await prisma.user.create({
      data: {
        id: authUser.id,
        username,
        password: authManagedToken,
        name: displayName,
        role: 'ADMIN',
        permissions: [],
      },
    });
  } catch {
    return fallbackUser;
  }
}
