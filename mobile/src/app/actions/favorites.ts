'use server';

import { getCurrentUser } from './permissions';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';

type Result = { ids: string[] } | { error: string };

export async function syncFavorites(owner: string, changes: Record<string,boolean>, legacy: string[]): Promise<Result> {
  const user = await getCurrentUser();
  if (!user || user.id !== owner) return { error: 'forbidden' };
  if (getDatabaseTransportMode() === 'supabase-https') {
    const client = await createAdminClient();
    const { data, error } = await client.rpc('sync_sale_favorites', {
      p_actor: user.id, p_changes: changes, p_import: legacy,
    });
    return error ? { error: 'unavailable' } : data;
  }
  const [row] = await getPrisma().$queryRaw<{result:Result}[]>`
    SELECT public.sync_sale_favorites(${user.id}::text,${JSON.stringify(changes)}::jsonb,${JSON.stringify(legacy)}::jsonb) result`;
  return row.result;
}
