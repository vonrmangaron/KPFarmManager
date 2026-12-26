// ── Manager home + Farm settings (2026-10) ─────────────────────────────
// Home answers what a manager checks every day: where the batch will finish,
// birds, feed (to order, booked, in silos, when silos run low), what needs
// doing and the next 7 days. Farm settings holds every setting that changes
// the projection or the feed forecast, with the ones not at normal first.
// Nothing here calculates anything new: it only shows the app's own figures.

function mgrToday(){return dateOnly(new Date());}
function mgrDays(a,b){return Math.round((dateOnly(b)-dateOnly(a))/864e5);}
function mgrWhen(d){const n=mgrDays(mgrToday(),d);return n===0?'Today':n===1?'Tomorrow':fmtShortNoYear(d);}
// A small calendar tile for a day: weekday over the date number; today filled amber, tomorrow outlined
function mgrDayTile(d){
  const dt=dateOnly(d),n=mgrDays(mgrToday(),dt);
  const wd=dt.toLocaleDateString('en-GB',{weekday:'short'}).toUpperCase(),mo=dt.toLocaleDateString('en-GB',{month:'short'});
  const cls=n===0?' today':n===1?' tomorrow':'';
  const tip=n===0?'Today':n===1?'Tomorrow':dt.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  return `<span class="mgr-day${cls}" title="${escapeAttr(tip)}"><span class="mgr-day-wd">${n===0?'TODAY':wd}</span><b>${dt.getDate()}</b><span class="mgr-day-mo">${escapeHtml(mo)}</span></span>`;
}
function mgrT(kg){return `${Math.round((Number(kg)||0)/1000).toLocaleString('en-US')} t`;}
function mgrPlaced(){return (farmData&&farmData.sheds||[]).filter(s=>s.placementDate);}

