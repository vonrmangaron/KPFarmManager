// ── Overlapping batches (2026-10-14, mockup PMojjJL9h7Yf1t8jp1Qxaw) ─────────
// Every batch already has its own cloud file (<farm>-feed-<batch>). During a changeover
// two are running: the old one finishing shed by shed, the new one being placed.
// Here: find the other running batches, switch between them in one tap (the batch you
// leave is saved first), show the shed changeover, and keep Farm history honest — a batch
// is filed as finished only once its last shed is cleaned out.
const PW_RUN_KEY='pw_running_batches_v1',PW_TURNAROUND_DAYS=7;
let pwRunOthers=[],pwRunAt=0,pwRunBusy=false,pwRunFarm=null;
try{const c=JSON.parse(localStorage.getItem(PW_RUN_KEY)||'null');if(c&&Array.isArray(c.others)){pwRunOthers=c.others;pwRunAt=c.at||0;pwRunFarm=c.farm||null;}}catch(e){}

function pwDay(d){if(!d)return null;const x=d instanceof Date?dateOnly(d):calDate(d);return x&&!isNaN(x)?x:null;}
function pwFmt(d){return d?fmtShortNoYear(d):'—';}
// The picture of one batch from its sheds' dates (today decides finishing / starting)
function pwBatchSummary(key,sheds){
  const today=dateOnly(new Date());
  const rows=(sheds||[]).map(s=>({id:s.id,place:pwDay(s.placementDate),out:pwDay(s.cleanoutDate)})).filter(r=>r.id!=null);
  const planned=rows.filter(r=>r.place);
  const t=a=>a.map(d=>+d);
  const places=planned.map(r=>r.place),outs=rows.filter(r=>r.out).map(r=>r.out);
  const firstPlace=places.length?new Date(Math.min(...t(places))):null,lastPlace=places.length?new Date(Math.max(...t(places))):null;
  const firstOut=outs.length?new Date(Math.min(...t(outs))):null,lastOut=outs.length?new Date(Math.max(...t(outs))):null;
  const placedNow=planned.filter(r=>r.place<=today).length;
  const stillIn=planned.filter(r=>r.place<=today&&(!r.out||r.out>=today)).length;
  const finished=planned.length>0&&planned.every(r=>r.out&&r.out<today);
  const running=!finished&&planned.length>0;
  const day=firstPlace&&firstPlace<=today?daysBetween(firstPlace,today):null;
  return {key:String(key),rows,planned:planned.length,total:rows.length,placedNow,stillIn,firstPlace,lastPlace,firstOut,lastOut,finished,running,day};
}
function pwCurrentSummary(){return farmData?pwBatchSummary(currentBatchKey()||'',farmData.sheds||[]):null;}
// All running batches, oldest first: the current one plus the others found in the cloud
function pwRunningList(){
  const cur=pwCurrentSummary();const key=currentBatchKey();
  const others=(pwRunFarm===syncFarmName?pwRunOthers:[]).filter(o=>!pwBatchFiled(o.key)&&String(o.key).toLowerCase()!==String(key||'').toLowerCase()).map(o=>{const s=pwBatchSummary(o.key,o.sheds);if(!s.planned&&o.newest)s.running=true;return s;}).filter(s=>s.running);
  if(!others.length)return cur?[cur]:[];
  const list=others.concat(cur?[cur]:[]);
  list.sort((a,b)=>compareBatchKeys(b.key,a.key));   // compareBatchKeys sorts newest first; flip for oldest first
  return list;
}
function pwPhase(s,list){
  if(list.length<2)return '';
  return s.key===list[list.length-1].key?'starting':'finishing';
}
// Look in the cloud for the other batches that are still running (light: the newest three files)
async function refreshRunningBatches(force){
  if(!syncFarmName||pwRunBusy||!navigator.onLine)return;
  if(!force&&pwRunFarm===syncFarmName&&Date.now()-pwRunAt<10*60*1000){pwAfterRunning();return;}
  pwRunBusy=true;
  try{
    const res=await listFarmBatches(syncFarmName);if(!res.ok)return;
    const keys=res.files.filter(f=>!f.isLegacy).map(f=>f.batchKey);
    const newest=keys[0],cur=currentBatchKey();
    const others=[];
    for(const k of keys.filter(k=>String(k).toLowerCase()!==String(cur||'').toLowerCase()).slice(0,3)){
      try{
        const r=await fetch(buildBatchUrl(syncFarmName,k),{cache:'no-store'});if(!r.ok)continue;
        const j=await r.json();const p=j&&j.data;if(!p||!p.farmData||!Array.isArray(p.farmData.sheds))continue;
        others.push({key:k,newest:k===newest,sheds:p.farmData.sheds.map(s=>({id:s.id,placementDate:s.placementDate||null,cleanoutDate:s.cleanoutDate||null})),
          starter:(Array.isArray(p.farmLoads)?p.farmLoads:[]).filter(l=>l&&l.date&&l.feedType==='starter').map(l=>({date:l.date,splitKg:l.splitKg||{},siloFor:l.siloFor||null}))});
      }catch(e){}
    }
    pwRunOthers=others;pwRunAt=Date.now();pwRunFarm=syncFarmName;
    try{localStorage.setItem(PW_RUN_KEY,JSON.stringify({farm:pwRunFarm,at:pwRunAt,others}));}catch(e){}
  }finally{pwRunBusy=false;}
  pwAfterRunning();
}
function pwAfterRunning(){pwFixPrematureHistory();pwFinishIfDone();if(typeof refreshFiledBatch==='function')refreshFiledBatch();if(typeof applyAutoCarry==='function')applyAutoCarry();updateRunningUI();if(typeof renderPwBatchPanel==='function')renderPwBatchPanel();if(typeof render==='function')render();}

