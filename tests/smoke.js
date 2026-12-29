// ProdWise smoke tests — run before every push:  node tests/smoke.js
// Made-up data only (this repo is public). Loads every script into one
// context (catches duplicate/missing globals), runs the main calculations
// and renders the main cards, and fails on errors, NaN or "undefined".
const fs=require('fs'),vm=require('vm'),path=require('path');
const ROOT=path.join(__dirname,'..');
let failed=0,passed=0;
const ok=(cond,msg)=>{if(cond)passed++;else{failed++;console.log('  ✗',msg);}};
const near=(a,b,tol)=>Math.abs(a-b)<=tol;
const stub=new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':stub,apply:()=>stub,set:()=>true});
const store={};
const ctx={console,Math,JSON,Intl,Date,localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}},
  document:stub,navigator:{onLine:false},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},fetch:()=>Promise.reject(new Error('offline')),
  performance:{now:()=>Date.now()},location:{search:'',hash:''},matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener(){},requestAnimationFrame:()=>0,CSS:{escape:s=>s}};
ctx.window=ctx;vm.createContext(ctx);
const ORDER=['core','farmsync','taskstore','constants','calc','loads','storage','sync','data','ui','history','render','manager'];
console.log('1. Scripts load together');
for(const f of ORDER){try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js',f+'.js'),'utf8'),ctx,{filename:f+'.js'});passed++;}catch(e){failed++;console.log('  ✗',f+'.js:',e.message);}}
try{new Function(fs.readFileSync(path.join(ROOT,'js','app.js'),'utf8'));passed++;}catch(e){failed++;console.log('  ✗ app.js syntax:',e.message);}
const run=(label,code)=>{try{return vm.runInContext(code,ctx);}catch(e){failed++;console.log('  ✗',label+':',e.message);return null;}};

console.log('2. Required functions exist');
['batchKpis','computeFarmTotals','computeGroupPredictions','computePredictions','computeSiloForecast','computeFarmAlerts','measuredFeedToDate','feedEatenMeasured',
 'readingEndOfDayKg','balanceOnEndOfDay','shedFeedOn','shedFeedOnRaw','resultPlanEndDate','autoPlanForShed','farmTotalsEarly','renderFarmKpiCard','renderFeedPlanner','batchInfoHtml','batchInfoForProdwise','openBatchInfoModal','biBirdStats',
 'siloSettingsBarHtml','renderSettingsFarmHistoryCard','fhRowHtml','summarizeBatchData','mergeCloudFarmHistory','siloReadTime','siloConfidence','siloSafetyDays',
 'fmtFeed','feedIn','feedOut','pairSwitchHtml','historyKpis','farmFeedToOrder','recordProjectionSnapshot','mergeProjectionLog','projectionLogHtml','finalUpliftFactor','feedPlan','packTrucks','feedPlanHtml','nextFeedTypeDue','readingIncludesDayDelivery','deliveryInQuestionHtml','refreshLoadsViews','leftoverNoteText','projLeftoverText']
 .forEach(n=>ok(run('typeof '+n,`typeof ${n}`)==='function','missing function: '+n));

console.log('3. Formulas (batchKpis)');
const k=run('batchKpis',`batchKpis({feedKg:1700000,liveWeightKg:1000000,birds:400000,ageBirdSum:400000*44,placed:420000,mortality:20000,targetKg:2.45})`);
if(k){ok(near(k.fcr,1.7,1e-9),'FCR = feed ÷ live weight');ok(near(k.alw,2.5,1e-9),'ALW = live weight ÷ birds');ok(near(k.avgAge,44,1e-9),'avg age');
  ok(near(k.livability,100-20000/420000*100,1e-9),'livability = 100 − mortality %');ok(near(k.cfcr,1.7-(2.5-2.45)*0.27,1e-9),'cFCR Baiada');
  ok(near(k.cfcrInd,1.7-(2.5-2.45)/3.2,1e-9),'cFCR Industry');ok(near(k.pif,k.livability*2.5/(44*1.7)*100,1e-9),'PIF');}

console.log('4. Made-up farm: projection, silos, alerts, history');
run('setup',`
schedulePush=function(){};scheduleHistoryPush=function(){};saveState=function(){};saveSiloData=function(){};savePredState=function(){};
var T=dateOnly(new Date());
farmData=buildDefaultFarmData('T1');predState.batchNumber='T1';
farmData.sheds.forEach((s,i)=>{s.placementDate=addDays(T,-32);s.cleanoutDate=addDays(T,20);s.initialPopulation=50000;s.mortality=1200;s.mortalityUpdatedAt=addDays(T,-2);
  s.targetCurve={7:0.18,14:0.47,21:0.98,28:1.58};});
[0,1,2].forEach(i=>{farmData.sheds[i].pickups=[{date:addDays(T,-1),birds:8000,isFinal:false,totalWeightKg:8000*1.85,totalWeightKgFromExcel:8000*1.85,source:'excel'}];});
farmLoads=[];
[-30,-24,-18,-12,-6,-1].forEach((d,i)=>{saveLoad({date:addDays(T,d),feedType:'grower',plannedKg:120000,splitKg:{1:30000,2:30000,3:30000,4:30000},note:'',actualKg:120000+i*100});});
saveLoad({date:addDays(T,3),feedType:'finisher',plannedKg:60000,splitKg:{1:30000,2:30000,3:0,4:0},note:'',actualKg:null});
const rd=(d,a,b)=>({date:iso(addDays(T,d)),silo1Rings:a,silo2Rings:b,silo3Rings:null,time:'pm'});
[1,2,3,4].forEach(g=>{siloData[g]={readings:[rd(-20,4,4),rd(-14,3,3),rd(-8,4,3),rd(-2,3,2)],deliveries:[]};});
predState.carryoverFarmKg=20000;predState.siloConfidencePct=90;predState.safetyDays=1;
predState.farmHistory=[];addFarmHistoryRec({batch:'T0',endDate:iso(addDays(T,-80)),source:'auto',placed:400000,picked:380000,liveWeightKg:1050000,feedKg:1800000,avgAge:44});
autoPlanCache=new Map();gompertzCache=new Map();`);
const t=run('computeFarmTotals','computeFarmTotals()');
if(t){const fin=['totalFeed','totalLiveWeight','fcr','cfcr','cfcrInd','pif','avgWeight','livability','weightedAge'].every(x=>Number.isFinite(t[x]));
  ok(t.hasData,'projection has data');ok(fin,'projection numbers are all finite');ok(t.fcr>0.8&&t.fcr<3,'FCR in a sane range ('+(t.fcr&&t.fcr.toFixed(3))+')');
  ok(!!t.feedMeasured,'measured feed-to-date is used when every pair has readings');
  ok(near(t.fcr,t.totalFeed/t.totalLiveWeight,1e-9),'projection FCR = feed ÷ live weight');}
const e=run('farmTotalsEarly','farmTotalsEarly()');
if(e&&t)ok(e.totalFeed<=t.totalFeed,'early-finish range uses no more feed than the clean-out date');
const bw=run('balanceWalker',`(()=>{let n=0,bad=0;const T=dateOnly(new Date());for(const ro of [true,false])[1,2,3,4].forEach(g=>{const w=balanceWalker(g,ro);for(let i=-25;i<=25;i++){const d=addDays(T,i),a=balanceOnEndOfDay(g,d,ro),b=w(d);n++;if(a!==b)bad++;}});return {n,bad};})()`);
ok(bw&&bw.n===408&&bw.bad===0,'speed: one walk per forecast gives exactly the same silo balances (2026-12-15)');
const fc=run('computeSiloForecast',`[1,2,3,4].map(g=>computeSiloForecast(g,{start:0,end:14},{realOnly:true}))`);
if(fc)ok(fc.every(f=>f.rows.length===15&&f.rows.every(r=>r.safety>=0)),'silo forecast rows + safety stock');
const al=run('computeFarmAlerts','computeFarmAlerts()');
if(al)ok(Array.isArray(al)&&al.every(a=>!/NaN|undefined|Infinity/.test(a.msg)),'alerts are clean ('+al.length+')');
const gs=run('growing slowly alert',`(()=>{const sev=daysBehindSeverity;daysBehindSeverity=()=>'bad';notifPrefs.shedPerformance=true;const s8=farmData.sheds[7],co=s8.cleanoutDate;
  const a=computeFarmAlerts().filter(x=>/Growing slowly/.test(x.msg));s8.cleanoutDate=addDays(T,5);
  const b=computeFarmAlerts().filter(x=>/Growing slowly/.test(x.msg));s8.cleanoutDate=co;daysBehindSeverity=sev;return {a:a.map(x=>x.kind+':'+x.shedId),b:b.map(x=>x.shedId)};})()`);
if(gs){ok(gs.a.length>0&&gs.a.every(x=>x.startsWith('warn:')),'growing-slowly alert is amber');ok(gs.a.some(x=>x==='warn:8')&&gs.b.includes(8),'growing-slowly alert still shown in the last 7 days before clean-out (soft alarm, 2026-10-29)');}
run('readings confidence',`(()=>{const r=siloData[1].readings[siloData[1].readings.length-1];return readingEndOfDayKg(1,r,deliveriesKgOn);})()`);

console.log('5. Rendered cards have no NaN / undefined');
const html={kpi:'renderFarmKpiCard()',planner:'renderFeedPlanner(1,shedsForGroup(1),T)',siloBar:'siloSettingsBarHtml()',history:'renderSettingsFarmHistoryCard()',
  batchInfo:'batchInfoHtml(Object.assign(batchInfoForProdwise(),{events:[{name:"Audit",date:iso(addDays(T,5)),color:"#f90"}]}))',
  pairSwitch:'pairSwitchHtml(1,"pred")',feedPlan:'feedPlanHtml()',fhRow:'fhRowHtml(predState.farmHistory[0])'};
for(const [n,c] of Object.entries(html)){const h=run('render '+n,c);if(h!=null){const txt=String(h).replace(/<[^>]+>/g,' ');ok(!/\bNaN\b|\bundefined\b|Infinity/.test(txt),n+' renders without NaN/undefined');}}

console.log('5b. Final pickup uplift');
const up=run('uplift',`(()=>{predState.finalUpliftPct=0;autoPlanCache=new Map();const a=computeFarmTotals();predState.finalUpliftPct=8;autoPlanCache=new Map();const b=computeFarmTotals();return [a.totalLiveWeight,b.totalLiveWeight,a.totalFeed,b.totalFeed,b.cfcr<a.cfcr];})()`);
if(up){ok(up[1]>up[0],'+8% raises projected live weight');ok(near(up[2],up[3],1),'uplift does not change feed');ok(up[4],'uplift lowers cFCR');}

console.log('5c. Auto plan respects logged (kill-sheet) pickups');
const ap=run('auto plan',`(()=>{const s=farmData.sheds[3];s.pickups=[{date:addDays(T,2),birds:6000,isFinal:false,totalWeightKg:6000*2,weightEstimated:true,source:'manual'},{date:addDays(T,4),birds:7000,isFinal:false,totalWeightKg:7000*2.1,weightEstimated:true,source:'manual'}];
  autoPlanCache=new Map();const plan=autoPlanForShed(s);const last=addDays(T,4);
  const regs=plan.filter(x=>!x.isFinal).map(x=>dateOnly(x.date)).sort((a,b)=>a-b);
  return [plan.every(x=>dateOnly(x.date)>last),regs.every((d,i)=>!i||daysBetween(regs[i-1],d)>=3),Math.round(Number(fhRowHtml&&1))];})()`);
if(ap){ok(ap[0],'auto plan starts after the last logged pickup');ok(ap[1],'auto pickups are at least 3 days apart');}

console.log('5c2. Leftover only comes off the docket total');
const lo=run('leftover',`(()=>{predState.farmLeftoverKg=null;predState.farmFeedOverride=null;const a=computeFarmTotals().totalFeed;predState.farmLeftoverKg=30000;const b=computeFarmTotals().totalFeed;
  predState.farmFeedOverride=1500000;const c=computeFarmTotals().totalFeed;predState.farmLeftoverKg=null;predState.farmFeedOverride=null;return [a,b,c];})()`);
if(lo){ok(near(lo[0],lo[1],1),'auto estimate ignores the leftover');ok(near(lo[2],1500000+20000-30000,1),'docket total = docket + carry-over − leftover');}

console.log('5d. Feed plan + 60 t trucks');
const pk=run('packTrucks',`(()=>{const sum=tr=>{const per={};tr.forEach(t=>Object.entries(t).forEach(([g,v])=>per[g]=(per[g]||0)+v));return per;};
  const st=packTrucks({1:31281,2:31139,3:31410,4:30970},'simple'),gr=packTrucks({1:104270,2:103795,3:104700,4:103232},'simple'),fi=packTrucks({1:0,2:0,3:0,4:56000},'simple'),an=packTrucks({1:40000,2:20000,3:0,4:70000},'any15');
  const all60=[st,gr,fi,an].every(L=>L.every(t=>Object.values(t).reduce((a,v)=>a+v,0)===60000));
  return [st.length,JSON.stringify(sum(st)),gr.length,JSON.stringify(sum(gr)),fi.length,all60,Object.entries(sum(an)).every(([g,v])=>v>={1:40000,2:20000,3:0,4:70000}[g])];})()`);
if(pk){ok(pk[0]===3&&pk[1]==='{"1":45000,"2":45000,"3":45000,"4":45000}','starter: 3 trucks, 45 t per pair');ok(pk[2]===7&&pk[3]==='{"1":105000,"2":105000,"3":105000,"4":105000}','grower: 7 trucks, 105 t per pair');
  ok(pk[4]===1,'one finisher truck for one pair');ok(pk[5],'every truck is exactly 60 t');ok(pk[6],'never below what each pair needs');}
const fp=run('feedPlan',`(()=>{const p=feedPlan();return p&&FEED_PLAN_TYPES.every(t=>p.pairs.every(g=>Number.isFinite(p.rows[g][t].ordered)&&Number.isFinite(p.rows[g][t].still)));})()`);
ok(fp===true,'feed plan numbers are finite');
const fc2=run('carry',`(()=>{const p=feedPlan();return p.farm.withdrawal.ordered-p.pairs.reduce((s,g)=>s+p.rows[g].withdrawal.ordered,0);})()`);
ok(fc2===20000,'carry-over counts as withdrawal in the farm total');
const qs=run('quota slack',`(()=>{const keepL=farmLoads,keepP=farmData.sheds.map(x=>x.initialPopulation);farmLoads=farmLoads.filter(l=>l.feedType!=='finisher');
  const at=n=>{farmData.sheds.forEach(x=>{if(x.placementDate)x.initialPopulation=n;});const p=feedPlan();return p.left.finisher+'/'+p.trucks.finisher.length;};
  const a=at(52700),b=at(54000),c=at(52500);farmLoads=keepL;farmData.sheds.forEach((x,i)=>x.initialPopulation=keepP[i]);return [a,b,c,farmData.sheds.filter(x=>x.placementDate).length].join('|');})()`);
const qp=run('quota past',`(()=>{const keepL=farmLoads;const D=iso(dateOnly(new Date()));farmLoads=farmLoads.filter(l=>l.feedType!=='finisher'&&l.feedType!=='withdrawal');
  const mk=(t,sp)=>({id:'q'+Math.random(),date:D,feedType:t,plannedKg:60000,splitKg:sp});
  for(let i=0;i<3;i++)farmLoads.push(mk('finisher',{1:60000,2:0,3:0,4:0}));
  const p0=feedPlan(),a=p0.rows[1].finisher.still>0&&p0.left.finisher>0;
  farmLoads.push(mk('withdrawal',{1:60000,2:0,3:0,4:0}));const p1=feedPlan(),b=p1.rows[1].finisher.still===0&&p1.rows[1].finisher.past===true&&p1.rows[2].finisher.still>0;
  farmLoads=keepL;return a+'|'+b;})()`);
ok(qp==='true|true','a pair with withdrawal booked asks for no more finisher; the other pairs still do: '+qp);
ok(qs==='14/14|15/15|14/14|8','finisher: 8 × 52,700 birds (843 t, 3 t over 14 loads) → 14 loads, not 15; 8 × 54,000 (864 t) → 15: '+qs);

console.log('6. Projection log');
const pl=run('projection log',`(()=>{const y=iso(addDays(T,-1)),pre=iso(addDays(T,-40));
  predState.projectionLog=[{d:pre,feed:9,fcr:1.7,cfcr:1.6,alw:2.7,age:44,liv:95,m:'old',at:1},{d:y,feed:1,fcr:1.7,cfcr:1.6,alw:2.7,age:44,liv:95,m:'old',at:1}];
  const shown=batchProjectionLog().map(x=>x.d).join(',');
  recordProjectionSnapshot(computeFarmTotals());const n1=predState.projectionLog.length;const kept=predState.projectionLog.some(x=>x.d===pre);recordProjectionSnapshot(computeFarmTotals());const n2=predState.projectionLog.length;
  mergeProjectionLog([{d:y,feed:2,fcr:1.8,cfcr:1.7,alw:2.7,age:44,liv:95,m:'old',at:5}]);const merged=predState.projectionLog[0].feed;
  const tagged=predState.projectionLog.find(x=>x.d===iso(T));const other=(predState.projectionLog.push({d:iso(T),feed:5,fcr:1.7,cfcr:1.6,alw:2.7,age:44,liv:95,m:'x',at:9,b:'OTHER'}),batchProjectionLog().filter(x=>x.b==='OTHER').length);predState.projectionLog.pop();
  return [n1,n2,merged,String(projectionLogHtml()).replace(/<[^>]+>/g,' '),shown===y,kept,tagged&&tagged.b,other];})()`);
if(pl){ok(pl[0]===2,'snapshot added for today');ok(pl[1]===2,'one snapshot per day');ok(pl[2]===2,'newer snapshot wins on merge');ok(/model updated/.test(pl[3])&&!/NaN|undefined/.test(pl[3]),'log shows model change, no NaN');
  ok(pl[4]&&!pl[5],"the forecast log keeps only this batch's days (from the first placement): last batch's days are hidden and dropped");
  ok(pl[6]==='T1'&&pl[7]===0,"each forecast day carries its batch number; another batch's day is never shown: "+pl[6]+'/'+pl[7]);}

console.log('7. Farm history merge');
const m=run('merge',`(()=>{const R=(id,b,s)=>({id,batch:b,placed:100,picked:90,liveWeightKg:250,feedKg:400,avgAge:44,savedAt:s});
  predState.farmHistory=[R('a','A',1)];predState.farmHistoryDeleted=[];mergeCloudFarmHistory({farmHistory:[R('b','B',1)]});const u=predState.farmHistory.length;
  predState.farmHistory=[R('a','A-old',1)];mergeCloudFarmHistory({farmHistory:[R('a','A-new',5)]});const nw=predState.farmHistory[0].batch;
  predState.farmHistory=[R('a','A',1),R('b','B',1)];predState.farmHistoryDeleted=[];deleteFarmHistoryRec('b');mergeCloudFarmHistory({farmHistory:[R('a','A',1),R('b','B',1)]});
  return [u,nw,predState.farmHistory.length];})()`);
if(m){ok(m[0]===2,'union of two devices');ok(m[1]==='A-new','newer edit wins');ok(m[2]===1,'deletions stick');}

console.log('8. Early-morning delivery vs morning reading');
const dt=run('delivery timing',`(()=>{
  const g=1,today=dateOnly(new Date()),ti=iso(today);
  farmLoads=farmLoads.filter(l=>iso(l.date)!==ti);
  // No Received tick and no docket weight yet: the farm's usual timing decides
  saveLoad({date:today,feedType:'finisher',plannedKg:60000,splitKg:{1:30000,2:30000,3:0,4:0},note:'',actualKg:null});
  const r={date:ti,silo1Rings:4,silo2Rings:4,silo3Rings:4,time:'am'};
  siloData[g].readings=siloData[g].readings.filter(x=>x.date!==ti).concat([r]);
  const base=readingTotalKg(r)*siloConfidence(),eat=groupDailyFeedOn(shedsForGroup(g),today);
  predState.deliveryTiming='early';const early=readingEndOfDayKg(g,r,deliveriesKgOn);const eatenEarly=feedEatenMeasured().pairs.find(p=>p.g===g).delivered;
  predState.deliveryTiming='day';const day=readingEndOfDayKg(g,r,deliveriesKgOn);const eatenDay=feedEatenMeasured().pairs.find(p=>p.g===g).delivered;
  // The Received tick on today's load wins over the farm setting (2026-11-23: a truck not in yet was taken as in)
  const ld=farmLoads.find(l=>iso(l.date)===ti);
  predState.deliveryTiming='early';ld.received=false;const notIn=readingEndOfDayKg(g,r,deliveriesKgOn);
  predState.deliveryTiming='day';ld.received=true;const isIn=readingEndOfDayKg(g,r,deliveriesKgOn);
  delete ld.received;
  r.deliveryIn=true;const override=readingEndOfDayKg(g,r,deliveriesKgOn);
  r.time='pm';delete r.deliveryIn;const evening=readingEndOfDayKg(g,r,deliveriesKgOn);
  predState.deliveryTiming='early';
  return {early:early-(base-eat),day:day-(base+deliveriesKgOn(g,today)-eat),override:override-(base-eat),evening:evening-base,diffDelivered:eatenEarly-eatenDay,load:deliveriesKgOn(g,today),
    notIn:notIn-(base+deliveriesKgOn(g,today)-eat),isIn:isIn-(base-eat)};
})()`);
if(dt){ok(near(dt.early,0,1),'early delivery: morning reading is not topped up again');ok(near(dt.day,0,1),'daytime delivery: morning reading adds that day\'s load');
  ok(near(dt.override,0,1),'per-reading "already in" answer wins over the setting');ok(near(dt.evening,0,1),'evening reading unaffected');
  ok(near(dt.diffDelivered,dt.load,1),'eaten-so-far counts the early load as delivered before the reading');
  ok(near(dt.notIn,0,1),'load not ticked Received: morning reading adds it, even with Early AM');
  ok(near(dt.isIn,0,1),'load ticked Received: already in the reading, even with During day');}

console.log('9. Pickup birds edited inline');
const pb=run('pickup birds',`(()=>{
  const sh=farmData.sheds[0];const p=sh.pickups[0];const d=iso(p.date);
  p.weightEstimated=false;p.totalWeightKg=8000*1.85;p.birds=8000;
  setPickupBirds(1,d,'8100');const keptTotal=p.totalWeightKg,b1=p.birds;
  p.weightEstimated=true;setPickupBirds(1,d,'8200');const avgKept=p.totalWeightKg/p.birds;gompertzCache=new Map();const estAvg=estimatedPickupWeight(sh,dateOnly(p.date));
  setPickupBirds(1,d,'0');const unchanged=p.birds;
  pickupsModalOpen=true;let html='';try{refreshPickupsModal();}catch(e){html='ERR '+e.message;}pickupsModalOpen=false;
  return {keptTotal,b1,avgKept,estAvg,unchanged,html};
})()`);
if(pb){ok(pb.b1===8100,'birds saved');ok(near(pb.keptTotal,14800,0.01),'kill-sheet total kept when birds change');
  ok(near(pb.avgKept,pb.estAvg,1e-3),'estimated weight keeps the curve average');ok(pb.unchanged===8200,'0 birds rejected');ok(!pb.html,'Pickups tool renders');}

console.log('10. Clean-out shortcut + pair arrows');
const co=run('cleanout set all',`(()=>{
  const sh=farmData.sheds;const before=sh.map(s=>s.cleanoutDate&&iso(s.cleanoutDate));
  const fin=sh.find(s=>finalPickupOf(s));
  // a clean-out date 20 days ahead (a fixed date turned into "the day after tomorrow" and starved the silo tests)
  const CO=iso(addDays(dateOnly(new Date()),20));
  const n=setAllCleanoutDates(CO);
  const after=sh.filter(s=>s.placementDate&&!finalPickupOf(s)).every(s=>iso(s.cleanoutDate)===CO);
  const html=renderCleanoutDashCard();
  const prev=pairStepHtml(1,'shed'),next=pairStepHtml(4,'pred',1);
  return {n,after,finKept:!fin||iso(fin.cleanoutDate)!==CO||iso(finalPickupOf(fin).date)===CO,
    hasInputs:/data-field="cleanoutDate"/.test(html),hasSetAll:/dcoSetAllBtn/.test(html)||n<2,
    prevWrap:/data-tab="g4"/.test(prev),nextWrap:/data-predgroup="1"/.test(next)};
})()`);
if(co){ok(co.n>0&&co.after,'set all applies to open sheds');ok(co.finKept,'final pickup keeps its date');
  ok(co.hasInputs,'clean-out dates editable on dashboard');ok(co.hasSetAll,'set-all row shown');ok(co.prevWrap&&co.nextWrap,'pair arrows wrap 1↔4');}

console.log('11. Estimated pickup weight follows a later real weighing');
const ew=run('est follows real',`(()=>{
  const sh=farmData.sheds[1];const pl=dateOnly(sh.placementDate);
  sh.pickups=[{date:addDays(pl,31),birds:8000,isFinal:false,totalWeightKg:null,source:'manual'},
              {date:addDays(pl,35),birds:6000,isFinal:false,totalWeightKg:6000*2.4,source:'manual',weightEstimated:true}];
  gompertzCache=new Map();refreshEstimatedPickupWeights(sh);const before=sh.pickups[1].totalWeightKg/6000;
  sh.pickups[0].totalWeightKg=8000*2.05;sh.pickups[0].totalWeightKgManual=true;
  gompertzCache=new Map();const moved=refreshEstimatedPickupWeights(sh);const after=sh.pickups[1].totalWeightKg/6000;
  sh.pickups[0].totalWeightKg=8000*2.25;gompertzCache=new Map();refreshEstimatedPickupWeights(sh);const after2=sh.pickups[1].totalWeightKg/6000;
  gompertzCache=new Map();const again=refreshEstimatedPickupWeights(sh);
  return {before,after,after2,moved,again,birds:sh.pickups[1].birds,est:sh.pickups[1].weightEstimated};
})()`);
if(ew){ok(ew.moved&&Math.abs(ew.after-ew.before)>0.01,'est pickup re-projects when day-31 weight arrives');
  ok(ew.after2>ew.after,'heavier day-31 weight → heavier day-35 estimate');ok(ew.after>2.05,'day-35 estimate grows on from day-31 weight');
  ok(!ew.again,'refresh is stable (no change on repeat)');ok(ew.birds===6000&&ew.est,'birds and est flag kept');}

console.log('12. Silo levels: one open at a time, silo per load, starter silo');
const sl=run('silo plan',`(()=>{
  const T=dateOnly(new Date());const g=1;
  siloData[g]={readings:[{date:iso(addDays(T,-1)),silo1Rings:3,silo2Rings:2,silo3Rings:0,time:'pm',open:[3]}],deliveries:[]};
  const keepLoads=farmLoads;
  farmLoads=[normalizeLoad({id:'L1',date:iso(addDays(T,2)),feedType:'finisher',plannedKg:24000,splitKg:{1:24000,2:0,3:0,4:0},siloFor:{1:2}})];
  const persisted=JSON.parse(JSON.stringify(serializeFarmLoads()))[0].siloFor;
  const ser=JSON.parse(JSON.stringify(serializeSiloDataForCloud()))[1].readings[0].open;
  const keepConf=predState.siloConfidencePct;predState.siloConfidencePct=100;   // picture = rings as read; forecast equal at 100%
  const plan=siloLevelPlan(g,{until:addDays(T,8)});
  const d0=plan.days[0];const s3First=d0.kg[2]<plan.start.kg[2];const s1Same=d0.kg[0]===plan.start.kg[0]||d0.kg[2]>0;
  const delRow=plan.days.find(r=>r.del.length);
  const totalsMatch=plan.days.every(r=>Math.abs(r.total-Math.max(0,balanceOnEndOfDay(g,r.date,true)))<2||r.short>0);
  predState.siloConfidencePct=keepConf;
  predState.starterSilo={1:3,2:null,3:null,4:null};
  const st=starterSiloStatus(g);
  predState.starterSilo={1:null,2:null,3:null,4:null};
  const pick=starterSiloStatus(g);
  farmLoads=keepLoads;
  return {persisted,ser,s3First,s1Same,delSilo:delRow&&delRow.del[0].silo,totalsMatch,stState:st&&st.state,pickState:pick&&pick.state,openStart:plan.start.open};
})()`);
if(sl){ok(sl.persisted&&sl.persisted[1]===2,'load keeps its silo');ok(Array.isArray(sl.ser)&&sl.ser[0]===3,'reading keeps open silo');
  ok(sl.openStart.join()==='3','marked open silo used');ok(sl.s3First,'open silo empties first');ok(sl.delSilo===2,'load goes into its silo');
  ok(sl.totalsMatch,'silo totals match the feed forecast');ok(['ready','ontrack','action','watch'].includes(sl.stState),'starter status computed ('+sl.stState+')');ok(sl.pickState==='pick','no starter silo → pick');}

console.log('13. Silo picture never changes the feed calculations');
const nc=run('silo fields are display-only',`(()=>{
  const T=dateOnly(new Date());
  const fp=()=>JSON.stringify([1,2,3,4].map(g=>{const f=computeSiloForecast(g,{start:0,end:21},{realOnly:true});return [f.rows.map(r=>Math.round(r.balance)),f.depletedDate&&iso(f.depletedDate),Math.round(readingEndOfDayKg(g,latestReading(g))||0),Math.round(deliveriesSinceLatestReading(g))];}).concat([Math.round(feedEatenMeasured().eaten)]));
  [1,2,3,4].forEach(g=>{siloData[g]={readings:[{date:iso(addDays(T,-1)),silo1Rings:3,silo2Rings:2,silo3Rings:0,time:'pm'}],deliveries:[]};});
  const keep=farmLoads;farmLoads=[normalizeLoad({id:'n1',date:iso(addDays(T,2)),feedType:'finisher',plannedKg:60000,splitKg:{1:30000,2:30000,3:0,4:0}})];
  const before=fp();
  [1,2,3,4].forEach(g=>{siloData[g].readings[0].open=[1,3];});farmLoads[0].siloFor={1:3,2:1};predState.starterSilo={1:3,2:1,3:2,4:null};
  const after=fp();
  predState.starterSilo={1:null,2:null,3:null,4:null};farmLoads=keep;
  return before===after;
})()`);
ok(nc===true,'open silos, silo per load and starter silo leave every feed number unchanged');

console.log('14. Split load into two silos (Silo 3+1)');
const sp2=run('silo 3+1',`(()=>{
  const T=dateOnly(new Date());const g=1;
  siloData[g]={readings:[{date:iso(addDays(T,-1)),silo1Rings:0,silo2Rings:3,silo3Rings:3,time:'pm',open:[2]}],deliveries:[]};
  const keep=farmLoads;
  farmLoads=[normalizeLoad({id:'S1',date:iso(addDays(T,1)),feedType:'finisher',plannedKg:30000,splitKg:{1:30000,2:0,3:0,4:0},siloFor:{1:[3,1]}})];
  const ser=JSON.parse(JSON.stringify(serializeFarmLoads()))[0].siloFor[1];
  const plan=siloLevelPlan(g,{until:addDays(T,2)});const row=plan.days.find(r=>r.del.length);
  const lbl=siloListLabel(loadSilosFor(farmLoads[0],g));
  farmLoads=keep;
  return {ser,dels:row.del.map(d=>[d.silo,Math.round(d.kg)]),over:row.overflow.length,lbl};
})()`);
if(sp2){ok(Array.isArray(sp2.ser)&&sp2.ser.join()==='3,1','split saved as [3,1]');ok(sp2.lbl==='Silo 3+1','label Silo 3+1');
  ok(sp2.dels[0][0]===3&&sp2.dels[1]&&sp2.dels[1][0]===1,'fills Silo 3 first, rest into Silo 1');ok(sp2.dels.reduce((a,d)=>a+d[1],0)===30000,'whole load placed');ok(sp2.over===0,'no overflow');}

console.log('15. Farm profile silo numbers');
const fpn=run('silo numbers',`(()=>{
  const a=[1,2,3,4].map(g=>[1,2,3].map(n=>siloNumber(g,n)).join(''));
  predState.siloStart=1;const b=[1,2,3,4].map(g=>[1,2,3].map(n=>siloNumber(g,n)).join(','));const lbl=siloListLabel([3,1],2);
  predState.siloStart=13;const c=siloNumber(4,3);
  predState.siloStart=null;
  return {a:a.join('|'),b:b.join('|'),lbl,c};
})()`);
if(fpn){ok(fpn.a==='123|456|789|101112','not set: farm-wide 1–12 (fixed 12-silo layout)');ok(fpn.b==='1,2,3|4,5,6|7,8,9|10,11,12','1–12: pairs get 1-3, 4-6, 7-9, 10-12');
  ok(fpn.lbl==='Silo 6+4','split label uses farm numbers');ok(fpn.c===24,'13–24 range');}

console.log('16. Estimated-weight reminder and kill-sheet weight in the daily table');
const kr=run('kill sheet display',`(()=>{
  const T=dateOnly(new Date());const sh=farmData.sheds[2];const keep=sh.pickups;const pl=dateOnly(sh.placementDate);
  sh.pickups=[{date:T,birds:4000,isFinal:false,totalWeightKg:4000*1.811,source:'manual'},{date:addDays(T,-1),birds:5000,isFinal:false,totalWeightKg:5000*2.0,source:'manual',weightEstimated:true},{date:addDays(T,2),birds:6000,isFinal:false,totalWeightKg:6000*2.2,source:'manual',weightEstimated:true}];
  gompertzCache=new Map();
  const al=computeFarmAlerts().filter(a=>/kill-sheet weight for the/.test(a.msg)&&/Shed 3</.test(a.msg)).length;
  const html=renderDailyPerformance(sh);
  sh.pickups=keep;gompertzCache=new Map();
  return {al,kill:/Kill sheet/.test(html)&&/1\.811/.test(html),est:/>Est</.test(html)};
})()`);
if(kr){ok(kr.al===1,'reminder only for the past pickup still on est. weight');ok(kr.kill,'pickup day shows the kill-sheet weight');ok(kr.est,'estimated pickup shows Est');}

const ea=run('app estimate vs plant',`(()=>{
  const T=dateOnly(new Date()),sh=farmData.sheds[2],keep={p:sh.pickups,t:sh.targetCurve},pl=dateOnly(sh.placementDate),D=n=>addDays(pl,n),r={};
  const kg=()=>{gompertzCache=new Map();const f=forecastWeightModeAware(sh,D(30));return f&&f.kg;};
  try{sh.targetCurve={7:.19,14:.48,21:.95,28:1.5};
    // kept: the estimate stays when the kill sheet goes in, through a save and a cloud copy
    sh.pickups=[{date:D(30),birds:5000,isFinal:false,totalWeightKg:1,source:'manual',weightEstimated:true}];gompertzCache=new Map();
    refreshEstimatedPickupWeights(sh);const e=sh.pickups[0].estKg;r.est=e>0&&Math.abs(e-estimatedPickupWeight(sh,D(30)))<0.001;
    const wait=pickupEstimateInfo(sh,sh.pickups[0]);r.wait=wait.pct===null;
    setPickupAvgWeight(3,iso(D(30)),String(e/1.04));const p=sh.pickups[0],i=pickupEstimateInfo(sh,p);
    r.kept=p.estKg===e&&!p.weightEstimated&&Math.abs(i.pct-4)<0.05&&i.kept;
    const g0=localStorage.getItem;try{localStorage.getItem=k=>k===STORAGE_KEY?JSON.stringify(farmData):null;r.saved=loadState().sheds[2].pickups[0].estKg===e;}finally{localStorage.getItem=g0;}r.cloud=farmDataForCloud().sheds[2].pickups[0].estKg===e;
    dailyRangeState={mode:'cycle',start:28,end:32};const h=renderDailyPerformance(sh);r.html=/App vs plant/.test(h)&&/\\+4\\.0%/.test(h)&&/w-off am/.test(h)&&!/undefined|NaN/.test(h);globalThis.__dt=h;
    // not kept (older pickup): worked out without this or later weights
    const bk=x=>{sh.pickups=[{date:D(30),birds:5000,totalWeightKg:5000*x},{date:D(31),birds:4000,totalWeightKg:4000*x}];gompertzCache=new Map();return pickupEstimateInfo(sh,sh.pickups[0]);};
    const a=bk(1.2),b=bk(2.4);r.back=!a.kept&&a.kg>0&&a.kg===b.kg&&a.pct>b.pct;
    const c0=gompertzCache;pickupEstimateInfo(sh,sh.pickups[1]);r.cache=gompertzCache===c0;
    sh.pickups=[];const plain=kg();sh.pickups=[{date:D(30),birds:5000,totalWeightKg:9000,estKg:9.9}];r.display=Math.abs(kg()-(()=>{delete sh.pickups[0].estKg;return kg();})())<1e-9;
  }finally{sh.pickups=keep.p;sh.targetCurve=keep.t;gompertzCache=new Map();dailyRangeState={...DEFAULT_DAILY_RANGE};saveState();}
  return r;})()`);
if(ea){ok(ea.est&&ea.wait,'an estimated pickup keeps the app estimate and waits for the plant');ok(ea.kept&&ea.saved&&ea.cloud,'the estimate stays when the kill sheet goes in, on this device and in the cloud');
  ok(ea.html,'daily table: app estimate and how far off it was');ok(ea.back,'an older pickup: worked out without its own or later weights');ok(ea.cache&&ea.display,'display only: no forecast changes');
  if(!Object.values(ea).every(Boolean))console.log(ea);
  if(process.env.DT_SHOT)fs.writeFileSync(process.env.DT_SHOT,`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${path.join(ROOT,'prodwise.css')}"><style>body{padding:16px;margin:0}</style></head><body style="background:var(--surface)">${run('dt','__dt')}</body></html>`);}

console.log('17. Sync merge: a stale device never overwrites newer work');
const mg=run('sync merge',`(()=>{
  const base={farmData:{sheds:[{id:1,pickups:[{date:'2026-10-02',birds:4230}]}]},siloData:{1:{readings:[{date:'2026-10-06',silo1Rings:3}]}},farmLoads:[{id:'L1',plannedKg:60000},{id:'L3',plannedKg:30000}],predictions:{starterSilo:{1:null,2:null},siloConfidencePct:90,projectionLog:[{d:'2026-10-06',feed:1}]}};
  const theirs=JSON.parse(JSON.stringify(base));   // laptop last night
  theirs.siloData[1].readings[0].open=[2];theirs.predictions.starterSilo={1:2,2:3};theirs.farmLoads[0].siloFor={1:[3,1]};theirs.farmLoads.push({id:'L2',plannedKg:60000});theirs.predictions.siloConfidencePct=95;
  const ours=JSON.parse(JSON.stringify(base));     // office tab left open since yesterday
  ours.predictions.projectionLog.push({d:'2026-10-07',feed:2});ours.farmData.sheds[0].pickups.push({date:'2026-10-08',birds:7000,weightEstimated:true});ours.farmLoads=ours.farmLoads.filter(l=>l.id!=='L3');ours.predictions.siloConfidencePct=85;
  const m=syncMerge(base,ours,theirs);
  const noBase=syncMerge(undefined,ours,theirs);
  return {open:m.siloData[1].readings[0].open,starter:m.predictions.starterSilo,siloFor:m.farmLoads.find(l=>l.id==='L1').siloFor,l2:!!m.farmLoads.find(l=>l.id==='L2'),l3:!!m.farmLoads.find(l=>l.id==='L3'),
    log:m.predictions.projectionLog.map(x=>x.d).join(','),pick:m.farmData.sheds[0].pickups.length,conf:m.predictions.siloConfidencePct,
    nbOpen:noBase.siloData[1].readings[0].open,nbL2:!!noBase.farmLoads.find(l=>l.id==='L2'),same:syncEq(syncMerge(base,base,theirs),theirs)};
})()`);
if(mg){ok(mg.open&&mg.open[0]===2,'laptop open-silo marks kept');ok(mg.starter[1]===2&&mg.starter[2]===3,'laptop starter silos kept');ok(mg.siloFor&&mg.siloFor[1]&&mg.siloFor[1][0]===3,'laptop silo-per-load kept');
  ok(mg.l2,'laptop new load kept');ok(!mg.l3,'office deletion kept');ok(mg.log==='2026-10-06,2026-10-07','office projection log kept');ok(mg.pick===2,'office new pickup kept');
  ok(mg.conf===85,'same field on both: this device wins');ok(mg.nbOpen&&mg.nbL2,'no saved base: union, nothing lost');ok(mg.same,'no local edits: cloud taken as is');}

console.log('20. Silo reading times: every session logged, latest drives the day, delete reverts');
const rt=run('reading log',`(()=>{
  const g=4;const T=iso(new Date());siloData[g]={readings:[],deliveries:[]};
  setSiloRingsForToday(g,1,3);setSiloRingsForToday(g,2,2);            // one session (same sitting)
  const s=siloData[g];const n1=s.log.length;
  s.log[0].at=new Date(Date.now()-3*3600e3).toISOString();           // pretend it was 3 h ago
  setSiloRingsForToday(g,1,1);                                        // new session
  const n2=s.log.length;const day=s.readings.find(r=>r.date===T);const after2=day.silo1Rings;const hasAt=!!day.at;
  const ser=JSON.parse(JSON.stringify(serializeSiloDataForCloud()))[g];
  window.confirm=()=>true;const keepUndo=showUndoToast;showUndoToast=function(){};
  deleteReadingSession(g,s.log[1].id);
  const back=s.readings.find(r=>r.date===T).silo1Rings;
  deleteReadingSession(g,s.log[0].id);
  const gone=!s.readings.find(r=>r.date===T);
  showUndoToast=keepUndo;siloData[g]={readings:[],deliveries:[]};
  return {n1,n2,after2,hasAt,serLog:ser.log.length,serAt:!!ser.readings[0].at,back,gone};
})()`);
if(rt){ok(rt.n1===1,'taps in one sitting = one session');ok(rt.n2===2,'later reading = new session');ok(rt.after2===1&&rt.hasAt,"day's reading = latest session, with its time");
  ok(rt.serLog===2&&rt.serAt,'sessions and time are synced');ok(rt.back===3,'deleting the latest goes back to the earlier one');ok(rt.gone,'deleting the last one removes the day');}

console.log('21. Batch window: birds after this week; Farm profile Save/Cancel; Pickups calendar');
const b21=run('batch week + profile + calendar',`(()=>{
  const t=new Date();const k=d=>{const x=new Date(t);x.setDate(x.getDate()+d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};
  const sheds=[{initialPopulation:50000,mortality:1000,pickups:[{date:k(-2),birds:5000},{date:k(3),birds:7000,weightEstimated:true},{date:k(9),birds:9000}],predictedPickups:[{date:k(4),birds:8000}]}];
  const st=biBirdStats(sheds,k(0));
  // profile: draft does nothing until saved
  const keepStart=predState.siloStart;fpDraft={name:farmDisplayName||'',start:siloStart()};fpSetStart(13);const before=siloStart();
  fpDraft.start=13;saveFarmProfile();const after=siloStart();predState.siloStart=keepStart;
  // calendar
  pkView='cal';pkMonth=null;const cal=pkCalendarHtml();pkView='list';
  return {now:st.now,week:st.weekPick,after:st.afterWeek,days:st.weekDays.length,before,after2:after,cal:/pkc-grid/.test(cal)&&/data-pkc-month/.test(cal)};
})()`);
const ps=run('per-shed',`(()=>{const t=new Date();const k=d=>{const x=new Date(t);x.setDate(x.getDate()+d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};const st=biBirdStats([{id:3,initialPopulation:50000,mortality:1000,pickups:[{date:k(-2),birds:5000},{date:k(3),birds:7000}]},{id:4,initialPopulation:40000,mortality:0,pickups:[]}],k(0));const html=batchInfoHtml({number:'1',start:k(-30),end:k(20),today:k(0),sheds:[{name:'3',placement:k(-30),cleanout:k(20)}],birds:st,events:[]});return {s3:st.perShed['3'],s4:st.perShed['4'],cell:/44,000/.test(html)&&/37,000/.test(html)&&/After this week/.test(html)};})()`);
if(ps){ok(ps.s3.now===44000&&ps.s3.week===7000&&ps.s3.after===37000,'per shed: now and after this week');ok(ps.s4.after===40000&&ps.s4.week===0,'shed with no pickup this week');ok(ps.cell,'shed table shows birds now and after');}
if(b21){ok(b21.now===44000&&b21.week===7000&&b21.after===37000&&b21.days===1,'after this week = now − kill-sheet pickups in the next 7 days (no predicted)');
  ok(b21.before===null||b21.before!==13,'farm profile change waits for Save');ok(b21.after2===13,'Save applies it');ok(b21.cal,'pickups calendar renders');}

console.log('22. Batch feed: carry-over counted once; a finished batch uses its delivery dockets');
const f22=run('docket + carry-over',`(()=>{
  const keep={o:predState.farmFeedOverride,c:predState.carryoverFarmKg,l:predState.farmLeftoverKg,loads:farmLoads};
  const a=docketIncludesCarry(1933080,1860080,73000),b=docketIncludesCarry(1860080,1860080,73000),c=docketIncludesCarry(1933080,1860080,0);
  farmLoads=[{id:'x',date:'2026-01-01',plannedKg:60000,actualKg:60000,splitKg:{1:15000,2:15000,3:15000,4:15000}}];predState.carryoverFarmKg=5000;predState.farmLeftoverKg=2000;
  predState.farmFeedOverride=65000;const t1=computeFarmTotals();   // typed total holds the carry-over
  predState.farmFeedOverride=60000;const t2=computeFarmTotals();   // dockets only
  predState.farmFeedOverride=keep.o;predState.carryoverFarmKg=keep.c;predState.farmLeftoverKg=keep.l;farmLoads=keep.loads;
  return {a,b,c,f1:t1.hasData?t1.totalFeed:null,f2:t2.hasData?t2.totalFeed:null,in1:t1.carryInDocket};
})()`);
if(f22){ok(f22.a&&!f22.b&&!f22.c,'docket total = deliveries + carry-over is recognised (and only then)');
  if(f22.f1!=null){ok(f22.f1===63000&&f22.in1,'typed total holding the carry-over: counted once (65 − 2 = 63 t)');ok(f22.f2===63000,'dockets-only total: carry-over added (60 + 5 − 2 = 63 t)');}}

console.log('23. Projected result follows the Ross intake standard; silo readings are a check only');
const f23=run('silo check only',`(()=>{
  const keepSilo=JSON.stringify(siloData),keepLoads=farmLoads;
  const t1=computeFarmTotals();
  // a load and a near-empty silo reading would say the birds ate far more than standard
  farmLoads=[{id:'s23',date:iso(addDays(dateOnly(new Date()),-3)),plannedKg:60000,actualKg:60000,splitKg:{1:60000,2:0,3:0,4:0}}];
  [1,2,3,4].forEach(g=>{siloData[g].readings=[{date:iso(dateOnly(new Date())),silo1Rings:0,silo2Rings:0,silo3Rings:0,time:'pm'}];});
  const t2=computeFarmTotals();
  siloData=JSON.parse(keepSilo);farmLoads=keepLoads;
  return {same:t1.hasData&&t2.hasData&&Math.abs(t1.totalFeed-t2.totalFeed)<1,has:!!t2.feedMeasured,basis:/Ross 308 intake/.test(learnedBasisHtml(t2))};
})()`);
if(f23){ok(f23.same,'silo readings do not change the projected feed');ok(f23.basis,'card says the feed follows the Ross 308 intake');}

// End-to-end: stale office tab pushes into a cloud the laptop has changed (fake cloud)
const pending=[];
pending.push((async()=>{
  const r=await vm.runInContext(`(async()=>{
    const realFetch=fetch;syncFarmName='testfarm';syncConnectedAt=1;
    const base=localSyncPayload();saveSyncBase(base);syncSha='sha-old';
    const theirs=JSON.parse(JSON.stringify(base));theirs.predictions.starterSilo={1:2,2:null,3:null,4:null};theirs.farmLoads=(theirs.farmLoads||[]).concat([{id:'LAPTOP',date:'2026-10-20',feedType:'finisher',plannedKg:60000,splitKg:{1:60000,2:0,3:0,4:0}}]);
    predState.siloConfidencePct=85;   // office's own edit
    let putBody=null;const calls=[];
    fetch=async(url,opt)=>{calls.push((opt&&opt.method)||'GET');
      if(opt&&opt.method==='PUT'){const b=JSON.parse(opt.body);if(b.sha==='sha-old')return {status:409,ok:false,json:async()=>({})};putBody=b;return {status:200,ok:true,json:async()=>({sha:'sha-3'})};}
      return {status:200,ok:true,json:async()=>({sha:'sha-new',data:theirs})};};
    const okPush=await pushToCloud();fetch=realFetch;
    const d=putBody&&putBody.data;
    const out={okPush,calls:calls.join(','),starter:d&&d.predictions.starterSilo[1],laptopLoad:!!(d&&d.farmLoads.find(l=>l.id==='LAPTOP')),conf:d&&d.predictions.siloConfidencePct,localSeesLaptop:!!farmLoads.find(l=>l.id==='LAPTOP'),sha:syncSha};
    farmLoads=farmLoads.filter(l=>l.id!=='LAPTOP');predState.starterSilo={1:null,2:null,3:null,4:null};syncFarmName=null;syncConnectedAt=null;
    return out;
  })()`,ctx);
  console.log('18. Stale tab pushes after another device saved (fake cloud)');
  ok(r.okPush&&r.calls==='PUT,GET,PUT','conflict detected, cloud re-read, merged save');
  ok(r.starter===2&&r.laptopLoad,"other device's starter silo and new load survive");ok(r.conf===85,"this device's own edit saved too");
  ok(r.localSeesLaptop,"this device now shows the other device's changes");ok(r.sha==='sha-3','new cloud version recorded');
})().catch(e=>{failed++;console.log('  ✗ sync end-to-end:',e.message);}));

pending.push(pending[0].then(async()=>{
  const r=await vm.runInContext(`(async()=>{
    const realFetch=fetch;syncFarmName='testfarm';syncConnectedAt=1;
    const base=localSyncPayload();saveSyncBase(base);
    const theirs=JSON.parse(JSON.stringify(base));theirs.predictions.starterSilo={1:3,2:null,3:null,4:null};
    predState.safetyDays=2;                      // edited here, not saved yet
    let pushed=null;
    fetch=async(url,opt)=>{if(opt&&opt.method==='PUT'){pushed=JSON.parse(opt.body).data;return {status:200,ok:true,json:async()=>({sha:'s2'})};}return {status:200,ok:true,json:async()=>({sha:'s1',data:theirs})};};
    await pullFromCloud(true);for(let i=0;i<50;i++)await Promise.resolve();
    const a={starter:predState.starterSilo[1],safety:predState.safetyDays,pushedBoth:!!pushed&&pushed.predictions.starterSilo[1]===3&&pushed.predictions.safetyDays===2};
    // no local edits: plain pull, nothing pushed
    pushed=null;const theirs2=JSON.parse(JSON.stringify(localSyncPayload()));theirs2.predictions.starterSilo={1:1,2:null,3:null,4:null};
    fetch=async(url,opt)=>{if(opt&&opt.method==='PUT'){pushed=JSON.parse(opt.body).data;return {status:200,ok:true,json:async()=>({sha:'s4'})};}return {status:200,ok:true,json:async()=>({sha:'s3',data:theirs2})};};
    await pullFromCloud(true);
    a.plain=predState.starterSilo[1]===1&&!pushed;
    fetch=realFetch;predState.starterSilo={1:null,2:null,3:null,4:null};predState.safetyDays=1;syncFarmName=null;syncConnectedAt=null;
    return a;
  })()`,ctx);
  console.log('19. Pull keeps unsaved local edits and takes the rest from the cloud');
  ok(r.starter===3,'cloud change applied');ok(r.safety===2,'unsaved local edit kept');ok(r.pushedBoth,'merged result saved back to the cloud');ok(r.plain,'no local edits: cloud taken, nothing pushed');
}).catch(e=>{failed++;console.log('  ✗ sync pull:',e.message);}));

// 24. Shed dates are calendar days on every device clock (batch 2702 placements moved a day, 25 Nov 2026)
{
  const r=vm.runInContext(`(()=>{
    const day=d=>iso(d);
    const read=['2026-10-28T16:00:00.000Z','2026-10-28T13:00:00.000Z','2026-10-29T00:00:00.000Z','2026-10-29T12:00:00.000Z','2026-10-29'].map(v=>day(calDate(v)));
    const saved=farmData&&farmData.sheds.find(s=>s.placementDate);
    let out=null;if(saved){const was=saved.placementDate;saved.placementDate=new Date(2026,9,29);out=buildCloudPayload().farmData.sheds.find(s=>s.id===saved.id).placementDate;saved.placementDate=was;}
    return {read,out,still:saved?saved.placementDate instanceof Date:true};
  })()`,ctx);
  console.log('24. Shed dates read and save as the same calendar day on any device clock');
  ok(r.read.every(x=>x==='2026-10-29'),'UTC+8, UTC+11, UTC, noon and plain dates all read 29 Oct: '+r.read.join(' '));
  ok(r.out==='2026-10-29T12:00:00.000Z','saved to the cloud as 12:00 UTC: '+r.out);
  ok(r.still,'the app keeps working with real dates');
}

// 25. A device holding an old copy (dates saved the old way) must not push its stale dates over newer ones (2702, 25 Nov 2026)
// (after the other sync tests: they all swap fetch and the farm name)
pending.push(Promise.all(pending.slice()).then(async()=>{
  const r=await vm.runInContext(`(async()=>{
    const realFetch=fetch;syncFarmName='testfarm';syncConnectedAt=1;
    const sh=farmData.sheds.find(s=>s.placementDate);const was=sh.placementDate,id=sh.id;
    // this device: placed 28 Oct, saved the old way on a UTC+8 clock (local midnight = 16:00 UTC the day before)
    sh.placementDate=new Date(2026,9,28);
    const base=JSON.parse(JSON.stringify(localSyncPayload()));base.farmData.sheds.find(s=>s.id===id).placementDate='2026-10-27T16:00:00.000Z';
    saveSyncBase(base);
    // the cloud: put right to 29 Oct, saved the new way
    const theirs=JSON.parse(JSON.stringify(localSyncPayload()));theirs.farmData.sheds.find(s=>s.id===id).placementDate='2026-10-29T12:00:00.000Z';
    let pushed=null;
    fetch=async(url,opt)=>{if(opt&&opt.method==='PUT'){pushed=JSON.parse(opt.body).data;return {status:200,ok:true,json:async()=>({sha:'s2'})};}return {status:200,ok:true,json:async()=>({sha:'s1',data:theirs})};};
    await pullFromCloud(true);for(let i=0;i<50;i++)await Promise.resolve();
    const now=farmData.sheds.find(s=>s.id===id).placementDate;
    const a={day:iso(now),pushed:!!pushed};
    fetch=realFetch;farmData.sheds.find(s=>s.id===id).placementDate=was;syncFarmName=null;syncConnectedAt=null;
    return a;
  })()`,ctx);
  console.log('25. An old copy with dates saved the old way takes the cloud\'s newer dates, pushes nothing');
  ok(r.day==='2026-10-29','takes the cloud\'s 29 Oct: '+r.day);ok(!r.pushed,'nothing pushed back');
}).catch(e=>{failed++;console.log('  ✗ old-copy dates:',e.message);}));

// 26. Feed alerts: warn days from Settings › Alerts, none when a booked load covers the pair; starter silo alert window
pending.push(Promise.all(pending.slice()).then(()=>{
  const r=vm.runInContext(`(()=>{
    const keepLoads=farmLoads.slice(),keepSilo=JSON.parse(JSON.stringify(siloData[1])),keepPS={...predState},keepNP={...notifPrefs};notifPrefs.feedBalance=true;
    const T=dateOnly(new Date()),g=1,out={};
    try{
      farmLoads=farmLoads.filter(l=>!(Number(l.splitKg&&l.splitKg[g])>0));
      siloData[g]={readings:[{date:iso(addDays(T,-1)),silo1Rings:2,silo2Rings:0,silo3Rings:null,time:'pm'}],deliveries:[]};
      let x=mgrSiloOutlook().find(o=>o.g===g);out.dep=!!x.dep;out.days=x.days;
      const feedMsgs=()=>computeFarmAlerts().filter(a=>a.feedGroup===g&&/feed load|Order feed|load forward/.test(a.msg)).map(a=>a.msg);
      predState.feedWarnDays=Math.max(1,x.days);out.dueAtDays=feedAlertDue(mgrSiloOutlook().find(o=>o.g===g));out.bellAtDays=feedMsgs().length;
      predState.feedWarnDays=Math.max(1,x.days-1);out.notDueEarlier=x.days>=2?!feedAlertDue(mgrSiloOutlook().find(o=>o.g===g))&&feedMsgs().length===0:true;
      predState.feedWarnDays=14;
      // booked the day after it runs low: covered, no alerts anywhere
      farmLoads=farmLoads.concat([{id:'B1',date:addDays(x.dep,1),plannedKg:60000,actualKg:null,feedType:'grower',splitKg:{[g]:60000}}]);
      x=mgrSiloOutlook().find(o=>o.g===g);out.covered=x.covered;out.bellCovered=feedMsgs().length;
      // booked long after the silos run empty: bring it forward
      farmLoads=farmLoads.filter(l=>l.id!=='B1').concat([{id:'B2',date:addDays(x.dep,20),plannedKg:60000,actualKg:null,feedType:'grower',splitKg:{[g]:60000}}]);
      x=mgrSiloOutlook().find(o=>o.g===g);out.late=!x.covered&&!!x.booked&&!!x.empty;out.bellLate=feedMsgs().some(m=>/Bring the .* load forward/.test(m));
      // starter silo window
      predState.starterAlertDays=7;
      out.st=[starterAlertDue({daysToCo:20,state:'pick'}),starterAlertDue({daysToCo:7,state:'pick'}),starterAlertDue({daysToCo:20,state:'action',openBy:addDays(T,-1)}),starterAlertDue({daysToCo:20,state:'action',openBy:addDays(T,5)})];
      predState.starterAlertDays=21;out.st21=starterAlertDue({daysToCo:20,state:'pick'});
      predState.starterAlertDays=99;out.stBad=starterAlertDays();
      const pl=buildCloudPayload().predictions;out.inCloud='starterAlertDays' in pl&&'feedWarnDays' in pl;
    }finally{farmLoads=keepLoads;siloData[1]=keepSilo;Object.assign(predState,keepPS);Object.assign(notifPrefs,keepNP);}
    return out;
  })()`,ctx);
  console.log('26. Feed alerts follow the warn days and stay quiet when a booked load covers the pair; starter silo alert window');
  ok(r.dep&&r.days>=0,'test pair runs low: in '+r.days+' days');
  ok(r.dueAtDays&&r.bellAtDays===1,'alert when the warn days reach the run-low day');
  ok(r.notDueEarlier,'no alert while the run-low day is further off than the warn days');
  ok(r.covered&&r.bellCovered===0,'a load booked after the run-low day covers it: no bell');
  ok(r.late&&r.bellLate,'a load booked after the silos run empty: "bring it forward" instead');
  ok(JSON.stringify(r.st)==='[false,true,true,false]','starter: 7 days before clean-out, or when it must be opened sooner: '+JSON.stringify(r.st));
  ok(r.st21===true&&r.stBad===7,'starter days adjustable, bad value falls back to 7');
  ok(r.inCloud,'both settings go in the cloud file');
}).catch(e=>{failed++;console.log('  ✗ feed alert days:',e.message);}));

// 27. The shared sync engine (js/farmsync.js) keeps each app's merge rules
{
  const r=run('shared merge',`(()=>{
    const M=FarmSync.merge3,C=x=>JSON.parse(JSON.stringify(x));
    const base={tasks:[{id:'a',st:'open',subs:[{id:'s1',done:false}]},{id:'b',st:'open'},{id:'c',st:'open'}],history:[{ts:1,action:'x',detail:'1'}]};
    const ours=C(base),theirs=C(base);
    ours.tasks[1].st='done';ours.tasks[0].subs.push({id:'s2',done:false});ours.tasks.splice(2,1);ours.history.unshift({ts:2,action:'y',detail:'here'});
    theirs.tasks[0].subs[0].done=true;theirs.tasks[2].st='edited';theirs.history.unshift({ts:3,action:'z',detail:'there'});
    const hk=h=>h.id||h.ts+'|'+h.action+'|'+h.detail;
    const tasksOpts={key:p=>p==='history'?hk:null,order:'ours',removeWins:true};
    const t=M(base,ours,theirs,tasksOpts),pw=M(base,ours,theirs);
    return {sub:t.tasks[0].subs.map(x=>x.id+':'+x.done).join(),b:t.tasks[1].st,goneT:!t.tasks.some(x=>x.id==='c'),backPw:(pw.tasks.find(x=>x.id==='c')||{}).st,
      hist:t.history.length,order:t.tasks.map(x=>x.id).join(),sameKeys:FarmSync.same({a:1,b:2},{b:2,a:1}),noBase:M(undefined,{v:1},{v:2}).v};
  })()`);
  console.log('27. Shared sync engine: steps and ticks from two devices merge, Tasks deletes stay deleted, Production keeps edited records');
  ok(r&&r.sub==='s1:true,s2:false','a step ticked there and a step added here both survive: '+(r&&r.sub));
  ok(r&&r.b==='done','this device\'s tick kept');
  ok(r&&r.goneT,'Tasks: a task deleted here stays deleted even if edited there');
  ok(r&&r.backPw==='edited','Production: a record edited on the other device comes back');
  ok(r&&r.hist===3,'history entries without ids from both devices kept');
  ok(r&&r.order==='a,b','Tasks keeps this device\'s order');
  ok(r&&r.sameKeys&&r.noBase===1,'key order doesn\'t count as a change; same value changed on both: this device wins');
}

// 28. Tasks in ProdWise's page: its styles are fenced to #cwRoot, and the ready-made file matches Tasks' current styles
{
  console.log('28. Tasks\' styles fenced to #cwRoot (js/cwscope.js) · cluckwise/tasks-inline.css up to date');
  const S=require(path.join(ROOT,'js','cwscope.js'));
  const cases=[['.card .x','__W .card .x'],['body.theme-dark .x','div:where(#cwRoot,#cwDrag).theme-dark .x'],['body','div:where(#cwRoot,#cwDrag)'],[':root','.cw-root:where(#cwRoot,#cwDrag)'],
    ['html.cw-onerail #appRail','html.cw-onerail __W #appRail'],['html.a body.b .c','html.a div:where(#cwRoot,#cwDrag).b .c'],['a, b:not(.x, .y)','__W a, __W b:not(.x, .y)']].map(([a,b])=>[a,b.replace(/__W/g,':where(#cwRoot,#cwDrag)')]);
  cases.forEach(([a,b])=>ok(S.scopeSel(a)===b,`${a} → ${S.scopeSel(a)}`));
  const css=S.scopeCss('/* c */ @media (max-width:760px){ body{font-size:14px} .x{height:100vh;padding-bottom:env(safe-area-inset-bottom,8px)} } .y{-webkit-backdrop-filter:blur(4px)} @keyframes k{from{opacity:0}to{opacity:1}}');
  ok(css.includes('@container cwroot (max-width:760px){:where(#cwRoot,#cwDrag) .x{height:100cqh;padding-bottom:8px}}'),'width rules ask #cwRoot; vh and safe-area insets follow #cwRoot');
  ok(css.includes('@media (max-width:760px){div:where(#cwRoot,#cwDrag){font-size:14px}}'),'rules for #cwRoot itself keep asking the screen');
  ok(css.includes('-webkit-backdrop-filter')&&css.includes('@keyframes k{from{opacity:0}to{opacity:1}}')&&!css.includes('/* c */'),'Safari-only properties and animations kept, comments dropped');
  const B=require(path.join(ROOT,'tools','build-tasks-css.js'));
  ok(B.upToDate(),'cluckwise/tasks-inline.css matches Tasks\' styles (else run: node tools/build-tasks-css.js)');
}

// 29. A morning reading taken before the truck (2026-11-30, Sheds 5–6: 1 ring read, 60 t load ticked Received later → every day ~60 t below zero)
{
  console.log('29. Load ticked Received after a morning reading stays out of that reading');
  const r=run('received after reading',`(()=>{
    const g=2,today=dateOnly(new Date()),ti=iso(today),past=new Date(Date.now()-3600e3).toISOString();
    farmLoads=farmLoads.filter(l=>iso(l.date)!==ti);
    saveLoad({date:today,feedType:'grower',plannedKg:60000,splitKg:{1:0,2:60000,3:0,4:0},note:'',actualKg:60000,docket:'T29'});
    const ld=farmLoads.find(l=>iso(l.date)===ti&&l.splitKg[2]===60000);ld.received=false;
    const rd={date:ti,silo1Rings:1,silo2Rings:null,silo3Rings:null,time:'am',at:past};
    siloData[g].readings=siloData[g].readings.filter(x=>x.date!==ti).concat([rd]);
    const notIn=()=>!readingIncludesDayDelivery(rd,g);
    const sCE=typeof confirmExact60==='function'?confirmExact60:null;confirmExact60=()=>true;
    toggleLoadReceived(ld.id);const tick=ld.received===true&&!!ld.receivedAt&&rd.deliveryIn===undefined&&notIn();
    rd.deliveryIn=true;const yesSmall=notIn();
    rd.silo1Rings=5;rd.silo2Rings=4;const yesBig=!notIn();
    delete rd.deliveryIn;ld.receivedAt=new Date(Date.now()-7200e3).toISOString();const before=!notIn();
    ld.receivedAt=new Date().toISOString();const after=notIn();
    toggleLoadReceived(ld.id);const untick=rd.deliveryIn===false&&!ld.receivedAt;
    if(sCE)confirmExact60=sCE;
    farmLoads=farmLoads.filter(l=>l!==ld);siloData[g].readings=siloData[g].readings.filter(x=>x!==rd);
    return {tick,yesSmall,yesBig,before,after,untick};
  })()`);
  ok(r&&r.tick,'ticking Received keeps its time and leaves the reading out (truck came after the rings were read)');
  ok(r&&r.yesSmall,'a 1-ring reading can\'t already hold a 60 t load, even marked Yes');
  ok(r&&r.yesBig,'a full reading marked Yes keeps the load in (not added twice)');
  ok(r&&r.before&&r.after,'no answer: received before the reading counts in, after it does not');
  ok(r&&r.untick,'un-ticking Received sets today\'s reading to not in');
}

{
  console.log('29b. Docket corrected: un-tick + tick again never counts the load twice (2026-12-22)');
  const r=run('re-tick',`(()=>{
    const g=2,today=dateOnly(new Date()),ti=iso(today),dd=k=>iso(addDays(today,k)),ago=h=>new Date(Date.now()-h*3600e3).toISOString();
    const keepR=siloData[g].readings.slice(),keepL=farmLoads.slice();
    farmLoads=farmLoads.filter(l=>!(Number(l.splitKg&&l.splitKg[g])>0&&dateOnly(l.date)>=addDays(today,-3)&&dateOnly(l.date)<=today));
    const L={id:'T29b',date:today,feedType:'withdrawal',plannedKg:60000,splitKg:{1:0,2:60000,3:0,4:0},actualKg:59840,received:true,receivedAt:ago(8),docket:'T29b',note:'',siloFor:{2:[3,2]},createdAt:ago(48)};
    farmLoads.push(L);
    const set=(a,b)=>{siloData[g].readings=keepR.filter(x=>x.date<dd(-3)).concat(a,[b]);return b;};
    const low={date:dd(-2),silo1Rings:null,silo2Rings:null,silo3Rings:0,time:'am',at:ago(48)},none={date:dd(-1),silo1Rings:null,silo2Rings:null,silo3Rings:null,time:'pm',at:ago(15)};
    // 1. silos ran empty, 4 rings now, answer wrongly No → in, and the sheet locks No
    let rd=set([low,none],{date:ti,silo1Rings:null,silo2Rings:0,silo3Rings:4,time:'am',deliveryIn:false,at:ago(9)});
    const must=readingIncludesDayDelivery(rd,g);
    const sT=siloReadTime;siloReadTime=()=>'am';const h=deliveryInQuestionHtml(g);siloReadTime=sT;
    // 2. the silos didn't rise → No stays No
    rd=set([{date:dd(-1),silo1Rings:null,silo2Rings:4,silo3Rings:4,time:'am',at:ago(24)}],{date:ti,silo1Rings:null,silo2Rings:4,silo3Rings:4,time:'am',deliveryIn:false,at:ago(9)});
    const stays=!readingIncludesDayDelivery(rd,g);
    // 3. a silo nobody read last time proves nothing
    rd=set([{date:dd(-1),silo1Rings:null,silo2Rings:3,silo3Rings:null,time:'am',at:ago(24)}],{date:ti,silo1Rings:null,silo2Rings:3,silo3Rings:5,time:'am',deliveryIn:false,at:ago(9)});
    const unread=!readingIncludesDayDelivery(rd,g);
    // 4. un-tick and tick again: answer and first Received time come back; after 30 minutes they don't
    rd=set([],{date:ti,silo1Rings:null,silo2Rings:4,silo3Rings:5,time:'am',deliveryIn:true,at:ago(9)});
    const t0=L.receivedAt;toggleLoadReceived(L.id);const off=rd.deliveryIn===false;toggleLoadReceived(L.id);
    const back=off&&L.received===true&&rd.deliveryIn===true&&L.receivedAt===t0;
    toggleLoadReceived(L.id);untickedLoads[L.id].at-=31*60000;toggleLoadReceived(L.id);const late=rd.deliveryIn===false&&L.receivedAt!==t0;
    // 5. every way of correcting a received load leaves total feed and stock as they were
    L.received=true;L.receivedAt=ago(8);L.actualKg=59840;
    rd=set([{date:dd(-1),silo1Rings:null,silo2Rings:null,silo3Rings:0,time:'am',at:ago(24)}],{date:ti,silo1Rings:null,silo2Rings:0,silo3Rings:4,time:'am',at:ago(7)});
    const cur=()=>farmLoads.find(l=>l.id==='T29b'),snap=()=>Math.round(computeFarmTotals().totalFeed)+'|'+Math.round(currentBalanceKg(g)),base=snap(),bad=[];
    const chk=n=>{if(snap()!==base)bad.push(n+' '+snap()+' vs '+base);};
    toggleLoadReceived('T29b');cur().docket='FIXED';toggleLoadReceived('T29b');chk('untick, docket, tick');
    toggleLoadReceived('T29b');untickedLoads.T29b.at-=2*3600e3;toggleLoadReceived('T29b');chk('ticked again 2 h later');
    saveLoad({...cur(),plannedKg:60000,docket:'ED'});chk('load editor');
    toggleLoadReceived('T29b');saveLoad({...cur(),docket:'ED2'});toggleLoadReceived('T29b');chk('untick, editor, tick');
    // 6. the editor keeps the Received time: a truck after the reading stays after it
    delete rd.deliveryIn;rd.silo3Rings=5;rd.silo2Rings=4;siloData[g].readings=siloData[g].readings.filter(x=>x===rd||x.date<dd(-1));cur().receivedAt=ago(1);const b4=readingIncludesDayDelivery(rd,g);
    saveLoad({...cur(),docket:'ED3'});const editor=b4===false&&readingIncludesDayDelivery(rd,g)===false&&!!cur().receivedAt;
    // 7. the safety net: a wrong answer asks, the right one doesn't
    farmLoads=farmLoads.filter(l=>l.id!=='T29c').concat([{id:'T29c',date:addDays(today,-1),feedType:'withdrawal',plannedKg:30000,splitKg:{1:0,2:30000,3:0,4:0},actualKg:30000,received:true,docket:'c',note:'',siloFor:{},createdAt:ago(48)}]);
    rd=set([{date:dd(-2),silo1Rings:null,silo2Rings:null,silo3Rings:0,time:'pm',at:ago(40)}],{date:ti,silo1Rings:null,silo2Rings:4,silo3Rings:5,time:'am',deliveryIn:false,at:ago(9)});
    const d1=dayLoadAnswerDoubt(g),al=computeFarmAlerts().filter(a=>a.loadAnswer);rd.deliveryIn=true;const d2=dayLoadAnswerDoubt(g);
    const net=!!d1&&!d1.isIn&&al.length===1&&/not in yet/.test(al[0].msg)&&!d2;
    siloData[g].readings=keepR;farmLoads=keepL;
    return {bad,editor,net,msg:al[0]&&al[0].msg,must,sheet:/already in\\. The app doesn/.test(h)&&/data-val="0"[^>]*disabled/.test(h)&&!/data-val="1"[^>]*disabled/.test(h),stays,unread,back,late};
  })()`);
  ok(r&&r.must,'silos went up by a load since the last reading: it is in, even marked No');
  ok(r&&r.sheet,'the reading sheet says why and locks No');
  ok(r&&r.stays&&r.unread,'silos that didn\'t rise, or weren\'t read last time, keep the answer');
  ok(r&&r.back,'un-tick + tick again brings back the answer and the Received time');
  ok(r&&r.late,'ticked again much later counts as a new arrival');
  ok(r&&!r.bad.length,'correcting a received load never moves total feed or silo stock'+(r&&r.bad.length?': '+r.bad.join('; '):''));
  ok(r&&r.editor,'the load editor keeps the Received time');
  ok(r&&r.net,'an answer that doesn\'t fit the rings asks to be checked; the right one doesn\'t ('+(r&&r.msg)+')');
}

{
  console.log('30. Held silos + booked-silo check (2026-12-02)');
  const r=run('held silos',`(()=>{
    const g=1,today=dateOnly(new Date()),ti=iso(today),y=iso(addDays(today,-1)),now=new Date().toISOString();
    const keepR=siloData[g].readings.slice(),keepL=farmLoads.slice();
    farmLoads=farmLoads.filter(l=>!(Number(l.splitKg&&l.splitKg[g])>0&&dateOnly(l.date)>=addDays(today,-1)&&dateOnly(l.date)<=addDays(today,6)));
    // 1 Dec: Silo 2 at 5 rings yesterday, 2 rings now; load booked Silo 2 then 1; old app said "already in"; Silo 3 held
    const prev={date:y,silo1Rings:null,silo2Rings:5,silo3Rings:null,time:'am',at:now};
    const rd={date:ti,silo1Rings:null,silo2Rings:2,silo3Rings:2,time:'am',held:[3],deliveryIn:true,at:now};
    siloData[g].readings=siloData[g].readings.filter(x=>x.date<y).concat([prev,rd]);
    const L1={id:'T30a',date:today,feedType:'grower',plannedKg:28890,splitKg:{1:28890,2:0,3:0,4:0},actualKg:28890,received:true,docket:'T30',note:'',siloFor:{1:[2,1]},createdAt:now};
    const L2={id:'T30b',date:addDays(today,3),feedType:'finisher',plannedKg:30000,splitKg:{1:30000,2:0,3:0,4:0},actualKg:null,note:'',siloFor:{1:[1]},createdAt:now};
    farmLoads.push(L1,L2);
    const notIn=!readingIncludesDayDelivery(rd,g);
    const pl=siloLevelPlan(g,{until:addDays(today,5)});const day=k=>pl.days.find(x=>iso(x.date)===iso(addDays(today,k)));
    const into=day(0).del.map(d=>d.silo+':'+Math.round(d.kg)).join();
    const kept=[0,1,2].every(k=>Math.round(day(k).kg[2])===26000);
    const opens=JSON.stringify(day(3).rel)==='[3]';
    const cloud=JSON.stringify((serializeSiloDataForCloud()[g].readings.find(x=>x.date===ti)||{}).held)==='[3]';
    // a reading that really holds the load (Silo 2 up to 5 rings) keeps Yes
    rd.silo2Rings=5;prev.silo2Rings=1;const realIn=readingIncludesDayDelivery(rd,g);
    rd.silo2Rings=2;prev.silo2Rings=5;
    // carried to the next reading, stops after the Finisher load
    const r1={date:iso(addDays(today,1)),silo1Rings:3,silo2Rings:3,silo3Rings:2,time:'am'},r4={date:iso(addDays(today,4)),silo1Rings:3,silo2Rings:3,silo3Rings:2,time:'am'};
    siloData[g].readings.push(r1,r4);const carry=JSON.stringify(heldSilosOf(g,r1))==='[3]'&&JSON.stringify(heldSilosOf(g,r4))==='[]';
    siloData[g].readings=siloData[g].readings.filter(x=>x!==r1&&x!==r4);
    // no Finisher booked: open silos run out while Silo 3 is held
    farmLoads=farmLoads.filter(l=>l!==L2);const ho=heldOutlook(g);const runOut=!!(ho&&ho.runOut&&!ho.release&&Math.round(ho.kg)===26000);
    siloData[g].readings=keepR;farmLoads=keepL;
    return {notIn,into,kept,opens,cloud,realIn,carry,runOut};
  })()`);
  ok(r&&r.notIn,'booked silos went down (5→2 rings): the load is not in the reading even marked Yes');
  ok(r&&r.into==='2:24000,1:4890','the load fills its booked Silo 2 to 50 t, the rest into Silo 1 ('+(r&&r.into)+')');
  ok(r&&r.kept,'a held silo is not eaten from');
  ok(r&&r.opens,'a held silo opens by itself on the first Finisher load');
  ok(r&&r.realIn,'booked silos went up: a Yes answer stands');
  ok(r&&r.carry,'held carries to the next reading and stops after the Finisher load');
  ok(r&&r.cloud,'held goes to the cloud with the reading');
  ok(r&&r.runOut,'no Finisher booked: the open silos run out while the held silo waits');
}

// 31. Feed follows the weight forecast in the batch result (2026-12-03: 2702 showed FCR 1.54 — the forecast
//     weights went up but the feed stayed on the intake table, so only the FCR moved)
console.log('31. Batch result: heavier forecast birds eat more; silo forecast unchanged; "check" on an FCR better than any batch finished in ProdWise; learning only from those');
{
  const r=run('feed follows weight',`(()=>{
    const keepH=JSON.stringify(predState.farmHistory||[]);
    const s=farmData.sheds[0],D=addDays(dateOnly(s.placementDate),35);
    const fresh=()=>{autoPlanCache=new Map();gompertzCache=new Map();};
    const keepP=s.pickups;s.pickups=[{date:addDays(dateOnly(s.placementDate),31),birds:8000,isFinal:false,totalWeightKg:8000*1.45,totalWeightKgFromExcel:8000*1.45,source:'excel'}];
    fresh();const silo0=shedFeedOn(s,T),f0=intakeWeightFactor(s,D),young=intakeWeightFactor(s,addDays(dateOnly(s.placementDate),10)),r0=shedResultFeedOn(s,T);
    // same shed, kill sheet 12% heavier → its curve and its result feed go up; the silo forecast does not
    s.pickups.forEach(p=>{p.totalWeightKg*=1.12;p.totalWeightKgFromExcel=p.totalWeightKg;});fresh();
    const f1=intakeWeightFactor(s,D),silo1=shedFeedOn(s,T),r1=shedResultFeedOn(s,T),t1=computeFarmTotals();
    // no weighings of its own → the table as it is
    const bare=farmData.sheds[7];bare.pickups=[];bare.targetCurve={};bare.inYardSamples=[];fresh();
    const kp=bare.pickups,kt=bare.targetCurve,ki=bare.inYardSamples;const fBare=intakeWeightFactor(bare,D);bare.pickups=kp;bare.targetCurve=kt;bare.inYardSamples=ki;
    // a manual intake % is left alone
    s.feedAdjustPct=100;fresh();const manual=shedResultFeedOn(s,D)===shedFeedOn(s,D);delete s.feedAdjustPct;
    // check chip: best finished batch FCR well above the forecast → chip; below → none
    const t=computeFarmTotals();
    predState.farmHistory=[];addFarmHistoryRec({batch:'H1',endDate:iso(addDays(T,-90)),source:'auto',placed:400000,picked:380000,liveWeightKg:1000000,feedKg:(t.fcr+0.10)*1000000,avgAge:44,finished:true});
    const chipOn=/check/.test(fcrCheckChip(t,'fcr'));
    // an imported batch (not finished in ProdWise) is shown in Farm history but not learned from
    predState.farmHistory=[];addFarmHistoryRec({batch:'H0',endDate:iso(addDays(T,-150)),source:'auto',placed:400000,picked:380000,liveWeightKg:1000000,feedKg:(t.fcr+0.10)*1000000,avgAge:44,firstThinAge:30,firstThinShare:0.15,densTrigger:27,densTarget:22,densMax:30,intakePct:97});
    const importedIgnored=fcrCheckChip(t,'fcr')===''&&learningHistory().length===0&&historyThinPrior()===null&&historyDensityPrior()===null&&historyIntakePrior()===null&&farmHistory().length===1;
    predState.farmHistory=[];addFarmHistoryRec({batch:'H2',endDate:iso(addDays(T,-90)),source:'auto',placed:400000,picked:380000,liveWeightKg:1000000,feedKg:(t.fcr-0.05)*1000000,avgAge:44,finished:true});
    const chipOff=fcrCheckChip(t,'fcr')==='';
    s.pickups=keepP;
    predState.farmHistory=JSON.parse(keepH);fresh();
    return {lo:INTAKE_WEIGHT_MIN,hi:INTAKE_WEIGHT_MAX,f0,f1,young,fBare,silo0,silo1,r0,r1,fcr1:t1.fcr,manual,chipOn,chipOff,importedIgnored};
  })()`);
  ok(r&&r.young===1,'no adjustment before day 14');
  ok(r&&r.f1>r.f0,'12% heavier kill sheets → higher intake factor ('+(r&&r.f0.toFixed(3))+' → '+(r&&r.f1.toFixed(3))+')');
  ok(r&&r.f0>=r.lo&&r.f1<=r.hi,'factor stays within its bounds');
  ok(r&&r.r1>r.r0,'heavier forecast → more feed per day in the batch result ('+(r&&Math.round(r.r0))+' → '+(r&&Math.round(r.r1))+' kg today)');
  ok(r&&Number.isFinite(r.fcr1)&&r.fcr1>0.8&&r.fcr1<3,'batch FCR still sane');
  ok(r&&r.silo0===r.silo1,'silo / order forecast keeps the intake table');
  ok(r&&r.fBare===1,'a shed with no weighings uses the table as it is');
  ok(r&&r.manual,'a manual intake % is not adjusted');
  ok(r&&r.chipOn,'"check" chip when the forecast FCR beats the best finished batch by more than 0.03');
  ok(r&&r.chipOff,'no chip when a finished batch did better');
  ok(r&&r.importedIgnored,'learning uses only batches finished in ProdWise — an imported batch is shown, not learned from');
}

console.log('32. A past truck not ticked Received: bell alert + Home row; ticked or future: none; forecast still counts it');
{
  const r=run('unticked load',`(()=>{const T=dateOnly(new Date()),keep=farmLoads.slice();
    farmLoads=[];saveLoad({date:addDays(T,-1),feedType:'finisher',plannedKg:60000,splitKg:{1:60000,2:0,3:0,4:0},note:'',actualKg:null});
    farmLoads.forEach(l=>{l.received=false;});
    saveLoad({date:addDays(T,2),feedType:'finisher',plannedKg:60000,splitKg:{1:60000,2:0,3:0,4:0},note:'',actualKg:null});
    const al=()=>computeFarmAlerts().filter(a=>a.loadsCheck);
    const a1=al(),html=renderAlertsPopoverBody();
    const bal=balanceOnEndOfDay(1,T,true);
    farmLoads.forEach(l=>{if(dateOnly(l.date)<T)l.received=true;});const a2=al();
    farmLoads=keep;
    return {n1:a1.length,msg:a1[0]&&a1[0].msg,btn:/data-alert-loads/.test(html),n2:a2.length,balOk:Number.isFinite(bal)};})()`);
  ok(r&&r.n1===1&&/Tick Received/.test(r.msg),'one alert for the past unticked truck ('+(r&&r.msg)+')');
  ok(r&&r.btn,'the alert opens the Loads tool');
  ok(r&&r.n2===0,'no alert once ticked; a future truck never alerts');
}

console.log('33. Next silo: picked silo opens when the open one runs out; empty-by date; starter warning only; saved to the cloud');
{
  const r=run('next silo',`(()=>{const T=dateOnly(new Date()),keepL=farmLoads.slice(),keepS=JSON.stringify(siloData[1]),keepP=JSON.stringify(predState.nextSilo||null),keepSt=JSON.stringify(predState.starterSilo);
    farmLoads=[];predState.starterSilo={1:null,2:null,3:null,4:null};
    siloData[1]={readings:[{date:iso(T),time:'am',silo1Rings:2,silo2Rings:4,silo3Rings:1,open:[1]}],deliveries:[]};
    predState.nextSilo={1:null,2:null,3:null,4:null};
    const auto=siloLevelPlan(1,{until:addDays(T,20)});
    predState.nextSilo[1]=2;const pick2=siloLevelPlan(1,{until:addDays(T,20)});
    predState.nextSilo[1]=3;const pick3=siloLevelPlan(1,{until:addDays(T,20)});
    const sw=p=>{const row=p.days.find(x=>(x.sw||[]).length);return row?row.sw[0]:null;};
    const eb=openSiloEmptyBy(1)[1];const firstEmpty=pick3.days.find(x=>x.kg[0]<=0.5);
    // the total feed doesn't depend on which silo opens
    const tot=p=>Math.round(p.days[p.days.length-1].total);
    // starter warning: only for the starter silo inside its window
    predState.starterSilo[1]=2;const w0=nextSiloStarterWarning(1,3);const win=starterWindowStart(1);const w1=nextSiloStarterWarning(1,2);
    // saved with the batch and read back
    predState.nextSilo[1]=3;const pay=buildCloudPayload();const saved=pay.predictions&&pay.predictions.nextSilo;
    predState.nextSilo={1:null,2:null,3:null,4:null};applyStarterPrefs({nextSilo:saved});const back=predState.nextSilo[1];
    // the reading sheet shows it
    predState.nextSilo[1]=2;const row=siloRowHtml(1,2),openRow=siloRowHtml(1,1);
    farmLoads=[];saveLoad({date:addDays(T,1),feedType:'finisher',plannedKg:20000,splitKg:{1:20000,2:0,3:0,4:0},siloFor:{1:1},note:'',actualKg:null});predState.nextSilo[1]=null;
    const ol=openSiloOutlook(1),s1=ol.silos[1]||{};const olOk=s1.loads.length===1&&Math.round(s1.loads[0].kg)===20000&&!!s1.dateNoLoads&&s1.date>s1.dateNoLoads&&ol.coming.length===1&&ol.coming[0].into[0].silo===1;
    const cm=/Loads coming/.test(smsComingHtml(1))&&/Counts the load going into it/.test(siloRowHtml(1,1));
    farmLoads=keepL;siloData[1]=JSON.parse(keepS);predState.nextSilo=JSON.parse(keepP)||{1:null,2:null,3:null,4:null};predState.starterSilo=JSON.parse(keepSt);
    return {autoNext:auto.start.next,sw2:sw(pick2),sw3:sw(pick3),next3:pick3.start.next,eb:eb&&iso(eb),fe:firstEmpty&&iso(firstEmpty.date),same:tot(auto)===tot(pick3),w0,w1,inWin:!!win&&T>=win,saved:saved&&saved[1],back,tag:/silo-next-tag/.test(row)&&/sos-next on/.test(row),olOk,cm,ebLine:/Empty by/.test(openRow)};})()`);
  ok(r&&r.sw2===2&&r.sw3===3,'the silo picked as Next opens when the open one runs out (2 → '+(r&&r.sw2)+', 3 → '+(r&&r.sw3)+'; auto '+(r&&r.autoNext)+')');
  ok(r&&r.next3===3,'the plan names the picked silo as next');
  ok(r&&r.eb&&r.eb===r.fe,'empty-by date = the day the open silo runs out ('+(r&&r.eb)+')');
  ok(r&&r.same,'the pair\'s feed total is the same whichever silo opens');
  ok(r&&r.w0===''&&(r.inWin?/starter silo/.test(r.w1):r.w1===''),'starter silo picked as Next: a warning inside its window only, never a block');
  ok(r&&r.saved===3&&r.back===3,'the choice is saved with the batch (cloud) and read back');
  ok(r&&r.olOk,'empty-by counts the load booked into the open silo, says the day without it, and the load is listed with its silo');
  ok(r&&r.cm,'reading sheet: "Counts the load going into it" + "Loads coming · where they go"');
  ok(r&&r.tag&&r.ebLine,'reading sheet: Next button + badge on the picked silo, "Empty by" on the open silo');
}

console.log('34. Compare feed on a phone: view only — pair cards, one row per day, no buttons that change anything');
{
  const h=run('compareViewHtml','(()=>{feedCompareState.phoneDays=7;return compareViewHtml();})()');
  ok(typeof h==='string'&&(h.match(/class="cmpv-row(?! head)[^"]*"/g)||[]).length===7,'7 day rows');
  const h21=run('compareViewHtml 21','(()=>{feedCompareState.phoneDays=21;const x=compareViewHtml();feedCompareState.phoneDays=7;return x;})()');
  ok(typeof h21==='string'&&(h21.match(/class="cmpv-row(?! head)[^"]*"/g)||[]).length===21&&!/NaN|undefined/.test(h21),'21 days: 21 rows, no NaN');
  ok(h&&(h.match(/data-cmp-pair=/g)||[]).length===4&&!/NaN|undefined/.test(h),'four pair cards, no NaN');
  ok(h&&!/data-load-edit|data-remove-test|data-global-autofill|data-inline/.test(h),'nothing to edit in the phone view');
}

console.log('35. Pickups list, Settings rows + Apply, Danger zone, Change Over minimize (2026-12-07 redesign)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','batches.js'),'utf8'),ctx,{filename:'batches.js'});passed++;}catch(e){failed++;console.log('  ✗ batches.js:',e.message);}
  const r=run('pickups list',`(()=>{const sh=farmData.sheds[3],keep=sh.predictedPickups;sh.predictedPickups=[{id:'t35',date:addDays(T,33),birds:9000}];const nReal=farmData.sheds.reduce((n,x)=>n+(x.pickups||[]).length,0);
    pkSearch='';pkShed='all';pkStatus='all';const all=pkAllRows(),h=pkListHtml(),st=pkStatsHtml(all);
    pkStatus='plan';const hp=pkListHtml();pkStatus='all';pkSearch='shed 1';const hs=pkListHtml();pkSearch='';
    sh.predictedPickups=keep;return {h,st,hp,hs,nPlan:all.filter(x=>x.st==='plan').length,nLog:all.filter(x=>x.st!=='plan').length,nReal};})()`);
  ok(r&&r.nPlan===1&&r.nLog===r.nReal,'rows: every logged pickup + the 1 planned ('+(r&&r.nLog)+' + '+(r&&r.nPlan)+')');
  ok(r&&/data-pickup-field="birds"/.test(r.h)&&/data-pickup-field="total"/.test(r.h)&&/data-pickup-field="avg"/.test(r.h),'birds, total and average still edit in the row');
  ok(r&&/data-pickup-edit=/.test(r.h)&&/data-pickup-delete=/.test(r.h)&&/data-pickup-add=/.test(r.h)&&/data-pk-goto-shed=/.test(r.h),'edit, delete, add and shed page are all there');
  ok(r&&!/NaN|undefined/.test(r.h+r.st+r.hp+r.hs),'no NaN or undefined in the list or totals');
  ok(r&&(r.hp.match(/class="pkl-row /g)||[]).length===1&&/Planned/.test(r.hp),'status filter: Planned shows only the planned row');
  ok(r&&/Shed 1/.test(r.hs)&&!/>Shed 2</.test(r.hs),'search "shed 1" keeps only Shed 1');
  const s=run('settings rows',`(()=>{render=function(){};const keep=predState.siloConfidencePct;
    const h=renderFarmSettingsView(true,'Silos and feed');setDraft={scale:{},mort:{},notif:{},fs:{acc:95}};
    const ch=sdChanges().join('|');sdApply();const after=predState.siloConfidencePct;predState.siloConfidencePct=keep;
    return {h,ch,after,dz:setDangerHtml('pickups')+setDangerHtml('feed'),draft:setDraft};})()`);
  ok(s&&/data-fs3="acc"/.test(s.h)&&/data-fs3="timing"/.test(s.h)&&/<select/.test(s.h)&&!/NaN|undefined/.test(s.h),'feed settings: inline number box and dropdown');
  ok(s&&/Reading accuracy: 95%/.test(s.ch)&&s.after===95&&s.draft===null,'a change waits as a draft, Apply saves it and clears the draft');
  ok(s&&/data-dz="clearplan"/.test(s.dz)&&/data-dz="normal-feed"/.test(s.dz),'Danger zone: clear planned pickups, reset to normal');
  const c=run('change over minimize','coMinBarHtml("Batch Change Over","3 of 8 out",0.5,"8 of 16 steps done")+coTogHtml()');
  ok(c&&/data-co-min[^>]*aria-expanded="false"/.test(c)&&/aria-expanded="true"/.test(c)&&/title="Expand"/.test(c)&&/title="Collapse"/.test(c),'Change Over: whole bar opens it, round chevron with Expand / Collapse');
}

console.log('36. Round 3: Pickups shed cards, one target weight, Thinning back to default (2026-12-08)');
{
  const p=run('shed cards',`(()=>{pkSearch='';pkShed='all';pkStatus='all';const h=pkListHtml();const n=(farmData.sheds||[]).length;
    pkPhone=()=>true;pkFold=new Set([1]);const ph=pkListHtml();pkSearch='shed 1';const phs=pkListHtml();pkSearch='';pkFold=new Set();return {h,ph,phs,n};})()`);
  ok(p&&(p.h.match(/class="pkl-sc"/g)||[]).length===p.n&&(p.h.match(/class="pkl-cols"/g)||[]).length===p.n,'computer: one card with its own column headings per shed ('+(p&&p.n)+')');
  ok(p&&/--sc:var\(--pair1\)/.test(p.h)&&/--sc:var\(--pair4\)/.test(p.h)&&/class="pkl-sub"/.test(p.h)&&/Birds picked up/.test(p.h)&&/Total weight/.test(p.h),'pair-colour edge and shed subtotals in the header');
  ok(p&&/pkl-shed folded/.test(p.ph)&&/data-pk-fold="1"[^>]*aria-expanded="false"/.test(p.ph)&&!/pkl-shed folded/.test(p.phs),'phone: Shed 1 folds (remembered), a search opens it');
  ok(p&&!/NaN|undefined/.test(p.h+p.ph),'no NaN or undefined in the shed cards');
  const t=run('one target',`(()=>{const keep={...predState.targetHarvestWeightKg};predState.targetHarvestWeightKg={1:2.7,2:2.7,3:2.5,4:2.7};const a=farmTargetKg(),b=[1,2,3,4].map(pairTargetKg);
    const n=setFarmTargetKg(2.814);const c={...predState.targetHarvestWeightKg};const h=renderFarmSettingsView(true,'Weights and result');predState.targetHarvestWeightKg=keep;
    return {a,b,n,c,h};})()`);
  ok(t&&t.a===2.7&&t.b.every(v=>v===2.7),'old farms with different pairs read the value most pairs use (2.70)');
  ok(t&&t.n===2.81&&[1,2,3,4].every(g=>t.c[g]===2.81),'setting it writes the one value to every pair (same sync format)');
  ok(t&&(t.h.match(/data-fs3="target"/g)||[]).length===1&&/aiming for/.test(t.h)&&!/data-ix=/.test(t.h),'Settings shows one Target weight box with helper text');
  const z=run('thin reset',`(()=>{render=function(){};const keep={...predState.densityGlobal};predState.densityGlobal={...DEFAULT_DENSITY_GLOBAL,triggerDensity:33,targetPickups:4};setDraft=null;
    const off=thinAtDefault(),h1=renderFarmSettingsView(true,'Pickup planning');thinAsk=true;const h2=renderFarmSettingsView(true,'Pickup planning');thinAsk=false;
    const d=sdTouch();d.fs={};Object.entries(THIN_KEYS).forEach(([k,dk])=>{const i=fsItem(k);const v=Number(DEFAULT_DENSITY_GLOBAL[dk]);if(!fsSame(i,v,i.get()))d.fs[k]=v;});
    const at=thinAtDefault();sdApply();const after={...predState.densityGlobal};predState.densityGlobal=keep;setDraft=null;
    return {off,h1,h2,at,after};})()`);
  ok(z&&!z.off&&/data-thin-reset(?![^>]*disabled)/.test(z.h1)&&/Reset thinning settings to default\?/.test(z.h2)&&/data-thin-go/.test(z.h2),'Back to default asks first, in the card');
  ok(z&&z.at&&z.after.triggerDensity===31&&z.after.targetDensity===25.5&&z.after.maxDensity===32&&z.after.targetPickups===5,'after Apply the thinning settings are 31 / 25.5 / 32 kg/m², 5 pickups');
}

console.log('37. Compare feed: Undo / Redo / History, tests kept through a refresh (2026-12-10)');
{
  for(const f of ['loadmove','undo']){try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js',f+'.js'),'utf8'),ctx,{filename:f+'.js'});passed++;}catch(e){failed++;console.log('  ✗',f+'.js:',e.message);}}
  const u=run('undo',`(()=>{render=function(){};confirm=()=>true;saveFarmLoads=function(){};feedCompareState.modalOpen=true;
    undoLog.farm='\\u0000';undoCheckDay();testDeliveries={1:[],2:[],3:[],4:[]};testPickups={};
    const ppBefore=farmData.sheds.map(s=>canonPP(s.predictedPickups)).join('|'),nLoads=farmLoads.length;
    const d=iso(addDays(T,3));
    addTestDelivery(2,d,12);
    const L=saveLoad({date:d,feedType:'finisher',plannedKg:30000,splitKg:{1:0,2:30000,3:0,4:0}});
    autoFillAllSheds();
    const e=undoLog.entries.map(x=>x.label+'|'+x.kind),sub=undoLog.entries[0].sub,hist=undoHistHtml();
    undoStep('undo');undoStep('undo');undoStep('undo');
    const back={td:testDeliveries[2].length,loads:farmLoads.length,pp:farmData.sheds.map(s=>canonPP(s.predictedPickups)).join('|')===ppBefore,pos:undoLog.pos};
    undoStep('redo');const redo={td:testDeliveries[2].length,isDate:testDeliveries[2][0]&&testDeliveries[2][0].date instanceof Date};
    removeTestDelivery(2,testDeliveries[2][0].id);const dropped=undoLog.entries.length;
    undoGoTo(0);const goto0={td:testDeliveries[2].length,pos:undoLog.pos};
    undoLog.farm='\\u0000';undoCheckDay();
    const L2=saveLoad({date:d,feedType:'grower',plannedKg:20000,splitKg:{1:20000,2:0,3:0,4:0}});
    const x=farmLoads.find(l=>l.id===L2.id);x.plannedKg=26000;x.splitKg={1:26000,2:0,3:0,4:0};
    const sk=undoStep('undo',true);const kept=farmLoads.some(l=>l.id===L2.id&&l.plannedKg===26000);
    farmLoads=farmLoads.filter(l=>l.id!==L2.id);
    addTestDelivery(3,d,7);const stored=localStorage.getItem('pw-tests');testDeliveries={1:[],2:[],3:[],4:[]};loadTests();
    const restored={n:testDeliveries[3].length,isDate:testDeliveries[3][0]&&testDeliveries[3][0].date instanceof Date};
    testDeliveries={1:[],2:[],3:[],4:[]};saveTests();
    undoLog.day='2000-01-01';undoCheckDay();const fresh=undoLog.entries.length;
    feedCompareState.modalOpen=false;addTestDelivery(1,d,5);const notRec=undoLog.entries.length;testDeliveries={1:[],2:[],3:[],4:[]};saveTests();
    return {e,sub,hist,back,redo,dropped,goto0,sk:sk&&sk.skipped,kept,stored:!!stored,restored,fresh,notRec,nLoads,gone:localStorage.getItem('pw-tests')};})()`);
  ok(u&&u.e.join(',')==='Test delivery added|test,Load booked|saved,Auto-fill pickups|saved','each change is one step, named, test or saved');
  ok(u&&/^12 t · /.test(u.sub)&&/Go back to before this/.test(u.hist)&&/You are here/.test(u.hist)&&!/NaN|undefined/.test(u.hist),'History lists them with words, no NaN');
  ok(u&&u.back.td===0&&u.back.loads===u.nLoads&&u.back.pp&&u.back.pos===0,'three undos put the test, the load and the planned pickups back');
  ok(u&&u.redo.td===1&&u.redo.isDate,'redo brings the test delivery back (dates stay dates)');
  ok(u&&u.dropped===2&&u.goto0.td===0&&u.goto0.pos===0,'a new change drops the undone steps; Back to the start undoes all');
  ok(u&&u.sk&&u.sk.length===1&&u.kept,'a load changed by someone else since is skipped, not overwritten');
  ok(u&&u.stored&&u.restored.n===1&&u.restored.isDate&&u.gone===null,'test deliveries are kept through a refresh, removed when cleared');
  ok(u&&u.fresh===0&&u.notRec===0,'history starts again on a new day; nothing recorded while Compare feed is closed');
}

console.log('38. Compare feed: drag a load to another day or pair (2026-12-11)');
{
  const m=run('move',`(()=>{render=function(){};saveFarmLoads=function(){};feedCompareState.modalOpen=true;undoLog.farm='\\u0000';undoCheckDay();
    const d1=iso(addDays(T,2)),d3=iso(addDays(T,4));
    const A=saveLoad({date:d1,feedType:'finisher',plannedKg:30000,splitKg:{1:0,2:30000,3:0,4:0}});
    moveLoad(A.id,2,1,d3);const a=farmLoads.find(l=>l.id===A.id);
    const r1={s1:a.splitKg[1],s2:a.splitKg[2],day:iso(dateOnly(a.date)),planned:a.plannedKg,label:undoLog.entries[undoLog.entries.length-1].label,sub:undoLog.entries[undoLog.entries.length-1].sub};
    undoStep('undo',true);const b=farmLoads.find(l=>l.id===A.id);const r2={s2:b.splitKg[2],day:iso(dateOnly(b.date))};
    const B=saveLoad({date:d1,feedType:'grower',plannedKg:30000,splitKg:{1:0,2:20000,3:10000,4:0}});
    moveLoad(B.id,2,1,d1);const c=farmLoads.find(l=>l.id===B.id);const r3=[c.splitKg[1],c.splitKg[2],c.splitKg[3],iso(dateOnly(c.date))];
    const C=saveLoad({date:iso(addDays(T,-1)),feedType:'grower',plannedKg:30000,splitKg:{1:30000,2:0,3:0,4:0},actualKg:30100,received:true});
    const refused=moveLoad(C.id,1,2,d3)===false&&farmLoads.find(l=>l.id===C.id).splitKg[1]===30000;
    testDeliveries={1:[],2:[],3:[],4:[]};addTestDelivery(3,d1,12);const tid=testDeliveries[3][0].id;moveTestDelivery(3,tid,4,d3);
    const r4={n3:testDeliveries[3].length,n4:testDeliveries[4].length,day:iso(dateOnly(testDeliveries[4][0].date))};
    const cp=comparePhone;comparePhone=()=>false;const html=renderSiloForecastTable(computeSiloForecast(1,{start:-2,end:7}),1,{inModal:true});comparePhone=cp;
    testDeliveries={1:[],2:[],3:[],4:[]};saveTests();farmLoads=farmLoads.filter(l=>![A.id,B.id,C.id].includes(l.id));feedCompareState.modalOpen=false;
    return {r1,r2,r3,refused,r4,html,d1,d3};})()`);
  ok(m&&m.r1.s1===30000&&m.r1.s2===0&&m.r1.day===m.d3&&m.r1.planned===30000,'drop on another pair and day: tonnes and date move, order size kept');
  ok(m&&m.r1.label==='Load moved'&&/→/.test(m.r1.sub)&&m.r2.s2===30000&&m.r2.day===m.d1,'one Undo step named "Load moved"; undo puts it back');
  ok(m&&m.r3.join(',')===[20000,0,10000,m.d1].join(','),'shared truck: only this pair\'s tonnes change pair, the other pair keeps its part');
  ok(m&&m.refused,'a received load is locked');
  ok(m&&m.r4.n3===0&&m.r4.n4===1&&m.r4.day===m.d3,'test loads move too and stay test loads');
  ok(m&&/draggable="true" data-drag-load=/.test(m.html)&&/class="dl-item locked"/.test(m.html)&&/data-eb="1\|/.test(m.html)&&!/NaN|undefined/.test(m.html),'table: drag handle on loads, lock on received, end balance marked for the preview');
}

console.log('39. SKOV on each shed: morts fill in, water vs the Guide, Day by day (2026-12-11)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','skov.js'),'utf8'),ctx,{filename:'skov.js'});passed++;}catch(e){failed++;console.log('  ✗ skov.js:',e.message);}
  const m=run('skov',`(()=>{render=function(){};const keepFarm=syncFarmName;syncFarmName='demo-test-farm';skovSetOn(true);
    const sh=farmData.sheds;const keep=sh.map(s=>({m:s.mortality,u:s.mortalityUpdatedAt,t:s.mortTypedAt}));
    sh[2].mortTypedAt=Date.now()+60e3;
    const now={at:Date.now(),day:iso(T),sheds:{[sh[0].id]:{dead:1000,culled:300,day:32,deadToday:5,culledToday:2,alive:40000,stocked:50000,water24:14000,waterY:13500},[sh[1].id]:{dead:900,culled:100,day:45},[sh[2].id]:{dead:800,culled:100,day:32}}};
    const n=skovApply(now);
    const r={n,s1:sh[0].mortality,s2:sh[1].mortality,s3:sh[2].mortality,why2:skov.skip[sh[1].id]&&skov.skip[sh[1].id].why,why3:skov.skip[sh[2].id]&&skov.skip[sh[2].id].why,act:(pwActivityList()[0]||{}).text||''};
    const again=skovApply(now);
    skov.now=now;const box1=skovShedBoxHtml(sh[0]),box2=skovShedBoxHtml(sh[1]);
    skov.changed={};skov.skip={};const quiet=skovShedBoxHtml(sh[0]);
    const live=Math.max(0,liveAtStartOfDay(sh[0],dateOnly(new Date()))),std=Math.round(live*skovGuideMl(32)/1000);
    const d0=iso(T),d1=iso(addDays(T,-1));
    skov.hist={start:d1,days:{[d1]:{[sh[0].id]:{d:7,c:3,td:995,tc:298,alive:40010,day:31,w:13500}},[d0]:{[sh[0].id]:{d:5,c:2,td:1000,tc:300,alive:40000,day:32,w:14000}}}};
    const hist=skovPairHistHtml(1);
    skovTypeOpen=String(sh[0].id);const typed=skovShedBoxHtml(sh[0]);skovTypeOpen=null;
    skovSetOn(false);skov.now=null;const off=skovShedBoxHtml(sh[0]),offHist=skovPairHistHtml(1);
    skov.st={connected:true,site:'https://demo.connect.farmonline.net',user:'bo••',sheds:['1','2'],readAt:Date.now()};skov.stState='ready';const setOn=skovSettingsHtml();
    skov.st={connected:false};skov.editing=false;const setOff=skovSettingsHtml();
    sh.forEach((s,i)=>{s.mortality=keep[i].m;s.mortalityUpdatedAt=keep[i].u;s.mortTypedAt=keep[i].t;});skov.hist=null;skov.st=null;skov.changed={};skov.skip={};syncFarmName=keepFarm;
    return {r,again,box1,box2,quiet,std,ml:skovGuideMl(32),hist,typed,off,offHist,setOn,setOff};})()`);
  ok(m&&m.r.n===1&&m.r.s1===1300&&/Mortality from SKOV: Shed /.test(m.r.act),'SKOV total (dead + culled) fills in the shed and is logged');
  ok(m&&m.r.why2==='day'&&m.r.s2===1200&&m.r.why3==='typed'&&m.r.s3===1200&&m.again===0,'another batch never filled in; a typed number kept until the next read; same read changes nothing');
  ok(m&&m.ml===Math.round(166*1.8)&&m.std>0&&new RegExp(m.std.toLocaleString('en-US')+' L').test(m.box1)&&/% of Guide/.test(m.box1)&&/yesterday <b>13,500 L/.test(m.box1),'water: 24 h vs the Guide (birds now × Ross water for the day), yesterday beside it');
  ok(m&&/Today so far/.test(m.box1)&&/<b>5<\/b>/.test(m.box1)&&/Morts<b>1,300/.test(m.box1)&&/2\.60%/.test(m.box1)&&/ProdWise had 1,200/.test(m.box1)&&!/NaN|undefined/.test(m.box1),'shed box: today, batch totals, mortality %, change line; no NaN');
  ok(m&&/not used/.test(m.box2)&&!/ProdWise had|Same as ProdWise/.test(m.quiet),'check line only when something changed or wasn’t used');
  ok(m&&/Day by day/.test(m.hist)&&/today so far/.test(m.hist)&&/<b>7<\/b><\/td><td class="num sg sg0">3</.test(m.hist)&&/>Age</.test(m.hist)&&/skv-age sg sg0 sgf" title="Shed \d+ birds 31 days old/.test(m.hist)&&/13,500 L/.test(m.hist)&&/skv-pill/.test(m.hist)&&/data-skov-range="1\|14"/.test(m.hist)&&/Last 7 days<small>total/.test(m.hist)&&!/NaN|undefined/.test(m.hist),'Day by day: a column group per shed (dead, culled, water, vs Guide), 7/14/21/batch/custom filters, totals');
  ok(m&&/data-skov-typein/.test(m.typed)&&/Type total/.test(m.off)&&m.offHist==='','Type total box works without SKOV; no Day by day when SKOV isn’t connected');
  ok(m&&/Disconnect/.test(m.setOn)&&/bo••/.test(m.setOn)&&/encrypted/.test(m.setOn)&&/type="password"/.test(m.setOff)&&/value=""/.test(m.setOff),'Settings: connected status (username hidden) / form with an empty password box');
  const w=run('water',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';skovSetOn(true);const sh=farmData.sheds[0];const place=dateOnly(sh.placementDate);
    const days={};for(let d=0;d<30;d++){const g=Math.max(0,liveAtStartOfDay(sh,addDays(place,d)))*skovGuideMl(d)/1000;days[iso(addDays(place,d))]=Math.round(g*1.05);}
    const spike=iso(addDays(place,20));days[spike]=days[spike]*3;
    skov.whist={at:Date.now(),from:iso(place),sheds:{[sh.id]:days}};const svg=skovWaterChartSvg(sh),wd=skovWaterDays(sh);
    skovSetOn(false);skov.whist=null;const off=skovWaterChartSvg(sh);syncFarmName=keepFarm;
    return {svg,flagged:wd.filter(o=>o.glitch).map(o=>o.d),off};})()`);
  ok(w&&/Water curve/.test(w.svg)&&/<path d="M/.test(w.svg)&&/105% of Guide/.test(w.svg)&&!/NaN|undefined/.test(w.svg),'water curve: daily water against the Guide line, last day 105%');
  ok(w&&w.flagged.join()==='20'&&/flagged as a meter glitch/.test(w.svg)&&w.off==='','a one-day spike is flagged as a meter glitch and left out; no curve without SKOV');
  ok(!/mortality\.js|mortModal/.test(fs.readFileSync(path.join(ROOT,'index.html'),'utf8'))&&!/mortality\.js/.test(fs.readFileSync(path.join(ROOT,'sw.js'),'utf8')),'the Mortality page is gone');
}

console.log('40. Pair page › Sheds: Overview + Growth in one tab (2026-12-11)');
{
  for(const f of ['closeout','shedtabs','growthcurve','pairsheds']){try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js',f+'.js'),'utf8'),ctx,{filename:f+'.js'});passed++;}catch(e){failed++;console.log('  ✗',f+'.js:',e.message);}}
  const p=run('pair sheds',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';const sh=farmData.sheds;
    skovSetOn(false);skov.now=null;const off=pairShedsHtml(1),tabs=pairTabsHtml(1,'growth'),page=groupViewHtml(1);
    skovSetOn(true);skov.now={at:Date.now(),day:iso(T),sheds:{[sh[0].id]:{dead:1000,culled:200,day:32,deadToday:5,culledToday:2,water24:15000,waterY:14500}}};
    psState.chart[sh[0].id]='water';skov.whist={at:Date.now(),from:iso(T),sheds:{}};const on=pairShedsHtml(1);psState.chart[sh[0].id]='weight';
    psState.more[sh[0].id]=true;const more=pairShedsHtml(1);psState.more={};
    skovSetOn(false);skov.now=null;skov.whist=null;syncFarmName=keepFarm;
    return {off,tabs,page,on,more};})()`);
  ok(p&&/class="ps-card/.test(p.off)&&(p.off.match(/class="ps-card/g)||[]).length===2&&/Density now/.test(p.off)&&!/ps-seg/.test(p.off)&&/data-target-shed/.test(p.off)&&!/NaN|undefined/.test(p.off),'Sheds tab: a card per shed, four tiles, in-yard boxes; no Weight|Water switch without SKOV');
  ok(p&&/>Sheds</.test(p.tabs)&&!/>Growth</.test(p.tabs)&&!/>Overview</.test(p.tabs)&&/pair-tab active[^>]*data-shedview="overview"/.test(p.tabs),'tabs: Sheds · Feed & silo · Pickups · Setup; old Growth links open Sheds');
  ok(p&&/gvh2/.test(p.page)&&/ps-grid/.test(p.page)&&!/NaN|undefined/.test(p.page),'pair page: new header and the Sheds tab');
  ok(p&&/Water 24 h/.test(p.on)&&/% of Guide/.test(p.on)&&/data-ps-chart="[^"]*\|water" aria-pressed="true"/.test(p.on)&&/\+7 today/.test(p.on),'with SKOV: water tile vs the Guide, today’s morts, the chart switch on Water');
  ok(p&&/gr2-daily/.test(p.off),'the daily table shows by default under the shed cards');
  ok(p&&/Last kill sheet/.test(p.more)&&/Clean-out/.test(p.more)&&/data-gd-open/.test(p.more),'More: kill sheets, pickups, clean-out, daily table');
}

