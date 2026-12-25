// ── Pair page › Sheds: Overview and Growth in one tab (approved mockup, 2026-12-11) ──
// Canvas: https://claude.ai/artifact/XEbJHxhyucofRTnoHq1mME
// Per shed: header (day, clean-out, growth chip, SKOV read time), four tiles (weight, birds, mortality, water vs the
// Guide — density when there's no SKOV water), ONE chart with a Weight | Water switch, the in-yard weights as small
// boxes, and More (kill sheets, pickups, clean-out, density, extra readings, daily table). Pair level: the finish
// numbers in the header, this pair's jobs as small buttons in the tab row, Day by day folded at the bottom.
// Phone: a Shed 1 | Shed 2 switch shows one shed at a time. Every edit goes through the same code as before.
const PS_KEY='pw-pair-sheds';
let psState=(()=>{try{const v=JSON.parse(localStorage.getItem(PS_KEY)||'{}');return v&&typeof v==='object'?v:{};}catch(e){return {};}})();
psState.chart=psState.chart||{};psState.phone=psState.phone||{};psState.more=psState.more||{};psState.days=psState.days||{};
function psSave(){try{localStorage.setItem(PS_KEY,JSON.stringify({chart:psState.chart,phone:psState.phone,days:psState.days}));}catch(e){}}
const psN=v=>Number(v).toLocaleString('en-US');
function psIcon(d,s){return `<svg viewBox="0 0 24 24" width="${s||16}" height="${s||16}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;}
const PS_EDIT='M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',PS_CHEV='m9 6 6 6-6 6',PS_LIST='M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01';

// The finish numbers for the pair header (the old "Where the pair will finish" card)
function psFinishHtml(g){
  if(pairFinished(g)&&typeof pdFinHtml==='function')return pdFinHtml(g);   // finished: the real result (js/pairdone.js)
  let gp=null;try{gp=computeGroupPredictions(g);}catch(e){}
  if(!gp||!gp.hasData)return '';
  return `<div class="ps-fin" title="Where the pair will finish: Cfcr2.45, FCR, average weight, livability, PIF"><span>Pair will finish</span><b>${gp.cfcr.toFixed(3)}</b><span>Cfcr</span><span>FCR <strong>${gp.fcr.toFixed(3)}</strong></span><span>${gp.avgWeight.toFixed(2)} kg</span><span>${gp.livability.toFixed(1)}% liv.</span></div>`;
}
// This pair's jobs as small buttons (the mortality one is left out while SKOV fills it in)
function psNeedsHtml(g){
  let needs=[];try{needs=typeof pairNeeds==='function'?pairNeeds(g):[];}catch(e){}
  if(typeof skovOn==='function'&&skovOn())needs=needs.filter(n=>n.act!=='data-mgr-mort');
  return needs.map(n=>`<button type="button" class="ps-need ${n.tone==='bad'?'bad':'warn'}" ${n.act} title="${escapeAttr(n.title+' — '+n.sub)}">${escapeHtml(n.title)}<span>${escapeHtml(n.sub)}</span></button>`).join('');
}
function psTile(k,v,sub,cls,title){return `<div class="ps-tile${cls?' '+cls:''}"${title?` title="${escapeAttr(title)}"`:''}><span class="ps-tk">${k}</span><b>${v}</b><span class="ps-ts">${sub}</span></div>`;}
function psShedCardHtml(s,g,both){
  const today=mgrToday(),age=ageInDays(s,today),live=Math.max(0,liveAtStartOfDay(s,today)),placed=Number(s.initialPopulation)||0;
  const mort=Math.max(0,Number(s.mortality)||0),picked=totalPicked(s),closed=!!s.closed;
  let kg=null;try{const f=forecastWeightModeAware(s,today);kg=f&&f.kg!=null?f.kg:null;}catch(e){}
  const std=stdWeightKg(age),dv=kg!=null?daysVsTarget(age,kg):null,sev=dv!=null?daysBehindSeverity(dv):'';
  const sk=typeof skovShedNow==='function'?skovShedNow(s.id):null;
  const skOn=typeof skovOn==='function'&&(skovOn()||!!(typeof skov!=='undefined'&&skov.now));
  // tiles (the weight is the one the curve below shows: lined up with the latest plant weight)
  const wk=typeof gcEst==='function'&&!closed?gcEst(s,age)||kg:kg;
  const wTile=psTile('Weight',wk!=null?wk.toFixed(2)+' kg':'—',wk!=null?`${wk-std>=0?'+':'−'}${Math.abs(wk-std).toFixed(2)} vs std`:'no weight yet',sev==='bad'?'bad':sev==='warn'?'warn':kg!=null?'ok':'',`Forecast weight today against ${stdName()} (${std.toFixed(2)} kg at day ${age})`);
  const bTile=psTile('Birds now',psN(live),picked?psN(picked)+' thinned':`${psN(placed)} placed`,'',`${psN(placed)} placed · ${psN(picked)} picked up · ${psN(mort)} dead + culled`);
  let todayDC='';if(sk&&typeof skovTodayRow==='function'){const t=skovTodayRow(s.id);if(t.d!=null||t.c!=null)todayDC=` · <strong>+${(t.d||0)+(t.c||0)} today</strong>`;}
  const mTile=psTile('Mortality',placed>0?(mort/placed*100).toFixed(2)+'%':'—',`${psN(mort)}${todayDC}`,'',sk?`Dead ${psN(sk.dead)} + culled ${psN(sk.culled)} (SKOV) of ${psN(placed)} placed`:`${psN(mort)} dead + culled of ${psN(placed)} placed`);
  let fTile;
  if(sk&&sk.water24!=null){
    const ml=skovGuideMl(age),gl=Math.round(live*ml/1000),pct=gl>0?Math.round(sk.water24/gl*100):null,tone=pct!=null?skovWaterTone(pct):'';
    fTile=psTile('Water 24 h',psN(Math.round(sk.water24))+' L',pct!=null?pct+'% of Guide':'no Guide figure',tone==='ok'?'ok':tone?tone+' fill':'',`Water meter 1, last 24 h. Guide ${psN(gl)} L = ${psN(live)} birds × ${ml} ml (Ross 308, day ${age})${sk.waterY!=null?` · yesterday ${psN(Math.round(sk.waterY))} L`:''}`);
  }else{
    const x=typeof shedDensityNow==='function'?shedDensityNow(s,today,live):null,t=x?shedDensityTone(x):'';
    fTile=psTile('Density now',x?x.d.toFixed(1)+' kg/m²':'—',x?'thin at '+x.trig:'no weight yet',t?t+' fill':'',x?`${psN(live)} birds × ${x.w.toFixed(2)} kg ÷ ${psN(FIXED_FLOOR_AREA_M2)} m²`:'');
  }
  // header
  const clean=s.cleanoutDate?' · clean-out '+fmtShortNoYear(s.cleanoutDate).replace(/ \w+$/,''):'';
  const head=`<div class="ps-head"><h2>Shed ${s.id}</h2><span class="ps-sub">day ${age}${escapeHtml(clean)}</span><span class="ps-grow"></span>${closed?csChipHtml(s.id):pairGrowthChip(s,today)}${skOn&&typeof skovReadChip==='function'?skovReadChip():''}</div>`;
  // chart: Weight | Water
  const view=skOn&&(psState.chart[s.id]==='water'||psState.chart[s.id]==='hour')?psState.chart[s.id]:'weight';
  const seg=skOn?`<div class="ps-seg" role="group" aria-label="Shed ${s.id} chart"><button type="button" class="${view==='weight'?'on':''}" data-ps-chart="${s.id}|weight" aria-pressed="${view==='weight'}" title="Weight against ${escapeAttr(stdName())}">Weight</button><button type="button" class="${view==='water'?'on':''}" data-ps-chart="${s.id}|water" aria-pressed="${view==='water'}" title="Water a day against the Guide (birds × Ross 308 water)">Water</button><button type="button" class="${view==='hour'?'on':''}" data-ps-chart="${s.id}|hour" aria-pressed="${view==='hour'}" title="Water per hour, last 24 hours, with the lights-off hours">Hourly</button></div>`:'';
  const chart=view==='water'?skovWaterChartSvg(s):view==='hour'&&typeof skovHourChartHtml==='function'?skovHourChartHtml(s):growthChartSvg(s);
  // in-yard weights, small boxes (the same inputs as before)
  const tc=s.targetCurve||{},bias=shedBiasFactor(s);
  const iy=TARGET_DAYS.map(d=>{const v=Number(tc[d]),filled=v>0,sd=stdWeightKg(d)/bias,due=!filled&&age>=d;
    const dd=filled?daysVsTarget(d,v*bias):null,tone=dd!=null?daysBehindSeverity(dd):'';
    return `<label class="ps-iy${filled?' filled':''}${due?' due':''}${tone==='bad'||tone==='warn'?' '+tone:''}" title="Day ${d} in-yard weight (shed scale) · standard ${sd.toFixed(3)} kg${dd!=null?` · ${Math.abs(dd)<0.5?'on standard':(dd>0?'+':'−')+Math.abs(dd).toFixed(1)+' days'}`:''}"><span>Day ${d}</span><input type="number" step="0.001" min="0" inputmode="decimal" placeholder="${due?'add':sd.toFixed(2)}" value="${filled?v.toFixed(3):''}" data-target-shed="${s.id}" data-target-day="${d}" aria-label="Shed ${s.id} in-yard weight day ${d}, kg"></label>`;}).join('');
  const open=!!psState.more[s.id];
  const editOpen=typeof skovTypeOpen!=='undefined'&&skovTypeOpen===String(s.id);
  const foot=`<div class="ps-foot"><span class="ps-k">In-yard</span>${iy}
    <span class="ps-grow"></span>
    <button type="button" class="ps-ic${editOpen?' on':''}" data-skov-type="${s.id}" title="${skOn?'Type the total morts by hand (only if SKOV can’t be reached)':'Type this shed’s total morts (dead + culled)'}" aria-label="Edit morts for Shed ${s.id}">${psIcon(PS_EDIT,14)}</button>
    <button type="button" class="ps-more" data-ps-more="${s.id}" aria-expanded="${open}" title="${open?'Hide':'Show'} kill sheets, pickups, clean-out and the daily table">More${psIcon(PS_CHEV,14)}</button></div>`;
  // More: what the old Overview card kept behind its disclosure, plus the Growth extras
  let more='';
  if(open){
    const done=(s.pickups||[]).filter(p=>p.date&&dateOnly(p.date)<=today&&!p.weightEstimated&&Number(p.birds)>0&&Number(p.totalWeightKg)>0).sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
    const last=done[done.length-1],coming=mgrComingPickups(s);
    const loggedFinal=(s.pickups||[]).find(p=>p.isFinal&&p.date&&dateOnly(p.date)<=today);
    const finalP=coming.length?coming[coming.length-1]:loggedFinal?{date:dateOnly(loggedFinal.date),birds:Number(loggedFinal.birds)||0,planned:false}:null;
    const next=coming.length>1?coming[0]:null;
    let out=null;if(s.cleanoutDate){try{const l=typeof gcModel==='function'?(gcModel(s)||{}).last:null;if(l)out=l.kg;else{const co=shedCleanoutInfo(s,today);out=co&&co.finalKg>0?co.finalKg:null;}}catch(e){}}
    const row=(k,v)=>`<div class="ps-row"><span>${k}</span><b>${v}</b></div>`;
    const x=typeof shedDensityNow==='function'?shedDensityNow(s,today,live):null;
    const samples=s.inYardSamples||[];
    more=`<div class="ps-morebox">
      ${row('Last kill sheet',last?`${(last.totalWeightKg/last.birds).toFixed(2)} kg · ${escapeHtml(fmtShortNoYear(last.date))}, day ${pickupAge(s,last)}`:'None yet')}
      ${row('Next pickup',next?`${escapeHtml(fmtShortNoYear(next.date))} · ${psN(next.birds)} birds`:'—')}
      ${row(finalP&&finalP.planned?'Final pickup (plan)':'Last pickup',finalP?`${escapeHtml(fmtShortNoYear(finalP.date))} · ${psN(finalP.birds)} birds`:'Not planned yet')}
      ${row('Clean-out',s.cleanoutDate?`${escapeHtml(fmtShortNoYear(s.cleanoutDate))} · day ${ageInDays(s,dateOnly(s.cleanoutDate))}${out!=null?` · about ${out.toFixed(2)} kg`:''}`:'Not set')}
      ${sk&&sk.water24!=null&&x?row('Density now',`${x.d.toFixed(1)} kg/m² · thin at ${x.trig}`):''}
      ${samples.length?`<div class="gr2-extra">${samples.map((q,i)=>`<span class="gr2-x"><b>Day ${sampleAge(s,q)}</b> ${q.avgWeightKg.toFixed(3)} kg${q.isOfficial?' <em>plant</em>':''}<button type="button" data-sample-edit="${s.id}|${i}" title="Edit this reading" aria-label="Edit">✎</button><button type="button" data-sample-delete="${s.id}|${i}" title="Delete this reading" aria-label="Delete">✕</button></span>`).join('')}</div>`:''}
      <div class="ps-links"><button type="button" class="ps-link" data-sample-add="${s.id}" title="Add an in-yard reading for a day other than 7, 14, 21 or 28">+ Extra reading day</button><button type="button" class="ps-link" data-gd-open="${g}|${s.id}" title="Day-by-day weight, feed and birds for this shed">Daily table ›</button></div></div>`;
  }
  const hidePhone=both&&String(psPhoneShed(g))!==String(s.id);
  return `<section class="ps-card${closed?' is-closed':''}${hidePhone?' ps-off':''}" id="pair-shed-${s.id}" style="--pc:var(--pair${g})">
    ${head}${typeof closeBannerHtml==='function'?closeBannerHtml(s):''}
    <div class="ps-tiles">${wTile}${bTile}${mTile}${fTile}</div>
    ${skOn&&typeof skovCheckHtml==='function'?skovCheckHtml(s):''}${editOpen&&typeof skovTypeBoxHtml==='function'?skovTypeBoxHtml(s):''}
    <div class="ps-chart" id="pred-shed-card-${s.id}">${seg}${chart}${view==='weight'&&typeof autoScaleLineHtml==='function'?autoScaleLineHtml(s):''}</div>
    ${skOn&&!closed&&typeof skovHeatBtnHtml==='function'?skovHeatBtnHtml(s):''}${foot}${more}</section>`;
}
function psPhoneShed(g){const sheds=shedsForGroup(g).filter(s=>s.placementDate);const want=psState.phone[g];return sheds.some(s=>String(s.id)===String(want))?want:(sheds[0]&&sheds[0].id);}
function pairShedsHtml(g){
  const sheds=shedsForGroup(g).filter(s=>s.placementDate);
  if(!sheds.length)return `<div class="empty-card">${pairLabel(g)} has no birds yet.</div>`;
  const today=mgrToday(),both=sheds.length>1,cur=String(psPhoneShed(g));
  // The daily table shows by default (user, 2026-12-11), for the shed picked on a phone; ✕ hides it until the app reopens
  if(typeof growthDaily!=='undefined'&&!growthDaily[g])growthDaily[g]={open:true,shed:cur};
  const sw=both?`<div class="ps-switch" role="group" aria-label="Which shed">${sheds.map(s=>`<button type="button" class="${String(s.id)===cur?'on':''}" data-ps-phone="${g}|${s.id}" aria-pressed="${String(s.id)===cur}">Shed ${s.id} · day ${ageInDays(s,today)}</button>`).join('')}</div>`:'';
  const daysOpen=!!psState.days[g];
  const hist=typeof skovPairHistHtml==='function'?skovPairHistHtml(g,daysOpen?`<button type="button" class="ps-dayshide" data-ps-days="${g}" aria-expanded="true" title="Fold Day by day">Hide ${psIcon(PS_CHEV,14)}</button>`:''):'';
  const days=hist?(daysOpen?hist
    :`<button type="button" class="ps-days" data-ps-days="${g}" aria-expanded="false" title="Dead · culled and water, day by day, both sheds">${psIcon(PS_LIST,18)}<b>Day by day</b><span>dead · culled and water, both sheds</span><span class="ps-grow"></span>${psIcon(PS_CHEV,18)}</button>`):'';
  return `<div class="ps">${typeof pairLeftoverBannerHtml==='function'?pairLeftoverBannerHtml(g):''}${sw}<div class="ps-grid${both?'':' one'}">${sheds.map(s=>psShedCardHtml(s,g,both)).join('')}</div>${typeof growthDailyHtml==='function'?growthDailyHtml(g,sheds):''}${days}</div>`;
}
document.addEventListener('click',e=>{
  if(!e.target.closest)return;
  const c=e.target.closest('[data-ps-chart]');if(c){const [id,v]=c.dataset.psChart.split('|');psState.chart[id]=v;psSave();if(v==='water'&&typeof skovLoadWater==='function')skovLoadWater();if(v==='hour'&&typeof skovLoadHours==='function')skovLoadHours();render();return;}
  const p=e.target.closest('[data-ps-phone]');if(p){const [g,id]=p.dataset.psPhone.split('|');psState.phone[g]=id;psSave();if(typeof growthDaily!=='undefined'&&growthDaily[g]&&growthDaily[g].open)growthDaily[g].shed=id;render();return;}
  const m=e.target.closest('[data-ps-more]');if(m){const id=m.dataset.psMore;psState.more[id]=!psState.more[id];render();return;}
  const d=e.target.closest('[data-ps-days]');if(d){const g=d.dataset.psDays;psState.days[g]=!psState.days[g];psSave();render();return;}
});