// ── Farm history stays honest ──
// predState.farmHistoryPending: {batch:'pending'|'done'} — batches to file once they are finished
function pwPending(){if(!predState.farmHistoryPending||typeof predState.farmHistoryPending!=='object')predState.farmHistoryPending={};return predState.farmHistoryPending;}
function pwMarkPending(batch){if(!batch)return;const p=pwPending();if(p[batch]!=='done')p[batch]='pending';}
// A batch that is still running but was filed as finished by "New batch" goes back to running
function pwFixPrematureHistory(){
  const running=pwRunningList().filter(s=>s.running).map(s=>s.key);if(!running.length)return;
  const bad=farmHistory().filter(r=>r.source==='auto'&&!r.finished&&running.includes(String(r.batch)));   // a batch you finished stays filed
  if(!bad.length)return;
  bad.forEach(r=>{deleteFarmHistoryRec(r.id);pwMarkPending(String(r.batch));});
  savePredState();if(typeof scheduleHistoryPush==='function')scheduleHistoryPush();
  showToast(`Batch ${bad.map(r=>r.batch).join(', ')} is still running — taken out of Farm history; it is saved again when its last shed is cleaned out.`);
}
// The open batch is filed once, when its last shed has been cleaned out
function pwFinishIfDone(){
  const key=currentBatchKey();if(!key||pwPending()[key]!=='pending')return;
  const s=pwCurrentSummary();if(!s||!s.finished)return;
  if(typeof allPairsFinished==='function'&&!allPairsFinished())return;   // wait for every pair's leftover feed
  if(farmHistory().some(r=>String(r.batch)===key)){pwPending()[key]='done';if(typeof refreshFiledBatch==='function')refreshFiledBatch();savePredState();return;}
  let rec=null;try{rec=summarizeCurrentBatch();}catch(e){}
  if(!rec)return;
  rec.source='auto';predState.farmHistory=farmHistory().concat([rec]);pwPending()[key]='done';
  savePredState();if(typeof scheduleHistoryPush==='function')scheduleHistoryPush();
  showToast(`📚 Batch ${key} finished — saved to Farm history.`);
}

// ── Switching: the batch you leave is saved first, then the other one opens ──
async function switchToBatch(key){
  if(!key||key===currentBatchKey())return;
  if(!navigator.onLine){showToast('You are offline — switching batches needs a connection so nothing is lost.',true);return;}
  await openPastBatch(key,{quiet:true});
  refreshRunningBatches(true);
}