console.log('40b. SKOV water by the hour + heater hours vs the batch before (2026-12-14)');
{
  const q=run('water hourly + heating',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';const sh=farmData.sheds,s0=sh[0],id=String(s0.id);
    skovSetOn(true);skov.now={at:Date.now(),day:iso(T),sheds:{[id]:{dead:1000,culled:200,day:32,water24:8000,waterY:8300}}};
    const hk=(d,h)=>iso(d)+'T'+String(h).padStart(2,'0'),w={},L={};
    for(let k=0;k<2;k++){const d=addDays(T,k-1);for(let h=0;h<24;h++){if(k===1&&h>16)break;const dark=h>=22||h<4;w[hk(d,h)]=dark?30:(h===4?620:(k===1&&h===11?200:400));L[hk(d,h)]=dark?0:1;}}
    skov.whr={at:Date.now(),v:1,sheds:{[id]:w},light:{[id]:L}};skov.whrAt=Date.now();
    const place=dateOnly(s0.placementDate),prevStart=addDays(place,-60),heaters={1:{},2:{},3:{}},dayNo={},minOut={};
    for(let i=-62;i<=mgrDays(place,T)+1;i++){const d=addDays(place,i),k=iso(d),inPrev=i<0,dd=inPrev?i+60:i;
      [1,2,3].forEach(h=>{heaters[h][k]=Math.max(0,dd)*(inPrev?3:2)*(h===3?0.5:1);});dayNo[k]=Math.max(0,dd);minOut[k]=inPrev?11:15;}
    skov.heat={[id]:{at:Date.now(),_at:Date.now(),v:1,cat:'ClimateCategory',heaters,dayNo,minOut}};
    psState.chart[id]='hour';psState.heat={[id]:true};const before=predState.heatFuel;predState.heatFuel={rate:2.8,unit:'kg',price:1.4};
    const html=pairShedsHtml(1),M=skovHeatModel(s0);
    psState.chart[id]='weight';psState.heat={};predState.heatFuel=before;skovSetOn(false);skov.now=null;skov.whr=null;skov.heat=null;syncFarmName=keepFarm;
    return {html,M,prevStart:iso(prevStart)};})()`);
  ok(q&&/class="skh-tiles"/.test(q.html)&&/Per bird</.test(q.html)&&/At night/.test(q.html)&&/Lights-on peak/.test(q.html),'Hourly view: four tiles');
  ok(q&&/data-ps-chart="[^"]*\|hour" aria-pressed="true"/.test(q.html)&&/skh-chart/.test(q.html)&&/Lights off · 10 pm–4 am/.test(q.html),'Hourly chart with the lights-off hours from SKOV');
  ok(q&&/11 am: 200 L, 50% below the same hour yesterday/.test(q.html),'a big hourly drop is flagged with a note');
  const inf=run('dark from water',`(()=>{const s0=farmData.sheds[0],id=String(s0.id),hk=(d,h)=>iso(d)+'T'+String(h).padStart(2,'0'),w={};
    for(let k=0;k<2;k++){const d=addDays(T,k-1);for(let h=0;h<24;h++){if(k===1&&h>16)break;w[hk(d,h)]=h>=22||h<4?0:400;}}
    skov.whr={at:Date.now(),v:2,sheds:{[id]:w},light:{[id]:{}}};const r=skovHourRows(s0),M=skovHourModel(s0,r);skov.whr=null;return {dark:r.filter(x=>x.dark).length,inf:!!r.inferred,night:M.night,peak:M.peak&&M.peak.v};})()`);
  ok(inf&&inf.inf&&inf.dark===6&&inf.night===0&&inf.peak===400,'no light switch from SKOV: lights-off hours taken from the water ('+JSON.stringify(inf)+')');
  ok(q&&q.M&&q.M.prev===q.prevStart,'the batch before found from SKOV’s day numbers ('+(q&&q.M&&q.M.prev)+')');
  ok(q&&q.M&&q.M.now>0&&q.M.last>q.M.now&&Math.abs(q.M.last/q.M.now-1.5)<0.05,'this batch vs the batch before up to the same day ('+(q&&q.M&&q.M.now)+' vs '+(q&&q.M&&q.M.last)+')');
  ok(q&&/Heating/.test(q.html)&&/−33% this batch/.test(q.html)&&/Fuel \(est\.\)/.test(q.html)&&/Warmer nights/.test(q.html)&&/skh-hr/.test(q.html),'Heating panel: tiles, −33 % vs the batch before, fuel, nights note, each heater');
  ok(q&&!/NaN|undefined|Infinity/.test(q.html),'no NaN / undefined');
  const rz=run('batch before from the heater counters',`(()=>{const s0=farmData.sheds[0],id=String(s0.id),place=dateOnly(s0.placementDate),heaters={1:{},2:{}};
    for(let i=-120;i<=mgrDays(place,T)+1;i++){const k=iso(addDays(place,i)),dd=i<-60?i+120:i<0?i+60:i;[1,2].forEach(h=>{heaters[h][k]=Math.min(dd,30)*(i<0&&i>=-60?3:2);});}
    skov.heat={[id]:{at:Date.now(),_at:Date.now(),v:2,heaters,dayNo:{},minOut:{}}};const M=skovHeatModel(s0);skov.heat=null;return {prev:M.prev,cur:M.cur,how:M.how,now:M.now,last:M.last,want:iso(addDays(place,-60)),place:iso(place)};})()`);
  ok(rz&&rz.prev===rz.want&&rz.cur===rz.place&&rz.how==='the heater counters'&&rz.last>rz.now,'no day numbers in SKOV: the batch before found from the heater counters restarting ('+JSON.stringify(rz)+')');
  const fu=run('fuel setting',`(()=>{const keep=setDraft,hf=predState.heatFuel;predState.heatFuel=null;setDraft={scale:{},mort:{},notif:{},fuel:{rate:'2.8',unit:'kg',price:'1.4'}};const a=sdChanges();setDraft={scale:{},mort:{},notif:{},fuel:{rate:'',unit:'kg',price:''}};const b=sdChanges();setDraft=keep;predState.heatFuel=hf;return {a,b,c:skovCleanFuel({rate:'-1',price:'2'})};})()`);
  ok(fu&&fu.a.includes('Heater fuel 2.8 kg/h at $1.4')&&fu.b.length===0&&fu.c===null,'Settings › SKOV › Fuel waits for Apply; empty or bad values mean no cost');
}

console.log('40c. Pickups and clean-out: birds are out from the start of the kill-sheet date (2026-12-15)');
{
  const r=run('pickup day rule',`(()=>{const s=JSON.parse(JSON.stringify(farmData.sheds[0]));const P=dateOnly(s.placementDate);
    s.mortality=0;delete s.mortalityUpdatedAt;s.predictedPickups=[];s.pickups=[{date:iso(addDays(P,30)),birds:5000,totalWeightKg:5000*1.8,isFinal:false}];s.cleanoutDate=iso(addDays(P,45));
    const L=n=>liveAtStartOfDay(s,addDays(P,n));
    const full=liveAtStartOfDay(s,addDays(P,44))*feedPerBirdKg(s,44);
    return {d29:L(29),d30:L(30),d44:L(44),d45:L(45),f29:shedFeedOnRaw(s,addDays(P,29))>0,f44:shedFeedOnRaw(s,addDays(P,44))/full,f45:shedFeedOnRaw(s,addDays(P,45)),init:Number(s.initialPopulation)};})()`);
  ok(r&&r.d29-r.d30>=5000&&r.d29-r.d30<5000+r.init*0.01,'pickup on day 30: its 5,000 birds are out from the start of day 30 ('+(r&&r.d29)+' → '+(r&&r.d30)+')');
  ok(r&&r.d44>0&&r.d45===0&&r.f29&&r.f45===0,'clean-out day: no birds and no feed from its start, even with no final pickup logged');
  ok(r&&Math.abs(r.f44-7/24)<1e-9,'the day before clean-out: feed only until 7:00 (7/24 of the day), then the silo is off');
  const r9=run('feed off 9:00',`(()=>{const s=JSON.parse(JSON.stringify(farmData.sheds[0]));const P=dateOnly(s.placementDate);
    s.mortality=0;delete s.mortalityUpdatedAt;s.predictedPickups=[];s.pickups=[{date:iso(addDays(P,30)),birds:5000,totalWeightKg:5000*1.8,isFinal:false}];s.cleanoutDate=iso(addDays(P,45));
    const keep=predState.feedOffTime;predState.feedOffTime='09:00';
    const f=n=>shedFeedOnRaw(s,addDays(P,n))/(liveAtStartOfDay(s,addDays(P,n))*feedPerBirdKg(s,n));
    const o={f44:f(44),f29:f(29),lab:feedOffLabel()};predState.feedOffTime='bad';o.bad=feedOffTime();predState.feedOffTime=keep;return o;})()`);
  ok(r9&&Math.abs(r9.f44-9/24)<1e-9&&Math.abs(r9.f29-1)<1e-9&&r9.lab==='9 am'&&r9.bad==='07:00','feed off at 9:00 (Settings): the day before clean-out counts 9/24; the day before a thinning pickup stays a full day; a bad time falls back to 7:00 ('+JSON.stringify(r9)+')');
  try{if(!run('stSec?','typeof stSec'+'==="function"'))vm.runInContext(fs.readFileSync(path.join(ROOT,'js','account.js'),'utf8'),ctx,{filename:'account.js'});vm.runInContext(fs.readFileSync(path.join(ROOT,'js','pwnotify.js'),'utf8'),ctx,{filename:'pwnotify.js'});passed++;}catch(e){failed++;console.log('  ✗ pwnotify.js:',e.message);}
  const pn=run('notifications page feed off rows',`(()=>{const k={c:pnCfg,d:pnDraft,f:syncFarmName,e:pnErr};const keepFN=window.FarmNotify;window.FarmNotify={isIOS:()=>false};syncFarmName='demo-test-farm';pnErr='';pnCfg={foOn:true,foTime:'09:00',foRemindOn:true,foRemindTime:'11:00',feedWarnDays:3,tz:''};pnDraft=Object.assign({},pnCfg);pnPhones=[];pnMembers=[];
    let h='';try{h=pnInner();}catch(e){h='ERR '+e.message;}pnCfg=k.c;pnDraft=k.d;syncFarmName=k.f;pnErr=k.e;window.FarmNotify=keepFN;return h;})()`);
  ok(pn&&/Feed off time/.test(pn)&&/last pickup or clean-out/.test(pn)&&/not before thinning pickups/.test(pn)&&/To managers at 9 am/.test(pn)&&!/The day before each pickup/.test(pn),'Settings › Notifications: Feed off time row (last pickup / clean-out only, not thinning), alert at that time');
}

console.log('40d. AI link security card (2026-12-15)');
{
  const h=run('ai sec card',`(()=>{const keep=syncFarmName,kl=aiLink;syncFarmName='demo-test-farm';const now=Date.now();
    aiLink={state:'ready',key:'abc',at:now-864e5*15,err:'',sure:null,sec:{lock:true,alert:true,limit:100,expDays:90,exp:now+864e5*75,learnUntil:now-864e5*14,
      nets:[{asn:16509,org:'Amazon',cc:'US',at:now-864e5*15},{asn:396982,org:'Google Cloud',cc:'US',at:now-864e5*15}],
      log:[{at:now-3600e3,asn:16509,org:'Amazon',cc:'US',ok:true,why:''},{at:now-864e5,asn:9299,org:'PLDT',cc:'PH',ok:false,why:'network'},{at:now-864e5*2,asn:16509,org:'Amazon',cc:'US',ok:true,why:''}],today:{day:new Date().toISOString().slice(0,10),n:3}}};
    const html=settingsAiLinkHtml();setDraft={scale:{},mort:{},notif:{},aisec:{lock:false,limit:50}};const ch=sdChanges();setDraft=null;aiLink=kl;syncFarmName=keep;return {html,ch};})()`);
  if(h&&process.env.AIS_DUMP)fs.writeFileSync(process.env.AIS_DUMP,h.html);
  ok(h&&/Locked to your AI/.test(h.html)&&/1 blocked this week/.test(h.html)&&/data-ai-allow="9299"/.test(h.html)&&/data-ai-forget="16509"/.test(h.html)&&/Renew/.test(h.html)&&!/NaN|undefined/.test(h.html),'AI link card: locked, blocked try with Allow, networks with Forget, Renew');
  ok(h&&h.ch.includes('AI link lock off')&&h.ch.includes('AI link limit 50 reads a day'),'AI link switches wait for Apply');
}

console.log('41. Automatic farm-wide scale correction (2026-12-11)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','autoscale.js'),'utf8'),ctx,{filename:'autoscale.js'});passed++;}catch(e){failed++;console.log('  ✗ autoscale.js:',e.message);}
  const a=run('autoscale',`(()=>{const sh=farmData.sheds;const keep=JSON.stringify(sh.map(s=>({o:s.scaleOverride,p:s.pickups,t:s.targetCurve})));const kb=farmData.biasFactor,ka=farmData.autoScale,ks=farmData.autoScaleSwitch;
    delete farmData.autoScale;delete farmData.autoScaleSwitch;
    sh[0].scaleOverride=0.95;sh[1].scaleOverride=0.85;
    // made-up kill sheets near the in-yard weights: each about 92% of the in-yard curve
    sh.forEach(s=>{s.targetCurve={7:0.19,14:0.50,21:1.05,28:1.70};s.pickups=[{date:addDays(dateOnly(s.placementDate),32),birds:6000,totalWeightKg:6000*1.93,isFinal:false}];});
    asSig='';autoScaleSync();
    const r1={v:farmData.autoScale&&farmData.autoScale.v,n:farmData.autoScale&&farmData.autoScale.n,ov:sh.map(s=>s.scaleOverride),bias:farmData.biasFactor,sw:!!farmData.autoScaleSwitch,shed:shedBiasFactor(sh[0])};
    // one shed's scale reads 10% heavier than the rest: alert, no own correction
    sh[2].pickups=[{date:addDays(dateOnly(sh[2].placementDate),30),birds:5000,totalWeightKg:5000*1.50},{date:addDays(dateOnly(sh[2].placementDate),32),birds:5000,totalWeightKg:5000*1.72}];
    asSig='';const before=farmData.autoScale.v;autoScaleSync();const step=Math.abs(farmData.autoScale.v-before);
    const out=autoScaleOutliers(),al=autoScaleAlerts(),card=autoScaleCardHtml(),chk=autoScaleCheckHtml(sh[2]),line=autoScaleLineHtml(sh[0]);
    const again=JSON.stringify(farmData.autoScale);asSig='';autoScaleSync();const stable=again===JSON.stringify(farmData.autoScale);
    JSON.parse(keep).forEach((k,i)=>{sh[i].scaleOverride=k.o;sh[i].pickups=k.p;sh[i].targetCurve=k.t;});farmData.biasFactor=kb;farmData.autoScale=ka;farmData.autoScaleSwitch=ks;asSig='';
    return {r1,step,out,al,card,chk,line,stable,id2:sh[2].id};})()`);
  ok(a&&a.r1.n>=2&&a.r1.v>0.85&&a.r1.v<0.99&&a.r1.ov.every(v=>v==null)&&Math.abs(a.r1.bias-a.r1.v)<0.001&&a.r1.shed===a.r1.v&&a.r1.sw,'learns one farm figure from the kill sheets, clears every shed’s own correction, notes the switch');
  ok(a&&a.step<=0.0201,'each update moves at most 2 points');
  ok(a&&a.out.length===1&&a.out[0].id===a.id2&&a.al.length===1&&/Check the scale|scale reads/.test(a.al[0].msg+a.chk),'a shed far from the farm figure gets an alert, not its own correction');
  ok(a&&/automatic/.test(a.card)&&/kill sheet/.test(a.card)&&!/<input/.test(a.card)&&/automatic/.test(a.line)&&!/NaN|undefined/.test(a.card+a.line+a.chk),'Settings card and shed line are read-only, no NaN');
  ok(a&&a.stable,'nothing changes when the weights don’t');
}

console.log('42. Daily shed card (2026-12-12)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','shedcard.js'),'utf8'),ctx,{filename:'shedcard.js'});passed++;}catch(e){failed++;console.log('  ✗ shedcard.js:',e.message);}
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','mbr.js'),'utf8'),ctx,{filename:'mbr.js'});passed++;}catch(e){failed++;console.log('  ✗ mbr.js:',e.message);}
  const c=run('shedcard',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';const sh=farmData.sheds;const keep=sh.map(s=>({p:s.placementDate,c:s.cleanoutDate,t:s.targetCurve}));
    const today=dateOnly(new Date()),tk=iso(today);
    sh.forEach((s,i)=>{s.placementDate=addDays(today,-[42,42,40,40,30,30,1,1][i]);s.cleanoutDate=addDays(today,i===6||i===7?40:5);});
    sh[1].cleanoutDate=today;   // clean-out today: no card today, last card yesterday
    sh[0].targetCurve={7:0.2,14:0.5,21:1.0,28:1.6};
    sc.list={farmCode:'WKIRI01',start:iso(addDays(today,-3)),cards:{},marks:{},defaults:null};
    skov.now={at:Date.now(),day:tk,sheds:{[sh[0].id]:{deadToday:9,culledToday:0,water24:12963.4,tMax:27.44,tMin:22.06,tAir:26,hMax:78.2}}};
    const y=iso(addDays(today,-1));skov.whist={v:2,sheds:{[sh[0].id]:{[y]:13540}},dead:{[sh[0].id]:{[y]:8}},culled:{[sh[0].id]:{[y]:2}}};
    sc.climate={v:1,tmax:{[sh[0].id]:{}},tmin:{[sh[0].id]:{[y]:23}},tair:{[sh[0].id]:{[y]:29.1}},hmax:{[sh[0].id]:{[y]:83}}};
    const on=scShedsOn(tk).map(x=>x.shed),onY=scShedsOn(y).map(x=>x.shed);
    const i1=scShedsOn(tk).find(x=>x.shed===sh[0].id),v1=scValues(i1,tk),vy=scValues(scShedsOn(y).find(x=>x.shed===sh[0].id),y);
    const chk42=scCheck(i1,Object.assign({},v1,{weight:''})).errs.join(' '),chk42ok=scCheck(i1,Object.assign({},v1,{pad0:'22',pad1:'3',pad2:'0',hock0:'24',hock1:'1',hock2:'0'})).errs.join(' ');
    const i7=scShedsOn(tk).find(x=>x.shed===sh[6].id),v7=scValues(i7,tk),chk1=scCheck(i7,v7).errs.join(' ');
    const clean=scClean(i1,Object.assign({},v1,{culled:'0'})),cleanNR=scClean(i1,Object.assign({},v1,{noRange:'1'}));
    const miss=scMissed().map(m=>m.date+'|'+m.info.shed);
    sc.date=tk;sc.shed=sh[0].id;skov.nowErr='';const page=renderShedCardPage();sc.catch=true;const cu=renderShedCardPage();sc.catch=false;
    const set=scSettingsHtml();
    sh.forEach((s,i)=>{s.placementDate=keep[i].p;s.cleanoutDate=keep[i].c;s.targetCurve=keep[i].t;});skov.now=null;skov.whist=null;sc.climate=null;sc.list=null;syncFarmName=keepFarm;
    return {tk,batch:String(currentBatchKey()),on,onY,ent:i1.entity,age:i1.age,v7,v1,vy,chk42,chk42ok,chk1,clean,cleanNR,miss,page,cu,set,id1:sh[0].id,id2:sh[1].id};})()`);
  ok(c&&!c.on.includes(c.id2)&&c.onY.includes(c.id2)&&c.ent==='WKIRI01-'+c.batch+'-'+String(c.id1).padStart(2,'0'),'a shed has cards from placement to the day before clean-out; PMTS name farm code-batch-shed');
  ok(c&&c.v1.mortality==='9'&&c.v1.water==='12963'&&c.v1.tempHigh==='27'&&c.v1.tempLow==='22'&&c.v1.humidity==='78'&&c.v1.clTank==='5'&&c.v1.envAM==='Optimal'&&c.v1.feed==='Yes','today: SKOV today so far / last 24 h, your usual values');
  ok(c&&c.vy.mortality==='8'&&c.vy.culled==='2'&&c.vy.water==='13540'&&c.vy.tempHigh==='29'&&c.vy.tempLow==='23'&&c.vy.humidity==='83','a past day: that day’s own figures (max temp falls back to the house max)');
  ok(c&&c.age===42&&/weight is needed/.test(c.chk42)&&/Assess day 42/.test(c.chk42)&&!/Assess|count/.test(c.chk42ok),'weigh and Assess days are checked (pad and hock out of 25)');
  ok(c&&/24Hr checks/.test(c.chk1)&&!/crop/.test(c.chk1)&&c.v7.crop==='90','day 1: the 24Hr checks are due; the crop count starts at 90');
  ok(c&&!('cullReason' in c.clean)&&!('frOpen1' in c.cleanNR)&&/No ranging/.test(c.cleanNR.frNotes),'no cull reason without culls; no range times on a no-ranging day');
  ok(c&&c.miss.length>0&&c.miss.every(k=>k<c.tk),'missed days: before today, from the first applied card');
  ok(c&&/Daily shed card/.test(c.page)&&c.page.includes('WKIRI01-'+c.batch+'-')&&/data-sc="apply"/.test(c.page)&&/not done/.test(c.page)&&!/NaN|undefined/.test(c.page),'the page: shed list, card, missed-days banner; no NaN');
  ok(c&&/data-sc="catchall"/.test(c.cu)&&/sc-t/.test(c.cu)&&!/NaN|undefined/.test(c.cu),'catch up: a table of missed days with Apply all');
  ok(c&&/PMTS farm code/.test(c.set)&&/data-sc="codeapply"[^>]*disabled/.test(c.set),'Settings: farm code waits for Apply');
  const rt=run('temp round',`(()=>{const o=scClean({age:30},{tempHigh:'21.5',tempLow:'21.3',humidity:'78.2'});return o.tempHigh+'|'+o.tempLow+'|'+o.humidity;})()`);
  ok(rt==='22|21|78','max/min temp and humidity go in as whole numbers (21.5 → 22, 21.3 → 21, 78.2 → 78)');
  const av=run('avg temp',`(()=>{const k=scToday(),keep=skov.now,id=farmData.sheds[0].id;skov.now={at:Date.now(),day:k,sheds:{[id]:{tMax:27.4,tAvg:24.6,hMax:78.8}}};const v=scSkovFor(id,k).v,a=scAvgNow(id);skov.now=keep;return v.tempHigh+'|'+v.humidity+'|'+a;})()`);
  ok(av==='25|79|true','today: Max temp takes SKOV\'s average temp today when it sends one; humidity 78.8 → 79');
  const nr=run('no-range note',`(()=>{const keep=typeof cwFrame==='undefined'?undefined:cwFrame,y=iso(addDays(dateOnly(new Date()),-1));cwFrame={contentWindow:{__cwWxMax:k=>({max:k===y?33.4:34.6,f:false})}};const a=scClean({age:30},{noRange:'1',frOpen1:'06:00'},scToday()),b=scClean({age:30},{noRange:'1'},y),c=scClean({age:30},{noRange:'1',frNotes:'own note'},y);cwFrame={contentWindow:{}};const d=scClean({age:30},{noRange:'1'},y);cwFrame=keep;return [a.frNotes,b.frNotes,c.frNotes,d.frNotes,'frOpen1' in a].join('|');})()`);
  ok(nr==="No ranging - max above 32°C (today's max 35°C)|No ranging - max above 32°C (max 33°C)|own note|No ranging - max above 32°C|false",'no-ranging note shows that day\'s real max from the weather (today\'s / that day\'s), keeps a typed note, plain without weather: '+nr);
}

