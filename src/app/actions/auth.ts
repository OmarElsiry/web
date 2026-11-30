'use server';

import { createClient } from '@/lib/supabase/server';
import { ensureAuthUserProfile } from '@/lib/supabase/user-sync';

export async function getCurrentUser() {
    const supabase = await createClient();
    const { data: { user: authUser } } = await supabase.auth.getUser();

    if (!authUser) return null;

    return ensureAuthUserProfile(authUser);
}

export async function signOut(): Promise<{ success: boolean }> {
    const supabase = await createClient();
    await supabase.auth.signOut();
    return { success: true };
}

export async function login(formData: FormData): Promise<{ success?: boolean; error?: string }> {
    const email = String(formData.get('email') || '').trim();
    const password = String(formData.get('password') || '');

    if (!email || !password) {
        return { error: 'Email and password are required.' };
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
        email,
        password
    });

    if (error) {
        return { error: error.message };
    }

    return { success: true };
}
