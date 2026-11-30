'use client';

import { createBrowserClient } from '@supabase/ssr';

function normalizeOrigin(raw?: string): string {
  if (!raw) return '';
  try {
    return new URL(raw.trim()).origin;
  } catch {
    return raw.trim();
  }
}

export function createClient() {
  const supabaseUrl = normalizeOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  return createBrowserClient(supabaseUrl, supabaseKey);
}
