// ── Batch Performance › Compare (2026-12-24, the user: 'I want graph of the last batch and current batch comparison, Growth
// Curve, Water, Heater, fcr,cfcr, feeds,and etc. put it under birds eye view, and change the name' → 'yes build it, and make
// sure it will cover 3 batches … comparison must be 3 batches comparison') ── Mock-up: https://claude.ai/artifact/1rxBGY6BWoNu7yZTCr32ZX
// The open batch against the two before it, by BIRD AGE (each shed counted from its own placement), farm or one pair. Weight,
// feed, FCR and Cfcr2.45 are worked out from each batch's own file (growth curve, kill sheets, dockets, silo readings);
// mortality, water, heater hours and the coldest night come from SKOV's history. It only shows: nothing here is saved.
const BC_N=3,BC_FCR_FROM=21,BC_KEEP=30*60e3;
const bc={g:'farm',d:null,big:'',off:{},past:[],at:0,farm:'',cur:'',busy:false,err:'',water:null,waterErr:'',heat:{},heatErr:'',skovAt:0,skovBusy:false,ask:'',now:null};
// key, name, unit, decimals, short unit, which way is better, needs SKOV
const BC_M=[['kg','Growth','Average weight, kg',2,'kg',1],['fcr','FCR','Feed eaten per kg of live weight, so far',2,'',-1],['cfcr','Cfcr2.45','FCR corrected to 2.45 kg, so far',2,'',-1],
  ['feed','Feed eaten','kg per bird placed, so far',2,'kg',0],['mort','Mortality','% of birds placed, so far',1,'%',-1,1],['water','Water','ml per bird a day',0,'ml',0,1],
  ['ratio','Water per kg of feed','Litres, so far',2,'L',0,1],['heat','Heater hours','All heaters of a shed, hours a day',0,'h',0,1],['night','Coldest at night','Outside, °C',0,'°',0,1]];

