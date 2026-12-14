'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useLocale } from 'next-intl';
import { journal } from '@/app/actions/journal';
import { runPayment } from '@/app/actions/ledger-payment';
import { type Ledger, type Entry, money, parseMoney, cairo } from '@/lib/ledger';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { useIntent } from '@/lib/use-intent';

const reasons = [
  ['تصحيح خطأ إدخال','Entry correction'],['تسوية حساب','Agreed settlement'],['إعفاء من المديونية','Debt waiver'],
  ['خصم استثنائي','Special discount'],['رصيد افتتاحي','Opening balance'],['تصحيح بيانات قديمة','Historical correction'],
  ['تصحيح توريد','Receipt correction'],['تصحيح دفعة','Payment correction'],['سبب آخر','Other']
];
const titles:Record<string,string[]> = {
  SALE:['فاتورة بيع','Sale'], REFUND:['مرتجع','Refund'], CUSTOMER_PAYMENT:['دفعة عميل','Payment'],
  SUPPLIER_SUPPLY:['توريد','Receipt'], SUPPLIER_PAYMENT:['دفعة مورد','Supplier payment'],SUPPLIER_RETURN:['رد للمورد','Supplier return'],
  CUSTOMER_BALANCE_ADJUSTMENT:['تسوية عميل','Adjustment'],SUPPLIER_BALANCE_ADJUSTMENT:['تسوية مورد','Adjustment']
};
const field='min-w-0 w-full rounded-lg border border-neutral-400 bg-white p-2 text-sm text-neutral-900 dark:bg-neutral-900 dark:text-white';
const btn='rounded-lg border border-neutral-400 px-3 py-2 text-sm font-bold disabled:opacity-50';
const primary='rounded-lg bg-teal-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-50';

function preview(mode:string,current:number,input:number,reversal:Entry|undefined,reason:string,notes:string) {
  let target = current - input;
  if (mode==='add') target=current+input;
  if (mode==='set') target=input;
  if (mode==='zero') target=0;
  if (mode==='undo') target=current-(reversal?.delta??0);
  const value=Math.round(target*100)/100;
  const delta=Math.round((value-current)*100)/100;
  const valid=Number.isFinite(value)&&value>=0&&value<=1e12&&delta!==0&&
    (mode==='pay'||reason!=='8'||notes.trim().length>0);
  return {value,delta,valid};
}