// Pickups still to come per shed: kill-sheet ones already entered, then your planned ones (never the auto plan)
function mgrComingPickups(shed){
  const today=mgrToday();const real=(shed.pickups||[]).filter(p=>p.date&&dateOnly(p.date)>today).map(p=>({date:dateOnly(p.date),birds:Number(p.birds)||0}));
  const realDates=new Set((shed.pickups||[]).map(p=>iso(p.date)));
  const plan=(shed.predictedPickups||[]).filter(p=>p.date&&dateOnly(p.date)>today&&!realDates.has(iso(p.date))).map(p=>({date:dateOnly(p.date),birds:Number(p.birds)||0,planned:true}));
  return real.concat(plan).sort((a,b)=>a.date-b.date);
}
// Each pair's silo run-out (with booked loads), soonest first
function mgrSiloOutlook(){
  return [1,2,3,4].filter(g=>shedsForGroup(g).some(s=>s.placementDate)).map(g=>{
    let dep=null,f=null;try{f=computeSiloForecast(g,{start:0,end:60},{realOnly:true});dep=f&&f.depletedDate?dateOnly(f.depletedDate):null;}catch(e){}
    // A load already booked for this pair after the run-low day: no "book a load" alert, as long as the silos
    // still hold feed until it arrives (they only dip into the safety stock). If they'd run empty first, say so.
    const today=mgrToday();
    const booked=dep?farmLoads.filter(l=>l.date&&dateOnly(l.date)>=dep&&!loadReceived(l)&&Number(l.splitKg&&l.splitKg[g])>0).map(l=>dateOnly(l.date)).sort((a,b)=>a-b)[0]||null:null;
    let empty=null;if(f&&f.rows)for(const row of f.rows){if(row.balance!=null&&!row.isPast&&row.consumption>0&&row.balance<=0&&dateOnly(row.date)>=today){empty=dateOnly(row.date);break;}}
    const covered=!!booked&&!(empty&&empty<booked);
    const r=latestReading(g);
    // Sheds still holding birds more than a day after the silos run low — the rest are being run down for clean-out (2026-10-29)
    const out=s=>typeof shedOutDate==='function'?shedOutDate(s):s.cleanoutDate?dateOnly(s.cleanoutDate):null;
    const feeding=dep?shedsForGroup(g).filter(s=>s.placementDate&&!s.closed&&!(out(s)&&mgrDays(dep,out(s))<=1)).map(s=>s.id):[];
    return {g,dep,days:dep?mgrDays(mgrToday(),dep):null,feeding,reading:r,stock:r?readingTotalKg(r):null,readAge:r?mgrDays(dateOnly(r.date),mgrToday()):null,booked,covered,empty};
  }).sort((a,b)=>(a.dep?a.dep.getTime():Infinity)-(b.dep?b.dep.getTime():Infinity));
}
// A pair's feed alert is due: runs low within the warning days (Settings › Alerts), birds still eating,
// and no booked load already covers it
function feedAlertDue(x){return !!x&&!!x.dep&&x.days<=feedWarnDays()&&x.feeding.length>0&&!x.covered;}
function mgrFeedingLabel(x){const f=x.feeding||[];return f.length&&f.length<shedsForGroup(x.g).filter(s=>s.placementDate&&!s.closed).length?'Shed'+(f.length===1?' ':'s ')+f.join(' & '):pairLabel(x.g);}
// Up to 4 things to do now; growth notes stay in the bell
function mgrNeeds(silos){
  const out=typeof closeNeeds==='function'?closeNeeds():[],today=mgrToday(),hour=new Date().getHours();
  if(typeof pairAllClosed==='function')silos=silos.filter(x=>!pairAllClosed(x.g));   // finished pairs: no silo reminders
  // Sheds with no placement date or no birds yet: one row to the Set up sheds page
  const unset=farmData?farmData.sheds.filter(s=>!s.placementDate||!(Number(s.initialPopulation)>0)):[];
  if(unset.length)out.push({tone:'warn',title:`Set up ${unset.length===farmData.sheds.length?'the sheds':unset.length+' shed'+(unset.length===1?'':'s')}`,sub:'Placement date and birds placed still missing',act:'data-tab="shedsetup"'});
  silos.filter(x=>feedAlertDue(x)&&!x.booked).forEach(x=>out.push({tone:x.days<=3?'bad':'warn',title:`Book a load for ${mgrFeedingLabel(x)}`,sub:`Silos run low ${/^(today|tomorrow)$/i.test(mgrWhen(x.dep))?mgrWhen(x.dep).toLowerCase():mgrWhen(x.dep)}${x.days>1?`, in ${x.days} days`:''}`,act:`data-tab="g${x.g}"`}));
  // booked, but the silos run empty before it comes: bring it forward
  silos.filter(x=>feedAlertDue(x)&&x.booked).forEach(x=>out.push({tone:'bad',title:`Bring the ${fmtShortNoYear(x.booked)} load forward for ${mgrFeedingLabel(x)}`,sub:`Silos run empty ${/^(today|tomorrow)$/i.test(mgrWhen(x.empty))?mgrWhen(x.empty).toLowerCase():mgrWhen(x.empty)}, before it arrives`,act:'data-mgr-loads'}));
  // Mortality not entered since before yesterday (sheds that still have birds)
  const late=mgrPlaced().filter(s=>{if(s.closed)return false;const c=s.cleanoutDate?dateOnly(s.cleanoutDate):null;if(c&&c<today)return false;const u=s.mortalityUpdatedAt?dateOnly(s.mortalityUpdatedAt):null;return !u||mgrDays(u,today)>=2;});
  if(late.length)out.push({tone:'warn',title:`Enter mortality for ${late.length===mgrPlaced().length?'all sheds':late.length+' shed'+(late.length===1?'':'s')}`,sub:'Not updated for 2 days or more',act:'data-mgr-mort'});
  silos.filter(x=>!x.reading||x.readAge>=2).forEach(   // 2026-12-13, the user: '2 days' (was: every day after 9 AM)
x=>out.push({tone:'warn',title:`Read the silos for ${pairLabel(x.g)}`,sub:x.reading?`Last reading ${mgrWhen(dateOnly(x.reading.date)).toLowerCase()==='today'?'today':fmtShortNoYear(x.reading.date)}`:'No reading yet this batch',act:'data-mgr-silo'}));
  const unrcv=farmLoads.filter(l=>l.date&&!loadReceived(l)&&dateOnly(l.date)<today).length;
  if(unrcv>0)out.push({tone:'warn',title:`Tick Received for ${unrcv} load${unrcv===1?'':'s'}`,sub:'Past trucks not ticked yet — add the docket weight too',act:'data-mgr-loads'});
  const sum=farmLoadsSummary();if(sum.needsActual>0&&!unrcv)out.push({tone:'warn',title:`Enter docket weights for ${sum.needsActual} load${sum.needsActual===1?'':'s'}`,sub:'Delivered loads still on their planned weight',act:'data-mgr-loads'});
  const est=mgrPlaced().reduce((n,s)=>n+(s.pickups||[]).filter(p=>p.date&&dateOnly(p.date)<=today&&p.weightEstimated).length,0);
  if(est>0)out.push({tone:'warn',title:`Enter kill-sheet weights for ${est} pickup${est===1?'':'s'}`,sub:'Past pickups still on an estimated weight',act:'data-mgr-pickups'});
  if(typeof autoScaleNeeds==='function'){try{out.push(...autoScaleNeeds());}catch(e){}}
  return out.slice(0,4);
}
// Loads and pickups for today and the next 6 days
// This week (2026-10-23): every day of the next 7 with its loads and pickups, for the strip + event list
function mgrWeekDays(){
  const today=mgrToday(),out=[];
  for(let i=0;i<7;i++)out.push({date:addDays(today,i),loads:[],pick:[]});
  const at=d=>out.find(x=>iso(x.date)===iso(d));
  farmLoads.forEach(l=>{if(!l.date)return;const x=at(dateOnly(l.date));if(x)x.loads.push(l);});
  mgrPlaced().forEach(s=>(s.pickups||[]).concat((s.predictedPickups||[]).map(p=>({...p,planned:true}))).forEach(p=>{if(!p.date)return;const d=dateOnly(p.date),x=at(d);if(!x||x.pick.some(q=>q.shed===s.id))return;x.pick.push({shed:s.id,birds:Number(p.birds)||0,final:!!p.isFinal,planned:!!p.planned,age:ageInDays(s,d)});}));
  out.forEach(x=>x.pick.sort((a,b)=>a.shed-b.shed));
  return out;
}
// Birds are always caught the evening before the kill-sheet date (the user, 2026-12-24): a pickup dated today is
// already gone this morning, one dated tomorrow is caught tonight.
function pkWhen(date){const n=mgrDays(mgrToday(),dateOnly(date));return n<=0?'gone':n===1?'tonight':'';}
let mgrWeekSel=null;   // a day picked in the strip (iso), or null for the whole week
document.addEventListener('click',e=>{const d=e.target.closest&&e.target.closest('[data-wk-day]');if(!d)return;mgrWeekSel=mgrWeekSel===d.dataset.wkDay?null:d.dataset.wkDay;render();});
function mgrWeekHtml(){
  const days=mgrWeekDays(),WD=['SUN','MON','TUE','WED','THU','FRI','SAT'],todayK=iso(mgrToday());
  if(mgrWeekSel&&!days.some(x=>iso(x.date)===mgrWeekSel))mgrWeekSel=null;
  const kgOf=l=>l.actualKg!=null?Number(l.actualKg)||0:Number(l.plannedKg)||0;
  const nLoads=days.reduce((n,x)=>n+x.loads.length,0),tLoads=days.reduce((n,x)=>n+x.loads.reduce((m,l)=>m+kgOf(l),0),0);
  const picks=days.flatMap(x=>x.pick),nFin=picks.filter(p=>p.final).length,nBirds=picks.reduce((n,p)=>n+p.birds,0);
  const I={feed:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17h13V7H3zM16 10h3l2 3v4h-5"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    pick:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>'};
  const strip=days.map(x=>{const k=iso(x.date),has=x.loads.length||x.pick.length;
    return `<button type="button" class="wk-day${k===todayK?' today':''}${k===mgrWeekSel?' sel':''}${has?'':' empty'}" data-wk-day="${k}" title="${escapeAttr(fmtShortNoYear(x.date))}${has?'':' · nothing booked'}" aria-pressed="${k===mgrWeekSel}"><small>${WD[x.date.getDay()]}</small><b>${x.date.getDate()}</b><span class="wk-dots">${x.loads.length?`<i class="wk-dot feed">${I.feed}</i>`:''}${x.pick.length?`<i class="wk-dot pick">${I.pick}</i>`:''}</span></button>`;}).join('');
  const evs=[];
  days.filter(x=>!mgrWeekSel||iso(x.date)===mgrWeekSel).forEach(x=>{
    const when=`<span class="wk-when"><small>${WD[x.date.getDay()]}</small><b>${x.date.getDate()}</b></span>`;
    x.loads.forEach(l=>{const gs=[1,2,3,4].filter(g=>Number(l.splitKg&&l.splitKg[g])>0);
      evs.push(`<div class="wk-ev">${when}<span class="wk-ic feed">${I.feed}</span><span class="wk-tx"><b>Feed load${l.feedType?' · '+escapeHtml(feedTypeLabel(l.feedType).toLowerCase()):''}</b><span>${gs.map(g=>`${escapeHtml(pairLabel(g))} ${mgrT(Number(l.splitKg[g]))}`).join(' · ')||'not split yet'}</span></span><span class="wk-amt">${mgrT(kgOf(l))}</span></div>`);});
    x.pick.forEach(p=>evs.push(`<div class="wk-ev">${when}<span class="wk-ic pick">${I.pick}</span><span class="wk-tx"><b>${p.final?'Final pickup':'Pickup'} · Shed ${p.shed}</b><span>${pkWhen(x.date)==='gone'?'picked up last night · ':pkWhen(x.date)==='tonight'?'caught tonight · ':''}${p.final?'clean-out · ':''}day ${p.age}${p.planned?' · planned':''}</span></span><span class="wk-amt">${p.birds.toLocaleString('en-US')}<small>birds</small></span></div>`));
  });
  const chips=[nLoads?`<span class="wk-chip feed">${nLoads} load${nLoads===1?'':'s'} · ${mgrT(tLoads)}</span>`:'',picks.length?`<span class="wk-chip pick">${nFin&&nFin===picks.length?`${nFin} final pickup${nFin===1?'':'s'}`:`${picks.length} pickup${picks.length===1?'':'s'}`} · ${nBirds.toLocaleString('en-US')} birds</span>`:''].join('');
  return `<section class="mgr-card mgr-week2">
      <div class="wk-head"><span class="mgr-title">This week</span><span class="wk-chips">${chips}</span></div>
      <div class="wk-strip">${strip}</div>
      ${evs.length?`<div class="wk-list">${evs.join('')}</div>`:`<p class="mgr-none">${mgrWeekSel?'Nothing booked that day.':'No loads or pickups in the next 7 days.'}</p>`}
      <div class="wk-foot"><span>${mgrWeekSel?'Showing one day · tap it again for the whole week':'Tap a day to see just that day'}</span><button type="button" class="mgr-link" data-mgr-loads>Feed loads ›</button></div>
    </section>`;
}
function mgrWeek(){
  const today=mgrToday(),end=addDays(today,6),days=new Map();
  const day=d=>{const k=iso(d);if(!days.has(k))days.set(k,{date:d,loads:[],pick:[]});return days.get(k);};
  farmLoads.forEach(l=>{if(!l.date)return;const d=dateOnly(l.date);if(d<today||d>end)return;day(d).loads.push(l);});
  mgrPlaced().forEach(s=>(s.pickups||[]).concat((s.predictedPickups||[]).map(p=>({...p,planned:true}))).forEach(p=>{if(!p.date)return;const d=dateOnly(p.date);if(d<today||d>end)return;const x=day(d);if(!x.pick.some(q=>q.shed===s.id&&iso(q.date)===iso(d)))x.pick.push({shed:s.id,birds:Number(p.birds)||0,date:d,final:!!p.isFinal,planned:!!p.planned,age:ageInDays(s,d)});}));
  return [...days.values()].sort((a,b)=>a.date-b.date).map(x=>{
    const parts=[];
    if(x.pick.length){const b=x.pick.reduce((n,p)=>n+p.birds,0);parts.push(`${pkWhen(x.date)==='gone'?'Picked up last night:':'Pickup'+(x.pick.length>1?'s':'')+(pkWhen(x.date)==='tonight'?' tonight:':'')} Shed${x.pick.length>1?'s':''} ${x.pick.map(p=>p.shed).sort((a,b)=>a-b).join(', ')} · ${b.toLocaleString('en-US')} birds`);}
    if(x.loads.length){const kg=x.loads.reduce((n,l)=>n+(l.actualKg!=null?Number(l.actualKg):Number(l.plannedKg)||0),0);const types=[...new Set(x.loads.map(l=>l.feedType).filter(Boolean))];const pairs=[...new Set(x.loads.flatMap(l=>[1,2,3,4].filter(g=>Number(l.splitKg&&l.splitKg[g])>0)))].sort();
      parts.push(`Feed ${x.loads.length>1?x.loads.length+' loads · ':''}${mgrT(kg)}${types.length?' '+types.join(' + '):''}${pairs.length?' → '+pairs.map(g=>pairLabel(g).replace('Sheds ','')).join(', '):''}`);}
    return {date:x.date,text:parts.join(' · ')};
  });
}

function renderHomeView(){
  const t=computeFarmTotals();
  if(!t.hasData)return renderDashboardView();
  const today=mgrToday(),sheds=mgrPlaced();
  const e=farmTotalsEarly(),lr=lastHistoryRec(),lk=lr?historyKpis(lr):null;
  const span=(a,b,dp)=>{if(a==null||!(e&&e.hasData))return b.toFixed(dp);const lo=Math.min(a,b),hi=Math.max(a,b);return lo.toFixed(dp)===hi.toFixed(dp)?hi.toFixed(dp):`${lo.toFixed(dp)}–${hi.toFixed(dp)}`;};
  const ec=e&&e.hasData?e:null;
  const placed=sheds.reduce((n,s)=>n+(Number(s.initialPopulation)||0),0);
  const live=sheds.reduce((n,s)=>n+Math.max(0,liveAtStartOfDay(s,today)),0);
  const picked=sheds.reduce((n,s)=>n+(s.pickups||[]).filter(p=>p.date&&dateOnly(p.date)<=today).reduce((m,p)=>m+(Number(p.birds)||0),0),0);
  const mort=sheds.reduce((n,s)=>n+Math.max(0,Number(s.mortality)||0),0);
  const first=sheds.map(s=>dateOnly(s.placementDate)).reduce((a,b)=>b<a?b:a);
  const day=Math.max(0,mgrDays(first,today));
  const cleans=sheds.map(s=>s.cleanoutDate?dateOnly(s.cleanoutDate):null).filter(Boolean).sort((a,b)=>a-b);
  const cycleDays=cleans.length?Math.max(1,mgrDays(first,cleans[cleans.length-1])):null;
  const fo=farmFeedToOrder();
  const silos=mgrSiloOutlook();
  const inSilos=silos.reduce((n,x)=>n+(x.stock||0),0),allRead=silos.length&&silos.every(x=>x.reading&&x.readAge===0);
  let perDay=0;sheds.forEach(s=>{perDay+=shedFeedOn(s,today)||0;});
  const needs=mgrNeeds(silos);
  const week=mgrWeek();
  const off=farmSettingsNotNormal();
  const firstLow=silos.find(x=>x.dep)||silos[0];

  // Where we'll finish: cFCR and FCR tiles ("low / to high"), then last batch with a verdict
  const rng=(a,b)=>{if(a==null||!(e&&e.hasData))return {lo:b,hi:b};return {lo:Math.min(a,b),hi:Math.max(a,b)};};
  const rv=(r,dp)=>r.lo.toFixed(dp)===r.hi.toFixed(dp)?r.hi.toFixed(dp):`<span>${r.lo.toFixed(dp)}</span><span><span class="mgr-ft-to">to</span>${r.hi.toFixed(dp)}</span>`;
  const rc=rng(ec&&ec.cfcr,t.cfcr),rf=rng(ec&&ec.fcr,t.fcr);
  let verdict='';
  if(lk&&Number.isFinite(lk.cfcr)&&lk.cfcr>0){
    const L=lk.cfcr,near=0.005;
    const [cls,txt]=rc.hi<L-near?['good','better than last batch']
      :rc.lo>L+near?['bad','higher than last batch']
      :(rc.hi-L>0.01&&L-rc.lo<=0.01)?['warn','similar to slightly higher']
      :(L-rc.lo>0.01&&rc.hi-L<=0.01)?['good','similar to slightly lower']
      :['neutral','about the same'];
    verdict=`<span class="mgr-verdict ${cls}" title="cFCR: lower is better">${txt}</span>`;
  }
  // Top row (2026-10-17): four equal KPI tiles, then the jobs and the flock side by side
  const lkC=lk&&Number.isFinite(lk.cfcr)&&lk.cfcr>0?lk.cfcr:null;
  // max · middle · min (2026-12-15, the user: 'Max, Middle (avg estimate), Min … max small or grayed out and middle is that
  // big black one, and min is grayed out … where my result will play'): the middle of the range is the estimate
  const tv=r=>{if(r.lo.toFixed(3)===r.hi.toFixed(3))return `${r.hi.toFixed(3)}`;const mid=(r.lo+r.hi)/2;
    return `<span class="mk-rng"><span class="mk-rlo" title="Lowest: the last birds go ${PROJ_EARLY_DAYS} days early">${r.lo.toFixed(3)}</span><span class="mk-rm" title="The middle of the range: the best single estimate">${mid.toFixed(3)}</span><span class="mk-rhi" title="Highest: the last birds go on the plant's clean-out date">${r.hi.toFixed(3)}</span><span class="mk-rl">Min</span><span class="mk-rline" aria-hidden="true"></span><span class="mk-rl r">Max</span></span>`;};
  // the Cfcr2.45 range drawn on a scale around last batch
  let rangeBar='';
  if(lkC!=null){const lo=Math.min(rc.lo,lkC)-0.03,hi=Math.max(rc.hi,lkC)+0.03,P=v=>((v-lo)/(hi-lo)*100).toFixed(1);
    rangeBar=`<div class="mk-range" title="Projected range ${rc.lo.toFixed(3)}–${rc.hi.toFixed(3)}, middle ${((rc.lo+rc.hi)/2).toFixed(3)} · last batch ${lkC.toFixed(3)} (lower is better)"><i style="left:${P(rc.lo)}%;width:${Math.max(1.5,P(rc.hi)-P(rc.lo))}%"></i>${rc.hi-rc.lo>=0.0005?`<u style="left:${P((rc.lo+rc.hi)/2)}%"></u>`:''}<b style="left:${P(lkC)}%"></b></div>`;}
  let rt=null;try{const bm=batchMeasured(new Date());rt=bm&&bm.kpi;}catch(e){}
  const rtLine=k=>rt&&rt[k]>0?`<button type="button" class="mk-today" data-tab="dashboard" data-rec-today title="From records only: dockets, silo readings and plant weights — tap for the workings"><span>Today</span><b>${rt[k].toFixed(3)}</b><span>from records</span></button>`:'';
  const mortPct=placed?mort/placed*100:0;
  const kpis=`<div class="mk-strip">
      <div class="mk-tile hero k-green" title="Projected Cfcr2.45 at clean-out (FCR corrected to 2.45 kg). Min = the last birds go ${PROJ_EARLY_DAYS} days early · max = on the clean-out date."><div class="mk-top"><span class="mgr-k">Cfcr2.45 · finish</span><span class="mk-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 15 5-5 4 4 7-7"/></svg></span></div><b class="mk-v">${tv(rc)}</b>${rangeBar}
        <span class="mk-s">${lkC!=null?`last batch ${escapeHtml(String(lr.batch||''))} · ${lkC.toFixed(3)} ${verdict}`:'FCR corrected to 2.45 kg'}</span>${ec&&Math.abs(ec.cfcr-t.cfcr)>=0.0005?`<span class="mk-s faint">Min = last birds ${PROJ_EARLY_DAYS} days early · max = on the clean-out date</span>`:''}${rtLine('cfcr')}</div>
      <div class="mk-tile k-blue" title="Projected FCR at clean-out"><div class="mk-top"><span class="mgr-k">FCR · finish</span><span class="mk-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg></span></div><b class="mk-v">${tv(rf)}</b><span class="mk-s">feed ÷ live weight</span>${rtLine('fcr')}</div>
      <div class="mk-tile k-amber"><div class="mk-top"><span class="mgr-k">Birds on hand</span><span class="mk-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="M16 4a3 3 0 0 1 0 6M21 20c0-2.5-1.8-4.3-4-4.8"/></svg></span></div><b class="mk-v">${live.toLocaleString('en-US')}</b><span class="mk-s">of ${placed.toLocaleString('en-US')} placed</span><div class="mk-foot"><span>Picked up</span><b>${picked.toLocaleString('en-US')}</b></div></div>
      <div class="mk-tile k-red"><div class="mk-top"><span class="mgr-k">Mortality</span><span class="mk-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/></svg></span></div><b class="mk-v">${mortPct.toFixed(1)}%</b><span class="mk-s">${mort.toLocaleString('en-US')} birds <span class="mgr-verdict ${mortPct>4?'bad':'good'}" title="Livability target ≥ 96%">${mortPct>4?'above 4% target':'within 4% target'}</span></span><div class="mk-foot"><span>Livability</span><b>${(100-mortPct).toFixed(1)}%</b></div></div>
    </div>`;
  const ACT_LABEL=[['data-mgr-loads','Feed loads'],['data-mgr-mort','Enter mortality'],['data-mgr-silo','Record reading'],['data-mgr-pickups','Pickups'],['data-close-go','Close shed'],['data-lo-go','Enter leftover'],['data-carry-use','Use it'],['data-tab="shedsetup"','Set up'],['data-tab="g','Open']];
  const actLabel=a=>{const f=ACT_LABEL.find(([k])=>String(a).includes(k));return f?f[1]:'Open';};
  const needsHtml=`<section class="mgr-card mk-needs">
      <span class="mgr-k">Needs you</span>
      ${needs.length?`<div class="mk-need-list">${needs.map(n=>`<button type="button" class="mk-need ${n.tone}" ${n.act}><span class="mk-need-tx"><b>${escapeHtml(n.title)}</b><span>${escapeHtml(n.sub)}</span></span><span class="mk-need-go${n.tone==='bad'?' primary':''}">${actLabel(n.act)}</span></button>`).join('')}</div>`:`<p class="mgr-none">Nothing needs you right now.</p>`}
    </section>`;
  const deadPct=placed?mort/placed*100:0,pickPct=placed?picked/placed*100:0,livePct=Math.max(0,100-deadPct-pickPct);
  const flock=`<section class="mgr-card mk-flock">
      <span class="mgr-k">Flock</span>
      <div class="mk-stack" role="img" aria-label="${live.toLocaleString('en-US')} on hand, ${picked.toLocaleString('en-US')} picked up, ${mort.toLocaleString('en-US')} dead of ${placed.toLocaleString('en-US')} placed"><i class="on" style="width:${livePct.toFixed(2)}%"></i><i class="pk" style="width:${pickPct.toFixed(2)}%"></i><i class="dd" style="width:${deadPct.toFixed(2)}%"></i></div>
      <div class="mk-lg"><div><span><i class="on"></i>On hand</span><b>${live.toLocaleString('en-US')}</b></div><div><span><i class="pk"></i>Picked up</span><b>${picked.toLocaleString('en-US')}</b></div><div><span><i class="dd"></i>Dead</span><b>${mort.toLocaleString('en-US')}</b></div></div>
      <button type="button" class="mgr-link" data-tab="dashboard">Result detail: PIF, ALW, dockets &amp; leftover ›</button>
    </section>`;
  const siloRows=silos.map(x=>`<div class="mgr-silo"><span class="mgr-dot ${feedAlertDue(x)&&x.days<=3?'bad':feedAlertDue(x)?'warn':'ok'}"></span><span class="mgr-silo-name">${pairLabel(x.g)}</span><span class="mgr-silo-stock">${x.stock!=null?mgrT(x.stock):'—'}</span><span class="mgr-silo-when${x.dep&&x.days<=10?' low':''}">${x.dep?`${mgrWhen(x.dep)}${x.days>1?` · ${x.days} days`:''}`:'Lasts to clean-out'}</span></div>`).join('');
  const feed=`<section class="mgr-card mgr-feed">
      <div class="mgr-feed-head"><span class="mgr-title">Feed</span><span class="mgr-sub">to clean-out</span></div>
      <div class="mgr-tiles">
        <div class="mgr-tile accent"><span>Still to order</span><b>${fo?mgrT(fo.expected):'—'}</b>${fo&&Math.abs(fo.safe-fo.expected)>=500?`<em>${mgrT(fo.safe)} if no more pickups</em>`:''}</div>
        <div class="mgr-tile"><span>Booked</span><b>${fo?mgrT(fo.booked):'—'}</b></div>
        <div class="mgr-tile"><span>In silos</span><b>${mgrT(inSilos)}</b><em>${allRead?'read today':'latest readings'}</em></div>
        <div class="mgr-tile"><span>Eating per day</span><b>${mgrT(perDay)}</b></div>
      </div>
      <div class="mgr-silos"><span class="mgr-k">Silos run low (with booked loads)</span>${siloRows}</div>
      <div class="mgr-actions">
        <button type="button" class="mgr-btn primary" data-mgr-loads>Feed loads</button>
        <button type="button" class="mgr-btn" data-mgr-feed="${firstLow?firstLow.g:1}" data-mgr-compare="1" title="Opens Feed Balance with this pair: tap a day to add a test delivery">Test a delivery${firstLow?` · ${escapeHtml(pairLabel(firstLow.g))}`:''}</button>
      </div>
    </section>`;
  const weekHtml=`<section class="mgr-card mgr-week">
      <span class="mgr-k">Next 7 days</span>
      ${week.length?week.map(w=>`<div class="mgr-week-row">${mgrDayTile(w.date)}<span>${escapeHtml(w.text)}</span></div>`).join(''):'<p class="mgr-none">No loads or pickups in the next 7 days.</p>'}
    </section>`;
  const shedRows=sheds.map(s=>{const nx=mgrComingPickups(s)[0];return `<tr><td><b>${s.id}</b></td><td>${ageInDays(s,today)} d</td><td class="num">${Math.max(0,liveAtStartOfDay(s,today)).toLocaleString('en-US')}</td><td>${nx?`${escapeHtml(fmtShortNoYear(nx.date))} · ${nx.birds.toLocaleString('en-US')}${nx.planned?' <span class="mgr-plan">plan</span>':''}`:'—'}</td><td>${s.cleanoutDate?escapeHtml(fmtShortNoYear(s.cleanoutDate)):'—'}</td></tr>`;}).join('');
  const shedsHtml=`<section class="mgr-card mgr-sheds">
      <span class="mgr-k">Sheds</span>
      <div class="mgr-table-wrap"><table class="mgr-table"><thead><tr><th>Shed</th><th>Age</th><th class="num">Birds</th><th>Next pickup</th><th>Clean-out</th></tr></thead><tbody>${shedRows}</tbody></table></div>
    </section>`;
  const offHtml=off.length?`<button type="button" class="mgr-off" data-tab="farmsettings"><span><b>${off.length} farm setting${off.length===1?'':'s'} not at normal</b> and changing these numbers: ${escapeHtml(off.map(o=>o.short).join(', '))}</span><span class="mgr-off-go">Review ›</span></button>`:'';
  return `<div class="mgr-home"><div class="mgr-main">
    ${(typeof plumoHeroWrap==='function'&&window.PlumoFace&&(typeof plumoOn!=='function'||plumoOn())?plumoHeroWrap:(h=>h+(typeof plumoBevRowHtml==='function'?plumoBevRowHtml():'')))(`<div class="mgr-head">${(()=>{const last=cleans.length?cleans[cleans.length-1]:null,tot=last?daysBetween(first,last):0,pct=tot>0&&first<=today?Math.max(0,Math.min(100,daysBetween(first,today)/tot*100)):0;return tot>0?`<span class="mgr-prog" title="${Math.round(pct)}% of the batch, first placement to last clean-out"><i style="width:${pct.toFixed(1)}%"></i><em>${Math.round(pct)}%</em></span>`:'';})()}<button type="button" class="mgr-batch" data-batch-info title="Batch details"><b>Batch ${escapeHtml(String(predState.batchNumber||farmData.batchNumber||''))} · ${first>today?'starts '+escapeHtml(fmtShortNoYear(first)):'Day '+day}</b><span>${escapeHtml(fmtShortNoYear(today))}${cleans.length?` · first clean-out ${escapeHtml(fmtShortNoYear(cleans[0]))}${cleans.length>1&&iso(cleans[cleans.length-1])!==iso(cleans[0])?`, last ${escapeHtml(fmtShortNoYear(cleans[cleans.length-1]))}`:''}`:''}</span></button></div>`)}
    ${typeof changeoverHtml==='function'?changeoverHtml():''}
    ${typeof finBannerHtml==='function'?finBannerHtml():''}
    ${kpis}
    <div class="mgr-after">
    ${typeof renderGrowthChartSvg==='function'?renderGrowthChartSvg({home:true}):''}
    <div class="hm-pair">${feed}${shedsHtml}</div>
    <div class="hm-pair">${mgrFeedUseHtml()}${flock}</div>
    ${typeof leftoverCardHtml==='function'?leftoverCardHtml():''}
    ${offHtml}
    </div></div>
    <aside class="mgr-side" aria-label="Needs you, next 7 days and placement"><div class="mk-row">${needsHtml}${mgrWeekHtml()}</div>${mgrPlacementHtml()}</aside>
  </div>`;
}

// ── Home: placement at a glance, from the dockets (2026-11-10) → the printable Placement report ──
function mgrPlacementHtml(){
  if(!farmData||typeof prShedData!=='function')return '';
  const list=farmData.sheds.filter(s=>s.placementDate).map(prShedData);if(!list.length)return '';
  const f=prFarm(list),n=list.filter(x=>x.has).length;
  const st=(k,v,t)=>`<div title="${escapeAttr(t)}"><span class="mgr-k">${k}</span><b>${v}</b></div>`;
  return `<section class="mgr-card mpl">
    <div class="mfu-head"><span class="mgr-title">Placement</span><button type="button" class="mgr-link" data-tab="placement" title="Open the printable Placement report (A4)">Placement report ›</button></div>
    <div class="mpl-nums">${st('Birds placed',prInt(f.birds),'All placed sheds; from the dockets where entered')}${st('Avg DOC',prG(f.doc),'Day-old chick weight, weighted by birds')}${st('Avg flock age',prW(f.age),'Donor flock age, weighted by birds')}${st('Dockets',`${n} of ${list.length}`,'Sheds with the placement docket entered (pair Setup tab)')}</div>
  </section>`;
}

// ── Home: feed eaten so far (records) vs expected by the finish (forecast) — v237 ──
function mgrFeedUseHtml(){
  if(!farmData)return '';
  let so=null,t=null;try{so=batchMeasured(new Date());}catch(e){}try{t=computeFarmTotals();}catch(e){}
  if(!t||!t.hasData)return '';
  const today=dateOnly(new Date());
  const eaten=so&&!so.missing.length&&so.eaten>0?so.eaten:null,exp=t.totalFeed;
  const recv=carryoverTotalKg()+(farmLoads||[]).filter(l=>l.date&&dateOnly(l.date)<=today).reduce((n,l)=>n+(l.actualKg!=null?Number(l.actualKg)||0:Number(l.plannedKg)||0),0);
  let left=null;
  if(typeof dashPairInfo==='function'){const inf=[1,2,3,4].map(g=>dashPairInfo(g,today)).filter(Boolean);if(inf.length)left=inf.reduce((n,p)=>n+(p.open.length?Math.max(0,Number(p.leftover)||0):(p.lo?Number(p.lo.kg)||0:0)),0);}
  const pct=eaten!=null&&exp>0?Math.max(0,Math.min(100,eaten/exp*100)):0;
  return `<section class="mgr-card mfu" title="Eaten so far = dockets + carry-over − feed in the silos (records). Expected at finish = the forecast to clean-out.">
    <div class="mfu-head"><span class="mgr-title">Feed consumption</span><button type="button" class="mgr-link" data-tab="dashboard">Result detail ›</button></div>
    <div class="mfu-nums"><div><span class="mgr-k">Eaten so far</span><b>${eaten!=null?fmtTonnesAlways(eaten):'—'}</b>${so&&so.missing.length?`<em>needs a silo reading for ${escapeHtml(so.missing.map(pairShort).join(', '))}</em>`:''}</div>
      <div><span class="mgr-k">Expected at finish</span><b>${fmtTonnesAlways(exp)}</b></div></div>
    <div class="mfu-bar" role="img" aria-label="${pct.toFixed(0)}% of the expected feed eaten"><i style="width:${pct.toFixed(1)}%"></i><span>${eaten!=null?pct.toFixed(0)+'%':''}</span></div>
    <div class="mfu-foot">Received <b>${fmtTonnesAlways(recv)}</b>${left!=null?` · expected leftover <b>≈ ${fmtTonnesAlways(left)}</b>`:''}</div>
  </section>`;
}

// ── Farm settings ──────────────────────────────────────────────
function fsDens(){return predState.densityGlobal||{...DEFAULT_DENSITY_GLOBAL};}
function fsSetDens(k,v){const dg={...fsDens(),[k]:v};
  if(dg.targetDensity>=dg.triggerDensity)dg.targetDensity=Math.max(10,dg.triggerDensity-0.5);
  if(dg.maxDensity<dg.triggerDensity)dg.maxDensity=dg.triggerDensity;
  predState.densityGlobal=dg;}
const FS_ITEMS=[
  {key:'acc',sec:'Silos and feed',label:'Reading accuracy',hint:'Share of the silo reading the feed forecast plans with',kind:'step',min:50,max:100,step:5,fmt:v=>`${v}%`,normal:100,
    get:()=>Math.round(siloConfidence()*100),set:v=>{predState.siloConfidencePct=v;},changes:["When each pair's silos run low",'Feed still to order'],not:'FCR, cFCR or your recorded readings'},
  {key:'safety',sec:'Silos and feed',label:'Safety stock',hint:'Warn this long before the silos are empty',kind:'step',min:0,max:3,step:0.5,fmt:v=>`${v} day${v===1?'':'s'}`,normal:1,
    get:()=>siloSafetyDays(),set:v=>{predState.safetyDays=v;},changes:['When the app says silos run low','Feed alerts'],not:'FCR, cFCR or feed to order'},
  {key:'timing',sec:'Silos and feed',label:'Feed trucks arrive',hint:'Before or after the morning silo reading',kind:'seg',options:[['early','Early morning'],['day','During the day']],normal:'early',
    fmt:v=>v==='early'?'Early morning':'During the day',get:()=>deliveryTimingEarly()?'early':'day',set:v=>{predState.deliveryTiming=v;},changes:['Silo stock on delivery days'],not:'FCR or cFCR'},
  {key:'carry',sec:'Silos and feed',label:'Carried over from last batch',hint:'Feed left in the silos when the chicks arrived',kind:'step',min:0,max:300,step:1,fmt:v=>`${v} t`,normal:null,
    get:()=>Math.round(carryoverTotalKg()/100)/10,set:v=>{predState.carryoverFarmKg=Math.round(v*1000);predState.carryoverKg={1:0,2:0,3:0,4:0};predState.carryoverMode='manual';predState.carryoverAuto=null;},changes:['Feed eaten, and FCR once the batch is finished','Silo stock'],typeIn:true},
  {key:'target',sec:'Weights and result',label:'Target weight',hint:"The average bird weight you're aiming for at the end of the batch. When a shed has no clean-out date, it's used to forecast the day its birds reach this weight (its last pickup).",kind:'step',min:0.5,max:5,step:0.01,normal:null,
    fmt:v=>`${Number(v).toFixed(2)} kg`,get:()=>farmTargetKg(),set:v=>{setFarmTargetKg(v);},changes:['Last pickup date of sheds without a clean-out date'],not:'FCR, Cfcr2.45 (Baiada) or your recorded weights'},
  {key:'uplift',sec:'Weights and result',label:'Last pickup heavier',hint:'Final birds vs thinning birds at the same age',rec:()=>{const l=typeof learnedFinalUplift==='function'?learnedFinalUplift():null;return l?{pct:l.pct,each:l.each,use:Math.max(0,Math.min(15,Math.round(l.pct)))}:null;},kind:'step',min:0,max:15,step:1,fmt:v=>`+${v}%`,normal:DEFAULT_FINAL_UPLIFT_PCT,
    get:()=>Number.isFinite(Number(predState.finalUpliftPct))?Number(predState.finalUpliftPct):DEFAULT_FINAL_UPLIFT_PCT,set:v=>{predState.finalUpliftPct=v;},changes:['Projected weight of the last pickups','The result'],not:'Kill sheets you have entered'},
  {key:'trig',sec:'Pickup planning',label:'Thin when density reaches',hint:'',kind:'step',min:15,max:45,step:0.5,fmt:v=>`${v} kg/m²`,normal:null,get:()=>Number(fsDens().triggerDensity),set:v=>fsSetDens('triggerDensity',v),changes:['Auto-planned pickups in the projection']},
  {key:'tgt',sec:'Pickup planning',label:'Thin down to',hint:'',kind:'step',min:10,max:40,step:0.5,fmt:v=>`${v} kg/m²`,normal:null,get:()=>Number(fsDens().targetDensity),set:v=>fsSetDens('targetDensity',v),changes:['Auto-planned pickups in the projection']},
  {key:'max',sec:'Pickup planning',label:'Never above',hint:'',kind:'step',min:15,max:50,step:0.5,fmt:v=>`${v} kg/m²`,normal:null,get:()=>Number(fsDens().maxDensity),set:v=>fsSetDens('maxDensity',v),changes:['Auto-planned pickups in the projection']},
  {key:'tp',sec:'Pickup planning',label:'Pickups per shed',hint:'',kind:'step',min:MIN_PICKUPS_PER_SHED,max:MAX_PICKUPS_PER_SHED,step:1,fmt:v=>String(v),normal:null,get:()=>Number(fsDens().targetPickups),set:v=>fsSetDens('targetPickups',v),changes:['Auto-planned pickups in the projection']},
];
function fsItem(key){return FS_ITEMS.find(i=>i.key===key);}
// Settings that differ from normal, with how to reset each
function farmSettingsNotNormal(){
  const out=[];
  FS_ITEMS.forEach(i=>{if(i.normal==null)return;const v=i.get();if(v!==i.normal)out.push({key:i.key,label:i.label,short:`${i.label.toLowerCase()} ${i.fmt(v)}`,value:i.fmt(v),normal:i.fmt(i.normal)});});
  mgrPlaced().filter(s=>typeof hasManualFeedPct==='function'&&hasManualFeedPct(s)&&Number(s.feedAdjustPct)!==100).forEach(s=>out.push({key:'feed:'+s.id,label:`Feed intake, Shed ${s.id}`,short:`Shed ${s.id} feed ${Math.round(Number(s.feedAdjustPct))}%`,value:`${Math.round(Number(s.feedAdjustPct))}% of Ross`,normal:'100%'}));
  return out;
}
function fsMostCommon(arr){const c=new Map();arr.forEach(v=>{const k=v.toFixed(2);c.set(k,(c.get(k)||0)+1);});return Number([...c.entries()].sort((a,b)=>b[1]-a[1])[0][0]);}
function fsAfterChange(label){pwActivity('settings',String(label||'').replace(/\.$/,''));savePredState();if(farmData)saveState();schedulePush();autoPlanCache=new Map();farmRangeCache=null;
  if(document.getElementById('siloModal')?.classList.contains('open'))renderSiloModalBody();
  if(feedCompareState.modalOpen)renderCompareModalBody();
  render();if(label)showToast(label);}
function fsReset(key){
  if(key==='target'){const c=fsMostCommon([1,2,3,4].map(pairTargetKg));[1,2,3,4].forEach(g=>{predState.targetHarvestWeightKg[g]=c;});fsAfterChange(`Target weight: every pair ${c.toFixed(2)} kg.`);return;}
  if(key.startsWith('feed:')){const s=farmData&&farmData.sheds[Number(key.slice(5))-1];if(s){s.feedAdjustPct=null;fsAfterChange(`Shed ${s.id} feed back to 100% of Ross.`);}return;}
  const i=fsItem(key);if(!i||i.normal==null)return;i.set(i.normal);fsAfterChange(`${i.label}: back to ${i.fmt(i.normal)}.`);
}
function fsResetAll(){const keys=farmSettingsNotNormal().map(o=>o.key);keys.forEach(k=>{if(k==='target'){const c=fsMostCommon([1,2,3,4].map(pairTargetKg));[1,2,3,4].forEach(g=>{predState.targetHarvestWeightKg[g]=c;});}else if(k.startsWith('feed:')){const s=farmData&&farmData.sheds[Number(k.slice(5))-1];if(s)s.feedAdjustPct=null;}else{const i=fsItem(k);if(i&&i.normal!=null)i.set(i.normal);}});fsAfterChange('All settings back to normal.');}

// Settings rows (2026-12-07, approved mockup round 2): the control sits on the row (number with its unit, or a
// dropdown) and changes wait for Apply like every other setting (setDraft.fs). The old one-at-a-time sheet stays for
// other callers (openFarmSettingEdit).
const FS_UNIT={target:'kg',acc:'%',safety:'days',carry:'t',bias:'%',uplift:'%',trig:'kg/m²',tgt:'kg/m²',max:'kg/m²'};
const FS_SUB={acc:'Silo forecast',safety:'Silo forecast',timing:'Silo forecast',carry:'Start of the batch',target:'Targets',bias:'Plant weight',uplift:'Plant weight',trig:'Thinning',tgt:'Thinning',max:'Thinning',tp:'Pickups'};
function fsSame(i,a,b){return i.kind==='pairs'?a.every((x,ix)=>Math.abs(Number(x)-Number(b[ix]))<1e-9):String(a)===String(b);}
function fsDraftVal(i){const d=setDraft&&setDraft.fs;return d&&(i.key in d)?d[i.key]:i.get();}
function fsDraftFmt(i,v){return i.kind==='pairs'?v.map(x=>Number(x).toFixed(2)).join(' · ')+' kg':i.fmt(v);}
function fsCtlHtml(i){
  const v=fsDraftVal(i),dirty=setDraft&&setDraft.fs&&(i.key in setDraft.fs)&&!fsSame(i,v,i.get());
  const off=i.normal!=null&&String(v)!==String(i.normal);
  const tip=`${i.label}${i.hint?' — '+i.hint:''}. Changes wait for Apply.`;
  if(i.kind==='seg')return `<span class="st3-sel${dirty?' dirty':''}"><select data-fs3="${i.key}" aria-label="${escapeAttr(i.label)}" title="${escapeAttr(tip)}">${i.options.map(([k,l])=>`<option value="${escapeAttr(k)}" ${k===v?'selected':''}>${escapeHtml(l)}</option>`).join('')}</select></span>`;
  if(i.key==='tp'){const o=[];for(let n=i.min;n<=i.max;n++)o.push(`<option value="${n}" ${Number(v)===n?'selected':''}>${n} pickup${n===1?'':'s'}</option>`);
    return `<span class="st3-sel${dirty?' dirty':''}"><select data-fs3="tp" aria-label="${escapeAttr(i.label)}" title="${escapeAttr(tip)}">${o.join('')}</select></span>`;}
  if(i.kind==='pairs')return `<span class="st3-pairs">${[1,2,3,4].map((g,ix)=>`<label class="st3-num sm${dirty&&Math.abs(Number(v[ix])-Number(i.get()[ix]))>1e-9?' dirty':''}" title="${escapeAttr(pairLabel(g)+' target weight — changes wait for Apply')}"><span class="st3-pre">${g*2-1}–${g*2}</span><input type="number" inputmode="decimal" step="0.05" min="0.5" max="5" data-fs3="target" data-ix="${ix}" value="${Number(v[ix]).toFixed(2)}" aria-label="${escapeAttr(pairLabel(g))} target weight"><i>kg</i></label>`).join('')}</span>`;
  const unit=FS_UNIT[i.key]||'';
  return `<label class="st3-num${dirty?' dirty':''}${off?' off':''}" title="${escapeAttr(tip)}"><input type="number" inputmode="decimal" step="${i.typeIn?'0.1':i.step}" min="${i.min}" max="${i.max}" data-fs3="${i.key}" value="${escapeAttr(String(v))}" aria-label="${escapeAttr(i.label)}${unit?' ('+unit+')':''}">${unit?`<i>${escapeHtml(unit)}</i>`:''}</label>`;
}
function fsRowHtml(i){
  const v=fsDraftVal(i),off=i.normal!=null&&String(v)!==String(i.normal);
  const r=i.rec&&i.rec();
  const rec=r?`<span class="st3-rec">Closed sheds: ${r.each.map(x=>`Shed ${x.id} ${x.pct>=0?'+':''}${x.pct.toFixed(1)}%`).join(' · ')} — average +${r.pct.toFixed(1)}%${Number(v)!==r.use?` <button type="button" class="st3-link" data-fs3-use="${i.key}|${r.use}" title="Use +${r.use}% (waits for Apply)">Use +${r.use}%</button>`:''}</span>`:'';
  const ch=(i.changes||[]).length?`<span class="st3-ch">Changes: ${escapeHtml(i.changes.join(' · '))}</span>`:'';
  return `<div class="st3-row${i.kind==='pairs'?' st3-wide':''}"><div class="st3-rt"><span class="st3-lb">${escapeHtml(i.label)}</span>${i.hint?`<span class="st3-hint">${escapeHtml(i.hint)}</span>`:''}${ch}${rec}
      ${off?`<span class="st3-nn">${setIcon('info',14)}Normal is ${escapeHtml(i.fmt(i.normal))}<button type="button" class="st3-link" data-fs3-normal="${i.key}" title="Back to ${escapeAttr(i.fmt(i.normal))} (waits for Apply)">Reset</button></span>`:''}</div>
    <div class="st3-ctl">${fsCtlHtml(i)}</div></div>`;
}
function renderFarmSettingsView(embedded,onlySec){
  const items=FS_ITEMS.filter(i=>!onlySec||i.sec===onlySec);
  // per-shed feed intake changes aren't rows here: list them (with Reset) when any are set
  const extra=farmSettingsNotNormal().filter(o=>o.key.startsWith('feed:'));
  const extraHtml=extra.length&&(!onlySec||onlySec==='Silos and feed')?`<section class="st3-sec"><div class="st3-note">${setIcon('info')}<div><b>${extra.length} shed${extra.length===1?'':'s'} not at normal feed intake</b>${extra.map(o=>`<span>${escapeHtml(o.label)}: <b>${escapeHtml(o.value)}</b> · normal ${escapeHtml(o.normal)} <button type="button" class="st3-link" data-fs-reset="${escapeAttr(o.key)}" title="Back to normal now">Reset</button></span>`).join('')}</div></div></section>`:'';
  const subs=[];items.forEach(i=>{const t=FS_SUB[i.key]||i.sec;if(!subs.includes(t))subs.push(t);});
  const secHtml=subs.map(t=>`<section class="st3-sec">${t==='Thinning'?thinHeadHtml():`<h3 class="st3-h">${escapeHtml(t)}</h3>`}<div class="st3-card">${items.filter(i=>(FS_SUB[i.key]||i.sec)===t).map(fsRowHtml).join('')}${t==='Thinning'&&thinAsk?thinAskHtml():''}</div></section>`).join('');
  return `<div class="fs-page st3">${embedded&&onlySec?'':'<p class="st3-intro">These only change how ProdWise projects and plans. Your recorded data never changes, and every change is kept in History.</p>'}${extraHtml}${secHtml}</div>`;
}
// Thinning › Back to default (2026-12-08, round 3): the defaults every new batch starts with (DEFAULT_DENSITY_GLOBAL).
// Asks first, in the card; then puts the values in the boxes, and Apply saves them like any other change.
let thinAsk=false;
const THIN_KEYS={trig:'triggerDensity',tgt:'targetDensity',max:'maxDensity',tp:'targetPickups'};
function thinAtDefault(){return Object.entries(THIN_KEYS).every(([k,d])=>{const i=fsItem(k);return i&&Number(fsDraftVal(i))===Number(DEFAULT_DENSITY_GLOBAL[d]);});}
function thinHeadHtml(){const at=thinAtDefault();
  return `<div class="st3-hrow"><h3 class="st3-h">Thinning</h3><button type="button" class="st3-btn sec" data-thin-reset ${at?'disabled':''} title="${at?'Thinning is already at the default':'Put the default thinning settings back (asks first, then waits for Apply)'}">${setIcon('undo',16)}Back to default</button></div>`;}
function thinAskHtml(){const D=DEFAULT_DENSITY_GLOBAL;
  return `<div class="st3-ask" role="alertdialog" aria-label="Reset thinning settings to default?"><b>Reset thinning settings to default?</b><span>Thin at <b>${D.triggerDensity}</b> kg/m² · down to <b>${D.targetDensity}</b> kg/m² · never above <b>${D.maxDensity}</b> kg/m² · <b>${D.targetPickups}</b> pickups per shed. Logged pickups don't change; planned pickups are worked out again after you press Apply.</span>
    <span class="st3-ask-b"><button type="button" class="st3-btn dark" data-thin-go title="Put these values in the boxes (press Apply to save)">Reset to default</button><button type="button" class="st3-btn" data-thin-cancel title="Keep the current values">Cancel</button></span></div>`;}
document.addEventListener('click',e=>{
  if(activeTab!=='farmsettings'||!e.target.closest)return;
  if(e.target.closest('[data-thin-reset]')){thinAsk=true;renderSettingsTabBody(true);return;}
  if(e.target.closest('[data-thin-cancel]')){thinAsk=false;renderSettingsTabBody(true);return;}
  if(e.target.closest('[data-thin-go]')){thinAsk=false;const d=sdTouch();d.fs=d.fs||{};
    Object.entries(THIN_KEYS).forEach(([k,dk])=>{const i=fsItem(k);const v=Number(DEFAULT_DENSITY_GLOBAL[dk]);if(fsSame(i,v,i.get()))delete d.fs[k];else d.fs[k]=v;});
    sdRefresh();showToast('Default thinning settings filled in. Press Apply to save.');return;}
});
// Danger zone (2026-12-07): actions that remove or reset things, in a red card at the end, each asks first
let setDz=null;
function setDzItems(k){
  const out=[];
  if(k==='feed'||k==='weights'){const keys=new Set(FS_ITEMS.filter(i=>i.sec===SET_SEC[k]&&i.normal!=null).map(i=>i.key));
    const off=farmSettingsNotNormal().filter(o=>keys.has(o.key));
    out.push({key:'normal-'+k,title:'Reset this page to normal',hint:off.length?`${off.length} setting${off.length===1?' is':'s are'} not at normal: ${off.map(o=>o.label).join(', ')}.`:'Every setting on this page is at normal.',btn:'Reset to normal',icon:'undo',disabled:!off.length,
      ask:`Reset ${off.length} setting${off.length===1?'':'s'} to normal? ${off.map(o=>`${o.label} goes back to ${o.normal}`).join('; ')}.`,run:()=>{off.forEach(o=>{const i=fsItem(o.key);if(i&&i.normal!=null)i.set(i.normal);});if(setDraft&&setDraft.fs)off.forEach(o=>delete setDraft.fs[o.key]);fsAfterChange(`Saved · ${off.length} setting${off.length===1?'':'s'} back to normal.`);}});}
  if(k==='pickups'&&farmData){const n=farmData.sheds.reduce((a,s)=>a+(s.predictedPickups||[]).length,0);
    out.push({key:'clearplan',title:'Clear all planned pickups',hint:n?`Removes the ${n} planned pickup${n===1?'':'s'} in every shed. Logged pickups are kept.`:'There are no planned pickups to clear.',btn:'Clear planned pickups',icon:'trash',disabled:!n,
      ask:`Clear ${n} planned pickup${n===1?'':'s'} from every shed? Logged pickups are kept.`,run:()=>setNoConfirm(clearAllPredictedPickups)});}
  if(k==='sync'&&syncFarmName)out.push({key:'disconnect',title:'Disconnect this device',hint:'Stops this device syncing. Your data stays on this device and in the cloud; you can reconnect with the same farm name any time.',btn:'Disconnect',icon:'unplug',
    ask:`Disconnect this device from ${syncFarmName}? Your data stays on this device and in the cloud.`,run:()=>setNoConfirm(disconnectSync)});
  return out;
}
// the old actions ask with confirm(); the danger zone has already asked
function setNoConfirm(fn){const c=window.confirm;window.confirm=()=>true;try{fn();}finally{window.confirm=c;}}
function setDangerHtml(k){
  const items=setDzItems(k);if(!items.length)return '';
  return `<section class="st3-sec st3-dz"><h3 class="st3-h">${setIcon('warn')}Danger zone</h3><div class="st3-card">${items.map(x=>setDz===x.key
    ?`<div class="st3-row st3-ask" role="alertdialog" aria-label="${escapeAttr(x.title)}"><div class="st3-askbox"><span><b>${escapeHtml(x.title)}?</b> ${escapeHtml(x.ask)}</span><span class="st3-askbtns"><button type="button" class="st3-btn" data-dz-cancel title="Keep everything as it is">Cancel</button><button type="button" class="st3-btn danger solid" data-dz-go="${x.key}" title="${escapeAttr(x.title)} now">Yes, ${escapeHtml(x.btn.toLowerCase())}</button></span></div></div>`
    :`<div class="st3-row"><div class="st3-rt"><span class="st3-lb">${escapeHtml(x.title)}</span><span class="st3-hint">${escapeHtml(x.hint)}</span></div><div class="st3-ctl"><button type="button" class="st3-btn danger" data-dz="${x.key}" ${x.disabled?'disabled':''} title="${escapeAttr(x.title)} (asks you first)">${setIcon(x.icon)}${escapeHtml(x.btn)}</button></div></div>`).join('')}</div></section>`;
}
document.addEventListener('click',e=>{
  if(activeTab!=='farmsettings')return;
  const d=e.target.closest('[data-dz]');if(d){setDz=d.dataset.dz;renderSettingsTabBody(true);return;}
  if(e.target.closest('[data-dz-cancel]')){setDz=null;renderSettingsTabBody(true);return;}
  const g=e.target.closest('[data-dz-go]');if(g){const it=setDzItems(setTab).find(x=>x.key===g.dataset.dzGo);setDz=null;if(it)it.run();renderSettingsTabBody(true);return;}
  const nm=e.target.closest('[data-fs3-normal]');if(nm){const i=fsItem(nm.dataset.fs3Normal);if(i&&i.normal!=null){sdTouch().fs=sdTouch().fs||{};setDraft.fs[i.key]=i.normal;sdRefresh();}return;}
  const us=e.target.closest('[data-fs3-use]');if(us){const [k,v]=us.dataset.fs3Use.split('|');sdTouch().fs=sdTouch().fs||{};setDraft.fs[k]=Number(v);sdRefresh();return;}
});
document.addEventListener('change',e=>{
  const t=e.target;if(!t.matches||!t.matches('[data-fs3]'))return;
  const i=fsItem(t.dataset.fs3);if(!i)return;
  const d=sdTouch();d.fs=d.fs||{};
  if(i.kind==='seg'){d.fs[i.key]=t.value;}
  else if(i.kind==='pairs'){const cur=(d.fs.target||i.get()).slice(),n=Number(t.value);if(Number.isFinite(n)&&n>0)cur[Number(t.dataset.ix)]=Math.max(0.5,Math.min(5,Math.round(n*100)/100));d.fs.target=cur;}
  else{let n=Number(t.value);if(!Number.isFinite(n)){sdRefresh();return;}n=Math.max(i.min,Math.min(i.max,n));
    n=i.typeIn?Math.round(n*10)/10:Math.round(n/i.step)*i.step;n=Math.round(n*100)/100;d.fs[i.key]=n;}
  if(fsSame(i,d.fs[i.key],i.get()))delete d.fs[i.key];
  sdRefresh();
});

// One setting at a time, in a small sheet (phone) or dialog (desktop)
let fsEditKey=null,fsDraft=null;
function openFarmSettingEdit(key){const i=fsItem(key);if(!i)return;fsEditKey=key;fsDraft=i.kind==='pairs'?i.get().slice():i.get();renderFsSheet();}
function closeFarmSettingEdit(){fsEditKey=null;fsDraft=null;renderFsSheet();}
function renderFsSheet(){
  let root=document.getElementById('fsSheetRoot');
  if(!root){root=document.createElement('div');root.id='fsSheetRoot';document.body.appendChild(root);}
  const i=fsEditKey&&fsItem(fsEditKey);
  if(!i){root.innerHTML='';return;}
  let ctrl='';
  if(i.kind==='step')ctrl=`<div class="fs-step"><button type="button" class="fs-step-btn" data-fs-step="-1" aria-label="Less">−</button><div class="fs-step-val">${i.typeIn?`<input type="number" inputmode="decimal" class="fs-num" data-fs-input value="${escapeAttr(String(fsDraft))}" aria-label="${escapeAttr(i.label)}"><span class="fs-unit">t</span>`:`<b>${escapeHtml(i.fmt(fsDraft))}</b>`}${i.normal!=null?`<span>normal ${escapeHtml(i.fmt(i.normal))}</span>`:''}</div><button type="button" class="fs-step-btn" data-fs-step="1" aria-label="More">+</button></div>`;
  else if(i.kind==='seg')ctrl=`<div class="fs-seg">${i.options.map(([v,l])=>`<button type="button" class="${fsDraft===v?'active':''}" data-fs-seg="${v}" aria-pressed="${fsDraft===v}">${escapeHtml(l)}</button>`).join('')}</div>`;
  else if(i.kind==='pairs')ctrl=`<div class="fs-pairs">${[1,2,3,4].map((g,ix)=>`<label><span>${escapeHtml(pairLabel(g))}</span><input type="number" step="0.05" min="0.5" max="5" inputmode="decimal" class="fs-num" data-fs-pair="${ix}" value="${Number(fsDraft[ix]).toFixed(2)}"></label>`).join('')}</div>`;
  const tick='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  const cross='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  root.innerHTML=`<div class="fs-scrim" data-fs-close></div>
    <div class="fs-sheet" role="dialog" aria-modal="true" aria-label="${escapeAttr(i.label)}">
      <div class="fs-grip" aria-hidden="true"></div>
      <div class="fs-sheet-head"><div><h3>${escapeHtml(i.label)}</h3>${i.hint?`<p>${escapeHtml(i.hint)}</p>`:''}</div><button type="button" class="fs-x" data-fs-close aria-label="Close">${cross}</button></div>
      ${ctrl}
      ${(()=>{const r=i.rec&&i.rec();if(!r)return '';return `<div class="fs-recbox"><b>From your closed sheds</b><span>${r.each.map(x=>`Shed ${x.id}: ${x.pct>=0?'+':''}${x.pct.toFixed(1)}%`).join(' · ')}</span><span>Average <b>+${r.pct.toFixed(1)}%</b> — each shed is different, so it's only a guide.</span>${Number(fsDraft)!==r.use?`<button type="button" class="fs-btn" data-fs-userec="${r.use}">Use +${r.use}%</button>`:'<em>Matches your setting</em>'}</div>`;})()}
      <div class="fs-changes"><span class="fs-k">This changes</span>${(i.changes||[]).map(c=>`<span class="fs-ch yes">${tick}${escapeHtml(c)}</span>`).join('')}${i.not?`<span class="fs-ch no">${cross}Not ${escapeHtml(i.not)}</span>`:''}</div>
      <div class="fs-sheet-btns">${i.normal!=null?`<button type="button" class="fs-btn" data-fs-normal>Reset to ${escapeHtml(i.fmt(i.normal))}</button>`:'<span></span>'}<button type="button" class="fs-btn primary" data-fs-save>Save</button></div>
    </div>`;
}
function fsStep(dir){const i=fsItem(fsEditKey);if(!i||i.kind!=='step')return;const v=Math.round((Number(fsDraft)+dir*i.step)*100)/100;fsDraft=Math.max(i.min,Math.min(i.max,v));renderFsSheet();}
function fsSave(){const i=fsItem(fsEditKey);if(!i)return;
  if(i.kind==='step'){const n=Number(fsDraft);if(!Number.isFinite(n))return;fsDraft=Math.max(i.min,Math.min(i.max,n));}
  i.set(fsDraft);const label=`${i.label}: ${i.fmt(i.get())}.`;closeFarmSettingEdit();fsAfterChange(label);}

document.addEventListener('click',e=>{
  const ed=e.target.closest('[data-fs-edit]');if(ed){openFarmSettingEdit(ed.dataset.fsEdit);return;}
  const rs=e.target.closest('[data-fs-reset]');if(rs){fsReset(rs.dataset.fsReset);return;}
  if(e.target.closest('[data-fs-reset-all]')){fsResetAll();return;}
  if(e.target.closest('[data-fs-close]')){closeFarmSettingEdit();return;}
  const ur=e.target.closest('[data-fs-userec]');if(ur){fsDraft=Number(ur.dataset.fsUserec);renderFsSheet();return;}
  const st=e.target.closest('[data-fs-step]');if(st){fsStep(Number(st.dataset.fsStep));return;}
  const sg=e.target.closest('[data-fs-seg]');if(sg){fsDraft=sg.dataset.fsSeg;renderFsSheet();return;}
  if(e.target.closest('[data-fs-normal]')){const i=fsItem(fsEditKey);if(i&&i.normal!=null){fsDraft=i.normal;renderFsSheet();}return;}
  if(e.target.closest('[data-fs-save]')){fsSave();return;}
  if(e.target.closest('[data-mgr-loads]')){openLoadsModal();return;}
  if(e.target.closest('[data-mgr-silo]')){openSiloModal();return;}
  if(e.target.closest('[data-mgr-pickups]')){openPickupsModal();return;}
  if(e.target.closest('[data-open-farmsettings]')){
    if(document.getElementById('siloModal')?.classList.contains('open'))closeSiloModal();
    if(feedCompareState.modalOpen)closeCompareModal();
    if(adjModalOpen){adjModalOpen=false;adjDraft=null;}
    activeTab='farmsettings';render();return;}
});
document.addEventListener('input',e=>{
  if(e.target.matches&&e.target.matches('[data-fs-input]')){fsDraft=e.target.value===''?'':Number(e.target.value);return;}
  if(e.target.matches&&e.target.matches('[data-fs-pair]')&&Array.isArray(fsDraft)){fsDraft[Number(e.target.dataset.fsPair)]=Number(e.target.value);}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&fsEditKey){closeFarmSettingEdit();}});

// Replaces the three planning controls on the silo screens: one line + a link
function siloSettingsLineHtml(){
  const conf=Math.round(siloConfidence()*100),safety=siloSafetyDays();
  return `<div class="silo-set-line">Reading accuracy <b>${conf}%</b> · safety stock <b>${safety} day${safety===1?'':'s'}</b> · trucks <b>${deliveryTimingEarly()?'early morning':'during the day'}</b><button type="button" class="silo-set-link" data-open-farmsettings>Change in Settings ›</button></div>`;
}

// ── One page per pair (Sheds + Predictions combined, 2026-10) ──────────
// Tabs by job: Overview · Feed & silo · Pickups · Growth · Setup. Feed & silo
// is the existing planner; Pickups, Growth and Setup reuse the prediction
// card's own pieces, so every edit works exactly as before.
// 2026-12-11: Overview + Growth are one tab, Sheds (js/pairsheds.js); 'growth' still opens it.
const PAIR_TABS=[['overview','Sheds'],['planner','Feed & silo'],['pickups','Pickups'],['setup','Setup']];
function pairTabsHtml(g,view){
  let feedDot=false;try{feedDot=computeFarmAlerts().some(x=>x.feedGroup===g&&!x.starter);}catch(e){}
  if(view==='growth')view='overview';
  const needs=typeof psNeedsHtml==='function'?psNeedsHtml(g):'';
  return `<nav class="pair-tabs" aria-label="${escapeAttr(pairLabel(g))} sections">${PAIR_TABS.map(([v,l])=>`<button type="button" class="pair-tab${v===view?' active':''}" data-shedview="${v}" data-group="${g}" aria-pressed="${v===view}">${escapeHtml(l)}${v==='planner'&&feedDot?'<i class="pair-tab-dot" title="Feed needs a look"></i>':''}</button>`).join('')}${needs?`<span class="ps-needs">${needs}</span>`:''}</nav>`;
}
// Shed inputs, rarely changed (from the old Sheds page card)
function shedSetupHtml(shed){
  const idx=shed.id-1,chickW=shedChickWeight(shed),fp=finalPickupOf(shed);
  const row=(id,label,input)=>`<div class="field-row"><label for="${id}">${label}</label>${input}</div>`;
  return `<div class="panel pair-setup"><h4>Shed setup</h4>
    ${row(`setPlace_${idx}`,'Placement date',`<input id="setPlace_${idx}" type="date" value="${iso(shed.placementDate)}" data-shed="${idx}" data-field="placementDate" />`)}
    ${row(`setPop_${idx}`,'Birds placed',`<input id="setPop_${idx}" type="number" min="0" value="${shed.initialPopulation}" data-shed="${idx}" data-field="initialPopulation" />`)}
    ${row(`setChick_${idx}`,'Chick weight (g)',`<input id="setChick_${idx}" type="number" step="0.1" min="30" max="80" value="${Math.round(chickW*1000)}" data-shed="${idx}" data-field="chickWeightGrams" />`)}
    ${row(`setFeed_${idx}`,'Feed intake (% of Ross)',`<input id="setFeed_${idx}" type="number" step="1" min="50" max="150" value="${shed.feedAdjustPct!=null?shed.feedAdjustPct:''}" placeholder="100 = standard" data-shed="${idx}" data-field="feedAdjustPct" title="Daily feed per bird as a % of the Ross 308 intake. Leave empty for the standard (100%)." />`)}
    ${row(`setClean_${idx}`,'Clean-out date',`<input id="setClean_${idx}" type="date" value="${iso(shed.cleanoutDate)}" data-shed="${idx}" data-field="cleanoutDate" ${!fp?'':finalPickupMovable(shed)?'title="Changing this moves the final pickup too"':'disabled title="The final pickup is done: change its date in Pickups"'} />`)}
  </div>`;
}
function pairGrowthChip(shed,today){
  const age=ageInDays(shed,today);if(age<=0)return '';
  const f=forecastWeightModeAware(shed,today);if(!f||f.kg==null)return '';
  const dv=daysVsTarget(age,f.kg);if(dv==null)return '';
  const sev=daysBehindSeverity(dv);
  const txt=Math.abs(dv)<0.5?'On standard':dv>0?`${dv.toFixed(1)} days ahead`:`${(-dv).toFixed(1)} days behind`;
  return `<span class="pair-chip ${sev}" title="Growth vs ${stdName()}">${txt}</span>`;
}
// ── Pair Overview (2026-10-17 redesign): answer first, three numbers per shed, detail one tap away.
// One line under the pair name instead of the four number chips
function pairSummaryLine(g){
  const today=mgrToday(),sheds=shedsForGroup(g).filter(s=>s.placementDate);if(!sheds.length)return '';
  const parts=[];
  const ages=sheds.map(s=>ageInDays(s,today)).filter(a=>a>0);
  if(ages.length)parts.push('Day '+ages.join(' and '));
  const live=sheds.reduce((n,s)=>n+Math.max(0,liveAtStartOfDay(s,today)),0);
  parts.push(live.toLocaleString('en-US')+' birds');
  if(sheds.every(s=>s.closed))parts.push('both sheds closed');
  else{const d=sheds.filter(s=>!s.closed&&s.cleanoutDate).map(s=>mgrDays(today,dateOnly(s.cleanoutDate)));
    if(d.length){const lo=Math.min(...d),hi=Math.max(...d);
      parts.push(hi<0?'clean-out has passed':lo<=0&&hi<=0?'clean-out today':lo===hi?`clean-out in ${lo} day${lo===1?'':'s'}`:`clean-out in ${Math.max(0,lo)}–${hi} days`);}}
  return parts.join(' · ');
}
// The jobs for this pair only, each with the button that does it
function pairNeeds(g){
  const out=[],today=mgrToday(),hour=new Date().getHours();
  const sheds=shedsForGroup(g).filter(s=>s.placementDate&&!s.closed);if(!sheds.length)return out;
  const done=typeof pairAllClosed==='function'&&pairAllClosed(g);
  const silo=done?null:mgrSiloOutlook().find(x=>x.g===g);
  if(silo&&feedAlertDue(silo)){
    const next=farmLoads.filter(l=>l.date&&dateOnly(l.date)>=today&&Number(l.splitKg&&l.splitKg[g])>0).sort((a,b)=>dateOnly(a.date)-dateOnly(b.date))[0];
    const late=next&&dateOnly(next.date)>silo.dep;
    out.push({tone:silo.days<=3?'bad':'warn',title:`Silos run low ${/^(today|tomorrow)$/i.test(mgrWhen(silo.dep))?mgrWhen(silo.dep).toLowerCase():mgrWhen(silo.dep)}`,
      sub:next?`Next load ${fmtShortNoYear(next.date)}${late?` — ${mgrDays(silo.dep,dateOnly(next.date))} day${mgrDays(silo.dep,dateOnly(next.date))===1?'':'s'} late`:''}`:'No load booked yet',btn:'Book a load',act:'data-mgr-loads'});
  }
  if(silo&&(!silo.reading||silo.readAge>=2))out.push({tone:'warn',title:'Read the silos',sub:silo.reading?`Last reading ${fmtShortNoYear(silo.reading.date)}`:'No reading yet this batch',btn:'Record reading',act:'data-mgr-silo'});
  const late=sheds.filter(s=>{const c=s.cleanoutDate?dateOnly(s.cleanoutDate):null;if(c&&c<today)return false;const u=s.mortalityUpdatedAt?dateOnly(s.mortalityUpdatedAt):null;return !u||mgrDays(u,today)>=2;});
  if(late.length)out.push({tone:'warn',title:`Enter mortality for ${late.map(s=>'Shed '+s.id).join(' and ')}`,sub:'Not updated for 2 days or more',btn:'Enter mortality',act:'data-mgr-mort'});
  const est=sheds.reduce((n,s)=>n+(s.pickups||[]).filter(p=>p.date&&dateOnly(p.date)<=today&&p.weightEstimated).length,0);
  if(est)out.push({tone:'warn',title:`Enter kill-sheet weight${est===1?'':'s'} for ${est} pickup${est===1?'':'s'}`,sub:'Past pickups still on an estimated weight',btn:'Pickups',act:'data-mgr-pickups'});
  return out;
}
// In-yard weights day 7–28 on one line, with the latest check against the standard
function pairInYardLine(s){
  const got=TARGET_DAYS.filter(d=>Number(s.targetCurve&&s.targetCurve[d])>0);
  if(!got.length)return `<div class="pov-iy">In-yard weights: none yet · <button type="button" class="mgr-link" data-shedview="overview" data-group="${Math.ceil(s.id/2)}">enter on Sheds ›</button></div>`;
  const vals=TARGET_DAYS.map(d=>{const v=Number(s.targetCurve&&s.targetCurve[d]);return v>0?`d${d} <b>${v.toFixed(2)}</b>`:`d${d} <span class="pov-miss">—</span>`;}).join(' · ');
  const last=got[got.length-1],kg=Number(s.targetCurve[last])*shedBiasFactor(s),dv=daysVsTarget(last,kg);
  const chip=dv==null?'':`<span class="pair-chip ${daysBehindSeverity(dv)}" title="Day ${last} reading (×${Math.round(shedBiasFactor(s)*100)}% to plant weight) vs ${escapeAttr(stdName())}">${Math.abs(dv)<0.5?'on std':(dv>0?'+':'−')+Math.abs(dv).toFixed(1)+' d'} at d${last}</span>`;
  return `<div class="pov-iy">In-yard: ${vals} kg ${chip}</div>`;
}
// Density now (kg/m²): birds in the shed × today's weight ÷ floor area, against the shed's thin trigger
function shedDensityNow(s,today,live){
  if(!s.placementDate||s.closed)return null;
  const w=(forecastWeightModeAware(s,today).kg)||0;if(!(w>0)||!(live>0))return null;
  const ds=getShedDensitySettings(s);
  return {d:live*w/FIXED_FLOOR_AREA_M2,trig:Number(ds.triggerDensity),max:Number(ds.maxDensity),w};
}
function shedDensityTone(x){return x.d>=x.max?'bad':x.d>=x.trig?'warn':'';}
function shedDensityTileHtml(s,today,live){
  const x=shedDensityNow(s,today,live);
  if(!x)return `<div><span>Density now</span><b>—</b><em>no weight yet</em></div>`;
  const t=shedDensityTone(x);
  return `<div class="pov-dens${t?' '+t:''}" title="${live.toLocaleString('en-US')} birds × ${x.w.toFixed(2)} kg ÷ ${FIXED_FLOOR_AREA_M2.toLocaleString('en-US')} m² · thin at ${x.trig} · never above ${x.max} kg/m²"><span>Density now</span><b>${x.d.toFixed(1)}</b><em>kg/m² · thin at ${x.trig}</em></div>`;
}
function shedDensityNowHtml(s,today,live,cls){
  const x=shedDensityNow(s,today,live);if(!x)return '';
  const t=shedDensityTone(x);
  return `<span class="${cls}${t?' '+t:''}" title="${live.toLocaleString('en-US')} birds × ${x.w.toFixed(2)} kg ÷ ${FIXED_FLOOR_AREA_M2.toLocaleString('en-US')} m²">Density now <b>${x.d.toFixed(1)} kg/m²</b> · thin at ${x.trig}</span>`;
}
function pairOverviewHtml(g){
  const today=mgrToday(),sheds=shedsForGroup(g).filter(s=>s.placementDate);
  if(!sheds.length)return `<div class="empty-card">${pairLabel(g)} has no birds yet.</div>`;
  const needs=pairNeeds(g);
  const needsHtml=needs.length?`<div class="pov-needs">${needs.map(n=>`<div class="pov-need ${n.tone}"><span class="pov-need-tx"><b>${escapeHtml(n.title)}</b><span>${escapeHtml(n.sub)}</span></span><button type="button" class="mgr-btn${n.tone==='bad'?' primary':''}" ${n.act}>${escapeHtml(n.btn)}</button></div>`).join('')}</div>`:'';
  const card=s=>{
    const age=ageInDays(s,today),live=Math.max(0,liveAtStartOfDay(s,today)),placed=Number(s.initialPopulation)||0,mort=Number(s.mortality)||0;
    const done=(s.pickups||[]).filter(p=>p.date&&dateOnly(p.date)<=today&&!p.weightEstimated&&Number(p.birds)>0&&Number(p.totalWeightKg)>0).sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
    const last=done[done.length-1],coming=mgrComingPickups(s);
    const loggedFinal=(s.pickups||[]).find(p=>p.isFinal&&p.date&&dateOnly(p.date)<=today);
    const finalP=coming.length?coming[coming.length-1]:loggedFinal?{date:dateOnly(loggedFinal.date),birds:Number(loggedFinal.birds)||0,planned:false}:null;
    const next=coming.length>1?coming[0]:null;
    const row=(k,v)=>`<div class="pair-row"><span>${k}</span><b>${v}</b></div>`;
    const closed=!!s.closed;
    return `<section class="mgr-card pair-shed pov-shed${closed?' is-closed':''}" id="pair-shed-${s.id}">
      <div class="pair-shed-head"><span class="mgr-title">Shed ${s.id}</span>${closed?csChipHtml(s.id):pairGrowthChip(s,today)}</div>
      ${typeof closeBannerHtml==='function'?closeBannerHtml(s):''}
      <div class="pov-big3">
        <div><span>Birds now</span><b>${live.toLocaleString('en-US')}</b><em>day ${age}</em></div>
        <div title="${mort.toLocaleString('en-US')} of ${placed.toLocaleString('en-US')} placed"><span>Mortality</span><b>${placed>0?(mort/placed*100).toFixed(1):'0.0'}%</b><em>${mort.toLocaleString('en-US')} birds</em></div>
        ${shedDensityTileHtml(s,today,live)}
        <div><span>${finalP&&finalP.planned?'Last pickup (plan)':'Last pickup'}</span><b>${finalP?escapeHtml(fmtShortNoYear(finalP.date).replace(/ \w+$/,'')):'—'}</b><em>${finalP?finalP.birds.toLocaleString('en-US')+' birds':'not planned yet'}</em></div>
      </div>
      ${typeof skovShedBoxHtml==='function'?skovShedBoxHtml(s):''}
      ${pairInYardLine(s)}
      <details class="pov-more"><summary>Kill sheets, pickups and clean-out</summary><div class="pair-rows">
        ${row('Last kill sheet',last?`${(last.totalWeightKg/last.birds).toFixed(2)} kg · ${escapeHtml(fmtShortNoYear(last.date))}, day ${pickupAge(s,last)}`:'None yet')}
        ${row('Next pickup',next?`${escapeHtml(fmtShortNoYear(next.date))} · ${next.birds.toLocaleString('en-US')} birds`:'—')}
        ${row(finalP&&finalP.planned?'Final pickup (plan)':'Last pickup',finalP?`${escapeHtml(fmtShortNoYear(finalP.date))} · ${finalP.birds.toLocaleString('en-US')} birds`:'Not planned yet')}
        ${row('Clean-out',s.cleanoutDate?`${escapeHtml(fmtShortNoYear(s.cleanoutDate))} · day ${ageInDays(s,dateOnly(s.cleanoutDate))}`:'Not set')}
      </div></details>
    </section>`;
  };
  const gp=computeGroupPredictions(g);
  const result=gp&&gp.hasData?`<section class="mgr-card pov-result"><div class="pov-result-head"><span class="mgr-k">Where the pair will finish</span><b>${gp.cfcr.toFixed(3)}</b><span class="pov-unit">Cfcr2.45</span></div>
      <div class="pov-result-rest"><span>FCR <b>${gp.fcr.toFixed(3)}</b></span><span>Weight <b>${gp.avgWeight.toFixed(2)} kg</b></span><span>Livability <b>${gp.livability.toFixed(1)}%</b></span><span>PIF <b>${Math.round(gp.pif)}</b></span></div></section>`:'';
  return `<div class="pair-overview pov">${typeof pairLeftoverBannerHtml==='function'?pairLeftoverBannerHtml(g):''}${needsHtml}<div class="mgr-row2">${sheds.map(card).join('')}</div>${typeof skovPairHistHtml==='function'?skovPairHistHtml(g):''}${result}</div>`;
}
document.addEventListener('click',e=>{const f=e.target.closest('[data-mgr-feed]');if(f){const g=Number(f.dataset.mgrFeed);
  // Home's Test a delivery opens Compare feed with that pair selected (tablet and desktop); a phone gets the pair's feed plan
  if(f.dataset.mgrCompare&&typeof comparePhone==='function'&&!comparePhone()){openCompareModal([g]);return;}
  activeTab='g'+g;shedViewByGroup[g]='planner';saveShedViews();render();}});

// Predictions now live on each pair's page: anything that used to open the
// Predictions page opens the matching tab instead.
function gotoPair(g,view,shedId){
  g=Math.max(1,Math.min(4,Number(g)||1));
  activeTab='g'+g;shedViewByGroup[g]=view||'overview';predState.predGroup=g;saveShedViews();
  if(feedCompareState.modalOpen)closeCompareModal();
  render();
  if(shedId){requestAnimationFrame(()=>{const el=document.getElementById('pred-shed-card-'+shedId);if(el)el.scrollIntoView({behavior:'auto',block:'start'});});}
}

// ── Sidebar rail (collapsed icon bar) and tools as pages (2026-10) ─────
const SB_RAIL_KEY='prodwise_sb_rail_v1';
function setSidebarRail(on){document.body.classList.toggle('sb-rail',!!on);try{localStorage.setItem(SB_RAIL_KEY,on?'1':'0');}catch(e){}
  const b=document.getElementById('sbRailBtn');if(b){const t=on?'Expand sidebar':'Collapse sidebar';b.setAttribute('aria-label',t);b.title=t;}}
// Feed loads, Silo readings, Pickups and Compare feed open as pages in the main area, not windows on top
const TOOL_PAGES={
  loadsModal:{btn:'loadsBtn',close:()=>closeLoadsModal(),title:'Feed loads',sub:'All sheds · plan and log deliveries'},
  pickupsModal:{btn:'pickupsBtn',close:()=>closePickupsModal(),title:'Pickups',sub:'Every pickup, all sheds'},
  compareFeedModal:{btn:'toolsCompareBtn',close:()=>closeCompareModal(),title:'Feed Balance',sub:'Every pair’s feed in the silos, day by day'},
  siloForecastModal:{btn:'sfRailBtn',close:()=>closeSiloForecast(),title:'Silo forecast',sub:'Every silo, on the date you pick'},
};
let toolPageOpen=null,toolPageKey=null;
function syncToolPages(changed){
  const open=Object.keys(TOOL_PAGES).filter(id=>document.getElementById(id)?.classList.contains('open'));
  // Only one tool page at a time: the newest one stays
  if(open.length>1){const keep=changed&&open.includes(changed)?changed:open[open.length-1];open.filter(id=>id!==keep).forEach(id=>{try{TOOL_PAGES[id].close();}catch(e){}});toolPageOpen=keep;}
  else toolPageOpen=open[0]||null;
  // remember which page was showing, so going to any other page closes the tool
  if(toolPageOpen&&changed)toolPageKey=typeof currentPageKey==='function'?currentPageKey():null;
  if(!toolPageOpen)toolPageKey=null;
  document.body.classList.toggle('tool-open',!!toolPageOpen);
  if(toolPageOpen&&changed){const m=document.getElementById(toolPageOpen);const b=m&&m.querySelector('.compare-modal-body');if(b)b.scrollTop=0;}
  // the page sits under the app header, which shows the tool's name
  const ph=document.getElementById('pageHeader');if(ph)document.body.style.setProperty('--ph-h',ph.offsetHeight+'px');
  if(typeof updatePageHeader==='function')updatePageHeader();
  Object.entries(TOOL_PAGES).forEach(([id,t])=>{const b=document.getElementById(t.btn);if(b)b.classList.toggle('active',id===toolPageOpen);});
  renderPwBatchPanel();syncPwRail();
}
// ── Icon rail + side panel, like CluckWise (2026-10-11, mockup QW7BBs25AAbiLRddm8s14L) ─────
// Desktop: a slim rail that never collapses. Batch, Sheds and Tools open a menu that floats beside their button
// (2026-12-25, mockup K69wnzaHPecsSScLNzhh9Z), so the page is never pushed aside, and go to the section's first page.
let pwPanel='none';
const PW_PANEL_TITLES={batch:'Batch Details',sheds:'Sheds Details',tools:'Tools'};
const PW_SHED_PAGES=['predictions','g1','g2','g3','g4'];
function pwPanelBtn(p){return document.querySelector('#pwRail [data-pw-panel="'+p+'"]');}
function setPwPanel(p){
  pwPanel=p;['batch','sheds','tools','none'].forEach(k=>document.body.classList.toggle('pwp-'+k,p===k));
  document.querySelectorAll('#pwRail [data-pw-panel]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.pwPanel===p)));
  const t=document.getElementById('sbPanelTitle');if(t&&PW_PANEL_TITLES[p])t.textContent=PW_PANEL_TITLES[p];
  renderPwBatchPanel();syncPwRail();pwPanelPlace();
}
// The menu starts level with its button, and moves up when the window is too short for it
function pwPanelPlace(){
  const m=document.getElementById('sidebar'),b=pwPanel!=='none'&&pwPanelBtn(pwPanel);if(!m||!b)return;
  m.style.setProperty('--fm-top',Math.max(8,Math.min(Math.round(b.getBoundingClientRect().top),window.innerHeight-m.offsetHeight-8))+'px');
}
window.addEventListener('resize',()=>{if(pwPanel!=='none')pwPanelPlace();});
// Batch Details panel: the current batch card, then Result detail and batch details
function renderPwBatchPanel(){
  const el=document.getElementById('sbBatchPanel');if(!el)return;
  if(!farmData){el.innerHTML='<p class="pwb-empty">No batch yet — import the sheds file or start a new batch.</p>';return;}
  const sheds=mgrPlaced(),today=mgrToday();
  const batch=predState.batchNumber||farmData.batchNumber||'';
  let card='';
  if(sheds.length){
    const first=sheds.map(s=>dateOnly(s.placementDate)).reduce((a,b)=>b<a?b:a);
    const day=Math.max(0,mgrDays(first,today));
    const cleans=sheds.map(s=>s.cleanoutDate?dateOnly(s.cleanoutDate):null).filter(Boolean).sort((a,b)=>a-b);
    const cyc=cleans.length?Math.max(1,mgrDays(first,cleans[cleans.length-1])):null;
    const left=cleans.length?mgrDays(today,cleans[0]):null;
    card=`<button type="button" class="pwb-card" data-batch-info title="Batch details"><span class="pwb-k">Current batch</span><b>${batch?'Batch '+escapeHtml(String(batch)):'This batch'}</b><span class="pwb-day">Day ${day}${cyc?` of ${cyc}`:''}</span>${cyc?`<span class="pwb-bar"><i style="width:${Math.min(100,Math.round(day/cyc*100))}%"></i></span>`:''}<span class="pwb-sub">${cleans.length?(left>0?`First clean-out in ${left} day${left===1?'':'s'} · ${escapeHtml(fmtShortNoYear(cleans[0]))}`:`Clean-out ${escapeHtml(fmtShortNoYear(cleans[0]))}`):'No clean-out date yet'}</span></button>`;
  }
  const on=activeTab==='dashboard'&&!toolPageOpen;
  const runCards=typeof pwRunningCardsHtml==='function'?pwRunningCardsHtml():'';if(runCards)card=runCards;
  const onHome=activeTab==='home'&&!toolPageOpen;
  el.innerHTML=card+`<div class="pwb-links">
    <button type="button" class="sb-link${onHome?' active':''}" data-tab="home">${navIcon('home')}<span class="sb-link-label">Home</span></button>
    <button type="button" class="sb-link${on?' active':''}" data-tab="dashboard">${navIcon('grid')}<span class="sb-link-label">Result detail</span></button>
    <button type="button" class="sb-link${activeTab==='shedsetup'?' active':''}" data-tab="shedsetup">${navIcon('shed')}<span class="sb-link-label">Set up sheds</span></button>
    <button type="button" class="sb-link${activeTab==='placement'?' active':''}" data-tab="placement" title="Printable placement report: donors, DOC weight and birds per shed">${navIcon('print')}<span class="sb-link-label">Placement report</span></button></div>
    <button type="button" class="pwb-new" data-pwb-newbatch>${navIcon('refresh')}<span>New batch</span></button>`;
}
function buildPwRail(){
  const lay=document.querySelector('.app-layout');if(!lay||document.getElementById('pwRail'))return;
  // the logo, with its gradient ids renamed so the copy never depends on the panel being shown
  const ic=document.querySelector('.sb-brand-icon');
  const logo=ic?ic.outerHTML.replace(/id="([\w-]+)"/g,'id="pwr-$1"').replace(/url\(#([\w-]+)\)/g,'url(#pwr-$1)'):'';
  const b=(attrs,icon,label,extra)=>`<button type="button" class="pwr-btn" ${attrs} title="${label}">${extra||''}${navIcon(icon)}<span>${label}</span></button>`;
  const nav=document.createElement('nav');nav.className='pw-rail';nav.id='pwRail';nav.setAttribute('aria-label','ProdWise');
  // No Home button: the logo goes home (Home is still the start page)
  // One menu (2026-10-29, option C of mockup U7zGDYEtmcCRhrP5jc5agf): on a wide computer the Tasks pages sit on this rail
  // under a thin line, Theme takes Sync's place and sync shows as a dot + time under the logo; no ⇄ switch
  const tsvg=d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const tb=(k,icon,label,title,badge)=>`<button type="button" class="pwr-btn pwr-t" data-pwt="${k}" title="${title}">${badge||''}${tsvg(icon)}<span>${label}</span></button>`;
  nav.innerHTML=`<button type="button" class="pwr-logo" data-tab="home" title="Home" aria-label="Home">${logo}</button>`
    +`<button type="button" class="pwr-synct" data-pwr-sync title="Sync"><span class="pwr-sdot" id="pwrSyncDot2"></span><span id="pwrSyncTime">Sync</span></button>`
    +b('data-pw-panel="batch" aria-expanded="false"','grid','Batch')
    +b('data-pw-panel="sheds" aria-expanded="false"','shed','Sheds','<span class="pwr-badge" id="pwrShedBadge" hidden></span>')
    +b('data-pw-panel="tools" aria-expanded="false"','loads','Tools')
    +b('data-tab="history"','history','History')
    +'<span class="pwr-sep" aria-hidden="true"></span>'
    +tb('tasks','<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>','Planner','Planner: calendar, list and board')
    +tb('batch','<path d="M12 2l10 5-10 5L2 7z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>','Audits','Batches and audits')
    +tb('maint','<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>','Maintenance','Maintenance: problems reported on the farm','<span class="pwr-badge" id="pwrMaintBadge" hidden></span>')
    +tb('routine','<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>','Routine','Routine Tracker: recurring farm jobs')
    +tb('prep','<path d="M19 3l-8.5 8.5"/><path d="M10 12c-3 0-5 2-5 5v4h4c3 0 5-2 5-5z"/>','Prep','Shed preparation checklists','<span class="pwr-badge prep" id="pwrPrepBadge" hidden></span>')
    +tb('guide','<path d="M2 5a2 2 0 0 1 2-2h6v18H4a2 2 0 0 1-2-2z"/><path d="M22 5a2 2 0 0 0-2-2h-6v18h6a2 2 0 0 0 2-2z"/>','Guide','Farm guide: targets for the batch age')
    +'<span class="pwr-gap"></span>'
    +`<button type="button" class="pwr-btn pwr-theme" data-pwr-theme title="Light or dark mode">${tsvg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>')}<span>Theme</span></button>`
    // Production / Tasks switch on the rail, above Sync (2026-10-28, option B of mockup VGSsMoqwzwtL1ZTGJojqZk with the swap arrows); the floating pill is gone on computers
    +`<button type="button" class="pwr-btn pwr-ws" data-ws="tasks" title="Switch to Tasks: planner, maintenance, routine and guide"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 20 4-4-4-4"/><path d="M21 16H7"/></svg><span>Tasks</span></button>`
    +`<button type="button" class="pwr-btn pwr-sync" data-pwr-sync title="Sync"><span class="pwr-sdot" id="pwrSyncDot"></span>${navIcon('cloud')}<span id="pwrSyncLbl">Sync</span></button>`
    +`<button type="button" class="pwr-btn pwr-farm" data-pwr-farm title="Account" aria-haspopup="menu" aria-expanded="false"><span class="pwr-badge" id="pwrFarmBadge" hidden></span><span class="pwr-av" id="pwrFarmAv">–</span><span id="pwrFarmLbl">Account</span></button>`;
  lay.insertBefore(nav,lay.firstChild);
  // the menu floats over every page, Tasks too, so it can't sit inside the page's own layer
  const sb=document.getElementById('sidebar');if(sb)document.body.appendChild(sb);
  const nv=document.getElementById('sidebarNav');if(nv)new MutationObserver(syncPwRail).observe(nv,{childList:true});
}
// One menu: which Tasks page is open, and its Prep / Maintenance counts, read from the Tasks frame
function pwOneRailSync(r){
  const inT=typeof pwSection!=='undefined'&&pwSection==='tasks';
  let cur='',prep='',maint='';
  try{const d=cwFrame&&cwFrame.contentDocument;if(d){const a=d.querySelector('#appRail .ar-btn.active');cur=a?a.dataset.ar:'';
    const pb=d.querySelector('#appRail .ar-btn[data-ar="prep"] .ar-badge');if(pb&&!pb.hidden)prep=pb.textContent.trim();
    const mb=d.getElementById('arMaintBadge');if(mb&&!mb.hidden)maint=mb.textContent.trim();}}catch(e){}
  r.querySelectorAll('.pwr-t').forEach(b=>b.classList.toggle('on',inT&&b.dataset.pwt===cur));
  if(inT)r.querySelectorAll('[data-tab],[data-pw-panel],[data-pwr-farm]').forEach(b=>{b.classList.remove('cur');if(b.dataset.pwPanel!==pwPanel)b.classList.remove('on');});   // a menu open over Tasks stays lit
  const set=(id,v)=>{const e=document.getElementById(id);if(e){e.hidden=!v||v==='0';e.textContent=v;}};set('pwrPrepBadge',prep);set('pwrMaintBadge',maint);
}
function syncPwRail(){
  const r=document.getElementById('pwRail');if(!r)return;
  // One lit button: the section of the page you are on (the open panel shows itself)
  const sec=toolPageOpen?'tools':PW_SHED_PAGES.includes(activeTab)?'sheds':activeTab==='shedcard'?'tools':(activeTab==='dashboard'||activeTab==='home')?'batch':activeTab;
  r.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('on',x.dataset.tab===sec));
  const fbtn=r.querySelector('[data-pwr-farm]');if(fbtn)fbtn.classList.toggle('on',sec==='farmsettings'||sec==='account');
  // Like CluckWise: the button of the open panel is lit; with the panel shut, the section you are in gets a softer mark
  r.querySelectorAll('[data-pw-panel]').forEach(x=>{const k=x.dataset.pwPanel;x.classList.toggle('on',k===pwPanel);x.classList.toggle('cur',k===sec&&k!==pwPanel);});
  // Sync and farm stay on the rail when the panel is hidden
  const sd=document.getElementById('pwrSyncDot'),sl=document.getElementById('pwrSyncLbl');
  if(sd&&typeof syncFarmName!=='undefined'){
    const busy=syncState==='pulling'||syncState==='pushing';
    const cls=!syncFarmName?'off':syncState==='error'?'err':busy?'busy':syncConnectedAt?'ok':'busy';
    sd.className='pwr-sdot '+cls;
    const sd2=document.getElementById('pwrSyncDot2'),st=document.getElementById('pwrSyncTime');
    if(sd2)sd2.className='pwr-sdot '+cls;
    if(st)st.textContent=!syncFarmName?'Offline':syncState==='error'?'Error':busy?'Syncing':syncLastSyncAt?fmtClock(syncLastSyncAt).replace(/\s?[AP]M$/i,''):'Synced';
    const s2=r.querySelector('.pwr-synct');if(s2)s2.title=!syncFarmName?'Not connected — tap to connect':busy?'Syncing…':syncState==='error'?'Sync error — tap to retry':'Synced'+(syncLastSyncAt?' at '+fmtClock(syncLastSyncAt):'')+' — tap to sync now';
    sl.textContent=!syncFarmName?'Offline':syncState==='error'?'Error':busy?'Syncing':'Synced';
    const sb=r.querySelector('.pwr-sync');if(sb)sb.title=!syncFarmName?'Not connected — tap to connect':busy?'Syncing…':syncState==='error'?'Sync error — tap to retry':'Synced'+(syncLastSyncAt?' · '+fmtRelativeTime(syncLastSyncAt):'')+' — tap to sync now';
  }
  const av=document.getElementById('pwrFarmAv'),fl=document.getElementById('pwrFarmLbl');
  if(av&&typeof displayFarmName==='function'){
    const shown=String(displayFarmName()||'').trim();
    av.textContent=syncFarmName?(shown.split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase()||'F'):'–';
    fl.textContent='Account';
    const fb=r.querySelector('[data-pwr-farm]');if(fb)fb.title='Account · '+(shown||'This device')+(syncFarmName?' · cloud sync on':' · not synced');
  }
  let n=0;document.querySelectorAll('#sidebarNav .sb-link[data-tab^="g"] .sb-count').forEach(c=>n+=Number(c.textContent)||0);
  const sb=document.getElementById('pwrShedBadge');if(sb){sb.hidden=!n;sb.textContent=n>99?'99+':String(n);sb.title=n+' open alert'+(n===1?'':'s');}
  pwOneRailSync(r);
  const fc=document.querySelector('#sidebarNav .sb-link[data-tab="farmsettings"] .sb-count');const fb=document.getElementById('pwrFarmBadge');if(fb){fb.hidden=!fc;fb.textContent=fc?fc.textContent:'';}
}
document.addEventListener('click',e=>{
  const pb=e.target.closest('[data-pw-panel]');
  if(pb){const k=pb.dataset.pwPanel;
    if(pwPanel===k){setPwPanel('none');return;}
    // goes to the first page of its section, with the menu open beside it: Batch → Home, Sheds → Sheds 1–2, Tools → Feed loads (2026-12-26)
    if(k==='tools'){if(toolPageOpen!=='loadsModal')openLoadsModal();}
    else{if(toolPageOpen)closeToolPages();if(k==='batch'){activeTab='home';render();}else gotoPair(1,'overview');window.scrollTo(0,0);}
    setPwPanel(k);
    // opened from the keyboard: straight to the first item
    if(pwPanel!=='none'&&e.detail===0){const f=[...document.querySelectorAll('#sidebar button')].find(x=>x.offsetParent);if(f)f.focus();}
    return;}
  const gs=e.target.closest('[data-pw-goset]');if(gs){goSettings(gs.dataset.pwGoset);return;}
  if(e.target.closest('[data-pwb-newbatch]')){if(typeof openNewBatchModal==='function')openNewBatchModal();return;}
  if(e.target.closest('[data-pwr-sync]')){(document.getElementById('sbSyncNowBtn')||document.getElementById('sbConnectBtn'))?.click();return;}
  if(e.target.closest('[data-pwr-farm]')){pwMenuToggle();return;}
  const st=e.target.closest('[data-set-tab]');if(st&&SET_TASKS_PAGES.includes(st.dataset.setTab)&&st.closest('.st2')&&!setTasksInPage()){setOpenInTasks(st.dataset.setTab);return;}
  if(st){setTab=st.dataset.setTab;setListOpen=false;render();window.scrollTo(0,0);if((setTab==='profile'||setTab==='security')&&typeof accLoad==='function')accLoad();return;}
  if(e.target.closest('[data-set-back]')){setListOpen=true;render();window.scrollTo(0,0);return;}
  const sp=e.target.closest('[data-set-pair]');if(sp){setPair=Number(sp.dataset.setPair)||1;renderSettingsTabBody(true);return;}
  const sd=e.target.closest('[data-set-std]');if(sd){sdSet('std',sd.dataset.setStd);return;}
  const ss=e.target.closest('[data-set-scale-sug]');if(ss){sdSetShed('scale',ss.dataset.setScaleSug,Number(ss.dataset.pct));return;}
  if(e.target.closest('[data-set-use-history]')){const p=historyDensityPrior();if(p){const dg={...(predState.densityGlobal||DEFAULT_DENSITY_GLOBAL)};dg.triggerDensity=p.trig;dg.targetDensity=p.tgt;dg.maxDensity=Math.max(28,p.max);if(p.tp)dg.targetPickups=Math.max(MIN_PICKUPS_PER_SHED,Math.min(MAX_PICKUPS_PER_SHED,p.tp));predState.densityGlobal=dg;savePredState();schedulePush();render();showToast('Pickup planning set from your last batches.');}return;}
  const og=e.target.closest('[data-pw-organize]');if(og){organiseCloudFiles(og);return;}
  const ai=e.target.closest('[data-pw-ai]');if(ai){aiLinkAct(ai.dataset.pwAi);return;}
  if(e.target.closest('[data-set-profile]')){if(typeof openFarmProfile==='function')openFarmProfile();return;}
  const ap=e.target.closest('[data-adj-pair]');
  if(ap){const g=Number(ap.dataset.adjPair);if(g&&g!==predState.predGroup){if(typeof adjIsDirty==='function'&&adjIsDirty()&&!confirm('Discard your unapplied changes?'))return;predState.predGroup=g;adjDraft=null;adjDraftBase='';const root=document.getElementById('adjModalRoot');if(root)root.dataset.g='';render();}return;}
});
// ── One Settings page (2026-10-11, canvas 9JEedo4bftZcokHZu3PAP9) ─────
// Farm settings, the Settings drawer, the farm profile and the farm-wide half of Adjust were four places
// for overlapping things; now one page with tabs. The old drawer calls land here.
let setTab='predictions',setPair=1;
const SET_TABS=[['predictions','Predictions'],['pairs','Per pair & shed'],['farm','Farm & sync'],['alerts','Alerts'],['app','App & data']];
function goSettings(tab){
  if(tab&&SET_ALIAS[tab])tab=SET_ALIAS[tab];
  // Settings is a Production page: coming from Tasks, switch back first
  if(typeof pwSection!=='undefined'&&pwSection==='tasks'&&typeof openProductionSection==='function')openProductionSection();
  if(tab&&SET_TASKS_PAGES.includes(tab)&&!setTasksInPage()){setOpenInTasks(tab);return;}
  if(tab)setTab=tab;
  // phone: a named page opens straight away; plain Settings opens on the list of pages
  setListOpen=!tab&&window.matchMedia('(max-width:768px)').matches;
  if(typeof toolPageOpen!=='undefined'&&toolPageOpen)closeToolPages();
  if(adjModalOpen){adjModalOpen=false;adjDraft=null;}
  activeTab='farmsettings';render();window.scrollTo(0,0);
}
function settingsPairsHtml(){
  if(!farmData)return '<p class="fs-allnormal">Load a batch to set things per shed.</p>';
  const g=setPair,sheds=shedsForGroup(g);
  const rows=sheds.map(sh=>{
    const sid=escapeAttr(String(sh.id));
    const kill=typeof autoScaleCheckHtml==='function'?autoScaleCheckHtml(sh):'';
    return `<tr><td><b>Shed ${escapeHtml(String(sh.id))}</b></td><td>${kill}</td><td><label class="set-mort"><input type="number" class="set-num" data-set-mortrate="${sid}" min="0" max="${MAX_MORT_RATE_PCT}" step="0.01" value="${sdMort(sh).toFixed(2)}" aria-label="Daily morts for Shed ${sid}" /> % / day</label></td></tr>`;}).join('');
  return `<div class="set-pairs">${[1,2,3,4].map(x=>`<button type="button" class="adj-pair${x===g?' active':''}" data-set-pair="${x}" style="--pc:var(--pair${x})">${escapeHtml(pairLabel(x))}</button>`).join('')}</div>
    <section class="fs-group"><span class="fs-sec-label">Per shed · ${escapeHtml(pairLabel(g))}</span>
      <div class="set-card"><table class="set-table"><thead><tr><th>Shed</th><th title="Each shed’s own kill sheets against the farm-wide scale correction (automatic, Settings › Weights &amp; result)">Scale check</th><th title="Expected daily mortality used for the forecast (normal ${DEFAULT_MORT_RATE_PCT.toFixed(2)}%)">Daily morts</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <p class="set-muted">Changes wait for <b>Apply</b> at the bottom, then update the forecast. Farm-wide numbers (scale correction, target weight, pickup planning, no-pickup days) are in <button type="button" class="set-link" data-set-tab="feed">Feed &amp; silos</button>, <button type="button" class="set-link" data-set-tab="weights">Weights &amp; result</button> and <button type="button" class="set-link" data-set-tab="pickups">Pickup planning</button>.</p>`;
}
// Growth standard: what "vs std", the days-behind alerts, shed colours and the growth chart compare against
function settingsGrowthStdHtml(){
  const fr=sdStd()==='freerange',X=sdFrCage();
  const days=[7,14,21,28,35,42,49,56];
  // the table previews the day you typed (before Apply)
  const keep=predState.frCage;predState.frCage=X;
  const rows=days.map(d=>{const w=freeRangeWeightKg(d),r=rossWeightKg(d);return `<td><b>${Math.round(w*1000).toLocaleString()} g</b><small>${Math.round(w/r*100)}%</small></td>`;}).join('');
  predState.frCage=keep;
  return `<section class="fs-group set-wide"><span class="fs-sec-label">Growth standard</span>
    <div class="set-card set-pad set-std">
      <div class="set-std-top">
        <div class="set-seg" role="group" aria-label="Growth standard"><button type="button" class="${fr?'on':''}" data-set-std="freerange">Free range</button><button type="button" class="${fr?'':'on'}" data-set-std="ross">Ross 308</button></div>
        <label class="set-mort${fr?'':' set-dim'}">Free range reaches 2.45 kg at day <input type="number" class="set-num" data-set-frcage min="25" max="60" step="0.5" value="${X}" ${fr?'':'disabled'} aria-label="Age the free-range birds reach 2.45 kg"></label>
      </div>
      <p class="set-muted">${fr?`Ross 308 shape from a 44 g chick: the same as Ross to day 14, then slower so 2.45 kg lands on day ${X} — your Cage2.45 target. Used by the vs std badges, the days-behind alerts, shed colours and the growth chart (Ross 308 is still drawn for reference).`:'Everything compares against the Ross 308 performance objectives.'}</p>
      ${fr?`<div class="co-scroll"><table class="set-table set-std-tbl"><thead><tr><th>Day</th>${days.map(d=>`<th>${d}</th>`).join('')}</tr></thead><tbody><tr><th>Free range</th>${rows}</tr><tr><th>Ross 308</th>${days.map(d=>`<td>${Math.round(rossWeightKg(d)*1000).toLocaleString()} g</td>`).join('')}</tr></tbody></table></div>`:''}
    </div>
    ${(()=>{const N=sdCageDpk();let ex='';try{const t=computeFarmTotals();if(t&&t.hasData&&t.avgWeight>0&&t.weightedAge>0)ex=`This batch: ${t.weightedAge.toFixed(2)} d − (${t.avgWeight.toFixed(3)} − 2.45) × ${N} = <b>${cAgeIntegrator(t.avgWeight,t.weightedAge,N).toFixed(2)} days</b>`;}catch(e){}
      return `<div class="set-card set-pad set-std"><div class="set-std-top"><label class="set-mort">Cage2.45 — days per kg above 2.45 kg <input type="number" class="set-num" data-set-cagedpk min="5" max="30" step="0.1" value="${N}" aria-label="Days per kg used to correct the age to 2.45 kg"></label></div>
      <p class="set-muted">Cage2.45 is worked out the integrator's way: average age at pickup − (average weight − 2.45 kg) × this number. ${CAGE_DPK_DEFAULT} matches the integrator's 36.86 for Batch 2701 (to 0.03); put in their exact figure if their report shows it.${ex?'<br>'+ex:''}</p></div>`;})()}
    </section>`;
}
// Farm-wide pickup tools under Predictions: no-pickup days, last batches' pattern, and the planner actions
function settingsPickupExtrasHtml(){
  if(!farmData)return '';
  const p=historyDensityPrior(),dg=predState.densityGlobal||DEFAULT_DENSITY_GLOBAL;
  const same=p&&Number(dg.triggerDensity)===p.trig&&Number(dg.targetDensity)===p.tgt&&Number(dg.maxDensity)===p.max&&(!p.tp||Number(dg.targetPickups)===p.tp);
  let blocked=0;farmData.sheds.forEach(s=>{blocked+=countPredictedPickupsOnBlockedDays(s);});
  const row=(lb,hint,ctl,cls)=>`<div class="st3-row${cls?' '+cls:''}"><div class="st3-rt"><span class="st3-lb">${lb}</span>${hint?`<span class="st3-hint">${hint}</span>`:''}</div>${ctl?`<div class="st3-ctl">${ctl}</div>`:''}</div>`;
  return `<section class="st3-sec"><h3 class="st3-h">Plan every shed</h3><div class="st3-card">
    <div class="st3-row st3-wide set-npd"><div class="st3-rt"><span class="st3-lb">No-pickup days</span><span class="st3-hint">The plan never puts a pickup on these days. Changes wait for Apply.</span></div><div class="st3-ctl">${renderNoPickupDaysRow(setDraft&&setDraft.npd)}</div></div>
    ${p?row('From your last batch'+(p.n>1?'es':''),`${escapeHtml(p.batches.slice(0,3).join(', '))}: thin at ${p.trig} · down to ${p.tgt} · max ${p.max} kg/m²${p.tp?` · ${p.tp} pickups`:''}`,`<button type="button" class="st3-btn" data-set-use-history ${same?'disabled':''} title="${same?'These numbers are already in use':'Use the numbers from your last batches'}">${same?'In use':'Use these'}</button>`)
      :row('From your last batches','Finished batches in Farm history will suggest pickup planning numbers here.','')}
    ${row('Auto-fill all sheds',`Fills in planned pickups for all ${farmData.sheds.length} sheds from the numbers above. Recorded pickups never change.`,`<button type="button" class="st3-btn" data-global-autofill="1" title="Plan pickups for every shed now">${setIcon('spark')}Auto-fill all sheds</button>`)}
    ${blocked?row('Planned pickups on blocked days',`${blocked} planned pickup${blocked===1?' is':'s are'} on a no-pickup day.`,`<button type="button" class="st3-btn" data-replan-blocked="1" title="Move them off the blocked days">Re-plan ${blocked}</button>`):''}
  </div></section>`;
}
function settingsSectionHtml(t){
  if(t==='predictions')return renderFarmSettingsView(true)+settingsGrowthStdHtml()+settingsPickupExtrasHtml();
  if(t==='pairs')return settingsPairsHtml();
  if(t==='farm')return `<div class="set-cards">
      ${settingsCloudFolderHtml()}${renderSettingsSyncCard()}${renderSettingsBatchHistoryCard()}${renderSettingsFarmHistoryCard()}</div>`;
  if(t==='alerts')return `<div class="set-cards">${renderSettingsNotificationsCard()}</div>`;
  return `<div class="set-cards">${renderSettingsUnitsCard()}${renderSettingsDataCard()}${renderSettingsReportsCard()}
    <div class="settings-foot settings-credit">Made by Von Mangaron · Personal use only · Not for commercial use</div></div>`;
}
// Cloud folder: where this farm's files live, and the one-tap move into it (both apps' files)
function settingsCloudFolderHtml(){
  if(!syncFarmName)return '';
  const f=sanitizeUserFarmName(syncFarmName);
  return `<div class="settings-section"><div class="settings-section-head"><span class="settings-icon">${settingsIcon('archive')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Cloud folder</h4></div></div>
    <p class="settings-section-desc">All of this farm's files live in one cloud folder: <b>${escapeHtml(f)}/prodwise</b> (batches, Excel copies, Farm history) and <b>${escapeHtml(f)}/cluckwise</b> (tasks, reports, workers, restore points). Files saved before the folders existed are moved in with one tap — same content, nothing changes for the apps or phones.</p>
    <button type="button" class="set-btn" data-pw-organize>Organise cloud files</button></div>`;
}
// ── AI read-only link (2026-11-25): a private link an AI assistant reads the whole farm from, as JSON,
// without opening ProdWise (an AI browsing the app saved over the farm's dates on 25 Nov). The sync
// server makes it and only ever reads with it; Turn off stops it at once. Manager devices only.
let aiLink={state:'idle',key:null,at:null,err:'',sure:null,sec:null};
function aiLinkUrl(full){return aiLink.key?`${SYNC_WORKER_URL}/?export=${encodeURIComponent(sanitizeUserFarmName(syncFarmName))}&key=${aiLink.key}${full==='json'?'&format=json':full?'&full=1':''}`:'';}
function aiLinkNote(){return `The farm report for ${displayFarmName()||sanitizeUserFarmName(syncFarmName)} is at this link (read-only, a Markdown file):\n${aiLinkUrl(false)}\n\n- Fetch it fresh every time I ask about the farm. Don't use an old copy.\n- Never open the ProdWise website or app. Only use this link.\n- It is the whole farm on the day, worked out by ProdWise: what needs attention, key numbers, every shed (birds, mortality, weight vs the standard, forecast finish), pickups, feed and silos per pair with a day-by-day forecast, feed loads, tasks, crew, problem reports, shed prep, the week ahead, weather and past batches.\n- Its "Made" line says when; if the top says it was made on another day, ProdWise hasn't been opened since.\n- If you need the raw data as JSON, add &format=json to the link; &full=1 gives every file.`;}
function settingsAiLinkHtml(){
  if(!syncFarmName)return '';
  const a=aiLink,d=a.at?new Date(a.at):null;
  let body;
  if(a.state==='idle'||a.state==='loading')body='<p class="settings-section-desc">Checking…</p>';
  else if(a.state==='error')body=`<p class="settings-section-desc ai-err">${escapeHtml(a.err)}</p><button type="button" class="set-btn" data-pw-ai="load" title="Ask the sync server again">Try again</button>`;
  else if(!a.key)body=`<button type="button" class="set-btn primary" data-pw-ai="make" title="Make a private read-only link for an AI assistant">Create link</button>`;
  else body=`<label class="ai-link-l" for="pwAiUrl">Link</label><input id="pwAiUrl" class="ai-link-in" readonly value="${escapeAttr(aiLinkUrl(false))}" title="The private read-only link. Treat it like a password.">
    <p class="settings-section-desc">Made ${d?d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})+' '+fmtClock(d):''}. Gives today's farm report (a Markdown file). ${aiRepSentText()}</p>
    ${aiSecHtml()}
    <div class="ai-link-btns"><button type="button" class="set-btn primary" data-pw-ai="copy" title="Copy the summary link">Copy link</button>
    <button type="button" class="set-btn" data-pw-ai="note" title="Copy the link with a short note telling the AI how to use it — paste it into the AI once">Copy note for the AI</button>
    <button type="button" class="set-btn" data-pw-ai="dl" title="Save today's farm report (.md) to this device">Download report</button>
    <button type="button" class="set-btn" data-pw-ai="json" title="Copy the link that gives the farm as JSON data instead of the report">Copy JSON link</button>
    <button type="button" class="set-btn" data-pw-ai="full" title="Copy the link that gives every file in full as JSON (bigger)">Copy full link</button>
    <button type="button" class="set-btn${a.sure==='make'?' set-btn-warn':''}" data-pw-ai="make" title="Make a new link. The old one stops working at once.">${a.sure==='make'?'Tap again: old link stops':'New link'}</button>
    <button type="button" class="set-btn set-btn-danger${a.sure==='off'?' on':''}" data-pw-ai="off" title="Stop the link working at once">${a.sure==='off'?'Tap again to turn off':'Turn off'}</button></div>`;
  return `<div class="settings-section" id="pwAiCard"><div class="settings-section-head"><span class="settings-icon">${settingsIcon('key')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">AI read-only link</h4></div></div>
    <p class="settings-section-desc">A private link an AI assistant (like MUSE) reads the farm report from: the whole farm on the day — sheds, feed and silos, pickups, tasks, maintenance — worked out by ProdWise, without opening it. ProdWise updates the report whenever the farm changes. It can only read; it never changes anything. Anyone with the link can read your farm, so keep it like a password.</p>
    <div id="pwAiBody">${body}</div></div>`;
}
// ── AI link security (2026-12-15, approved board AiLinkLock on 9NaUuBvPcPyPZrj74E2yZy; the user: 'lock or put more
// security of the AI link … no other person can just get it and put it on their own agent'). The sync worker learns the
// networks the AI reads from (first 24 hours of use) and refuses others; logs reads; expiry; daily limit; a blocked try
// goes to the managers' phones (farm-notify). Switches and pickers wait for Apply (setDraft.aisec); Allow / Forget /
// Renew act at once, like New link.
function sdAiSec(k){const d=typeof setDraft!=='undefined'&&setDraft&&setDraft.aisec;if(d&&k in d)return d[k];const s=aiLink.sec||{};return k==='lock'?s.lock!==false:k==='alert'?s.alert!==false:k==='limit'?(s.limit!=null?s.limit:100):(s.expDays||0);}
function aiSecSet(k,v){if(typeof sdTouch!=='function')return;const d=sdTouch();d.aisec=Object.assign({},d.aisec||{},{[k]:v});sdRefresh();}
function aiNetName(x){return `${escapeHtml(x.org||'network')}${x.cc?' <span class="ais-cc">'+escapeHtml(x.cc)+'</span>':''}`;}
function aiSecHtml(){
  const s=aiLink.sec;if(!s)return '';
  const now=Date.now(),lock=sdAiSec('lock'),alert=sdAiSec('alert'),limit=sdAiSec('limit'),expDays=sdAiSec('expDays');
  const learning=s.lock&&(!s.learnUntil||s.learnUntil>now);
  const st=!s.lock?'<span class="ais-pill warn" title="Any network with the full link can read it">Not locked</span>'
    :learning?`<span class="ais-pill warn" title="The link learns where your AI reads from in its first 24 hours of use">Learning${s.learnUntil?' until '+escapeHtml(fmtShortNoYear(new Date(s.learnUntil))+' '+fmtClock(s.learnUntil)):' · starts at the first read'}</span>`
    :'<span class="ais-pill ok" title="Only the networks below can read it">Locked to your AI</span>';
  const exp=s.exp?`expires ${escapeHtml(fmtShortNoYear(new Date(s.exp)))}${s.exp<now?' (expired)':''}`:'never expires';
  const sw=(k,on,label,tip)=>`<button type="button" class="pn-sw${on?' on':''}" role="switch" aria-checked="${on}" aria-label="${escapeAttr(label)}" data-ai-sec="${k}" title="${escapeAttr(tip+' Waits for Apply.')}"></button>`;
  const known=new Set((s.nets||[]).map(x=>x.asn));
  const nets=(s.nets||[]).length?(s.nets||[]).map(x=>`<span class="ais-net">${aiNetName(x)}<button type="button" class="ais-x" data-ai-forget="${x.asn}" title="Forget this network: it can't read the link any more">✕</button></span>`).join(''):'<span class="ais-mut">none yet: the first reads teach it</span>';
  const when=t=>{const dd=new Date(t);return iso(dd)===iso(new Date())?'Today '+fmtClock(t):dd.toLocaleDateString('en-GB',{day:'numeric',month:'short'})+' '+fmtClock(t);};
  const WHY={network:'not your AI’s network',limit:'over the daily limit',expired:'expired'};
  const log=(s.log||[]).slice(0,10).map(x=>`<tr class="${x.ok?'':'blk'}"><td>${escapeHtml(when(x.at))}</td><td>${aiNetName(x)}</td><td>${x.ok?'<span class="ais-pill ok">Read</span>':`<span class="ais-pill bad" title="${escapeAttr(WHY[x.why]||'blocked')}">Blocked</span>`}</td><td>${!x.ok&&x.why==='network'&&!known.has(x.asn)?`<button type="button" class="set-btn ais-allow" data-ai-allow="${x.asn}" title="It was your AI on a new network: let this network read the link">Allow</button>`:''}</td></tr>`).join('');
  const blocked=(s.log||[]).filter(x=>!x.ok&&now-x.at<7*864e5).length;
  return `<div class="ais">
    <div class="ais-head"><b>Security</b>${st}${blocked?`<span class="ais-pill bad">${blocked} blocked this week</span>`:''}<span class="ais-mut">${escapeHtml(exp)} · ${s.today&&s.today.day===new Date().toISOString().slice(0,10)?s.today.n:0} reads today</span></div>
    <div class="ais-row"><div><b>Lock to your AI</b><span>Only the networks your AI reads from may read it. Anyone else gets “no access”, even with the full link.</span></div>${sw('lock',lock,'Lock to your AI','Lock the link to the networks your AI reads from.')}</div>
    <div class="ais-row"><div><b>Tell my phone when someone else tries it</b><span>A notification to manager phones, with where it came from.</span></div>${sw('alert',alert,'Phone alert','Send a phone notification when a read is blocked.')}</div>
    <div class="ais-row"><div><b>Expires</b><span>After that it stops until you tap Renew (the link stays the same).</span></div><select class="ais-sel" data-ai-sec="expDays" title="When the link stops working. Waits for Apply.">${[[0,'Never'],[30,'30 days'],[90,'90 days'],[180,'180 days'],[365,'1 year']].map(([v,l])=>`<option value="${v}"${Number(expDays)===v?' selected':''}>${l}</option>`).join('')}</select>${s.expDays?'<button type="button" class="set-btn" data-ai-renew title="Start the expiry again from today">Renew</button>':''}</div>
    <div class="ais-row"><div><b>Daily limit</b><span>More reads than this in a day are refused.</span></div><select class="ais-sel" data-ai-sec="limit" title="Most reads a day. Waits for Apply.">${[[50,'50 reads'],[100,'100 reads'],[300,'300 reads'],[0,'No limit']].map(([v,l])=>`<option value="${v}"${Number(limit)===v?' selected':''}>${l}</option>`).join('')}</select></div>
    <div class="ais-row ais-nets"><div><b>Allowed networks</b><span>Learned from your AI’s reads.</span></div><div class="ais-netlist">${nets}</div></div>
    ${log?`<span class="ais-k">Recent reads</span><div class="ais-tw"><table class="ais-log"><tbody>${log}</tbody></table></div>`:'<p class="ais-mut">No reads yet.</p>'}
  </div>`;
}
function aiSecChanges(){const d=typeof setDraft!=='undefined'&&setDraft&&setDraft.aisec,s=aiLink.sec;if(!d||!s)return [];const out=[];
  if('lock' in d&&d.lock!==(s.lock!==false))out.push(`AI link lock ${d.lock?'on':'off'}`);
  if('alert' in d&&d.alert!==(s.alert!==false))out.push(`AI link phone alert ${d.alert?'on':'off'}`);
  if('expDays' in d&&Number(d.expDays)!==(s.expDays||0))out.push(`AI link expires ${Number(d.expDays)?'after '+d.expDays+' days':'never'}`);
  if('limit' in d&&Number(d.limit)!==(s.limit!=null?s.limit:100))out.push(`AI link limit ${Number(d.limit)?d.limit+' reads a day':'none'}`);
  return out;}
function aiSecApply(){const d=typeof setDraft!=='undefined'&&setDraft&&setDraft.aisec;if(!d||!aiSecChanges().length)return;
  const set={};['lock','alert','expDays','limit'].forEach(k=>{if(k in d)set[k]=k==='lock'||k==='alert'?!!d[k]:Number(d[k]);});
  aiLinkCall({set}).then(ok=>{if(ok)showToast('AI link security saved.');});}
document.addEventListener('click',e=>{const t=e.target;if(!t.closest)return;
  const sw=t.closest('button[data-ai-sec]');if(sw){e.stopPropagation();aiSecSet(sw.dataset.aiSec,!sdAiSec(sw.dataset.aiSec));return;}
  const al=t.closest('[data-ai-allow]');if(al){aiLinkCall({allow:Number(al.dataset.aiAllow)}).then(ok=>{if(ok)showToast('Allowed: that network can read the link now.');});return;}
  const fg=t.closest('[data-ai-forget]');if(fg){aiLinkCall({forget:Number(fg.dataset.aiForget)}).then(ok=>{if(ok)showToast('Forgotten: that network can’t read the link any more.');});return;}
  if(t.closest('[data-ai-renew]')){aiLinkCall({renew:true}).then(ok=>{if(ok)showToast('Renewed: the link works for another '+((aiLink.sec&&aiLink.sec.expDays)||'')+' days.');});return;}
},true);
document.addEventListener('change',e=>{const k=e.target&&e.target.matches&&e.target.matches('select[data-ai-sec]')&&e.target.dataset.aiSec;if(k)aiSecSet(k,Number(e.target.value));});
function aiRepSentText(){try{const st=typeof aiRepState==='function'?aiRepState():{};return st.at?'Report last sent '+fmtClock(st.at)+(iso(new Date(st.at))===iso(new Date())?' today':' on '+new Date(st.at).toLocaleDateString('en-GB',{day:'numeric',month:'short'}))+'.':'Report not sent yet.';}catch(e){return '';}}
function aiLinkRefresh(){const c=document.getElementById('pwAiCard');if(c)c.outerHTML=settingsAiLinkHtml();}
async function aiLinkCall(extra){
  if(!navigator.onLine){aiLink.state='error';aiLink.err='You are offline — try again when connected.';aiLinkRefresh();return;}
  let r=null;try{r=window.FarmKey?await FarmKey.action('manage',Object.assign({farm:syncFarmName,op:'aiLink'},extra||{})):null;}catch(e){}
  const j=r&&r.j;
  if(j&&j.ok){aiLink={state:'ready',key:j.key||null,at:j.at||null,err:'',sure:null,sec:j.sec||null};}
  else{aiLink.state='error';aiLink.sure=null;
    aiLink.err=r&&r.status===401?'Sign in to this farm with the manager password first (Settings › Account › Security).'
      :r&&r.status===403?'Only a manager device can make this link.'
      :j&&/Unknown op/.test(j.error||'')?'The sync server needs the new code first: paste the updated sync worker into Cloudflare.'
      :j&&j.error?j.error:'Could not reach the sync server. Check your connection.';}
  aiLinkRefresh();return !!(j&&j.ok);
}
function aiLinkLoad(){if(!syncFarmName)return;aiLink.state='loading';aiLinkCall();}
async function aiLinkCopy(txt,msg){try{await navigator.clipboard.writeText(txt);showToast(msg);}catch(e){fallbackCopy(txt,()=>showToast(msg));}}
async function aiLinkAct(what){
  if(what==='load'){aiLinkLoad();return;}
  if(what==='copy'){aiLinkCopy(aiLinkUrl(false),'Link copied. Paste it into your AI assistant.');return;}
  if(what==='full'){aiLinkCopy(aiLinkUrl(true),'Full link copied.');return;}
  if(what==='json'){aiLinkCopy(aiLinkUrl('json'),'JSON link copied.');return;}
  if(what==='dl'){if(typeof downloadAiReport==='function')downloadAiReport();return;}
  if(what==='note'){aiLinkCopy(aiLinkNote(),'Note copied. Paste it into your AI assistant once.');return;}
  if(what==='make'){
    if(aiLink.key&&aiLink.sure!=='make'){aiLink.sure='make';aiLinkRefresh();return;}
    let tz='UTC';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}catch(e){}
    if(await aiLinkCall({make:true,tz})){showToast('Link ready. Copy it into your AI assistant.');if(typeof publishAiReport==='function')publishAiReport(true).then(aiLinkRefresh);}return;
  }
  if(what==='off'){
    if(aiLink.sure!=='off'){aiLink.sure='off';aiLinkRefresh();return;}
    if(await aiLinkCall({off:true}))showToast('Link turned off. It no longer works.');return;
  }
}
async function organiseCloudFiles(btn){
  if(!syncFarmName){showToast('Connect to a farm first.',true);return;}
  if(!navigator.onLine){showToast('You are offline — try again when connected.',true);return;}
  if(btn){btn.disabled=true;btn.textContent='Organising…';}
  let r=null;try{r=window.FarmKey?await FarmKey.action('manage',{farm:syncFarmName,op:'organize'}):null;}catch(e){}
  if(btn){btn.disabled=false;btn.textContent='Organise cloud files';}
  if(!(r&&r.j&&r.j.ok)){showToast((r&&r.j&&r.j.error)||'Could not organise. Check your connection.',true);return;}
  const n=r.j.moved||0;
  showToast(n?`${n} file${n===1?'':'s'} moved into ${sanitizeUserFarmName(syncFarmName)}/ in the cloud.`:'Already organised — every file is in the farm folder.');
}
// ── Settings (2026-10-18, mockup LnK1BcQbq1kWjDnzbab8s4): one page with a grouped side menu.
// Account (profile, security) lives here too: the Account buttons open Settings › Account.
// Works without a batch loaded (Account, Sync, App pages); production pages then say so.
const SET_GROUPS=[   // regrouped 2026-12-07 (approved mockup round 2); page keys unchanged
  ['Farm & Sheds',[['profile','Farm profile','Your farm’s name, its manager and the silo numbers. Shared by Production, Tasks and the Crew app.'],['pairs','Per pair & shed','Scale corrections and normal daily mortality, shed by shed.'],['security','Security','Passwords keep your farm’s data to you and your crew.'],['skov','SKOV FarmOnline','Dead and culled straight from your SKOV controllers. The login is kept encrypted on the server.'],['shedcard','Shed card filler','Your PMTS farm code and the key the Shed card filler script uses to read your daily shed cards.'],['workers','Crew workers','Who uses the Crew app on your farm.']]],
  ['Silos & Feed',[['feed','Feed forecast','How the feed forecast plans deliveries. Your recorded readings never change.']]],
  ['Flock & Placement',[['weights','Weights & result','The target weight and how shed weights turn into plant weights.'],['pickups','Pickup planning','When sheds are thinned and how many pickups to plan. Logged pickups never change.'],['batches','Batches & history','Past batches and the farm’s results over time.']]],
  ['Alerts',[['alerts','Alerts','What ProdWise tells you about, in Production and in Tasks.'],['notify','Phone notifications','Phone notifications for you and the crew: quiet hours, schedule and recipients.']]],
  ['App & Display',[['appearance','Display','Theme, text size and units on this device. Production and Tasks use the same.'],['calendar','Calendar','What opens first.'],['weather','Weather','The forecast on the calendar, board and list.'],['ai','AI','Plumo, his morning report, and the read-only link for your own AI (Muse).']]],
  ['Data & Backup',[['sync','Sync & cloud','Where this farm’s files live and how this device syncs.'],['backup','Backup & reports','Copies and reports for both sections in one place.'],['about','About','Version and credits.']]]
];
// Icon and one short line per page, for the menu and the phone's Settings home
const SET_META={profile:['home','Name, manager, silo numbers'],pairs:['grid','Scale and normal mortality'],security:['lock','Passwords and devices'],skov:['skull','Mortality from the controllers'],shedcard:['card','PMTS and iLeader filler'],workers:['users','Who uses the Crew app'],
  feed:['silo','Accuracy, safety stock, trucks'],weights:['trend','Target weight, shed to plant weight'],pickups:['truck','Thinning density, pickups'],batches:['archive','Past batches and results'],
  alerts:['bell','What the app tells you about'],notify:['phone','Quiet hours and who gets them'],appearance:['display','Theme, text size, units'],calendar:['cal','What opens first'],weather:['cloud','Forecast location'],ai:['spark','Plumo and the AI link'],
  sync:['sync','Farm folder, this device'],backup:['down','Copies, PDF and Excel'],about:['info','Version and credits']};
