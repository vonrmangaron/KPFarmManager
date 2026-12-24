// ── Farm report for an AI assistant (MUSE) — 2026-11-30 ──
// One Markdown file with the whole farm on the day, worked out by ProdWise itself (the same numbers as the
// screens: silo forecast, weights vs the standard, FCR, pickups, tasks). ProdWise sends it to the sync server
// when it changes (at most every 10 minutes), and the AI read-only link serves it as a .md file.
// The old JSON stays at the same link with &format=json.
const AIREP_MIN_GAP_MS=10*60*1000;
function arT(kg){return ((Number(kg)||0)/1000).toFixed(1)+' t';}
function arN(n){return (Math.round(Number(n)||0)).toLocaleString('en-US');}
function arD(d){if(!d)return '—';const x=dateOnly(d);return x.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});}
function arCell(v){return String(v==null||v===''?'—':v).replace(/\|/g,'/').replace(/\s+/g,' ').trim();}
function arTable(head,rows){if(!rows.length)return '_None._';return ['| '+head.join(' | ')+' |','|'+head.map(()=>'---').join('|')+'|',...rows.map(r=>'| '+r.map(arCell).join(' | ')+' |')].join('\n');}
function arPlain(html){return String(html||'').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();}
// Weight on a day: today (and before) the Sheds table's estimate (the latest weighing carried along the growth curve);
// coming days the forecast the app's pickup plan and "forecast finish" use, so the report's numbers agree with each other
function arWeight(s,D){const t=dateOnly(D);try{if(t<=mgrToday()){const f=currentShedWeightEstimate(s,t);return f&&f.kg!=null?f.kg:null;}const f=forecastWeightModeAware(s,t);return f&&f.kg?f.kg:null;}catch(e){return null;}}
// Every pickup the forecast counts (logged, your planned and the app's own to clean-out)
const arPlanCache=new Map();
function arPlan(s){if(arPlanCache.has(s.id))return arPlanCache.get(s.id);let pr=null;try{pr=computePredictions(s,Math.ceil(s.id/2));}catch(e){}
  const v={pr,picks:pr&&pr.pickupDetails?pr.pickupDetails:(s.pickups||[]).map(p=>({date:p.date,birds:Number(p.birds)||0}))};arPlanCache.set(s.id,v);return v;}
// Birds in the shed × weight ÷ floor area: before the pickup dated D, or with after=true the birds left that morning
// (each pickup is caught the evening before its kill-sheet date, so on the morning of D those birds are gone)
function arDensity(s,D,after){const w=arWeight(s,D);if(!w)return null;const t=dateOnly(D);
  const gone=arPlan(s).picks.filter(p=>after?dateOnly(p.date)<=t:dateOnly(p.date)<t).reduce((a,p)=>a+(Number(p.birds)||0),0);
  const live=Math.max(0,(Number(s.initialPopulation)||0)-Math.max(0,Number(s.mortality)||0)-gone);
  return live*w/FIXED_FLOOR_AREA_M2;}
function arTasks(){try{return typeof window.__cwReport==='function'?window.__cwReport():null;}catch(e){return null;}}

