import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';

export async function runOrderRpc<T extends object>(
  args: { p_actor: string; p_payload: object | null } & (
    | { p_kind: 'sale' | 'supplier'; p_id: string; p_operation: string; payment?: never }
    | { p_kind?: undefined; payment?: true }
  ),
): Promise<T | { error: string }> {
  if (getDatabaseTransportMode() === 'supabase-https') {
    const client = await createAdminClient();
    const { payment, ...payload } = args;
    const createCommand = payment ? 'post_customer_payment' : 'create_sale_order';
    const name = args.p_kind ? 'manage_order_draft' : createCommand;
    const { data, error } = await client.rpc(name, payload);
    if (error) throw new Error(error.message);
    return data;
  }

  const payload = JSON.stringify(args.p_payload);
  const prisma = getPrisma();
  let rows;
  if (args.p_kind) {
    rows = await prisma.$queryRaw<{ result: T | { error: string } }[]>`
        SELECT public.manage_order_draft(
          ${args.p_actor}::text, ${args.p_kind}::text, ${args.p_id}::text, ${args.p_operation}::text, ${payload}::jsonb
        ) AS result`;
  } else if (args.payment) {
    rows = await prisma.$queryRaw<{ result: T | { error: string } }[]>`
          SELECT public.post_customer_payment(${args.p_actor}::text, ${payload}::jsonb) AS result`;
  } else {
    rows = await prisma.$queryRaw<{ result: T | { error: string } }[]>`
        SELECT public.create_sale_order(${args.p_actor}::text, ${payload}::jsonb) AS result`;
  }
  return rows[0].result;
}