console.log('42b. Shed card: PMTS new standard + Send to the office computer (2026-12-15)');
{
  const c=run('shedcard std',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';const sh=farmData.sheds;const keep=sh.map(s=>({p:s.placementDate,c:s.cleanoutDate,t:s.targetCurve}));const keepTS=globalThis.TaskStore;
    const today=dateOnly(new Date()),tk=iso(today);
    sh.forEach((s,i)=>{s.placementDate=addDays(today,-[42,42,40,40,30,30,1,1][i]);s.cleanoutDate=addDays(today,5);s.targetCurve={};});
    sc.list={farmCode:'WKIRI01',start:tk,cards:{},marks:{},defaults:null};skov.now=null;skov.whist=null;sc.climate=null;
    const i1=scShedsOn(tk).find(x=>x.shed===sh[0].id),v1=scValues(i1,tk);
    const noNh3=scCheck(i1,Object.assign({},v1,{ammonia:''}),tk).errs.join(' '),withNh3=scCheck(i1,Object.assign({},v1,{ammonia:'12'}),tk).errs.join(' '),oldDay=scCheck(i1,Object.assign({},v1,{ammonia:''}),'2026-12-10').errs.join(' ');
    const est=scEstFor(i1,tk),cl=scClean(i1,Object.assign({},v1,{litter:'Yes'})),clOld=scClean(i1,{mortality:'3'});
    const jn='Hoe Sheds '+sh[0].id+'-'+sh[1].id;globalThis.TaskStore={get:()=>({loaded:true,data:{maintenance:[{name:jn}],tasks:[{name:jn,status:'done',date:tk,doneAt:new Date(today.getTime()+9*3600e3+600e3).toISOString()},{name:'Hoe Shed '+sh[4].id,status:'open',date:tk}]}})};
    const hd1=scHoeDays(sh[0].id),hd3=scHoeDays(sh[2].id),hd5=scHoeDays(sh[4].id);
    sc.date=tk;sc.shed=sh[0].id;const page=renderShedCardPage();sc.shed=sh[2].id;const page3=renderShedCardPage();
    const id=k=>tk+'|'+sh[k].id;
    sc.list.cards={[id(0)]:{date:tk,shed:String(sh[0].id),values:{}},[id(1)]:{date:tk,shed:String(sh[1].id),values:{}},[id(2)]:{date:tk,shed:String(sh[2].id),values:{}}};sc.list.marks={[id(0)]:{pmts:1,ileader:1},[id(1)]:{pmts:1}};
    const ts=scToSend();
    sc.run.office=null;sc.run.run=null;sc.run.skew=0;const off0=scOfficeHtml();
    sc.run.office={pmts:{seen:Date.now()-60e3,state:'ready',busy:false,il:'unreach',ver:'7.8'}};
    sc.run.run={id:'r',at:Date.now(),state:'waiting',phase:'ileader',ilWait:true,pm:[id(1),id(2)],il:[id(1),id(2)],res:{pmts:{[id(1)]:{ok:true},[id(2)]:{ok:false,why:'no ammonia reading'}},ileader:{}},stopReq:false};
    const off1=scOfficeHtml();sc.run.run=null;const off2=scOfficeHtml();
    sc.run.run={id:'rs',at:Date.now()-300e3,upd:Date.now()-120e3,state:'running',phase:'ileader',stopReq:true,pm:[],il:[id(1)],res:{pmts:{},ileader:{}}};const offS=scOfficeHtml();sc.run.run.upd=Date.now()-10e3;sc.run.want={id:'rs',at:Date.now()-2e3};const offS2=scOfficeHtml();sc.run.want.at=Date.now()-20e3;const offS3=scOfficeHtml();sc.run.run.stopReq=false;const offS4=scOfficeHtml();sc.run.want=null;sc.run.run=null;
    sc.list.marks[id(0)]={pmts:1,pmtsHow:'posted',pmtsDiff:'dead 5 (card 7)'};sc.date=tk;sc.shed=sh[0].id;const pageP=renderShedCardPage();
    sc.list.marks[id(0)]={pmts:1,pmtsHow:'manual'};const pageM=renderShedCardPage();
    sc.list.start=iso(addDays(today,-2));sc.catch=true;const cuH=renderShedCardPage();sc.catch=false;
    sc.run.run={id:'r2',at:Date.now(),state:'done',phase:'pmts',pm:[id(0)],il:[],res:{pmts:{[id(0)]:{ok:true,why:'Posted in PMTS: not changed · differs: dead 5 (card 7)'}},ileader:{}}};const off3=scOfficeHtml();sc.run.run=null;
    const mh=typeof mrHoed==='function'?mrHoed(sh[0].id):null;
    globalThis.TaskStore=keepTS;sc.run.office=null;sc.list=null;
    sh.forEach((s,i)=>{s.placementDate=keep[i].p;s.cleanoutDate=keep[i].c;s.targetCurve=keep[i].t;});syncFarmName=keepFarm;
    return {tk,noNh3,withNh3,oldDay,v1,est,cl,clOld,hd1,hd3,hd5,page,page3,ts,off0,off1,off2,pageP,pageM,cuH,off3,offS,offS2,offS3,offS4,mh,s1:sh[0].id,s2:sh[1].id,s3:sh[2].id};})()`);
  ok(c&&/Ammonia: the reading is needed every day/.test(c.noNh3)&&!/Ammonia/.test(c.withNh3)&&!/Ammonia/.test(c.oldDay),'ammonia is required every day from 14 Dec (not before)');
  ok(c&&c.v1.litter==='No'&&c.v1.freshLitter==='No'&&c.cl.litter==='Yes'&&c.cl.freshLitter==='No'&&c.clOld.litter==='No'&&c.clOld.freshLitter==='No','litter answers start on No; an old card sends No');
  ok(c&&c.est&&c.v1.weight===c.est&&/sc-est/.test(c.page)&&/ProdWise\\'s estimate|ProdWise's estimate/.test(c.page),'weigh day with no weigh-in: the weight is ProdWise\'s estimate, tagged');
  ok(c&&(c.tk in c.hd1)&&!(c.tk in c.hd3)&&!(c.tk in c.hd5),'hoeing from Routine: only done jobs, only the sheds they cover');
  ok(c&&new RegExp('Shed '+c.s1+' hoed today').test(c.page)&&!/hoed today/.test(c.page3)&&!new RegExp('Shed '+c.s2+' hoed').test(c.page)&&/data-sc-seg="litter\|No"/.test(c.page)&&/data-sc-seg="freshLitter\|Yes"/.test(c.page)&&!/data-sc-hoed/.test(c.page),'card: Yes/No for both, the hint names only this shed, no Hoed tick');
  ok(c&&c.ts.pm.join()===c.tk+'|'+c.s3&&c.ts.il.join()===c.tk+'|'+c.s2+','+c.tk+'|'+c.s3,'Send picks the cards not in PMTS / iLeader yet');
  ok(c&&/Not set up/.test(c.off0)&&/This is the office computer/.test(c.off0)&&!/NaN|undefined/.test(c.off0),'office panel before set-up: how to turn it on');
  ok(c&&/Online · checked in/.test(c.off1)&&/Can't reach it|Can&#39;t reach it/.test(c.off1)&&/data-sc="runstop"/.test(c.off1)&&/no ammonia reading/.test(c.off1)&&/sc-rc ok/.test(c.off1)&&/sc-rc q/.test(c.off1)&&!/NaN|undefined/.test(c.off1),'a run: per-shed chips, the stopped shed and why, iLeader waiting for Sophos, Stop');
  ok(c&&/posted \(not changed\)/.test(c.pageP)&&/PMTS differs from this card:/.test(c.pageP)&&/dead 5 \(card 7\)/.test(c.pageP)&&/data-sc-hand="pmts"[^>]*disabled/.test(c.pageP)&&/data-sc-hand="ileader"/.test(c.pageP),'card: how it got into PMTS (posted, not changed) and what differs; Done by hand ticks');
  ok(c&&/data-sc-reset="pmts"/.test(c.pageP)&&!/data-sc-reset="pmts"/.test(c.pageM),'a card the script ticked has Send again (record deleted there)');
  ok(c&&/done by hand/.test(c.pageM)&&/class="sc-hb on" data-sc-hand="pmts" aria-pressed="true"/.test(c.pageM),'Done by hand shows ticked');
  ok(c&&/data-sc-handday=/.test(c.cuH),'catch up: Done by hand for a missed day');
  ok(c&&/sc-onote/.test(c.off3)&&/Posted in PMTS: not changed/.test(c.off3),'run panel: notes for records left as they were');
  ok(c&&/script v7\.8 \(update to v10\.0\)/.test(c.off1),'office panel: shows the script version, older one flagged');
  ok(c&&/data-sc="runend"/.test(c.offS)&&!/data-sc="runend"/.test(c.offS2)&&/Stopping/.test(c.offS2),'Stopping… for over a minute with no answer: End now');
  ok(c&&/data-sc="runend"/.test(c.offS3)&&/data-sc="runend"/.test(c.offS4)&&!/data-sc="runstop"/.test(c.offS4),'End now shows 15 seconds after Stop, even while the office keeps reporting or lost the Stop');
  ok(c&&/data-sc="runsend"/.test(c.off2)&&/Send to PMTS &amp; iLeader/.test(c.off2),'no run: Send to PMTS & iLeader');
}

console.log('43. AI farm report: SKOV and shed cards (2026-12-12)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','aireport.js'),'utf8'),ctx,{filename:'aireport.js'});passed++;}catch(e){failed++;console.log('  ✗ aireport.js:',e.message);}
  const c=run('aireport',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';const sh=farmData.sheds;const keep=sh.map(s=>({p:s.placementDate,c:s.cleanoutDate}));
    const today=dateOnly(new Date()),tk=iso(today),y=iso(addDays(today,-1)),y2=iso(addDays(today,-2));
    sh.forEach((s,i)=>{s.placementDate=addDays(today,-30);s.cleanoutDate=addDays(today,10);});const keepTc=sh[0].targetCurve;sh[0].targetCurve={7:0.2,14:0.52,21:null,28:null};
    sc.list={farmCode:'WKIRI01',start:iso(addDays(today,-3)),cards:{[y+'|'+sh[0].id]:{date:y,shed:sh[0].id,values:{mortality:'8',culled:'2',water:'13540',tempHigh:'29.1',tempLow:'23',humidity:'83',ammonia:'10',clTank:'5',clLine:'2',cullReason:'1 [Legs]'},at:Date.now()}},marks:{[y+'|'+sh[0].id]:{pmts:Date.now()}},defaults:null};
    skov.now={at:Date.now(),day:tk,sheds:{[sh[0].id]:{deadToday:9,culledToday:1,water24:12963.4,tMax:27.44,tMin:22.06,hMax:78.2}}};
    skov.whist={v:2,sheds:{[sh[1].id]:{[y2]:12000}},dead:{[sh[1].id]:{[y2]:5}},culled:{}};sc.climate={v:1,tmax:{},tmin:{},tair:{},hmax:{}};
    let md='';try{md=aiReportMd();}catch(e){md='ERR '+e.message;}
    sh[0].targetCurve=keepTc;sh.forEach((s,i)=>{s.placementDate=keep[i].p;s.cleanoutDate=keep[i].c;});skov.now=null;skov.whist=null;sc.climate=null;sc.list=null;syncFarmName=keepFarm;
    const j=md.indexOf('## 5. Mortality'),mort=j<0?'':md.slice(j,md.indexOf('\\n## ',j+5));
    const i=md.search(/## \\d+\\. Shed climate, water and the daily shed card/);return {mort,md,sec:i<0?'':md.slice(i,md.indexOf('\\n## ',i+5)>0?md.indexOf('\\n## ',i+5):undefined),err:/could not be worked out/.test(md.slice(i,i+4000))};})()`);
  ok(c&&c.sec&&!c.err&&/Today from SKOV/.test(c.sec)&&/\| Shed 1 \| 30 \| 9 \| 1 \| [^|]* \| 12,963 \|/.test(c.sec)&&/\| 27 \| 22 \| [^|]* \| 78\b/.test(c.sec),'today: dead, culls, water, temps, humidity from SKOV');
  ok(c&&/Shed 1 \|[^\n]*\| 8 \| 2 \| 13,540 \|[^\n]*\| 10 \|[^\n]*5 \/ 2 \| 1 \[Legs\] \| Applied, PMTS ✓/.test(c.sec),'an applied card goes in with its PMTS mark');
  ok(c&&/How fresh the data is/.test(c.md)&&/SKOV \(dead, culls, water, climate\) read today/.test(c.md)&&/\*\*Contents:\*\* 1\. Needs attention today · 2\. Key numbers · 3\. Sheds/.test(c.md)&&c.md.indexOf('Contents:')<c.md.indexOf('## 1. '),'report opens with how fresh the data is and a contents list');
  ok(c&&/Weighings this batch/.test(c.md)&&/\| Shed 1 \|[^\n]*\| day 14 \| 0\.520 kg \|[^\n]*\| shed scale \|/.test(c.md)&&/SKOV dead \+ culls since placement/.test(c.sec)&&/Guide temp °C/.test(c.sec)&&!/NaN|undefined/.test(c.md),'weighings table, SKOV batch total and guide temp columns; no NaN');
  ok(c&&/\| Shed 1 \|[^\n]*\| 8 \+ 2 \| 9 \+ 1 \|/.test(c.mort)&&/\| Shed 2 \|[^\n]*\| 5 \+ 0 \|/.test(c.mort)&&/\(so far\)/.test(c.mort)&&!/NaN|undefined/.test(c.mort),'mortality table: each day from the card, else SKOV (today so far), not the recorded-total change');
  ok(c&&/Shed 2 \|[^\n]*\| 5 \|[^\n]*12,000[^\n]*Not applied \(SKOV only\)/.test(c.sec)&&/not applied yet/.test(c.sec)&&!/NaN|undefined/.test(c.sec),'a day without a card uses SKOV’s own figures; missed cards listed; no NaN');
}

