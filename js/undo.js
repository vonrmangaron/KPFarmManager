// ── Compare feed: Undo / Redo / History (approved mockup, 2026-12-10) ──
// Every change made while Compare feed is open is recorded: test deliveries
// and test pickups (this device only) and the saved ones it can make
// (planned pickups, loads). Unlimited steps. Ctrl+Z / ⌘Z undo, Ctrl+Shift+Z
// or Ctrl+Y redo (not while typing in a box). History lists every change,
// newest first; "Go back to before this" undoes it and everything after it.
//
// Each step keeps only what changed: test deliveries per pair, test pickups
// per shed, planned pickups per shed, loads per load. A saved step is only
// put back when that thing still looks the way this step left it; if another
// device (or anything else) changed it since, that part is skipped and the
// user is told, so nobody else's entry gets overwritten.
//
// Kept on this device through a refresh until midnight (farm local time),
// for the same farm and batch. Test deliveries and test pickups are also
// kept through a refresh now (never synced; "Clear tests" still clears them).

const UNDO_KEY='pw-undo',TESTS_KEY='pw-tests';
let undoLog={farm:'',batch:'',day:'',opened:null,entries:[],pos:0}; // entries oldest first; pos = how many are in effect
let undoDepth=0,undoApplying=false,undoHistOpen=false;

function undoFarmId(){return {farm:String(syncFarmName||''),batch:String((farmData&&farmData.batchNumber)||(predState&&predState.batchNumber)||'')};}
function undoToday(){return iso(dateOnly(new Date()));}
// JSON with the 'date' fields turned back into the exact same Date
function undoRevive(s){return s==null?null:JSON.parse(s,(k,v)=>k==='date'&&typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?new Date(v):v);}
function undoDay(d){try{return d?iso(dateOnly(d)):'';}catch(e){return '';}}
// What counts as "the same" when checking for someone else's change (ignores
// field order and the small clean-ups a sync makes)
function canonLoad(l){if(!l)return 'null';const s=l.splitKg||{};return JSON.stringify([undoDay(l.date),Math.round(Number(l.plannedKg)||0),[1,2,3,4].map(g=>Math.round(Number(s[g])||0)),l.actualKg!=null?Number(l.actualKg):null,l.feedType||'',l.note||'',l.docket||'',l.received===true,JSON.stringify(l.siloFor||{})]);}
function canonPP(list){return JSON.stringify((list||[]).map(p=>[String(p.id||''),undoDay(p.date),Math.round(Number(p.birds)||0),!!p.isFinal]));}
function canonTests(list){return JSON.stringify((list||[]).map(t=>[String(t.id||''),undoDay(t.date),Number(t.amountKg)||0,Number(t.birds)||0,t.movedFromId||null]));}

function undoSnap(){
  const td={},tp={},pp={},ld={};
  [1,2,3,4].forEach(g=>{td[g]=JSON.stringify(testDeliveries[g]||[]);});
  Object.keys(testPickups||{}).forEach(k=>{tp[k]=JSON.stringify(testPickups[k]||[]);});
  ((farmData&&farmData.sheds)||[]).forEach(s=>{pp[s.id]=JSON.stringify(s.predictedPickups||[]);});
  (farmLoads||[]).forEach(l=>{ld[l.id]=JSON.stringify(l);});
  return {td,tp,pp,ld};
}
function undoDiff(a,b){
  const out={};
  ['td','tp','pp','ld'].forEach(part=>{
    const keys=new Set([...Object.keys(a[part]),...Object.keys(b[part])]);const d={};
    keys.forEach(k=>{const x=a[part][k],y=b[part][k];
      const empty=v=>v==null||v==='[]';
      if(x===y||(part!=='ld'&&empty(x)&&empty(y)))return;
      d[k]=[x==null?(part==='ld'?null:'[]'):x,y==null?(part==='ld'?null:'[]'):y];});
    if(Object.keys(d).length)out[part]=d;
  });
  return out;
}