// ── UI ──
function pwRunningCardsHtml(){
  const list=pwRunningList();if(list.length<2)return '';
  const cur=currentBatchKey();
  const cards=list.map(s=>{
    const ph=pwPhase(s,list),viewing=s.key===cur;
    const pct=s.firstPlace&&s.lastOut?Math.max(2,Math.min(100,Math.round(daysBetween(s.firstPlace,dateOnly(new Date()))/Math.max(1,daysBetween(s.firstPlace,s.lastOut))*100))):(s.placedNow&&s.total?Math.round(s.placedNow/s.total*100):3);
    const line=ph==='finishing'?`${s.day!=null?'Day '+s.day+' · ':''}${s.stillIn} of ${s.total} sheds still in`
      :(s.placedNow?`${s.placedNow} of ${s.total} sheds placed${s.day!=null?' · day '+s.day:''}`:(s.firstPlace?`First placement ${pwFmt(s.firstPlace)} · 0 of ${s.total} placed`:'No placement dates yet'));
    const sub=ph==='finishing'?(s.firstOut?`Clean-outs ${pwFmt(s.firstOut)} → ${pwFmt(s.lastOut)}`:'No clean-out dates yet'):(s.firstPlace?`Placements ${pwFmt(s.firstPlace)} → ${pwFmt(s.lastPlace)}`:'Set placements in Batch details');
    return `<button type="button" class="pwr-card ${ph}${viewing?' viewing':''}" ${viewing?'data-batch-info title="Batch details"':`data-switch-batch="${escapeAttr(s.key)}" title="Switch to batch ${escapeAttr(s.key)} — this one is saved first"`}>
      <span class="pwr-top"><span class="pwr-ph">${ph==='finishing'?'Finishing':'Starting'}</span><span class="pwr-v">${viewing?'Viewing':'Tap to switch'}</span></span>
      <b>Batch ${escapeHtml(s.key)}</b><span class="pwr-line">${escapeHtml(line)}</span>
      <span class="pwr-bar"><i style="width:${pct}%"></i></span><span class="pwr-sub">${escapeHtml(sub)}</span></button>`;}).join('');
  return `<div class="pwr-run"><span class="pwr-k">Running batches · ${list.length}</span>${cards}</div>`;
}
// Header chip: which batch you are in, and the other one a tap away
function updateRunningUI(){
  const el=document.getElementById('batchSwitch');if(!el)return;
  const list=pwRunningList(),cur=currentBatchKey();
  document.body.classList.toggle('pw-two-batches',list.length>1);
  if(list.length<2){el.hidden=true;el.innerHTML='';return;}
  const me=list.find(s=>s.key===cur),other=list.find(s=>s.key!==cur);
  const ph=me?pwPhase(me,list):'';
  el.hidden=false;
  el.innerHTML=`<button type="button" class="bsw ${ph}" data-switch-batch="${escapeAttr(other.key)}" title="You are in batch ${escapeAttr(cur)}. Tap to switch to ${escapeAttr(other.key)} (this one is saved first).">
    <span class="bsw-dot"></span><b>Batch ${escapeHtml(cur)}</b><span class="bsw-to">⇄ ${escapeHtml(other.key)}</span></button>`;
}
// Home: each shed's changeover between the two running batches
// A batch with a finished result in Farm history is closed (2026-11-04): it isn't running, the switcher drops it,
// and the Change Over card becomes the next batch's Starting card
function pwBatchFiled(key){const k=String(key||'').trim().toLowerCase();return !!k&&farmHistory().some(r=>String(r.batch||'').trim().toLowerCase()===k&&r.finished);}
// The two batches of a changeover. Once the old batch has finished it stops counting as running, so the
// Starting card (2026-11-04) falls back to the batch that finished last (within 45 days) before this one.
function pwChangePair(){
  const list=pwRunningList();if(list.length>=2)return {old:list[0],nu:list[list.length-1]};
  const cur=pwCurrentSummary();if(!cur||!cur.planned)return null;const today=dateOnly(new Date());
  const prev=(pwRunFarm===syncFarmName?pwRunOthers:[]).filter(o=>compareBatchKeys(o.key,cur.key)>0).sort((a,b)=>compareBatchKeys(a.key,b.key))
    .map(o=>pwBatchSummary(o.key,o.sheds)).find(s=>(s.finished||pwBatchFiled(s.key))&&s.lastOut&&daysBetween(s.lastOut,today)<=45);
  return prev?{old:prev,nu:cur}:null;
}
function changeoverHtml(){
  // Timeline lanes (2026-10-17): each shed is a lane across the calendar — its run in the batch
  // that's finishing, the empty days, then the batch that's starting. Today is a red line.
  const P=pwChangePair();if(!P)return '';
  const old=P.old,nu=P.nu,today=dateOnly(new Date());
  const ids=[...new Set(old.rows.map(r=>r.id).concat(nu.rows.map(r=>r.id)))].sort((a,b)=>Number(a)-Number(b));
  const pairs=ids.map(id=>({id,o:old.rows.find(r=>r.id===id)||{},n:nu.rows.find(r=>r.id===id)||{}}));
  // the window: a few days back, to two weeks after the last date
  const dates=pairs.flatMap(x=>[x.o.out,x.n.place]).filter(Boolean);
  const start=addDays(today,-5);
  let end=addDays(dates.length?new Date(Math.max(...dates.map(d=>+d))):today,14);if(end<addDays(today,21))end=addDays(today,21);
  const span=Math.max(1,daysBetween(start,end));
  const pct=d=>Math.max(0,Math.min(100,daysBetween(start,dateOnly(d))/span*100));
  const fmt=d=>dateOnly(d).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
  let ticks='';for(let d=new Date(start);d<=end;d=addDays(d,1)){if(d.getDay()===1)ticks+=`<span class="co2-tk" style="left:${pct(d).toFixed(2)}%">${d.getDate()} ${d.toLocaleDateString('en-GB',{month:'short'})}</span>`;}
  const laneHtml=pairs.map(({id,o,n})=>{
    let seg='';
    if(o.place){const a=pct(o.place),b=o.out?pct(o.out):100,age=daysBetween(o.place,o.out&&o.out<today?o.out:today);
      seg+=`<div class="co2-seg old" style="left:${a.toFixed(2)}%;width:${Math.max(0,b-a).toFixed(2)}%" title="${escapeAttr(old.key)}: placed ${escapeAttr(fmt(o.place))}${o.out?', clean-out '+escapeAttr(fmt(o.out)):''}"><span>${escapeHtml(old.key)} · d${age}</span></div>`;}
    if(o.out&&n.place){const a=pct(o.out),b=pct(n.place);seg+=`<div class="co2-seg gap" style="left:${a.toFixed(2)}%;width:${Math.max(0,b-a).toFixed(2)}%" title="${daysBetween(o.out,n.place)} days empty"><span>${daysBetween(o.out,n.place)} d empty</span></div>`;}
    if(n.place){const a=pct(n.place);seg+=`<div class="co2-seg nu" style="left:${a.toFixed(2)}%;width:${(100-a).toFixed(2)}%" title="${escapeAttr(nu.key)}: placed ${escapeAttr(fmt(n.place))}"><span>${escapeHtml(nu.key)} from ${escapeHtml(fmt(n.place))}</span></div>`;}
    else if(o.out){const a=pct(o.out);seg+=`<div class="co2-seg ghost" style="left:${a.toFixed(2)}%;width:${Math.min(100-a,14/span*100).toFixed(2)}%"><span>${escapeHtml(nu.key)} not set</span></div>`;}
    if(o.out)seg+=`<i class="co2-pin" style="left:${pct(o.out).toFixed(2)}%"></i>`;
    let st='';
    if(n.place&&n.place<=today)st=`${escapeHtml(nu.key)} · day ${daysBetween(n.place,today)}`;
    else if(o.out&&o.out<today)st=n.place?`empty · in ${daysBetween(today,n.place)} d`:'empty';
    else if(o.out){const k=daysBetween(today,o.out);st=`${k===0?'out last night':k===1?'out tonight':'out in '+k+' d'} · ${escapeHtml(fmt(o.out))}`;}
    return `<div class="co2-lane"><div class="co2-ln"><b>Shed ${escapeHtml(String(id))}</b><span>${st}</span></div><div class="co2-track">${seg}</div></div>`;});
  const firstIdx=(()=>{let i=pairs.findIndex(x=>x.o.out&&x.o.out>=today&&!(x.n.place&&x.n.place<=today));
    if(i<0)i=pairs.findIndex(x=>!x.n.place||x.n.place>today);return i<0?0:i;})();
  const allOpen=!!pwCoOpen;
  const lanes=allOpen?laneHtml.join(''):laneHtml[firstIdx];
  const outDone=pairs.filter(x=>x.o.out&&x.o.out<today).length,placed=pairs.filter(x=>x.n.place).length,total=pairs.length;
  if(outDone===total||pwBatchFiled(old.key))return startingHtml(old,nu,pairs);   // every shed out, or the old batch is closed   // every shed is out: the new batch's Starting card (2026-11-04)
  const complete=outDone===total&&placed===total;
  if(complete)return '';   // temporary: gone once the old batch is out of every shed and every shed is placed
  const nextOut=pairs.map(x=>x.o.out).filter(d=>d&&d>=today).sort((a,b)=>a-b)[0];
  const onNew=currentBatchKey()===nu.key;
  const btn=onNew?`<button type="button" class="mgr-btn primary" data-tab="shedsetup">Set up sheds</button>`:`<button type="button" class="mgr-btn primary" data-switch-batch="${escapeAttr(nu.key)}" data-then-tab="shedsetup" title="Opens ${escapeAttr(nu.key)} and its Set up sheds page">Set up ${escapeHtml(nu.key)} sheds</button>`;
  const tPct=pct(today);
  const steps=total*2,doneSteps=outDone+placed;
  if(pwCoMin)return coMinBarHtml(`Batch Change Over`,`${escapeHtml(old.key)} finishing → ${escapeHtml(nu.key)} starting · <b>${outDone} of ${total}</b> cleaned out · <b>${placed} of ${total}</b> placed${nextOut?` · next clean-out <b>${escapeHtml(fmt(nextOut))}</b>${daysBetween(today,nextOut)===0?', today':`, in ${daysBetween(today,nextOut)} day${daysBetween(today,nextOut)===1?'':'s'}`}`:''}`,doneSteps/steps,`${doneSteps} of ${steps} steps done`);
  return `<section class="mgr-card co2-card co2-tmp${pwCoAnim?' co-anim':''}">
    <div class="co2-band"><span class="co2-clock" aria-hidden="true">⏳</span><span>Temporary · shows only while ${escapeHtml(old.key)} finishes and ${escapeHtml(nu.key)} is placed</span><span class="co2-gone">Goes away when ${total} of ${total} are out and ${total} of ${total} are placed</span></div>
    <div class="co2-hero"><div class="co2-head"><div><b>Batch Change Over <span class="co2-status${complete?' done':''}">${complete?'Complete':'In progress'}</span></b><span>${escapeHtml(old.key)} finishing → ${escapeHtml(nu.key)} starting</span></div>
      <div class="co2-hr">${pwCoView==='calendar'?`<div class="co2-legend"><span><i class="co-r"></i>Clean-out · ${escapeHtml(old.key)}</span><span><i class="co-g"></i>Chick Placement · ${escapeHtml(nu.key)}</span></div>`:`<div class="co2-legend"><span><i class="o"></i>${escapeHtml(old.key)}</span><span><i class="g"></i>Empty</span><span><i class="n"></i>${escapeHtml(nu.key)}</span></div>`}
      <div class="co2-vw" role="group" aria-label="View"><button type="button" data-co-view="timeline" class="${pwCoView==='calendar'?'':'on'}" aria-pressed="${pwCoView!=='calendar'}" title="Timeline: a lane per shed"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h10M3 12h16M3 18h7"/></svg>Timeline</button><button type="button" data-co-view="calendar" class="${pwCoView==='calendar'?'on':''}" aria-pressed="${pwCoView==='calendar'}" title="Calendar: two months, clean-outs in red and chick placements in green"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>Calendar</button></div>${coTogHtml()}</div></div>
    <div class="co2-prog" title="${doneSteps} of ${steps} steps: ${outDone} of ${total} sheds out, ${placed} of ${total} placed"><span class="co2-pbar"><i class="o" style="width:${(outDone/steps*100).toFixed(2)}%"></i><i class="n" style="width:${(placed/steps*100).toFixed(2)}%"></i></span><span>${doneSteps} of ${steps} steps done</span></div></div>
    <div class="co2-sum"><div class="k-green"><span class="co2-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span><b>${outDone} of ${total}</b><span>sheds cleaned out</span></div><div class="k-blue"><span class="co2-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg></span><b>${placed} of ${total}</b><span>placed for ${escapeHtml(nu.key)}</span></div><div class="k-amber"><span class="co2-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg></span><b>${nextOut?escapeHtml(fmt(nextOut)):'—'}</b><span>${nextOut?(daysBetween(today,nextOut)===0?'next clean-out · today':`next clean-out · in ${daysBetween(today,nextOut)} days`):'every shed is out'}</span></div><div class="co2-act">${btn}</div></div>
    ${pwCoView==='calendar'?`<div class="co2-cal" id="coCal">${coCalInner()}</div>`:`<div class="co2-gantt"><div class="co2-inner">
      <div class="co2-axis"><div class="co2-axl"></div><div class="co2-axr">${ticks}<span class="co2-today" style="left:${tPct.toFixed(2)}%">Today</span></div></div>
      <div class="co2-lanes">${lanes}<div class="co2-tl"><i style="left:${tPct.toFixed(2)}%"></i></div></div>
    </div></div>
    ${total>1?`<button type="button" class="co2-more" data-co-more aria-expanded="${allOpen}">${allOpen?'Show less':`More · all ${total} sheds`}</button>`:''}`}
  </section>`;
}
document.addEventListener('click',e=>{
  const sw=e.target.closest('[data-switch-batch]');if(sw){e.preventDefault();const then=sw.dataset.thenTab;Promise.resolve(switchToBatch(sw.dataset.switchBatch)).then(()=>{if(then){activeTab=then;render();}});}
});
document.addEventListener('DOMContentLoaded',()=>{setTimeout(()=>{updateRunningUI();refreshRunningBatches(false);},1500);});
window.addEventListener('online',()=>refreshRunningBatches(false));

