import type { Prisma } from '@/generated/client';
import { AuthorizationError } from '@/lib/errors';
import { hasBusinessPermission } from '@/lib/permissions';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createClient } from '@/lib/supabase/server';
import { createSupabasePrismaAdapter } from '@/lib/supabase/db-adapter';

type WritePermission = 'products' | 'customers' | 'movements' | 'users' | 'expenses';
type Write<T> = (database: Prisma.TransactionClient) => Promise<T>;
const origin = 'mobile';

// Do not use the UI profile's cached permissions or missing-profile defaults for writes.
export async function getWriteActor(permission: WritePermission) {
  const auth = await createClient();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user) return null;
  const actor = await getPrisma().user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true, permissions: true },
  });
  if (!actor || actor.role === 'READ_ONLY' || !hasBusinessPermission(actor, permission)) return null;
  return actor;
}

// Server-only. The id must come from verified Auth or the persisted actor profile.
// Never install request-specific headers on the shared adapter or connection pool.
export async function writeAs<T>(actorId: string, write: Write<T>): Promise<T> {
  if (getDatabaseTransportMode() === 'supabase-https') {
    return write(createSupabasePrismaAdapter(process.env, { actorId, origin }));
  }
  return getPrisma().$transaction(async tx => {
    await tx.$queryRaw`SELECT set_config('zone.actor', ${actorId}::text, true) AS actor, set_config('zone.origin', ${origin}::text, true) AS origin`;
    return write(tx);
  }, { timeout: 15_000 });
}

export async function authorizedWrite<T>(permission: WritePermission, write: Write<T>): Promise<T> {
  const actor = await getWriteActor(permission);
  if (!actor) throw new AuthorizationError();
  return writeAs(actor.id, write);
}
