export type Entry = {
  id:string; at:string; actor:string; label:string; doc:string; note?:string; origin?:string;
  delta:number; before:number; after:number; allocation?:{id:string;amount:number}[]; outstanding?:number; undo?:string; total?:number; paid?:number;
};
export type Ledger={balance:number; editable:boolean; name:string; rows:Entry[]};
export type Change = {seq:number;actor:string;username:string;entity:string;ref:string;origin:string;note:string;recorded:string;kind:string;before_row:Record<string,unknown>|null;after_row:Record<string,unknown>|null;undo_of:number|null};
export type JournalPage={changes:Change[]};
export type EditorData={records:{id:string;name:string;fields:Record<string,string|number|null>;version:string}[]};
export function parseMoney(value:string) {
  const raw=value.trim().replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))).replace('٫','.');
  return /^\d{1,13}(\.\d{1,2})?$/.test(raw) && Number(raw)<=1e12 ? Number(raw) : NaN;
}
export const money=(v:number)=>new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v);
export const cairo=(date:string,ar:boolean)=>new Date(/Z$|[+-]\d\d:\d\d$/.test(date)?date:date+'Z').toLocaleString(ar?'ar-EG':'en-GB',{timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:'medium'});

// Explain the effective statement, using integer cents. A returned line reduces
// its own invoice. Standalone payments settle oldest outstanding obligations.
export function allocate(rows:Entry[]) {
  const debts:{id:string;left:number}[]=[];
  let credit=0;
  const payments=new Map<string,{id:string;amount:number}[]>();
  const cents=(n:number)=>Math.round(n*100);
  function add(id:string,amount:number){
    const consumed=Math.min(credit,amount);
    credit-=consumed;
    debts.push({id,left:amount-consumed});
  }
  const opening=cents(rows[0]?.before||0);
  if(opening>0) add('opening',opening);
  else credit=-opening;
  for (const r of rows) {
    const delta=cents(r.delta);
    if(delta>0) { add(r.label==='SUPPLIER_SUPPLY'?r.doc:r.id,delta);continue; }
    if(!delta) continue;
    const {parts,rest}=applyCredit(debts,r,delta);
    credit+=rest;
    if(r.label.endsWith('_PAYMENT'))payments.set(r.id,parts);
  }
  return {payments,remaining:new Map(debts.map(d=>[d.id,d.left/100]))};
}

function applyCredit(debts:{id:string;left:number}[],r:Entry,delta:number){
    let rest=-delta;
    const parts=[];
    const targeted=r.label==='REFUND'||r.label==='SUPPLIER_RETURN';
    // Apply a linked credit to its own document first. If it already
    // settled, the excess still reduces the account's oldest open debt.
    const ordered = targeted
      ? [...debts.filter(d=>d.id===r.doc), ...debts.filter(d=>d.id!==r.doc)]
      : debts;
    for (const debt of ordered){
      if (!rest) break;
      if(!debt.left) continue;
      const portion=Math.min(rest,debt.left);
      debt.left-=portion;
      rest-=portion;
      parts.push({id:debt.id,amount:portion/100});
    }
    if(rest) parts.push({id:'unassigned',amount:rest/100});
    return {parts,rest};
}
