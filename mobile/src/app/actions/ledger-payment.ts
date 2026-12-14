'use server';
import { getCurrentUser } from './permissions';
import { runOrderRpc } from '@/lib/order-rpc';
import { appCache,CACHE_TAGS } from '@/lib/cache';
import { revalidatePath } from 'next/cache';

export async function runPayment(data:{customerId:string;amount:number;method:string;notes?:string;requestId:string;previousBalance:number}){
  const actor=await getCurrentUser();
  if(!actor || !data.requestId || !Number.isFinite(data.amount) || Math.round(data.amount*100)/100!==data.amount)
    return {error:'invalid_order'};
  try {
    const result=await runOrderRpc<{customerId:string;customerName:string;previousBalance:number;amountPaid:number;
      remainingBalance:number;method:'CASH'|'INSTAPAY'|'TRANSFER'|'OTHER';notes:string;isFullSettlement:boolean}>({
        payment:true,p_actor:actor.id,p_payload:{...data,notes:data.notes||'',origin:'mobile'}
      });
    if(!('error' in result)){
      appCache.invalidateTags(Object.values(CACHE_TAGS));
      revalidatePath('/[locale]','layout');
    }
    return result;
  }catch{return {error:'unknown'};}
}