const SET_IC={spark:'M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',card:'M4 4h16v16H4zM8 9h8M8 13h8M8 17h5',home:'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',silo:'M6 21V8a6 6 0 0 1 12 0v13M4 21h16M6 13h12',
  trend:'M3 17l6-6 4 4 8-8M15 7h6v6',truck:'M1 6h13v10H1zM14 10h4l3 3v3h-7M5.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',phone:'M7 2h10v20H7zM11 18h2',display:'M3 4h18v12H3zM8 20h8M12 16v4',
  cal:'M3 5h18v16H3zM16 3v4M8 3v4M3 10h18',cloud:'M17.5 19H7a5 5 0 1 1 1.2-9.9A6 6 0 0 1 19.5 11a4 4 0 0 1-2 8z',sync:'M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8M19 2v4h-4M5 22v-4h4',
  down:'M12 3v12M7 10l5 5 5-5M4 21h16',info:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7.5v.5',warn:'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  skull:'M12 3a8 8 0 0 0-5 14.2V20h10v-2.8A8 8 0 0 0 12 3zM9 12h.01M15 12h.01M10 20v-2M14 20v-2',trash:'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',unplug:'M18 6 6 18M7 7l-3 3a4 4 0 0 0 6 6l3-3M17 17l3-3a4 4 0 0 0-6-6l-3 3',undo:'M3 7v6h6M3.5 13a9 9 0 1 0 2.1-9.4L3 7',
  spark:'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',chev:'m9 6 6 6-6 6'};
