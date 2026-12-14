'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import { useLocale } from 'next-intl';
import { journal } from '@/app/actions/journal';
import { runPayment } from '@/app/actions/ledger-payment';
import { type Ledger, type Entry, allocate, money, parseMoney, cairo } from '@/lib/ledger';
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

export function AccountLedger({kind,id,balance,onChange}:{kind:'customer'|'supplier';id:string;balance:number;onChange:()=>void}) {
  const locale=useLocale(), ar=locale==='ar', lang=ar?0:1;
  const [account,setAccount]=useState<Ledger>();
  const [mode,setMode]=useState(''), [amount,setAmount]=useState(''), [reason,setReason]=useState('0');
  const [notes,setNotes]=useState(''), [method,setMethod]=useState('CASH');
  const [reversal,setReversal]=useState<Entry>();
  const [busy,setBusy]=useState(false), [message,setMessage]=useState('');
  const [open,setOpen]=useState(false), [loaded,setLoaded]=useState(false);
  const intent=useIntent();
  const confirmDiscard=useUnsavedChanges(Boolean(mode && (amount || notes || reversal)),locale);
  const reload=useCallback(async()=>{
    const data=await journal(kind,id);
    if ('rows' in data) setAccount(data);
    else setMessage(ar?'تعذّر تحميل كشف الحساب. راجع الصلاحيات وأعد المحاولة.':'Unable to load ledger. Check access and retry.');
    setLoaded(true);
  },[kind,id,ar]);
  useEffect(()=>{void reload()},[reload,balance]);
  const entries=account?.rows;
  const {payments,remaining}=useMemo(()=>allocate(entries||[]),[entries]);
  const reversed=new Set(entries?.map(r=>r.undo));
  const [basis,setBasis]=useState(balance);
  const current=mode?basis:account?.balance??balance, input=parseMoney(amount);
  const target=mode==='zero'?0:mode==='undo'?current-(reversal?.delta??0):mode==='set'?input:
    current+(mode==='add'?1:-1)*input;
  const value=Math.round(target*100)/100;
  const delta=Math.round((value-current)*100)/100;
  const valid=Number.isFinite(value)&&value>=0&&value<=1e12&&delta!==0&&
    (mode==='pay'||reason!=='8'||notes.trim().length>0);
  function begin(next:string,entry?:Entry) {
    setBasis(account?.balance??balance); setMessage(''); setAmount('');setReason('0');setNotes('');setReversal(entry);setMode(next);
  }
  async function save(){
    if(!valid||busy)return;
    if(!window.confirm((ar?'تأكيد تغيير الرصيد؟ ':'Confirm balance change? ')+money(current)+' → '+money(value)))return;
    setBusy(true);
    const note=[mode==='undo'?(ar?'عكس تسوية':'Reversal'):mode==='pay'?'':reasons[+reason][lang],notes.trim()].filter(Boolean).join(' • ');
    const payload={expected:current,value,note,undo:reversal?.id};
    const requestId=intent.id([kind,id,mode,payload,method]);
    try {
      const res=mode==='pay'?await runPayment({customerId:id,amount:input,method,notes,previousBalance:current,requestId}):
        await journal(kind,id,{...payload,requestId});
      if('error' in res){
        if(res.error==='balance_changed'){
          begin('');await reload();onChange();
          setMessage(ar?'تغير الرصيد. راجع أحدث قيمة قبل التعديل.':'Balance changed. Review before editing again.');
        } else setMessage(ar?'لم يتأكد الحفظ. راجع الحساب والصلاحيات قبل المحاولة بنفس البيانات.':'Save unconfirmed. Review access and history before retrying unchanged.');
      } else {
        intent.done(); begin('');setOpen(true);
        setMessage(ar?'تم حفظ الحركة':'Entry saved');await reload();onChange();
      }
    } finally {setBusy(false)}
  }
  return <section data-testid="account-ledger" className="min-w-0 space-y-3 rounded-2xl border border-neutral-300 p-3 text-sm dark:border-neutral-700">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button className={btn} type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{ar?'كشف الحركات وتوزيع الدفعات':'Ledger & allocations'} {open?'−':'+'}</button>
      {account?.editable&&!mode&&<button data-testid="adjust-balance" className={primary} type="button" onClick={()=>begin('set')}>{ar?'تعديل الرصيد':'Adjust balance'}</button>}
      {'mobile'.startsWith('mobile')&&kind==='customer'&&current>0&&account&&!mode&&<button type="button" className={btn} onClick={()=>begin('pay')}>{ar?'تسجيل دفعة':'Record payment'}</button>}
      {!account&&loaded&&<button type="button" className={btn} onClick={()=>void reload()}>{ar?'إعادة المحاولة':'Retry'}</button>}
    </div>
    {mode&&<fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl bg-neutral-100 p-3 dark:bg-neutral-800">
      <legend className="font-bold">{account?.name} · {ar?'الرصيد الحالي':'Current balance'} <bdi>{money(current)}</bdi></legend>
      {mode!=='pay'&&mode!=='undo'&&<select aria-label={ar?'طريقة التعديل':'Adjustment mode'} className={field} value={mode} onChange={e=>setMode(e.target.value)}>
        <option value="set">{ar?'تحديد الرصيد الجديد':'Set new balance'}</option>
        <option value="add">{ar?'زيادة مبلغ':'Increase by'}</option>
        <option value="subtract">{ar?'خصم مبلغ':'Decrease by'}</option>
        <option value="zero">{ar?'تصفير الرصيد':'Clear balance'}</option>
      </select>}
      {mode==='undo'&&<p>{ar?'عكس التسوية':'Reverse adjustment'} <bdi>{reversal?.id}</bdi></p>}
      {!['zero','undo'].includes(mode)&&<label className="block">{ar?'المبلغ':'Amount'}<input className={field} inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
      {mode==='pay'?<select aria-label={ar?'طريقة الدفع':'Payment method'} className={field} value={method} onChange={e=>setMethod(e.target.value)}>
        <option value="CASH">{ar?'نقدًا':'Cash'}</option><option value="INSTAPAY">InstaPay</option>
        <option value="TRANSFER">{ar?'تحويل':'Transfer'}</option><option value="OTHER">{ar?'أخرى':'Other'}</option>
      </select>:<>
        <p>{ar?'التسوية تغيّر المديونية فقط ولا تسجّل قبضًا أو صرفًا.':'Adjustments change debt only. They do not record money received or paid.'}</p>
        {mode!=='undo'&&<label className="block">{ar?'سبب التعديل':'Reason'}<select className={field} value={reason} onChange={e=>setReason(e.target.value)}>{reasons.map((r,i)=><option key={i} value={i}>{r[lang]}</option>)}</select></label>}
      </>}
      <label className="block">{ar?'ملاحظات':'Notes'}<input className={field} maxLength={300} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      {Number.isFinite(value)&&<p className="break-words font-bold">{ar?'الرصيد الجديد':'New balance'} <bdi>{money(value)}</bdi> · {ar?'الفرق':'Change'} <bdi>{money(delta)}</bdi></p>}
      {value<0&&<p role="alert">{ar?'راجع الحركات اللاحقة. الرصيد الناتج سالب.':'Review later entries. Result would be negative.'}</p>}
      <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={!valid||busy} onClick={()=>void save()}>{busy?'…':ar?'حفظ الحركة':'Save entry'}</button>
      <button type="button" className={btn} onClick={()=>{if(confirmDiscard())begin('')}}>{ar?'إلغاء':'Cancel'}</button></div>
    </fieldset>}
    {message&&<p role="status">{message}</p>}
    {open&&account&&<div className="space-y-2">
      <p className="text-xs">{ar?'حركات الحساب الفعّالة بتوقيت القاهرة، والأحدث أولاً. توزيع الدفعات على الأقدم محسوب من السجل المتاح.':'Active entries, newest first in Cairo time. Oldest-first allocation reconstructed from available records.'}</p>
      <strong>{ar?'الرصيد الآن':'Balance now'} <bdi>{money(current)}</bdi></strong>
      {account.rows.slice().reverse().map(r=><article className="min-w-0 space-y-1 break-words rounded-xl border border-neutral-300 p-3 dark:border-neutral-700" key={r.label+r.id}>
        <div className="flex flex-wrap justify-between gap-1"><strong>{r.undo?(ar?'عكس تسوية':'Reversal'):titles[r.label]?.[lang]||r.label}</strong><bdi>{r.delta>0?'+':''}{money(r.delta)}</bdi></div>
        <div>{ar?'قبل':'Before'} <bdi>{money(r.before)}</bdi> · {ar?'بعد':'After'} <bdi>{money(r.after)}</bdi></div>
        <div className="text-xs">{cairo(r.at,ar)} · {r.actor} {r.origin}</div>
        <div className="break-all text-xs" dir="ltr">#{r.id}</div>
        {r.total!=null&&<div>{ar?'الإجمالي':'Total'} {money(r.total)} {r.paid!=null&&<>{ar?'المدفوع':'Paid'} {money(r.paid)}</>}</div>}
        {r.note&&<p>{r.note==='legacy'?(ar?'مرتجع قديم، راجع أثره يدويًا':'Legacy refund, verify allocation'):r.note}</p>}
        {r.doc!==r.id&&<p className="break-all">{ar?'الأصل':'Source'} #{r.doc}</p>}
        {r.label==='SALE'&&<p>{ar?'المتبقي المقدّر':'Estimated outstanding'} {money(remaining.get(r.id)||0)}</p>}
        {payments.get(r.id)?.map(a=><div className="break-all text-xs" key={a.id}>{a.id==='opening'?(ar?'رصيد افتتاحي':'Opening balance'):a.id==='unassigned'?(ar?'غير موزع':'Unassigned'):'#'+a.id} · {money(a.amount)}</div>)}
        {account.editable&&r.label.endsWith('_ADJUSTMENT')&&!r.undo&&(reversed.has(r.id)?<small>{ar?'تم العكس':'Reversed'}</small>:<button type="button" disabled={busy||!!mode} className={btn} onClick={e=>{begin('undo',r);e.currentTarget.closest('section')?.scrollIntoView()}}>{ar?'عكس التسوية':'Reverse adjustment'}</button>)}
      </article>)}
      <p>{ar?'رصيد بداية السجل المتاح':'Opening balance'} <bdi>{money(account.rows[0]?.before??current)}</bdi></p>
    </div>}
  </section>
}
