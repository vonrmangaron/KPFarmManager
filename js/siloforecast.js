// ── Silo forecast (2026-12-23, the user: 'put it all silos in a glance that changes when I change the date', 'separate
// that page and make sure add button to the silo reading modal and feed balance') ──
// Every silo on one page, on the date you pick. Now = the silos as read; every later date = the END of that day, from
// the same silo plan (siloLevelPlan) and the same figures as Feed Balance. It only shows: nothing here is saved, and
// moving the date never touches a reading.
const SF_DAYS=14;
const sf={open:false,day:0,from:'',pairs:null};
const SF_TRUCK='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19h.01M17 19h.01"/></svg>';
const SF_CHEV=d=>`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const sfT=kg=>{const t=kg/1000;return kg<=0.5?'0 t':t<1?t.toFixed(1)+' t':Math.round(t)+' t';};
// One pair: its silo plan and the day it runs low (the same day as Home and the alerts)
function sfPair(g,outlook){
  const placed=shedsForGroup(g).some(s=>s.placementDate),closed=typeof pairAllClosed==='function'&&pairAllClosed(g),today=dateOnly(new Date());
  const r=latestReading(g),out={g,placed,closed,reading:r,plan:null,dep:null,co:null};
  if(!r)return out;
  // only real pickups and loads: tests in Feed Balance stay there
  const keep=includeTestPickups;includeTestPickups=false;
  try{out.plan=siloLevelPlan(g,{until:addDays(today,SF_DAYS)});}catch(e){}finally{includeTestPickups=keep;}
  const o=(outlook||[]).find(x=>x.g===g);
  // running the silos down for clean-out is not running low
  if(o&&o.dep&&o.feeding.length)out.dep=dateOnly(o.dep);
  try{out.co=pairCleanoutDate(g);if(out.co)out.co=dateOnly(out.co);}catch(e){}
  return out;
}
function sfBuild(){let o=[];try{o=mgrSiloOutlook();}catch(e){}sf.pairs=[1,2,3,4].map(g=>sfPair(g,o));}
// A pair on day n (0 = now): {kg:[..], open:[silo], held:[silo], loads:[{silo,kg,feedType}], spill, total, text, tone}
function sfOn(p,n){
  const today=dateOnly(new Date()),D=addDays(today,n);
  if(!p.plan)return {kg:null,open:[],held:[],loads:[],spill:0,total:0,text:p.placed?'No reading':'No birds',tone:''};
  const read=dateOnly(p.plan.start.date),row=p.plan.days.find(x=>iso(x.date)===iso(D));
  const s=n===0?(read>=today?p.plan.start:siloPlanOn(p.plan,addDays(today,-1))||p.plan.start):row||siloPlanOn(p.plan,D)||p.plan.start;
  const total=s.kg.reduce((a,b)=>a+b,0);
  const x={kg:s.kg,open:s.open||[],held:s.held||[],loads:((row&&row.del)||[]).filter(d=>d.kg>0.5),spill:((row&&row.overflow)||[]).reduce((a,b)=>a+b.kg,0)-((row&&row.del)||[]).filter(d=>d.spill).reduce((a,b)=>a+b.kg,0),total,text:'',tone:'',tip:''};
  const left=p.dep?daysBetween(D,p.dep):null;
  if(p.closed||(p.co&&D>p.co)){x.text='Cleaned out';x.tip='This pair is cleaned out';}
  else if(!p.placed)x.text='No birds';
  else if(total<=0.5&&!(p.co&&D>=p.co)){x.text='Empty';x.tone='bad';x.tip='The silos are empty on this day';}
  else if(left==null){x.text='Enough feed';x.tip=p.co?`Enough feed until clean-out, ${fmtShortNoYear(p.co)}`:'Enough feed for the next 60 days';}
  else if(left<=0){x.text='Low';x.tone='bad';x.tip=`Runs low ${fmtShortNoYear(p.dep)}`;}
  else{x.text=`${left} day${left===1?'':'s'} left`;x.tone=left<=feedWarnDays()?'bad':'';x.tip=`Runs low ${fmtShortNoYear(p.dep)}, with the loads already booked`;}
  return x;
}
function sfLoadsText(day){
  const a=sf.pairs.flatMap(p=>sfOn(p,day).loads.map(l=>`${sfT(l.kg)}${l.feedType?' '+feedTypeLabel(l.feedType):''} into Silo ${siloNumber(p.g,l.silo)}`));
  return a.length?(day===0?'Still to come today: ':'')+a.join(', '):day===0?'No more loads today':'No load this day';
}
function sfPairHtml(p){
  const silo=n=>`<span class="sf-silo" data-sf-silo="${p.g}|${n}"><span class="sf-tank"><i></i><span class="sf-tk" hidden>${SF_TRUCK}</span></span><small>Silo ${siloNumber(p.g,n)}</small><b></b></span>`;
  return `<button type="button" class="sf-pair" data-sf-pair="${p.g}"><span class="sf-ph"><b>${escapeHtml(pairLabel(p.g))}</b><em></em></span><span class="sf-silos">${[1,2,3].map(silo).join('')}</span></button>`;
}
function renderSiloForecast(){
  const body=document.getElementById('sfBody');if(!body)return;
  if(!farmData){body.innerHTML='<p class="sf-none">Add the sheds first.</p>';return;}
  sfBuild();
  const back=sf.from==='compare'?'Feed Balance':'Silo reading',last=addDays(dateOnly(new Date()),SF_DAYS),acc=Math.round(siloConfidence()*100);
  body.innerHTML=`<div class="sf">
    <div class="sf-top"><button type="button" class="sf-link" data-sf="back" title="Back to ${back}">${SF_CHEV('M15 5l-7 7 7 7')}${back}</button><span class="sf-grow"></span>${sf.from==='compare'?'<button type="button" class="sf-btn" data-sf="read" title="Record today’s ring levels">Silo reading</button>':'<button type="button" class="sf-btn" data-sf="compare" title="Every pair’s feed in the silos, day by day">Feed Balance</button>'}</div>
    <section class="sf-card" aria-label="Date">
      <div class="sf-date"><button type="button" class="sf-ar" data-sf="prev" aria-label="Day before" title="Day before">${SF_CHEV('M15 5l-7 7 7 7')}</button><div class="sf-dt" aria-live="polite"><h2 id="sfDate"></h2><span id="sfSub"></span></div><button type="button" class="sf-ar" data-sf="next" aria-label="Day after" title="Day after">${SF_CHEV('M9 5l7 7-7 7')}</button></div>
      <div class="sf-sl"><button type="button" class="sf-nowt" data-sf="now" title="Back to the silos as they are now">Now</button><input type="range" id="sfSlide" min="0" max="${SF_DAYS}" step="1" value="${sf.day}" aria-label="Date" title="Slide to a date"><span>${escapeHtml(fmtShortNoYear(last))}</span></div>
      <button type="button" class="sf-btn sf-now" data-sf="now" title="Back to the silos as they are now">Back to now</button>
    </section>
    <div class="sf-pairs">${sf.pairs.map(sfPairHtml).join('')}</div>
    <div class="sf-foot"><span class="sf-key"><i class="eat"></i>Birds eating</span><span class="sf-key"><i class="wait"></i>Waiting</span><span class="sf-loads">${SF_TRUCK}<span id="sfLoads"></span></span></div>
    ${acc!==100?`<p class="sf-note">These are the silos as read. Feed Balance plans on ${acc}% of the reading, so its numbers are lower.</p>`:''}</div>`;
  sfPaint();
}
// Move to the picked day: only the numbers and levels change, so the slider keeps your finger
function sfPaint(){
  const body=document.getElementById('sfBody');if(!body||!sf.pairs||!document.getElementById('sfDate'))return;
  const n=sf.day,D=addDays(dateOnly(new Date()),n);let tot=0,spill=0;
  sf.pairs.forEach(p=>{
    const x=sfOn(p,n),el=body.querySelector(`[data-sf-pair="${p.g}"]`);tot+=x.total;spill+=Math.max(0,x.spill);
    const em=el.querySelector('em');em.textContent=x.text;em.className=x.tone;
    el.title=`${pairLabel(p.g)}: ${x.tip||x.text}. Tap to open its Feed & silo page`;
    const words=[];
    [1,2,3].forEach(s=>{
      const e=el.querySelector(`[data-sf-silo="${p.g}|${s}"]`),kg=x.kg?x.kg[s-1]:0,held=x.held.includes(s)&&kg>0.5,eat=x.open.includes(s)&&kg>0.5&&!held;
      const off=!x.kg||(kg<=0.5&&p.reading&&(p.reading['silo'+s+'Rings']==null||p.reading['silo'+s+'Rings']==='')&&!x.loads.some(l=>l.silo===s));
      e.className='sf-silo'+(eat?' eat':kg>0.5?' wait':' none');e.querySelector('i').style.height=Math.min(100,kg/SILO_CAP_KG*100)+'%';
      e.querySelector('b').textContent=!x.kg?'—':off?'Off':sfT(kg);e.querySelector('small').textContent=held?'Held':'Silo '+siloNumber(p.g,s);
      e.querySelector('.sf-tk').hidden=!x.loads.some(l=>l.silo===s);
      words.push(`Silo ${siloNumber(p.g,s)} ${!x.kg?'no reading':off?'off':sfT(kg)}${eat?', birds eating':held?', held':''}`);
    });
    el.setAttribute('aria-label',`${pairLabel(p.g)}, ${x.text}. ${words.join('. ')}`);
  });
  const read=sf.pairs.map(p=>p.reading&&iso(p.reading.date)).filter(Boolean).sort()[0],old=read&&read<iso(dateOnly(new Date()));
  document.getElementById('sfDate').textContent=n===0?'Now':fmtShortNoYear(D);
  document.getElementById('sfSub').textContent=`${sfT(tot)} on the farm, ${n===0?(old?`worked out from the ${fmtShortNoYear(dateOnly(read))} reading`:'as read today'):'end of the day'}`;
  document.getElementById('sfLoads').textContent=sfLoadsText(n)+(spill>500?`. ${sfT(spill)} won't fit`:'');
  const sl=document.getElementById('sfSlide');if(Number(sl.value)!==n)sl.value=n;sl.setAttribute('aria-valuetext',n===0?'Now':fmtShortNoYear(D));
  sl.style.setProperty('--sf-at',n/SF_DAYS*100+'%');
  body.querySelector('[data-sf=prev]').disabled=n<=0;body.querySelector('[data-sf=next]').disabled=n>=SF_DAYS;
  body.querySelector('.sf-now').classList.toggle('on',n>0);body.querySelector('.sf-nowt').classList.toggle('on',n>0);
}
function sfGo(n){sf.day=Math.max(0,Math.min(SF_DAYS,Math.round(Number(n)||0)));sfPaint();}
function openSiloForecast(from){
  sf.from=from||'';sf.day=0;sf.open=true;
  if(document.getElementById('siloModal')?.classList.contains('open'))closeSiloModal();
  const m=document.getElementById('siloForecastModal');if(!m)return;
  m.classList.add('open');m.setAttribute('aria-hidden','false');renderSiloForecast();
}
function closeSiloForecast(){sf.open=false;const m=document.getElementById('siloForecastModal');if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}}
document.addEventListener('click',e=>{
  const o=e.target.closest('[data-open-sf]');if(o){openSiloForecast(o.dataset.openSf);return;}
  if(!sf.open)return;
  if(e.target.closest('#sfClose')){closeSiloForecast();return;}
  const p=e.target.closest('[data-sf-pair]');if(p){const g=Number(p.dataset.sfPair);closeSiloForecast();gotoPair(g,'planner');return;}
  const b=e.target.closest('#sfBody [data-sf]');if(!b)return;
  const k=b.dataset.sf;
  if(k==='prev')sfGo(sf.day-1);else if(k==='next')sfGo(sf.day+1);else if(k==='now')sfGo(0);
  else if(k==='read'||(k==='back'&&sf.from!=='compare')){closeSiloForecast();openSiloModal();}
  else if(k==='compare'||k==='back'){const s=feedCompareState.selectedGroups;closeSiloForecast();openCompareModal(s);}
});
document.addEventListener('input',e=>{if(e.target.id==='sfSlide')sfGo(e.target.value);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sf.open&&!document.querySelector('.sync-modal.open')&&!document.getElementById('siloModal')?.classList.contains('open')){e.stopImmediatePropagation();closeSiloForecast();}},true);
// a sync or a change elsewhere: the page follows (not while you're sliding)
if(typeof render==='function'){const _sfr=render;render=function(...a){const r=_sfr.apply(this,a);if(sf.open&&document.activeElement?.id!=='sfSlide')try{renderSiloForecast();}catch(e){}return r;};}