function setIcon(k,sz){return `<svg viewBox="0 0 24 24" width="${sz||20}" height="${sz||20}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${SET_IC[k]||SET_IC.info}"/></svg>`;}
// One Settings for Production and Tasks (2026-10-18, mockup 92VKxtw5Nx3ATsHzDrygn5): Tasks has the same menu.
// These pages belong to Tasks: picking one opens the Tasks section on that page.
const SET_TASKS_PAGES=['appearance','calendar','weather','workers','alerts','backup'];
// Tasks inside ProdWise's page (no frame): ProdWise's Settings page shows those pages in its own content area (2026-11-26)
function setTasksInPage(){try{return typeof cwInlineWanted==='function'&&(!!cwInline||cwInlineWanted());}catch(e){return false;}}
const SET_ALIAS={predictions:'feed',farm:'sync',app:'appearance',data:'backup',display:'appearance'};
function setOpenInTasks(k){
  if(typeof openTasksSection!=='function')return;
  openTasksSection();
  const send=()=>{try{cwFrame.contentWindow.postMessage({cwOpenSettings:k},location.origin);}catch(e){}};
  // the first time, Tasks is still loading: send once it has started
  if(cwFrame&&cwFrame.contentWindow&&cwFrame.contentWindow.__csShow)send();
  else if(cwFrame)cwFrame.addEventListener('load',()=>setTimeout(send,300),{once:true});
}
// For Tasks' copy of the menu and its Alerts / Backup pages
function pwSettingsBadges(){return {feed:setOffCount('feed'),security:!!(typeof accInfo!=='undefined'&&accInfo&&accInfo.setup)};}
function pwGetNotif(k){return !!notifPrefs[k];}
// Settings › Alerts in the Tasks frame: the feed warn days and starter silo days, saved here (and to the cloud)
function pwGetAlertDays(){return {feed:feedWarnDays(),starter:starterAlertDays()};}
function pwSetAlertDays(d){
  const f=Math.round(Number(d&&d.feed)),s=Math.round(Number(d&&d.starter)),ch=[];
  if(Number.isFinite(f)&&f>=1&&f<=14&&f!==feedWarnDays()){predState.feedWarnDays=f;ch.push(`Feed alerts ${f} day${f===1?'':'s'} ahead`);}
  if(Number.isFinite(s)&&s>=1&&s<=21&&s!==starterAlertDays()){predState.starterAlertDays=s;ch.push(`Starter silo alerts ${s} day${s===1?'':'s'} before clean-out`);}
  if(!ch.length)return;
  if(typeof pwActivity==='function')pwActivity('settings',ch.join(' · '));
  savePredState();schedulePush();if(typeof updateAlertsBell==='function')updateAlertsBell();try{render();}catch(e){}
}
function pwSetNotif(k,v){pwActivity('settings',`${k==='feedBalance'?'Silos running low':k==='emptyShed'?'Empty shed':'Shed behind the standard'} alerts ${v?'on':'off'}`);notifPrefs[k]=!!v;saveNotifPrefs();if(typeof updateAlertsBell==='function')updateAlertsBell();if(typeof render==='function'&&pwSection==='production')render();}
function pwBatchLabel(){if(!farmData)return '';const b=predState.batchNumber||farmData.batchNumber;return b?'Batch '+b:'This batch';}
const SET_SEC={feed:'Silos and feed',weights:'Weights and result',pickups:'Pickup planning'};
const SET_NEEDS_BATCH=['feed','weights','pickups','pairs','batches'];
let setSearch='',setListOpen=false;
function setPageInfo(k){for(const [g,items] of SET_GROUPS){const it=items.find(x=>x[0]===k);if(it)return {group:g,key:k,label:it[1],sub:it[2]};}return null;}
function setOffCount(k){if(!farmData||!SET_SEC[k])return 0;const keys=new Set(FS_ITEMS.filter(i=>i.sec===SET_SEC[k]).map(i=>i.key));return farmSettingsNotNormal().filter(o=>keys.has(o.key)).length;}
// words each page answers to in the search box (its name, its group and the settings on it)
function setKeywords(k){const p=setPageInfo(k);let w=[p.label,p.group,p.sub];if(SET_SEC[k])w=w.concat(FS_ITEMS.filter(i=>i.sec===SET_SEC[k]).map(i=>i.label+' '+(i.hint||'')));
  const extra={ai:'ai plumo morning report overview claude muse read link assistant',notify:'notifications push phone quiet hours your day reminder crew alerts test',appearance:'display theme dark light text size font units kg tonnes feed batch labels icons',calendar:'opening view month day agenda board',weather:'weather location units forecast',workers:'crew farm password joined invite',backup:'backup restore export import excel pdf csv checklist report download',profile:'farm name manager silo numbers',security:'password lock unlock devices sign out crew',skov:'skov farmonline controller mortality dead culled morts login climate',shedcard:'pmts ileader shed card filler script tampermonkey farm code key baiada proten daily record',pairs:'scale mortality morts shed',sync:'cloud folder disconnect switch farm sync now download excel',batches:'farm history past batch results',alerts:'notifications reminders overdue reports silos shed performance empty shed close',about:'version credits'}[k]||'';
  return (w.join(' ')+' '+extra).toLowerCase();}