// ── Words for each step ──
function undoShortDay(d){return d?fmtShortNoYear(d):'';}
function undoT(kg){const t=Math.round((Number(kg)||0)/100)/10;return `${t} t`;}
function undoDescribe(fn,args,ch){
  const lst=(part)=>Object.entries(ch[part]||{});
  const added=(part)=>{for(const [k,[b,a]] of lst(part)){const B=undoRevive(b)||[],A=undoRevive(a)||[];const ids=new Set(B.map(x=>x.id));const n=A.find(x=>!ids.has(x.id));if(n)return {k,item:n};}return null;};
  const removed=(part)=>{for(const [k,[b,a]] of lst(part)){const B=undoRevive(b)||[],A=undoRevive(a)||[];const ids=new Set(A.map(x=>x.id));const n=B.find(x=>!ids.has(x.id));if(n)return {k,item:n};}return null;};
  const countDiff=(part)=>lst(part).reduce((n,[k,[b,a]])=>n+Math.abs((undoRevive(b)||[]).length-(undoRevive(a)||[]).length),0);
  const ppChanged=()=>{let n=0;lst('pp').forEach(([k,[b,a]])=>{const B=undoRevive(b)||[],A=undoRevive(a)||[];const bm=new Map(B.map(p=>[p.id,canonPP([p])]));A.forEach(p=>{if(bm.get(p.id)!==canonPP([p]))n++;bm.delete(p.id);});n+=bm.size;});return n;};
  const sheds=()=>{const k=Object.keys(ch.pp||{});return `${k.length} shed${k.length===1?'':'s'}`;};
  switch(fn){
    case 'moveLoad':return ['Load moved',typeof dlLastMoveSub==='string'?dlLastMoveSub:''];
    case 'moveTestDelivery':return ['Test delivery moved',typeof dlLastMoveSub==='string'?dlLastMoveSub:''];
    case 'addTestDelivery':{const a=added('td');return ['Test delivery added',a?`${undoT(a.item.amountKg)} · ${pairLabel(Number(a.k))} · ${undoShortDay(a.item.date)}`:''];}
    case 'removeTestDelivery':{const r=removed('td');return ['Test delivery removed',r?`${undoT(r.item.amountKg)} · ${pairLabel(Number(r.k))} · ${undoShortDay(r.item.date)}`:''];}
    case 'clearTestDeliveries':{const k=Object.keys(ch.td||{})[0];const n=countDiff('td');return ['Test loads cleared',`${k?pairLabel(Number(k))+' · ':''}${n} test load${n===1?'':'s'}`];}
    case 'submitInlinePickup':{const a=added('tp');return ['Test pickup added',a?`Shed ${a.k} · ${(Number(a.item.birds)||0).toLocaleString()} birds · ${undoShortDay(a.item.date)}`:''];}
    case 'removeTestPickup':{const r=removed('tp');return ['Test pickup removed',r?`Shed ${r.k} · ${(Number(r.item.birds)||0).toLocaleString()} birds · ${undoShortDay(r.item.date)}`:''];}
    case 'clearTestPickups':{const n=countDiff('tp');return ['Test pickups cleared',`${n} test pickup${n===1?'':'s'}`];}
    case 'commitTestPickup':{const r=removed('tp');return ['Test pickup made a planned pickup',r?`Shed ${r.k} · ${(Number(r.item.birds)||0).toLocaleString()} birds · ${undoShortDay(r.item.date)}`:''];}
    case 'autoFillAllSheds':{const n=ppChanged();return ['Auto-fill pickups',`${n} planned pickup${n===1?'':'s'} changed in ${sheds()}`];}
    case 'clearAllPredictedPickups':{const n=countDiff('pp');return ['Planned pickups cleared',`${n} planned pickup${n===1?'':'s'} in ${sheds()}`];}
    case 'saveLoad':case 'deleteLoad':case 'updateLoadActual':{
      const [id,[b,a]]=lst('ld')[0]||[null,[null,null]];const B=undoRevive(b),A=undoRevive(a);const L=A||B;
      const what=!B?'Load booked':!A?'Load deleted':fn==='updateLoadActual'?'Load amount changed':'Load changed';
      if(!L)return [what,''];
      const pairs=[1,2,3,4].filter(g=>Number((L.splitKg||{})[g])>0).map(g=>pairLabel(g)).join(', ');
      const ft=(FEED_TYPES.find(f=>f.id===L.feedType)||{}).label||'';
      return [what,`${undoT(L.plannedKg)}${ft?' '+ft:''}${pairs?' · '+pairs:''} · ${undoShortDay(L.date)}`];}
  }
  return ['Change',''];
}

