// ── Growth curve (2026-12-24, the user: 'redesign the curve so its more detailed and easy to identify. and add a button to
// expand it' → 'yes build it') ── Mock-up: https://claude.ai/artifact/Q4m1DK1SXHDEmkt8TZGTao
// The shed card shows the curve with a shape per kind of weight (in-yard circle, plant square, last pickup diamond); Expand
// opens a big one with a zoom on the pickups, any day's numbers and the weights the curve is made from. It only shows:
// nothing here is saved. The line ends on the pickup forecast (currentShedWeightEstimate, lined up with the latest plant
// weight) and the last pickup adds "Last pickup heavier", the same figure as the pickup's own estimate.
const gc={open:false,id:null,day:null,zoom:'all'};
const GC_LATE=28;   // Pickups view starts here
const gcKg=v=>v.toFixed(2)+' kg';
function gcEst(shed,d){
  const D=addDays(dateOnly(shed.placementDate),d);let e=null;
  try{e=currentShedWeightEstimate(shed,D);}catch(x){}
  if(!(e&&e.kg>0))try{e=forecastWeightModeAware(shed,D);}catch(x){}
  return e&&e.kg>0?e.kg:null;
}
function gcModel(shed){
  if(!shed||!shed.placementDate)return null;
  const place=dateOnly(shed.placementDate),age=Math.max(0,ageInDays(shed,dateOnly(new Date()))),bias=shedBiasFactor(shed);
  const pk=(shed.pickups||[]).filter(p=>p.date&&Number(p.birds)>0).map(p=>({d:pickupAge(shed,p),birds:Number(p.birds),kg:pickupAvgKg(p),real:!p.weightEstimated&&pickupAvgKg(p)>0,fin:!!p.isFinal})).filter(p=>p.d>0).sort((a,b)=>a.d-b.d);
  const real=pk.filter(p=>p.real),fin=pk.find(p=>p.fin)||(shed.closed?pk[pk.length-1]:null);
  // the last pickup: the logged one, else the clean-out day, else the last planned one
  let last=null;
  if(fin&&fin.real)last={d:fin.d,kg:fin.kg,real:true,birds:fin.birds};
  else{
    const plan=(shed.predictedPickups||[]).filter(p=>p.date).map(p=>ageInDays(shed,dateOnly(p.date))).sort((a,b)=>b-a)[0];
    const d=fin?fin.d:shed.cleanoutDate?ageInDays(shed,dateOnly(shed.cleanoutDate)):plan||null;
    if(d!=null&&d>=age){const base=gcEst(shed,d);if(base)last={d,base,kg:base*finalUpliftFactor(),real:false,birds:fin?fin.birds:null};}
  }
  const done=!!(last&&last.real),now=done?last.d:age,end=Math.max(now,last?last.d:age+7,7);
  let fit=null;try{fit=getShedGompertzFit(shed);}catch(e){}
  const own=[],std=[],band=[];
  // days already past: the curve, eased onto the latest plant weight, so the line has no step where the forecast starts
  const L=real[real.length-1],P=real[real.length-2],fL=L&&fit?gompertzWeightAt(fit,L.d):null,from=L?Math.max(0,P&&P.d<L.d?P.d:L.d-7):0;
  for(let d=0;d<=end;d++){
    std.push(stdWeightKg(d));let k=null;
    if(L&&d<=L.d&&fit){k=gompertzWeightAt(fit,d);if(k&&fL&&d>from)k*=1+(L.kg/fL-1)*(d-from)/(L.d-from);}
    else k=gcEst(shed,d);
    own.push(k);band.push(fit?gompertzBandFraction(fit,d):0.15);
  }
  const yard=[],tc=shed.targetCurve||{},grid=new Set();
  TARGET_DAYS.forEach(d=>{const v=Number(tc[d]);if(v>0){yard.push({d,v,kg:v*bias});grid.add(d);}});
  (shed.inYardSamples||[]).forEach(s=>{const d=s.date?sampleAge(shed,s):0;if(!(s.avgWeightKg>0)||d<=0||grid.has(d))return;yard.push({d,v:s.avgWeightKg,kg:s.isOfficial?s.avgWeightKg:s.avgWeightKg*bias,plant:!!s.isOfficial});});
  yard.sort((a,b)=>a.d-b.d);
  const coming=pk.filter(p=>!p.real&&p!==fin&&p.d>=age&&p.d<=end).map(p=>({...p,kg:own[p.d]})).filter(p=>p.kg);
  return {id:shed.id,place,age,now,end,done,own,std,band,yard,bias,plant:real.filter(p=>!(done&&p===fin)),coming,last,up:Math.round((finalUpliftFactor()-1)*100),none:!yard.length&&!real.length};
}
function gcSym(k,x,y,s){
  const X=x.toFixed(1),Y=y.toFixed(1),r=`x="${(x-s).toFixed(1)}" y="${(y-s).toFixed(1)}" width="${2*s}" height="${2*s}" rx="2"`;
  if(k==='yard')return `<circle class="gc-yard" cx="${X}" cy="${Y}" r="${s}"/>`;
  if(k==='plant')return `<rect class="gc-plant" ${r}/>`;
  if(k==='coming')return `<rect class="gc-coming" ${r}/>`;
  const q=s+2;return `<path class="gc-last${k==='lastreal'?' real':''}" d="M${X} ${(y-q).toFixed(1)}L${(x+q).toFixed(1)} ${Y}L${X} ${(y+q).toFixed(1)}L${(x-q).toFixed(1)} ${Y}Z"/>`;
}
function gcGeo(m,o){
  const a=o.from||0,L=36,R=16,T=26,B=28,vals=[];
  for(let d=a;d<=m.end;d++)vals.push(m.own[d]||0,m.std[d]||0);
  if(m.last)vals.push(m.last.kg);m.yard.concat(m.plant).forEach(p=>{if(p.d>=a)vals.push(p.kg);});
  const mx=Math.max(...vals,0.1),mn=a?Math.min(...vals.filter(v=>v>0)):0,step=[.05,.1,.2,.5,1,2].find(s=>(mx-mn)/s<=5)||2;
  const lo=a?Math.floor(mn/step)*step:0,hi=Math.ceil((mx+step*.05)/step)*step;
  return {a,L,R,T,B,lo,hi,step,x:d=>L+(o.w-L-R)*(d-a)/Math.max(1,m.end-a),y:k=>T+(o.h-T-B)*(1-(k-lo)/(hi-lo))};
}
function gcSvg(m,o){
  const {a,L,R,T,B,lo,hi,step,x,y}=gcGeo(m,o),W=o.w,H=o.h,n=Math.max(a,Math.min(m.now,m.end)),s=W<500?5:6;
  const tx=(X,Y,t,an,c)=>`<text x="${X.toFixed(1)}" y="${Y.toFixed(1)}" text-anchor="${an||'middle'}"${c?` class="${c}"`:''}>${t}</text>`;
  const path=(arr,f,g)=>{let p='';for(let d=Math.max(a,f);d<=g;d++)if(arr[d]!=null)p+=(p?'L':'M')+x(d).toFixed(1)+','+y(arr[d]).toFixed(1);return p;};
  let g='';
  if(!m.done&&m.end>n)g+=`<rect class="gc-future" x="${x(n).toFixed(1)}" y="${T}" width="${(x(m.end)-x(n)).toFixed(1)}" height="${H-T-B}"/>`;
  for(let i=0;lo+i*step<=hi+1e-6;i++){const v=lo+i*step;g+=`<line class="gc-grid" x1="${L}" x2="${W-R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`+tx(L-8,y(v)+4,step<.1?v.toFixed(2):step<1?v.toFixed(1):v.toFixed(0),'end');}
  const every=a?(W<500?4:2):(m.end<=14?2:7),gap=26,dd=[];for(let d=a;d<=m.end;d+=every)dd.push(d);
  if(dd[dd.length-1]!==m.end){while(dd.length>1&&x(m.end)-x(dd[dd.length-1])<gap)dd.pop();dd.push(m.end);}
  g+=dd.map(d=>tx(x(d),H-8,d)).join('');
  if(o.full&&!m.done&&m.end>n){let u='',v='';for(let d=n;d<=m.end;d++){const k=m.own[d];if(k==null)continue;u+=(u?'L':'M')+x(d).toFixed(1)+','+y(Math.min(hi,k*(1+m.band[d]))).toFixed(1);v='L'+x(d).toFixed(1)+','+y(Math.max(lo,k*(1-m.band[d]))).toFixed(1)+v;}if(u)g+=`<path class="gc-band" d="${u+v}Z"/>`;}
  g+=`<path class="gc-std" d="${path(m.std,a,m.end)}"/><path class="gc-own" d="${path(m.own,a,n)}"/>`;
  if(m.end>n)g+=`<path class="gc-own next" d="${path(m.own,n,m.end)}"/>`;
  const nx=x(n),right=nx<L+110;
  if(!m.done)g+=`<line class="gc-now" x1="${nx.toFixed(1)}" x2="${nx.toFixed(1)}" y1="${T}" y2="${H-B}"/>`+tx(nx+(right?0:-4),T-12,`Today, day ${m.age}`,right?'start':'end','b');
  g+=tx(4,T-12,!m.done&&nx>L+190?'kg by day':right&&!m.done?'':'kg','start');
  // points, then the numbers (from the right, none on top of another)
  const pts=m.yard.map(p=>({...p,k:p.plant?'plant':'yard'})).concat(m.plant.map(p=>({...p,k:'plant'})),m.coming.map(p=>({...p,k:'coming'}))).filter(p=>p.d>=a).sort((p,q)=>q.d-p.d);
  if(m.last&&!m.last.real&&o.full)g+=`<line class="gc-up" x1="${x(m.last.d).toFixed(1)}" x2="${x(m.last.d).toFixed(1)}" y1="${y(m.last.base).toFixed(1)}" y2="${y(m.last.kg).toFixed(1)}"/>`;
  g+=pts.map(p=>gcSym(p.k,x(p.d),y(p.kg),s)).join('');
  if(o.full){let busy=x(m.end)-6;pts.forEach(p=>{const X=x(p.d)+s+4;if(X+28>busy)return;busy=X-6;g+=tx(X,Math.min(H-B-4,y(p.kg)+18),p.kg.toFixed(2),'start','b');});}
  if(m.last)g+=gcSym(m.last.real?'lastreal':'last',x(m.last.d),y(m.last.kg),s)+tx(W-2,T-12,m.last.kg.toFixed(2),'end','b');
  const sd=m.end>=30?(a?a+Math.round((m.end-a)*.3):21):Math.round(m.end/2);
  if(o.full&&m.std[sd])g+=tx(x(sd),Math.max(T+10,y(Math.max(m.std[sd],m.own[sd]||0))-12),escapeHtml(gcStd()),'end');
  if(o.full&&gc.day!=null)g+=`<line class="gc-cur" x1="${x(gc.day).toFixed(1)}" x2="${x(gc.day).toFixed(1)}" y1="${T}" y2="${H-B}"/>`+(m.own[gc.day]!=null?`<circle class="gc-dot" cx="${x(gc.day).toFixed(1)}" cy="${y(gcAt(m,gc.day).kg).toFixed(1)}" r="4"/>`:'');
  return `<svg class="gc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Shed ${m.id} weight by bird age against ${escapeAttr(gcStd())}">${g}</svg>`;
}
function gcStd(){return growthStd()==='ross'?'Ross 308':'Standard';}
function gcKey(m,full){
  const i=(x,t)=>`<span><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${x}</svg>${t}</span>`;
  return `<div class="gc-key">${i('<path class="gc-own" d="M1 8h14"/>','This shed')}${i('<path class="gc-std" d="M1 8h14"/>',escapeHtml(gcStd()))}${m.yard.length?i(gcSym('yard',8,8,5),'In-yard, corrected'):''}${m.plant.length?i(gcSym('plant',8,8,5),'Plant weight'):''}${m.coming.length?i(gcSym('coming',8,8,5),'Coming pickup'):''}${m.last?i(gcSym(m.last.real?'lastreal':'last',8,8,4),m.last.real?'Last pickup, plant weight':'Last pickup, forecast'):''}${full&&!m.done?i('<rect class="gc-band" x="1" y="3" width="14" height="10" rx="2"/>','Likely range'):''}</div>`;
}
const GC_EXP='M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7';
// The curve on the shed card (called by pairsheds.js and the old Growth card)
function growthChartSvg(shed){
  const m=gcModel(shed);if(!m)return '';
  const ph=typeof window!=='undefined'&&window.matchMedia&&window.matchMedia('(max-width:640px)').matches;
  const day=d=>escapeHtml(fmtShortNoYear(addDays(m.place,d)));
  const num=(k,v,t)=>`<div title="${escapeAttr(t)}"><span>${k}</span><b>${v}</b></div>`;
  const head=`<div class="gc-head"><div class="gc-nums">${m.done?'':num(`Today, day ${m.age}`,m.own[m.age]!=null?gcKg(m.own[m.age]):'—','The curve, lined up with the latest plant weight')}${m.last?num(`Last pickup, ${day(m.last.d)}`,gcKg(m.last.kg),m.last.real?'Plant weight':`${gcKg(m.last.base)} forecast + ${m.up}% Last pickup heavier`):''}</div>
    <button type="button" class="gc-exp" data-gc-open="${m.id}" title="Open the big growth curve"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GC_EXP}"/></svg>Expand</button></div>`;
  return `<div class="gc">${head}${gcSvg(m,{w:ph?324:452,h:ph?200:232})}${gcKey(m,false)}${m.none?`<p class="gc-note">No weights yet, so the curve follows ${escapeHtml(gcStd())}.</p>`:''}</div>`;
}
// One day's numbers: a real plant weight wins, the last pickup shows with its extra
function gcAt(m,d){
  if(m.last&&d===m.last.d)return {kg:m.last.kg,kind:m.last.real?'Last pickup, plant weight':`Last pickup, +${m.up}%`};
  const p=m.plant.filter(x=>x.d===d).pop()||m.yard.find(x=>x.d===d&&x.plant);if(p)return {kg:p.kg,kind:'Plant weight'};
  const kg=m.own[d];
  return {kg,kind:d===m.age?'Today':d>m.age?(m.coming.some(x=>x.d===d)?'Coming pickup':'Forecast'):m.yard.some(x=>x.d===d)?'In-yard day':'From the curve'};
}
function gcReadHtml(m){
  const d=gc.day,k=gcAt(m,d),s=m.std[d],df=k.kg&&s?Math.round((k.kg/s-1)*100):null,box=(l,v)=>`<div><span>${l}</span><b>${v}</b></div>`;
  return `<div class="gc-rh"><b>Day ${d}, ${escapeHtml(fmtShortNoYear(addDays(m.place,d)))}</b><span>${k.kind}</span></div>
    <div class="gc-r3">${box('This shed',k.kg?gcKg(k.kg):'—')}${box(escapeHtml(gcStd()),s?gcKg(s):'—')}${box('Difference',df==null?'—':(df>0?'+':df<0?'−':'')+Math.abs(df)+'%')}</div>`;
}
function gcListHtml(m){
  const pct=Math.round(m.bias*100),row=(k,d,t,kg)=>`<li><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${gcSym(k,8,8,k.startsWith('last')?4:5)}</svg><span>Day ${d}</span><span class="t">${t}</span><b>${kg?gcKg(kg):'—'}</b></li>`;
  const rows=m.yard.map(p=>[p.d,row(p.plant?'plant':'yard',p.d,p.plant?'Plant weight, sample':`You weighed ${gcKg(p.v)} × ${pct}%`,p.kg)]).concat(m.plant.map(p=>[p.d,row('plant',p.d,psN(p.birds)+' birds, plant weight',p.kg)]),m.coming.map(p=>[p.d,row('coming',p.d,psN(p.birds)+' birds, forecast',p.kg)])).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
  if(m.last)rows.push(row(m.last.real?'lastreal':'last',m.last.d,m.last.real?psN(m.last.birds)+' birds, last pickup, plant weight':`Forecast ${gcKg(m.last.base)} + ${m.up}% last pickup`,m.last.kg));
  return `<h4>Weights behind the curve</h4>${rows.length?`<ul class="gc-list">${rows.join('')}</ul>`:`<p class="gc-note">No weights yet. Add the in-yard weights on the shed card.</p>`}`;
}
const gcShed=()=>farmData&&(farmData.sheds||[]).find(s=>String(s.id)===String(gc.id));
function gcPaint(m){   // only the drawing and the numbers, so the slider keeps its place under the finger
  const c=document.getElementById('gcChart'),r=document.getElementById('gcRead');if(!c||!r)return;
  const w=Math.max(280,Math.round(c.clientWidth)||360);
  c.innerHTML=gcSvg(m,{w,h:w<500?320:Math.min(560,Math.round(w*.72),Math.max(320,window.innerHeight-260)),full:true,from:gc.zoom==='late'?GC_LATE:0});r.innerHTML=gcReadHtml(m);
  const s=document.getElementById('gcSlide');if(s&&Number(s.value)!==gc.day)s.value=gc.day;
}
function gcFit(m){const lo=gc.zoom==='late'?GC_LATE:0;gc.day=Math.max(lo,Math.min(m.end,gc.day==null?m.now:gc.day));return lo;}
function renderGrowthCurve(){
  const b=document.getElementById('gcBody'),shed=gcShed(),m=shed&&gcModel(shed);if(!b)return;if(!m){closeGrowthCurve();return;}
  const late=m.end>GC_LATE+6&&m.now>=GC_LATE;if(!late)gc.zoom='all';const lo=gcFit(m),keep=b.scrollTop;
  const sheds=shedsForGroup(Math.ceil(shed.id/2)).filter(s=>s.placementDate);
  const seg=(on,at,t,tip)=>`<button type="button" class="${on?'on':''}" aria-pressed="${on}" ${at} title="${tip}">${t}</button>`;
  b.innerHTML=`<div class="gc gc-big"><div class="gc-bar">${sheds.length>1?`<div class="ps-seg" role="group" aria-label="Shed">${sheds.map(s=>seg(s.id===shed.id,`data-gc="shed" data-id="${s.id}"`,'Shed '+s.id,'Show Shed '+s.id)).join('')}</div>`:`<b>Shed ${shed.id}</b>`}${late?`<div class="ps-seg" role="group" aria-label="Zoom">${seg(gc.zoom==='all','data-gc="all"','Whole batch','Day 0 to the last pickup')}${seg(gc.zoom==='late','data-gc="late"','Pickups',`Closer look from day ${GC_LATE}`)}</div>`:''}</div>
    <div class="gc-cols"><div id="gcChart" title="Tap or drag to any day"></div><div class="gc-day"><div id="gcRead" aria-live="polite"></div><div class="gc-move"><button type="button" data-gc="prev" aria-label="One day earlier" title="One day earlier">−</button><input type="range" id="gcSlide" min="${lo}" max="${m.end}" step="1" value="${gc.day}" aria-label="Bird age in days" title="Slide to any day"><button type="button" data-gc="next" aria-label="One day later" title="One day later">+</button></div></div>${gcKey(m,true)}<div class="gc-side">${gcListHtml(m)}</div></div></div>`;
  b.scrollTop=keep;gcPaint(m);
}
function gcGo(d){const s=gcShed(),m=s&&gcModel(s);if(!m)return;gc.day=d;gcFit(m);gcPaint(m);}
function openGrowthCurve(id){
  const el=document.getElementById('growthCurveModal');if(!el)return;
  gc.id=id;gc.day=null;gc.zoom='all';gc.open=true;gc.back=document.activeElement;el.classList.add('open');el.setAttribute('aria-hidden','false');renderGrowthCurve();
  const b=document.getElementById('gcBody');if(b)b.scrollTop=0;const c=document.getElementById('gcClose');if(c)c.focus({preventScroll:true});
}
function closeGrowthCurve(){gc.open=false;const el=document.getElementById('growthCurveModal');if(el){el.classList.remove('open');el.setAttribute('aria-hidden','true');}
  const x=document.querySelector(`[data-gc-open="${gc.id}"]`);if(x)x.focus({preventScroll:true});}
