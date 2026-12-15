import type { NextRequest } from 'next/server';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { backupQuery, writeBackup } from '@/lib/business-backup';
import { checkApiRateLimit, requireApiAuth, SlidingWindowRateLimiter } from '@/lib/security';

export const maxDuration = 120;
const limiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 3 });

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;
  const db = getPrisma();
  const owner = await db.user.findUnique({ where: { id: auth.userId }, select: { role: true } });
  if (owner?.role !== 'ROOT') return new Response(null, { status: 403 });
  const rate = checkApiRateLimit(request, 'backup', limiter);
  if (!rate.allowed) return rate.response;
  if (getDatabaseTransportMode() !== 'postgres-pg') return new Response(null, { status: 503 });

  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = stream.writable.getWriter();
  const encoder = new TextEncoder();
  // A single snapshot keeps invoice lines, payments and stock consistent.
  void db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
    await writeBackup(async function* (table) {
      await tx.$executeRawUnsafe(backupQuery(table));
      for (;;) {
        const rows = await tx.$queryRawUnsafe<{ row: string }[]>('FETCH FORWARD 250 FROM backup_rows');
        for (const { row } of rows) yield row;
        if (rows.length < 250) break;
      }
      await tx.$executeRawUnsafe('CLOSE backup_rows');
    }, chunk => writer.write(encoder.encode(chunk)));
  }, { isolationLevel: 'RepeatableRead', timeout: 100_000 })
    .then(() => writer.close())
    .catch(() => writer.abort(new Error('Backup incomplete')));
  return new Response(stream.readable, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="zone-business-backup.json"',
    },
  });
}