console.log('43b. AI farm report: water by the hour (2026-12-14)');
{
  const md=run('ai water hourly',`(()=>{const keep=syncFarmName;syncFarmName='demo-test-farm';const s0=farmData.sheds[0],id=String(s0.id);skovSetOn(true);
    skov.now={at:Date.now(),day:iso(T),sheds:{[id]:{dead:10,culled:2,water24:8000,waterY:8300}}};
    const hk=(d,h)=>iso(d)+'T'+String(h).padStart(2,'0'),w={},L={};
    for(let k=0;k<2;k++){const d=addDays(T,k-1);for(let h=0;h<24;h++){if(k===1&&h>16)break;const dark=h>=22||h<4;w[hk(d,h)]=dark?30:(k===1&&h===11?200:400);L[hk(d,h)]=dark?0:1;}}
    skov.whr={at:Date.now(),v:1,sheds:{[id]:w},light:{[id]:L}};const r=aiReportMd();skov.whr=null;skov.now=null;skovSetOn(false);syncFarmName=keep;return r;})()`);
  ok(md&&/Water by the hour, last 24 hours/.test(md)&&/11 am 200 L \(−50% vs yesterday\)/.test(md),'the report lists each shed’s hourly water and the big drop');
}

console.log('44. Daily shed card in Tools + All sheds mortality (2026-12-12)');
{
  const c=run('glance',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';const sh=farmData.sheds;const keep=sh.map(s=>({p:s.placementDate,c:s.cleanoutDate,n:s.initialPopulation}));
    const today=dateOnly(new Date()),tk=iso(today),y=iso(addDays(today,-1));
    sh.forEach((s,i)=>{s.placementDate=addDays(today,-30);s.cleanoutDate=addDays(today,10);s.initialPopulation=50000;});
    sc.list={farmCode:'WKIRI01',start:tk,cards:{[tk+'|'+sh[1].id]:{date:tk,shed:sh[1].id,values:{mortality:'4',culled:'1'},at:Date.now()}},marks:{},defaults:null};
    const S={};sh.forEach((s,i)=>{S[s.id]={deadToday:i===2?25:3,culledToday:1,dead:900+i,culled:100};});
    skov.now={at:Date.now(),day:tk,sheds:S};
    skov.whist={v:2,sheds:{},dead:{[sh[0].id]:{[y]:7}},culled:{[sh[0].id]:{[y]:2}}};
    sc.date=tk;sc.glance=true;const page=renderShedCardPage();const rows=scGlanceRows(tk);sc.glance=false;const page2=renderShedCardPage();
    const nav=NAV_ITEMS.map(x=>x.id||x.section).join(',');
    sh.forEach((s,i)=>{s.placementDate=keep[i].p;s.cleanoutDate=keep[i].c;s.initialPopulation=keep[i].n;});skov.now=null;skov.whist=null;sc.list=null;syncFarmName=keepFarm;
    return {page,page2,nav,r0:rows[0],r1:rows[1],r2:rows[2],n:rows.length};})()`);
  ok(c&&/TOOLS,feedloads,pickups,comparefeed,shedcard,history/.test(c.nav)&&/Tools › Daily shed card/.test(c.page2)&&/data-sc="glance"/.test(c.page2),'Daily shed card sits in Tools; the page has the All sheds mortality button');
  ok(c&&c.n===8&&c.r0.d===3&&c.r0.c===1&&c.r0.t===4&&c.r0.yt===9&&c.r0.bt===1000&&Math.abs(c.r0.pct-2)<1e-9&&c.r1.t===5&&c.r1.applied,'each shed: dead, culls, today, the day before, batch total, % of placed; an applied card uses its own numbers');
  ok(c&&/All sheds mortality/.test(c.page)&&/class="top" data-sc-glshed="3"/.test(c.page)&&/Farm<\/td>/.test(c.page)&&/1 of 8/.test(c.page)&&!/NaN|undefined/.test(c.page)&&!/sc-gl-ov/.test(c.page2),'the window: highest shed in amber, farm total, cards applied; closed = not drawn');
}

console.log('45. Settings › AI: turn Plumo off (2026-12-13)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','plumooff.js'),'utf8'),ctx,{filename:'plumooff.js'});passed++;}catch(e){failed++;console.log('  ✗ plumooff.js:',e.message);}
  const c=run('plumooff',`(()=>{const keep=predState.plumoOff;predState.plumoOff=false;const on0=plumoOn();
    setDraft=null;const page0=setPageBody('ai');setDraft={scale:{},mort:{},notif:{},plumoOff:true};const ch=sdChanges();const page1=setPageBody('ai');const nav=setNavHtml();
    setDraft=null;predState.plumoOff=true;const on1=plumoOn(),pay=buildCloudPayload().predictions.plumoOff,bev=plumoBevRowHtml(),sync=setPageBody('sync');
    predState.plumoOff=keep;return {on0,on1,page0,page1,ch,nav,pay,bev,sync};})()`);
  ok(c&&c.on0===true&&c.on1===false&&c.pay===true,'plumoOn follows the farm setting, and it goes to the cloud with the batch file');
  ok(c&&/data-set-plumo/.test(c.page0)&&/aria-checked="true"/.test(c.page0)&&/aria-checked="false"/.test(c.page1)&&/Batch Performance/.test(c.page0)&&c.ch.includes('Plumo and the morning report off'),'AI page: the switch waits for Apply (draft shows Off, the bar lists the change)');
  ok(c&&/data-set-tab="ai"/.test(c.nav)&&/data-bev-open/.test(c.bev)&&!/pwAiCard/.test(c.sync),'AI is in the Settings menu; Batch Performance has its own button; the AI link left Sync & cloud');
}

console.log('46. Morning report, one card per topic (2026-12-13)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','morning.js'),'utf8'),ctx,{filename:'morning.js'});passed++;}catch(e){failed++;console.log('  ✗ morning.js:',e.message);}
  const c=run('morning',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';const sh=farmData.sheds;const keep=sh.map(s=>({p:s.placementDate,c:s.cleanoutDate,n:s.initialPopulation,k:s.pickups,pp:s.predictedPickups}));const keepH=farmData.hoed;
    const today=dateOnly(new Date()),K=i=>iso(addDays(today,-i));
    sh.forEach(s=>{s.placementDate=addDays(today,-30);s.cleanoutDate=addDays(today,15);s.initialPopulation=50000;s.pickups=[];s.predictedPickups=[];});
    const dead={},cul={},wat={},hmax={},tmax={},tmin={};
    sh.forEach((s,i)=>{const id=String(s.id);dead[id]={};cul[id]={};wat[id]={};hmax[id]={};tmax[id]={};tmin[id]={};
      for(let d=1;d<=7;d++){const k=K(d);dead[id][k]=i===0&&d===1?60:20;cul[id][k]=5;wat[id][k]=i===1&&d===1?9000:12000;hmax[id][k]=i===2?90:78;tmax[id][k]=25;tmin[id][k]=19;}
      hmax[id][K(0)]=i===2?91:79;});
    skov.now=null;skov.whist={v:2,sheds:wat,dead,culled:cul};sc.climate={v:1,tmax,tmin,tair:{},hmax};
    farmData.hoed={[String(sh[2].id)]:[K(9)]};
    const ch=mrChanges(),lt=mrLitter(),wa=mrWater();
    const d={kpi:[{k:'Birds on hand',v:'1',s:'x'},{k:'Mortality',v:'2%',s:'y'},{k:'Cfcr2.45 finish',v:'1.5',s:''},{k:'Feed cover',v:'7 days',s:'S1'}],cw:{today:[{name:'Wash Cool Pads',who:['Von'],done:false}],overdue:[]},wx:[{date:K(0),maxT:'40°',minT:'20°',label:'Sun',alerts:['🔥 Heat']}]};
    const st={main:{farm:'Heat coming.',tasks:[{task:'Wash Cool Pads',tag:'before Thu heat'}],changes:[{shed:String(sh[0].id),why:'Check drinkers.'}],litter:[{shed:String(sh[2].id),why:'Humid and not hoed.'}],weather:'Hot Thu.'},by:'Claude Opus 5.5',at:Date.now()};
    mrTab='overview';sh[7].cleanoutDate=addDays(today,4);skov.now={day:iso(today),at:Date.now(),sheds:Object.fromEntries(sh.map((s,i)=>[String(s.id),{deadToday:i===0?7:2,culledToday:1,tAvg:22.5,hMax:i===2?90:75,water24:12000}]))};
    const oHtml=mrHtml(st,Object.assign({},d,{crew:[{who:'Von',list:[{name:'Wash Cool Pads',done:false},{name:'Fix fan',done:false,od:true}]}],week:[{date:addDays(today,1),ev:[{k:'p',t:'Thinning S5 · 8,000'}]}]}),{mood:'calm'});skov.now=null;sh[7].cleanoutDate=addDays(today,15);
    mrTab='report';const html=mrHtml(st,d,{mood:'calm'});mrTab='water';const wHtml=mrHtml(st,d,{mood:'calm'});mrTab='report';const old=mrHtml({main:{overview:'Old overview.',weather:'Old wx.'},sheds:{sheds:{[String(sh[3].id)]:'Old note.'}},at:Date.now()},d,{mood:'calm'});
    const ctxt=mrContext();
    farmData.hoed=keepH;skov.whist=null;sc.climate=null;sh.forEach((s,i)=>{s.placementDate=keep[i].p;s.cleanoutDate=keep[i].c;s.initialPopulation=keep[i].n;s.pickups=keep[i].k;s.predictedPickups=keep[i].pp;});syncFarmName=keepFarm;
    return {oHtml,ch,lt,wa,html,wHtml,old,ctxt,s0:sh[0].id,s1:sh[1].id,s2:sh[2].id,s3:sh[3].id};})()`);
  const S=c||{};
  ok(c&&c.ch.list.length===2&&c.ch.list.some(x=>x.id===S.s0&&x.items.some(i=>i.kind==='deaths'&&i.tone==='r'))&&c.ch.list.some(x=>x.id===S.s1&&x.items.some(i=>i.kind==='water'))&&c.ch.steady.length===6,'sudden changes: deaths ×2 and a water drop found, the rest steady');
  const l2=c&&c.lt.find(x=>x.id===S.s2);
  ok(l2&&l2.look&&l2.why.includes('humid')&&l2.why.some(w=>/not hoed for 9 days/.test(w))&&c.lt[0].id===S.s2&&l2.rhMax===91,'litter: humid + not hoed flagged first; you judge the litter');
  ok(c&&['The farm now',"Today's tasks",'Sudden changes · go and look','Litter · what could be wetting it','Each shed','Weather'].every(t=>c.html.includes(t))&&/before Thu heat/.test(c.html)&&/Check drinkers/.test(c.html)&&/Humid and not hoed/.test(c.html)&&/written by Claude Opus 5\.5/.test(c.html)&&!/NaN|undefined/.test(c.html),'six cards with the AI lines in place; no NaN');
  ok(c&&c.wa.length===8&&c.wa[0].id===S.s1&&c.wa[0].tone&&Math.abs(c.wa[0].pct+25)<=1&&c.wa[0].pts.length===7&&c.wa.slice(1).every(x=>!x.tone)&&!/id="mr-water"/.test(c.html)&&/data-mr-tab="water"/.test(c.html)&&/id="mr-water"/.test(c.wHtml)&&!/id="mr-farm"/.test(c.wHtml)&&(c.wHtml.match(/class="mr-wt[ "]/g)||[]).length===8&&/−2[45]% vs usual/.test(c.wHtml)&&/mr-wg2/.test(c.wHtml),'water card on its own tab: a chart per shed, the changed shed first with −25%, guide line; the Report tab keeps the six cards');
  const hi=run('mr hi',`mrHi('Heat: 40° Thu 17 Dec, under 27° until 6 PM. Sheds 2, 3 and 4 are 3.4–5.1 days behind; mortality 3.85%, 2.90 kg, FCR 1.676. It&#39;s <b>ok</b> 12 birds.')`)||'';
  ok(/<b class="mr-hi hot">40°<\/b>/.test(hi)&&/<b class="mr-hi">27°<\/b>/.test(hi)&&/<b class="mr-hi">Thu 17 Dec<\/b>/.test(hi)&&/<b class="mr-hi">6 PM<\/b>/.test(hi)&&/<b class="mr-hi">Sheds 2, 3 and 4<\/b>/.test(hi)&&/<b class="mr-hi">3\.4–5\.1 days<\/b>/.test(hi)&&/<b class="mr-hi">3\.85%<\/b>/.test(hi)&&/<b class="mr-hi">FCR 1\.676<\/b>/.test(hi)&&/&#39;s <b>ok<\/b>/.test(hi),'AI lines: temps (40°+ in red), dates, times, sheds, days, %, kg and FCR in bold; HTML left alone');
  ok(c&&/data-mr-tab="overview"/.test(c.oHtml)&&/aria-selected="true" class="on" data-mr-tab="overview"/.test(c.oHtml)&&/>Yesterday</.test(c.oHtml)&&['Birds on hand','Today so far','Sheds now','Today and this week','Every shed right now','Crew and jobs','Weather'].every(t=>c.oHtml.includes(t))&&/>29 <small>dead \+ culls/.test(c.oHtml)&&new RegExp('Shed '+S.s2+' humid 90%').test(c.oHtml)&&/Thinning S5 · 8,000/.test(c.oHtml)&&/40° Heat/.test(c.oHtml)&&/Feed off 7 am/.test(c.oHtml)&&/overdue/.test(c.oHtml)&&/Heat coming\./.test(c.oHtml)&&(c.oHtml.match(/class="mo-sn"/g)||[]).length===8&&!/id="mr-farm"/.test(c.oHtml)&&!/NaN|undefined/.test(c.oHtml),'Overview tab first: now tiles (SKOV dead + culls today, humid shed), this week (thinning, heat, feed off), every shed, crew; no NaN');
  const mh=run('mr hoed',`(()=>{const keep=globalThis.TaskStore,k=farmData.sheds[0].id,tk=iso(dateOnly(new Date()));globalThis.TaskStore={get:()=>({loaded:true,data:{maintenance:[],tasks:[{name:'Hoe Shed '+k,status:'done',date:tk}]}})};const h=mrHoed(k);globalThis.TaskStore=keep;return h.includes(tk);})()`);
  ok(mh===true,'morning report: last hoed reads Routine');
  ok(c&&/Old overview\./.test(c.old)&&/Old note\./.test(c.old)&&/Old wx\./.test(c.old)&&/SUDDEN CHANGES/.test(c.ctxt)&&/LITTER RISK/.test(c.ctxt),'an older answer still fills the cards; Claude gets the changes and litter lists');
}