export function AccountLedger({kind,id,balance,onChange}:{kind:'customer'|'supplier';id:string;balance:number;onChange:()=>void}) {
  const locale=useLocale(), ar=locale==='ar', lang=ar?0:1;
  const label = (arabic:string, english:string) => ar ? arabic : english;
  const [account,setAccount]=useState<Ledger>();
  const [mode,setMode]=useState(''), [amount,setAmount]=useState(''), [reason,setReason]=useState('0');
  const [notes,setNotes]=useState(''), [method,setMethod]=useState('CASH');
  const [reversal,setReversal]=useState<Entry>();
  const [busy,setBusy]=useState(false), [message,setMessage]=useState('');
  const [open,setOpen]=useState(false), [loaded,setLoaded]=useState(false);
  const intent=useIntent();
  const confirmDiscard=useUnsavedChanges(Boolean(mode && (amount || notes || reversal)),locale);
  const generation=useRef(0);
  const reload=useCallback(()=>{
    const token=++generation.current;
    return journal(kind,id).then(data=>{
      if (generation.current!==token) return;
      if ('rows' in data) setAccount(data);
      else setMessage(ar?'تعذّر تحميل كشف الحساب. راجع الصلاحيات وأعد المحاولة.':'Unable to load ledger. Check access and retry.');
      setLoaded(true);
    });
  },[kind,id,ar]);
  useEffect(()=>{
    void reload();
    return ()=>{generation.current++};
  },[reload,balance]);
  const entries=account?.rows;

  const reversed=new Set(entries?.map(r=>r.undo));
  const [basis,setBasis]=useState(balance);
  const current=mode?basis:account?.balance??balance, input=parseMoney(amount);
  const {value,delta,valid}=preview(mode,current,input,reversal,reason,notes);
  function begin(next:string,entry?:Entry) {
    setBasis(account?.balance??balance); setMessage(''); setAmount('');setReason('0');setNotes('');setReversal(entry);setMode(next);
  }
  async function save(){
    if(!valid||busy)return;
    if(!window.confirm((label('تأكيد تغيير الرصيد؟ ','Confirm balance change? '))+money(current)+' → '+money(value)))return;
    setBusy(true);
    let explanation = reasons[+reason][lang];
    if (mode==='undo') explanation=label('عكس تسوية','Reversal');
    if (mode==='pay') explanation='';
    const note=[explanation,notes.trim()].filter(Boolean).join(' • ');
    const payload={expected:current,value,note,undo:reversal?.id};
    const requestId=intent.id([kind,id,mode,payload,method]);
    try {
      const res=mode==='pay'?await runPayment({customerId:id,amount:input,method,notes,previousBalance:current,requestId}):
        await journal(kind,id,{...payload,requestId});
      if('error' in res){
        if(res.error==='balance_changed'){
          begin('');await reload();onChange();
          setMessage(label('تغير الرصيد. راجع أحدث قيمة قبل التعديل.','Balance changed. Review before editing again.'));
        } else setMessage(label('لم يتأكد الحفظ. راجع الحساب والصلاحيات قبل المحاولة بنفس البيانات.','Save unconfirmed. Review access and history before retrying unchanged.'));
      } else {
        intent.done(); begin('');setOpen(true);
        setMessage(label('تم حفظ الحركة','Entry saved'));await reload();onChange();
      }
    } finally {setBusy(false)}
  }
  function renderEditor() {
    return (<fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl bg-neutral-100 p-3 dark:bg-neutral-800">
      <legend className="font-bold">{account?.name} · {label('الرصيد الحالي','Current balance')} <bdi>{money(current)}</bdi></legend>
      {mode!=='pay'&&mode!=='undo'&&<select aria-label={label('طريقة التعديل','Adjustment mode')} className={field} value={mode} onChange={e=>setMode(e.target.value)}>
        <option value="set">{label('تحديد الرصيد الجديد','Set new balance')}</option>
        <option value="add">{label('زيادة مبلغ','Increase by')}</option>
        <option value="subtract">{label('خصم مبلغ','Decrease by')}</option>
        <option value="zero">{label('تصفير الرصيد','Clear balance')}</option>
      </select>}
      {mode==='undo'&&<p>{label('عكس التسوية','Reverse adjustment')} <bdi>{reversal?.id}</bdi></p>}
      {!['zero','undo'].includes(mode)&&<label className="block">{label('المبلغ','Amount')}<input className={field} inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
      {mode==='pay'?<select aria-label={label('طريقة الدفع','Payment method')} className={field} value={method} onChange={e=>setMethod(e.target.value)}>
        <option value="CASH">{label('نقدًا','Cash')}</option><option value="INSTAPAY">InstaPay</option>
        <option value="TRANSFER">{label('تحويل','Transfer')}</option><option value="OTHER">{label('أخرى','Other')}</option>
      </select>:<>
        <p>{label('التسوية تغيّر المديونية فقط ولا تسجّل قبضًا أو صرفًا.','Adjustments change debt only. They do not record money received or paid.')}</p>
        {mode!=='undo'&&<label className="block">{label('سبب التعديل','Reason')}<select className={field} value={reason} onChange={e=>setReason(e.target.value)}>{reasons.map((r,i)=><option key={i} value={i}>{r[lang]}</option>)}</select></label>}
      </>}
      <label className="block">{label('ملاحظات','Notes')}<input className={field} maxLength={300} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      {Number.isFinite(value)&&<p className="break-words font-bold">{label('الرصيد الجديد','New balance')} <bdi>{money(value)}</bdi> · {label('الفرق','Change')} <bdi>{money(delta)}</bdi></p>}
      {value<0&&<p role="alert">{label('راجع الحركات اللاحقة. الرصيد الناتج سالب.','Review later entries. Result would be negative.')}</p>}
      <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={!valid||busy} onClick={()=>void save()}>{busy?'…':label('حفظ الحركة','Save entry')}</button>
      <button type="button" className={btn} onClick={()=>{if(confirmDiscard())begin('')}}>{label('إلغاء','Cancel')}</button></div>
    </fieldset>);
  }
  return <section data-testid="account-ledger" className="min-w-0 space-y-3 rounded-2xl border border-neutral-300 p-3 text-sm dark:border-neutral-700">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button className={btn} type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{label('كشف الحركات وتوزيع الدفعات','Ledger & allocations')} {open?'−':'+'}</button>
      {account?.editable&&!mode&&<button data-testid="adjust-balance" className={primary} type="button" onClick={()=>begin('set')}>{label('تعديل الرصيد','Adjust balance')}</button>}
      {kind==='customer'&&current>0&&account&&!mode&&<button type="button" className={btn} onClick={()=>begin('pay')}>{label('تسجيل دفعة','Record payment')}</button>}
      {!account&&loaded&&<button type="button" className={btn} onClick={()=>void reload()}>{label('إعادة المحاولة','Retry')}</button>}
    </div>
    {mode&&renderEditor()}
    {message&&<p role="status">{message}</p>}
    {open&&account&&<div className="space-y-2">
      <p className="text-xs">{label('حركات الحساب الفعّالة بتوقيت القاهرة، والأحدث أولاً. توزيع الدفعات على الأقدم محسوب من السجل المتاح.','Active entries, newest first in Cairo time. Oldest-first allocation reconstructed from available records.')}</p>
      <strong>{label('الرصيد الآن','Balance now')} <bdi>{money(current)}</bdi></strong>
      {account.rows.slice().reverse().map(r=><article className="min-w-0 space-y-1 break-words rounded-xl border border-neutral-300 p-3 dark:border-neutral-700" key={r.label+r.id}>
        <div className="flex flex-wrap justify-between gap-1"><strong>{r.undo?(label('عكس تسوية','Reversal')):titles[r.label]?.[lang]||r.label}</strong><bdi>{r.delta>0?'+':''}{money(r.delta)}</bdi></div>
        <div>{label('قبل','Before')} <bdi>{money(r.before)}</bdi> · {label('بعد','After')} <bdi>{money(r.after)}</bdi></div>
        <div className="text-xs">{cairo(r.at,ar)} · {r.actor} {r.origin}</div>
        <div className="break-all text-xs" dir="ltr">#{r.id}</div>
        {r.total!=null&&<div>{label('الإجمالي','Total')} {money(r.total)} {r.paid!=null&&<>{label('المدفوع','Paid')} {money(r.paid)}</>}</div>}
        {r.note&&<p>{r.note==='legacy'?(label('مرتجع قديم، راجع أثره يدويًا','Legacy refund, verify allocation')):r.note}</p>}
        {r.doc!==r.id&&<p className="break-all">{label('الأصل','Source')} #{r.doc}</p>}
        {(r.label==='SALE'||r.label==='SUPPLIER_SUPPLY')&&<p>{label('المتبقي المقدّر','Estimated outstanding')} {money(r.outstanding||0)}</p>}
        {r.allocation?.map(a=><div className="break-all text-xs" key={a.id}>{a.id==='opening'?(label('رصيد افتتاحي','Opening balance')):a.id==='unassigned'?(label('غير موزع','Unassigned')):'#'+a.id} · {money(a.amount)}</div>)}
        {account.editable&&r.label.endsWith('_ADJUSTMENT')&&!r.undo&&(reversed.has(r.id)?<small>{label('تم العكس','Reversed')}</small>:<button type="button" disabled={busy||!!mode} className={btn} onClick={e=>{begin('undo',r);e.currentTarget.closest('section')?.scrollIntoView()}}>{label('عكس التسوية','Reverse adjustment')}</button>)}
      </article>)}
      <p>{label('رصيد بداية السجل المتاح','Opening balance')} <bdi>{money(account.rows[0]?.before??current)}</bdi></p>
    </div>}
  </section>
}
