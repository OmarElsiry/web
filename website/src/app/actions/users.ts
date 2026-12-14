/* eslint-disable @typescript-eslint/no-explicit-any */
'use server';

import { getWriteActor, writeAs } from '@/lib/write-actor';
import { canManageStaff, parseStaffAccess } from '@/lib/staff-access';
import getPrisma from '@/lib/prisma';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function getUsers() {
    const key = buildCacheKey({ namespace: 'actions:users:list' });
    const { value } = await appCache.getOrSet(
        key,
        async () => {
            const prisma = getPrisma();
            return prisma.user.findMany({
                orderBy: { createdAt: 'desc' },
                select: {
                    id: true,
                    username: true,
                    name: true,
                    role: true,
                    phone: true,
                    address: true,
                    permissions: true,
                    createdAt: true,
                }
            });
        },
        { ttlMs: 45_000, tags: [CACHE_TAGS.USERS] }
    );
    return value;
}

async function staffEditor(id: string) {
    const actor = await getWriteActor('users');
    if (!actor || !id || actor.id === id) return null;
    const target = await getPrisma().user.findUnique({
        where: { id }, select: { role: true, permissions: true },
    });
    if (!target || target.role === 'ROOT' || !canManageStaff(actor, target)) return null;
    return actor;
}

export async function deleteUser(id: string) {
    const actor = await staffEditor(id);
    if (!actor) return { error: 'This account cannot be deleted.' };
    const supabase = await createAdminClient();

    // 1. Delete from Supabase Auth
    const { error: authError } = await supabase.auth.admin.deleteUser(id);
    if (authError) {
        return { error: authError.message };
    }

    // 2. Delete from public table
    await writeAs(actor.id, tx => tx.user.delete({ where: { id }, select: { id: true } }));

    appCache.invalidateTags([CACHE_TAGS.USERS]);
    revalidatePath('/users');
    return { success: true };
}

export async function createUser(formData: FormData) {
    const email = formData.get('email') as string;
    const password = formData.get('password') as string;
    const username = formData.get('username') as string;
    const name = formData.get('name') as string;
    const phone = formData.get('phone') as string | null;
    const address = formData.get('address') as string | null;
    const actor = await getWriteActor('users');
    const access = parseStaffAccess(formData);
    if (!actor || !access || !canManageStaff(actor, access)) return { error: 'Invalid or unauthorized staff access.' };
    const { role, permissions } = access;

    const supabase = await createAdminClient();

    // 1. Create in Supabase Auth
    const { data: { user }, error: authError } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true
    });

    if (authError || !user) {
        return { error: authError?.message || 'Failed to create user' };
    }

    // 2. Create in public table
    await writeAs(actor.id, tx => tx.user.create({
        select: { id: true },
        data: {
            id: user.id,
            username,
            // eslint-disable-next-line sonarjs/no-hardcoded-passwords -- sentinel value; Supabase Auth manages actual auth
            password: 'EXTERNAL_AUTH', // Password is managed by Supabase Auth
            role,
            name,
            phone: phone || null,
            address: address || null,
            permissions,
        }
    }));

    appCache.invalidateTags([CACHE_TAGS.USERS]);
    revalidatePath('/users');
    return { success: true };
}

export async function updateUser(id: string, formData: FormData) {
    const name = formData.get('name') as string;
    const phone = formData.get('phone') as string | null;
    const address = formData.get('address') as string | null;
    const actor = await staffEditor(id);
    const access = parseStaffAccess(formData);
    if (!actor || !access || !canManageStaff(actor, access)) return { error: 'Invalid or unauthorized staff access.' };
    const { role, permissions } = access;

    try {
        await writeAs(actor.id, tx => tx.user.update({
            where: { id },
            select: { id: true },
            data: {
                role,
                name,
                phone: phone || null,
                address: address || null,
                permissions,
            }
        }));

        appCache.invalidateTags([CACHE_TAGS.USERS]);
        revalidatePath('/users');
        return { success: true };
    } catch (err: any) {
        return { error: err.message || 'Failed to update user' };
    }
}