function setPageBody(k){
  if(!farmData&&SET_NEEDS_BATCH.includes(k))return `<div class="st2-empty">Load or start a batch to see these settings.</div>`;
  // Tasks' page: Tasks fills this space (js/tasksinline.js › pwTasksSlotSync)
  if(SET_TASKS_PAGES.includes(k)&&setTasksInPage())return `<div class="st2-slot" id="stTasksSlot"><span class="st2-slot-wait">Loading…</span></div>`;
  if(k==='profile')return `<div id="accBody">${accProfileHtml()}</div>`;
  if(k==='security')return `<div id="accBody">${accSecurityHtml()}</div>`;
  if(k==='skov')return `<div class="set-cards">${typeof skovSettingsHtml==='function'?skovSettingsHtml():''}</div>`;
  if(k==='shedcard')return `<div class="set-cards">${typeof scSettingsHtml==='function'?scSettingsHtml():''}</div>`;
  if(SET_SEC[k])return renderFarmSettingsView(true,SET_SEC[k])+(k==='weights'?(typeof autoScaleCardHtml==='function'?autoScaleCardHtml():'')+settingsGrowthStdHtml():'')+(k==='pickups'?settingsPickupExtrasHtml():'')+setDangerHtml(k);
  if(k==='pairs')return settingsPairsHtml();
  if(k==='sync')return `<div class="set-cards">${settingsCloudFolderHtml()}${renderSettingsSyncCard()}</div>`+setDangerHtml(k);
  if(k==='ai'){if(aiLink.state==='idle')setTimeout(aiLinkLoad,0);return `<div class="set-cards">${typeof settingsPlumoHtml==='function'?settingsPlumoHtml():''}${settingsAiLinkHtml()}</div>`;}
  if(k==='batches')return `<div class="set-cards">${setBatchListHtml()}${renderSettingsFarmHistoryCard()}</div>`;
  if(k==='alerts')return `<div class="set-cards">${renderSettingsNotificationsCard()}</div>`;
  if(k==='notify')return pnHtml();
  if(k==='display')return `<div class="set-cards">${renderSettingsUnitsCard()}</div>`;
  if(k==='data')return `<div class="set-cards">${renderSettingsDataCard()}${renderSettingsReportsCard()}</div>`;
  return `<div class="st2-about"><b>ProdWise.VM</b><span>Production · Tasks · Crew</span><span id="st2Ver">App version …</span><span class="settings-credit">Made by Von Mangaron · Personal use only · Not for commercial use</span></div>`;
}
function setNavHtml(){
  const q=setSearch.trim().toLowerCase();
  const mgr=(typeof fpManagerNow==='function'&&fpManagerNow())||'';
  const ini=(mgr||displayFarmName()||'?').split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
  let wn=0;try{wn=(cwFrame&&cwFrame.contentWindow&&cwFrame.contentWindow.__cwWorkersCount)||0;}catch(e){}
  const groups=SET_GROUPS.map(([g,items])=>{const vis=items.filter(([k])=>!q||setKeywords(k).includes(q));if(!vis.length)return '';
    return `<div class="st2-grp"><span class="st2-k">${escapeHtml(g)}</span>${vis.map(([k,l])=>{const off=setOffCount(k),sec=k==='security'&&typeof accInfo!=='undefined'&&accInfo&&accInfo.setup,bd=off||(k==='workers'?wn:0);
      const m=SET_META[k]||['info',''];
      return `<button type="button" class="st2-it${k===setTab?' on':''}" data-set-tab="${k}"${k===setTab?' aria-current="page"':''} title="${escapeAttr(l+' — '+m[1])}"><span class="st2-ic">${setIcon(m[0])}</span><span class="st2-lt"><span class="st2-lb">${escapeHtml(l)}</span><span class="st2-ds">${escapeHtml(m[1])}</span></span>${bd?`<span class="st2-bd${off?' warn':''}"${off?` title="${off} not at normal"`:''}>${bd}</span>`:sec?'<span class="st2-dot" title="Passwords on"></span>':''}<span class="st2-chev">${setIcon('chev')}</span></button>`;}).join('')}</div>`;}).join('');
  return `<div class="st2-who"><span class="st2-av">${escapeHtml(ini)}</span><div><b>${escapeHtml(mgr||'Manager')}</b><span>${escapeHtml(syncFarmName?'Manager · '+syncFarmName:'Not connected')}</span></div></div>
    ${groups||`<p class="st2-none">No setting matches “${escapeHtml(setSearch)}”.</p>`}`;
}
function renderSettingsPage(){
  if(SET_ALIAS[setTab])setTab=SET_ALIAS[setTab];
  if(!setPageInfo(setTab)||(SET_TASKS_PAGES.includes(setTab)&&!setTasksInPage()))setTab='profile';
  const p=setPageInfo(setTab),off=setOffCount(setTab);
  const search=cls=>`<label class="st2-search ${cls}"><span aria-hidden="true">⌕</span><input type="search" placeholder="Search settings" value="${escapeAttr(setSearch)}" data-set-search aria-label="Search settings"><kbd>/</kbd></label>`;
  return `<div class="st2${setListOpen?' st2-list':''}">
    <div class="st2-hdr"><b>Settings</b>${search('st2-search-top')}</div>
    <aside class="st2-nav" aria-label="Settings menu">${search('st2-search-m')}<div class="st2-navlist">${setNavHtml()}</div></aside>
    <section class="st2-main">
      <button type="button" class="st2-back" data-set-back aria-label="Back to Settings" title="Back to Settings">${setIcon('chev')}Settings</button>
      <div class="st2-top"><span class="st2-tic">${setIcon((SET_META[setTab]||['info'])[0],24)}</span><div class="st2-topt"><span class="st2-crumb">${escapeHtml(p.group)}</span>
      <h2 class="st2-title">${escapeHtml(p.label)}${off?`<span class="st2-nn">${off} not at normal</span>`:''}</h2>
      <p class="st2-sub">${escapeHtml(p.sub)}</p></div></div>
      ${setApplyBarHtml()}<div class="set-body st2-body set-${setTab}" id="setBody">${setPageBody(setTab)}</div>
    </section></div>`;
}
// The old drawer re-render calls (sync state, farm history, units…) refresh this page's tab instead
function renderSettingsTabBody(force){
  const b=document.getElementById('setBody');if(!b||activeTab!=='farmsettings')return;
  const ae=document.activeElement;
  if(!force&&ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
  b.innerHTML=setPageBody(setTab);afterSettingsRender();
}
function setShedScale(id,pct){
  const sh=farmData&&farmData.sheds.find(x=>String(x.id)===String(id));if(!sh)return;
  sh.scaleOverride=pct==null?null:Math.max(MIN_BIAS_FACTOR,Math.min(MAX_BIAS_FACTOR,Number(pct)/100));
  saveState();schedulePush();render();
  showToast(`Shed ${id}: scale correction ${pct==null?'back to farm-wide':Math.round(sh.scaleOverride*1000)/10+'%'} — forecast updated`);
}
document.addEventListener('change',e=>{
  const fc=e.target.closest&&e.target.closest('[data-set-frcage]');
  if(fc){const v=Number(fc.value);if(Number.isFinite(v)&&v>=25&&v<=60)sdSet('frCage',Math.round(v*2)/2);else renderSettingsTabBody(true);return;}
  const cd=e.target.closest&&e.target.closest('[data-set-cagedpk]');
  if(cd){const v=Number(cd.value);if(Number.isFinite(v)&&v>=5&&v<=30)sdSet('cageDpk',Math.round(v*100)/100);else renderSettingsTabBody(true);return;}
  const ug=e.target.closest&&e.target.closest('[data-set-useglobal]');
  if(ug){sdSetShed('scale',ug.dataset.setUseglobal,ug.checked?null:Math.round(currentBiasFactor()*1000)/10);return;}
  const sc=e.target.closest&&e.target.closest('[data-set-scale]');
  if(sc){const v=Number(sc.value);if(Number.isFinite(v)&&v>0)sdSetShed('scale',sc.dataset.setScale,Math.max(MIN_BIAS_FACTOR*100,Math.min(MAX_BIAS_FACTOR*100,v)));else renderSettingsTabBody(true);return;}
  const m=e.target.closest&&e.target.closest('[data-set-mortrate]');if(!m)return;
  const v=Number(m.value);if(!Number.isFinite(v)||v<0){renderSettingsTabBody(true);return;}
  sdSetShed('mort',m.dataset.setMortrate,Math.min(MAX_MORT_RATE_PCT,v));
});
function afterSettingsRender(){
  if(typeof pwTasksSlotSync==='function')requestAnimationFrame(pwTasksSlotSync);
  const v=document.getElementById('st2Ver');
  if(v&&!v.dataset.done&&'caches' in window)caches.keys().then(k=>{const n=k.find(x=>/^prodwise-v/.test(x));if(n){v.textContent='App version '+n.replace('prodwise-','');v.dataset.done='1';}}).catch(()=>{});
}
document.addEventListener('input',e=>{const t=e.target.closest&&e.target.closest('[data-set-search]');if(!t)return;setSearch=t.value;const l=document.querySelector('.st2-navlist');if(l)l.innerHTML=setNavHtml();});
document.addEventListener('keydown',e=>{
  if(activeTab!=='farmsettings')return;
  const t=e.target;
  if(e.key==='/'&&!/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)){const s=[...document.querySelectorAll('[data-set-search]')].find(x=>x.offsetParent);if(s){e.preventDefault();s.focus();}return;}
  if(e.key==='Enter'&&t.matches&&t.matches('[data-set-search]')){const first=document.querySelector('.st2-navlist [data-set-tab]');if(first)first.click();}
});
renderSettingsDrawerBody=function(){renderSettingsTabBody(false);};
toggleAdjCollapse=function(){const gm=/^g([1-4])$/.exec(activeTab);setPair=gm?Number(gm[1]):(predState.predGroup||setPair||1);adjModalOpen=false;adjDraft=null;goSettings('pairs');};
openSettingsDrawer=function(){goSettings(syncFarmName?null:'farm');};
function closeToolPages(){Object.keys(TOOL_PAGES).forEach(id=>{if(document.getElementById(id)?.classList.contains('open')){try{TOOL_PAGES[id].close();}catch(e){}}});}
document.addEventListener('DOMContentLoaded',()=>{
  setSidebarRail(false);   // the old collapse is replaced by the icon rail + panel
  buildPwRail();setPwPanel(pwPanel);
  const obs=new MutationObserver(muts=>{let changed=null;muts.forEach(m=>{if(m.target&&m.target.id&&TOOL_PAGES[m.target.id]&&m.target.classList.contains('open'))changed=m.target.id;});syncToolPages(changed);});
  // Each tool is a real section of the main area (after #app), shown in place of the page — not a window on top
  const app=document.getElementById('app');
  Object.keys(TOOL_PAGES).forEach(id=>{const m=document.getElementById(id);if(m){m.classList.add('tool-page');if(app&&app.parentElement)app.parentElement.insertBefore(m,app.nextSibling);obs.observe(m,{attributes:true,attributeFilter:['class']});}});
  const nav=document.getElementById('sidebarNav');if(nav)new MutationObserver(()=>syncToolPages(null)).observe(nav,{childList:true});
});
// Going anywhere else closes the tool page
document.addEventListener('click',e=>{
  if(e.target.closest('#sbRailBtn')){document.body.classList.add('sb-anim');setSidebarRail(!document.body.classList.contains('sb-rail'));clearTimeout(window.__sbAnimT);window.__sbAnimT=setTimeout(()=>document.body.classList.remove('sb-anim'),360);return;}
  if(!toolPageOpen)return;
  const nav=e.target.closest('[data-tab],#moreBtnMob,[data-batch-info],[data-alert-shed],[data-alert-feed],[data-alert-loads],[data-mgr-feed]:not([data-mgr-compare]),[data-goto-shedgroup]');
  if(nav&&!e.target.closest('.compare-modal'))closeToolPages();
},true);

