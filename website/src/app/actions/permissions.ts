'use server';

import { cache } from 'react';
import getPrisma from '@/lib/prisma';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_PERMISSIONS } from '@/lib/permissions';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';

const getCachedCurrentUser = cache(async () => {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return null;

    const fallbackUser = {
        id: user.id,
        username: user.email || 'user',
        name:
            (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
            (typeof user.user_metadata?.name === 'string' && user.user_metadata.name) ||
            (user.email ? user.email.split('@')[0] : null),
        role: 'ADMIN',
        permissions: [] as string[],
        phone: null,
        address: null,
    };

    const cacheKey = buildCacheKey({
        namespace: 'auth:user-profile',
        userScope: user.id,
    });

    try {
        const { value } = await appCache.getOrSet(
            cacheKey,
            async () => {
                const prisma = getPrisma();
                const dbUser = await prisma.user.findUnique({
                    where: { id: user.id },
                    select: {
                        id: true,
                        username: true,
                        name: true,
                        role: true,
                        permissions: true,
                        phone: true,
                        address: true,
                    }
                });
                return dbUser ?? fallbackUser;
            },
            { ttlMs: 30_000, tags: [CACHE_TAGS.USERS] }
        );

        return value;
    } catch {
        return fallbackUser;
    }
});

export async function getCurrentUser() {
    return getCachedCurrentUser();
}

async function getUserPermissions() {
    const user = await getCurrentUser();

    // ROOT users should always have access to all tabs
    if (user?.role === 'ROOT') {
        return DEFAULT_PERMISSIONS['ROOT'] || [];
    }

    // If user has custom permissions, use those
    if (user?.permissions && user.permissions.length > 0) {
        return user.permissions;
    }

    // Otherwise, use default permissions for their role
    const rolePermissions = user ? DEFAULT_PERMISSIONS[user.role] : undefined;
    if (rolePermissions && rolePermissions.length > 0) {
        return rolePermissions;
    }

    // Last resort: if the public.User row is gone or has an unknown role
    // (e.g. data was erased in Supabase), keep the navigation usable instead
    // of rendering an empty sidebar. Route access is still gated by Supabase
    // Auth in middleware; these permissions only drive which tabs are shown.
    return DEFAULT_PERMISSIONS['ROOT'] || [];
}

export async function getMenuItemsForUser() {
    const permissions = await getUserPermissions();

    const allMenuItems = [
        { to: '/dashboard', permission: 'dashboard', translationKey: 'dashboard' },
        { to: '/sales', permission: 'sales', translationKey: 'sales' },
        { to: '/stocktake', permission: 'stocktake', translationKey: 'stocktake' },
        { to: '/movements', permission: 'movements', translationKey: 'movements' },
        { to: '/incoming', permission: 'movements', translationKey: 'incoming' },
        { to: '/suppliers', permission: 'movements', translationKey: 'suppliers' },
        { to: '/suppliers/incoming', permission: 'movements', translationKey: 'supplier_receipts' },
        { to: '/suppliers/payables', permission: 'movements', translationKey: 'supplier_payables' },
        { to: '/pricing', permission: 'products', translationKey: 'pricing' },
        { to: '/products', permission: 'products', translationKey: 'products' },
        { to: '/invoices', permission: 'invoices', translationKey: 'invoices' },
        { to: '/refunds', permission: 'invoices', translationKey: 'refunds' },
        { to: '/customers', permission: 'customers', translationKey: 'customers' },
        { to: '/analytics', permission: 'dashboard', translationKey: 'analytics' },
        { to: '/profits', permission: 'profits', translationKey: 'profits' },
        { to: '/staff-sales', permission: 'staff_sales', translationKey: 'staff_sales' },
        { to: '/logs', permission: 'logs', translationKey: 'logs' },
        { to: '/users', permission: 'users', translationKey: 'users' },
        { to: '/expenses', permission: 'expenses', translationKey: 'expenses' },
    ];

    return allMenuItems.filter(item => permissions.includes(item.permission));
}