// ---------- One batch's figures ----------
// Look at another batch's file with the app's own maths: the four records are swapped for the length of fn (nothing async,
// nothing drawn or saved in between) and always put back.
function bcWith(p,fn){
  const k=[farmData,siloData,farmLoads,predState,gompertzCache,autoPlanCache,finalPickupCache,thinPatternCache,intakeCalCache,farmRangeCache];
  const dt=v=>v?calDate(v):null,dd=a=>(Array.isArray(a)?a:[]).filter(x=>x&&x.date).map(x=>({...x,date:dt(x.date)})),q=p.predictions||{};
  try{
    const bf=Number(p.farmData.biasFactor);
    farmData={...p.farmData,biasFactor:bf>0?Math.max(MIN_BIAS_FACTOR,Math.min(MAX_BIAS_FACTOR,bf)):DEFAULT_BIAS_FACTOR,
      sheds:p.farmData.sheds.map(s=>({...s,id:Number(s.id),placementDate:dt(s.placementDate),cleanoutDate:dt(s.cleanoutDate),mortalityUpdatedAt:dt(s.mortalityUpdatedAt),pickups:dd(s.pickups),inYardSamples:dd(s.inYardSamples),predictedPickups:dd(s.predictedPickups),targetCurve:s.targetCurve||{}}))};
    siloData={};[1,2,3,4].forEach(g=>{const s=(p.siloData||{})[g]||{};siloData[g]={readings:(Array.isArray(s.readings)?s.readings:[]).filter(r=>r&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)),deliveries:[]};});
    const lr=loadUnitRepairs;farmLoads=(Array.isArray(p.farmLoads)?p.farmLoads:[]).map(normalizeLoad).filter(Boolean);loadUnitRepairs=lr;
    predState={...predState,batchNumber:p.batchNumber||farmData.batchNumber,carryoverFarmKg:Number(q.carryoverFarmKg)||0,carryoverKg:q.carryoverKg||{},pairLeftover:normPairLeftover(q.pairLeftover),projectionLog:[]};
    gompertzCache=new Map();autoPlanCache=new Map();finalPickupCache=thinPatternCache=intakeCalCache=farmRangeCache=null;
    return fn();
  }finally{[farmData,siloData,farmLoads,predState,gompertzCache,autoPlanCache,finalPickupCache,thinPatternCache,intakeCalCache,farmRangeCache]=k;}
}
// Weights, birds and feed by age for the batch that is in farmData now
function bcBase(key){
  const today=dateOnly(new Date()),out={key:String(key||''),sheds:[],pairs:{},carry:carryoverTotalKg(),placed:0};
  (farmData.sheds||[]).forEach(s=>{
    const pop=Number(s.initialPopulation)||0;if(!s.placementDate||!(pop>0))return;
    const place=dateOnly(s.placementDate),age=ageInDays(s,today);if(age<0)return;
    let m=null;try{m=gcModel(s);}catch(e){}if(!m)return;
    const co=s.cleanoutDate?ageInDays(s,dateOnly(s.cleanoutDate)):null,out_=m.done?m.last.d:co!=null&&co<age?co:null,end=Math.min(80,out_!=null?out_:age);
    const x={id:s.id,g:Math.ceil(s.id/2),pop,place:iso(place),end,done:out_!=null,mort:Math.max(0,Number(s.mortality)||0),own:[],live:[],ship:[],birds:[]};
    for(let d=0;d<=end;d++){const D=addDays(place,d),kg=m.own[d]||null;x.own.push(kg);x.live.push(Math.max(0,liveAtStartOfDay(s,D)));x.ship.push(shippedWeightToDate(s,D,kg));x.birds.push(shippedBirdsToDate(s,D).birds);}
    out.sheds.push(x);out.placed+=pop;
  });
  // feed eaten by each pair at every silo reading, by the pair's average age; a finished pair ends on its loads − leftover
  [1,2,3,4].forEach(g=>{
    const sh=out.sheds.filter(s=>s.g===g);if(!sh.length)return;
    const pop=sh.reduce((n,s)=>n+s.pop,0),ageOn=D=>sh.reduce((n,s)=>n+daysBetween(calDate(s.place),D)*s.pop,0)/pop,pts=[];
    readingsSorted(g).forEach(r=>{const D=dateOnly(r.date),wd=readingIsMorning(r)?D:addDays(D,1);let kg=0;
      farmLoads.forEach(l=>{if(l.date&&loadBeforeReading(r,dateOnly(l.date),g))kg+=loadKgToPairBefore(l,g);});
      const a=ageOn(wd);if(a>=0)pts.push([a,Math.max(0,kg-readingTotalKg(r))]);});
    const lo=(predState.pairLeftover||{})[g];
    if(lo&&sh.every(s=>s.done)){const a=sh.reduce((n,s)=>n+s.end*s.pop,0)/pop;while(pts.length&&pts[pts.length-1][0]>=a)pts.pop();
      pts.push([a,farmLoads.reduce((n,l)=>n+(l.date?loadKgToPairBefore(l,g):0),0)-(Number(lo.kg)||0)]);}
    out.pairs[g]=pts;
  });
  return out;
}
function bcInterp(P,a){
  if(!P||!P.length||a<P[0][0]||a>P[P.length-1][0]+.5)return null;
  for(let i=1;i<P.length;i++)if(a<=P[i][0]){const [x0,y0]=P[i-1],[x1,y1]=P[i];return x1>x0?y0+(y1-y0)*(a-x0)/(x1-x0):y1;}
  return P[P.length-1][1];
}
const bcKey=(place,d)=>iso(addDays(calDate(place),d));
// The lines for the farm or one pair: every shed at the same age, only as far as all of them got
function bcSeries(B,scope,rec){
  const sh=B.sheds.filter(s=>scope==='farm'||String(s.g)===String(scope));if(!sh.length)return null;
  const pop=sh.reduce((n,s)=>n+s.pop,0),gs=[...new Set(sh.map(s=>s.g))],end=Math.min(...sh.map(s=>s.end)),o={end,fin:{}},done=sh.every(s=>s.done);
  const arr=f=>Array.from({length:end+1},(_,d)=>{const v=f(d);return Number.isFinite(v)?v:null;});
  o.kg=arr(d=>{let k=0;for(const s of sh){if(!s.own[d])return null;k+=s.own[d]*s.pop;}return k/pop;});
  const raw=d=>{if(d<0||d>end)return null;let e=0,l=0,b=0;
    for(const g of gs){const v=bcInterp(B.pairs[g],d);if(v==null)return null;e+=v;}
    for(const s of sh){if(!s.own[d])return null;l+=s.own[d]*s.live[d]+s.ship[d];b+=s.live[d]+s.birds[d];}
    e+=B.placed>0?B.carry*pop/B.placed:0;return l>0&&b>0?{e,l,b}:null;};
  const R=arr(()=>0).map((_,d)=>raw(d)),ease=R.map((r,d)=>{if(!r)return null;const w=[-2,-1,0,1,2].map(i=>R[d+i]).filter(Boolean);return w.reduce((n,x)=>n+x.e/x.l,0)/w.length;});   // readings are in whole rings: five days smooth the steps
  o.eaten=arr(d=>ease[d]!=null?ease[d]*R[d].l:null);o.feed=o.eaten.map(v=>v==null?null:v/pop);
  o.fcr=arr(d=>d>=BC_FCR_FROM&&ease[d]!=null?ease[d]:null);o.cfcr=arr(d=>o.fcr[d]!=null?o.fcr[d]-(R[d].l/R[d].b-CFCR_REF_KG)*CFCR_BAIADA_BETA:null);
  // SKOV: by calendar day, turned into each shed's age; a day still running is not counted
  const today=iso(dateOnly(new Date())),W=bc.water||{},day=(m,s,d)=>{const k=bcKey(s.place,d),v=k<today&&m&&m[s.id]?m[s.id][k]:null;return v==null?null:Number(v);};
  const lastDay=(m,s)=>{let l=-1;for(let d=0;d<=end;d++)if(day(m,s,d)!=null)l=d;return l;};
  const cum=sh.map(s=>{const z=[],n=lastDay(W.dead,s);let first=0;while(first<=end&&day(W.dead,s,first)==null)first++;if(first>3)return z;let a=0,pd=0,pc=0;
    for(let d=0;d<=n;d++){const x=day(W.dead,s,d),c=day(W.culled,s,d);if(d>=first){pd=x!=null?x:pd;pc=c!=null?c:pc;a+=pd+pc;}z.push(a);}return z;});   // SKOV keeps a figure only when it changes: a missing day repeats the one before
  o.mort=arr(d=>{let n=0;for(const z of cum){if(z[d]==null)return null;n+=z[d];}return n/pop*100;});
  const wat=sh.map(s=>{const w=Array.from({length:end+1},(_,d)=>day(W.sheds,s,d));return w.map((v,d)=>{const a=w[d-1],b=w[d+1],g=s.live[d]*skovGuideMl(d)/1000;return v!=null&&a!=null&&b!=null&&v>1.35*Math.max(a,b)&&v>1.3*g?(a+b)/2:v;});});   // one-day meter glitch, as on Day by day
  const lit=arr(d=>{if(!d)return null;let n=0;for(const w of wat){if(w[d]==null)return null;n+=w[d];}return n;});
  o.water=arr(d=>{const l=sh.reduce((n,s)=>n+s.live[d],0);return lit[d]!=null&&l>0?lit[d]*1000/l:null;});
  let c=0,ok=true;o.ratio=arr(d=>{if(!d)return null;if(lit[d]==null){if(d<=2&&lit[d+1]!=null)return null;ok=false;}else c+=lit[d];return ok&&d>=BC_FCR_FROM-7&&o.eaten[d+1]>0?c/o.eaten[d+1]:null;});
  o.heat=arr(d=>{let n=0,h=0;for(const s of sh){const H=bc.heat[s.id];if(!H||!H.heaters)continue;const k=bcKey(s.place,d),k1=bcKey(s.place,d+1);if(k>=today)return null;let got=false;
      for(const t of Object.values(H.heaters)){if(t[k]==null||t[k1]==null)continue;let v=t[k1]-t[k];if(v<0)v=t[k1];if(v>=0&&v<=24.5){h+=v;got=true;}}if(got)n++;}
    return n===sh.length?h/n:null;});
  o.night=arr(d=>{let n=0,t=0;for(const s of sh){const k=bcKey(s.place,d);if(k>=today)return null;const H=bc.heat[s.id],v=H&&H.minOut?H.minOut[k]:null;if(v!=null){t+=Number(v);n++;}}return n===sh.length?t/n:null;});
  // a finished batch with no day by day records still has its result (Farm history, whole farm) and its deaths
  if(done){const k=rec?historyKpis(rec):null;if(scope==='farm'&&k&&k.fcr>0){o.fin.fcr=k.fcr;o.fin.cfcr=k.cfcr;o.fin.feed=rec.feedKg/rec.placed;o.fin.mort=100-k.livability;}
    else if(sh.some(s=>s.mort>0))o.fin.mort=sh.reduce((n,s)=>n+s.mort,0)/pop*100;}
  BC_M.forEach(([k])=>{if(o[k].some(v=>v!=null))delete o.fin[k];});
  return o;
}
const bcRec=key=>farmHistorySorted().find(r=>String(r.batch||'').trim().toLowerCase()===String(key).toLowerCase())||null;
// All the batches on show, newest first
function bcModel(){
  if(!farmData)return null;
  if(!bc.now)bc.now=bcBase(predState.batchNumber||farmData.batchNumber||'');
  const L=[{key:bc.now.key||'This batch',s:bcSeries(bc.now,bc.g,null)}].concat(bc.past.map(p=>({key:p.key,s:bcSeries(p.base,bc.g,bcRec(p.key))})));
  L.forEach((b,i)=>b.i=i);
  const c=L[0].s,max=Math.max(1,...L.map(b=>b.s?b.s.end:0));let best=c?c.end:max;
  if(c){for(let d=c.end;d>=BC_FCR_FROM;d--)if(c.fcr[d]!=null){best=d;break;}}
  if(c&&!bc.now.sheds.every(s=>s.done)&&best===c.end&&best>1)best--;   // today isn't over: SKOV's last full day is yesterday
  return {L,max,best,axis:Math.max(42,Math.ceil(max/7)*7)};
}