// ── Settings wait for Apply ──
// Every change on the Settings page is a draft until Apply (Discard puts it back). Pickup entries
// and target pickup numbers still save as you type. The Predictions numbers have their own Save.
let setDraft=null;   // {std, frCage, npd:[days], scale:{shed:pct|null}, mort:{shed:pct}, notif:{key:bool}, unit}
function sdStd(){return setDraft&&setDraft.std!=null?setDraft.std:growthStd();}
function sdCageDpk(){return setDraft&&setDraft.cageDpk!=null?setDraft.cageDpk:cageDaysPerKg();}
function sdFrCage(){return setDraft&&setDraft.frCage!=null?setDraft.frCage:frCageTarget();}
function sdScaleNow(sh){return (sh.scaleOverride!=null&&Number(sh.scaleOverride)>0)?Math.round(Number(sh.scaleOverride)*1000)/10:null;}
function sdScale(sh){const k=String(sh.id);return setDraft&&setDraft.scale&&k in setDraft.scale?setDraft.scale[k]:sdScaleNow(sh);}
function sdMort(sh){const k=String(sh.id);return setDraft&&setDraft.mort&&k in setDraft.mort?setDraft.mort[k]:shedMortRate(sh);}
function sdNotif(k){return setDraft&&setDraft.notif&&k in setDraft.notif?setDraft.notif[k]:!!notifPrefs[k];}
function sdDays(k){const d=setDraft&&setDraft.days;if(d&&k in d)return d[k];return k==='feed'?feedWarnDays():starterAlertDays();}
function sdUnit(){return setDraft&&setDraft.unit?setDraft.unit:feedUnit();}
function sdTouch(){if(!setDraft)setDraft={scale:{},mort:{},notif:{}};return setDraft;}
// What's different from what's saved, as short lines for the bar
function sdChanges(){
  const d=setDraft;if(!d)return [];const out=[];
  if(d.std!=null&&d.std!==growthStd())out.push(d.std==='ross'?'Growth standard: Ross 308':'Growth standard: free range');
  if(d.frCage!=null&&d.frCage!==frCageTarget())out.push(`Free range 2.45 kg at day ${d.frCage}`);
  if(d.cageDpk!=null&&d.cageDpk!==cageDaysPerKg())out.push(`Cage2.45 at ${d.cageDpk} days per kg`);
  if(d.npd){const a=[...d.npd].sort().join(),b=[...(predState.noPickupDays||[])].sort().join();if(a!==b)out.push('No-pickup days');}
  if(farmData){
    Object.keys(d.scale||{}).forEach(id=>{const sh=farmData.sheds.find(s=>String(s.id)===id);if(sh&&d.scale[id]!==sdScaleNow(sh))out.push(`Shed ${id} scale ${d.scale[id]==null?'farm-wide':d.scale[id]+'%'}`);});
    Object.keys(d.mort||{}).forEach(id=>{const sh=farmData.sheds.find(s=>String(s.id)===id);if(sh&&Math.abs(d.mort[id]-shedMortRate(sh))>1e-9)out.push(`Shed ${id} daily morts ${d.mort[id].toFixed(2)}%`);});
  }
  Object.keys(d.notif||{}).forEach(k=>{if(d.notif[k]!==!!notifPrefs[k])out.push(`${k==='feedBalance'?'Feed balance':k==='emptyShed'?'Empty shed':'Shed performance'} alerts ${d.notif[k]?'on':'off'}`);});
  if(d.unit&&d.unit!==feedUnit())out.push(`Feed in ${d.unit==='t'?'tonnes':'kg'}`);
  if(d.plumoOff!=null&&d.plumoOff!==!!predState.plumoOff)out.push(`Plumo and the morning report ${d.plumoOff?'off':'on'}`);
  if(d.fuel&&typeof skovCleanFuel==='function'){const f=skovCleanFuel(d.fuel);if(JSON.stringify(f)!==JSON.stringify(predState.heatFuel||null))out.push(f?`Heater fuel ${f.rate} ${f.unit}/h at $${f.price}`:'Heater fuel cost off');}
  Object.keys(d.fs||{}).forEach(k=>{const i=fsItem(k);if(i&&!fsSame(i,d.fs[k],i.get()))out.push(`${i.label}: ${fsDraftFmt(i,d.fs[k])}`);});
  if(d.aisec&&typeof aiSecChanges==='function')out.push(...aiSecChanges());
  if(d.days&&'feed' in d.days&&d.days.feed!==feedWarnDays())out.push(`Feed alerts ${d.days.feed} day${d.days.feed===1?'':'s'} ahead`);
  if(d.days&&'starter' in d.days&&d.days.starter!==starterAlertDays())out.push(`Starter silo alerts ${d.days.starter} day${d.days.starter===1?'':'s'} before clean-out`);
  return out;
}
function setApplyBarHtml(){
  const ch=sdChanges();if(!ch.length)return '<div class="set-apply" id="setApply" hidden></div>';
  return `<div class="set-apply" id="setApply" role="region" aria-label="Unapplied changes"><div class="set-apply-txt"><b>${ch.length} change${ch.length===1?'':'s'} not applied</b><span>${escapeHtml(ch.join(' · '))}</span></div><button type="button" class="set-btn" data-set-discard>Discard</button><button type="button" class="set-btn primary" data-set-apply>Apply</button></div>`;
}
function sdRefresh(){renderSettingsTabBody(true);const bar=document.getElementById('setApply');if(bar)bar.outerHTML=setApplyBarHtml();}
function sdSet(k,v){sdTouch()[k]=v;sdRefresh();}
function sdSetShed(kind,id,v){sdTouch()[kind][String(id)]=v;sdRefresh();}
function sdApply(){
  const d=setDraft;if(!d)return;const chList=sdChanges(),n=chList.length;
  if(d.std!=null)predState.growthStd=d.std;
  if(d.frCage!=null)predState.frCage=d.frCage;
  if(d.cageDpk!=null)predState.cageDaysPerKg=d.cageDpk;
  if(d.npd)predState.noPickupDays=[...d.npd].sort((a,b)=>a-b);
  if(farmData){
    Object.keys(d.scale||{}).forEach(id=>{const sh=farmData.sheds.find(s=>String(s.id)===id);if(sh)sh.scaleOverride=d.scale[id]==null?null:Math.max(MIN_BIAS_FACTOR,Math.min(MAX_BIAS_FACTOR,Number(d.scale[id])/100));});
    Object.keys(d.mort||{}).forEach(id=>setShedMortRate(Number(id),d.mort[id]));
  }
  Object.keys(d.notif||{}).forEach(k=>setNotifPref(k,d.notif[k]));
  if(d.days&&'feed' in d.days)predState.feedWarnDays=d.days.feed;
  if(d.days&&'starter' in d.days)predState.starterAlertDays=d.days.starter;
  const unitChanged=d.unit&&d.unit!==feedUnit();if(unitChanged)setFeedUnit(d.unit);
  if(d.plumoOff!=null)predState.plumoOff=!!d.plumoOff;
  if(d.fuel&&typeof skovCleanFuel==='function')predState.heatFuel=skovCleanFuel(d.fuel);
  if(d.aisec&&typeof aiSecApply==='function')aiSecApply();
  let fsN=0;Object.keys(d.fs||{}).forEach(k=>{const i=fsItem(k);if(i&&!fsSame(i,d.fs[k],i.get())){i.set(d.fs[k]);fsN++;}});
  if(fsN){autoPlanCache=new Map();farmRangeCache=null;}
  if(n)pwActivity('settings',chList.join(' · '));
  setDraft=null;gompertzCache=new Map();
  savePredState();saveState();schedulePush();render();if(unitChanged)refreshLoadsViews();if(typeof plumoApplyState==='function')plumoApplyState();
  showToast(n?`Saved ✓ ${n} change${n===1?'':'s'} applied — forecast updated.`:'Nothing to apply.');
}
function sdDiscard(){setDraft=null;render();showToast('Changes discarded.');}
// Leaving Settings with changes not applied: ask first
function sdLeaving(){
  if(!sdChanges().length){setDraft=null;return true;}
  if(confirm('You have settings changes that aren\'t applied yet.\n\nOK = discard them and leave. Cancel = stay and Apply.')){setDraft=null;return true;}
  return false;
}
// Runs before the app's own click handlers (capture), so Settings controls go to the draft
document.addEventListener('click',e=>{
  if(activeTab!=='farmsettings')return;
  const t=e.target;
  if(t.closest('[data-set-apply]')){e.stopPropagation();sdApply();return;}
  if(t.closest('[data-set-discard]')){e.stopPropagation();sdDiscard();return;}
  const inBody=t.closest('#setBody');
  if(inBody){
    const npd=t.closest('[data-npd]');
    if(npd){e.stopPropagation();const x=Number(npd.dataset.npd);const cur=(setDraft&&setDraft.npd)||[...(predState.noPickupDays||[])];sdSet('npd',cur.includes(x)?cur.filter(y=>y!==x):[...cur,x]);return;}
    const u=t.closest('[data-feed-unit]');
    if(u){e.stopPropagation();sdSet('unit',u.dataset.feedUnit);return;}
    if(t.closest('[data-set-plumo]')){e.stopPropagation();sdSet('plumoOff',!sdPlumoOff());return;}
    return;
  }
  // anything that leaves the Settings page
  const nav=t.closest('[data-tab],[data-pw-panel],[data-pwb-newbatch],[data-pwm]:not([data-pwm="theme"]),.mob-nav-btn,.sb-link,.more-row,[data-goto-shedgroup],#sbFarm,.pwr-logo,[data-pw-goset]');
  if(nav&&sdChanges().length&&!nav.closest('.set-tabs')){
    // the Settings button, and the open menu's own button (it only closes the menu), don't leave
    if(nav.matches('[data-pwm="settings"]')||(nav.matches('[data-pw-panel]')&&nav.dataset.pwPanel===pwPanel))return;
    if(!sdLeaving()){e.stopPropagation();e.preventDefault();}
  }else if(nav)setDraft=null;
},true);
document.addEventListener('change',e=>{
  if(activeTab!=='farmsettings'||!e.target.closest||!e.target.closest('#setBody'))return;
  const id=e.target.id;
  if(id==='notifShedPerf'||id==='notifFeedBalance'){e.stopPropagation();sdTouch().notif[id==='notifShedPerf'?'shedPerformance':'feedBalance']=e.target.checked;sdRefresh();}
  if(id==='notifFeedDays'||id==='notifStarterDays'){e.stopPropagation();const max=id==='notifFeedDays'?14:21,v=Math.round(Number(e.target.value));const dd=sdTouch();dd.days=dd.days||{};
    const k=id==='notifFeedDays'?'feed':'starter';dd.days[k]=Number.isFinite(v)?Math.max(1,Math.min(max,v)):sdDays(k);sdRefresh();}
},true);
window.addEventListener('beforeunload',e=>{if(activeTab==='farmsettings'&&sdChanges().length){e.preventDefault();e.returnValue='';}});