// ── Record ──
const UNDO_WRAP=['moveLoad','moveTestDelivery','addTestDelivery','removeTestDelivery','clearTestDeliveries','submitInlinePickup','removeTestPickup','clearTestPickups','commitTestPickup','autoFillAllSheds','clearAllPredictedPickups','saveLoad','deleteLoad','updateLoadActual'];
const UNDO_TEST_FNS=['moveTestDelivery','addTestDelivery','removeTestDelivery','clearTestDeliveries','submitInlinePickup','removeTestPickup','clearTestPickups','commitTestPickup'];
function undoWrap(name){
  const orig=window[name];if(typeof orig!=='function')return;
  window[name]=function(...args){
    if(undoApplying||undoDepth>0){return orig.apply(this,args);}
    const rec=!!(feedCompareState&&feedCompareState.modalOpen);
    const before=rec?undoSnap():null;
    undoDepth++;let out;
    try{out=orig.apply(this,args);}
    finally{
      undoDepth--;
      try{
        if(UNDO_TEST_FNS.includes(name))saveTests();
        if(rec){const ch=undoDiff(before,undoSnap());if(Object.keys(ch).length)undoPush(name,args,ch);}
      }catch(e){}
    }
    return out;
  };
}
function undoPush(fn,args,ch){
  undoCheckDay();
  const [label,sub]=undoDescribe(fn,args,ch);
  const kind=(ch.pp||ch.ld)?'saved':'test';
  undoLog.entries=undoLog.entries.slice(0,undoLog.pos);   // a new change drops the steps that were undone
  undoLog.entries.push({id:'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),at:new Date().toISOString(),label,sub,kind,ch});
  undoLog.pos=undoLog.entries.length;
  saveUndo();renderUndoBar();
}

// ── Put back ──
// dir 'undo' → put the before-version back (only if it still looks like after)
function undoApply(e,dir){
  const want=dir==='undo'?0:1,have=1-want;const skipped=[];let realChanged=false;
  const ch=e.ch;
  undoApplying=true;
  try{
    Object.entries(ch.td||{}).forEach(([g,v])=>{
      if(canonTests(testDeliveries[g]||[])!==canonTests(undoRevive(v[have])||[])){skipped.push(`test loads, ${pairLabel(Number(g))}`);return;}
      testDeliveries[g]=undoRevive(v[want])||[];});
    Object.entries(ch.tp||{}).forEach(([s,v])=>{
      if(canonTests(testPickups[s]||[])!==canonTests(undoRevive(v[have])||[])){skipped.push(`test pickups, Shed ${s}`);return;}
      testPickups[s]=undoRevive(v[want])||[];});
    Object.entries(ch.pp||{}).forEach(([s,v])=>{
      const shed=((farmData&&farmData.sheds)||[]).find(x=>String(x.id)===String(s));
      if(!shed||canonPP(shed.predictedPickups||[])!==canonPP(undoRevive(v[have])||[])){skipped.push(`planned pickups, Shed ${s}`);return;}
      shed.predictedPickups=undoRevive(v[want])||[];realChanged=true;});
    Object.entries(ch.ld||{}).forEach(([id,v])=>{
      const idx=farmLoads.findIndex(l=>String(l.id)===String(id));const cur=idx>=0?farmLoads[idx]:null;
      if(canonLoad(cur)!==canonLoad(undoRevive(v[have]))){const L=undoRevive(v[want])||undoRevive(v[have]);skipped.push(`load ${L?undoT(L.plannedKg)+' on '+undoShortDay(L.date):''}`.trim());return;}
      const nv=undoRevive(v[want]);
      if(nv&&idx>=0)farmLoads[idx]=nv;else if(nv)farmLoads.push(nv);else if(idx>=0)farmLoads.splice(idx,1);
      realChanged=true;});
  }finally{undoApplying=false;}
  if(ch.pp)saveState();
  if(ch.ld){saveFarmLoads();if(typeof updateLoadsDot==='function')updateLoadsDot();}
  if(realChanged)schedulePush();
  saveTests();
  return skipped;
}
function undoStep(dir,quiet){
  undoCheckDay();
  if(dir==='undo'&&undoLog.pos<=0){if(!quiet)showToast('Nothing to undo.');return null;}
  if(dir==='redo'&&undoLog.pos>=undoLog.entries.length){if(!quiet)showToast('Nothing to redo.');return null;}
  const e=dir==='undo'?undoLog.entries[undoLog.pos-1]:undoLog.entries[undoLog.pos];
  const skipped=undoApply(e,dir);
  undoLog.pos+=dir==='undo'?-1:1;
  saveUndo();
  if(!quiet){render();undoReport(dir,[e],skipped);}
  return {e,skipped};
}
// Go back to just before entry i (undo it and everything after it), or forward to just after it
function undoGoTo(pos){
  pos=Math.max(0,Math.min(undoLog.entries.length,pos));if(pos===undoLog.pos)return;
  const dir=pos<undoLog.pos?'undo':'redo';const done=[],skipped=[];
  while(undoLog.pos!==pos){const r=undoStep(dir,true);if(!r)break;done.push(r.e);skipped.push(...r.skipped);}
  render();undoReport(dir,done,skipped);
}
function undoReport(dir,done,skipped){
  if(!done.length)return;
  const word=dir==='undo'?'Undone':'Redone';
  const what=done.length===1?`${done[0].label}${done[0].sub?' · '+done[0].sub:''}`:`${done.length} changes`;
  if(skipped.length){
    showToast(`${word}: ${what}. Skipped ${skipped.join('; ')}: changed since (another device or another page), so it was left as it is.`,true);
    return;
  }
  undoToast(`${word}: ${what}`,dir==='undo'?'Redo':'Undo',()=>undoStep(dir==='undo'?'redo':'undo'));
}
// The app's 10-second message with one button (Redo after an undo)
function undoToast(msg,btn,fn){
  const el=document.getElementById('toast');if(!el)return;
  el.classList.remove('error');el.classList.add('has-action','show');
  el.innerHTML=`<span>${escapeHtml(msg)}</span><button type="button" class="toast-undo">${escapeHtml(btn)}</button>`;
  el.querySelector('.toast-undo').addEventListener('click',()=>{clearTimeout(toastTimer);el.classList.remove('show','has-action');fn();});
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show','has-action'),10000);
}

// ── Keep through a refresh ──
function saveUndo(){try{localStorage.setItem(UNDO_KEY,JSON.stringify(undoLog));}catch(e){}}
function undoCheckDay(){
  const id=undoFarmId(),day=undoToday();
  if(undoLog.farm!==id.farm||undoLog.batch!==id.batch||undoLog.day!==day){
    undoLog={farm:id.farm,batch:id.batch,day,opened:new Date().toISOString(),entries:[],pos:0};undoHistOpen=false;saveUndo();
  }
}
function loadUndo(){
  try{const s=JSON.parse(localStorage.getItem(UNDO_KEY)||'null');if(s&&Array.isArray(s.entries))undoLog={...undoLog,...s,pos:Math.max(0,Math.min(s.entries.length,Number(s.pos)||0))};}catch(e){}
  undoCheckDay();
}
function saveTests(){
  try{const id=undoFarmId();const has=[1,2,3,4].some(g=>(testDeliveries[g]||[]).length)||Object.values(testPickups||{}).some(l=>(l||[]).length);
    if(!has){localStorage.removeItem(TESTS_KEY);return;}
    localStorage.setItem(TESTS_KEY,JSON.stringify({farm:id.farm,batch:id.batch,td:JSON.stringify(testDeliveries),tp:JSON.stringify(testPickups)}));}catch(e){}
}
function loadTests(){
  try{const s=JSON.parse(localStorage.getItem(TESTS_KEY)||'null');if(!s)return;const id=undoFarmId();
    if(s.farm!==id.farm||s.batch!==id.batch){localStorage.removeItem(TESTS_KEY);return;}
    const td=undoRevive(s.td)||{},tp=undoRevive(s.tp)||{};
    testDeliveries={1:td[1]||[],2:td[2]||[],3:td[3]||[],4:td[4]||[]};testPickups=tp;}catch(e){}
}

// ── The bar: Undo · Redo · History ──
const UNDO_IC={undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',hist:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'};
function undoIc(k){return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UNDO_IC[k]}</svg>`;}
function undoKeyName(shift){const mac=/Mac|iPhone|iPad/.test(navigator.platform||'');return mac?(shift?'⇧⌘Z':'⌘Z'):(shift?'Ctrl+Shift+Z':'Ctrl+Z');}
function renderUndoBar(){
  const host=document.getElementById('cmpUndo');if(!host)return;
  if(typeof comparePhone==='function'&&comparePhone()){host.innerHTML='';return;}   // view only on a phone
  undoCheckDay();
  const n=undoLog.entries.length,pos=undoLog.pos;
  const u=pos>0?undoLog.entries[pos-1]:null,r=pos<n?undoLog.entries[pos]:null;
  const tipU=u?`Undo: ${u.label}${u.sub?', '+u.sub:''} (${undoKeyName(false)})`:'Nothing to undo yet';
  const tipR=r?`Redo: ${r.label}${r.sub?', '+r.sub:''} (${undoKeyName(true)})`:'Nothing to redo';
  host.innerHTML=`<span class="cmp-undo-grp"><button type="button" class="cmp-silo-btn cmp-undo-btn" data-undo-step="undo" ${u?'':'disabled'} title="${escapeHtml(tipU)}" aria-label="${escapeHtml(tipU)}">${undoIc('undo')}Undo</button><button type="button" class="cmp-silo-btn cmp-undo-btn" data-undo-step="redo" ${r?'':'disabled'} title="${escapeHtml(tipR)}" aria-label="${escapeHtml(tipR)}">${undoIc('redo')}Redo</button></span><span class="cmp-hist-wrap"><button type="button" class="cmp-silo-btn cmp-hist-btn${undoHistOpen?' on':''}" data-undo-hist aria-expanded="${undoHistOpen}" title="Every change made in Compare feed today, newest first. Go back to any point.">${undoIc('hist')}History<span class="cmp-hist-n">${n}</span></button>${undoHistOpen?undoHistHtml():''}</span>`;
}
function undoHistHtml(){
  const n=undoLog.entries.length,pos=undoLog.pos;
  const opened=undoLog.opened?fmtClock(undoLog.opened):'';
  let rows='';
  for(let i=n-1;i>=0;i--){
    if(i===pos-1)rows+='<div class="uh-now" role="presentation">You are here</div>';
    const e=undoLog.entries[i],fut=i>=pos;
    const tag=e.kind==='saved'?'<span class="uh-tag saved">Saved · synced</span>':'<span class="uh-tag test">Test only</span>';
    const act=fut?`<button type="button" class="uh-go" data-undo-goto="${i+1}" title="Redo up to and including this change">${undoIc('redo')}Redo to here</button>`:`<button type="button" class="uh-go" data-undo-goto="${i}" title="Undo this change and every change after it">${undoIc('undo')}Go back to before this</button>`;
    rows+=`<div class="uh-row${fut?' fut':''}"><span class="uh-tm">${escapeHtml(fmtClock(e.at))}</span><span class="uh-ds"><b>${escapeHtml(e.label)}</b>${e.sub?`<span>${escapeHtml(e.sub)}</span>`:''}</span><span class="uh-end">${tag}${act}</span></div>`;
  }
  if(pos===0&&n)rows+='<div class="uh-now" role="presentation">You are here</div>';
  if(!n)rows='<div class="uh-empty">No changes yet today. Test deliveries, test pickups, Auto-fill, planned pickups and loads you change here will show up in this list.</div>';
  return `<div class="cmp-hist" role="dialog" aria-label="Changes made in Compare feed"><div class="uh-head"><b>Changes made here today</b><span>newest first</span></div><div class="uh-list">${rows}</div><div class="uh-foot"><span>Since ${escapeHtml(opened)} · kept until midnight</span>${n&&pos>0?`<button type="button" class="cmp-silo-btn" data-undo-goto="0" title="Undo every change in this list">${undoIc('undo')}Back to ${escapeHtml(opened)}</button>`:''}</div></div>`;
}

// ── Wire up ──
UNDO_WRAP.forEach(undoWrap);
(function(){
  const origReset=window.resetAllToDefaults;
  if(typeof origReset==='function')window.resetAllToDefaults=function(...a){const out=origReset.apply(this,a);try{localStorage.removeItem(TESTS_KEY);}catch(e){}undoLog.farm='\u0000';undoCheckDay();return out;};
  const origBody=window.renderCompareModalBody;
  if(typeof origBody==='function')window.renderCompareModalBody=function(...a){const out=origBody.apply(this,a);renderUndoBar();return out;};
  const origClose=window.closeCompareModal;
  if(typeof origClose==='function')window.closeCompareModal=function(...a){undoHistOpen=false;return origClose.apply(this,a);};
})();
// app.js has loaded the farm by now (this file comes after it); bring back tests kept through a refresh
document.addEventListener('DOMContentLoaded',()=>{loadTests();loadUndo();if([1,2,3,4].some(g=>(testDeliveries[g]||[]).length)||Object.values(testPickups||{}).some(l=>(l||[]).length))render();});
document.addEventListener('click',e=>{
  const st=e.target.closest('[data-undo-step]');if(st){e.stopPropagation();undoStep(st.dataset.undoStep);return;}
  const go=e.target.closest('[data-undo-goto]');if(go){e.stopPropagation();undoGoTo(Number(go.dataset.undoGoto));return;}
  if(e.target.closest('[data-undo-hist]')){e.stopPropagation();undoHistOpen=!undoHistOpen;renderUndoBar();return;}
  if(undoHistOpen&&!e.target.closest('.cmp-hist')){undoHistOpen=false;renderUndoBar();}
},true);
document.addEventListener('keydown',e=>{
  if(!(feedCompareState&&feedCompareState.modalOpen))return;
  if(undoHistOpen&&e.key==='Escape'){e.stopImmediatePropagation();undoHistOpen=false;renderUndoBar();return;}
  if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
  const k=String(e.key).toLowerCase();if(k!=='z'&&k!=='y')return;
  const t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;   // typing: the box's own undo
  if(loadModalState||document.querySelector('#siloModal.open'))return;                                  // another window on top
  if(typeof comparePhone==='function'&&comparePhone())return;
  e.preventDefault();e.stopImmediatePropagation();
  undoStep((k==='y'||e.shiftKey)?'redo':'undo');
},true);
