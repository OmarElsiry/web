'use client';

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { confirmLoss, useUnsavedChanges } from '@/lib/use-unsaved-changes';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const surface = 'dialog,[role="dialog"],.fixed.inset-0:not(.h-dvh),[data-draft-scope]';
const dismiss = /^(cancel|discard|close|go back|back|إلغاء|الغاء|إغلاق|اغلاق|رجوع|تجاهل|تراجع)$/i;

function editable(node:EventTarget|null): node is Field {
  if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement)) return false;
  if (node.matches(':disabled,[readonly],[type=hidden],[type=search],[inputmode=search],[role=searchbox]')) return false;
  if (node.closest('[data-draft-ignore],[role=search]')) return false;
  return !/search|بحث|ابحث/i.test(node.getAttribute('placeholder') || '');
}

function valueOf(field:Field) {
  if (field instanceof HTMLInputElement && ['radio','checkbox'].includes(field.type)) return String(field.checked);
  return field.value;
}

function scopeOf(node:Element) {
  return node.closest(surface) || node.closest('form');
}

function isDismissal(node:Element) {
  if (node.matches('[data-discard],.fixed.inset-0,[aria-hidden=true].fixed')) return true;
  const button = node.closest('button,[role=button]');
  if (!button) return false;
  const name = button.getAttribute('aria-label') || button.textContent?.trim() || '';
  return dismiss.test(name) || Boolean(button.querySelector('.lucide-x,.lucide-arrow-left,.lucide-arrow-right') && !name);
}

function stop(event:Event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

// Watch the document so portals, sheets and lazy-loaded forms are covered too.
// Field values are kept in memory only, never in persistent browser storage.
export function DraftGuard() {
  const locale=useLocale();
  const [dirty,setDirty]=useState(false);
  useUnsavedChanges(dirty,locale);
  useEffect(()=>{
    const original=new WeakMap<Field,string>();
    const changed=new Set<Field>();
    function remember(event:Event) {
      const node=event.target;
      if (editable(node) && !changed.has(node)) original.set(node,valueOf(node));
    }
    function cleanup() {
      for (const node of changed) {
        if (!node.isConnected || node.closest('[hidden],dialog:not([open])')) changed.delete(node);
      }
      setDirty(changed.size>0);
    }
    function track(event:Event) {
      const node=event.target;
      if (!editable(node) || !scopeOf(node)) return;
      if (original.get(node)===valueOf(node)) changed.delete(node);
      else changed.add(node);
      cleanup();
    }
    function review(event:Event) {
      if (!changed.size || !(event.target instanceof Element)) return;
      if (event instanceof KeyboardEvent && event.key!=='Escape') return;
      if (event.type==='click' && !isDismissal(event.target)) return;
      const scope=scopeOf(event.target);
      const wrapper=scope?.parentElement;
      const owner=scope?.matches('[aria-hidden=true]') ? wrapper : scope;
      if (owner && ![...changed].some(node=>owner.contains(node))) return;
      if (!confirmLoss(locale)) stop(event);
    }
    const observer=new MutationObserver(()=>{ if (changed.size) cleanup(); });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open']});
    const handlers:[string,(event:Event)=>void][]=[
      ['focusin',remember],['pointerdown',remember],['beforeinput',remember],
      ['input',track],['change',track],['click',review],['keydown',review],['cancel',review],
    ];
    for (const [name,fn] of handlers) window.addEventListener(name,fn,true);
    return ()=>{
      observer.disconnect();
      for (const [name,fn] of handlers) window.removeEventListener(name,fn,true);
    };
  },[locale]);
  return null;
}