function aiReportMd(){
  if(!farmData||!Array.isArray(farmData.sheds))return '';
  arPlanCache.clear();
  const today=mgrToday(),T=iso(today),now=new Date(),out=[],safe=(name,f)=>{try{f();}catch(e){out.push(`_(${name}: could not be worked out — ${String(e&&e.message||e).slice(0,80)})_`,'');}};
  const farm=displayFarmName()||sanitizeUserFarmName(syncFarmName||'')||'Farm';
  let sec=0;const H=t=>`## ${++sec}. ${t}`;
  const batch=String((typeof currentBatchKey==='function'&&currentBatchKey())||farmData.batchNumber||'');
  let d=null;try{d=rsData();}catch(e){}
  const tk=arTasks();

  out.push(`# ${farm} — farm report, ${today.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}`,'');
  out.push(`- **Batch:** ${batch||'—'}`,`- **Made:** ${T} at ${fmt12(now)} (farm local time) by ProdWise`,
    `- **Read me:** "today" is ${T}. Feed is in tonnes (t = 1,000 kg), weights in kg, ages in days from placement (day 0). Sheds come in 4 pairs (Sheds 1–2, 3–4, 5–6, 7–8); each pair shares 3 silos of 50 t (cone 10 t + 5 rings of 8 t). Numbers marked "forecast" are ProdWise's projections, everything else is recorded.`,'');

  // 1. Needs attention today
  safe('Needs attention',()=>{
    out.push(H('Needs attention today'),'');
    const f=d&&d.facts||[],tone={r:'🔴 Urgent',a:'🟠 Soon',b:'🔵 Info',g:'🟢 Fine'};
    if(!f.length)out.push('_Nothing flagged._','');
    else ['Today','Watch','Feed','Changeover & prep'].forEach(g=>{const l=f.filter(x=>x.grp===g);if(!l.length)return;out.push(`**${g}**`,...l.map(x=>`- ${tone[x.tone]||''} — ${x.text}${x.job?' _(job)_':''}`),'');});
    if(d&&d.trends&&d.trends.length)out.push('**Trends**',...d.trends.map(x=>'- '+x.text),'');
  });

  // 2. Key numbers
  safe('Key numbers',()=>{
    out.push(H('Key numbers'),'');
    const rows=(d&&d.kpi||[]).map(k=>[k.k,arPlain(k.v),arPlain(k.s)]);
    const t=computeFarmTotals();
    if(t&&t.hasData){rows.push(['Average weight (forecast at finish)',Number(t.avgWeight).toFixed(3)+' kg',`at day ${Number(t.weightedAge).toFixed(1)}`]);
      rows.push(['FCR (forecast at finish)',Number(t.fcr).toFixed(3),'']);rows.push(['Cfcr2.45 (forecast at finish)',Number(t.cfcr).toFixed(3),'']);
      rows.push(['Livability (forecast)',Number(t.livability).toFixed(2)+'%','']);rows.push(['PEF (forecast)',arN(t.pif),'']);
      if(Number.isFinite(Number(t.totalFeed)))rows.push(['Total feed eaten (forecast at finish)',arT(t.totalFeed),'']);}
    try{const m=feedEatenMeasured();rows.push(['Feed eaten so far (measured)',arT(m.eaten),`dockets + carry-over ${arT(m.carry)} − feed in silos at latest readings`]);}catch(e){}
    try{const sm=farmLoadsSummary();rows.push(['Feed delivered this batch',arT(sm.deliveryKg),`${sm.total} loads${sm.needsActual?`, ${sm.needsActual} still without docket weight`:''}`]);}catch(e){}
    try{const fo=farmFeedToOrder();if(fo)rows.push(['Feed still to order to the last clean-out',arT(fo.expected),`safe (no more pickups): ${arT(fo.safe)}`]);}catch(e){}
    out.push(arTable(['Measure','Value','Note'],rows),'');
    try{const lr=lastHistoryRec(),lk=lr&&historyKpis(lr);if(lk)out.push(`Last batch ${lr.batch||''}: average weight ${Number(lk.alw).toFixed(2)} kg, FCR ${Number(lk.fcr).toFixed(3)}, Cfcr2.45 ${Number(lk.cfcr).toFixed(3)}, livability ${Number(lk.livability).toFixed(1)}%.`,'');}catch(e){}
  });

  // 3. Sheds
  safe('Sheds',()=>{
    out.push(H('Sheds'),'');
    const rows=[],hist=typeof rsHist==='function'?rsHist():{},ks=Object.keys(hist).filter(k=>k<T).sort();
    (farmData.sheds||[]).forEach(s=>{
      const g=Math.ceil(s.id/2),pop=Number(s.initialPopulation)||0,m=Math.max(0,Number(s.mortality)||0);
      if(!s.placementDate){rows.push([`Shed ${s.id}`,'not placed','','','','','','','','']);return;}
      const placed=dateOnly(s.placementDate),outD=typeof shedOutDate==='function'?shedOutDate(s):null;
      if(s.closed){rows.push([`Shed ${s.id}`,'closed',arD(placed),arN(pop),'0',`${arN(m)} (${pop?(m/pop*100).toFixed(2):0}%)`,'','','',`out ${arD(outD)}`]);return;}
      if(placed>today){rows.push([`Shed ${s.id}`,`placement in ${mgrDays(today,placed)} d`,arD(placed),arN(pop),'','','','','','']);return;}
      const age=ageInDays(s,today);let pr=null;try{pr=computePredictions(s,g);}catch(e){}
      const yd=ks.length?hist[ks[ks.length-1]]:null,mDay=yd&&yd.mort&&yd.mort[s.id]!=null?m-yd.mort[s.id]:null;
      let w='',vs='';try{const f=currentShedWeightEstimate(s,today);if(f&&f.kg!=null){w=f.kg.toFixed(3)+' kg'+(f.isEstimate?' (est.)':'');const dv=daysVsTarget(age,f.kg);vs=`${stdWeightKg(age).toFixed(3)} kg · `+(dv==null?'':Math.abs(dv)<0.5?'on target':dv>0?dv.toFixed(1)+' d ahead':(-dv).toFixed(1)+' d behind');}}catch(e){}
      rows.push([`Shed ${s.id}`,`day ${age}`,arD(placed),arN(pop),pr?arN(pr.liveNow):'',`${arN(m)} (${pop?(m/pop*100).toFixed(2):0}%)${mDay!=null?`, +${mDay} since yesterday`:''}`,w,vs,
        pr&&pr.fcr?`FCR ${Number(pr.fcr).toFixed(3)} · Cfcr ${Number(pr.cfcr).toFixed(3)} · day ${Math.round(pr.finalAge||0)} at ${Number(pr.estFinalALW||0).toFixed(2)} kg`:'',
        `${outD?'last birds out '+arD(outD):''}${s.cleanoutDate?' · clean-out '+arD(s.cleanoutDate):''}`]);
    });
    out.push(arTable(['Shed','Status','Placed','Birds placed','Birds now','Mortality','Weight now','Standard','Forecast finish','Out'],rows),'');
    out.push('Weight "est." comes from the growth curve fitted to that shed\'s own weighings; the standard is '+stdName()+'. Mortality "since yesterday" is the change in the recorded total.','');
    // Weighings (v369): every weighing this batch — shed scale on the grid days, other in-yard samples, plant (kill sheet)
    const wi=[];(farmData.sheds||[]).forEach(s=>{if(!s.placementDate||s.closed)return;const L=[];
      const tc=s.targetCurve||{};TARGET_DAYS.forEach(dd=>{if(Number(tc[dd])>0)L.push({age:dd,date:addDays(dateOnly(s.placementDate),dd),kg:Number(tc[dd]),src:'shed scale'});});
      (s.inYardSamples||[]).filter(x=>x.date&&x.avgWeightKg>0).forEach(x=>{const a=sampleAge(s,x);if(!L.some(y=>y.age===a&&y.src==='shed scale'))L.push({age:a,date:dateOnly(x.date),kg:Number(x.avgWeightKg),birds:x.birds,src:x.isOfficial?'plant (official)':'shed scale'});});
      (s.pickups||[]).filter(p=>p.date&&p.birds>0&&p.totalWeightKg>0&&!p.weightEstimated&&dateOnly(p.date)<=today).forEach(p=>L.push({age:ageInDays(s,dateOnly(p.date)),date:dateOnly(p.date),kg:p.totalWeightKg/p.birds,birds:p.birds,src:'plant (kill sheet)'}));
      L.sort((a,b)=>a.age-b.age).forEach(x=>{const st=stdWeightKg(x.age);wi.push([`Shed ${s.id}`,arD(x.date),`day ${x.age}`,x.kg.toFixed(3)+' kg',st.toFixed(3)+' kg',st>0?Math.round(x.kg/st*100)+'%':'',x.birds?arN(x.birds):'',x.src]);});});
    if(wi.length)out.push('**Weighings this batch (every shed, oldest first)**','',arTable(['Shed','Date','Age','Average','Standard','% of standard','Birds','Source'],wi),'',
      'Shed scale = weighed in the shed. Plant = the kill sheet average for that pickup (birds after feed withdrawal and transport, so it can read a little different from the shed).','');
  });

  // Weight and density forecast
  safe('Weight and density forecast',()=>{
    const act=(farmData.sheds||[]).filter(s=>s.placementDate&&!s.closed&&dateOnly(s.placementDate)<=today);if(!act.length)return;
    out.push(H('Weight and density forecast'),'');
    const dens=predState.densityGlobal||DEFAULT_DENSITY_GLOBAL;
    const cell=(s,D,last)=>{const outD=typeof shedOutDate==='function'?shedOutDate(s):null;if(outD&&!last&&D>=outD)return 'birds out';const w=arWeight(s,D),dn=arDensity(s,D,!last);
      const age=ageInDays(s,D);return w?`${w.toFixed(3)} kg (std ${stdWeightKg(age).toFixed(3)}) · ${dn!=null?dn.toFixed(1)+' kg/m²':''}`:'';};
    const rows=act.map(s=>{const outD=typeof shedOutDate==='function'?shedOutDate(s):null;return [`Shed ${s.id}`,cell(s,today),cell(s,addDays(today,3)),cell(s,addDays(today,7)),cell(s,addDays(today,14)),outD?`${arD(outD)} (day ${ageInDays(s,outD)}): ${cell(s,outD,true)}`:''];});
    out.push(arTable(['Shed','Today','In 3 days','In 7 days','In 14 days','Last birds out'],rows),'');
    out.push(`Density = birds in the shed × weight ÷ ${arN(FIXED_FLOOR_AREA_M2)} m², counted that morning: a pickup with that date was caught the evening before, so its birds are already out ("Last birds out" shows the shed before its last catch). Farm limits: thin when it reaches ${dens.triggerDensity} kg/m², thin down to ${dens.targetDensity} kg/m², never above ${dens.maxDensity} kg/m². Target weight (whole farm): ${farmTargetKg().toFixed(2)} kg. Today is the latest weighing carried forward on the growth curve; coming days are the app's growth forecast (the same one its pickup plan and "forecast finish" use), so the two can differ by a few % on the first day. Weights are the shed average; at the final pickup the plant weight is forecast ${Math.round((finalUpliftFactor()-1)*100)}% higher (final-catch uplift, see Pickups).`,'');
    const ages=[...new Set(act.map(s=>ageInDays(s,today)))].sort((a,b)=>a-b);
    out.push(`Standard (${stdName()}) at today's ages: `+ages.map(a=>`day ${a} ${stdWeightKg(a).toFixed(3)} kg`).join(' · ')+'.','');
  });
  safe('Mortality',()=>{
    const act=(farmData.sheds||[]).filter(s=>s.placementDate&&dateOnly(s.placementDate)<=today);if(!act.length)return;
    out.push(H('Mortality'),'');
    // v368: each day's own count — the applied shed card, else SKOV's figures for that day (today = SKOV so far).
    // Only when neither has the day does it fall back to the change in the recorded total between the days this
    // device saw it (marked *), which used to show 0 for days the app wasn't opened and a catch-up the next day.
    const hist=typeof rsHist==='function'?rsHist():{};
    const days=[];for(let i=6;i>=0;i--)days.push(iso(addDays(today,-i)));
    const cards=typeof sc!=='undefined'&&sc.list&&sc.list.cards||{};
    const own=(s,k)=>{
      const c=cards[typeof scId==='function'?scId(k,s.id):''],v=c?c.values||{}:(typeof scSkovFor==='function'&&typeof skov!=='undefined'?scSkovFor(s.id,k).v:{});
      if(v.mortality==null&&v.culled==null)return null;
      const d=Number(v.mortality)||0,cu=Number(v.culled)||0;return `${d} + ${cu}`;
    };
    const tot=(s,k)=>k===T?Math.max(0,Number(s.mortality)||0):(hist[k]&&hist[k].mort?hist[k].mort[s.id]:null);
    const rows=act.map(s=>{const pop=Number(s.initialPopulation)||0,m=Math.max(0,Number(s.mortality)||0),pl=iso(dateOnly(s.placementDate));
      const daily=days.map(k=>{if(k<pl)return '';const o=own(s,k);if(o!=null)return o;
        const a=tot(s,k),b=tot(s,iso(addDays(parseExcelDate(k),-1)));return a!=null&&b!=null?`${a-b}*`:'';});
      return [`Shed ${s.id}`,arN(m),pop?(m/pop*100).toFixed(2)+'%':'',...daily,s.mortalityUpdatedAt?arD(s.mortalityUpdatedAt):'',`${Number(s.mortalityRatePercent!=null?s.mortalityRatePercent:DEFAULT_MORT_RATE_PCT)}%/day`];});
    out.push(arTable(['Shed','Total','% of placed',...days.map(k=>arD(parseExcelDate(k))+(k===T?' (so far)':'')),'Last entered','Forecast rate'],rows),'');
    out.push('Each day is "dead + culls" for that day: the applied daily shed card where there is one, else SKOV\'s own count (today = so far, at the time of the SKOV reading). A number with * is the change in the recorded total instead (no card or SKOV figure that day); blank = no figure. "Total" is the recorded total since placement. "Forecast rate" is the daily mortality the forecast assumes from here.','');
  });

  // SKOV climate/water + the daily shed card (v364)
  safe('SKOV and daily shed card',()=>{
    if(typeof scShedsOn!=='function'||typeof skov==='undefined')return;
    const hasSkov=!!(skov.now||skov.whist||(typeof sc!=='undefined'&&sc.climate));
    const hasCards=typeof sc!=='undefined'&&sc.list&&sc.list.cards;
    if(!hasSkov&&!hasCards)return;
    out.push(H('Shed climate, water and the daily shed card (SKOV)'),'');
    const n1=x=>x==null||x===''?'':String(x),pct=(w,g)=>w!=null&&w!==''&&g>0?Math.round(Number(w)/g*100)+'%':'';
    const guide=(info,k)=>{const s=info.ref;if(!s)return 0;try{return Math.round(Math.max(0,liveAtStartOfDay(s,dateOnly(scDay(k))))*skovGuideMl(info.age)/1000);}catch(e){return 0;}};
    // Today so far, straight from SKOV
    const now=skov.now&&skov.now.sheds&&skov.now.day===T?skov.now:null;
    const gAt=a=>{try{return tk&&typeof tk.guideAt==='function'?tk.guideAt(a):null;}catch(e){return null;}};
    if(now){
      const rows=scShedsOn(T).map(info=>{const v=scSkovFor(info.shed,T).v,g=guide(info,T);
        const gd=gAt(info.age),bt=typeof scBatchTotal==='function'?scBatchTotal(info,T):null;
        return [`Shed ${info.shed}`,info.age,n1(v.mortality),n1(v.culled),bt!=null?arN(bt):'',v.water?arN(v.water):'',g?arN(g):'',pct(v.water,g),n1(v.tempHigh),n1(v.tempLow),gd&&gd.temp!=null?gd.temp.toFixed(1):'',n1(v.humidity),gd&&gd.rh!=null?String(gd.rh):''];});
      out.push(`**Today from SKOV** (read ${now.at?fmt12(new Date(now.at)):'today'}):`,'',
        arTable(['Shed','Day','Dead today','Culls today','SKOV dead + culls since placement','Water last 24 h (L)','Water guide (L)','vs guide','Max temp °C','Min temp °C','Guide temp °C','Max humidity %','Guide humidity %'],rows),'',
        'Guide temp and humidity are the farm guide\'s set points for that age (Tasks › Farm guide), so the max/min temps can be read against them.','');
    }
    // Water by the hour (2026-12-14): night share and any lit hour 35 %+ below the same hour yesterday
    if(skov.whr&&typeof skovHourRows==='function'){const wr=[];(farmData.sheds||[]).filter(s=>s.placementDate&&!s.closed).forEach(s=>{const r=skovHourRows(s);if(!r.some(x=>x.v!=null))return;const M=skovHourModel(s,r);
      wr.push([`Shed ${s.id}`,arN(M.tot),M.night!=null?M.night+'%':'',M.peak?arN(M.peak.v):'',M.drops.map(d=>`${skovHmLabel(d.h)} ${arN(d.v)} L (−${d.pct}% vs yesterday)`).join('; ')||'none']);});
      if(wr.length)out.push('**Water by the hour, last 24 hours** (night = share drunk with the lights off, normal 3–8 %; a drop = a lit hour 35 %+ below the same hour yesterday, often a blocked line or stuck regulator):','',arTable(['Shed','Litres, 24 h','At night','Lights-on peak (L)','Big drops'],wr),'');}
    // Last 7 days: the applied card where there is one (the manager checked it), else SKOV's own figures for that day
    const days=[];for(let i=7;i>=1;i--)days.push(iso(addDays(today,-i)));
    const cards=hasCards?sc.list.cards:{},marks=hasCards&&sc.list.marks||{};
    const rows=[];
    days.forEach(k=>scShedsOn(k).forEach(info=>{
      const id=scId(k,info.shed),c=cards[id],m=marks[id]||{},v=c?c.values||{}:scSkovFor(info.shed,k).v,g=guide(info,k);
      if(!c&&!Object.keys(v).length)return;
      const st=c?['Applied',m.pmts?'PMTS ✓':'',m.ileader?'iLeader ✓':''].filter(Boolean).join(', '):'Not applied (SKOV only)';
      rows.push([arD(scDay(k)),`Shed ${info.shed}`,info.batch||batch,info.age,n1(v.mortality),n1(v.culled),v.water?arN(v.water):'',pct(v.water,g),n1(v.tempHigh),n1(v.tempLow),n1(v.humidity),n1(v.ammonia),n1(v.weight),v.clTank||v.clLine?`${n1(v.clTank)} / ${n1(v.clLine)}`:'',n1(v.cullReason),st]);
    }));
    out.push('**Last 7 days, shed by shed:**','',
      arTable(['Day','Shed','Batch','Age','Dead','Culls','Water (L)','vs guide','Max temp °C','Min temp °C','Max humidity %','Ammonia ppm','Weight kg','Chlorine tank / line','Cull reason','Card'],rows),'');
    if(hasCards){const miss=scMissed();
      out.push(miss.length?`**Shed cards not applied yet:** ${miss.length} (${[...new Set(miss.map(x=>arD(scDay(x.date))))].join(' · ')}).`:'**Shed cards:** every day is applied.','');}
    out.push('Dead and culls are that day\'s own counts (today = so far). Water, temperatures and humidity cover the last 24 hours for today, and the whole day (midnight to midnight) for past days. Max/min temp is the temperature the birds experience (SKOV "sensed"). "vs guide" compares water with the water guide (Ross 308 feed for the age × 1.8 = ml a bird a day) for the birds alive that morning; on hot days birds can drink up to double. A "Card" marked Applied was checked by the manager in ProdWise; PMTS ✓ / iLeader ✓ means the filler script has put it into that system.','');
  });

  // 4. Pickups
  safe('Pickups',()=>{
    out.push(H('Pickups'),'');
    out.push('**Dates are kill-sheet dates. Every pickup is caught the evening before:** a pickup dated today was done last night and its birds are already gone; a pickup dated tomorrow is caught tonight. There is never a catch still to do for a pickup dated today.','');
    const done=[],coming=[];
    (farmData.sheds||[]).forEach(s=>{if(!s.placementDate||s.closed&&false)return;
      (s.pickups||[]).filter(p=>p.date&&Number(p.birds)>0&&dateOnly(p.date)<=today).forEach(p=>done.push([dateOnly(p.date),`Shed ${s.id}`,arN(p.birds),p.totalWeightKg&&p.birds?(p.totalWeightKg/p.birds).toFixed(3)+' kg':'',`day ${ageInDays(s,dateOnly(p.date))}`,p.isFinal?'final':'thinning']));
      if(s.closed||dateOnly(s.placementDate)>today)return;
      const ap=arPlan(s);
      const plan=ap.pr&&ap.pr.pickupDetails?ap.pr.pickupDetails.filter(p=>dateOnly(p.date)>today):mgrComingPickups(s).map(p=>({date:p.date,birds:p.birds,isPredicted:!!p.planned}));
      plan.forEach(p=>{const D=dateOnly(p.date);let w=Number(p.avgWeightKg)||arWeight(s,D);
        const dn=arDensity(s,D);
        coming.push([D,`Shed ${s.id}`,arN(p.birds),`day ${p.age!=null?p.age:ageInDays(s,D)}`,w?w.toFixed(3)+' kg':'',w?arT(w*(Number(p.birds)||0)):'',dn?dn.toFixed(1)+' kg/m²':'',
          p.isAuto?'app forecast (to clean-out)':p.isPredicted?'your planned pickup':'booked (kill sheet)',p.isFinal?'final':'thinning']);});});
    coming.sort((a,b)=>a[0]-b[0]);done.sort((a,b)=>b[0]-a[0]);
    out.push('**Coming — the app\'s whole pickup plan to clean-out**','',arTable(['Kill-sheet date','Shed','Birds','Age','Est. avg weight','Est. live weight','Density before pickup','Source','Type'],coming.map(r=>[arD(r[0])+(pkWhen(r[0])==='tonight'?' (caught tonight)':''),...r.slice(1)])),'');
    const byWeek={};coming.forEach(r=>{const k=iso(addDays(r[0],-((r[0].getDay()+6)%7)));byWeek[k]=(byWeek[k]||0)+(Number(String(r[2]).replace(/,/g,''))||0);});
    out.push(`"Est. avg weight" is the plant weight the app forecasts for that pickup (from each shed's growth curve; a final pickup includes the farm's final-catch uplift of ${Math.round((finalUpliftFactor()-1)*100)}%). "App forecast" pickups are not booked yet: the app spreads the birds to keep density under the farm limits until clean-out.`,'');
    if(Object.keys(byWeek).length)out.push('Birds going out per week (Mon start): '+Object.entries(byWeek).sort().map(([k,n])=>`${arD(new Date(k+'T12:00:00'))} ${arN(n)}`).join(' · ')+'.','');
    try{const fo=typeof foEvents==='function'?foEvents(30):[];if(fo.length)out.push('**Feed off (the morning before each shed\'s last pickup)**','',arTable(['Feed off','Sheds','Catch / kill sheet','Birds','Done'],fo.map(e=>[arD(new Date(e.date+'T12:00:00'))+' '+feedOffLabel(),e.sheds.map(n=>'Shed '+n).join(', '),arD(new Date(e.kill+'T12:00:00')),e.birds?arN(e.birds):'',e.done?'yes':'not yet'])),'');}catch(e){}
    out.push('**Done this batch (newest first)**','',arTable(['Kill-sheet date','Shed','Birds','Average weight','Age','Type'],done.map(r=>[arD(r[0])+(iso(r[0])===T?' (picked up last night)':''),...r.slice(1)])),'');
  });

  // 5. Feed and silos
  safe('Feed and silos',()=>{
    out.push(H('Feed and silos'),'');
    const outl={};try{mgrSiloOutlook().forEach(o=>outl[o.g]=o);}catch(e){}
    [1,2,3,4].forEach(g=>{
      const sh=shedsForGroup(g).filter(s=>s.placementDate);if(!sh.length)return;
      out.push(`### ${pairLabel(g)} — Silos ${siloNumber(g,1)}, ${siloNumber(g,2)}, ${siloNumber(g,3)}`,'');
      if(typeof pairAllClosed==='function'&&pairAllClosed(g)){out.push('Both sheds closed — batch finished in this pair.','');return;}
      const L=[];const r=latestReading(g);
      let plan=null;try{plan=siloLevelPlan(g,{until:addDays(today,10)});}catch(e){}
      if(r){const at=r.at?new Date(r.at):null;L.push(`- **Latest reading:** ${arD(r.date)} ${readingIsMorning(r)?'morning':'evening'}${at?' (saved '+fmt12(at)+')':''}: `+[1,2,3].map(n=>`Silo ${siloNumber(g,n)} ${r['silo'+n+'Rings']==null?'off/empty':r['silo'+n+'Rings']===0?'cone only':r['silo'+n+'Rings']+' ring'+(r['silo'+n+'Rings']===1?'':'s')}`).join(', ')+` = ${arT(readingTotalKg(r))}`+(readingIsMorning(r)?` · that day's delivery counted as ${readingIncludesDayDelivery(r,g)?'already in':'not in yet'}`:''));}
      else L.push('- **Latest reading:** none this batch');
      const now=plan?siloPlanOn(plan,today):null;
      if(now&&now.kg)L.push(`- **In the silos at the end of today (forecast):** `+[0,1,2].map(i=>`Silo ${siloNumber(g,i+1)} ${arT(now.kg[i])}${(now.open||[]).includes(i+1)?' (open)':''}`).join(', ')+` = ${arT(now.total)}`);
      try{const st=starterSiloOf(g);if(st)L.push(`- **Starter silo:** Silo ${siloNumber(g,st)}`);}catch(e){}
      try{const ho=heldOutlook(g,plan);if(ho)L.push(`- **Held silo:** Silo ${ho.silos.map(n=>siloNumber(g,n)).join(' + ')} holds ${arT(ho.kg)} of ${heldFeedLabel(g,ho.silos[0]).toLowerCase()} — counted in the stock and in feed to order, but the birds don't eat from it until it opens${ho.release?` (by itself on ${arD(ho.release)}, the first Finisher load)`:' (when the manager opens it)'}${ho.runOut?`. The open silos run out ${arD(ho.runOut)} unless it's opened first`:''}`);}catch(e){}
      {const eat=groupDailyFeedOn(sh,today);let birds=0;sh.forEach(s=>{try{birds+=Math.max(0,liveAtStartOfDay(s,today));}catch(e){}});
        let lastType='';try{const ld=farmLoads.filter(l=>l.date&&dateOnly(l.date)<=today&&Number(l.splitKg&&l.splitKg[g])>0).sort((a,b)=>dateOnly(b.date)-dateOnly(a.date))[0];if(ld)lastType=feedTypeLabel(ld.feedType);}catch(e){}
        L.push(`- **Eating:** ${arT(eat)} a day (forecast)${birds?` — ${arN(birds)} birds, ${Math.round(eat/birds*1000)} g a bird`:''}${lastType?` · last load in: ${lastType}`:''}`);}
      const o=outl[g];if(o)L.push(o.dep?`- **Runs low:** ${arD(o.dep)} (in ${o.days} days) with the loads booked${o.covered?' — a booked load covers it':''}${o.empty?`; empty ${arD(o.empty)}`:''}`:'- **Runs low:** not within 60 days with the loads booked');
      try{const f=feedToOrderForGroup(g);if(f)L.push(`- **To clean-out ${arD(f.end)}:** birds need ${arT(f.needExp)} (forecast); in silos ${arT(f.stock)} + booked ${arT(f.booked)} → ${f.expected>0?'order '+arT(f.expected)+' more':'about '+arT(f.leftoverExp)+' left over'}`);}catch(e){}
      try{const st=starterSiloStatus(g);if(st)L.push(`- **Starter silo for the next batch:** ${({pick:'not chosen yet',ready:'empty and ready',ontrack:'on track to be empty '+arD(st.emptyOn),action:(st.late?'too full — open it now':'open it by '+arD(st.openBy))+' ('+arT(st.kg)+' in it)',noreading:'no reading to check',watch:'empty but other feed is booked into it'})[st.state]||st.state}`);}catch(e){}
      out.push(...L,'');
      // day by day
      const rows=[];for(let i=-2;i<=10;i++){const D=addDays(today,i);let bal=null;try{bal=balanceOnEndOfDay(g,D);}catch(e){}const p=plan?siloPlanOn(plan,D):null;
        rows.push([arD(D)+(i===0?' (today)':''),arT(deliveriesKgOnAll(g,D)),arT(groupDailyFeedOn(sh,D)),bal==null?'':bal<0?`empty (short ${arT(-bal)})`:arT(bal),p&&p.kg&&dateOnly(p.date).getTime()===D.getTime()?p.kg.map(arT).join(' / '):'',readingOnDate(g,iso(D))?'reading':'']);}
      out.push('**Day by day (end of day; past days worked back from the latest reading)**','',arTable(['Day','Delivered','Eaten (forecast)','Feed left',`Silo ${siloNumber(g,1)} / ${siloNumber(g,2)} / ${siloNumber(g,3)}`,'Note'],rows),'');
      const hist=readingsSorted(g).slice(-7).reverse();
      if(hist.length)out.push('**Last 7 readings**','',arTable(['Date','Time',`Silo ${siloNumber(g,1)}`,`Silo ${siloNumber(g,2)}`,`Silo ${siloNumber(g,3)}`,'Total','Open'],hist.map(x=>[arD(x.date),x.time==='am'?'morning':'evening',...[1,2,3].map(n=>x['silo'+n+'Rings']==null?'off':x['silo'+n+'Rings']===0?'cone':x['silo'+n+'Rings']+' r'),arT(readingTotalKg(x)),(x.open||[]).map(n=>'Silo '+siloNumber(g,n)).join(', ')])),'');
    });
    out.push('"Feed left" includes the reading-accuracy setting ('+Math.round(siloConfidence()*100)+'% of what was read). A silo reading counts the highest window that still shows feed as a full ring, so readings are good to about ±4 t.','');
  });

  // 6. Feed loads
  safe('Feed loads',()=>{
    out.push(H('Feed loads (last 14 days and next 21 days)'),'');
    const from=addDays(today,-14),to=addDays(today,21);
    const ls=farmLoads.filter(l=>l.date&&dateOnly(l.date)>=from&&dateOnly(l.date)<=to).sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
    out.push(arTable(['Date','Feed','Planned','Docket weight','Docket no.','Received','Goes to'],ls.map(l=>[arD(l.date)+(iso(l.date)===T?' (today)':''),feedTypeLabel(l.feedType),arT(l.plannedKg),l.actualKg!=null?arT(l.actualKg):'',l.docket||'',
      loadReceived(l)?'yes':dateOnly(l.date)<today?'NOT ticked':'not yet',
      [1,2,3,4].filter(g=>Number(l.splitKg&&l.splitKg[g])>0).map(g=>`${pairLabel(g)} ${arT(l.splitKg[g])}${loadSilosFor(l,g).length?' into Silo '+loadSilosFor(l,g).map(n=>siloNumber(g,n)).join('+'):''}`).join('; ')])),'');
  });

  safe('Feed plan',()=>{
    const fp=typeof feedPlan==='function'?feedPlan():null;if(!fp)return;
    out.push(H('Feed plan by type (ordered vs the integrator quota)'),'');
    const types=['starter','grower','finisher','withdrawal'];
    const rows=fp.pairs.map(g=>[pairLabel(g),arN(fp.rows[g].placed),...types.map(t=>{const x=fp.rows[g][t];return `${arT(x.ordered)}${x.quota!=null?' of '+arT(x.quota):''}${x.still>0?' · still '+arT(x.still):' · done'}`;}),feedTypeLabel(fp.next[g])]);
    rows.push(['Farm','',...types.map(t=>{const x=fp.farm[t];return `${arT(x.ordered)}${x.quota!=null?' of '+arT(x.quota):''}${x.still>0?' · still '+arT(x.still):''}`;}),'']);
    out.push(arTable(['Pair','Birds placed','Starter','Grower','Finisher','Withdrawal (to clean-out)','Next type to order'],rows),'');
    out.push(`Quota per bird placed: Starter ${feedQuotaPerBird('starter')} kg, Grower ${feedQuotaPerBird('grower')} kg, Finisher ${feedQuotaPerBird('finisher')} kg; orders go in 60 t trucks, and no extra truck is booked for a farm-wide shortfall under ${QUOTA_SLACK_KG/1000} t (withdrawal makes it up). Loads still to order: ${types.map(t=>`${feedTypeLabel(t)} ${fp.left[t]}`).join(', ')}. Withdrawal "still" is what the birds need to clean-out after the other types${fp.carry?`; the farm row includes ${arT(fp.carry)} carried over from last batch`:''}.`,'');
  });

  // 7. Tasks, crew, reports, prep
  safe('Tasks',()=>{
    out.push(H('Tasks and crew'),'');
    if(!tk){out.push('_Tasks were not loaded on this device when the report was made._','');return;}
    const row=t=>[t.date?arD(t.date):'',t.time||'',t.name,(t.who||[]).join(', ')||'not assigned',t.done?'done':'open',t.high?'high':''];
    out.push(`**Overdue (${tk.overdue.length})**`,'',arTable(['Due','Time','Task','Who','Status','Priority'],tk.overdue.map(row)),'');
    out.push(`**Today (${tk.today.length}, ${tk.today.filter(t=>t.done).length} done)**`,'',arTable(['Date','Time','Task','Who','Status','Priority'],tk.today.map(row)),'');
    out.push('**Next 14 days**','',arTable(['Date','Time','Task','Who','Status','Priority'],tk.next.map(row)),'');
    if(tk.doneWeek)out.push(`Jobs done in the last 7 days: ${tk.doneWeek.done} of ${tk.doneWeek.total}.${tk.routineMissed?` Daily routine checks missed: ${tk.routineMissed}.`:''}`,'');
  });
  // Readings typed into tasks (2026-12-14, js/readings.js): water checks, vehicle pre-checks…
  safe('Readings',()=>{
    if(!tk||!(tk.readings||[]).length)return;
    out.push(H('Task readings (numbers typed into tasks)'),'');
    out.push('The latest day each task with readings was done (last 45 days). "Change" is how much a meter, hours or odometer went up since the reading before. Out of range = outside the normal range the manager set on the task.','');
    const f=v=>v==null?'':RD.fmt(v);
    const rows=[];tk.readings.forEach(g=>g.list.forEach((r,i)=>rows.push([i?'':`${g.task}${g.done?'':' (open)'}`,i?'':arD(new Date(g.date+'T12:00:00')),r.n,r.v==null?'not typed yet':f(r.v)+(r.u?' '+r.u:''),r.prev==null?'':f(r.prev)+(r.prevDate?' ('+arD(new Date(r.prevDate+'T12:00:00'))+')':''),r.delta==null?'':(r.delta>=0?'+':'')+f(r.delta),r.range,r.out?(r.out==='lo'?'BELOW normal':'ABOVE normal'):''])));
    out.push(arTable(['Task','Day','Reading','Value','Last time','Change','Normal range','Out of range'],rows),'');
  });
  safe('Reports',()=>{
    if(!tk)return;
    out.push(H('Problem reports and maintenance'),'');
    out.push(arTable(['Reported','Problem · place','By','Status','Urgent','Notes'],tk.reports.map(r=>[r.created?arD(r.created):'',r.label,r.by,r.status,r.urgent?'yes':'',[r.notes,r.managerNotes].filter(Boolean).join(' — ')])),'');
    if(tk.recurring&&tk.recurring.length)out.push('Reported more than once this month: '+tk.recurring.map(r=>`${r.label} (${r.n}×)`).join(', ')+'.','');
  });
  safe('Shed prep',()=>{
    const prep=tk&&tk.prep||[];if(!prep.length)return;
    out.push(H('Shed prep for the next batch'),'');
    out.push(arTable(['Shed','Done','Chicks in','Still to do','Notes'],prep.map(p=>[`Shed ${p.shed}`,`${p.done} of ${p.total}`,p.chicks?arD(new Date(p.chicks+'T12:00:00')):'',(p.left||[]).join(', '),(p.notes||[]).join('; ')])),'');
  });

  safe('Placement',()=>{
    const rows=[];(farmData.sheds||[]).forEach(s=>{if(!s.placementDate)return;let st=null,dk=null;try{dk=dkNorm(s.docket);st=dkStats(s.docket);}catch(e){}
      rows.push([`Shed ${s.id}`,arD(s.placementDate),arN(s.initialPopulation),dk&&dk.no||'',dk&&dk.breed||'',st&&st.doc?st.doc.toFixed(1)+' g':(s.chickWeightKg?(Number(s.chickWeightKg)*1000).toFixed(1)+' g':''),st&&st.age?st.age.toFixed(1)+' wk':'',st&&st.n?String(st.n):'',dk&&dk.doa!=null?arN(dk.doa):'']);});
    if(!rows.length)return;
    out.push(H('Placement (chick dockets)'),'',arTable(['Shed','Placed','Birds','Docket no.','Breed','Chick weight (DOC)','Parent flock age','Donor flocks','Dead on arrival'],rows),'');
  });
  safe('Next batch',()=>{
    const list=typeof pwRunningList==='function'?pwRunningList():[];const n=list.length>1?list[list.length-1]:null;if(!n||n.key===batch)return;
    out.push(H(`Next batch (${n.key})`),'');
    const rows=(farmData.sheds||[]).map(s=>{const row=(n.rows||[]).find(x=>x.id===s.id);const outD=s.placementDate&&typeof shedOutDate==='function'?shedOutDate(s):null;
      return [`Shed ${s.id}`,outD?arD(outD):'',row&&row.place?arD(row.place):'not set',row&&row.place&&outD?mgrDays(outD,row.place)+' days':''];});
    out.push(arTable(['Shed','Birds out (this batch)','Next placement','Days empty'],rows),'');
  });
  safe('Forecast trend',()=>{
    const log=batchProjectionLog().slice(-14);if(log.length<2)return;
    out.push(H('How the forecast has moved (last 14 days)'),'',arTable(['Day','Cfcr2.45','FCR','Avg weight','Avg age','Livability','Total feed'],log.slice().reverse().map(x=>[x.d,x.cfcr!=null?x.cfcr.toFixed(3):'',x.fcr!=null?x.fcr.toFixed(3):'',x.alw!=null?x.alw.toFixed(3)+' kg':'',x.age!=null?x.age.toFixed(1):'',x.liv!=null?x.liv.toFixed(2)+'%':'',x.feed!=null?arT(x.feed):''])),'');
  });

  // 10. Week ahead and weather
  safe('Week ahead',()=>{
    out.push(H('Week ahead'),'');
    out.push(arTable(['Day','What\'s on'],(d&&d.week||[]).map(w=>[arD(w.date),w.ev.map(e=>e.t).join(', ')||'nothing booked'])),'');
    const wx=tk&&tk.wx||d&&d.wx||[];
    if(wx.length)out.push('**Weather**','',arTable(['Day','Max / min','Sky','Rain','Wind','Alerts'],wx.map(w=>[arD(new Date(w.date+'T12:00:00')),`${w.maxT} / ${w.minT}`,w.label,w.rain!=null?Math.round(w.rain)+'%':'',w.wind!=null?Math.round(w.wind)+' km/h':'',(w.alerts||[]).join(', ')])),'');
  });

  // 11. Batches and history
  safe('Batches',()=>{
    out.push(H('Batches and farm history'),'');
    const list=typeof pwRunningList==='function'?pwRunningList():[];
    if(list.length)out.push(...list.map(b=>`- **${b.key}**${b.key===batch?' (current)':''}: ${b.placedNow} of ${b.planned} sheds placed${b.firstPlace?', placements '+arD(b.firstPlace)+(b.lastPlace&&+b.lastPlace!==+b.firstPlace?' – '+arD(b.lastPlace):''):''}${b.firstOut?', clean-outs '+arD(b.firstOut)+(b.lastOut&&+b.lastOut!==+b.firstOut?' – '+arD(b.lastOut):''):''}`),'');
    const h=(typeof farmHistory==='function'?farmHistory():[]).slice().sort((a,b)=>String(b.endDate).localeCompare(String(a.endDate))).slice(0,6);
    if(h.length)out.push(arTable(['Batch','Ended','Placed','Picked up','Avg weight','FCR','Cfcr2.45','Livability','Avg age'],h.map(r=>{const k=historyKpis(r)||{};return [r.batch,r.endDate,arN(r.placed),arN(r.picked),k.alw?Number(k.alw).toFixed(3)+' kg':'',k.fcr?Number(k.fcr).toFixed(3):'',k.cfcr?Number(k.cfcr).toFixed(3):'',k.livability?Number(k.livability).toFixed(1)+'%':'',r.avgAge?Number(r.avgAge).toFixed(1):''];})),'');
  });

  safe('Settings',()=>{
    out.push(H('Farm settings the forecasts use'),'');
    const dens=predState.densityGlobal||DEFAULT_DENSITY_GLOBAL,L=[];
    L.push(`- Growth standard: ${stdName()}; target weight (whole farm): ${farmTargetKg().toFixed(2)} kg; final-catch uplift ${Math.round((finalUpliftFactor()-1)*100)}%`);
    L.push(`- Density: thin at ${dens.triggerDensity} kg/m², down to ${dens.targetDensity} kg/m², max ${dens.maxDensity} kg/m², up to ${dens.targetPickups} pickups a shed; floor ${arN(FIXED_FLOOR_AREA_M2)} m² a shed`);
    L.push(`- Silo reading accuracy: plan as if the silos hold ${Math.round(siloConfidence()*100)}% of what was read; safety stock ${siloSafetyDays()} day(s) of feed`);
    L.push(`- Deliveries usually arrive: ${deliveryTimingEarly()?'early morning (before the morning reading)':'during the day (after the morning reading)'}; a load ticked Received after a reading was saved counts as after it`);
    try{L.push(`- Feed warning: ${feedWarnDays()} days before a pair runs low`);}catch(e){}
    L.push(`- Feed is turned off the day before each shed's last pickup (or clean-out), at ${feedOffLabel()} — never before a thinning pickup; that day's feed counts only until then`);
    try{L.push(`- Integrator feed quota per bird placed: Starter ${feedQuotaPerBird('starter')} kg, Grower ${feedQuotaPerBird('grower')} kg, Finisher ${feedQuotaPerBird('finisher')} kg (orders in 60 t trucks)`);}catch(e){}
    out.push(...L,'');
  });
  out.push(H('Words used in this report'),'',
    '- **Pair:** two sheds sharing 3 silos (Sheds 1–2 use Silos 1–3, Sheds 3–4 Silos 4–6, Sheds 5–6 Silos 7–9, Sheds 7–8 Silos 10–12).',
    '- **Thinning:** a pickup that takes part of a shed; the **final** pickup empties it, then **clean-out**.',
    '- **Pickup date:** the kill-sheet date; the birds are caught the evening before.',
    '- **FCR:** feed eaten ÷ live weight sent. **Cfcr2.45:** FCR corrected to a 2.45 kg bird (FCR − (average weight − 2.45) × 0.27), so batches with different weights compare fairly.',
    '- **PEF:** livability % × average weight kg ÷ (average age × FCR) × 100. Higher is better.',
    '- **Livability:** birds picked up ÷ birds placed. **DOC:** day-old chick weight.',
    '- **Days behind/ahead:** how many days younger or older a bird of this weight would be on the standard.',
    '- **Ring reading:** each silo is a cone (10 t) and 5 rings (8 t each); the manager reads the highest window still showing feed.',
    '- **Open / Closed / Held silo:** open = the birds eat from it; closed = has feed, used next; held = feed kept back (e.g. the last batch\'s leftover): counted as stock, not eaten until it opens.','');
  // v369: how fresh each source is, and a contents list, right under the title
  const fr=[];
  try{if(skov.now&&skov.now.at)fr.push(`SKOV (dead, culls, water, climate) read ${skov.now.day===T?'today':arD(new Date(skov.now.day+'T12:00:00'))} at ${fmt12(new Date(skov.now.at))}`);else fr.push('SKOV: no reading loaded');}catch(e){}
  try{const rr=[1,2,3,4].map(g=>{const r=latestReading(g);return r?`${pairLabel(g)} ${arD(r.date)} ${readingIsMorning(r)?'morning':'evening'}`:null;}).filter(Boolean);if(rr.length)fr.push('Latest silo readings: '+rr.join(' · '));}catch(e){}
  try{const lw=(farmData.sheds||[]).filter(s=>s.placementDate&&!s.closed&&dateOnly(s.placementDate)<=today).map(s=>{let best=null;const tc=s.targetCurve||{};TARGET_DAYS.forEach(dd=>{if(Number(tc[dd])>0&&(!best||dd>best))best=dd;});(s.inYardSamples||[]).forEach(x=>{if(x.date&&x.avgWeightKg>0){const a=sampleAge(s,x);if(!best||a>best)best=a;}});return `Shed ${s.id} ${best!=null?'day '+best:'none'}`;});if(lw.length)fr.push('Last shed weighing: '+lw.join(' · '));}catch(e){}
  try{const lm=(farmData.sheds||[]).filter(s=>s.placementDate&&!s.closed&&s.mortalityUpdatedAt).map(s=>dateOnly(s.mortalityUpdatedAt)).sort((a,b)=>a-b)[0];if(lm)fr.push('Mortality totals entered up to '+arD(lm)+' (oldest shed)');}catch(e){}
  if(tk)fr.push('Tasks, problem reports and weather from Tasks, loaded with this report');
  const heads=out.filter(l=>/^## \d+\. /.test(l)).map(l=>l.slice(3));
  const intro=['**How fresh the data is**','',...fr.map(x=>'- '+x),'','**Contents:** '+heads.join(' · '),''];
  const at=out.findIndex(l=>/^## 1\. /.test(l));if(at>0)out.splice(at,0,...intro);
  out.push('---','_Made by ProdWise for reading only. To change anything, the manager uses the app; this file is replaced when the farm changes._');
  return out.join('\n');
}

// ── Send it to the sync server (only when changed, at most every 10 minutes) ──
let aiRepTimer=null,aiRepBusy=false;
function aiRepHash(s){let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return String(h>>>0);}
function aiRepStoreKey(){return 'pw-airep-'+String(syncFarmName||'').toLowerCase();}
function aiRepState(){try{return JSON.parse(localStorage.getItem(aiRepStoreKey())||'{}')||{};}catch(e){return {};}}
function aiRepSave(x){try{localStorage.setItem(aiRepStoreKey(),JSON.stringify(x));}catch(e){}}
function scheduleAiReport(ms){clearTimeout(aiRepTimer);aiRepTimer=setTimeout(()=>publishAiReport(false),ms==null?20000:ms);}
// SKOV and shed-card data the report reads (each has its own cache, so this is cheap when called often)
async function arLoadSkov(){
  if(typeof skovOn!=='function'||!skovOn())return;
  const t=(p,ms)=>Promise.race([p,new Promise(r=>setTimeout(r,ms))]);
  const jobs=[];
  if(!skov.now&&typeof skovRefresh==='function'&&!skov.busy)jobs.push(skovRefresh(false));
  if(typeof skovLoadWater==='function')jobs.push(skovLoadWater());
  if(typeof scLoad==='function')jobs.push(scLoad());
  if(typeof scLoadClimate==='function')jobs.push(scLoadClimate());
  await t(Promise.allSettled(jobs),20000);
}
async function publishAiReport(force){
  if(aiRepBusy||!syncFarmName||!farmData||!navigator.onLine||!window.FarmKey)return null;
  const st=aiRepState();if(st.off&&st.offDay===iso(mgrToday())&&!force)return null;   // no link on this farm: asked again the next day
  if(!force&&st.at&&Date.now()-st.at<AIREP_MIN_GAP_MS){scheduleAiReport(AIREP_MIN_GAP_MS-(Date.now()-st.at)+1000);return null;}
  aiRepBusy=true;
  try{if(typeof rsTasksReady==='function'&&!rsTasksReady()&&typeof pwEnsureTasksFrame==='function'){pwEnsureTasksFrame(()=>{});await rsWaitTasks(15000);}}catch(e){}
  try{await arLoadSkov();}catch(e){}
  aiRepBusy=false;
  let md='';try{md=aiReportMd();}catch(e){return null;}if(!md)return null;
  const body=md.replace(/^- \*\*Made:\*\*.*$/m,''),h=aiRepHash(body);
  if(!force&&st.hash===h&&st.day===iso(mgrToday()))return null;
  aiRepBusy=true;
  try{const r=await FarmKey.action('manage',{farm:syncFarmName,op:'aiReport',md,day:iso(mgrToday())});const j=r&&r.j;
    if(r&&(r.status===401||r.status===403)){aiRepSave({off:true,offDay:iso(mgrToday())});return null;}   // not a signed-in manager device: try again tomorrow
    if(j&&j.ok){aiRepSave(j.on===false?{off:true,offDay:iso(mgrToday())}:{hash:h,day:iso(mgrToday()),at:Date.now()});return j;}
    return null;}
  catch(e){return null;}finally{aiRepBusy=false;}
}
// Save the same report to this device (Settings › Sync & cloud › AI read-only link)
async function downloadAiReport(){
  try{if(typeof rsTasksReady==='function'&&!rsTasksReady()&&typeof pwEnsureTasksFrame==='function'){showToast('Getting Tasks ready…');pwEnsureTasksFrame(()=>{});await rsWaitTasks(15000);}}catch(e){}
  try{await arLoadSkov();}catch(e){}
  const md=aiReportMd();if(!md){showToast('No farm loaded yet.',true);return;}
  const name=`${sanitizeUserFarmName(syncFarmName||'farm')}-report-${iso(mgrToday())}.md`;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([md],{type:'text/markdown'}));a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);showToast('Report saved: '+name);
}
// When: after any farm save (and silo/load saves), on start, and every 15 minutes while open
if(typeof saveState==='function'){const arSave0=saveState;saveState=function(){const r=arSave0.apply(this,arguments);scheduleAiReport();return r;};}
if(typeof saveSiloData==='function'){const arSilo0=saveSiloData;saveSiloData=function(){const r=arSilo0.apply(this,arguments);scheduleAiReport();return r;};}
if(typeof saveFarmLoads==='function'){const arLoads0=saveFarmLoads;saveFarmLoads=function(){const r=arLoads0.apply(this,arguments);scheduleAiReport();return r;};}
window.addEventListener('load',()=>scheduleAiReport(15000));
setInterval(()=>{if(document.visibilityState==='visible')scheduleAiReport(1000);},15*60e3);