// ---------- Getting the other batches and SKOV ----------
async function bcLoad(force){
  const farm=syncFarmName||'',cur=currentBatchKey()||'';
  if(bc.farm!==farm||bc.cur!==cur){Object.assign(bc,{past:[],at:0,farm,cur,water:null,heat:{},skovAt:0,err:'',waterErr:'',heatErr:'',d:null,now:null});}
  if(!farm){bc.err='Connect ProdWise to your farm (Settings › Sync & cloud) to compare batches.';bcDraw();return;}
  if(bc.busy)return;
  if(force||Date.now()-bc.at>BC_KEEP){
    if(!navigator.onLine){bc.err='You are offline. The batches before this one show when you are connected.';bcDraw();return;}
    bc.busy=true;bc.err='';bcDraw();
    try{
      const res=await listFarmBatches(farm);if(!res.ok)throw new Error(res.reason);
      const older=res.files.filter(f=>!f.isLegacy&&(!cur||(f.batchKey!==cur&&compareBatchKeys(f.batchKey,cur)>0))).map(f=>f.batchKey),past=[];
      for(const k of older){if(past.length>=BC_N-1)break;
        const r=await fetch(buildBatchUrl(farm,k),{cache:'no-store'});if(!r.ok)continue;
        const j=await r.json(),p=j&&j.data;if(!p||!p.farmData||!Array.isArray(p.farmData.sheds))continue;
        const base=bcWith(p,()=>bcBase(k));if(base.sheds.length)past.push({key:k,base});}
      if(bc.farm!==farm||bc.cur!==cur)return;   // the batch changed meanwhile
      bc.past=past;bc.at=Date.now();if(!past.length)bc.err='No earlier batch in the cloud yet. The next batch will be compared with this one.';
    }catch(e){console.warn('Compare: batches',e);bc.err='Could not read the batches before this one. Try again.';}
    finally{bc.busy=false;bcDraw();}
  }
  bcLoadSkov(force);
}
async function bcLoadSkov(force){
  if(bc.skovBusy||(!force&&Date.now()-bc.skovAt<BC_KEEP)||!bc.now&&!farmData)return;
  if(!bc.now)bc.now=bcBase(predState.batchNumber||farmData.batchNumber||'');
  const all=[bc.now].concat(bc.past.map(p=>p.base)).flatMap(b=>b.sheds),farm=bc.farm,cur=bc.cur;if(!all.length)return;
  const first=all.map(s=>s.place).sort()[0],from=iso(addDays(calDate(first),-1)),still=()=>bc.farm===farm&&bc.cur===cur;
  bc.skovBusy=true;bc.waterErr=bc.heatErr='';bc.ask=from;
  try{
    const r=await skovCall('water',{from});if(!still())return;
    if(r.status===200&&r.j&&r.j.sheds)bc.water=r.j;else bc.waterErr=r.status===200?'Connect SKOV first (Settings › SKOV FarmOnline).':skovErrText(r);
    bcDraw();if(bc.waterErr&&!bc.water){bc.heatErr=bc.waterErr;return;}
    const ids=[...new Set(all.map(s=>s.id))];let i=0;
    await Promise.all([0,1].map(async()=>{while(i<ids.length&&still()){const id=ids[i++],h=await skovCall('heat',{shed:String(id),from});if(!still())return;
      if(h.status===200&&h.j&&h.j.heaters)bc.heat[id]=h.j;else bc.heatErr=skovErrText(h);bcDraw();}}));
    if(still())bc.skovAt=Date.now();
  }finally{bc.skovBusy=false;if(still())bcDraw();else if(bcOn())bcLoad();}
}
// the worker in Cloudflare is the old one: it cuts the history short
function bcOldWorker(){return !!(bc.ask&&((bc.water&&bc.water.from>bc.ask)||Object.values(bc.heat).some(h=>h.from>bc.ask)));}