console.log('47. Daily shed card button + D key (2026-12-13)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','scbtn.js'),'utf8'),ctx,{filename:'scbtn.js'});passed++;}catch(e){failed++;console.log('  ✗ scbtn.js:',e.message);}
  const b=run('scbtn',`(()=>{const keepFarm=syncFarmName;syncFarmName='demo-test-farm';const sh=farmData.sheds,keep=sh.map(s=>({p:s.placementDate,c:s.cleanoutDate,cl:s.closed}));const keepL=sc.list,keepT=activeTab,keepS=sc.shed,keepD=sc.date;
    const today=dateOnly(new Date());sh.forEach(s=>{s.placementDate=addDays(today,-30);s.cleanoutDate=addDays(today,15);s.closed=false;});
    const k=scToday(),on=scShedsOn(k);sc.list=null;const s0=scbState();
    sc.list={cards:{[scId(k,on[0].shed)]:{date:k,shed:on[0].shed,values:{},at:Date.now()}},marks:{}};const s1=scbState();
    sc.list.cards={};on.forEach(i=>{sc.list.cards[scId(k,i.shed)]={date:k,shed:i.shed,values:{},at:Date.now()};});const s2=scbState();
    sc.list.marks={[scId(k,on[0].shed)]:{pmts:1,ileader:1},[scId(k,on[1].shed)]:{pmts:1,pmtsHow:'hand',pmtsDiff:'dead 5 (card 7)'}};const s3=scbState();on.forEach(i=>{sc.list.marks[scId(k,i.shed)]={pmts:1,ileader:1};});const s4=scbState();
    sc.list={cards:{[scId(k,on[0].shed)]:{date:k,shed:on[0].shed,values:{},at:Date.now()}},marks:{}};
    let opened=null;try{sc.date=null;scbOpen();opened={tab:activeTab,shed:sc.shed,date:sc.date};}catch(e){opened={err:e.message};}
    sc.list=keepL;activeTab=keepT;sc.shed=keepS;sc.date=keepD;sh.forEach((s,i)=>{s.placementDate=keep[i].p;s.cleanoutDate=keep[i].c;s.closed=keep[i].cl;});syncFarmName=keepFarm;
    return {n:on.length,s0:s0&&{t:s0.total,d:s0.done},s1:s1&&{t:s1.total,d:s1.done,f:s1.first.shed},s2:s2&&{d:s2.done},s3:s3&&{pm:s3.pm,il:s3.il,df:s3.diff},s4:s4&&{pm:s4.pm,il:s4.il,df:s4.diff},on1:on[1]&&on[1].shed,opened};})()`);
  ok(b&&b.n>1&&b.s0.t===b.n&&b.s0.d===null&&b.s1.d===1&&b.s1.f===b.on1&&b.s2.d===b.n,'button count: today\'s sheds, done = applied cards, first not done picked');
  ok(b&&b.s3.pm===2&&b.s3.il===1&&b.s3.df===1&&b.s4.pm===b.n&&b.s4.il===b.n&&b.s4.df===0,'briefing: counts cards in PMTS and iLeader, and ones that differ (2026-12-16)');
  ok(b&&b.opened&&b.opened.tab==='shedcard'&&b.opened.shed===b.on1&&b.opened.date===new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10),'button / D opens today\'s card at the first shed not done');
}

