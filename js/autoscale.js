// ── Automatic farm-wide scale correction (approved 2026-12-11, savepoint-2026-12-11-preautoscale) ──
// The shed scales read heavier than the plant. ProdWise now learns ONE farm figure from every kill sheet and uses it for
// every shed; the per-shed corrections are cleared and nobody can type it (Settings shows it read-only).
// How it learns: each kill sheet within 7 days of the shed's last in-yard weight is compared with the shed's in-yard
// curve (plantScaleRatios, the same check Settings used per shed). The farm figure is the median of all of them.
// Rules: at least 2 kill sheets this batch; each update moves at most 2 points; the figure carries over to the next batch.
// Scale check: a shed whose own kill sheets (2 or more) are more than 5 points from the farm figure gets an alert —
// its scale may be faulty — instead of its own correction.
const AS_STEP=0.02,AS_MIN_N=2,AS_ALERT=0.05;
let asSig='';
function asClamp(v){return Math.max(MIN_BIAS_FACTOR,Math.min(MAX_BIAS_FACTOR,v));}
function asCarryKey(){return 'pw-autoscale:'+(typeof syncFarmName!=='undefined'&&syncFarmName?sanitizeUserFarmName(syncFarmName):'local');}
function asCarryValue(){try{const v=JSON.parse(localStorage.getItem(asCarryKey())||'null');if(v&&Number(v.v)>0)return asClamp(Number(v.v));}catch(e){}return DEFAULT_BIAS_FACTOR;}
function asLearn(){
  const all=[],per={};
  (farmData&&farmData.sheds||[]).forEach(s=>{let r=[];try{r=plantScaleRatios(s).map(x=>x.ratio).filter(x=>x>0);}catch(e){}if(r.length){per[s.id]={v:medianOf(r),n:r.length};all.push(...r);}});
  return {all,per};
}
function asSnapshot(){
  const today=dateOnly(new Date()),out={};
  gompertzCache=new Map();autoPlanCache=new Map();
  (farmData.sheds||[]).forEach(s=>{if(!s.placementDate||s.closed||dateOnly(s.placementDate)>today)return;
    let kg=null;try{const f=forecastWeightModeAware(s,today);kg=f&&f.kg!=null?f.kg:null;}catch(e){}
    out[s.id]={kg,old:s.scaleOverride!=null?Number(s.scaleOverride):null};});
  return out;
}
// Keep the farm figure up to date; cheap when nothing changed (a signature of the weights it learns from)
function autoScaleSync(){
  if(!farmData||!Array.isArray(farmData.sheds))return;
  const sig=JSON.stringify(farmData.sheds.map(s=>[s.id,s.scaleOverride,s.targetCurve,(s.inYardSamples||[]).length,s.placementDate?iso(dateOnly(s.placementDate)):'',(s.pickups||[]).map(p=>[p.date?iso(dateOnly(p.date)):'',p.birds,p.totalWeightKg,!!p.weightEstimated])]))+'|'+farmData.biasFactor+'|'+JSON.stringify(farmData.autoScale||null);
  if(sig===asSig)return;asSig=sig;
  const st=farmData.autoScale&&Number(farmData.autoScale.v)>0?farmData.autoScale:null;
  const L=asLearn(),n=L.all.length,target=n>=AS_MIN_N?asClamp(medianOf(L.all)):null;
  const first=!st,before=first?asSnapshot():null;
  let v;
  if(!st)v=target!=null?target:(Number(farmData.biasFactor)>0&&farmData.sheds.every(s=>s.scaleOverride==null)?asClamp(Number(farmData.biasFactor)):asCarryValue());
  else{v=Number(st.v);if(target!=null&&n!==st.n)v=v+Math.max(-AS_STEP,Math.min(AS_STEP,target-v));}
  v=Math.round(asClamp(v)*1000)/1000;
  const ratios=L.all.slice().sort((a,b)=>a-b);
  const moved=!st||st.v!==v;
  const rec={v,n,target:target!=null?Math.round(target*1000)/1000:null,min:ratios.length?Math.round(ratios[0]*1000)/1000:null,max:ratios.length?Math.round(ratios[ratios.length-1]*1000)/1000:null,
    per:Object.fromEntries(Object.entries(L.per).map(([k,x])=>[k,{v:Math.round(x.v*1000)/1000,n:x.n}])),
    at:moved?Date.now():st.at,prev:moved?(st?st.v:null):st.prev,batch:typeof currentBatchKey==='function'?currentBatchKey():''};
  let changed=false;
  if(JSON.stringify({...rec,at:0})!==JSON.stringify({...(st||{}),at:0})){farmData.autoScale=rec;changed=true;}
  const overrides=farmData.sheds.filter(s=>s.scaleOverride!=null);
  if(overrides.length){overrides.forEach(s=>{s.scaleOverride=null;});changed=true;}
  if(Math.abs((Number(farmData.biasFactor)||0)-v)>0.0005){farmData.biasFactor=v;changed=true;}
  if(first&&before&&!farmData.autoScaleSwitch){
    const after=asSnapshot();
    farmData.autoScaleSwitch={at:Date.now(),v,n,rows:Object.keys(before).map(id=>({id:Number(id),old:before[id].old,from:before[id].kg,to:after[id]?after[id].kg:null}))};
    if(typeof pwActivity==='function')pwActivity('settings',`Scale correction is now automatic: ${(v*100).toFixed(1)}% for every shed (from ${n} kill sheet${n===1?'':'s'})${overrides.length?' · per-shed corrections cleared: '+overrides.map(s=>'Shed '+s.id).join(', '):''}`);
  }else if(changed&&moved&&st&&typeof pwActivity==='function')pwActivity('settings',`Scale correction updated automatically: ${(st.v*100).toFixed(1)}% → ${(v*100).toFixed(1)}% (${n} kill sheets)`);
  try{localStorage.setItem(asCarryKey(),JSON.stringify({v,at:Date.now()}));}catch(e){}
  if(changed){
    asSig='';try{saveState();schedulePush();}catch(e){}
    gompertzCache=new Map();autoPlanCache=new Map();farmRangeCache=null;
    if(typeof scheduleRender==='function')scheduleRender(60);
  }
}
// Sheds whose own kill sheets are far from the farm figure
function autoScaleOutliers(){
  const st=farmData&&farmData.autoScale;if(!st||!st.per)return [];
  return Object.entries(st.per).filter(([id,x])=>x.n>=2&&Math.abs(x.v-st.v)>AS_ALERT).map(([id,x])=>({id:Number(id),v:x.v,n:x.n,diff:x.v-st.v}));
}
function asPct(v){return (Number(v)*100).toFixed(1)+'%';}
function asWhen(at){const d=new Date(at||Date.now());return d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});}
// The read-only line on a shed card
function autoScaleLineHtml(shed){
  const st=farmData&&farmData.autoScale;if(!st||!shed)return '';
  const tc=shed.targetCurve||{};if(!TARGET_DAYS.some(d=>Number(tc[d])>0)&&!(shed.inYardSamples||[]).length)return '';
  return `<div class="as-line" title="Shed scales read heavier than the plant. ProdWise learns this from every kill sheet; it can’t be changed by hand.">${typeof psIcon==='function'?psIcon('M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z',16):''}<span>In-yard weights × <b>${asPct(st.v)}</b> farm scale correction · ${st.n?`learned from <b>${st.n} kill sheet${st.n===1?'':'s'}</b>`:'carried over from the last batch'} · updated ${escapeHtml(asWhen(st.at))}</span><span class="as-lock">${typeof psIcon==='function'?psIcon('M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',14):''}automatic</span></div>`;
}
// Settings › Weights & result: read-only card
function autoScaleCardHtml(){
  const st=farmData&&farmData.autoScale;if(!st)return '';
  const ic=d=>`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const shedsUsed=Object.keys(st.per||{}).map(k=>'Shed '+k).join(', ');
  return `<section class="fs-group set-wide"><span class="fs-sec-label">Shed weight to plant weight</span>
    <div class="as-card"><div class="as-head"><span class="as-ic">${ic('M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z')}</span><div class="as-ht"><b>Scale correction · farm-wide</b><span>In-yard (shed-scale) weights × this = plant weight. Kill sheets are never changed.</span></div>
      <div class="as-val"><b>${asPct(st.v)}</b><span class="as-lock">${ic('M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4').replace(/22/g,'14')}automatic</span></div></div>
    <div class="as-facts"><div><span>Learned from</span><b>${st.n?`${st.n} kill sheet${st.n===1?'':'s'}`:'last batch'}</b><small>${st.n?escapeHtml(shedsUsed):'no kill sheets yet this batch'}</small></div>
      <div><span>Last updated</span><b>${escapeHtml(asWhen(st.at))}</b><small>${st.prev?`was ${asPct(st.prev)}`:'first value'}</small></div>
      <div><span>Range of kill sheets</span><b>${st.min!=null?`${asPct(st.min)} – ${asPct(st.max)}`:'—'}</b><small>${st.n?'the middle one is used':'—'}</small></div></div>
    <p class="as-note">ProdWise compares every kill sheet with that shed’s in-yard weights and keeps the farm figure up to date. It needs at least 2 kill sheets, moves at most 2 points at a time, and carries over to the next batch. It can’t be typed by hand.</p></div></section>`;
}
// Settings › Per pair & shed: the scale check for one shed
function autoScaleCheckHtml(shed){
  const st=farmData&&farmData.autoScale,x=st&&st.per&&st.per[shed.id];
  if(!st||!x)return '<span class="set-muted">No kill sheet yet</span>';
  const off=x.n>=2&&Math.abs(x.v-st.v)>AS_ALERT,pts=Math.abs(x.v-st.v)*100;
  return `<span class="as-chk ${off?'warn':'ok'}" title="This shed’s own kill sheets say ${asPct(x.v)}; the farm uses ${asPct(st.v)}">${off?'Check the scale':'OK'} · ${asPct(x.v)}</span> <span class="set-muted">${off?`${pts.toFixed(1)} points ${x.v<st.v?'under':'over'} the farm`:`${x.n} kill sheet${x.n===1?'':'s'}`}</span>`;
}
// Alerts (bell) and Home "Needs you"
function autoScaleAlerts(){
  return autoScaleOutliers().map(o=>{const g=Math.floor((farmData.sheds.findIndex(s=>s.id===o.id))/2)+1;
    return {kind:'warn',msg:`<strong>Shed ${o.id}</strong> — Its scale reads ${o.diff<0?'heavy':'light'}. Kill sheets say ${asPct(o.v)}, the farm is at ${asPct(farmData.autoScale.v)}. Check the scale is level and zeroed.`,tab:'g'+g};});
}
function autoScaleNeeds(){
  return autoScaleOutliers().map(o=>{const g=Math.floor((farmData.sheds.findIndex(s=>s.id===o.id))/2)+1;
    return {tone:'warn',title:`Check Shed ${o.id}'s scale`,sub:`Its kill sheets say ${asPct(o.v)}, the farm is at ${asPct(farmData.autoScale.v)} — in-yard weights may be ${Math.abs(o.diff*100).toFixed(0)}% ${o.diff<0?'too high':'too low'}`,act:`data-tab="g${g}"`};});
}
// One-time note after the switch (once per device)
function autoScaleNoteMaybe(){
  const sw=farmData&&farmData.autoScaleSwitch;if(!sw||Date.now()-sw.at>14*864e5)return;
  const k='pw-autoscale-seen:'+sw.at;try{if(localStorage.getItem(k))return;}catch(e){return;}
  if(document.getElementById('asNote'))return;
  const rows=(sw.rows||[]).map(r=>`<tr><td>Shed ${r.id}</td><td class="num muted">${r.old!=null?asPct(r.old):'none'}</td><td class="num">${r.from!=null&&r.to!=null?`${r.from.toFixed(2)} → <b>${r.to.toFixed(2)} kg</b>`:'—'}</td></tr>`).join('');
  const box=document.createElement('div');box.id='asNote';box.className='as-modal';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','asNoteT');
  box.innerHTML=`<div class="as-panel"><div class="as-ph"><span class="as-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/></svg></span><div><b id="asNoteT">Scale correction is now automatic</b><span>One farm figure, learned from every kill sheet: ${asPct(sw.v)}</span></div></div>
    <div class="as-pb"><p>The shed scales read heavier than the plant. ProdWise now works out by how much from all your kill sheets and uses that for every shed. The old per-shed corrections are cleared. What changed today:</p>
    <table class="as-tbl"><thead><tr><th>Shed</th><th class="num">Was</th><th class="num">Weight today</th></tr></thead><tbody>${rows||'<tr><td colspan="3">No sheds with birds today.</td></tr>'}</tbody></table>
    <p class="as-small">Pickup plans and the result use the new weights from now on. The Activity log keeps this note.</p></div>
    <div class="as-pf"><button type="button" class="as-ok" data-as-ok title="Close this note">Got it</button></div></div>`;
  document.body.appendChild(box);
  setTimeout(()=>{const b=box.querySelector('[data-as-ok]');if(b)b.focus();},50);
}
document.addEventListener('click',e=>{
  if(e.target.closest&&(e.target.closest('[data-as-ok]')||e.target.id==='asNote')){const sw=farmData&&farmData.autoScaleSwitch;try{if(sw)localStorage.setItem('pw-autoscale-seen:'+sw.at,'1');}catch(x){}const m=document.getElementById('asNote');if(m)m.remove();}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('asNote')){const sw=farmData&&farmData.autoScaleSwitch;try{if(sw)localStorage.setItem('pw-autoscale-seen:'+sw.at,'1');}catch(x){}document.getElementById('asNote').remove();}});
// Run when the app has its batch, then whenever the weights it learns from change
setInterval(()=>{try{autoScaleSync();autoScaleNoteMaybe();}catch(e){}},5000);
setTimeout(()=>{try{autoScaleSync();autoScaleNoteMaybe();}catch(e){}},2500);