// Minimize (2026-12-07, approved mockup): the card folds to one slim bar; remembered on this device (pw-co-min)
let pwCoMin=false,pwCoAnim=false;try{pwCoMin=localStorage.getItem('pw-co-min')==='1';}catch(e){}
const CO_CHEV='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
function coTogHtml(){return `<button type="button" class="co-tog" data-co-min aria-expanded="true" aria-label="Collapse Batch Change Over" title="Collapse">${CO_CHEV}</button>`;}
function coMinBarHtml(title,line,frac,stepTxt){
  const pct=Math.max(0,Math.min(100,(frac||0)*100)).toFixed(1);
  return `<section class="mgr-card co-min${pwCoAnim?' co-anim':''}"><button type="button" class="co-min-bar" data-co-min aria-expanded="false" aria-label="Expand ${escapeAttr(title.replace(/<[^>]+>/g,''))}" title="Expand">
    <span class="co-min-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg></span>
    <span class="co-min-tx"><span class="co-min-t"><b>${title}</b><span class="co-min-st">In progress</span></span><span class="co-min-l">${line}</span><span class="co-min-pm"><i style="width:${pct}%"></i></span></span>
    <span class="co-min-p"><span>${escapeHtml(stepTxt)}</span><span class="co-min-pb"><i style="width:${pct}%"></i></span></span>
    <span class="co-tog" aria-hidden="true">${CO_CHEV}</span></button></section>`;
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-co-min]');if(!t)return;e.preventDefault();
  const tog=t.classList.contains('co-tog')?t:t.querySelector('.co-tog');if(tog)tog.classList.add('turning');
  const go=()=>{pwCoMin=!pwCoMin;try{localStorage.setItem('pw-co-min',pwCoMin?'1':'0');}catch(_){}pwCoAnim=true;render();setTimeout(()=>{pwCoAnim=false;},400);};
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)go();else setTimeout(go,180);
});
let pwCoOpen=false;   // Batch Change Over: all sheds shown, or just the first one
document.addEventListener('click',e=>{if(e.target.closest('[data-pw-panel-go="setup"]')){gotoPair(1,'setup');return;}if(e.target.closest('[data-co-more]')){pwCoOpen=!pwCoOpen;render();}});