console.log('48. Home hero v2: farm briefing (2026-12-13)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','hero2.js'),'utf8'),ctx,{filename:'hero2.js'});passed++;}catch(e){failed++;console.log('  ✗ hero2.js:',e.message);}
  const h=run('hero2',`(()=>{const sh=farmData.sheds,keep=sh.map(s=>({p:s.placementDate,c:s.cleanoutDate}));const today=dateOnly(new Date());
    sh.forEach((s,i)=>{s.placementDate=addDays(today,-45);s.cleanoutDate=addDays(today,8+i);});
    const head=hbHeadline({main:{farm:"Morning Von. It's a good ranging day: under 27° and dry until 6 PM, so pop doors can open. The bigger worry this week is heat: 40° Thu 17 Dec, 39° Fri and 41° Sat. The urgent cool pad repair has been open 57 days."}},{say:''});
    const html=plumoHeroWrap('<div class="mgr-head">old</div>');
    sh.forEach((s,i)=>{s.placementDate=keep[i].p;s.cleanoutDate=keep[i].c;});
    return {head,html};})()`);
  ok(h&&/^It's a good ranging day/.test(h.head)&&/41° Sat\.$/.test(h.head)&&!/57 days/.test(h.head),'headline: greeting dropped, two sentences');
  ok(h&&/class="hb-hero"/.test(h.html)&&/hb-rn">45</.test(h.html)&&/First out in 8 days/.test(h.html)&&/data-ph-report/.test(h.html)&&/data-bev-open/.test(h.html)&&/data-batch-info/.test(h.html)&&!/mgr-head|phs/.test(h.html)&&!/NaN|undefined/.test(h.html),'hero: batch ring (day 45), first clean-out countdown, report + Batch Performance buttons; no farm scene; no NaN');
}

console.log('49. iLeader Master Batch Record: received loads and kill-sheet pickups (2026-12-17)');
{
  const c=run('mbr',`(()=>{const keepL=farmLoads,keepS=JSON.parse(JSON.stringify(siloData)),sh=farmData.sheds,keepP=sh.map(s=>({p:s.placementDate,k:s.pickups}));
    const today=dateOnly(new Date()),d=n=>addDays(today,-n);let sun=today;while(sun.getDay()!==0)sun=addDays(sun,-1);const sunK=iso(sun);
    sh.forEach(s=>{s.placementDate=addDays(today,-40);s.pickups=[];});
    farmLoads=[{id:'a',date:addDays(sun,-1),feedType:'finisher',docket:'190800002',actualKg:58540,received:true,splitKg:{1:30000,2:30000},siloFor:{1:[2,1],2:3}},
      {id:'b',date:d(2),feedType:'grower',docket:'',actualKg:null,received:false,splitKg:{3:60000},siloFor:{3:1}},
      {id:'c',date:d(1),feedType:'withdrawal',docket:'190800003',actualKg:60100,received:true,splitKg:{4:60000},siloFor:{4:2}}];
    sh[4].pickups=[{date:d(2),birds:7380,totalWeightKg:14600},{date:d(1),birds:8000,totalWeightKg:19600,weightEstimated:true},{date:addDays(today,3),birds:8000,totalWeightKg:20000}];
    siloData[1].readings=[{date:sunK,silo1Rings:5,silo2Rings:null,silo3Rings:0}];
    const items=mbItems(),f=items.filter(x=>x.type==='Delivery'),st=items.filter(x=>x.type==='Week End Stock'),pk=items.filter(x=>x.k==='pick');
    mb.seen=null;mb.upd={};const send0=mbToSend().length;
    mb.seen={batch:'',at:Date.now(),feed:[{k:1,type:'Delivery',docket:'190800002',sheds:[1,2,3,4],silos:[1,2],date:f[0].date,ft:'FINISHER',kg:58540}],pick:[]};
    const send1=mbToSend(),d1=mbDiff(f[0],mb.seen.feed[0]);
    sc.run.office={pmts:{seen:Date.now(),state:'ready'}};const html=mbHtml(null);
    mb.upd={[f[0].id]:1};const send2=mbToSend();
    mbSetSilos('a','1, 6');const s6=JSON.stringify(farmLoads[0].siloFor);mbSetSilos('a','9');const s9=JSON.stringify(farmLoads[0].siloFor);
    const row=mbRunRow({mb:[f[0].id,pk[0].id],res:{mbr:{[f[0].id]:{ok:true}}},state:'running',phase:'mbr'});
    farmLoads=keepL;siloData=keepS;sh.forEach((s,i)=>{s.placementDate=keepP[i].p;s.pickups=keepP[i].k;});mb.seen=null;mb.upd={};sc.run.office=null;
    return {f,st,pk,send0,send1,d1,html,send2,s6,s9,row,sunK};})()`);
  ok(c&&c.f.length===2&&c.f[0].docket==='190800002'&&c.f[0].sheds.join()==='1,2,3,4'&&c.f[0].silos.join()==='1,2,6'&&c.f[0].ft==='FINISHER'&&c.f[0].kg===58540,'a received load: one record, its sheds and silos (farm-wide numbers), the docket weight');
  ok(c&&!c.f.some(x=>x.ft==='GROWER'),'a load not received is never sent');
  ok(c&&c.st.length===0&&!/Week end stock/.test(c.html),'no week end stock is put in iLeader (the user: no need), even with a Sunday reading');
  ok(c&&c.pk.length===1&&c.pk[0].birds===7380&&c.pk[0].kg===14600&&c.pk[0].age===38,'pickups: only the kill sheet weight (no estimate, nothing ahead), with the age');
  ok(c&&c.send0===c.f.length+c.st.length+c.pk.length,'not checked yet: Send takes them all (the script skips what iLeader has)');
  ok(c&&c.send1.length===c.send0&&c.d1.length===1&&c.d1[0][0]==='Silos','a docket in iLeader that differs is sent to be changed to match ProdWise; its differences are listed');
  ok(c&&/Differs from iLeader/.test(c.html)&&/Send changes iLeader to match ProdWise/.test(c.html)&&!/data-mb-upd=/.test(c.html)&&/data-mb-silos="c"/.test(c.html)&&!/undefined|NaN/.test(c.html),'the lists: silos to fix before Send; a record that differs is changed on Send (no button)');
  ok(c&&c.send2.length===c.send1.length,'an update asked for earlier is still in the next Send');
  ok(c&&c.s6==='{"1":1,"2":3}'&&c.s9==='{"1":1,"2":3}','fixing the silos changes the load; a silo outside its sheds is refused');
  ok(c&&/Batch record/.test(c.row)&&/✓/.test(c.row),'the run shows a batch record row');
  const f2=run('mbr fold',`(()=>{const keepL=farmLoads;farmLoads=[{id:'a',date:addDays(dateOnly(new Date()),-3),feedType:'finisher',docket:'190800009',actualKg:58000,received:true,splitKg:{1:58000},siloFor:{1:1}}];
    const all=mbItems(),it=all.find(x=>x.k==='feed');mb.seen={batch:'',at:Date.now(),feed:[{k:1,type:'Delivery',docket:it.docket,sheds:it.sheds,silos:it.silos,date:it.date,ft:it.ft,kg:it.kg}],pick:all.filter(x=>x.k==='pick').map((x,i)=>({k:i+1,shed:x.shed,date:x.date,birds:x.birds,kg:x.kg,age:x.age}))};mb.upd={};mb.open=null;
    const folded=mbHtml(null);mb.open=true;const opened=mbHtml(null);mb.open=null;mb.seen.feed=[];const todo=mbHtml(null);
    const live=mbHtml({state:'running',phase:'mbr',mb:[it.id],res:{mbr:{}}});
    farmLoads=keepL;mb.seen=null;mb.open=null;return {folded,opened,todo,live};})()`);
  ok(f2&&/mb-min/.test(f2.folded)&&/up to date/.test(f2.folded)&&!/Feed loads/.test(f2.folded)&&/data-mb-toggle/.test(f2.folded),'all in iLeader: the lists fold to one line (Show opens them)');
  ok(f2&&/Feed loads/.test(f2.opened)&&/Hide/.test(f2.opened),'Show opens the lists, with Hide');
  ok(f2&&/Feed loads/.test(f2.todo)&&!/mb-min/.test(f2.todo)&&/Feed loads/.test(f2.live),'something to send, or a run saving them: the lists open by themselves');
// The plant moves a clean-out after the final pickup was booked (2026-12-22, Shed 2)
{if(!run('has set up sheds',"typeof ssState==='function'"))try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','shedsetup.js'),'utf8'),ctx,{filename:'shedsetup.js'});}catch(e){failed++;console.log('  ✗ shedsetup.js:',e.message);}
  const mv=run('move clean-out with a final pickup',`(()=>{const s=farmData.sheds[1],keep={c:s.cleanoutDate,a:s.cleanoutAuto,p:s.pickups,pp:s.predictedPickups,cl:s.closed},toast=showToast,said=[];
    showToast=t=>said.push(t);const d=n=>addDays(dateOnly(new Date()),n),K=n=>iso(d(n)),r={};
    try{s.closed=null;s.predictedPickups=[];
      const book=est=>{s.pickups=[{date:d(1),birds:9000,totalWeightKg:20000},{date:d(3),birds:30000,totalWeightKg:90000,isFinal:true,weightEstimated:est}];s.cleanoutDate=d(3);};
      book(true);updateShedField(1,'cleanoutDate',K(6));r.later=iso(s.cleanoutDate)===K(6)&&iso(finalPickupOf(s).date)===K(6)&&finalPickupOf(s).birds===30000&&s.pickups.length===2;
      updateShedField(1,'cleanoutDate',K(2));r.earlier=iso(s.cleanoutDate)===K(2)&&iso(finalPickupOf(s).date)===K(2);
      updateShedField(1,'cleanoutDate',K(1));r.clash=iso(s.cleanoutDate)===K(2)&&/another pickup/.test(said.pop()||'');
      setupDraft.all={'2|cleanoutDate':K(5)};r.draft=ssState(s).co===K(5)&&!/disabled/.test(ssCoCell(s,ssState(s)));suApply('all');r.apply=iso(finalPickupOf(s).date)===K(5);
      book(false);updateShedField(1,'cleanoutDate',K(6));r.ahead=iso(finalPickupOf(s).date)===K(6);
      s.pickups=[{date:d(-1),birds:30000,totalWeightKg:90000,isFinal:true}];s.cleanoutDate=d(-1);updateShedField(1,'cleanoutDate',K(6));r.weighed=iso(s.cleanoutDate)===K(-1)&&/kill sheet weight/.test(said.pop()||'')&&/disabled/.test(ssCoCell(s,ssState(s)));
      book(true);s.closed={date:d(3)};updateShedField(1,'cleanoutDate',K(6));r.closed=iso(s.cleanoutDate)===K(3)&&/closed/.test(said.pop()||'');}
    finally{showToast=toast;delete setupDraft.all;s.cleanoutDate=keep.c;s.cleanoutAuto=keep.a;s.pickups=keep.p;s.predictedPickups=keep.pp;s.closed=keep.cl;}
    return r;})()`);
  ok(mv&&mv.later&&mv.earlier&&mv.ahead,'a new clean-out date moves the booked final pickup with it, later or earlier');
  ok(mv&&mv.draft&&mv.apply,'Set up sheds: the clean-out can be changed with a final pickup booked');
  ok(mv&&mv.clash&&mv.weighed&&mv.closed,'it says why when it cannot move: another pickup, a kill sheet weight, or a closed shed');
  if(mv&&!Object.values(mv).every(Boolean))console.log(mv);}
  // option A of the redesign (2026-12-22)
  const g3=run('mbr rows',`(()=>{const keepL=farmLoads,sh=farmData.sheds,keepP=sh.map(s=>({p:s.placementDate,k:s.pickups})),today=dateOnly(new Date()),d=n=>addDays(today,-n);
    sh.forEach(s=>{s.placementDate=addDays(today,-45);s.pickups=[];});
    const L=(id,n,docket,g,i,ft)=>({id,date:d(n),feedType:ft||'finisher',docket,actualKg:59000+n,received:true,splitKg:{[g]:59000},siloFor:{[g]:i}});
    farmLoads=[L('a',0,'1900864711',3,[1,2],'withdrawal'),L('b',1,'190864275',4,1),L('c',4,'190861010',2,1),L('e',6,'190861008',3,1),L('f',8,'190860001',1,1),L('g',9,'190860002',1,2)];
    sh[0].pickups=[{date:d(1),birds:20790,totalWeightKg:81630,isFinal:true}];
    [4,5,6].forEach(i=>{sh[i].pickups=[{date:d(5),birds:5000+i,totalWeightKg:13000+i*100}];});
    const all=mbItems(),feed=all.filter(x=>x.k==='feed'),pick=all.filter(x=>x.k==='pick'),late=pick.find(x=>x.shed===1);
    mb.upd={};mb.open=null;mb.all={};mb.grp={};
    mb.seen={batch:'',at:Date.now()-240e3,feed:feed.filter(x=>x.docket!=='1900864711').map((x,i)=>({k:i+1,type:'Delivery',docket:x.docket,sheds:x.sheds,silos:x.silos,date:x.date,ft:x.ft,kg:x.kg})),pick:pick.map((x,i)=>({k:i+1,shed:x.shed,date:x.date,birds:x.birds,kg:x.kg,age:x.age}))};
    const rn={state:'done',phase:'mbr',mb:[late.id],res:{mbr:{[late.id]:{ok:true}}}};
    const html=mbHtml(rn);mb.all={feed:true};mb.grp={[pick.find(x=>x.shed===5).date+'d']:true};const open=mbHtml(rn);
    farmLoads=keepL;sh.forEach((s,i)=>{s.placementDate=keepP[i].p;s.pickups=keepP[i].k;});mb.seen=null;mb.all={};mb.grp={};
    return {html,open,sent:JSON.stringify(all)};})()`);
  ok(g3&&g3.html.indexOf('1900864711')<g3.html.indexOf('190864275')&&(g3.html.match(/mb-row todo/g)||[]).length===1&&(g3.html.match(/data-mb-silos=/g)||[]).length===1,'rows: the load still to send is on top, and only its silos can be typed over');
  ok(g3&&(g3.html.match(/10 digits, the others have 9/g)||[]).length===1,'a docket with another number of digits is flagged, the others are not');
  ok(g3&&/2 earlier loads in iLeader/.test(g3.html)&&!/190860002/.test(g3.html)&&/190860002/.test(g3.open)&&/Show fewer/.test(g3.open),'loads in iLeader fold to the last 3; Show all opens the rest');
  ok(g3&&/Sheds 5, 6 &amp; 7/.test(g3.html)&&/3 records/.test(g3.html)&&!/mb-sub"/.test(g3.html)&&(g3.open.match(/mb-sub"/g)||[]).length===3,'same-day pickups are one line that opens shed by shed');
  ok(g3&&/day 44 · final/.test(g3.html)&&/Saved in the last run/.test(g3.html)&&!/undefined|NaN/.test(g3.html+g3.open),'a final pickup says so; a record from the last run says saved');
  if(process.env.MB_SHOT2&&g3)fs.writeFileSync(process.env.MB_SHOT2,`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="${path.join(ROOT,'prodwise.css')}"><style>body{padding:16px;margin:0}</style></head><body class="${process.env.MB_DARK?'theme-dark':''}" style="background:var(--bg)"><section class="sc-office">${g3.html}</section><br><section class="sc-office">${g3.open}</section></body></html>`);
  // a docket corrected in ProdWise edits its iLeader record (2026-12-22, the user: 'it made a new delivery entry')
  const fx=run('mbr corrected docket',`(()=>{const keepL=farmLoads,sh=farmData.sheds,keepP=sh.map(s=>({p:s.placementDate,k:s.pickups})),off=sc.run.office,today=dateOnly(new Date()),d=n=>addDays(today,-n),r={};
    try{sh.forEach(s=>{s.placementDate=addDays(today,-45);s.pickups=[];});sh[0].pickups=[{date:d(1),birds:20000,totalWeightKg:78000}];
      const L=(id,docket,kg)=>({id,date:d(1),feedType:'finisher',docket,actualKg:kg,received:true,splitKg:{3:59000},siloFor:{3:1}});
      farmLoads=[L('a','190086471',59840),L('b','190864275',60220)];mb.upd={};mb.open=null;
      const it=mbItems(),a=it.find(x=>x.docket==='190086471'),b=it.find(x=>x.docket==='190864275'),p=it.find(x=>x.k==='pick');
      const rec=(k,x,o)=>Object.assign({k,type:'Delivery',docket:x.docket,sheds:x.sheds,silos:x.silos,date:x.date,ft:x.ft,kg:x.kg},o),pr=(k,o)=>Object.assign({k,shed:p.shed,date:p.date,birds:p.birds,kg:p.kg,age:p.age},o);
      sc.run.office={ileader:{ver:'9.5'}};
      mb.seen={at:Date.now(),feed:[rec(1,a,{docket:'1900864711'}),rec(2,b)],pick:[pr(1,{date:iso(d(2)),age:p.age-1})]};
      r.edit=mbFind(a).k===1&&mbDiff(a,mbFind(a)).map(x=>x[0]).join()==='Docket'&&mbState(a,null).t==='To update';r.pick=mbFind(p).k===1&&mbDiff(p,mbFind(p))[0][0]==='Date';r.send=mbToSend().length===2;
      sc.run.office={ileader:{ver:'9.4'}};r.held=mbToSend().length===0&&mbState(a,null).t==='Update the script'&&!/mb-min/.test(mbHtml(null));sc.run.office={ileader:{ver:'9.5'}};
      mb.seen={at:Date.now(),feed:[rec(1,a,{docket:'1900864711'}),rec(2,b),rec(3,a)],pick:[pr(1)]};const h=mbHtml(null);
      r.html=h;r.twice=mbToSend().length===0&&/Twice in iLeader/.test(h)&&/Delete record 1/.test(h)&&!/undefined|NaN/.test(h);
      mb.seen={at:Date.now(),feed:[rec(1,a,{docket:'111111111',kg:58000}),rec(2,b)],pick:[pr(1)]};r.other=mbFind(a)===null;
      mb.seen={at:Date.now(),feed:[rec(1,a,{docket:'111111111'}),rec(2,a,{docket:'222222222'}),rec(3,b)],pick:[pr(1)]};r.two=mbFind(a)===null;
    }finally{farmLoads=keepL;sh.forEach((s,i)=>{s.placementDate=keepP[i].p;s.pickups=keepP[i].k;});mb.seen=null;mb.upd={};sc.run.office=off;}
    return r;})()`);
  ok(fx&&fx.edit&&fx.pick&&fx.send,'a corrected docket or pickup date edits its iLeader record instead of adding one');
  ok(fx&&fx.held,'an office script older than 9.5 never gets a corrected docket: it would add it again');
  ok(fx&&fx.twice,'the same load twice in iLeader: says which record to delete');
  ok(fx&&fx.other&&fx.two,'another weight, or two records that fit: never guessed');
  if(process.env.TW_SHOT&&fx)fs.writeFileSync(process.env.TW_SHOT,`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${path.join(ROOT,'prodwise.css')}"><style>body{padding:16px;margin:0}</style></head><body style="background:var(--bg)"><section class="sc-office">${fx.html}</section></body></html>`);
  // side by side (2026-12-22): the office computer never pushes the shed card down
  const sbs=run('shed card side by side',`(()=>{const tk=scToday(),keep={l:sc.list,ls:sc.listState,d:sc.date,s:sc.shed,c:sc.catch,r:sc.run,f:skovFarm,on:scShedsOn,o:scOfficeHtml,t:scRunTick};
    try{skovFarm=()=>'demo-test-farm';scRunTick=()=>{};scShedsOn=()=>[1,2,3,4,5,6,7,8].map(n=>({shed:n,age:20+n,batch:'t1',entity:''}));
      const mk=n=>scId(tk,n);sc.list={cards:{[mk(1)]:{at:Date.now()},[mk(2)]:{at:Date.now()},[mk(3)]:{at:Date.now()}},marks:{[mk(1)]:{pmts:1,ileader:1},[mk(2)]:{pmts:1},[mk(3)]:{pmts:1,pmtsDiff:'dead 5',ileader:1}},start:tk};sc.listState='ok';sc.date=tk;sc.shed=1;sc.catch=false;
      sc.run={skew:0,office:{pmts:{seen:Date.now(),state:'ready',ver:'9.4'},ileader:{seen:Date.now(),state:'ok'}},run:{at:Date.now(),upd:Date.now(),state:'waiting',note:'Someone is using iLeader at the office. It starts after 2 minutes with no typing or clicking there.',pm:[],il:[],mb:['L1900864711','P20261221_5'],res:{}}};
      return {page:renderShedCardPage()};}
    finally{sc.list=keep.l;sc.listState=keep.ls;sc.date=keep.d;sc.shed=keep.s;sc.catch=keep.c;sc.run=keep.r;skovFarm=keep.f;scShedsOn=keep.on;scRunTick=keep.t;}})()`);
  ok(sbs&&sbs.page.indexOf('class="sc-cardcol"')>0&&sbs.page.indexOf('class="sc-cardcol"')<sbs.page.indexOf('id="scOffice"')&&(sbs.page.match(/class="sc-shed/g)||[]).length===8&&!/undefined|NaN/.test(sbs.page),'the shed card comes first, the office computer in its own column beside it');
  const tg=c=>sbs?(sbs.page.match(new RegExp('sc-tag '+c+'"','g'))||[]).length:-1;
  ok(tg('in')===7&&tg('no')===11&&tg('df')===6&&/Day <strong>21<\/strong>/.test(sbs.page),'each shed: its day, PMTS and iLeader green when filled, red when not, amber when it differs');
  ok(sbs&&/Feed 1900864711/.test(sbs.page)&&/Pickup Shed 5/.test(sbs.page),'the run names each batch record');
  if(process.env.SC_SHOT&&sbs&&g3){const mbx=g3.html,pg=sbs.page.replace(/<div class="mb[^"]*" id="mbLists">[\s\S]*?(?=<\/section>)/,()=>mbx);
    ['','theme-dark'].forEach(th=>fs.writeFileSync(process.env.SC_SHOT+(th?'-dark':'')+'.html',`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="${path.join(ROOT,'prodwise.css')}"><style>body{padding:16px;margin:0}</style></head><body class="${th}" style="background:var(--bg)">${pg}</body></html>`));}
  // MB_SHOT=<file>: write the lists to a page for a screenshot (light, or dark with MB_DARK=1)
  if(process.env.MB_SHOT&&c)fs.writeFileSync(process.env.MB_SHOT,`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${path.join(ROOT,'prodwise.css')}"><style>body{padding:24px;width:980px}</style></head><body class="${process.env.MB_DARK?'theme-dark':''}" style="background:var(--bg)"><section class="sc-office">${c.html}<table class="sc-rt"><tbody>${c.row}</tbody></table></section></body></html>`);
}

console.log('50. Report form (2026-12-23)');
{ try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','reportform.js'),'utf8'),ctx,{filename:'reportform.js'});passed++;}catch(e){failed++;console.log('  ✗ reportform.js:',e.message);}
  const r=run('reportform',`(()=>{const R=PWReport,at=(p,x,y,f)=>R.spotText(R.spotAt(p,x,y,f),'en'),shape=o=>Object.keys(o).sort().map(k=>typeof o[k]==='object'?k+'{'+shape(o[k])+'}':k).join();
    return {spots:[at('feed',202,350),at('water',270,100,true),at('fan',306,289),at('fan',52,289,true),at('fan',212,452),at('pad',50,90),at('pop',300,260),at('range',350,400),at(null,258,455),at(null,100,455,true),at('heat',300,200),at(null,120,120),at('door',190,430)].join('|'),
      langs:R.langs.map(l=>shape(R.words[l])),types:R.TYPES.every(t=>t.name&&(t.rt==='task'||t.rt==='repair')&&R.words.en.ty[t.id]),place:[R.savedPlace({shed:'3'}),R.savedPlace({loc:'silos2'}),R.savedPlace({loc:'allSheds'}),R.savedPlace({loc:'elsewhere'}),R.savedPlace({loc:'gen'})].join('|'),
      map:R.mapHtml({shed:'4',spot:R.spotAt('fan',52,351,true)},{dark:true}),none:R.mapHtml({shed:'',location:'Office'})+R.mapHtml({shed:'3'})};})()`);
  ok(r&&r.spots==='Feeder line 3, rear|Water line 6, front|Tunnel fan TF1|Tunnel fan TF1|Tunnel fan TF6|Left cool pads|Right pop doors, middle|Right range, rear|Control room|Control room|Heater H4|Inside, front left|Rear door','tapping the shed names the right part, mirrored sheds too: '+(r&&r.spots));
  ok(r&&r.langs.length===4&&r.langs.every(x=>x===r.langs[0]),'every language has every word of the form');
  ok(run('perch',`PWReport.TYPES.some(t=>t.id==='perch')&&!PWReport.PART.perch`)===true,'Perch is on the list; its spot is tapped freely until the perches are drawn');
  ok(r&&r.types&&r.place==='|Silos 4 to 6|All sheds|Around the farm|Generator shed','problems and places are saved in English');
  ok(r&&/TF3/.test(r.map)&&/#F0A21A/.test(r.map)&&!/undefined|NaN/.test(r.map)&&r.none==='','the report page draws the spot, and nothing when there is none');
  const crew=fs.readFileSync(path.join(ROOT,'cluckwise','viewer.html'),'utf8'),tasksH=fs.readFileSync(path.join(ROOT,'cluckwise','index.html'),'utf8');
  const rf=fs.readFileSync(path.join(ROOT,'js','reportform.js'),'utf8');ok(/id="rfCam"[^>]*capture=/.test(rf)&&!/id="rfGal"[^>]*capture=/.test(rf)&&/b\('skip'/.test(rf),'first step: camera, photo library or skip');
  ok([crew,tasksH].every(h=>/js\/reportform\.js/.test(h)&&/\[401, 408, 429\]/.test(h)&&!/submitReportBtn|nrSaveBtn/.test(h)),'both apps use the one form, and a signed-out phone keeps its photos');
  { const nav=run('phone bar','mobileNavHtml()'),ih=fs.readFileSync(path.join(ROOT,'index.html'),'utf8'),rj=fs.readFileSync(path.join(ROOT,'js','render.js'),'utf8'),aj=fs.readFileSync(path.join(ROOT,'js','app.js'),'utf8');
    ok(nav&&(nav.match(/class="mob-nav-btn/g)||[]).length===5&&!/Report/.test(nav)&&/id="reportBtnTop"[\s\S]*alerts-bell-wrap/.test(ih)&&/id="moreReport"/.test(rj)&&/#reportBtnTop'\)\)\{openReportForm/.test(aj)&&/moreReport:\(\)=>openReportForm/.test(aj),'Report is in the top bar beside the bell and in More, not in the bottom bar'); }
  ok(['sw.js','cluckwise/sw.js'].every(f=>/js\/reportform\.js/.test(fs.readFileSync(path.join(ROOT,f),'utf8')))&&/reportform/.test(fs.readFileSync(path.join(ROOT,'js','tasksinline.js'),'utf8')),'the form is saved for use with no signal');
}

console.log('51. Maintenance page (2026-12-23, photo cards)');
{ const h=fs.readFileSync(path.join(ROOT,'cluckwise','index.html'),'utf8'),r=run('farm map',`['Silos 4 to 6','Office','Water tanks','Generator shed','Gas tanks'].map(l=>PWReport.farmHtml({location:l})).concat(PWReport.farmHtml({shed:'8'}),PWReport.farmHtml({shed:'9'}),PWReport.farmHtml({location:'Around the farm'}))`);
  ok(r&&r.slice(0,6).every(m=>/^<svg class="rf-map" role="img"/.test(m)&&/#F0A21A/.test(m)&&!/NaN|undefined|tabindex|data-rf/.test(m))&&r[6]===''&&r[7]==='','a report with no spot shows its place on the farm; an unknown place shows none');
  ok(/id="mtList"/.test(h)&&!/mtBoard|renderMtBoard|reportsFilterRow/.test(h),'one list; the old board and its hidden list are gone');
  ok(/class="m6-card/.test(h)&&/data-mt-map/.test(h)&&/id="mtPlace"/.test(h)&&!/m5-/.test(h),'photo cards with the small map and the places button; the old rows are gone');
  { const m=h.match(/function rpMerge\(srv, mine, sending\)\{[\s\S]*?\n  \}/),f=m&&vm.runInNewContext('('+m[0]+')'),n=(id,x,t,del)=>Object.assign({id,x,t,k:'note'},del?{del:1}:{});
    const mine={status:'Open',updatedAt:'2026-12-23T01:00',log:[n('a','mine','1')]},crew={status:'Resolved',updatedAt:'2026-12-23T02:00',log:[n('b','theirs','2')]},g=f&&f(crew,mine,true),same=f&&f({updatedAt:'5',v:'srv'},{updatedAt:'5',v:'mine'},true),pull=f&&f({updatedAt:'5',v:'srv'},{updatedAt:'5',v:'mine'}),gone=f&&f({updatedAt:'6',log:[n('a','mine','1')]},{updatedAt:'5',log:[n('a','','1',1)]});
    ok(g&&g.status==='Resolved'&&g.log.map(x=>x.id).join()==='a,b'&&same.v==='mine'&&pull.v==='srv'&&gone.log.length===1&&gone.log[0].del===1,'two devices change one report: the later change wins, both notes stay, a removed note stays removed'); }
  ok(/const MT_COLS = \[3, 4, 5\]/.test(h)&&/id="mtCols"/.test(h)&&/cw-mt-cols/.test(h)&&/repeat\(auto-fill, minmax\(max\(232px/.test(h),'3, 4 or 5 columns of cards, fewer on a narrow screen');
  ok(/reportsSearchQuery = e\.target\.value; currentReportId = null; renderReportsView\(\)/.test(h),'typing in the search box searches the list you see');
  ok(/html\.cw-onerail body\.rail-page \.reports-modal\.mt-page/.test(h),'on a computer the page starts right beside the menu');
}

console.log('54. Shed prep cards move to the next day (2026-12-23)');
{ const W={},box=vm.createContext({window:W,console,fetch:()=>{throw new Error('no network')}});['prepcarry','farmsync'].forEach(f=>vm.runInContext(fs.readFileSync(path.join(ROOT,'js',f+'.js'),'utf8'),box));const P=W.PrepCarry;

const chk=(m,c,x)=>ok(c,m+(c?'':' '+JSON.stringify(x)));const J=x=>JSON.parse(JSON.stringify(x));
const at=(d,h)=>new Date(`2026-12-${d}T${h||'10'}:00:00`).toISOString(),D=d=>'2026-12-'+d;
const mk=(date,done,x)=>Object.assign({id:'c1',name:'Shed 3 – Preparation',icon:'b',date,status:'open',createdAt:1,order:0,assignees:['Ana'],prep:{cid:'p1',uid:'u0',uids:[],shed:'3',bundle:true},subs:Array.from({length:10},(_,i)=>Object.assign({id:'s'+i,t:'Job '+i,prepUid:'u'+i},done[i]?{done:true,doneBy:i%2?'Ben':'Ana',doneAt:done[i]}:{}))},x);
const show=l=>l.map(t=>`${t.date.slice(8)}${t.status[0]}${t.subs.length}`).sort().join(' ');
const stable=(m,l,d)=>{const a=J(l),r=P.run(J(l),d,null);chk(m+': running again changes nothing',!r.changed&&JSON.stringify(r.tasks)===JSON.stringify(a),r.changed);};
let d6={0:at(21),1:at(21),2:at(21),3:at(21),4:at(21),5:at(21)};
let r=P.run([mk(D(21),d6)],D(22),null),l=r.tasks;chk('6 stay on Monday, 4 move',show(l)==='21d6 22o4',show(l));chk('name, who, late label',l[1].name==='Shed 3 prep, 6 jobs done'&&l[1].doneBy==='Ana, Ben'&&P.late(l[0]).days===1&&P.late(l[0]).plan===D(21)&&P.earlier(l,l[0])===6,[l[1],P.late(l[0])]);stable('Tuesday',l,D(22));
[6,7,8].forEach(i=>Object.assign(l[0].subs.find(x=>x.id==='s'+i),{done:true,doneAt:at(22),doneBy:'Ben'}));l=P.run(l,D(23),null).tasks;chk('3 stay on Tuesday, 1 moves',show(l)==='21d6 22d3 23o1',show(l));chk('2 days late',P.late(l.find(t=>t.id==='c1')).days===2&&P.earlier(l,l.find(t=>t.id==='c1'))===9);
{const a=J(l),x=a.find(t=>t.id.endsWith('21')).subs[2];x.done=false;const b=P.run(a,D(23),null).tasks;chk('untick on Monday goes back on today',show(b)==='21d5 22d3 23o2',show(b));stable('untick',b,D(23));}
{const a=J(l),c=a.find(t=>t.id==='c1');Object.assign(c.subs[0],{done:true,doneAt:at(22,17),doneBy:'Ana'});c.status='done';c.doneAt=at(22,17);const b=P.run(a,D(23),null).tasks;chk('last job done Tuesday with no signal: Tuesday, one card',show(b)==='21d6 22d4',show(b));stable('late last',b,D(23));}
{const a=J(l),c=a.find(t=>t.id==='c1');c.subs[0].done=true;c.subs[0].doneAt=at(23);chk('all ticked, still being saved: left alone',!P.run(a,D(23),null).changed);c.status='done';chk('finished today stays today',!P.run(a,D(23),null).changed&&show(a)==='21d6 22d3 23d1');}
r=P.run([mk(D(21),{})],D(22),null);chk('nothing ticked: whole card moves, nothing left',show(r.tasks)==='22o10',show(r.tasks));
r=P.run([mk(D(26),{0:at(21)})],D(22),null);chk('a card for a later day stays',!r.changed);r=P.run([mk(null,{})],D(22),null);chk('Backlog stays',!r.changed);
{const a=[mk(D(24),{},{prep:{cid:'p1',uid:'u',uids:[],shed:'3',bundle:true,plan:D(20),at:D(22)}})];const b=P.run(a,D(25),null).tasks[0];chk('moved by hand: new plan day',b.prep.plan===D(24)&&P.late(b).days===1,b.prep);}
{const a=mk(D(19),Object.fromEntries([...Array(10)].map((_,i)=>[i,at(i<5?17:18)])),{status:'done'});chk('old finished cards are left alone',!P.run([a],D(23),null).changed);const c=mk(D(21),Object.fromEntries([...Array(10)].map((_,i)=>[i,at(i<6?21:22)])),{status:'done'});const b=P.run([c],D(22),null).tasks;chk('finished this morning before ProdWise was opened',show(b)==='21d6 22d4',show(b));}
const CL=(x)=>[Object.assign({id:'p1',shed:'3',createdAt:5,nextPlacement:D(28)},x)];chk('an archived or older checklist does not follow',!P.run([mk(D(21),{})],D(22),CL({archived:true})).changed&&!P.run([mk(D(21),{})],D(22),CL().concat({id:'p2',shed:'3',createdAt:9})).changed&&P.run([mk(D(21),{})],D(22),CL()).changed);
{const day=['31'];const a=mk('2026-12-31',{0:at(31)});const b=P.run([a],'2027-01-01',null).tasks;chk('over New Year',b.some(t=>t.date==='2027-01-01'&&t.subs.length===9),b.map(t=>t.date));}
// two devices, through the real merge
const FS=W.FarmSync,OPT={key:p=>p==='tasks'?(x=>x.id):null,order:'ours',removeWins:true},mg=(b,o,t)=>{const m=FS.clone(FS.merge3({tasks:b},{tasks:o},{tasks:t},OPT));P.keepPicked(b,o,t,m.tasks);return m.tasks;};
{const base=[mk(D(21),d6)],A=P.run(J(base),D(22),null).tasks,B=P.run(J(base),D(22),null).tasks;chk('both devices move it: one card, one day',show(mg(base,A,B))==='21d6 22o4',show(mg(base,A,B)));
const F=J(base);F[0].date=D(25);chk('a day the manager picked wins (this device moved it)',mg(base,A,F).find(t=>t.id==='c1').date===D(25));chk('and the other way round',mg(base,F,A).find(t=>t.id==='c1').date===D(25));
const T=J(base);Object.assign(T[0].subs[7],{done:true,doneAt:at(21,16),doneBy:'Ben'});const m=P.run(mg(base,A,T),D(22),null).tasks;chk('a late Monday tick from another phone goes to Monday',show(m)==='21d7 22o3',show(m));}

  const h=fs.readFileSync(path.join(ROOT,'cluckwise','index.html'),'utf8'),v=fs.readFileSync(path.join(ROOT,'cluckwise','viewer.html'),'utf8');
  ok([fs.readFileSync(path.join(ROOT,'index.html'),'utf8'),h,v,fs.readFileSync(path.join(ROOT,'sw.js'),'utf8'),fs.readFileSync(path.join(ROOT,'cluckwise','sw.js'),'utf8')].every(x=>/js\/prepcarry\.js/.test(x)),'both apps load it, also with no signal');
  { vm.runInContext(fs.readFileSync(path.join(ROOT,'js','prepcard.js'),'utf8'),box);const C=W.PrepCard,card=mk(D(23),{0:at(23)}),cl={sections:[{id:'s',t:'Cleaning',items:[{id:'u0',t:'Wash'},{id:'u1',t:'Lime'}]},{id:'x',t:'Pans',items:[{id:'u2',t:'Wash'}]}]};
    const rec=Object.assign(mk(D(21),d6),{id:'c1-d21',status:'done'});rec.prep=Object.assign({},rec.prep,{log:true,of:'c1'});rec.subs=rec.subs.slice(0,6);const n=C.count([card,rec],card);chk('prep card counts the earlier days',n.done===7&&n.total===16&&n.left===9,n);
    chk('a job for after the chicks is known, and comes last',C.isAfter(cl,{prepUid:'u1'},['cleaning|lime'])&&!C.isAfter(cl,{prepUid:'u0'},['cleaning|lime'])&&!C.isAfter(null,{prepUid:'u1'},['cleaning|lime'])&&C.onCard({subs:[{id:'a'},{id:'b'},{id:'c',done:true}]},x=>x.id==='a').map(x=>x.id).join('')==='ba');
    const sb=[{t:'Wash',sec:'Cleaning'},{t:'Wash',sec:'Pans'},{t:'Lime',sec:'Cleaning'}];chk('same name twice: the section is shown',C.twin({subs:sb},sb[0])==='Cleaning'&&C.twin({subs:sb},sb[2])==='');chk('names are escaped',!/<img/.test(C.row({t:'<img>'},{attr:'x',mh:1,fs:1,bs:1})+C.band({no:'<img>',title:'<img>',sub:'<img>'})+C.day('<img>',[{t:'<img>',doneBy:'<img>'}])));
    ok([fs.readFileSync(path.join(ROOT,'index.html'),'utf8'),h,v,fs.readFileSync(path.join(ROOT,'sw.js'),'utf8'),fs.readFileSync(path.join(ROOT,'cluckwise','sw.js'),'utf8')].every(x=>/js\/prepcard\.js/.test(x))&&/CW_SHARED_CSS=.*'pkCss'/.test(fs.readFileSync(path.join(ROOT,'js','tasksinline.js'),'utf8')),'the prep card look is loaded by both apps and reaches Tasks');
    const wd=[...v.matchAll(/TRANSLATIONS\.(\w+), (\{"pkPrep.*?\})\);/g)].map(m=>Object.keys(JSON.parse(m[2])).join());ok(wd.length===4&&new Set(wd).size===1,'prep card words in all four languages'); }
  ok(/prepCardDay\(c, addDaysStr/.test(h)&&/t\.prep\.co = t\.date/.test(h)&&!/prepTaskRepeat/.test(h),'a checklist started by hand puts its card on the clean-out day');
}

console.log('53. Silo forecast page (2026-12-23)');
{ try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','siloforecast.js'),'utf8'),ctx,{filename:'siloforecast.js'});passed++;}catch(e){failed++;console.log('  ✗ siloforecast.js:',e.message);}
  const r=run('silo forecast',`(()=>{const T=dateOnly(new Date()),sh=farmData.sheds,keep=sh.map(s=>({...s})),kl=farmLoads,ks=siloData,kp=predState.siloConfidencePct,kn=predState.nextSilo;
    try{sh.forEach(s=>{s.placementDate=addDays(T,-25);s.initialPopulation=50000;s.closed=false;s.pickups=[];s.predictedPickups=[];s.cleanoutDate=null;});predState.siloConfidencePct=100;predState.nextSilo={};
      siloData={};[[2,4,5],[1,5,3],[1,1,null],[3,3,4]].forEach((x,i)=>{siloData[i+1]={readings:[{date:iso(T),silo1Rings:x[0],silo2Rings:x[1],silo3Rings:x[2],time:'am',open:[1],at:Date.now()}],deliveries:[]};});
      farmLoads=[{id:'sf1',date:addDays(T,2),plannedKg:30000,splitKg:{2:30000},siloFor:{2:1},feedType:'grower'}];sfBuild();
      const off=[];for(let d=1;d<=14;d++)[1,2,3,4].forEach(g=>{const f=Math.max(0,computeSiloForecast(g,{start:0,end:14},{realOnly:true}).rows[d].balance),x=sfOn(sf.pairs[g-1],d).total;if(Math.abs(f-x)>60)off.push([d,g,f,x]);});
      const before=JSON.stringify(siloData),now=sfOn(sf.pairs[0],0),two=sfOn(sf.pairs[1],2),low=sfOn(sf.pairs[2],6);siloData[4]={readings:[]};sfBuild();const none=sfOn(sf.pairs[3],3);siloData[4]=JSON.parse(before)[4];
      return {off,now:now.kg.join(),open:now.open.join(),load:two.loads.map(l=>l.silo+':'+l.kg).join(),low:low.text+low.tone,none:none.text,same:before===JSON.stringify(siloData)};}
    finally{sh.forEach((s,i)=>Object.assign(s,keep[i]));farmLoads=kl;siloData=ks;predState.siloConfidencePct=kp;predState.nextSilo=kn;}})()`);
  ok(r&&r.now==='26000,42000,50000'&&r.open==='1','now = the rings as read, with the open silo');
  ok(r&&!r.off.length,'every later day is the same as Feed Balance: '+JSON.stringify(r&&r.off.slice(0,3)));
  ok(r&&r.load==='1:30000'&&r.low==='Emptybad'&&r.none==='No reading'&&r.same,'a load shows on its day, an empty pair is red, a pair with no reading says so, readings untouched');
  const h=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');ok(/id="siloForecastModal"/.test(h)&&['compare','silo'].every(k=>h.includes('data-open-sf="'+k+'"'))&&/siloforecast\.js/.test(h)&&/siloforecast\.js/.test(fs.readFileSync(path.join(ROOT,'sw.js'),'utf8')),'buttons in Silo reading and Feed Balance; saved for use with no signal');
}

console.log('54. Growth curve and its big view (2026-12-24)');
{
  const r=run('growth curve',`(()=>{const T=dateOnly(new Date()),s=farmData.sheds[4],keep={...s},ku=predState.finalUpliftPct;
    try{const P=addDays(T,-44),pk=(d,kg,o)=>({date:addDays(P,d),birds:5000,totalWeightKg:5000*kg,...o});Object.assign(s,{placementDate:P,initialPopulation:53000,closed:false,scaleOverride:.9,inYardSamples:[],predictedPickups:[],cleanoutDate:addDays(P,50),targetCurve:{7:.15,14:.41,21:.93,28:1.54}});predState.finalUpliftPct=5;
      const make=p=>{s.pickups=p;gompertzCache=new Map();return gcModel(s);};
      const fin=pk(50,3.4,{isFinal:true,weightEstimated:true}),a=make([pk(34,1.98),pk(43,2.84),pk(46,3.1,{weightEstimated:true}),fin]),est=estWithUplift(estimatedPickupWeight(s,dateOnly(fin.date)),true),svg=growthChartSvg(s);
      gc.day=50;gc.zoom='all';const big=gcSvg(a,{w:374,h:320,full:true,from:28}),read=gcReadHtml(a),list=gcListHtml(a);
      let step=0;for(let d=30;d<=50;d++)step=Math.max(step,Math.abs(a.own[d]-a.own[d-1]));
      s.closed=true;const c=make([pk(34,1.98),pk(50,3.5,{isFinal:true})]);s.closed=false;s.targetCurve={};const none=make([]),nsvg=growthChartSvg(s);s.placementDate=null;const un=growthChartSvg(s);
      return {last:a.last.kg,est,at43:a.own[43],step,coming:a.coming.length,bad:/NaN|undefined|Infinity/.test(svg+big+read+list+nsvg),exp:/data-gc-open="5"/.test(svg),read:/[+]5%/.test(read),list:(list.match(/<li>/g)||[]).length,yard:/1\.54 kg × 90%/.test(list),done:c.done&&c.last.kg===3.5&&c.end===50&&!c.coming.length,none:none.none&&/No weights yet/.test(nsvg),un};}
    finally{Object.keys(s).forEach(k=>{if(!(k in keep))delete s[k];});Object.assign(s,keep);predState.finalUpliftPct=ku;gompertzCache=new Map();gc.day=null;}})()`);
  ok(r&&Math.abs(r.last-r.est)<0.002&&Math.abs(r.at43-2.84)<1e-6,'ends on the pickup’s own estimate and passes through the latest plant weight '+JSON.stringify(r));
  ok(r&&r.step<0.2&&!r.bad&&r.exp&&r.coming===1,'no step in the line, no broken numbers, Expand button, coming pickup shown');
  ok(r&&r.read&&r.yard&&r.list===8,'big view: the +5% is named, in-yard weights show the correction, every weight is listed');
  ok(r&&r.done&&r.none&&r.un==='','finished shed ends on its plant weight; a shed with no weights says so');
  const h=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');ok(/id="growthCurveModal"/.test(h)&&/growthcurve\.js/.test(h)&&/growthcurve\.js/.test(fs.readFileSync(path.join(ROOT,'sw.js'),'utf8')),'in the page and saved for use with no signal');
}

console.log('55. Batch Performance › Compare: three batches by bird age (2026-12-24)');
{
  for(const f of ['skov','bev','batchcompare'])if(run('has '+f,`typeof ${f==='skov'?'skovGuideMl':f==='bev'?'bevHtml':'bcHtml'}`)==='undefined')vm.runInContext(fs.readFileSync(path.join(ROOT,'js',f+'.js'),'utf8'),ctx,{filename:f+'.js'});
  const r=run('compare',`(()=>{const T=dateOnly(new Date()),k=[farmData,siloData,farmLoads,predState];
    // one made-up batch: placed ago days ago, out at day 50; the 2 older ones finished
    const mk=(key,ago,grow,rd)=>{const P=addDays(T,-ago),fin=ago>50,pk=(d,b,kg,f)=>({date:addDays(P,d),birds:b,totalWeightKg:b*kg*grow,isFinal:!!f}),d=n=>iso(addDays(P,n));
      return {batchNumber:key,farmData:{batchNumber:key,biasFactor:.9,sheds:Array.from({length:8},(_,i)=>({id:i+1,placementDate:P,initialPopulation:50000,mortality:2000,mortalityUpdatedAt:addDays(P,Math.min(ago,50)),cleanoutDate:addDays(P,50),closed:fin?{date:d(50)}:null,targetCurve:{7:.17*grow,14:.45*grow,21:.95*grow,28:1.5*grow},inYardSamples:[],predictedPickups:[],pickups:fin?[pk(34,15000,1.95),pk(50,33000,3.4,true)]:ago>=34?[pk(34,15000,1.95)]:[]}))},
        siloData:{1:{},2:{},3:{},4:{}},predictions:{carryoverFarmKg:40000},farmLoads:[]};};
    const feed=(p,ago)=>{const P=addDays(T,-ago);[1,2,3,4].forEach(g=>{p.siloData[g]={readings:[]};});for(let d=0;d<Math.min(ago,50);d+=5){p.farmLoads.push({id:p.batchNumber+d,date:iso(addDays(P,d)),feedType:'grower',plannedKg:160000,actualKg:160000,splitKg:{1:40000,2:40000,3:40000,4:40000}});if(d>=10)[1,2,3,4].forEach(g=>p.siloData[g].readings.push({date:iso(addDays(P,d+1)),silo1Rings:2,silo2Rings:2,silo3Rings:null,time:'pm'}));}return p;};
    const cur=feed(mk('C3',40,1.02),40),b2=feed(mk('C2',105,1),105),b1=mk('C1',165,.98);
    const base=(p,n)=>bcWith(p,()=>bcBase(n));
    const before=JSON.stringify([farmData,siloData,farmLoads,predState]);
    try{predState.farmHistory=(predState.farmHistory||[]).concat([{id:'c1',batch:'C1',placed:400000,picked:384000,liveWeightKg:1100000,feedKg:1870000,avgAge:45,savedAt:1,endDate:iso(addDays(T,-115))}]);
      const kept=JSON.stringify(predState.farmHistory);bc.past=[{key:'C2',base:base(b2,'C2')},{key:'C1',base:base(b1,'C1')}];bc.now=base(cur,'C3');bc.off={};bc.g='farm';bc.err='';
      const put=k[0]===farmData&&k[2]===farmLoads&&k[3]===predState&&kept===JSON.stringify(predState.farmHistory);
      // SKOV: 5 dead a day (kept once: it doesn't change), 1 culled, water by the Guide, one heater 10 h a day, 15° at night
      const dead={},cul={},w={},f=addDays(T,-170);for(let i=1;i<=8;i++){dead[i]={};cul[i]={};w[i]={};bc.heat[i]={heaters:{1:{}},minOut:{}};}
      for(let n=0;n<170;n++){const K=iso(addDays(f,n));for(let i=1;i<=8;i++){if(n%3===0||n===169){dead[i][K]=5;cul[i][K]=1;}w[i][K]=9000;bc.heat[i].heaters[1][K]=n*10;bc.heat[i].minOut[K]=15;}}
      bc.water={sheds:w,dead,culled:cul};bc.ask='';
      const M=bcModel(),[a,b,c]=M.L;bc.d=M.best;const html=bcHtml()+BC_M.map(m=>bcCardHtml(M,m,330)).join('');
      const eat=(b2.farmLoads.filter(l=>l.date<=iso(addDays(T,-105+36))).reduce((n,l)=>n+l.actualKg,0)+40000-4*readingTotalKg(b2.siloData[1].readings[0]))/400000;
      bc.off={C1:true};const two=(bcCardHtml(bcModel(),BC_M[0],330).match(/class="bc-l /g)||[]).length;bc.off={};
      bc.g='2';const pair=bcModel();bc.d=60;const past=bcSay(pair);bc.g='farm';
      bc.water=null;bc.heat={};bc.waterErr='Not connected';const none=bcCardHtml(bcModel(),BC_M[5],330);
      return {put,keys:M.L.map(x=>x.key).join(),ends:M.L.map(x=>x.s.end).join(),best:M.best,lines:(bcCardHtml(M,BC_M[0],330).match(/class="bc-l /g)||[]).length,two,kg:[a,b,c].map(x=>x.s.kg[20]),fcr:a.s.fcr[36],fcr20:a.s.fcr[20],fin:c.s.fin.fcr,cf:a.s.cfcr[36],
        feed:b.s.feed[36],eat,mort:a.s.mort[9],heat:a.s.heat[5],night:a.s.night[5],water:a.s.water[5],bad:/NaN|undefined|Infinity|null/.test(html),ring:/bc-fin b2/.test(bcCardHtml(M,BC_M[1],330)),none:/Not connected/.test(none)&&!/<svg class="gc-svg/.test(none),pairFin:pair.L[2].s.fin.fcr===undefined,past};}
    finally{[farmData,siloData,farmLoads,predState]=k;const o=JSON.parse(before)[3];predState.farmHistory=o.farmHistory;Object.assign(bc,{past:[],now:null,water:null,heat:{},waterErr:'',g:'farm',d:null,off:{}});gompertzCache=new Map();autoPlanCache=new Map();}})()`);
  ok(r&&r.put&&r.keys==='C3,C2,C1'&&r.ends==='40,50,50','three batches, newest first; the open batch’s records are put back '+JSON.stringify(r));
  ok(r&&r.lines===3&&r.two===2&&!r.bad,'three lines on a graph, a batch can be hidden, no broken numbers');
  ok(r&&r.kg[0]>r.kg[1]&&r.kg[1]>r.kg[2],'heavier batch is on top at the same bird age');
  ok(r&&r.fcr>.8&&r.fcr<3&&r.fcr20===null&&r.cf!=null&&Math.abs(r.feed-r.eat)<.2,'FCR from day 21, feed follows the dockets and readings '+JSON.stringify(r));
  ok(r&&Math.abs(r.fin-1.7)<1e-9&&r.ring&&r.pairFin,'a batch with no silo readings shows its final result as a ring, whole farm only');
  ok(r&&r.mort>.09&&r.mort<=.12&&r.heat===10&&r.night===15&&r.water>150&&r.none,'SKOV figures by bird age (a figure kept once carries on); a SKOV problem is said on the graph '+JSON.stringify(r));
  ok(r&&/not there yet/.test(r.past),'a day this batch has not reached says so');
  const h=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');ok(/batchcompare\.js/.test(h)&&/batchcompare\.js/.test(fs.readFileSync(path.join(ROOT,'sw.js'),'utf8')),'in the page and saved for use with no signal');
}

console.log('56. A pickup is caught the evening before its kill-sheet date (2026-12-24)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','ask.js'),'utf8'),ctx,{filename:'ask.js'});passed++;}catch(e){failed++;console.log('  ✗ ask.js:',e.message);}
  const r=run('pickup night before',`(()=>{const T=mgrToday(),keep=JSON.stringify(farmData),wk=mgrWeekSel;
    try{mgrWeekSel=null;arPlanCache.clear();
      farmData.sheds.forEach((s,i)=>Object.assign(s,{placementDate:addDays(T,-36),initialPopulation:50000,mortality:500,closed:false,predictedPickups:[],pickups:[],cleanoutDate:addDays(T,12)}));
      const S=n=>farmData.sheds.find(s=>s.id===n),P=(d,b,f)=>({date:iso(addDays(T,d)),birds:b,isFinal:!!f,totalWeightKg:b*2.2});
      S(2).pickups=[P(0,9000)];S(3).pickups=[P(1,8000)];S(4).pickups=[P(4,7000)];
      S(5).pickups=[P(0,49000,true)];S(5).cleanoutDate=T;S(6).pickups=[P(1,49000,true)];S(6).cleanoutDate=addDays(T,1);
      const b=mgrBriefData(),d=rsData(),ctx=rsContext(d),R=rsModel({},d),H=hbData();
      const near=arDensity(S(2),T),left=arDensity(S(2),T,true);
      return {today:b.G.today.map(x=>x.tone+'|'+x.html.replace(/<[^>]+>/g,'')),co:b.G.co.map(x=>x.html.replace(/<[^>]+>/g,'')).join('\\n'),
        head:d.sheds.map(s=>s.id+':'+s.head+'|'+s.fact),wk0:d.week[0].ev.map(e=>e.t).join(),wk1:d.week[1].ev.map(e=>e.t).join(),wk4:d.week[4].ev.map(e=>e.t).join(),since:d.since.map(x=>x.html).join(),
        ctx,lines:R.lines.sheds,next:iso(H.batch.next)===iso(addDays(T,1)),hero:hbInner(),ratio:left/near,md:aiReportMd(),home:mgrWeekHtml(),act:mrActive().map(s=>s.id).join()};
    }finally{const k=JSON.parse(keep);Object.keys(farmData).forEach(x=>delete farmData[x]);Object.assign(farmData,k);farmData.sheds.forEach(s=>['placementDate','cleanoutDate','mortalityUpdatedAt'].forEach(f=>{if(s[f])s[f]=new Date(s[f]);}));mgrWeekSel=wk;arPlanCache.clear();gompertzCache=new Map();autoPlanCache=new Map();}})()`);
  const has=(a,re)=>(a||[]).some(x=>re.test(x)),h=n=>r&&r.head.find(x=>x.startsWith(n+':'))||'';
  ok(r&&has(r.today,/^g\|Shed 2 picked up last night · about 9,000 birds/)&&has(r.today,/^a\|Pickup tonight · Shed 3/)&&has(r.today,/^g\|Shed 5 picked up last night · final pickup, shed is empty/)&&!has(r.today,/Shed 4/),'today: last night is done, tomorrow is tonight '+JSON.stringify(r&&r.today));
  ok(r&&/picked up last night$/.test(h(2).split('|')[0])&&/pickup tonight/.test(h(3))&&/next pickup/.test(h(4))&&/Emptied last night/.test(h(5))&&/last birds go tonight/.test(h(6)),'shed lines '+JSON.stringify(r&&r.head));
  ok(r&&/S2 picked up last night/.test(r.wk0)&&/Pickup S3 \(tonight\)/.test(r.wk1)&&/Pickup S4$/.test(r.wk4.split(',')[0])&&/Sheds 2, 5<\/b> picked up last night/.test(r.since)&&/emptied last night/.test(r.co)&&/last birds go tonight/.test(r.co),'week, since yesterday and changeover '+JSON.stringify(r&&[r.wk0,r.wk1,r.wk4,r.since,r.co]));
  ok(r&&/PICKUPS: every pickup is caught the evening BEFORE/.test(r.ctx)&&!/pickup today(?!,)/i.test(r.ctx)&&/picked up last night/.test(r.lines)&&/pickup tonight/.test(r.lines),'Plumo is told the rule '+(r&&r.lines));
  ok(r&&/caught the evening before/.test(r.md)&&/\(picked up last night\)/.test(r.md)&&/\(caught tonight\)/.test(r.md)&&!/could not be worked out/.test(r.md),'the farm report says it too');
  ok(r&&r.next&&/First out tonight|Next out tonight/.test(r.hero)&&/caught tonight/.test(r.home)&&/picked up last night/.test(r.home),'Home: countdown and week list');
  ok(r&&r.ratio>.75&&r.ratio<.88&&!/(^|,)5(,|$)/.test(r.act),'density this morning leaves out last night\'s birds; an emptied shed is off the list '+(r&&r.ratio+' '+r.act));
}

console.log('59. The bell has what Needs you had; Home shows this week and next week (2026-12-27)');
{
  const r=run('bell instead of Needs you',`(()=>{const T=mgrToday(),keep=JSON.stringify(farmData),kl=farmLoads,wk=mgrWeekSel;
    try{mgrWeekSel=null;const S=n=>farmData.sheds.find(s=>s.id===n);
      farmData.sheds.forEach(s=>Object.assign(s,{placementDate:addDays(T,-20),initialPopulation:50000,mortality:500,mortalityUpdatedAt:addDays(T,-1),closed:false,predictedPickups:[],pickups:[],cleanoutDate:addDays(T,30)}));
      farmLoads=[{id:'n1',date:addDays(T,2),plannedKg:30000,actualKg:null,feedType:'finisher',splitKg:{1:30000}},{id:'n2',date:addDays(T,9),plannedKg:40000,actualKg:null,feedType:'finisher',splitKg:{2:40000}},{id:'n3',date:addDays(T,14),plannedKg:50000,actualKg:null,feedType:'finisher',splitKg:{2:50000}}];
      const m=()=>computeFarmAlerts().map(a=>a.msg).join(' | '),quiet=m();
      S(3).mortalityUpdatedAt=addDays(T,-2);S(5).initialPopulation=0;farmLoads.push({id:'p1',date:addDays(T,-3),plannedKg:20000,actualKg:null,received:true,feedType:'finisher',splitKg:{1:20000}});
      const loud=m(),body=renderAlertsPopoverBody();
      const cols=h=>h.split('class="wk-col"').slice(1),all=cols(mgrWeekHtml());mgrWeekSel=iso(addDays(T,8));const one=cols(mgrWeekHtml());
      return {quiet,loud,body,all,one,home:renderHomeView(),n:mgrWeekDays().length};
    }finally{const k=JSON.parse(keep);Object.keys(farmData).forEach(x=>delete farmData[x]);Object.assign(farmData,k);farmData.sheds.forEach(s=>['placementDate','cleanoutDate','mortalityUpdatedAt'].forEach(f=>{if(s[f])s[f]=new Date(s[f]);}));farmLoads=kl;mgrWeekSel=wk;arPlanCache.clear();gompertzCache=new Map();autoPlanCache=new Map();}})()`);
  ok(r&&!/Set up\.|Enter mortality|docket weight/.test(r.quiet),'nothing to set up or enter: the bell says nothing about it');
  ok(r&&/Shed 5<\/strong> — Set up/.test(r.loud)&&/Shed 3<\/strong> — Enter mortality/.test(r.loud)&&/docket weight for 1 delivered load\./.test(r.loud),'shed setup, mortality and docket weights are in the bell '+(r&&r.loud));
  ok(r&&/data-tab="shedsetup"/.test(r.body)&&/data-mgr-mort/.test(r.body)&&/data-mgr-loads/.test(r.body),'and each one opens its place');
  ok(r&&!/Needs you/.test(r.home)&&/This week/.test(r.home)&&/Next week/.test(r.home),'Home: no Needs you, two weeks');
  ok(r&&r.n===7&&r.all.length===2&&/30 t|30\.0 t/.test(r.all[0])&&/40 t|40\.0 t/.test(r.all[1])&&!/50(\.0)? t/.test(r.all.join())&&r.all.every(c=>c.split('data-wk-day').length===8),'each load in its own week, day 15 left out');
  ok(r&&/30(\.0)? t/.test(r.one[0])&&/Nothing booked that day/.test(r.one[1]),'a day tapped in next week leaves this week as it is');
}

console.log('60. iLeader shed population and donors from the placement dockets (2026-12-28)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','placement.js'),'utf8'),ctx,{filename:'placement.js'});passed++;}catch(e){failed++;console.log('  ✗ placement.js:',e.message);}
  const r=run('mbr placement',`(()=>{const keep=farmData.sheds.map(s=>({p:s.placementDate,d:s.docket,k:s.pickups,i:s.initialPopulation})),kl=farmLoads,off=sc.run.office,T=dateOnly(new Date()),o={};
    try{farmLoads=[];farmData.sheds.forEach(s=>{s.pickups=[];s.docket=null;s.placementDate=addDays(T,-9);});const sh=farmData.sheds,dn=(id,flock,birds,docG,ageWk)=>({id,flock,birds,docG,ageWk});
      sh[0].docket={no:'70001',donors:[dn('a','aa2',30000,32.84,24),dn('b','aa1',20000,45.8,50)]};sh[1].docket={no:'',donors:[dn('c','aa2',50000,33,25)]};sh[2].docket={no:'70003',donors:[dn('d','aa2',50300,34.5,25)]};sh[2].placementDate=addDays(T,2);sh[3].docket={no:'70004',donors:[dn('e','aa2',50400,34.5,25)]};
      const it=mbItems(),dt=mbIsoOf(sh[0].placementDate);o.ids=it.map(x=>x.id).sort().join();o.a=it.find(x=>x.id==='D1_a');o.h=it.find(x=>x.id==='H1');
      mb.upd={};mb.open=null;mb.all={};mb.seen=null;mb.wv=0;sc.run.office={ileader:{ver:'9.6'}};o.w=mbToSend().length+mbState(o.h,null).t;mb.wv=2;sc.run.office={ileader:{ver:'9.5'}};o.s=mbToSend().length+mbState(o.h,null).t;sc.run.office={ileader:{ver:'9.6'}};o.all=mbToSend().length;
      mb.seen={at:Date.now(),feed:[],pick:[],pop:null,don:null};o.old=mbToSend().length+mbState(o.h,null).t;
      const D=(k,x,q)=>Object.assign({k,shed:x.shed,flock:x.flock,birds:x.birds,g:x.g,wk:x.wk},q),b=it.find(x=>x.id==='D1_b'),e=it.find(x=>x.id==='D4_e');
      mb.seen.pop=[{k:1,shed:1,docket:'70001',date:dt,birds:50000}];mb.seen.don=[D(1,o.a,{g:32}),D(2,b,{flock:'aaa1'}),D(3,e,{g:25,wk:34}),D(4,o.a,{flock:'zz9',birds:77})];
      o.send=mbToSend().sort().join();o.d=[o.a,b,e].map(x=>mbDiff(x,mbFind(x)).map(q=>q[0]).join('+')).join();o.html=mbHtml(null);
      mb.seen.pop.push({k:2,shed:4,docket:'70004',date:dt,birds:50400});mb.seen.don=[D(1,o.a),D(2,b),D(3,e)];o.fold=mbHtml(null);o.row=mbRunRow({mb:['H1','D1_a'],res:{mbr:{H1:{ok:true}}},state:'running',phase:'mbr'});
    }finally{farmData.sheds.forEach((s,i)=>{s.placementDate=keep[i].p;s.docket=keep[i].d;s.pickups=keep[i].k;s.initialPopulation=keep[i].i;});farmLoads=kl;mb.seen=null;mb.wv=0;mb.upd={};mb.all={};sc.run.office=off;}return o;})()`);
  ok(r&&r.ids==='D1_a,D1_b,D4_e,H1,H4'&&r.h.birds===50000&&r.h.docket==='70001'&&r.a.g===32.8,'placed sheds with a finished docket only (Shed 2 has no number, Shed 3 is not placed yet) '+(r&&r.ids));
  ok(r&&r.w==='0Update the worker'&&r.s==='0Update the script'&&r.all===5,'they wait for the new worker and script '+(r&&[r.w,r.s,r.all]));
  ok(r&&r.old==='5Not checked','a batch record read before this release: not checked yet, not "missing" '+(r&&r.old));
  ok(r&&r.send==='D1_a,D1_b,D4_e,H4'&&r.d==='Weight,Donor,Weight+Age','a mistyped donor, a weight without decimals and a swapped age are corrected, not added twice '+(r&&r.send+' '+r.d));
  ok(r&&/Docket not finished: docket number/.test(r.html)&&/Donors only in iLeader/.test(r.html)&&/zz9/.test(r.html)&&!/undefined|NaN/.test(r.html+r.fold+r.row),'an unfinished docket and an extra iLeader donor are named');
  ok(r&&/mb-min/.test(r.fold)&&/2 sheds placed/.test(r.fold)&&/Shed 1 population/.test(r.row)&&/Shed 1 donor/.test(r.row),'all in iLeader: folded; the run names them');
}

console.log('58. Every page loads files of its own release');
ok(require(path.join(ROOT,'tools','stamp.js')).upToDate(),'run node tools/stamp.js');

console.log('57. Daily reminders for the crew (2026-12-25)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','reminders.js'),'utf8'),ctx,{filename:'reminders.js'});passed++;}catch(e){failed++;console.log('  ✗ reminders.js:',e.message);}
  const r=run('reminders',`(()=>{const R=PWReminders,B=[{number:'1',start:'2026-12-01',end:'2027-01-10',sheds:[{cleanout:'2027-01-08'},{cleanout:'2027-01-10'}]},{number:'2',start:'2027-01-20',end:'2027-02-28',sheds:[]}];
    const ids=(s,d)=>R.forToday(s,B,d).map(x=>x.id).join(),set={reminders:{a:{n:2,t:'A',on:true,from:5,to:10},b:{n:1,t:'B',on:true,from:0,to:null},c:{n:3,t:'C',on:false,from:0,to:null},d:null}};
    return {def:ids({},'2026-12-25'),before:ids({},'2026-11-30'),last:ids({},'2027-01-09'),gone:ids({},'2027-01-10'),gap:ids({},'2027-01-15'),next:ids({},'2027-01-20'),d4:ids(set,'2026-12-05'),d5:ids(set,'2026-12-06'),d10:ids(set,'2026-12-11'),d11:ids(set,'2026-12-12'),none:ids({reminders:{}},'2026-12-25'),
      tl:R.text(R.list({})[0],'tl'),own:R.text({id:'pan',t:'My words'},'tl'),time:[R.time({}),R.time({reminderTime:'06:30'}),R.time({reminderTime:'25:00'}),R.time(null)].join()};})()`);
  ok(r&&r.def==='pan,breakdown'&&r.last==='pan,breakdown'&&r.next==='pan,breakdown'&&!r.before&&!r.gone&&!r.gap&&!r.none,'the two starting reminders show only while there are birds '+JSON.stringify(r));
  ok(r&&r.d4==='b'&&r.d5==='b,a'&&r.d10==='b,a'&&r.d11==='b','bird ages, order, and a switched off one stays hidden '+JSON.stringify(r));
  ok(r&&/^Alugin/.test(r.tl)&&r.own==='My words','translated until the manager changes the words');
  ok(r&&r.time==='07:00,06:30,07:00,07:00','pop-up time: 7:00 AM until it is changed '+(r&&r.time));
  const f=n=>fs.readFileSync(path.join(ROOT,n),'utf8');ok(/reminders\.js/.test(f('index.html'))&&/reminders\.js/.test(f('sw.js'))&&/reminders\.js/.test(f('cluckwise/sw.js'))&&/reminders\.js/.test(f('cluckwise/index.html'))&&/reminders\.js/.test(f('cluckwise/viewer.html'))&&/\|reminders\|/.test(f("js/tasksinline.js")),'in both apps and saved for use with no signal');
}

console.log('59. A finished pair shows its real result, against the last batch (2026-12-25)');
{
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js','pairdone.js'),'utf8'),ctx,{filename:'pairdone.js'});passed++;}catch(e){failed++;console.log('  ✗ pairdone.js:',e.message);}
  const r=run('pair done',`(()=>{const mk=(o)=>({batchNumber:'9',farmData:{batchNumber:'9',biasFactor:1,sheds:[1,2,3].map(id=>({id,placementDate:'2026-10-01',initialPopulation:50000,mortality:id===1?2000:1000,closed:{date:'2026-11-20'},cleanoutDate:'2026-11-20',inYardSamples:[],predictedPickups:[],targetCurve:{},
      pickups:[{date:'2026-11-05',birds:18000,totalWeightKg:36000},{date:'2026-11-20',birds:id===1?30000:31000,totalWeightKg:o.noKg?0:id===1?108000:111600,isFinal:true}]}))},siloData:{},
      farmLoads:[{id:'a',date:'2026-10-02',feedType:'grower',plannedKg:200000,actualKg:210000,splitKg:{1:200000}},{id:'b',date:'2026-10-20',feedType:'finisher',plannedKg:260000,actualKg:o.miss?null:260000,splitKg:{1:260000,2:0}}],predictions:{carryoverFarmKg:30000,pairLeftover:o.lo===0?{}:{1:{kg:18000}}}});
    const go=(o,open)=>bcWith(mk(o),()=>{const x=pdResult(1,open);return {...x,chips:pdTiles(x,{...x,cfcr:x.cfcr+.05,fcr:x.fcr-.01,mortPct:x.mortPct,alw:x.alw+.1,age:x.age-1,feed:x.feed-1000}).map(t=>t[3]&&t[3].c+' '+t[3].t).join(', ')};}),keep=farmData,p=predState.pairLeftover;
    const a=go({},20000),b=go({},null),c=go({noKg:1},20000),d=go({lo:0},20000),e=go({miss:1},20000);
    return {a,b:[b.open,b.shared,b.feed],c:[c.cfcr,c.fcr,c.alw,c.noKg],d:[d.feed,d.cfcr],e:e.miss,same:keep===farmData&&p===predState.pairLeftover};})()`);
  const a=r&&r.a,fcr=472000/291600,alw=291600/97000;
  ok(a&&a.loads===470000&&a.open===20000&&a.left===18000&&a.feed===472000&&Math.abs(a.fcr-fcr)<1e-9&&Math.abs(a.cfcr-(fcr-(alw-2.45)*.27))<1e-9&&a.mortPct===3&&a.birds===97000&&a.sheds[0].out===50&&Math.abs(a.sheds[0].last-3.6)<1e-9,'loads + what it started with − leftover, over the plant weight '+JSON.stringify(a));
  ok(r&&r.b[0]===20000&&r.b[1]&&r.b[2]===472000&&!a.shared,'no pair leftover last batch: the carry-over shared by birds placed '+JSON.stringify(r&&r.b));
  ok(r&&r.c.slice(0,3).every(x=>x===null)&&r.c[3]===2&&r.d.every(x=>x===null)&&r.e===1,'no plant weight or no leftover: no made-up result '+JSON.stringify(r&&[r.c,r.d,r.e]));
  ok(a&&a.chips==='g 0.050 better, r 0.010 worse, n same, n 0.10 kg lighter, n 1.0 days older, n '+a.chips.split(', n ').pop()&&/more$/.test(a.chips),'better, worse and plain differences '+(a&&a.chips));
  ok(r&&r.same,'the open batch is put back');
  const f=n=>fs.readFileSync(path.join(ROOT,n),'utf8');ok(/pairdone\.js/.test(f('index.html'))&&/pairdone\.js/.test(f('sw.js')),'in the page and saved for use with no signal');
}

console.log('60. Batch, Sheds and Tools open a floating menu; the page is never pushed (2026-12-25)');
{
  const f=n=>fs.readFileSync(path.join(ROOT,n),'utf8'),css=f('prodwise.css'),m=f('js/manager.js'),t=f('js/tasks.js');
  ok(!/--sb-w:332px/.test(css)&&/#sidebar\{position:fixed;left:92px/.test(css),'the menu takes no room from the page');
  const h=m.slice(m.indexOf("const pb=e.target.closest('[data-pw-panel]')"),m.indexOf("const gs=e.target.closest('[data-pw-goset]')"));
  ok(/openLoadsModal\(\)/.test(h)&&/activeTab='home';render\(\)/.test(h)&&/gotoPair\(1,'overview'\)/.test(h)&&/if\(pwPanel===k\)\{setPwPanel\('none'\);return;\}/.test(h),'its button goes to Home, Sheds 1–2 or Feed Loads; pressed again it only closes the menu');
  ok(/let pwPanel='none'/.test(m)&&!/prodwise_pw_panel/.test(m),'always starts closed');
  ok(/e\.key!=='Escape'\|\|pwPanel==='none'/.test(m)&&/#pwRail \[data-tab\],#pwRail \[data-pw-panel\]'\)\)\{openProductionSection/.test(t),'Esc closes it, and from Tasks it goes back to Production');
}

console.log('61. Dragging a task: no lift on a small slip, and it moves only when let go on a day or Backlog (2026-12-25)');
{
  const c=fs.readFileSync(path.join(ROOT,'cluckwise','index.html'),'utf8');
  ok(/fallbackTolerance = touch \? HOLD_DRAG\.fallbackTolerance : 12/.test(c)&&(c.match(/onChoose: dragChoose/g)||[]).length===2,'a mouse moves 12 px before a card lifts, in every task list');
  ok(/'pointerup', 'mouseup', 'touchend', 'touchcancel'\]\.forEach\(t=> document\.addEventListener\(t, dragRelease, true\)/.test(c)&&(c.match(/dragStarted\(evt\);/g)||[]).length===2&&(c.match(/if\(dragBack\) return;/g)||[]).length===2,'let go off a day: back where it was');
  ok(/!kbEdge\.over && dragHome && !board\.contains\(dragHome\.list\)/.test(c),'picking up from Backlog does not turn the board to last week');
}

console.log('62. Two tasks with one id: one tick, one task (2026-12-26)');
{
  const r=run('one id',`(()=>{const A=(id,date,status,x)=>Object.assign({id,date,status,name:'Walk the birds',order:0},x||{}),N=l=>TaskStore.normalize({tasks:l}).tasks,C=x=>JSON.parse(JSON.stringify(x));
    const clean=[A('S_2026-01-02','2026-01-02','open'),A('z',null,'open')],same=N(clean)===clean;
    const day=N([A('S_2026-01-02','2026-01-02','open'),A('S_2026-01-02','2026-01-02','done',{doneBy:'P'})]);
    const mv=[A('S_2026-01-02','2026-01-01','done'),A('S_2026-01-02','2026-01-02','open')],a=N(C(mv)),b=N(C(mv).reverse());
    const m=TaskStore.merge({tasks:C(mv)},{tasks:C(mv)},{tasks:[...C(mv),A('new','2026-01-05','open')]}).tasks;
    const back=N([A('q','2026-01-01','open'),A('q',null,'open')]);
    return {same,day,a,b,m,back,again:N(a)===a};})()`);
  const k=l=>l.map(t=>t.id+' '+t.date+' '+t.status).sort().join('|');
  ok(r.same&&r.again,'a clean list is left alone');
  ok(r.day.length===1&&r.day[0].status==='done','the same day twice: one stays, the ticked one');
  ok(k(r.a)==='S_2026-01-02 2026-01-02 open|S_2026-01-02_on_2026-01-01 2026-01-01 done'&&k(r.a)===k(r.b),'a moved day gets its own id, the same on every device',r.a);
  ok(r.m.length===3&&r.m.filter(t=>t.date==='2026-01-01'&&t.status==='done').length===1&&new Set(r.m.map(t=>t.id)).size===3,'merging keeps the moved day and makes no copy',r.m);
  ok(r.back.length===2&&new Set(r.back.map(t=>t.id)).size===2,'a dated one and a Backlog one both stay');
}

console.log('63. Home: End of batch vs Ross 308 (2026-12-26)');
{
  ok(!/renderGrowthChartSvg/.test(fs.readFileSync(path.join(ROOT,'js/render.js'),'utf8')+fs.readFileSync(path.join(ROOT,'js/manager.js'),'utf8')),'the old Home graph is gone');
  try{vm.runInContext(fs.readFileSync(path.join(ROOT,'js/farmgrowth.js'),'utf8'),ctx,{filename:'farmgrowth.js'});}catch(e){ok(false,'farmgrowth.js: '+e.message);}
  const r=run('farm growth',`(()=>{const K=farmData,H=predState.farmHistory,N=predState.batchNumber,T=dateOnly(new Date());window.matchMedia=window.matchMedia||(()=>({matches:false}));try{
    const mk=(ago,closed)=>{farmData=buildDefaultFarmData('T9');farmData.biasFactor=1;farmData.sheds.forEach((s,i)=>{const P=addDays(T,-ago[i]);Object.assign(s,{placementDate:P,initialPopulation:50000,mortality:0,targetCurve:{7:.21,14:.53,21:1.01,28:1.62},cleanoutDate:addDays(P,50),closed:closed(i)?{date:iso(addDays(P,50))}:null,pickups:[]});[[35,2.3],[42,3.0]].forEach(([d,k])=>{if(d<ago[i])s.pickups.push({date:addDays(P,d),birds:5000,totalWeightKg:5000*k});});if(closed(i))s.pickups.push({date:addDays(P,50),birds:40000,totalWeightKg:40000*3.79,isFinal:true});});};
    mk([58,53,46,46,46,46,44,44],i=>i<2);predState.batchNumber='T9';predState.farmHistory=[{id:'a',batch:'T8',endDate:'2026-01-02',picked:100000,liveWeightKg:308000,feedKg:500000,avgAge:45.35,savedAt:1},{id:'b',batch:'T9',endDate:'2026-06-02',picked:100000,liveWeightKg:200000,feedKg:500000,avgAge:40,savedAt:2},{id:'c',batch:'T7',endDate:'2025-06-02',picked:100000,liveWeightKg:200000,feedKg:500000,avgAge:40,savedAt:2}];const m=hfModel(),h=homeGrowthHtml(),q=computeFarmTotals(),lr=rossWeightKg(45.35);predState.farmHistory=[];const h0=homeGrowthHtml();
    mk([80,79,78,77,76,75,74,73],()=>true);const dh=homeGrowthHtml();
    mk([1,-2,-3,-4,-5,-6,-7,-8],()=>false);let y=homeGrowthHtml();
    mk([-1,-2,-3,-4,-5,-6,-7,-8],()=>false);const none=homeGrowthHtml();
    return {lr,h0,m,h,rn:rossWeightKg(Math.round(m.age)),q:[q.avgWeight,q.weightedAge],ross:rossWeightKg(q.weightedAge),dh,y,none};
  }finally{farmData=K;predState.farmHistory=H;predState.batchNumber=N;}})()`);
  ok(r.m.kg===r.q[0]&&r.m.age===r.q[1]&&r.m.ross===r.ross,'weight and age are the final result\'s own, Ross 308 is at that age',r.m);
  ok(Math.abs(r.m.pct-(r.q[0]/r.ross-1)*100)<1e-9&&Math.abs(r.m.line[Math.round(r.m.age)]/r.rn-r.q[0]/r.ross)<.001,'the farm line meets the estimate',[r.m.pct,r.m.f]);
  ok(/This batch, estimated/.test(r.h)&&/Average weight/.test(r.h)&&/Average age/.test(r.h)&&/(below|above|Level with) (Ross 308)?/.test(r.h)&&!/NaN|undefined|Infinity/.test(r.h),'says how far below or above');
  ok(!/estimated/i.test(r.dh)&&!/NaN|undefined/.test(r.dh),'all sheds finished: no longer an estimate');
  ok(r.m.last&&r.m.last.batch==='T8'&&Math.abs(r.m.last.kg-3.08)<1e-9&&Math.abs(r.m.last.pct-(3.08/r.lr-1)*100)<1e-9,'last batch: the one before this, against Ross 308 at its own age',r.m.last);
  ok(/Last batch, T8/.test(r.h)&&/(better|worse) than last batch|About the same as last batch/.test(r.h)&&!/last batch/i.test(r.h0)&&!/NaN|undefined|null/.test(r.h0),'says better or worse; leaves it out with no history');
  ok(!/NaN|undefined|Infinity/.test(r.y)&&r.none==='','first days, and nothing before placement');
  ok(/js\/farmgrowth\.js/.test(fs.readFileSync(path.join(ROOT,'index.html'),'utf8'))&&/farmgrowth\.js/.test(fs.readFileSync(path.join(ROOT,'sw.js'),'utf8')),'in the page and saved for use with no signal');
}

Promise.all(pending).then(async()=>{
// after the others: it changes the batch number for a moment
console.log('52. iLeader checked list survives looking at another batch (2026-12-23)');
  const r=await run('mb other batch',`(async()=>{const c=skovCall,f=skovFarm,b=currentBatchKey,u=mb.srv,calls=[];let key='2703';
    try{skovFarm=()=>'demo-test-farm';currentBatchKey=()=>key;skovCall=async(a,x)=>{calls.push(a+x.batch);return {status:200,j:{}};};try{localStorage.removeItem('pw_mb_hash_demo-test-farm');}catch(e){}
      mb.srv='2702';await mbPublish();key='2701';await mbPublish();const looked=calls.length;key='2702';await mbPublish();const same=calls.join();key='2703';await mbPublish(true);return {looked,same,sent:calls.join(),srv:mb.srv};}
    finally{skovCall=c;skovFarm=f;currentBatchKey=b;mb.srv=u;}})()`);
  ok(r&&r.looked===0,'looking at the next or a past batch leaves the office copy alone');
  ok(r&&r.same==='mbsave2702'&&r.sent==='mbsave2702,mbsave2703'&&r.srv==='2703','the same batch is kept up to date; Send changes over to a new batch');

console.log('64. Stop a run at the office');
{ const {webcrypto}=require('crypto');
  let W=fs.readFileSync(path.join(__dirname,'..','workers','farm-skov.js'),'utf8').replace('export default','globalThis.__w=');
  const c2=vm.createContext({console,crypto:webcrypto,TextEncoder,TextDecoder,URL,Request:globalThis.Request,Response:globalThis.Response,Date,atob,btoa,setTimeout});
  vm.runInContext(W+';globalThis.__f={runScript,loadRun,handle,sha256,runKey,stopKey};',c2);
  const F=c2.__f,kv=()=>{const m=new Map();return {m,get:async k=>m.has(k)?m.get(k):null,put:async(k,v)=>{m.set(k,v);},delete:async k=>{m.delete(k);},list:async()=>({keys:[],list_complete:true})};};
  const f='demo-test-farm',env={SKOV:kv(),KEYS:kv(),SKOV_SECRET:'x'};
  env.KEYS.m.set('farm:'+f,JSON.stringify({mgrGen:1,locked:true}));env.KEYS.m.set('dev:'+f+':d',JSON.stringify({role:'manager',gen:1,keyHash:await F.sha256('k')}));
  const mgr=async(a,b)=>(await F.handle({url:'https://x/?action='+a,headers:new Map([['X-Farm-Device','d'],['X-Farm-Key','k']]),text:async()=>JSON.stringify({farm:f,...b}),json:async()=>({farm:f,...b})},env,{})).b;
  const run=o=>({id:'r1',at:Date.now(),upd:Date.now(),state:'running',phase:'ileader',pm:[],il:['d|1','d|2'],mb:[],res:{pmts:{},ileader:{}},...o});
  const put=o=>{env.SKOV.m.clear();env.SKOV.m.set('run:'+f,JSON.stringify(run(o)));};
  const upd=async b=>(await F.runScript('runupdate',env,f,{run:'r1',...b})).b,poll=async()=>(await F.runScript('officepoll',env,f,{site:'ileader',st:{state:'ok'}})).b.run;
  put();const a1=await mgr('runstop',{});env.SKOV.m.set('run:'+f,JSON.stringify(run()));   // the office saves an older copy over it
  const a2=await mgr('runstatus',{}),p1=await poll(),u1=await upd({res:{sys:'ileader',id:'d|1',ok:true}});
  ok(a1.run.state==='running'&&a1.run.stopReq&&a2.run.stopReq&&p1.stopReq&&u1.stop,'a Stop is not lost when the office saves an older copy over it',[a1,a2,p1,u1]);
  const q=await upd({state:'queued'}),a3=await mgr('runstatus',{});ok(q.stop&&a3.run.state==='stopped','it ends at the next step');
  put();await mgr('runstop',{});const a4=await mgr('runstop',{force:true});const u2=await upd({state:'running',phase:'mbr',note:''}),u3=await upd({res:{sys:'ileader',id:'d|2',ok:true}}),a5=await mgr('runstatus',{}),p2=await poll();
  ok(a4.run.state==='stopped'&&u2.stop&&u3.stop&&a5.run.state==='stopped'&&a5.run.res.ileader['d|2'].ok,'End now: the office cannot start it again, a shed saved after still counts',[a4,u2,a5]);
  ok(p2&&p2.stopReq&&p2.state==='stopped','a tab still filling it is told to stop');
  put();env.SKOV.m.set('stop:'+f,JSON.stringify({run:'r1',at:Date.now()-4*60e3,force:false}));const a6=await mgr('runstatus',{});ok(a6.run.state==='stopped','no answer in 3 minutes: it ends by itself');
  put({state:'waiting',ilWait:true});const a7=await mgr('runstop',{});ok(a7.run.state==='stopped','a waiting run stops at once');
  env.SKOV.m.set('run:'+f,JSON.stringify(run({id:'r2'})));const p3=await poll();ok(p3.id==='r2'&&!p3.stopReq,'the next run is not touched by the old Stop');
  { const tk0=new Date().toISOString().slice(0,10)+'|',card=(n,v)=>({date:tk0.slice(0,10),shed:String(n),values:{mortality:String(v)}});
    env.SKOV.m.clear();env.SKOV.m.set('cardkey:'+f,JSON.stringify({hash:await F.sha256('c')}));
    const off=async(a,b)=>(await F.handle({url:'https://x/?action='+a,headers:new Map([['X-Card-Key','c']]),text:async()=>JSON.stringify({farm:f,...b})},env,{})).b,list=async()=>mgr('cardlist',{}),wait=()=>new Promise(r=>setTimeout(r,3));
    env.SKOV.m.set('cards:'+f,JSON.stringify({cards:{[tk0+1]:card(1,1),[tk0+2]:card(2,2)},marks:{[tk0+1]:{pmts:5,pmtsHow:'saved'}}}));
    ok((await list()).marks[tk0+1].pmts===5,'ticks saved the old way are still there');
    const s1=(await mgr('runsend',{pm:[tk0+1,tk0+2],il:[]})).run,before=env.SKOV.m.get('cards:'+f);await off('runupdate',{run:s1.id,state:'running',phase:'pmts'});await wait();
    await mgr('cardsave',{cards:[card(3,3)]});await off('cardmark',{id:tk0+1,sys:'pmts',how:'saved'});let L=await list();
    ok(L.cards[tk0+3]&&L.marks[tk0+1].pmts>5&&env.SKOV.m.get('cards:'+f)!==before,'a card applied while the office fills is kept, and the tick too');
    await mgr('cardsave',{cards:[card(2,22)]});await wait();await off('cardmark',{id:tk0+2,sys:'pmts',how:'saved'});L=await list();
    ok(!(L.marks[tk0+2]||{}).pmts&&L.marks[tk0+2].pmtsRedo,'a card changed while the office fills the old figures: not ticked, sent again',L.marks);
    await mgr('runstop',{force:true});await wait();const s2=(await mgr('runsend',{pm:[tk0+2],il:[]})).run;
    const late=await off('runupdate',{run:s1.id,res:{sys:'pmts',id:tk0+2,ok:true}}),now2=(await mgr('runstatus',{})).run;
    ok(late.stop&&now2.id===s2.id&&now2.state==='queued','the office finishing an old run cannot wipe out the new Send',[late,now2]);
    await off('runupdate',{run:s2.id,state:'running',phase:'pmts'});await wait();await off('cardmark',{id:tk0+2,sys:'pmts',how:'saved'});L=await list();ok(L.marks[tk0+2].pmts&&!L.marks[tk0+2].pmtsRedo,'the next run ticks it');
    await mgr('cardhand',{sys:'pmts',ids:[tk0+2],on:false,reset:true});L=await list();ok(!L.marks[tk0+2].pmts&&L.marks[tk0+2].pmtsRedo,'Send again clears the tick');
  }
  const k=await vm.runInContext(`(async()=>{const c=skovCall,f=skovFarm,L=scLoad,R0=scRunRender,o={...sc.run},calls=[];let live={id:'r1',at:Date.now(),state:'running',phase:'pmts',pm:[],il:[],res:{}};
    try{skovFarm=()=>'demo-test-farm';scLoad=()=>{};scRunRender=()=>{};skovCall=async(a,x)=>{if(/^run/.test(a))calls.push(a+(x&&x.force?'!':''));return {status:200,j:a==='runstatus'?{run:{...live}}:{run:{...live,stopReq:true,state:x&&x.force?'stopped':live.state}}};};
      await scRunLoad();await scRunStop();await scRunLoad();for(let i=0;i<20;i++)await null;const lost=calls.join();calls.length=0;
      await scRunStop(true);await scRunLoad();const shown=sc.run.run.state;for(let i=0;i<20;i++)await null;const again=calls.join();calls.length=0;
      live={...live,id:'r2'};await scRunLoad();for(let i=0;i<20;i++)await null;return {lost,shown,again,next:calls.join(),st:sc.run.run.state};}
    finally{skovCall=c;skovFarm=f;scLoad=L;scRunRender=R0;Object.assign(sc.run,o);sc.run.want=null;}})()`,ctx);
  ok(k.lost==='runstatus,runstop,runstatus,runstop'&&k.shown==='stopped'&&k.again==='runstop!,runstatus,runstop!'&&k.next==='runstatus'&&k.st==='running','ProdWise asks again when a Stop was lost, and leaves the next run alone',k);
  const old=Date.now()-13*3600e3;put({state:'waiting',at:old,upd:old});const o1=await mgr('runstop',{}),o2=await mgr('runstatus',{});
  ctx.__o=JSON.stringify(o2);
  const o=await vm.runInContext(`(async()=>{const c=skovCall,f=skovFarm,L=scLoad,R0=scRunRender,p={...sc.run};
    try{skovFarm=()=>'demo-test-farm';scLoad=()=>{};scRunRender=()=>{};skovCall=async()=>({status:200,j:JSON.parse(__o)});sc.run.office={pmts:{seen:Date.now(),state:'ready'}};sc.run.want=null;
      await scRunLoad();sc.run.office={pmts:{seen:Date.now(),state:'ready'}};const h=scOfficeHtml();sc.run.run={id:'w',at:Date.now(),upd:Date.now(),state:'waiting',phase:'pmts',pm:[],il:[],res:{}};const a=scOfficeHtml();sc.run.want={id:'w',at:Date.now()};const b=scOfficeHtml();return {st:sc.run.run.state,h,a,b};}
    finally{skovCall=c;skovFarm=f;scLoad=L;scRunRender=R0;Object.assign(sc.run,p);sc.run.want=null;}})()`,ctx);
  ok(o1.run.state==='waiting'&&/data-sc="runsend"/.test(o.h)&&!/runstop|runend/.test(o.h)&&/no news/.test(o.h),'a run with no news for 12 hours (the server ignores Stop for it): shown as stopped, Send is back',o1);
  ok(/data-sc="runstop"/.test(o.a)&&/Stopping/.test(o.b),'a waiting run answers a Stop on screen too');
  put({state:'done',endAt:Date.now()});ok((await poll())===null,'a run that is done is not told again');
}
console.log(`\n${failed?'FAILED':'PASSED'}: ${passed} passed, ${failed} failed`);
process.exit(failed?1:0);
});