// ── Account menu (2026-10-18): the avatar at the bottom of the rail opens a short menu, like Claude's —
// Profile, Settings, Theme (one theme for Production and Tasks), Batch, then Switch farm.
function pwMenuHtml(){
  const mgr=(typeof fpManagerNow==='function'&&fpManagerNow())||'';
  const name=String(displayFarmName()||'').trim()||'This device';
  const ini=(name.split(/\s+/).map(w=>w[0]).join('').slice(0,2)||'F').toUpperCase();
  const dark=document.body.classList.contains('theme-dark');
  const off=typeof farmSettingsNotNormal==='function'&&farmData?farmSettingsNotNormal().length:0;
  return `<div class="pwm-head"><span class="pwm-av">${escapeHtml(ini)}</span><div><b>${escapeHtml(name)}</b><span>${escapeHtml(syncFarmName?(mgr?mgr+' · ':'')+syncFarmName:'Not connected')}</span></div></div>
    <button type="button" role="menuitem" data-pwm="profile">Profile</button>
    <button type="button" role="menuitem" data-pwm="settings">Settings${off?`<span class="pwm-bd" title="${off} not at normal">${off}</span>`:''}</button>
    <div class="pwm-theme" data-pwm="theme"><span>Theme</span><span class="pwm-seg" role="group" aria-label="Theme"><button type="button" data-pwm-th="light" aria-pressed="${!dark}" class="${dark?'':'on'}">Light</button><button type="button" data-pwm-th="dark" aria-pressed="${dark}" class="${dark?'on':''}">Dark</button></span></div>
    <button type="button" role="menuitem" data-pwm="batch">Batch list</button>
    ${document.body.classList.contains('pw-onerail')?'<button type="button" role="menuitem" data-pwm="tasksettings">Tasks settings</button>':''}
    <hr>
    <button type="button" role="menuitem" data-pwm="switch">${syncFarmName?'Switch farm':'Connect farm'}</button>`;
}
function pwMenuToggle(force){
  let m=document.getElementById('pwMenu');
  const open=force!=null?force:!(m&&!m.hidden);
  if(!m){m=document.createElement('div');m.id='pwMenu';m.className='pwm';m.setAttribute('role','menu');m.hidden=true;document.body.appendChild(m);}
  if(open)m.innerHTML=pwMenuHtml();
  m.hidden=!open;
  // like Claude: the menu opens just above the account button, lined up with the rail's edge
  const ab=document.querySelector('[data-pwr-farm]');
  if(open&&ab){const r=ab.getBoundingClientRect();m.style.left=Math.max(8,r.left)+'px';m.style.bottom=Math.max(8,window.innerHeight-r.top+6)+'px';}
  const b=document.querySelector('[data-pwr-farm]');if(b)b.setAttribute('aria-expanded',String(open));
  if(open){const f=m.querySelector('[data-pwm]');if(f&&f.focus)f.focus({preventScroll:true});}
}
// a click inside the Tasks frame never reaches this page, but it takes focus away — close the menu then
window.addEventListener('blur',()=>{const m=document.getElementById('pwMenu');if(m&&!m.hidden&&document.activeElement&&document.activeElement.id==='cwFrame')pwMenuToggle(false);});
document.addEventListener('click',e=>{
  const m=document.getElementById('pwMenu');if(!m||m.hidden)return;
  const th=e.target.closest('[data-pwm-th]');
  if(th){setTheme(th.dataset.pwmTh);m.innerHTML=pwMenuHtml();syncPwRail();return;}
  const it=e.target.closest('[data-pwm]');
  if(it&&it.dataset.pwm!=='theme'){
    pwMenuToggle(false);const k=it.dataset.pwm;
    if(k==='tasksettings'){pwTasksGo('settings');return;}
    if(typeof openProductionSection==='function')openProductionSection();
    if(k==='profile')goAccount('profile');
    else if(k==='settings')goSettings(setTab&&setTab!=='profile'&&setTab!=='security'?setTab:'feed');
    else if(k==='batch')goSettings('batches');
    else if(k==='switch'){openSyncModal();if(syncFarmName)showConnectForm('Enter the farm name to switch to.');}
    return;}
  if(!e.target.closest('#pwMenu')&&!e.target.closest('[data-pwr-farm]'))pwMenuToggle(false);
});
document.addEventListener('keydown',e=>{const m=document.getElementById('pwMenu');if(e.key==='Escape'&&m&&!m.hidden){pwMenuToggle(false);const b=document.querySelector('[data-pwr-farm]');if(b)b.focus();}});
// The menu closes when something in it is picked, on a click anywhere else, or on Esc. Rows that only expand a
// list and the menu's own empty space keep it open. (capture: some parts of a page stop their clicks)
document.addEventListener('click',e=>{
  if(pwPanel==='none'||!e.target.closest||e.target.closest('#pwRail [data-pw-panel]'))return;
  if(e.target.closest('#sidebar')){
    const it=e.target.closest('#sidebar button,#sidebar a[href],#sidebar [role="button"]');
    if(!it||it.matches('[data-sb-pred]'))return;
  }
  setTimeout(()=>setPwPanel('none'),0);
},true);
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||pwPanel==='none')return;
  e.stopImmediatePropagation();const b=pwPanelBtn(pwPanel);setPwPanel('none');if(b)b.focus();
},true);
window.addEventListener('blur',()=>{if(pwPanel!=='none'&&document.activeElement&&document.activeElement.tagName==='IFRAME')setPwPanel('none');});

// ── Batches & history: every batch of this farm as a list, 5 a page (2026-10-19) ──
let setBatchList=null,setBatchListFarm='',setBatchListPage=0,setBatchListErr='',setBatchListBusy=false;
async function loadSetBatchList(force){
  if(!syncFarmName||setBatchListBusy)return;
  if(!force&&setBatchList&&setBatchListFarm===syncFarmName)return;
  setBatchListBusy=true;setBatchListErr='';
  try{
    const res=await fetch(buildListingUrl(syncFarmName));
    if(!res.ok)throw new Error('The server said '+res.status+'.');
    const j=await res.json();const out=[];
    for(const f of (j&&Array.isArray(j.files)?j.files:[])){const info=parseBatchFileInfo(syncFarmName,f.name);if(info)out.push({...info,size:f.size});}
    // newest first; the original (unnumbered) file last
    out.sort((a,b)=>a.isLegacy!==b.isLegacy?(a.isLegacy?1:-1):compareBatchKeys(a.batchKey,b.batchKey));
    setBatchList=out;setBatchListFarm=syncFarmName;setBatchListPage=0;
  }catch(e){setBatchListErr=navigator.onLine?'Could not load the batches. Check your connection and try again.':'You are offline — the list loads when you are back online.';}
  setBatchListBusy=false;
  const el=document.getElementById('stBatchList');if(el)el.outerHTML=setBatchListHtml();
}
function setBatchListHtml(){
  const head=`<div class="st2-sec" id="stBatchList"><span class="st2-seck">Batches${setBatchList&&setBatchListFarm===syncFarmName?` · ${setBatchList.length}`:''}</span>`;
  if(!syncFarmName)return head+`<div class="st2-box"><div class="st2-row"><div class="st2-rt"><b>Not connected</b><span>Connect to a farm to see its batches.</span></div><div class="st2-ctl"><button type="button" class="set-btn" data-pf-switch>Connect farm</button></div></div></div></div>`;
  if(!setBatchList||setBatchListFarm!==syncFarmName){
    if(!setBatchListBusy&&!setBatchListErr)setTimeout(()=>loadSetBatchList(false),0);
    return head+`<div class="st2-box"><div class="st2-row"><div class="st2-rt"><b>${setBatchListErr?'Batches not loaded':'Loading batches…'}</b><span>${escapeHtml(setBatchListErr||'From the cloud for '+syncFarmName)}</span></div>${setBatchListErr?'<div class="st2-ctl"><button type="button" class="set-btn" data-bl-reload>Try again</button></div>':''}</div></div></div>`;
  }
  const all=setBatchList,per=BATCHES_PER_PAGE,pages=Math.max(1,Math.ceil(all.length/per));
  setBatchListPage=Math.max(0,Math.min(pages-1,setBatchListPage));
  if(!all.length)return head+`<div class="st2-box"><div class="st2-row"><div class="st2-rt"><b>No batches yet</b><span>Batches appear here once they are saved to the cloud.</span></div></div></div></div>`;
  const cur=currentBatchKey();
  const isOpenB=p=>p.batchKey===cur||(p.isLegacy&&!cur);
  all.sort((a,b)=>(isOpenB(b)?1:0)-(isOpenB(a)?1:0));
  const rows=all.slice(setBatchListPage*per,setBatchListPage*per+per).map(p=>{
    const isCur=p.batchKey===cur||(p.isLegacy&&!cur);
    const meta=[p.isLegacy?'Original file':'',typeof fmtBytes==='function'?fmtBytes(p.size):''].filter(Boolean).join(' · ');
    return `<div class="st2-row${isCur?' st2-bl-cur':''}"><div class="st2-rt"><b>${escapeHtml(p.label)}${isCur?' <span class="st2-chip ok st2-active">Active</span>':''}</b><span>${escapeHtml(meta||'Saved in the cloud')}</span></div><div class="st2-ctl">${isCur?'':`<button type="button" class="set-btn" data-bl-open="${escapeAttr(p.batchKey)}" title="Saves your current work first, then opens this batch">Open</button>`}</div></div>`;}).join('');
  const nums=[];for(let i=0;i<pages;i++)nums.push(`<button type="button" class="st2-pg${i===setBatchListPage?' on':''}" data-bl-page="${i}"${i===setBatchListPage?' aria-current="page"':''} aria-label="Page ${i+1}">${i+1}</button>`);
  const pager=pages>1?`<nav class="st2-pager" aria-label="Batch pages"><button type="button" class="st2-pg" data-bl-page="${setBatchListPage-1}" ${setBatchListPage===0?'disabled':''} aria-label="Previous page">‹</button>${nums.join('')}<button type="button" class="st2-pg" data-bl-page="${setBatchListPage+1}" ${setBatchListPage>=pages-1?'disabled':''} aria-label="Next page">›</button></nav>`:'';
  return head+`<div class="st2-box">${rows}</div>${pager}<p class="st2-muted">Opening a batch saves your current work first. <button type="button" class="set-link" data-bl-reload>Refresh the list</button></p></div>`;
}
document.addEventListener('click',e=>{
  const pg=e.target.closest('[data-bl-page]');if(pg&&!pg.disabled){setBatchListPage=Number(pg.dataset.blPage)||0;const el=document.getElementById('stBatchList');if(el)el.outerHTML=setBatchListHtml();return;}
  const op=e.target.closest('[data-bl-open]');if(op){openPastBatch(op.dataset.blOpen);return;}
  if(e.target.closest('[data-bl-reload]')){setBatchListErr='';loadSetBatchList(true);const el=document.getElementById('stBatchList');if(el)el.outerHTML=setBatchListHtml();}
});

// Text size (2026-10-19): one setting for Production and Tasks (Settings › Display), saved on this device
const PW_TEXT_KEY='prodwise_text_size_v1';
function pwApplyTextSize(v){if(!/^(small|medium|large)$/.test(v||''))v='medium';['small','large'].forEach(k=>document.body.classList.toggle('pw-text-'+k,v===k));}
document.addEventListener('DOMContentLoaded',()=>{try{pwApplyTextSize(localStorage.getItem(PW_TEXT_KEY));}catch(e){}});
window.addEventListener('storage',e=>{if(e.key===PW_TEXT_KEY)pwApplyTextSize(e.newValue);});
// One backup with Tasks (2026-10-19): Tasks' Backup & reports page asks for Production's half and restores it here
function pwBackupPayload(){if(!farmData)return null;const p=buildCloudPayload();p.exportedAt=new Date().toISOString();p.exportedBy='ProdWise.VM';return p;}
async function pwRestorePayload(payload,name){
  if(!payload||typeof payload!=='object'||!payload.farmData||!Array.isArray(payload.farmData.sheds))return false;
  if(payload.app&&payload.app!==SYNC_APP_TAG)return false;
  try{await historyAutoSnapshot('auto-import','Before restoring '+(name||'a backup'));}catch(e){}
  if(!applyCloudPayload(payload,{isFirstPull:true}))return false;
  saveState();saveSiloData();saveFarmLoads();savePredState();saveShedViews();schedulePush();render();
  return true;
}
// Production's own changes for History (settings applied here), kept on this device per farm
function pwActivityKey(){return 'pw-activity-'+(syncFarmName?sanitizeUserFarmName(syncFarmName):'local');}
function pwActivityList(){try{const v=JSON.parse(localStorage.getItem(pwActivityKey())||'[]');return Array.isArray(v)?v:[];}catch(e){return [];}}
function pwActivity(kind,text){if(!text)return;try{const l=pwActivityList();l.unshift({ts:Date.now(),kind,text});localStorage.setItem(pwActivityKey(),JSON.stringify(l.slice(0,300)));}catch(e){}}