// Batch Change Over calendar (2026-10-25): two months; each shed's clean-out (red) and chick placement (green)
// as a small labelled box on its day. Swipe or ‹ › moves a month; Timeline/Calendar is remembered per device.
let pwCoView='timeline';try{if(localStorage.getItem('pw-co-view')==='calendar')pwCoView='calendar';}catch(e){}
let pwCoMonth=null;   // first of the two months shown {y,m}; null = this month
const CO_MN=['January','February','March','April','May','June','July','August','September','October','November','December'];
function coMonthAdd(c,n){const d=new Date(c.y,c.m+n,1);return {y:d.getFullYear(),m:d.getMonth()};}
function coKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function coCalEvents(){
  const P=pwChangePair();if(!P)return null;
  const old=P.old,nu=P.nu,ev={};
  const ids=[...new Set(old.rows.map(r=>r.id).concat(nu.rows.map(r=>r.id)))].sort((a,b)=>Number(a)-Number(b));
  ids.forEach(id=>{const o=old.rows.find(r=>r.id===id)||{},n=nu.rows.find(r=>r.id===id)||{};
    if(o.out)(ev[coKey(dateOnly(o.out))]=ev[coKey(dateOnly(o.out))]||[]).push({k:'out',id});
    if(n.place)(ev[coKey(dateOnly(n.place))]=ev[coKey(dateOnly(n.place))]||[]).push({k:'in',id});});
  Object.values(ev).forEach(a=>a.sort((x,y)=>(x.k===y.k?0:x.k==='out'?-1:1)||Number(x.id)-Number(y.id)));
  return {old:old.key,nu:nu.key,ev};
}
function coMonthHtml(y,m,E,todayK){
  const lead=(new Date(y,m,1).getDay()+6)%7,dim=new Date(y,m+1,0).getDate(),cells=Math.ceil((lead+dim)/7)*7;
  let o=0,n=0,h=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>`<div class="cc-dow">${x}</div>`).join('');
  for(let i=0;i<cells;i++){const d=new Date(y,m,1-lead+i),k=coKey(d),other=d.getMonth()!==m;
    const evs=other?[]:(E.ev[k]||[]);evs.forEach(x=>x.k==='out'?o++:n++);
    const bx=evs.map(x=>x.k==='out'
      ?`<div class="cc-bx out" title="Shed ${escapeAttr(String(x.id))} · clean-out · ${escapeAttr(E.old)}"><i>${escapeHtml(String(x.id))}</i><span>Clean&#8209;out</span></div>`
      :`<div class="cc-bx in" title="Shed ${escapeAttr(String(x.id))} · chick placement · ${escapeAttr(E.nu)}"><i>${escapeHtml(String(x.id))}</i><span>Chick Placement</span></div>`).join('');
    h+=`<div class="cc-day${k===todayK?' today':''}${k<todayK?' past':''}${other?' other':''}"><b>${d.getDate()}</b>${bx?`<div class="cc-boxes">${bx}</div>`:''}</div>`;}
  const sum=(o||n)?[o?o+' clean-out'+(o>1?'s':''):'',n?n+' placement'+(n>1?'s':''):''].filter(Boolean).join(' · '):'Nothing this month';
  return {html:`<div class="cc-mon"><div class="cc-mh"><b>${CO_MN[m]}</b><span>${sum}</span></div><div class="cc-grid">${h}</div></div>`,o,n};
}
function coCalInner(){
  const E=coCalEvents();if(!E)return '';
  const t=new Date();if(!pwCoMonth)pwCoMonth={y:t.getFullYear(),m:t.getMonth()};
  const a=pwCoMonth,b=coMonthAdd(a,1),tk=coKey(dateOnly(t));
  const A=coMonthHtml(a.y,a.m,E,tk),B=coMonthHtml(b.y,b.m,E,tk),o=A.o+B.o,n=A.n+B.n;
  const title=a.y===b.y?`${CO_MN[a.m]} – ${CO_MN[b.m]} ${a.y}`:`${CO_MN[a.m]} ${a.y} – ${CO_MN[b.m]} ${b.y}`;
  const isNow=a.y===t.getFullYear()&&a.m===t.getMonth();
  return `<div class="cc-top"><div class="cc-tt"><b>${title}</b><span>${(o||n)?[o?o+' clean-out'+(o>1?'s':''):'',n?n+' chick placement'+(n>1?'s':''):''].filter(Boolean).join(' · ')+' in these two months':'Nothing in these two months'}</span></div>
    <div class="cc-pn"><button type="button" data-co-cal="-1" aria-label="Previous month" title="Previous month (or swipe right)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><button type="button" data-co-cal="0"${isNow?' disabled':''} title="Back to this month">Today</button><button type="button" data-co-cal="1" aria-label="Next month" title="Next month (or swipe left)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button></div></div>
    <div class="cc-vp"><div class="cc-months">${A.html}${B.html}</div></div>
    <div class="cc-hint">Swipe left or right to change month</div>`;
}
function coCalGo(dir){
  const box=document.getElementById('coCal');const t=new Date();
  const cur=pwCoMonth||{y:t.getFullYear(),m:t.getMonth()};
  const target=dir?coMonthAdd(cur,dir):{y:t.getFullYear(),m:t.getMonth()};
  const mv=box&&box.querySelector('.cc-months');
  if(target.y===cur.y&&target.m===cur.m){if(mv){mv.classList.add('anim');mv.style.transform='';mv.style.opacity='';}return;}
  const fwd=(target.y*12+target.m)>(cur.y*12+cur.m);
  if(!mv||matchMedia('(prefers-reduced-motion: reduce)').matches){pwCoMonth=target;if(box)box.innerHTML=coCalInner();return;}
  mv.classList.add('anim');mv.style.transform=`translateX(${fwd?-100:100}%)`;mv.style.opacity='0';
  setTimeout(()=>{pwCoMonth=target;box.innerHTML=coCalInner();const nv=box.querySelector('.cc-months');
    nv.style.transform=`translateX(${fwd?100:-100}%)`;nv.style.opacity='0';
    requestAnimationFrame(()=>requestAnimationFrame(()=>{nv.classList.add('anim');nv.style.transform='';nv.style.opacity='';}));},240);
}
document.addEventListener('click',e=>{
  const v=e.target.closest('[data-co-view]');if(v){pwCoView=v.dataset.coView==='calendar'?'calendar':'timeline';try{localStorage.setItem('pw-co-view',pwCoView);}catch(er){}render();return;}
  const c=e.target.closest('[data-co-cal]');if(c&&!c.disabled){coCalGo(Number(c.dataset.coCal));}
});
// swipe (touch) or drag (mouse) on the calendar
(()=>{let sx=null,sy=null,dx=0,lock=null,vp=null,mv=null;
  document.addEventListener('pointerdown',e=>{vp=e.target.closest('.cc-vp');if(!vp)return;mv=vp.querySelector('.cc-months');sx=e.clientX;sy=e.clientY;dx=0;lock=null;mv.classList.remove('anim');});
  document.addEventListener('pointermove',e=>{if(sx===null||!mv)return;dx=e.clientX-sx;const dy=e.clientY-sy;
    if(lock===null&&(Math.abs(dx)>8||Math.abs(dy)>8)){lock=Math.abs(dx)>Math.abs(dy)?'x':'y';if(lock==='x'){try{vp.setPointerCapture(e.pointerId);}catch(er){}}}
    if(lock==='x'){mv.style.transform=`translateX(${dx}px)`;mv.style.opacity=String(1-Math.min(Math.abs(dx)/vp.clientWidth,.6));}});
  const end=()=>{if(sx===null)return;const go=lock==='x'&&Math.abs(dx)>Math.min(vp.clientWidth*.18,70);
    if(go)coCalGo(dx<0?1:-1);else if(mv){mv.classList.add('anim');mv.style.transform='';mv.style.opacity='';}sx=null;lock=null;};
  document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
})();

