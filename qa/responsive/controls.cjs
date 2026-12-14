// Smoke-test rendered controls on loopback only. A successful click is not
// evidence of a persisted transaction. Transactional checks live in run.cjs.
const {appendFileSync}=require('node:fs');
const assert=require('node:assert/strict');

function log(data){
 if(data.actual==='fail')process.exitCode=1;
 appendFileSync(process.env.ZONE_CONTROL_LOG,JSON.stringify(data)+'\n');
}
async function draft(page,root,details){
 const input=root.locator('input:visible:not([type=hidden],[type=password],[type=file],[type=checkbox],[type=radio],[type=date],[type=datetime-local],[type=search],[inputmode=search],[disabled],[readonly]),textarea:visible:not([readonly],[disabled])').first();
 const close=root.getByRole('button',{name:/^(close|cancel|discard|go back)$/i}).first();
 if(!await input.isVisible()||!await close.isVisible())return;
 if(/search/i.test(await input.getAttribute('placeholder')||''))return;
 const value=(await input.getAttribute('type'))==='number'?'17':'draft test';
 await input.fill(value);
 const actual=await input.inputValue();
 if(!actual)return;
 let answer='';
 page.once('dialog',async d=>{answer=d.message();await d.dismiss()});
 await close.click({timeout:2000});
 const retained=await input.isVisible()&&await input.inputValue()===actual;
 log({...details,action:'draft',expected:'prompt and retain',actual:retained&&/unsaved changes/i.test(answer)?'pass':'fail'});
 page.removeAllListeners('dialog');
 if(retained){
  page.once('dialog',async d=>d.accept());
  await close.click({timeout:2000});
  await root.waitFor({state:'hidden',timeout:2000});
  log({...details,action:'discard',actual:'pass'});
 }
}
async function exercise(page,panel,details){
 const buttons=panel.locator('button:visible');
 const overlay=page.locator('dialog[open], [role=dialog]:visible, .fixed.inset-0:not(.h-dvh):visible').last();
 const url=page.url();
 const load=async()=>{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await panel.waitFor({state:'attached'});
  await page.waitForLoadState('networkidle',{timeout:3500}).catch(()=>{});
 };
 await page.waitForLoadState('networkidle',{timeout:3500}).catch(()=>{});
 const list=await buttons.evaluateAll(els=>els.map(el=>({name:el.getAttribute('aria-label')||el.title||el.innerText.trim(),disabled:el.disabled||el.getAttribute('aria-disabled')==='true'})));
 let restore=false;
 for(const [index,{name,disabled}] of list.entries()){
  const detail={...details,name,index};
  if(disabled){log({...detail,action:'disabled',actual:'disabled'});continue;}
  try{
   if(restore)await load();
   restore=false;
   let button=buttons.nth(index);
   // content-visibility:auto removes off-screen rows from :visible during scroll.
   const userAction=details.app==='mobile' && details.route==='users' && /^(Edit|Delete) /.test(name);
   if(userAction){
    button=panel.locator('button[aria-label="'+name+'"]');
    await button.scrollIntoViewIfNeeded();
   }
   const current=await buttons.evaluateAll((els,i)=>{
    const el=els[i];
    return el&&(el.getAttribute('aria-label')||el.title||el.innerText.trim());
   },index);
   if(!userAction && current!==name){
    await load();
    assert.equal(await button.evaluate(el=>el.getAttribute('aria-label')||el.title||el.innerText.trim(),{timeout:1700}),name);
   }
   page.removeAllListeners('dialog');
   page.on('dialog',d=>d.dismiss());
   await button.click({timeout:5000});
   log({...detail,action:'click',expected:'clickable',actual:'pass'});
   await page.waitForTimeout(120);
   if(page.url()!==url){restore=true;continue;}
   if(await overlay.isVisible()){
    restore=true;
    page.removeAllListeners('dialog');
    await draft(page,overlay,detail);
   }else if(await buttons.count()!==list.length)restore=true;
  }catch(e){
   log({...detail,action:'inspect',actual:'fail',reason:e.message.slice(0,230)});
   restore=true;
  }
 }
}
module.exports={exercise};