document.addEventListener('click',e=>{
  if(!e.target.closest)return;
  const o=e.target.closest('[data-gc-open]');if(o){openGrowthCurve(o.dataset.gcOpen);return;}
  if(!gc.open)return;
  if(e.target.closest('#gcClose')||e.target.id==='growthCurveModal'){closeGrowthCurve();return;}
  const b=e.target.closest('#gcBody [data-gc]');if(!b)return;const k=b.dataset.gc;
  if(k==='prev')gcGo(gc.day-1);else if(k==='next')gcGo(gc.day+1);
  else{if(k==='shed'){gc.id=b.dataset.id;gc.day=null;}else gc.zoom=k;const q=k==='shed'?`[data-gc="shed"][data-id="${gc.id}"]`:`[data-gc="${k}"]`;renderGrowthCurve();const n=document.querySelector('#gcBody '+q);if(n)n.focus({preventScroll:true});}
});
document.addEventListener('input',e=>{if(e.target.id==='gcSlide')gcGo(Number(e.target.value));});
// tap or drag on the chart itself
let gcDrag=false;
function gcPoint(e){const c=document.getElementById('gcChart'),s=gcShed(),m=s&&gcModel(s);if(!c||!m)return;const r=c.getBoundingClientRect(),a=gc.zoom==='late'?GC_LATE:0,d=Math.round(a+(e.clientX-r.left-36)/Math.max(1,r.width-52)*(m.end-a));if(d!==gc.day)gcGo(d);}
document.addEventListener('pointerdown',e=>{if(gc.open&&e.target.closest&&e.target.closest('#gcChart')){gcDrag=true;gcPoint(e);}});
document.addEventListener('pointermove',e=>{if(gcDrag)gcPoint(e);});
['pointerup','pointercancel'].forEach(k=>document.addEventListener(k,()=>{gcDrag=false;}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&gc.open){e.stopImmediatePropagation();closeGrowthCurve();}},true);
if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('resize',()=>{if(gc.open){const s=gcShed(),m=s&&gcModel(s);if(m)gcPaint(m);}});
// a sync or a change elsewhere: the big chart follows (not while you're sliding)
if(typeof render==='function'){const _gcr=render;render=function(...a){const r=_gcr.apply(this,a);if(gc.open&&!gcDrag&&document.activeElement?.id!=='gcSlide')try{renderGrowthCurve();}catch(e){}return r;};}