// ── Batch Starting (2026-11-04, mockup YK5qGgMwgGhDFj6yyvJRBM option A) ──
// Once every shed of the old batch is out, the Change Over card becomes the new batch's Starting card: one row per
// shed — cleaned out (old batch) → Shed prep from Tasks → chicks in (new batch). Sheds / Calendar; gone when all are placed.
function startingHtml(old,nu,pairs){
  const today=dateOnly(new Date()),fmt=d=>dateOnly(d).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
  const cw=typeof mgrBriefCw==='function'?mgrBriefCw():null,ps=cw&&Array.isArray(cw.prepSheds)?cw.prepSheds:[],rd=cw&&Array.isArray(cw.prepReady)?cw.prepReady:[];
  const rows=pairs.map(x=>{const id=String(x.id),p=ps.find(q=>String(q.shed)===id)||null,ready=rd.includes(id)||!!(p&&p.ready);
    const placed=!!(x.n.place&&x.n.place<=today),days=x.n.place?daysBetween(today,x.n.place):null;
    const st=placed?'p':ready?'r':p&&p.done>0?'w':'n';
    return {id,o:x.o,n:x.n,p,ready,placed,days,st,warn:!placed&&!ready&&days!=null&&days<=1};});
  if(rows.every(r=>r.placed))return '';   // every shed has its chicks: the card's job is done
  const total=rows.length,placedN=rows.filter(r=>r.placed).length;
  const next=rows.filter(r=>!r.placed&&r.n.place).sort((a,b)=>a.n.place-b.n.place)[0];
  const nextSheds=next?rows.filter(r=>!r.placed&&r.n.place&&+r.n.place===+next.n.place).map(r=>r.id):[];
  const when=d=>d===0?'today':d===1?'tomorrow':d<0?Math.abs(d)+' d ago':'in '+d+' days';
  const sub=`${placedN} of ${total} sheds placed${next?` · next chicks ${when(next.days)}, ${escapeHtml(fmt(next.n.place))} (Shed${nextSheds.length>1?'s':''} ${escapeHtml(nextSheds.join(', '))})`:''}`;
  if(pwCoMin)return coMinBarHtml(`Batch ${escapeHtml(nu.key)} · Starting`,sub.replace(/^(\d+ of \d+)/,'<b>$1</b>'),total?placedN/total:0,`${placedN} of ${total} placed`);
  const rec=farmHistory().find(r=>String(r.batch||'').trim().toLowerCase()===String(old.key).toLowerCase());
  const band=rec?`<b>Batch ${escapeHtml(old.key)} finished</b>${rec.endDate?' '+escapeHtml(fmt(rec.endDate)):''} · saved to Farm history${Number(rec.leftoverKg)>0?` · ${escapeHtml(fmtFeed(Number(rec.leftoverKg),1))} leftover carried over to ${escapeHtml(nu.key)}`:''}`
    :`<b>Every shed of Batch ${escapeHtml(old.key)} is cleaned out</b>${old.lastOut?' · last '+escapeHtml(fmt(old.lastOut)):''}`;
  const ok='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  const segs=`<div class="co3-segs" role="img" aria-label="${placedN} placed, ${rows.filter(r=>r.st==='r').length} ready for chicks, ${rows.filter(r=>r.st==='w').length} being prepared">${rows.map(r=>`<i class="${r.st}" title="Shed ${escapeAttr(r.id)}: ${r.st==='p'?'placed':r.st==='r'?'ready for chicks':r.st==='w'?'being prepared':'prep not started'}"></i>`).join('')}</div>`;
  const prepCell=r=>{if(r.placed)return '<span class="co3-mu">—</span>';if(r.ready)return `<span class="co3-chip g">${ok}Ready for chicks</span>`;
    if(!cw)return '<span class="co3-mu">Open Shed prep to see</span>';if(!r.p||!r.p.total)return '<span class="co3-mu">No checklist yet</span>';
    const pct=Math.round(r.p.done/r.p.total*100);return `<span class="co3-bar"><i style="width:${pct}%"></i></span><span class="co3-mu">${pct}% of jobs · ${r.p.done}/${r.p.total}</span>`;};
  const chickCell=r=>r.placed?`<span class="co3-chip g">Placed · day ${daysBetween(r.n.place,today)}</span> <span class="co3-mu">${escapeHtml(fmt(r.n.place))}</span>`
    :r.n.place?`<b>${escapeHtml(fmt(r.n.place))}</b> <span class="co3-chip ${r.days<=1?'a':'n'}">${when(r.days)}</span>`:'<span class="co3-mu">No date yet</span>';
  const rowsHtml=rows.map(r=>`<tr class="${!r.placed&&r.days!=null&&r.days<=1?'now':''}${r.placed?' pl':''}"><td><b>Shed ${escapeHtml(r.id)}</b></td><td>${r.o.out?`<span class="co3-ok">${ok}</span> ${escapeHtml(fmt(r.o.out))}`:'<span class="co3-mu">—</span>'}</td><td><span class="co3-prep">${prepCell(r)}</span></td><td>${chickCell(r)}</td><td class="co3-w">${r.warn?'<span class="co3-chip r">Prep not done</span>':''}</td></tr>`).join('');
  const onNew=currentBatchKey()===nu.key;
  const setup=onNew?`<button type="button" class="mgr-btn primary" data-tab="shedsetup">Set up sheds</button>`:`<button type="button" class="mgr-btn primary" data-switch-batch="${escapeAttr(nu.key)}" data-then-tab="shedsetup" title="Opens ${escapeAttr(nu.key)} and its Set up sheds page">Set up sheds</button>`;
  const cal=pwCoView==='calendar';
  return `<section class="mgr-card co3-card${pwCoAnim?' co-anim':''}" aria-label="Batch ${escapeAttr(nu.key)} starting">
    <div class="co3-band">${ok}<span>${band}</span><span class="co3-sp"></span><span class="co3-gone">Goes away when all ${total} sheds are placed</span></div>
    <div class="co3-hd"><div><h3>Batch ${escapeHtml(nu.key)} · Starting <span class="co3-st">In progress</span></h3><div class="co3-sub">${sub}</div></div>
      <div class="co3-vw" role="group" aria-label="View"><button type="button" data-co-view="timeline" class="${cal?'':'on'}" aria-pressed="${!cal}" title="One row per shed"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>Sheds</button><button type="button" data-co-view="calendar" class="${cal?'on':''}" aria-pressed="${cal}" title="Clean-outs and chicks in on a calendar"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>Calendar</button></div>${coTogHtml()}</div>
    <div class="co3-prog">${segs}<div class="co3-lg"><span><i class="p"></i>Placed</span><span><i class="r"></i>Ready for chicks</span><span><i class="w"></i>Being prepared</span><span><i class="n"></i>Not started</span></div></div>
    ${cal?`<div class="co2-cal co3-cal" id="coCal">${coCalInner()}</div>`:`<div class="co3-tw"><table class="co3-t"><thead><tr><th>Shed</th><th>Cleaned out · ${escapeHtml(old.key)}</th><th>Shed prep · Tasks</th><th>Chicks in · ${escapeHtml(nu.key)}</th><th></th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`}
    <div class="co3-foot"><span>Shed prep comes from Tasks › Prep.</span><span class="co3-sp"></span><button type="button" class="mgr-btn" data-brief-cw="prep">Shed prep ›</button>${setup}</div>
  </section>`;
}
