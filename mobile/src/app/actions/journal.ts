'use server';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from './permissions';
import { appCache, CACHE_TAGS } from '@/lib/cache';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';
import { allocate } from '@/lib/ledger';
import type { Ledger, JournalPage, EditorData } from '@/lib/ledger';

type Commands = {customer: Ledger; supplier: Ledger; journal: JournalPage; editor: EditorData; expense: {id:string}};
export async function journal<K extends keyof Commands>(kind:K, id:string, data:Record<string,unknown>={}):Promise<Commands[K] | {error:string} | {saved:string}> {
  try {
    const actor = await getCurrentUser();
    if (!actor || !['customer','supplier','journal','editor','expense'].includes(kind) || typeof id!=='string' || id.length>200)
      return {error:'forbidden'};
    const input = {...data, origin:'mobile'};
    let result;
    if (getDatabaseTransportMode()==='supabase-https') {
      const admin = await createAdminClient();
      const response = await admin.rpc('zone_operations',{p_actor:actor.id,p_kind:kind,p_id:id,p_input:input});
      if (response.error) throw response.error;
      result=response.data;
    } else {
      const [row]=await getPrisma().$queryRaw<{result:Commands[K]}[]>`
        SELECT public.zone_operations(${actor.id}::text,${kind}::text,${id}::text,${JSON.stringify(input)}::jsonb) AS result`;
      result=row.result;
    }
    if (result && ('saved' in result || kind==='expense')) {
      appCache.invalidateTags(Object.values(CACHE_TAGS));
      revalidatePath('/[locale]','layout');
    }
    if (result && 'rows' in result && (kind==='customer' || kind==='supplier')) {
      const ledger = result as Ledger;
      const {payments,remaining} = allocate(ledger.rows);
      ledger.rows = ledger.rows.map(row => ({
        ...row,
        allocation: payments.get(row.id),
        outstanding: remaining.get(row.label==='SUPPLIER_SUPPLY' ? row.doc : row.id),
      }));
    }
    return result || {error:'unknown'};
  } catch { return {error:'unknown'}; }
}