// ---------- Drawing ----------
const bcOn=()=>{const e=document.getElementById('bcBody');return !!e;};
const bcFmt=(m,v)=>v==null?'—':v.toFixed(m[3]);
const bcU=u=>u?(u==='%'||u==='°'?u:' '+u):'';
function bcDiff(m,a,b){   // this batch against an older one, from the figures as shown
  if(a==null||b==null)return null;const d=Number(a.toFixed(m[3]))-Number(b.toFixed(m[3]));if(Math.abs(d)<Math.pow(10,-m[3])/2)return {t:'same',c:''};
  const v=Math.abs(d).toFixed(m[3])+bcU(m[4]);
  if(m[5])return d*m[5]>0?{t:v+' better',c:'g'}:{t:v+' worse',c:'a'};
  return {t:v+(m[0]==='night'?(d>0?' warmer':' colder'):d>0?' more':' less'),c:''};
}
const BC_DASH=['','','6 5'];
const bcLine=i=>`<svg class="bc-ln b${i}" viewBox="0 0 18 4" width="18" height="4" aria-hidden="true"><path d="M1 2h16"${BC_DASH[i]?' stroke-dasharray="5 3"':''}/></svg>`;
function bcSvg(M,m,W,H){
  const k=m[0],L=38,Rr=10,T=10,B=24,S=M.L.filter(b=>b.s&&!bc.off[b.key]),vals=S.flatMap(b=>b.s[k].concat(b.s.fin[k]!=null?[b.s.fin[k]]:[])).filter(v=>v!=null);if(!vals.length)return '';
  const mx=Math.max(...vals),tight=k==='fcr'||k==='cfcr'||k==='ratio',mn=tight||Math.min(...vals)<0?Math.min(...vals):0,span=Math.max(mx-mn,tight?.02:.5);
  let st=1,lo=0;for(const p of [.01,.1,1,10,100,1000]){const n=[1,1.5,2,2.5,3,4,5,6,8].find(n=>{const s=n*p;return s*2>=span*.98&&Math.floor(mn/s+1e-9)*s+2*s>=mx-1e-9;});if(n){st=n*p;lo=Math.floor(mn/st+1e-9)*st;break;}}
  const hi=lo+2*st,x=d=>L+(W-L-Rr)*d/M.axis,y=v=>T+(H-T-B)*(1-(v-lo)/(hi-lo)),dp=st<.05?2:st<1||st%1?(+(st*10).toFixed(4)%1?2:1):0;
  let g='';for(let i=0;i<3;i++){const v=lo+i*st;g+=`<line class="gc-grid" x1="${L}" x2="${W-Rr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${L-6}" y="${(y(v)+4).toFixed(1)}" text-anchor="end">${v.toFixed(dp)}</text>`;}
  for(let d=0;d<=M.axis;d+=W>600?7:14)g+=`<text x="${x(d).toFixed(1)}" y="${H-6}" text-anchor="middle">${d}</text>`;
  g+=`<line class="bc-cur" x1="${x(bc.d).toFixed(1)}" x2="${x(bc.d).toFixed(1)}" y1="${T}" y2="${H-B}"/>`;
  S.slice().reverse().forEach(b=>{let p='',pen=false;b.s[k].forEach((v,d)=>{if(v==null){pen=false;return;}p+=(pen?'L':'M')+x(d).toFixed(1)+' '+y(v).toFixed(1);pen=true;});
    if(p)g+=`<path class="bc-l b${b.i}" d="${p}"${BC_DASH[b.i]?` stroke-dasharray="${BC_DASH[b.i]}"`:''}/>`;
    const f=b.s.fin[k],v=b.s[k][bc.d];if(f!=null)g+=`<circle class="bc-fin b${b.i}" cx="${x(b.s.end).toFixed(1)}" cy="${y(f).toFixed(1)}" r="5"/>`;if(v!=null)g+=`<circle class="bc-dot b${b.i}" cx="${x(bc.d).toFixed(1)}" cy="${y(v).toFixed(1)}" r="5"/>`;});
  return `<svg class="gc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${m[1]} by bird age, ${S.map(b=>'batch '+escapeAttr(b.key)).join(', ')}">${g}</svg>`;
}
function bcCardHtml(M,m,W){
  const k=m[0],S=M.L.filter(b=>b.s&&!bc.off[b.key]),big=bc.big===k,cur=M.L[0].s,cv=cur?cur[k][bc.d]:null,H=big?300:W<340?152:168,svg=bcSvg(M,m,W,H);
  const err=k==='heat'||k==='night'?bc.heatErr:m[6]?bc.waterErr:'';
  const num=b=>{const v=b.s[k][bc.d],f=b.s.fin[k],d=b.i?bcDiff(m,cv,v):null,sub=v==null&&f!=null?'final':b.i?(d?d.t:v==null?(bc.d>b.s.end?'finished':'no record'):''):v==null?(bc.d>b.s.end?'not there yet':'no record'):'this batch';
    return `<div title="Batch ${escapeAttr(b.key)}, day ${bc.d}${d?`: this batch is ${escapeAttr(d.t)}`:v==null&&f!=null?': no day by day records, so its final result':''}"><span>${bcLine(b.i)}${escapeHtml(b.key)}</span><b>${bcFmt(m,v!=null?v:f)}</b><em class="${d?d.c:''}">${sub}</em></div>`;};
  return `<h3>${m[1]}<button type="button" data-bc-big="${k}" aria-label="${big?'Make this graph smaller':'Expand this graph'}" title="${big?'Make this graph smaller':'Expand this graph'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${big?'M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7':GC_EXP}"/></svg></button></h3>
    ${svg?`<div class="bc-nums">${S.map(num).join('')}</div>`:''}<p class="bc-unit">${m[2]}</p>
    ${svg?`<div class="bc-ch" data-bc-ch title="Tap or drag to any day">${svg}</div>`:`<p class="bev-muted bc-none">${m[6]&&(bc.skovBusy||bc.busy)&&!err?'Loading from SKOV…':escapeHtml(err||(m[6]?'No history from SKOV for these days.':k==='kg'?'No weights yet.':`Starts at day ${k==='feed'?'1':BC_FCR_FROM}, with the silo readings.`))}</p>`}`;
}
function bcSay(M){
  const c=M.L[0].s,who=bc.g==='farm'?'the farm is':`Sheds ${bc.g*2-1}–${bc.g*2} are`;if(!c)return 'This batch has no birds here yet.';
  if(c.kg[bc.d]==null)return `Day ${bc.d}: batch ${M.L[0].key} is not there yet.`;
  const old=M.L.slice(1).filter(b=>b.s&&!bc.off[b.key]),w=old.filter(b=>b.s.kg[bc.d]!=null).map(b=>{const g=Math.round((c.kg[bc.d]-b.s.kg[bc.d])*1000);return Math.abs(g)<5?`the same weight as ${b.key}`:`${Math.abs(g)} g ${g>0?'heavier':'lighter'} than ${b.key}`;});
  const f=old.map(b=>[b,bcDiff(BC_M[2],c.cfcr[bc.d],b.s.cfcr[bc.d])]).filter(x=>x[1]).map(([b,d])=>d.t==='same'?`the same as ${b.key}`:`${d.t} than ${b.key}`);
  return (w.length?`At day ${bc.d}, ${who} ${w.join(' and ')}.`:`Day ${bc.d} of batch ${M.L[0].key}.`)+(f.length?` Cfcr2.45 is ${f.join(' and ')}.`:'');
}
function bcNote(M){
  const n=['Every batch is shown at the same bird age.'];
  if(bc.busy)n.push('Loading the batches before this one…');else if(bc.err)n.push(bc.err);
  if(M.L[0].s&&!M.L[0].s.done&&bc.g==='farm')n.push(`The farm goes up to day ${M.L[0].s.end}, the age every shed has reached. Pick a pair to go further.`);
  if(bc.g!=='farm')n.push('Feed carried over from the batch before is shared by birds placed.');
  if(M.L.some(b=>b.s&&Object.keys(b.s.fin).some(k=>k==='fcr')))n.push('A ring on a graph is a final result: that batch has no day by day records.');
  if(bcOldWorker())n.push('Older water and heater history is cut short until the updated farm-skov worker is in Cloudflare.');
  return n.join(' ');
}
function bcHtml(){
  const M=bcModel();if(!M)return '<p class="bev-muted">Place a batch to compare it here.</p>';
  if(bc.d==null)bc.d=M.best;bc.d=Math.max(1,Math.min(M.max,bc.d));
  const seg=[['farm','Farm','All sheds']].concat([1,2,3,4].filter(g=>bc.now.sheds.some(s=>s.g===g)).map(g=>[String(g),`${g*2-1}–${g*2}`,`Sheds ${g*2-1} and ${g*2}`]));
  return `<div class="bc" id="bcBody"><div class="bc-bar"><div class="ps-seg bc-seg" role="group" aria-label="Sheds">${seg.map(([k,t,tip])=>`<button type="button" class="${bc.g===k?'on':''}" aria-pressed="${bc.g===k}" data-bc-g="${k}" title="${tip}">${t}</button>`).join('')}</div>
      <div class="bc-chips" role="group" aria-label="Batches">${M.L.map(b=>b.i?`<button type="button" data-bc-off="${escapeAttr(b.key)}" aria-pressed="${!bc.off[b.key]}" title="${bc.off[b.key]?'Show':'Hide'} batch ${escapeAttr(b.key)}">${bcLine(b.i)}${escapeHtml(b.key)}</button>`:`<span title="The batch you have open">${bcLine(0)}${escapeHtml(b.key)}</span>`).join('')}</div>
      ${bc.err&&!bc.busy&&syncFarmName?'<button type="button" class="bc-try" data-bc-try title="Read the other batches again">Try again</button>':''}</div>
    <div class="bc-say"><p id="bcSay" aria-live="polite">${escapeHtml(bcSay(M))}</p><small id="bcNote">${escapeHtml(bcNote(M))}</small></div>
    <div class="bc-day gc-move"><button type="button" data-bc-step="-1" aria-label="One day earlier" title="One day earlier">−</button><input type="range" id="bcSlide" min="1" max="${M.max}" step="1" value="${bc.d}" aria-label="Bird age in days" title="Slide to any bird age"><button type="button" data-bc-step="1" aria-label="One day later" title="One day later">+</button><b id="bcDay">Day ${bc.d}</b></div>
    <div class="bc-grid">${BC_M.map(m=>`<section class="bc-card${bc.big===m[0]?' big':''}" data-bc-card="${m[0]}"></section>`).join('')}</div></div>`;
}
function bcPaint(M){
  const el=document.getElementById('bcBody');M=M||bcModel();if(!el||!M)return;
  el.querySelectorAll('[data-bc-card]').forEach(c=>{const w=Math.max(240,Math.round(c.clientWidth)-32);c.innerHTML=bcCardHtml(M,BC_M.find(m=>m[0]===c.dataset.bcCard),w);});
  const t=(id,x)=>{const e=document.getElementById(id);if(e&&e.textContent!==x)e.textContent=x;};t('bcSay',bcSay(M));t('bcNote',bcNote(M));t('bcDay','Day '+bc.d);
  const s=document.getElementById('bcSlide');if(s&&Number(s.value)!==bc.d)s.value=bc.d;
}
function bcDraw(){   // whole tab again (new batch data, another pair); keeps the place and the focus
  const el=document.getElementById('bcBody');if(!el)return;
  if(bcDrag||(document.activeElement&&document.activeElement.id==='bcSlide')){bcPaint();return;}
  const a=document.activeElement,f=a&&el.contains(a)?['data-bc-g','data-bc-off','data-bc-step','data-bc-big'].filter(k=>a.hasAttribute(k)).map(k=>`[${k}="${a.getAttribute(k)}"]`)[0]:null;
  el.outerHTML=bcHtml();bcPaint();if(f){const n=document.querySelector('#bcBody '+f);if(n)n.focus({preventScroll:true});}
}
function bcGo(d){const M=bcModel();if(!M)return;d=Math.max(1,Math.min(M.max,d));if(d===bc.d)return;bc.d=d;bcPaint(M);}
let bcDrag=false;
document.addEventListener('click',e=>{
  if(!e.target.closest||!bcOn())return;const b=e.target.closest('#bcBody button');if(!b)return;
  if(b.dataset.bcG){bc.g=b.dataset.bcG;bc.d=null;bcDraw();}
  else if(b.dataset.bcOff){bc.off[b.dataset.bcOff]=!bc.off[b.dataset.bcOff];bcDraw();}
  else if(b.dataset.bcStep)bcGo(bc.d+Number(b.dataset.bcStep));
  else if(b.dataset.bcBig){bc.big=bc.big===b.dataset.bcBig?'':b.dataset.bcBig;document.querySelectorAll('#bcBody [data-bc-card]').forEach(c=>c.classList.toggle('big',c.dataset.bcCard===bc.big));bcPaint();
    const c=document.querySelector(`[data-bc-card="${b.dataset.bcBig}"]`);if(c){const n=c.querySelector('[data-bc-big]');if(n)n.focus({preventScroll:true});c.scrollIntoView({block:'nearest'});}}
  else if('bcTry' in b.dataset)bcLoad(true);
});
document.addEventListener('input',e=>{if(e.target.id==='bcSlide')bcGo(Number(e.target.value));});
function bcPoint(e,c){const r=c.getBoundingClientRect(),M=bcModel();if(M)bcGo(Math.round((e.clientX-r.left-38)/Math.max(1,r.width-48)*M.axis));}
document.addEventListener('pointerdown',e=>{const c=e.target.closest&&e.target.closest('[data-bc-ch]');if(c){bcDrag=c.closest('[data-bc-card]').dataset.bcCard;bcPoint(e,c);}});
document.addEventListener('pointermove',e=>{if(!bcDrag)return;const c=document.querySelector(`[data-bc-card="${bcDrag}"] [data-bc-ch]`);if(c)bcPoint(e,c);});
['pointerup','pointercancel'].forEach(k=>document.addEventListener(k,()=>{bcDrag=false;}));
if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('resize',()=>{if(bcOn())bcPaint();});
// a sync or a change while Compare is open: this batch's lines follow
if(typeof render==='function'){const _bcr=render;render=function(...a){const r=_bcr.apply(this,a);bc.now=null;if(bcOn())try{if(bc.cur!==(currentBatchKey()||''))bcLoad();else bcDraw();}catch(e){}return r;};}