// ── Morning briefing facts (2026-10-25, mockup LMSt4FmdcpzDnTEmqcjB4W). The Home card was removed the same day —
// the facts now feed the AI morning greeting and ✨ Ask (js/ask.js). Originally: a few lines on Home that put the day together —
// Today · Watch · Feed · Changeover & prep. Fixed rules on numbers both apps already work out: no AI, no cost,
// works offline. Tasks, shed prep and weather come from the Tasks app (window.__cwBrief in the Tasks frame).
// Dots: r act today · a keep an eye on · b just so you know · g fine. Tap a line to open its page.
let mgrBriefFold=false;try{mgrBriefFold=localStorage.getItem('pw-brief-fold')==='1';}catch(e){}
let mgrBriefAsked=false;
// Closed shed whose prep Tasks signed off (Mark ready): show it as ready for chicks, not just closed (2026-10-29)
function pwPrepReady(id){const cw=mgrBriefCw();return !!(cw&&Array.isArray(cw.prepReady)&&cw.prepReady.includes(String(id)));}
function csChipHtml(id){return pwPrepReady(id)?'<span class="cs-chip rdy" title="Shed prep signed off in Tasks">✓ Ready for chicks</span>':'<span class="cs-chip">Closed</span>';}
function mgrBriefCw(){try{const w=cwFrame&&cwFrame.contentWindow;return w&&typeof w.__cwBrief==='function'?w.__cwBrief():null;}catch(e){return null;}}
// today's free-range call from Tasks, while there are birds old enough to range (day 21+) — js/ask.js shows it too
function mgrRangeCall(cw){
  cw=cw===undefined?mgrBriefCw():cw;const r=cw&&cw.wx&&cw.wx.range;if(!r)return null;const today=mgrToday();
  return mgrPlaced().some(s=>!s.closed&&!(s.cleanoutDate&&dateOnly(s.cleanoutDate)<today)&&ageInDays(s,today)>=21)?r:null;
}
function mgrBriefData(){
  const today=mgrToday(),days=mgrWeekDays(),cw=mgrBriefCw();
  if(!cw&&!mgrBriefAsked&&syncFarmName&&typeof pwEnsureTasksFrame==='function'){mgrBriefAsked=true;pwEnsureTasksFrame(()=>mgrBriefRefresh());}
  // job: something the manager can do today (feed, tasks, records, prep) — only these go on Plumo's Today's plan;
  // growth, mortality % and weather are watch items: shown, never a job (2026-10-29)
  const L=(tone,html,act,job)=>({tone,html,act:act||'',job:!!job});
  const G={today:[],watch:[],feed:[],co:[]};
  // Feed off before the catch (js/feedoff.js): first thing today, a heads-up the day before
  if(typeof foToday==='function'){const fo=foToday(),ft=foTomorrow();
    if(fo&&!fo.done)G.today.push(L('r',`<b>Feed off today · ${escapeHtml(foLabel(fo.sheds))}</b> · catch tonight, kill sheet ${escapeHtml(foDay(fo.kill))}`,'',true));
    else if(fo&&fo.done)G.today.push(L('g',`Feed off · ${escapeHtml(foLabel(fo.sheds))} · done`));
    if(ft&&!ft.done)G.today.push(L('a',`<b>Feed off tomorrow morning · ${escapeHtml(foLabel(ft.sheds))}</b> · kill sheet ${escapeHtml(foDay(ft.kill))}`,'',true));}
  // Free range (2026-11-02): Tasks' weather decides the pop doors — no ranging in drizzle or rain, a storm, or 27°+;
  // with today's hours it gives the window. Only while birds are old enough to range (day 21+).
  {const r=mgrRangeCall(cw);if(r){const t=escapeHtml(r.text).replace(/^([^·—]+)/,'<b>$1</b>');
    G.today.push(L(r.call==='yes'?'g':r.call==='part'?'a':'r',t,'',r.call!=='yes'));}}
  // Today
  const d0=days[0];
  const pkB=p=>`${p.birds?` · about ${p.birds.toLocaleString('en-US')} birds`:''}${p.planned?' (planned)':''}`;
  d0.pick.forEach(p=>G.today.push(L('g',`<b>Shed ${p.shed} picked up last night</b>${p.final?' · final pickup, shed is empty':''}${pkB(p)}`,'data-mgr-pickups')));
  days[1].pick.forEach(p=>G.today.push(L('a',`<b>Pickup tonight · Shed ${p.shed}</b>${p.final?' · last birds go':''}${pkB(p)}`,'data-mgr-pickups')));
  if(d0.loads.length){const kg=d0.loads.reduce((n,l)=>n+(l.actualKg!=null?Number(l.actualKg)||0:Number(l.plannedKg)||0),0);
    G.today.push(L('b',`<b>Feed ${d0.loads.length>1?d0.loads.length+' loads':'load'}</b> arriving today · ${mgrT(kg)}`,'data-mgr-loads'));}
  if(cw){
    const od=Array.isArray(cw.weighs)?cw.overdue.filter(n=>!/^\s*Weight Shed \S+ - \(Day \d+\)\s*$/.test(n)):cw.overdue;   // weigh-ins have their own line below
    if(od.length)G.today.push(L('r',`<b>${od.length} task${od.length===1?'':'s'} overdue</b> · ${escapeHtml(od.slice(0,2).join(', '))}${od.length>2?' …':''}`,'data-brief-cw="overdue"',true));
    if(cw.today)G.today.push(L(cw.done===cw.today?'g':'b',`${cw.today} task${cw.today===1?'':'s'} today · ${cw.done===cw.today?'all done':cw.done+' done'}`,'data-brief-cw="today"'));
  }
  // Weigh-ins (2026-11-01): Tasks' weigh-in jobs due today or overdue, not ticked. Before Tasks has loaded, a shed on
  // a whole week of age (day 7, 14, 21 …) counts as due today, the same weeks Tasks plans.
  {const T=iso(today),fmtD=k=>fmtShortNoYear(new Date(k+'T00:00:00'));
    let due=[],late=[];
    if(cw&&Array.isArray(cw.weighs)){due=cw.weighs.filter(w=>w.date===T);late=cw.weighs.filter(w=>w.date<T);}
    else mgrPlaced().forEach(s=>{if(s.closed)return;const c=s.cleanoutDate?dateOnly(s.cleanoutDate):null;if(c&&c<today)return;const a=ageInDays(s,today);if(a>0&&a%7===0)due.push({shed:String(s.id),day:a,date:T});});
    const sheds=a=>[...new Set(a.map(w=>w.shed))].sort((x,y)=>Number(x)-Number(y));
    if(late.length){const old=late.slice().sort((x,y)=>x.date<y.date?-1:1)[0];
      G.today.push(L('r',`<b>Weigh-in overdue · Shed${sheds(late).length===1?'':'s'} ${sheds(late).join(', ')}</b> · ${late.length===1?`day ${old.day}, due ${escapeHtml(fmtD(old.date))}`:`${late.length} weigh-ins, oldest due ${escapeHtml(fmtD(old.date))}`}`,'data-brief-cw="overdue"',true));}
    if(due.length){const ds=[...new Set(due.map(w=>w.day).filter(Boolean))];
      G.today.push(L('a',`<b>Weigh Shed${sheds(due).length===1?'':'s'} ${sheds(due).join(', ')} today</b>${ds.length===1?` · day ${ds[0]}`:''}`,'data-brief-cw="today"',true));}}
  // Records the manager has to keep up
  const lateM=mgrPlaced().filter(s=>{if(s.closed)return false;const c=s.cleanoutDate?dateOnly(s.cleanoutDate):null;if(c&&c<today)return false;if(dateOnly(s.placementDate)>today)return false;const u=s.mortalityUpdatedAt?dateOnly(s.mortalityUpdatedAt):null;return !u||mgrDays(u,today)>=2;});
  if(lateM.length){const dd=lateM.map(s=>s.mortalityUpdatedAt?mgrDays(dateOnly(s.mortalityUpdatedAt),today):null),mx=dd.some(x=>x==null)?null:Math.max(...dd);
    G.today.push(L(mx==null||mx>=3?'r':'a',`<b>Mortality not entered</b> · Shed${lateM.length===1?'':'s'} ${lateM.map(s=>s.id).join(', ')}${mx!=null?' · last '+mx+' days ago':''}`,'data-mgr-mort',true));}
  const est=mgrPlaced().reduce((n,s)=>n+(s.pickups||[]).filter(p=>p.date&&dateOnly(p.date)<today&&p.weightEstimated).length,0);
  if(est)G.today.push(L('a',`<b>${est} kill sheet${est===1?'':'s'}</b> still to enter · pickup weights are estimates`,'data-mgr-pickups',true));
  // Watch: growth, mortality, weather
  const live=mgrPlaced().filter(s=>!s.closed&&!(s.cleanoutDate&&dateOnly(s.cleanoutDate)<today));
  live.forEach(s=>{const age=ageInDays(s,today);if(age<=0)return;let f=null;try{f=typeof currentShedWeightEstimate==='function'?currentShedWeightEstimate(s,today):null;}catch(e){}
    if(!f||f.kg==null)return;const dv=daysVsTarget(age,f.kg);if(dv==null)return;
    if(daysBehindSeverity(dv)==='bad')G.watch.push(L('a',`<b>Shed ${s.id}</b> is ${(-dv).toFixed(1)} days behind target weight`,`data-brief-pair="${Math.ceil(s.id/2)}:${s.id}"`));});
  const placed=mgrPlaced().reduce((n,s)=>n+(Number(s.initialPopulation)||0),0),mortAll=mgrPlaced().reduce((n,s)=>n+Math.max(0,Number(s.mortality)||0),0);
  const avg=placed?mortAll/placed*100:0;
  live.forEach(s=>{const pop=Number(s.initialPopulation)||0;if(!pop)return;const pc=Math.max(0,Number(s.mortality)||0)/pop*100;
    if(avg>0&&pc>avg*1.4&&pc-avg>=0.3)G.watch.push(L('a',`<b>Shed ${s.id}</b> mortality ${pc.toFixed(1)}% — above the farm average (${avg.toFixed(1)}%)`,'data-mgr-mort'));});
  if(cw&&cw.wx){const w=cw.wx,hot=w.max!=null&&w.max>=(w.f?90:32);
    w.alerts.forEach(a=>G.watch.push(L('a',`<b>${escapeHtml(a)}</b> today · ${escapeHtml(w.maxT)} / ${escapeHtml(w.minT)}${/heat/i.test(a)?' — check ventilation and water':''}`)));
    if(hot&&!w.alerts.some(a=>/heat/i.test(a)))G.watch.push(L('a',`<b>Hot day</b> · ${escapeHtml(w.maxT)} — check ventilation and water`));}
  // Feed
  let silos=[];try{silos=mgrSiloOutlook();}catch(e){}
  if(typeof pairAllClosed==='function')silos=silos.filter(x=>!pairAllClosed(x.g));
  silos.filter(x=>x.dep&&x.days<=feedWarnDays()&&!x.covered).forEach(x=>{const when=`${x.days<=1?mgrWhen(x.dep).toLowerCase():mgrWhen(x.dep)}${x.days>1?' (in '+x.days+' days)':''}`;
    if(!x.feeding.length)G.feed.push(L('b',`<b>${escapeHtml(pairLabel(x.g))}</b> silos run down ${when} · birds out for clean-out, no load needed`,`data-tab="g${x.g}"`));
    else if(x.booked)G.feed.push(L('r',`<b>${escapeHtml(pairLabel(x.g))}</b> silos run empty ${x.empty?mgrWhen(x.empty).toLowerCase():when} · the ${fmtShortNoYear(x.booked)} load comes after that — bring it forward`,'data-mgr-loads',true));
    else G.feed.push(L(x.days<=3?'r':'a',`<b>${escapeHtml(pairLabel(x.g))}</b> silos run low ${when} · book a load for ${escapeHtml(mgrFeedingLabel(x))}${x.feeding.length<shedsForGroup(x.g).filter(s=>s.placementDate&&!s.closed).length?' (the other shed cleans out first)':''}`,`data-tab="g${x.g}"`,true));});
  silos.filter(x=>!x.reading||x.readAge>=(typeof FEED_READING_STALE_DAYS!=='undefined'?FEED_READING_STALE_DAYS:3)).forEach(x=>G.feed.push(L('a',`<b>Read the silos · ${escapeHtml(pairLabel(x.g))}</b> · ${x.reading?'last reading '+x.readAge+' days ago':'no reading this batch'}`,'data-mgr-silo',true)));
  let sum=null;try{sum=farmLoadsSummary();}catch(e){}
  if(sum&&sum.needsActual>0)G.feed.push(L('a',`<b>${sum.needsActual} load${sum.needsActual===1?'':'s'}</b> still need${sum.needsActual===1?'s':''} the docket weight`,'data-mgr-loads',true));
  if(!G.feed.length&&silos.length){const nx=silos.filter(x=>x.dep).sort((a,b)=>a.dep-b.dep)[0];
    G.feed.push(L('g',nx?`Every silo covered to ${fmtShortNoYear(nx.dep)}`:'Every silo covered for the next 60 days','data-mgr-loads'));}
  // Changeover & prep
  mgrPlaced().forEach(s=>{if(s.closed||!s.cleanoutDate)return;const n=mgrDays(today,dateOnly(s.cleanoutDate));
    if(n===0||n===1)G.co.push(L('b',n===0?`<b>Shed ${s.id}</b> emptied last night · clean-out today`:`<b>Shed ${s.id}</b> cleans out tomorrow · last birds go tonight`,`data-brief-pair="${Math.ceil(s.id/2)}:${s.id}"`));});
  try{const rl=typeof pwRunningList==='function'?pwRunningList():[];if(rl.length>1){const nu=rl[rl.length-1];
    (nu.rows||[]).forEach(r=>{if(!r.place)return;const n=mgrDays(today,dateOnly(r.place));if(n>=0&&n<=3)G.co.push(L('b',`<b>Shed ${r.id}</b> chicks arrive ${n===0?'today':n===1?'tomorrow':fmtShortNoYear(r.place)} (${escapeHtml(nu.key)})`));});}}catch(e){}
  // Shed prep not marked ready a day after the chicks went in (2026-10-29)
  (cw&&cw.prepLate||[]).forEach(x=>{const dd=mgrDays(dateOnly(new Date(x.placed+'T00:00:00')),today);
    G.co.push(L('r',`<b>Shed ${escapeHtml(x.shed)} prep not marked ready</b> · chicks${x.batch?' for '+escapeHtml(String(x.batch)):''} in since ${fmtShortNoYear(new Date(x.placed+'T00:00:00'))}${dd>0?' ('+dd+' day'+(dd===1?'':'s')+')':''} · ${x.left} job${x.left===1?'':'s'} still open — finish them or mark it ready`,'data-brief-cw="prep"',true));});
  // Next batch's Starter (2026-10-29): starter silo must be empty for it, and the Starter must be on order
  try{const nb=(typeof pwRunOthers!=='undefined'&&Array.isArray(pwRunOthers)?pwRunOthers:[]).find(o=>o&&o.newest&&String(o.key).toLowerCase()!==String(currentBatchKey()||'').toLowerCase());
    [1,2,3,4].forEach(g=>{if(typeof starterSiloStatus!=='function')return;const st=starterSiloStatus(g);if(!st)return;const P=pairLabel(g),co=fmtShortNoYear(st.co);
      const sn=st.silo?siloNumber(g,st.silo):null;
      const due=st.inWin&&starterAlertDue(st);
      if(due&&st.state==='pick')G.co.push(L('a',`<b>${P}</b> · choose the starter silo for the next batch (clean-out ${co})`,`data-tab="g${g}"`,true));
      else if(due&&st.state==='action')G.co.push(L(st.late?'r':'a',`<b>${P}</b> · starter silo ${sn} still holds ${(st.kg/1000).toFixed(1)} t — ${st.late?'open it now':'open it by '+fmtShortNoYear(st.openBy)} so it is empty by clean-out (${co})`,`data-tab="g${g}"`,true));
      (due?st.wrong||[]:[]).forEach(l=>G.co.push(L('a',`<b>${P}</b> · move the ${fmtShortNoYear(l.date)} ${escapeHtml(feedTypeLabel(l.feedType))} load out of starter silo ${sn} — keep it for the next batch`,`data-tab="g${g}"`,true)));
      if(nb&&st.daysToCo<=21&&!(nb.starter||[]).some(l=>Number(l.splitKg&&l.splitKg[g])>0))
        G.co.push(L(st.daysToCo<=7?'r':'a',`<b>${P}</b> · no Starter ordered yet for batch ${escapeHtml(String(nb.key))} — clean-out ${co}`,'data-mgr-loads',true));});}catch(e){}
  // Shed prep, one shed at a time (2026-11-01). Plumo only raises the urgent and the nearly urgent:
  //  • under half done with chicks in ≤ 2 days → red, a job for today
  //  • half done or more with chicks in ≤ 2 days, or under half with chicks in 3–4 days → a soft note
  //  • a shed finished early → a soft tip to start on the next shed to get chicks
  // Soft notes have "Got it": snoozed until tomorrow. Everything further off stays quiet.
  if(cw&&Array.isArray(cw.prepSheds)){
    const T=iso(today),sn=mgrPrepSnoozed(),days=x=>x.chicks?mgrDays(today,dateOnly(new Date(x.chicks+'T00:00:00'))):null,whenTx=dn=>dn<=0?'today':dn===1?'tomorrow':'in '+dn+' days';
    const open=cw.prepSheds.filter(x=>!x.ready&&x.total>0&&x.done<x.total);
    open.forEach(x=>{const dn=days(x);if(dn==null||dn<0)return;const pct=x.done/x.total,left=x.total-x.done;
      if(pct<.5&&dn<=2)G.co.push(L('r',`<b>Shed ${escapeHtml(x.shed)} prep is behind</b> · ${x.done} of ${x.total} jobs done (${Math.round(pct*100)}%) · chicks ${whenTx(dn)} — ${left} job${left===1?'':'s'} to go`,'data-brief-cw="prep"',true));
      else if((dn<=2||(pct<.5&&dn<=4))&&sn[x.shed]!==T)
        G.co.push(L('b',`<b>Shed ${escapeHtml(x.shed)} prep</b> · ${Math.round(pct*100)}% done · chicks ${whenTx(dn)} · ${left} job${left===1?'':'s'} left <span class="bf-ack">Got it · remind me tomorrow</span>`,`data-prep-ack="${escapeAttr(x.shed)}"`));});
    const early=cw.prepSheds.filter(x=>(x.ready||x.total>0&&x.done>=x.total)&&days(x)!=null&&days(x)>1);
    if(early.length){const next=open.filter(x=>days(x)!=null&&days(x)>=0).sort((a,c)=>days(a)-days(c))[0];
      if(next&&sn['next-'+next.shed]!==T)G.co.push(L('g',`<b>Shed ${escapeHtml(early[0].shed)} is ready early</b> · next up: Shed ${escapeHtml(next.shed)} (chicks ${whenTx(days(next))}, ${Math.round(next.done/next.total*100)}% done) <span class="bf-ack">Got it</span>`,`data-prep-ack="next-${escapeAttr(next.shed)}"`));}
  }
  else if(cw&&cw.prep){
const p=cw.prep,left=p.total-p.done,dn=p.chicks?mgrDays(today,dateOnly(p.chicks)):null;
    const sh=p.sheds.length>2&&p.sheds.every((x,i)=>i===0||Number(x)===Number(p.sheds[i-1])+1)?`Sheds ${p.sheds[0]}–${p.sheds[p.sheds.length-1]}`:`Shed${p.sheds.length===1?'':'s'} ${p.sheds.join(', ')}`;
    const pace=left&&dn!=null&&dn>0?left/dn:null,behind=left>0&&(dn!=null&&dn<=0||pace!=null&&pace>1);
    G.co.push(L(!left?'g':behind?(dn!=null&&dn<=3?'r':'a'):'b',`<b>${sh} prep</b> · ${p.done} of ${p.total} jobs done${dn!=null?' · chicks '+(dn<=0?'today':dn===1?'tomorrow':'in '+dn+' days'):''}${left?behind?` · behind${pace?', needs about '+Math.ceil(pace)+' jobs a day':''}`:' · on track':''}`,'data-brief-cw="prep"',left>0));}
  return {G,cw,today};
}
// Shed prep soft notes: "Got it" snoozes one until tomorrow (per farm, kept on this device)
function mgrPrepSnoozeKey(){return 'pw-prep-snooze-'+(syncFarmName||'local');}
function mgrPrepSnoozed(){try{return JSON.parse(localStorage.getItem(mgrPrepSnoozeKey())||'{}')||{};}catch(e){return {};}}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-prep-ack]');if(!b)return;e.preventDefault();e.stopPropagation();
  const m=mgrPrepSnoozed(),T=iso(mgrToday());Object.keys(m).forEach(k=>{if(m[k]<T)delete m[k];});m[b.dataset.prepAck]=T;
  try{localStorage.setItem(mgrPrepSnoozeKey(),JSON.stringify(m));}catch(er){}
  if(typeof showToast==='function')showToast('Got it — Plumo will check again tomorrow.');if(typeof render==='function')render();},true);
function mgrBriefInner(){
  if(!farmData)return '';
  const {G,cw}=mgrBriefData(),now=new Date(),h=now.getHours();
  const who=String((typeof cachedManager==='function'&&cachedManager())||'').trim().split(/\s+/)[0];
  const all=[...G.today,...G.watch,...G.feed,...G.co],nr=all.filter(x=>x.tone==='r').length,na=all.filter(x=>x.tone==='a').length,ng=all.filter(x=>x.tone==='g').length;
  const wx=cw&&cw.wx?` · ${escapeHtml(cw.wx.maxT)} / ${escapeHtml(cw.wx.minT)}${cw.wx.label?', '+escapeHtml(cw.wx.label.toLowerCase()):''}`:'';
  const icon=cw&&cw.wx&&cw.wx.icon?cw.wx.icon:(h<18?'☀️':'🌙');
  const pills=nr||na?[nr?`<span class="bf-pill r">${nr} today</span>`:'',na?`<span class="bf-pill a">${na} to watch</span>`:'',ng?`<span class="bf-pill g">${ng} fine</span>`:''].join(''):'<span class="bf-pill g">All good</span>';
  const ln=x=>x.act?`<button type="button" class="bf-ln" ${x.act}><i class="bf-dot ${x.tone}"></i><span>${x.html}</span><em aria-hidden="true">›</em></button>`:`<div class="bf-ln"><i class="bf-dot ${x.tone}"></i><span>${x.html}</span></div>`;
  const grp=(ic,title,arr,ok)=>`<div class="bf-grp"><div class="bf-gh"><i aria-hidden="true">${ic}</i>${title}</div>${arr.length?arr.map(ln).join(''):`<div class="bf-ok">✓ ${ok}</div>`}</div>`;
  return `<div class="bf-h"><span class="bf-sun" aria-hidden="true">${icon}</span>
      <div class="bf-t"><b>Good ${h<12?'morning':h<18?'afternoon':'evening'}${who?', '+escapeHtml(who):''}</b><span>${escapeHtml(now.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}))}${wx}</span></div>
      <div class="bf-sum">${pills}</div>
      <button type="button" class="bf-fold" data-brief-fold aria-expanded="${!mgrBriefFold}" title="${mgrBriefFold?'Show the briefing':'Fold the briefing'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button></div>
    ${mgrBriefFold?'':`<div class="bf-grid">
      ${grp('📋','Today',G.today,cw?'Nothing booked today':'Nothing booked today in Production')}
      ${grp('👀','Watch',G.watch,'All good — every shed on target')}
      ${grp('🌾','Feed',G.feed,'All good')}
      ${grp('🔁','Changeover &amp; prep',G.co,'Nothing this week')}
    </div>
    <div class="bf-foot"><span>Made from today's numbers · updated ${fmtClock(now)}${cw?'':' · tasks and weather appear once Tasks has loaded'}</span><span>Tap a line to open it</span></div>`}`;
}
function mgrBriefHtml(){if(!farmData)return '';return `<section class="mgr-card bf-card${mgrBriefFold?' folded':''}" id="mgrBrief" aria-label="Morning briefing">${mgrBriefInner()}</section>`;}
function mgrBriefRefresh(){const el=document.getElementById('mgrBrief');if(!el)return;el.classList.toggle('folded',mgrBriefFold);el.innerHTML=mgrBriefInner();}
setInterval(()=>{if(document.visibilityState==='visible')mgrBriefRefresh();},60000);   // tasks ticked in Tasks show up within a minute
document.addEventListener('click',e=>{
  const t=e.target.closest&&e.target.closest('[data-brief-fold],[data-brief-cw],[data-brief-pair]');if(!t)return;
  if(t.hasAttribute('data-brief-fold')){mgrBriefFold=!mgrBriefFold;try{localStorage.setItem('pw-brief-fold',mgrBriefFold?'1':'0');}catch(er){}mgrBriefRefresh();return;}
  if(t.dataset.briefPair){const [g,sh]=t.dataset.briefPair.split(':').map(Number);gotoPair(g,'overview',sh);return;}
  if(t.dataset.briefCw){const what=t.dataset.briefCw;openTasksSection();
    const go=()=>{try{cwFrame.contentWindow.__cwOpen(what);}catch(er){}};
    let ok=false;try{ok=!!cwFrame.contentWindow.__cwOpen;}catch(er){}
    if(ok)go();else cwFrame.addEventListener('load',()=>setTimeout(go,500),{once:true});}
});
