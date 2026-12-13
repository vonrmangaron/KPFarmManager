// ── Daily shed card (2026-12-12, approved mockup 9NaUuBvPcPyPZrj74E2yZy) ──
// One daily entry per shed in ProdWise. SKOV fills dead, culls, water, temperatures and humidity; you add the rest
// (your usual values are already set). Apply sends the card to the farm-skov worker (workers/farm-skov.js, cardsave),
// where the Shed card filler script on the PMTS and iLeader pages reads it with its own read-only key and fills the
// forms. You still press Save in PMTS and iLeader.
// Rules (agreed 2026-12-12):
//   • today's card: dead and culls = today so far; water = last 24 h (meter 1); max/min temp = experienced (sensed)
//     last 24 h, max falls back to the house max since midnight; humidity = max, last 24 h
//     (2026-12-13: today's Max temp = SKOV's average temperature today when SKOV sends one; humidity a whole number)
//   • a missed day uses that day's own figures: its dead and culls, water midnight to midnight, its max/min
//     experienced temp (or max house temp) and its max humidity
//   • a shed has a card from placement (day 0) to the day BEFORE its clean-out; empty sheds have none
//   • during a change over each shed's card goes to the batch it was in that day (PMTS name WKIRI01-2702-03)
//   • weigh days (7, 14, 21…) need a weight (the in-yard weigh-in is used when there is one), Assess days (21, 28…)
//     need pad and hock counts out of 25, day 0 and 1 the 24Hr checks, day 1 and 2 the crop count
// Cards are kept farm-wide by the worker for 21 days, so they stay right when two batches are open.

const SC_CULL=['1 [Legs]','2 [Runts]','3 [Yolk Sac]','4 [Deformities]','5 [Injuries]','6 [Unthrifty]','7 [Disease]','8 [Non-Starters]','9 [Other]','1, 2 [Legs & Runts]','1, 2, 6 [Legs, Runts & Unthrifty]','1, 6 [Legs & Unthrifty]'];
const SC_ENV=['Cool','Cool but OK','Optimal','Warm but OK','Warm'];
const SC_USUAL={cullReason:'1 [Legs]',clTank:'5',clLine:'2',envAM:'Optimal',envNoon:'Optimal',envPM:'Optimal',feed:'Yes',waterAv:'Yes',frOpen1:'06:00',frClose1:'18:00'};
const SC_SKOV_F=[['mortality','Dead',''],['culled','Culls',''],['water','Water','L'],['tempHigh','Max temp','°C'],['tempLow','Min temp','°C'],['humidity','Humidity','%']];
// limits as PMTS takes them (the script checks the same)
const SC_LIM={mortality:{int:1,min:0},culled:{int:1,min:0},water:{min:0},tempHigh:{min:0,max:50},tempLow:{min:0,max:50},humidity:{min:0,max:100},ammonia:{int:1,min:0},weight:{min:0,max:30},
  clTank:{min:0,max:10},clLine:{min:0,max:10},crop:{int:1,min:0,max:100},pad0:{int:1,min:0,max:25},pad1:{int:1,min:0,max:25},pad2:{int:1,min:0,max:25},hock0:{int:1,min:0,max:25},hock1:{int:1,min:0,max:25},hock2:{int:1,min:0,max:25}};
const SC_LABEL={mortality:'Dead',culled:'Culls',water:'Water',tempHigh:'Max temp',tempLow:'Min temp',humidity:'Humidity',ammonia:'Ammonia',weight:'Weight',clTank:'Chlorine tank',clLine:'Chlorine line',crop:'Crop count',
  pad0:'Pad: no lesions',pad1:'Pad: grade 1',pad2:'Pad: grade 2',hock0:'Hock: no lesions',hock1:'Hock: grade 1',hock2:'Hock: grade 2',chk1:'Check time 1'};
const scIsWeigh=a=>a>0&&a%7===0, scIsAssess=a=>a>=21&&(a-21)%7===0, scIs24h=a=>a===0||a===1, scIsCrop=a=>a===1||a===2, scIsFR=a=>a>=21;
const scCropDef=a=>a===1?'90':a===2?'100':'';

let sc={date:null,shed:null,list:null,listAt:0,listState:'idle',listErr:'',draft:{},busy:'',err:'',climate:null,climateAt:0,climateErr:'',catchShed:null,mkUsual:false,keyShown:'',keyBusy:'',codeDraft:null};

function scToday(){return iso(dateOnly(new Date()));}
function scDay(k){return parseExcelDate(k);}
function scPad2(n){return String(n).padStart(2,'0');}
function scId(date,shed){return date+'|'+String(shed);}
function scUsual(){return Object.assign({},SC_USUAL,sc.list&&sc.list.defaults||{});}
function scFarmCode(){return sc.list&&sc.list.farmCode||'';}

// ── Which sheds have a card on a day, and in which batch ──
// The batch that's open plus any other running batch (a change over). A shed is in a batch from its placement day to
// the day before its clean-out.
function scBatchesFor(){
  const out=[];
  if(farmData)out.push({key:String(currentBatchKey()||''),sheds:(farmData.sheds||[]).map(s=>({id:s.id,placementDate:s.placementDate,cleanoutDate:s.cleanoutDate,shed:s}))});
  const cur=String(currentBatchKey()||'').toLowerCase();
  if(typeof pwRunOthers!=='undefined'&&pwRunFarm===syncFarmName)(pwRunOthers||[]).forEach(o=>{if(String(o.key).toLowerCase()!==cur&&!(typeof pwBatchFiled==='function'&&pwBatchFiled(o.key)))out.push({key:String(o.key),sheds:(o.sheds||[]).map(s=>({id:s.id,placementDate:s.placementDate,cleanoutDate:s.cleanoutDate,shed:null}))});});
  return out;
}
function scShedsOn(dateKey){
  const d=scDay(dateKey);if(!d)return [];
  const by={};
  for(const b of scBatchesFor()){
    for(const s of b.sheds){
      if(s.id==null||!s.placementDate)continue;
      const p=dateOnly(s.placementDate),c=s.cleanoutDate?dateOnly(s.cleanoutDate):null;
      if(p>d||(c&&d>=c))continue;
      const age=daysBetween(p,d),prev=by[s.id];
      // two batches on one day (shouldn't happen): the newer placement wins
      if(prev&&prev.placed>=p)continue;
      by[s.id]={shed:Number(s.id),batch:b.key,age,placed:p,ref:s.shed,entity:scFarmCode()&&b.key?`${scFarmCode()}-${b.key}-${scPad2(s.id)}`:''};
    }
  }
  return Object.values(by).sort((a,b)=>a.shed-b.shed);
}

// ── SKOV's figures for a shed on a day ──
function scSkovFor(shedId,dateKey){
  const id=String(shedId),v={},src={};
  const put=(k,x,dp)=>{if(x==null||!Number.isFinite(Number(x)))return;const n=Number(x);v[k]=String(dp?Math.round(n*10)/10:Math.round(n));};
  const now=skov.now&&skov.now.sheds&&skov.now.day===dateKey?skov.now.sheds[id]:null;
  if(dateKey===scToday()&&now){
    put('mortality',now.deadToday);put('culled',now.culledToday);put('water',now.water24);
    put('tempHigh',now.tAvg!=null?now.tAvg:now.tMax!=null?now.tMax:now.tAir);put('tempLow',now.tMin);put('humidity',now.hMax);
    src.when='today so far / last 24 h';
  }else{
    const W=skov.whist||{},C=sc.climate||{},h=skov.hist&&skov.hist.days&&skov.hist.days[dateKey]&&skov.hist.days[dateKey][id];
    const g=(m,f)=>m&&m[id]&&m[id][dateKey]!=null?m[id][dateKey]:f;
    put('mortality',g(W.dead,h&&h.fin?h.d:null));put('culled',g(W.culled,h&&h.fin?h.c:null));
    put('water',g(W.sheds,null));
    put('tempHigh',g(C.tmax,g(C.tair,null)));put('tempLow',g(C.tmin,null));put('humidity',g(C.hmax,null));
    src.when='that day';
  }
  return {v,src};
}
// The weigh-day weight from ProdWise's in-yard weigh-ins (shed scale), when there is one for that age
function scWeightFor(info){
  const s=info.ref;if(!s)return '';
  const tc=s.targetCurve||{};if(Number(tc[info.age])>0)return Number(tc[info.age]).toFixed(3);
  const smp=(s.inYardSamples||[]).find(x=>x&&x.avgWeightKg>0&&sampleAge(s,x)===info.age);
  return smp?Number(smp.avgWeightKg).toFixed(3):'';
}
// The card's starting values: the applied card, else SKOV + your usual values (+ weight, crop count)
function scBase(info,dateKey,fresh){
  const id=scId(dateKey,info.shed),applied=!fresh&&sc.list&&sc.list.cards&&sc.list.cards[id];
  if(applied)return Object.assign({},applied.values);
  const u=scUsual(),v={cullReason:u.cullReason,clTank:u.clTank,clLine:u.clLine,envAM:u.envAM,envNoon:u.envNoon,envPM:u.envPM,feed:u.feed,waterAv:u.waterAv};
  if(scIsFR(info.age)){v.frOpen1=u.frOpen1;v.frClose1=u.frClose1;}
  Object.assign(v,scSkovFor(info.shed,dateKey).v);
  if(scIsWeigh(info.age)){const w=scWeightFor(info);if(w)v.weight=w;}
  if(scIsCrop(info.age))v.crop=scCropDef(info.age);
  return v;
}
// What the card shows: the starting values with your edits on top
function scValues(info,dateKey){const id=scId(dateKey,info.shed);return Object.assign(scBase(info,dateKey),sc.draft[id]||{});}
function scEdited(dateKey,shed){const d=sc.draft[scId(dateKey,shed)];return !!d&&Object.keys(d).length>0;}

// ── Checks (the same rules the script uses) ──
function scCheck(info,v){
  const errs=[],bad=[];
  for(const [k,l] of Object.entries(SC_LIM)){
    const x=v[k];if(x==null||x==='')continue;
    if(!/^-?\d+(\.\d+)?$/.test(String(x))){errs.push(`${SC_LABEL[k]||k}: numbers only.`);bad.push(k);continue;}
    const n=Number(x);
    if(l.int&&!Number.isInteger(n)){errs.push(`${SC_LABEL[k]}: whole number only.`);bad.push(k);}
    else if(l.min!=null&&n<l.min){errs.push(`${SC_LABEL[k]}: can't be below ${l.min}.`);bad.push(k);}
    else if(l.max!=null&&n>l.max){errs.push(`${SC_LABEL[k]}: PMTS only takes up to ${l.max}.`);bad.push(k);}
  }
  if(+v.tempHigh&&+v.tempLow&&+v.tempHigh<+v.tempLow){errs.push('Max temp is lower than min temp.');bad.push('tempHigh','tempLow');}
  for(const k of ['frOpen1','frClose1','frOpen2','frClose2','chk1','chk2','chk3','chk4','chk5','chk6','chk7','chk8'])if(v[k]&&!/^\d{1,2}:\d{2}$/.test(v[k])){errs.push('Use a time like 06:00.');bad.push(k);}
  const a=info.age;
  if(scIsWeigh(a)&&!v.weight){errs.push(`Weigh day ${a}: the weight is needed.`);bad.push('weight');}
  if(scIsAssess(a))for(const [nm,ks] of [['Pad',['pad0','pad1','pad2']],['Hock',['hock0','hock1','hock2']]]){
    const sum=ks.reduce((t,k)=>t+(parseInt(v[k],10)||0),0);
    if(ks.every(k=>v[k]==null||v[k]==='')){errs.push(`Assess day ${a}: enter the ${nm.toLowerCase()} counts (out of 25).`);bad.push(...ks);}
    else if(sum!==25){errs.push(`${nm} counts add up to ${sum}, should be 25.`);bad.push(...ks);}
  }
  if(scIs24h(a)&&!v.chk1){errs.push(`Day ${a}: the 24Hr checks are due (at least check time 1).`);bad.push('chk1');}
  if(scIsCrop(a)&&(v.crop==null||v.crop==='')){errs.push(`Day ${a}: the crop count is due.`);bad.push('crop');}
  return {errs,bad};
}
// The values sent: blanks dropped, no cull reason without culls, range times dropped on a no-ranging day
function scClean(info,v){
  const o={};
  for(const [k,x] of Object.entries(v)){if(x==null||String(x).trim()==='')continue;o[k]=String(x).trim();}
  ['tempHigh','tempLow','humidity'].forEach(k=>{if(o[k]!=null&&isFinite(+o[k]))o[k]=String(Math.round(+o[k]));});   // whole numbers (21.5 → 22, 78.8 % → 79)
  if(!(parseInt(o.culled,10)>0))delete o.cullReason;
  if(!scIsFR(info.age)){['frOpen1','frClose1','frOpen2','frClose2','frNotes','noRange'].forEach(k=>delete o[k]);}
  if(o.noRange){['frOpen1','frClose1','frOpen2','frClose2'].forEach(k=>delete o[k]);if(!o.frNotes)o.frNotes='No ranging - max above 32°C';}
  return o;
}

// ── Missed days ──
// From the first day a card was applied (at most 14 days back) to yesterday: any shed-day without an applied card
function scMissed(){
  if(!sc.list||!sc.list.start)return [];
  const today=dateOnly(new Date());let from=scDay(sc.list.start);const lim=addDays(today,-14);if(!from||from<lim)from=lim;
  const out=[];
  for(let d=new Date(from);d<today;d=addDays(d,1)){
    const k=iso(d);scShedsOn(k).forEach(info=>{if(!(sc.list.cards||{})[scId(k,info.shed)])out.push({date:k,info});});
  }
  return out;
}

// ── Loading ──
async function scLoad(force){
  if(!skovFarm())return;
  if(!force&&(sc.listState==='loading'||(sc.list&&Date.now()-sc.listAt<60e3)))return;
  sc.listState='loading';
  const r=await skovCall('cardlist');
  if(r.status===200&&r.j&&r.j.cards){sc.list=r.j;sc.listAt=Date.now();sc.listState='ready';sc.listErr='';}
  else{sc.listState='error';sc.listErr=r.j&&/Unknown action/.test(r.j.error||'')?'Paste the updated farm-skov worker into Cloudflare first.':skovErrText(r);}
  scRerender();
}
async function scLoadClimate(){
  if(sc.climate&&Date.now()-sc.climateAt<30*60e3)return;
  sc.climateAt=Date.now();
  const r=await skovCall('climate',{from:iso(addDays(new Date(),-16))});
  if(r.status===200&&r.j&&r.j.tmax){sc.climate=r.j;sc.climateErr='';}else sc.climateErr=skovErrText(r);
  scRerender();
}
function scEnsure(){
  if(sc.listState==='idle'||(sc.list&&Date.now()-sc.listAt>5*60e3))setTimeout(()=>scLoad(),0);
  if(!skov.now&&typeof skovRefresh==='function'&&!skov.busy)setTimeout(()=>skovRefresh(false),0);
  else if(skov.now&&typeof skovLoadWater==='function'&&!skov.whist)setTimeout(skovLoadWater,0);
  if(!sc.climate&&!sc.climateErr)setTimeout(scLoadClimate,0);
  // a SKOV read with no temperatures (made before the worker asked SKOV's climate group): read again once
  if(skov.now&&skov.now.sheds&&!scNowHasClimate()&&!sc.nowForced&&!skov.busy){sc.nowForced=true;setTimeout(()=>skovRefresh(true).then(scRerender),0);}
}
function scNowHasClimate(){return Object.values(skov.now&&skov.now.sheds||{}).some(x=>x&&(x.tMax!=null||x.tMin!=null||x.hMax!=null||x.tAir!=null));}
function scRerender(){if(typeof activeTab!=='undefined'&&activeTab==='shedcard'&&!scTyping())render();else if(activeTab==='farmsettings'){const c=document.getElementById('scSetCard');if(c&&!scTyping())c.outerHTML=scSettingsHtml();}}
function scTyping(){const a=document.activeElement;return !!(a&&a.matches&&a.matches('input,select,textarea')&&a.closest('.sc-page,#scSetCard'));}

// ── Saving ──
async function scSave(cards,extra){
  const body=Object.assign({cards},extra||{});
  if(!sc.list||!sc.list.start){const first=cards.map(c=>c.date).sort()[0];if(first)body.start=first;}
  const r=await skovCall('cardsave',body);
  if(r.status===200&&r.j&&r.j.ok){
    sc.list=sc.list||{cards:{},marks:{}};sc.list.cards=sc.list.cards||{};sc.list.marks=r.j.marks||sc.list.marks||{};
    cards.forEach(c=>{sc.list.cards[scId(c.date,c.shed)]=c;delete sc.draft[scId(c.date,c.shed)];});
    if(body.start&&!sc.list.start)sc.list.start=body.start;
    if(body.defaults)sc.list.defaults=body.defaults;
    if(r.j.farmCode!=null)sc.list.farmCode=r.j.farmCode;
    return true;
  }
  sc.err=skovErrText(r);return false;
}
function scCardFor(info,dateKey,v){return {date:dateKey,shed:info.shed,batch:info.batch,entity:info.entity,age:info.age,values:scClean(info,v),at:Date.now()};}
async function scApply(){
  const k=sc.date,list=scShedsOn(k),info=list.find(x=>x.shed===sc.shed);if(!info)return;
  const v=scValues(info,k),chk=scCheck(info,v);
  if(chk.errs.length){sc.err=chk.errs.join(' ');sc.bad=chk.bad;render();return;}
  sc.busy='apply';sc.err='';sc.bad=[];render();
  const extra={};
  if(sc.mkUsual){const u={};['cullReason','clTank','clLine','envAM','envNoon','envPM','feed','waterAv','frOpen1','frClose1'].forEach(f=>{if(v[f])u[f]=v[f];});extra.defaults=Object.assign(scUsual(),u);sc.mkUsual=false;}
  const ok=await scSave([scCardFor(info,k,v)],extra);
  sc.busy='';
  if(ok){
    if(typeof pwActivity==='function')pwActivity('shedcard',`Shed card applied: Shed ${info.shed}, ${fmtShortNoYear(scDay(k))}`);
    const next=list.find(x=>x.shed>info.shed&&!(sc.list.cards||{})[scId(k,x.shed)])||list.find(x=>!(sc.list.cards||{})[scId(k,x.shed)]);
    showToast(`Shed ${info.shed} applied for ${fmtShortNoYear(scDay(k))}.`+(next?'':' All sheds done for this day.'));
    if(next)sc.shed=next.shed;
  }
  render();
}
// Catch up: apply every missed shed-day whose card passes the checks; the rest stay for you to open
async function scApplyMissed(onlyShed){
  const miss=scMissed().filter(m=>onlyShed==null||m.info.shed===onlyShed);
  const good=[],held=[];
  miss.forEach(m=>{const v=scValues(m.info,m.date),c=scCheck(m.info,v);if(c.errs.length)held.push(m);else good.push(scCardFor(m.info,m.date,v));});
  if(!good.length){showToast(held.length?'Each missed day still needs something — open it to finish.':'Nothing to apply.',!!held.length);return;}
  sc.busy='catch';render();
  const ok=await scSave(good);
  sc.busy='';
  if(ok){if(typeof pwActivity==='function')pwActivity('shedcard',`Shed cards applied for ${good.length} missed shed-day${good.length===1?'':'s'}`);
    showToast(`${good.length} missed card${good.length===1?'':'s'} applied.`+(held.length?` ${held.length} still need something.`:''));}
  render();
}

// ── The page ──
function scIcon(d,sz){return `<svg viewBox="0 0 24 24" width="${sz||16}" height="${sz||16}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;}
const SC_I={bars:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',prev:'<path d="M15 6l-6 6 6 6"/>',next:'<path d="M9 6l6 6-6 6"/>',cal:'<path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>',ok:'<path d="M5 12l5 5L20 7"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/>',warn:'<path d="M12 9v4M12 17h.01M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'};
function scStatus(k,info){
  const id=scId(k,info.shed),c=sc.list&&sc.list.cards&&sc.list.cards[id],m=sc.list&&sc.list.marks&&sc.list.marks[id]||{};
  if(!c)return {cls:'am',label:'To check',sub:scEdited(k,info.shed)?'edited · not applied':'SKOV filled · not applied',m};
  return {cls:'ok',label:'Done',sub:`PMTS ${m.pmts?'✓':'–'} iLeader ${m.ileader?'✓':'–'}`,m};
}
function scDueNote(a){
  const t=[];if(scIsWeigh(a))t.push('weigh day');if(scIsAssess(a))t.push('Assess');if(scIs24h(a))t.push('24Hr checks');if(scIsCrop(a))t.push('crop count');
  return t.join(' · ');
}
function renderShedCardPage(){return scPageInner()+(sc.glance?scGlanceHtml():'');}
function scPageInner(){
  scEnsure();
  const today=scToday();if(!sc.date||sc.date>today)sc.date=today;
  if(!skovFarm())return `<div class="sc-page"><div class="sc-empty">Connect ProdWise to your farm first (Settings › Sync &amp; cloud).</div></div>`;
  if(sc.listState==='error'&&!sc.list)return `<div class="sc-page">${scHeadHtml()}<div class="sc-empty">${escapeHtml(sc.listErr)}<button type="button" class="sc-btn" data-sc="reload" title="Ask again">Try again</button></div></div>`;
  if(!sc.list)return `<div class="sc-page">${scHeadHtml()}<div class="sc-empty">Loading the shed cards…</div></div>`;
  if(sc.catch)return `<div class="sc-page">${scHeadHtml()}${scCatchHtml()}</div>`;
  const list=scShedsOn(sc.date);
  if(!list.length)return `<div class="sc-page">${scHeadHtml()}${scMissBanner()}<div class="sc-empty">No shed has birds on ${escapeHtml(fmtShortNoYear(scDay(sc.date)))}.</div></div>`;
  if(!list.some(x=>x.shed===sc.shed)){const firstTodo=list.find(x=>!(sc.list.cards||{})[scId(sc.date,x.shed)]);sc.shed=(firstTodo||list[0]).shed;}
  const nav=list.map(x=>{const st=scStatus(sc.date,x),due=scDueNote(x.age);
    return `<button type="button" class="sc-shed${x.shed===sc.shed?' on':''}" data-sc-shed="${x.shed}" aria-pressed="${x.shed===sc.shed}" title="Shed ${x.shed} · day ${x.age}${x.batch?' · batch '+escapeAttr(x.batch):''}"><b>Shed ${x.shed}</b><span class="sc-chip ${st.cls}">${st.label}</span><small>day ${x.age}${due?' · '+escapeHtml(due):''} · ${escapeHtml(st.sub)}</small></button>`;}).join('');
  const pills=list.map(x=>{const st=scStatus(sc.date,x);return `<button type="button" class="sc-pill${x.shed===sc.shed?' on':''}" data-sc-shed="${x.shed}" aria-pressed="${x.shed===sc.shed}" title="Shed ${x.shed}">${x.shed}<small class="${st.cls}">${st.cls==='ok'?'done':'check'}</small></button>`;}).join('');
  return `<div class="sc-page">${scHeadHtml()}${scMissBanner()}${scCodeWarn()}
    <div class="sc-pills" role="group" aria-label="Sheds">${pills}</div>
    <div class="sc-grid"><nav class="sc-nav" aria-label="Sheds">${nav}<div class="sc-navnote">An empty shed (cleaned out, not placed) isn't listed.</div></nav>${scCardHtml(list.find(x=>x.shed===sc.shed))}</div></div>`;
}
function scHeadHtml(){
  const k=sc.date||scToday(),isToday=k===scToday();
  const read=skov.now&&skov.now.at?`<span class="sc-read" title="SKOV's last read">${'<i></i>'}SKOV read ${escapeHtml(fmtClock(skov.now.at))}</span>`:'';
  const code=scFarmCode();
  return `<div class="sc-head"><div class="sc-ht"><span class="sc-k">Tools › Daily shed card</span><h1>Daily shed card</h1></div>
    <div class="sc-date"><button type="button" class="sc-ib" data-sc="prev" aria-label="Day before" title="Day before">${scIcon(SC_I.prev)}</button>
      <label class="sc-dl" title="Pick a day"><span>${escapeHtml(scDay(k).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}))}${isToday?' · today':''}</span><input type="date" value="${k}" max="${scToday()}" data-sc-date aria-label="Day"></label>
      <button type="button" class="sc-ib" data-sc="next" aria-label="Next day" title="Next day" ${isToday?'disabled':''}>${scIcon(SC_I.next)}</button></div>
    <span class="sc-grow"></span><button type="button" class="sc-btn sc-glbtn" data-sc="glance" title="Dead and culls for every shed at once">${scIcon(SC_I.bars)}<span>All sheds mortality</span></button>${read}<span class="sc-meta">${code?`Farm code <b>${escapeHtml(code)}</b>`:'<button type="button" class="sc-link" data-pw-goset="shedcard" title="Set the PMTS farm code">Set the farm code</button>'}</span></div>`;
}
function scCodeWarn(){return scFarmCode()?'':`<div class="sc-note warn">${scIcon(SC_I.warn)}<span>Set your PMTS farm code (like WKIRI01) in <button type="button" class="sc-link" data-pw-goset="shedcard">Settings › Shed card filler</button>, so each card knows its PMTS record.</span></div>`;}
function scMissBanner(){
  const miss=scMissed();if(!miss.length)return '';
  const days=[...new Set(miss.map(m=>m.date))].sort();
  const names=days.map(k=>scDay(k).toLocaleDateString('en-GB',{weekday:'short',day:'numeric'})).join(', ');
  const dues=miss.filter(m=>scIsWeigh(m.info.age)||scIsAssess(m.info.age)).length;
  return `<div class="sc-miss">${scIcon(SC_I.cal,20)}<div><b>${days.length} day${days.length===1?'':'s'} not done · ${escapeHtml(names)}</b><span>SKOV has those days' figures.${dues?` ${dues} of them ${dues===1?'is a weigh or Assess day':'are weigh or Assess days'}.`:''}</span></div>
    <button type="button" class="sc-btn primary" data-sc="catch" title="Fill the missed days, oldest first">Catch up ${days.length} day${days.length===1?'':'s'}</button></div>`;
}
function scIn(key,v,o){
  o=o||{};const bad=(sc.bad||[]).includes(key);
  return `<input class="sc-box${bad?' bad':''}" ${o.id?`id="${o.id}"`:''} type="${o.type||'text'}" ${o.type==='time'?'':'inputmode="decimal"'} value="${escapeAttr(v==null?'':String(v))}" data-sc-f="${key}" ${o.ph?`placeholder="${escapeAttr(o.ph)}"`:''} ${o.dis?'disabled':''} aria-label="${escapeAttr(o.label||SC_LABEL[key]||key)}" title="${escapeAttr(o.title||o.label||SC_LABEL[key]||key)}">`;
}
function scSel(key,v,opts,label){return `<select class="sc-box" data-sc-f="${key}" aria-label="${escapeAttr(label)}" title="${escapeAttr(label)}">${opts.map(x=>`<option${x===v?' selected':''}>${escapeHtml(x)}</option>`).join('')}</select>`;}
function scSeg(key,v,label){return `<div class="sc-seg" role="group" aria-label="${escapeAttr(label)}">${['Yes','No'].map(x=>`<button type="button" class="${v===x?'on':''}" data-sc-seg="${key}|${x}" aria-pressed="${v===x}" title="${escapeAttr(label+': '+x)}">${x}</button>`).join('')}</div>`;}
function scAvgNow(id){const n=skov.now&&skov.now.sheds&&skov.now.sheds[String(id)];return !!(n&&n.tAvg!=null&&skov.now.day===scToday());}
function scCardHtml(info){
  const k=sc.date,v=scValues(info,k),a=info.age,id=scId(k,info.shed),applied=sc.list.cards&&sc.list.cards[id],st=scStatus(k,info);
  const isToday=k===scToday(),when=isToday?{mortality:'today so far',culled:'today so far',water:'L · last 24 h',tempHigh:scAvgNow(info.shed)?'°C · avg today':'°C · exp. 24 h',tempLow:'°C · exp. 24 h',humidity:'% · max 24 h'}:{mortality:'that day',culled:'that day',water:'L · full day',tempHigh:'°C · exp. that day',tempLow:'°C · exp. that day',humidity:'% · max that day'};
  const sk=scSkovFor(info.shed,k).v;
  const tiles=SC_SKOV_F.map(([f,l,u])=>{const changed=v[f]!==sk[f]&&!(v[f]==null&&sk[f]==null);
    return `<label class="sc-tile${changed?' chg':''}${(sc.bad||[]).includes(f)?' bad':''}" title="${escapeAttr(l+' — '+({mortality:'dead',culled:'culled',water:'water meter 1',tempHigh:isToday&&scAvgNow(info.shed)?'SKOV\'s average house temperature today':'max temperature as the birds feel it (experienced); the house max if SKOV has none',tempLow:'min temperature as the birds feel it (experienced)',humidity:'max humidity'}[f])+', '+(isToday?(f==='mortality'||f==='culled'?'today so far':'last 24 hours'):'that day')+(changed&&sk[f]!=null?` (SKOV said ${sk[f]})`:'')+'. Tap to change.')}"><span>${l}</span><input type="text" inputmode="decimal" value="${escapeAttr(v[f]==null?'':v[f])}" placeholder="–" data-sc-f="${f}" aria-label="${escapeAttr(l)}"><small>${changed&&sk[f]!=null?'SKOV '+escapeHtml(sk[f]):when[f]}</small></label>`;}).join('');
  const due=[];if(scIsWeigh(a+1)||scIsAssess(a+1))due.push(`Tomorrow (day ${a+1}): ${[scIsWeigh(a+1)?'weigh day':'',scIsAssess(a+1)?'Assess':''].filter(Boolean).join(' and ')}.`);
  const sec=(title,chip,body,cls)=>`<div class="sc-sec${cls?' '+cls:''}"><div class="sc-sech"><span class="sc-k">${title}</span>${chip?`<span class="sc-chip ${cls&&cls.includes('due')?'am':'gr'}">${chip}</span>`:''}</div>${body}</div>`;
  let extra='';
  if(scIsWeigh(a))extra+=sec('Weigh day','day '+a,`<div class="sc-f4"><div class="sc-fld"><label for="scWt">Weight (kg)</label>${scIn('weight',v.weight,{id:'scWt',ph:'type the weight'})}</div><p class="sc-help">${scWeightFor(info)?'From the in-yard weigh-in (shed scale).':'No in-yard weigh-in for this day in ProdWise — type it.'}</p></div>`,'due');
  if(scIsAssess(a))extra+=sec('Assess · 25 birds','due',`<div class="sc-f6">${['pad0','pad1','pad2','hock0','hock1','hock2'].map(f=>`<div class="sc-fld"><label>${SC_LABEL[f]}</label>${scIn(f,v[f],{ph:'–'})}</div>`).join('')}</div>`,'due');
  if(scIs24h(a))extra+=sec('24Hr checks','due',`<div class="sc-f4">${[1,2,3,4,5,6,7,8].map(n=>`<div class="sc-fld"><label>Check ${n}</label>${scIn('chk'+n,v['chk'+n],{type:'time',label:'Check time '+n})}</div>`).join('')}</div>`,'due');
  if(scIsCrop(a))extra+=sec('Crop count','due',`<div class="sc-f4"><div class="sc-fld"><label>Crop count %</label>${scIn('crop',v.crop)}</div></div>`,'due');
  if(scIsFR(a)){const nr=!!v.noRange;extra+=sec('Free range','from day 21',`<label class="sc-chk"><input type="checkbox" data-sc-cb="noRange" ${nr?'checked':''}> No ranging today (max above 32 °C)</label>
    <div class="sc-f4"><div class="sc-fld"><label>Range open</label>${scIn('frOpen1',v.frOpen1,{type:'time',dis:nr,label:'Range open 1'})}</div><div class="sc-fld"><label>Range close</label>${scIn('frClose1',v.frClose1,{type:'time',dis:nr,label:'Range close 1'})}</div>
    <div class="sc-fld"><label>Open again</label>${scIn('frOpen2',v.frOpen2,{type:'time',dis:nr,label:'Range open 2'})}</div><div class="sc-fld"><label>Close again</label>${scIn('frClose2',v.frClose2,{type:'time',dis:nr,label:'Range close 2'})}</div>
    <div class="sc-fld sc-wide"><label>Free range notes</label>${scIn('frNotes',v.frNotes,{label:'Free range notes'})}</div></div>`);}
  const marks=st.m||{};
  return `<section class="sc-card" aria-label="Shed ${info.shed} card">
    <div class="sc-ch"><h2>Shed ${info.shed}</h2><span class="sc-sub">day ${a} · ${escapeHtml(scDay(k).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}))}</span>
      <span class="sc-grow"></span><span class="sc-ent" title="PMTS record">${info.entity?`PMTS record <b>${escapeHtml(info.entity)}</b>`:`Batch <b>${escapeHtml(info.batch||'–')}</b>`}</span></div>
    ${sec('From SKOV',isToday?'today so far · last 24 h':'that day\'s figures',`<div class="sc-tiles">${tiles}</div>${!skov.now&&!skov.whist?`<p class="sc-help">${escapeHtml(skov.nowErr||'Reading SKOV…')}</p>`:''}${!isToday&&sc.climateErr?`<p class="sc-help">Temperatures for past days: ${escapeHtml(sc.climateErr)}</p>`:''}${isToday&&skov.now&&sc.nowForced&&!skov.busy&&sk.tempHigh==null&&sk.tempLow==null&&sk.humidity==null?`<p class="sc-help">SKOV sent no temperature or humidity for this shed${scNowHasClimate()?'':' (or any shed)'}. Type them in the boxes above.</p>`:''}`)}
    ${sec('You enter','usual values set · change only what\'s different',`<div class="sc-f4">
      <div class="sc-fld"><label for="scAm">Ammonia (ppm)</label>${scIn('ammonia',v.ammonia,{id:'scAm',ph:'not taken'})}</div>
      <div class="sc-fld"><label for="scCt">Chlorine tank (&gt;5 ppm)</label>${scIn('clTank',v.clTank,{id:'scCt'})}</div>
      <div class="sc-fld"><label for="scCl">Chlorine line (&gt;2 ppm)</label>${scIn('clLine',v.clLine,{id:'scCl'})}</div>
      <div class="sc-fld"><label>Cull reason${parseInt(v.culled,10)>0?'':' <em>(only sent with culls)</em>'}</label>${scSel('cullReason',v.cullReason,SC_CULL,'Cull reason')}</div>
      <div class="sc-fld"><label>Environment AM</label>${scSel('envAM',v.envAM,SC_ENV,'Environment AM')}</div>
      <div class="sc-fld"><label>Environment Noon</label>${scSel('envNoon',v.envNoon,SC_ENV,'Environment Noon')}</div>
      <div class="sc-fld"><label>Environment PM</label>${scSel('envPM',v.envPM,SC_ENV,'Environment PM')}</div>
      <div class="sc-fld sc-two"><div><label>Feed available</label>${scSeg('feed',v.feed,'Feed available')}</div><div><label>Water available</label>${scSeg('waterAv',v.waterAv,'Water available')}</div></div></div>`)}
    ${extra}
    ${sec('Litter','',`<label class="sc-chk" title="Tick on the days you hoe this shed. Saved straight away for the morning report's litter check; not sent to PMTS or iLeader."><input type="checkbox" data-sc-hoed="${info.shed}|${k}" ${(farmData&&farmData.hoed&&Array.isArray(farmData.hoed[String(info.shed)])&&farmData.hoed[String(info.shed)].includes(k))?'checked':''}> Hoed ${isToday?'today':'this day'}</label>`)}
    ${due.length?`<p class="sc-tom">${scIcon(SC_I.clock)}${escapeHtml(due.join(' '))}</p>`:''}
    ${sc.err?`<p class="sc-err" role="alert">${escapeHtml(sc.err)}</p>`:''}
    <div class="sc-foot"><span class="sc-sent">${applied?`Applied ${escapeHtml(fmtClock(applied.at))} · PMTS <b class="${marks.pmts?'ok':''}">${marks.pmts?'filled':'not filled'}</b> · iLeader <b class="${marks.ileader?'ok':''}">${marks.ileader?'filled':'not filled'}</b>`:'Not applied yet'}</span>
      <label class="sc-chk sc-mk" title="Next time, start every card with these chlorine, environment, feed, water, cull reason and range values"><input type="checkbox" data-sc="mkusual" ${sc.mkUsual?'checked':''}> Make these my usual values</label>
      <button type="button" class="sc-btn" data-sc="usual" title="Put back your usual values and SKOV's numbers">Usual values</button>
      <button type="button" class="sc-btn primary" data-sc="apply" ${sc.busy?'disabled':''} title="Save Shed ${info.shed}'s card for this day — the Shed card filler fills it into PMTS and iLeader">${sc.busy==='apply'?'Saving…':applied&&!scEdited(k,info.shed)?'Apply again · next shed':'Apply · next shed'}</button></div>
  </section>`;
}
// Catch up: missed days, shed by shed
function scCatchHtml(){
  const miss=scMissed();
  const back=`<button type="button" class="sc-btn" data-sc="catchoff" title="Back to the day's cards">${scIcon(SC_I.prev)} Back</button>`;
  if(!miss.length)return `<div class="sc-empty">No missed days. ${back}</div>`;
  const sheds=[...new Set(miss.map(m=>m.info.shed))].sort((a,b)=>a-b);
  if(!sheds.includes(sc.catchShed))sc.catchShed=sheds[0];
  const days=[...new Set(miss.map(m=>m.date))].sort();
  const tabs=sheds.map(s=>`<button type="button" class="sc-tab${s===sc.catchShed?' on':''}" data-sc-cshed="${s}" aria-pressed="${s===sc.catchShed}">Shed ${s} <i>${miss.filter(m=>m.info.shed===s).length}</i></button>`).join('');
  const rows=miss.filter(m=>m.info.shed===sc.catchShed).map(m=>{
    const v=scValues(m.info,m.date),c=scCheck(m.info,v),due=scDueNote(m.info.age);
    const cell=f=>`<td class="g">${v[f]!=null&&v[f]!==''?escapeHtml(v[f])+(f==='water'?' L':f.startsWith('temp')?' °C':f==='humidity'?' %':''):'<span class="sc-mut">–</span>'}</td>`;
    return `<tr class="${c.errs.length?'need':''}"><td><b>${escapeHtml(scDay(m.date).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}))}</b><small>day ${m.info.age}${m.info.batch?' · '+escapeHtml(m.info.batch):''}</small></td>
      ${['mortality','culled','water','tempHigh','tempLow','humidity'].map(cell).join('')}
      <td><input class="sc-box sc-sm" inputmode="decimal" value="${escapeAttr(v.ammonia||'')}" placeholder="–" data-sc-f="ammonia" data-sc-at="${m.date}|${m.info.shed}" aria-label="Ammonia ${escapeAttr(m.date)}"></td>
      <td>${escapeHtml(v.clTank||'–')} · ${escapeHtml(v.clLine||'–')}</td><td>${v.envAM===v.envNoon&&v.envNoon===v.envPM?escapeHtml(v.envAM||'–')+' ×3':'mixed'}</td>
      <td class="sc-dues">${due?escapeHtml(due):'<span class="sc-mut">—</span>'}</td>
      <td>${c.errs.length?`<button type="button" class="sc-chip bad" data-sc-open="${m.date}|${m.info.shed}" title="${escapeAttr(c.errs.join(' '))}">Open ›</button>`:'<span class="sc-chip am">Ready</span>'}</td></tr>`;}).join('');
  return `<div class="sc-cu"><div class="sc-cuh">${back}<div><h2>${days.length} day${days.length===1?'':'s'} not done</h2><span class="sc-help">Each day uses its own SKOV figures: that day's dead and culls, water midnight to midnight, its max/min experienced temp and max humidity.</span></div></div>
    <div class="sc-tabs" role="group" aria-label="Sheds">${tabs}</div>
    <div class="sc-tw"><table class="sc-t"><thead><tr><th>Day</th><th class="g">Dead</th><th class="g">Culls</th><th class="g">Water</th><th class="g">Max temp</th><th class="g">Min temp</th><th class="g">Humidity</th><th>Ammonia</th><th>Chlorine T · L</th><th>Environment</th><th>Due that day</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${sc.err?`<p class="sc-err" role="alert">${escapeHtml(sc.err)}</p>`:''}
    <div class="sc-foot"><span class="sc-help">Green columns are SKOV's · a blank ammonia is sent as "not taken" · "Open ›" days need something more.</span>
      <button type="button" class="sc-btn" data-sc="catchone" ${sc.busy?'disabled':''} title="Apply this shed's ready days">Apply Shed ${sc.catchShed} only</button>
      <button type="button" class="sc-btn primary" data-sc="catchall" ${sc.busy?'disabled':''} title="Apply every ready missed day, every shed">${sc.busy==='catch'?'Saving…':`Apply all ${days.length} day${days.length===1?'':'s'} · all sheds`}</button></div>
    <p class="sc-help">Then in PMTS, All sheds goes oldest first: Shed ${sheds[0]} ${escapeHtml(scDay(days[0]).toLocaleDateString('en-GB',{weekday:'short',day:'numeric'}))} → … A day that already has a PMTS record is opened, never made again.</p></div>`;
}

// ── Events ──
document.addEventListener('input',e=>{
  const f=e.target.closest&&e.target.closest('[data-sc-f]');if(!f||!f.closest('.sc-page'))return;
  const at=f.dataset.scAt;const [k,s]=at?at.split('|'):[sc.date,sc.shed];
  const id=scId(k,s);sc.draft[id]=sc.draft[id]||{};sc.draft[id][f.dataset.scF]=f.value;
  f.classList.remove('bad');
});
document.addEventListener('change',e=>{
  const f=e.target.closest&&e.target.closest('[data-sc-f]');
  if(f&&f.tagName==='SELECT'&&f.closest('.sc-page')){const id=scId(sc.date,sc.shed);sc.draft[id]=sc.draft[id]||{};sc.draft[id][f.dataset.scF]=f.value;render();return;}
  const cb=e.target.closest&&e.target.closest('[data-sc-cb]');
  if(cb){const id=scId(sc.date,sc.shed);sc.draft[id]=sc.draft[id]||{};sc.draft[id][cb.dataset.scCb]=cb.checked?'1':'';render();return;}
  const d=e.target.closest&&e.target.closest('[data-sc-date]');
  if(d&&d.value){sc.date=d.value>scToday()?scToday():d.value;sc.err='';sc.bad=[];render();return;}
  const mk=e.target.closest&&e.target.closest('[data-sc="mkusual"]');if(mk){sc.mkUsual=mk.checked;return;}
});
// the farm code box: Apply and Discard light up as you type (nothing is saved until Apply)
document.addEventListener('input',e=>{
  const cd=e.target.closest&&e.target.closest('[data-sc-code]');if(!cd)return;
  sc.codeDraft=cd.value;const dirty=cd.value.trim().toUpperCase()!==(sc.list&&sc.list.farmCode||'');
  const card=document.getElementById('scSetCard');if(!card)return;
  const ap=card.querySelector('[data-sc="codeapply"]'),di=card.querySelector('[data-sc="codediscard"]');if(ap)ap.disabled=!dirty||!!sc.keyBusy;if(di)di.disabled=!dirty;
});
document.addEventListener('click',e=>{
  if(sc.glance&&e.target.classList&&e.target.classList.contains('sc-gl-ov')){sc.glance=false;render();return;}
  const gs=e.target.closest('[data-sc-glshed]');if(gs){sc.shed=Number(gs.dataset.scGlshed);sc.glance=false;sc.err='';sc.bad=[];render();return;}
  const sh=e.target.closest('[data-sc-shed]');if(sh){sc.shed=Number(sh.dataset.scShed);sc.err='';sc.bad=[];render();return;}
  const sg=e.target.closest('[data-sc-seg]');if(sg){const [f,x]=sg.dataset.scSeg.split('|');const id=scId(sc.date,sc.shed);sc.draft[id]=sc.draft[id]||{};sc.draft[id][f]=x;render();return;}
  const cs=e.target.closest('[data-sc-cshed]');if(cs){sc.catchShed=Number(cs.dataset.scCshed);render();return;}
  const op=e.target.closest('[data-sc-open]');if(op){const [k,s]=op.dataset.scOpen.split('|');sc.date=k;sc.shed=Number(s);sc.catch=false;const info=scShedsOn(k).find(x=>x.shed===sc.shed);if(info){const c=scCheck(info,scValues(info,k));sc.err=c.errs.join(' ');sc.bad=c.bad;}render();window.scrollTo(0,0);return;}
  const b=e.target.closest('[data-sc]');if(!b)return;
  const a=b.dataset.sc;
  if(a==='mkusual')return;
  if(a==='glance'){sc.glance=true;render();setTimeout(()=>{const c=document.querySelector('.sc-gl [data-sc="glanceoff"]');if(c)c.focus();},0);return;}
  if(a==='glanceoff'){sc.glance=false;render();return;}
  if(a==='prev'||a==='next'){const d=addDays(scDay(sc.date||scToday()),a==='prev'?-1:1);if(iso(d)<=scToday())sc.date=iso(d);sc.err='';sc.bad=[];render();return;}
  if(a==='apply'){scApply();return;}
  if(a==='usual'){const id=scId(sc.date,sc.shed),info=scShedsOn(sc.date).find(x=>x.shed===sc.shed);delete sc.draft[id];
    // an applied card: start again from the usual values and SKOV (every field written, so the applied values don't show through)
    if(info&&sc.list&&sc.list.cards&&sc.list.cards[id]){const f=scBase(info,sc.date,true),d={};Object.keys(Object.assign({},sc.list.cards[id].values,f)).forEach(k=>{d[k]=f[k]==null?'':f[k];});sc.draft[id]=d;}
    sc.err='';sc.bad=[];render();return;}
  if(a==='hidekey'){sc.keyShown='';scRerenderSet();return;}
  if(a==='catch'){sc.catch=true;sc.err='';render();window.scrollTo(0,0);return;}
  if(a==='catchoff'){sc.catch=false;sc.err='';render();return;}
  if(a==='catchall'){scApplyMissed(null);return;}
  if(a==='catchone'){scApplyMissed(sc.catchShed);return;}
  if(a==='reload'){scLoad(true);return;}
  if(a==='mkkey'){scMakeKey();return;}
  if(a==='keyoff'){if(sc.keyBusy!=='sure'){sc.keyBusy='sure';scRerenderSet();return;}scKeyOff();return;}
  if(a==='copykey'){const k=sc.keyShown;try{navigator.clipboard.writeText(k).then(()=>showToast('Key copied.'),()=>showToast('Select the key and copy it.',true));}catch(er){showToast('Select the key and copy it.',true);}return;}
  if(a==='codeapply'){scApplyCode();return;}
  if(a==='codediscard'){sc.codeDraft=null;scRerenderSet();return;}
});

// ── Settings › Shed card filler ──
function scRerenderSet(){const c=document.getElementById('scSetCard');if(c)c.outerHTML=scSettingsHtml();}
async function scMakeKey(){
  sc.keyBusy='make';scRerenderSet();
  const r=await skovCall('cardkey',{});
  sc.keyBusy='';
  if(r.status===200&&r.j&&r.j.key){sc.keyShown=r.j.key;if(sc.list){sc.list.keyOn=true;sc.list.keyAt=Date.now();}if(typeof pwActivity==='function')pwActivity('shedcard','New key made for the Shed card filler');}
  else showToast(skovErrText(r),true);
  scRerenderSet();
}
async function scKeyOff(){
  sc.keyBusy='off';scRerenderSet();
  const r=await skovCall('cardkey',{off:true});
  sc.keyBusy='';sc.keyShown='';
  if(r.status===200){if(sc.list)sc.list.keyOn=false;showToast('The script key is off.');}else showToast(skovErrText(r),true);
  scRerenderSet();
}
async function scApplyCode(){
  const code=String(sc.codeDraft||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,16);
  sc.keyBusy='code';scRerenderSet();
  const r=await skovCall('cardsave',{cards:[],farmCode:code});
  sc.keyBusy='';
  if(r.status===200&&r.j&&r.j.ok){sc.list=sc.list||{cards:{},marks:{}};sc.list.farmCode=r.j.farmCode;sc.codeDraft=null;showToast(code?`Farm code ${code} saved.`:'Farm code cleared.');}
  else showToast(skovErrText(r),true);
  scRerenderSet();
}
function scSettingsHtml(){
  if(!skovFarm())return `<div class="settings-section" id="scSetCard"><p class="settings-section-desc">Connect ProdWise to your farm first (Settings › Sync &amp; cloud).</p></div>`;
  if(sc.listState==='idle')setTimeout(()=>scLoad(),0);
  const L=sc.list;
  const code=sc.codeDraft!=null?sc.codeDraft:(L&&L.farmCode||'');
  const dirty=sc.codeDraft!=null&&String(sc.codeDraft).trim().toUpperCase()!==(L&&L.farmCode||'');
  const keyPart=sc.keyShown?`<div class="sc-keybox"><span>Paste this key into the Shed card filler (it asks the first time). It's shown only now.</span><code class="sc-key" title="The key">${escapeHtml(sc.keyShown)}</code>
      <div class="ai-link-btns"><button type="button" class="set-btn primary" data-sc="copykey" title="Copy the key">Copy key</button><button type="button" class="set-btn" data-sc="hidekey" title="Hide the key">Done</button></div></div>`
    :`<div class="ai-link-btns"><button type="button" class="set-btn primary" data-sc="mkkey" ${sc.keyBusy?'disabled':''} title="${L&&L.keyOn?'Make a new key — the old one stops working':'Make the key the script uses to read your applied cards'}">${sc.keyBusy==='make'?'Making…':L&&L.keyOn?'Make a new key':'Make a key'}</button>
      ${L&&L.keyOn?`<button type="button" class="set-btn set-btn-danger${sc.keyBusy==='sure'?' on':''}" data-sc="keyoff" title="The script stops reading cards until you make a new key">${sc.keyBusy==='sure'?'Tap again to turn off':'Turn off'}</button>`:''}</div>`;
  return `<div class="settings-section" id="scSetCard"><div class="settings-section-head"><span class="settings-icon">${settingsIcon('key')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Shed card filler</h4></div></div>
    <p class="settings-section-desc">The Shed card filler script (Tampermonkey, on PMTS and iLeader) reads the cards you Apply on the Daily shed card page and fills the forms. You press Save there.</p>
    <div class="sc-setrow"><label for="scCode"><b>PMTS farm code</b><span>The start of your PMTS shed records, like <b>WKIRI01</b> in WKIRI01-2702-03.</span></label>
      <input id="scCode" class="sc-box" value="${escapeAttr(code)}" data-sc-code placeholder="WKIRI01" autocapitalize="characters" spellcheck="false" title="PMTS farm code"></div>
    <div class="ai-link-btns"><button type="button" class="set-btn primary" data-sc="codeapply" ${!dirty||sc.keyBusy?'disabled':''} title="Save the farm code">Apply</button><button type="button" class="set-btn" data-sc="codediscard" ${dirty?'':'disabled'} title="Keep the code you had">Discard</button></div>
    <div class="sc-setrow"><div><b>Script key</b><span>${L&&L.keyOn?`On since ${escapeHtml(fmtShortNoYear(new Date(L.keyAt)))}. It can only read applied cards and tick them as filled — nothing else.`:'Off. Make one, then paste it into the script.'}</span></div></div>
    ${keyPart}
    ${sc.listState==='error'?`<p class="settings-section-desc skv-err">${escapeHtml(sc.listErr)}</p>`:''}</div>`;
}

// ── All sheds mortality (v367, mockup board MortGlance): dead + culls for every shed on the page's day ──
const scNum=x=>x==null||String(x).trim()===''||!isFinite(+x)?null:Number(x);
// Dead + culls since placement up to the end of day k: SKOV's batch total today, else the sum of SKOV's daily history
function scBatchTotal(info,k){
  const id=String(info.shed);
  if(k===scToday()){const n=skov.now&&skov.now.sheds&&skov.now.day===k?skov.now.sheds[id]:null;const t=n?skovTotal(n):null;if(t!=null)return t;return info.ref&&info.ref.mortality!=null?Math.max(0,Number(info.ref.mortality)||0):null;}
  const W=skov.whist||{},D=W.dead&&W.dead[id],C=W.culled&&W.culled[id];if(!D&&!C)return null;
  let t=0,any=false;for(let d=new Date(info.placed);iso(d)<=k;d=addDays(d,1)){const x=iso(d),a=D&&D[x],b=C&&C[x];if(a!=null){t+=Number(a)||0;any=true;}if(b!=null){t+=Number(b)||0;any=true;}}
  return any?t:null;
}
function scGlanceRows(k){
  const y=iso(addDays(scDay(k),-1)),onY=scShedsOn(y);
  return scShedsOn(k).map(info=>{
    const v=scValues(info,k),d=scNum(v.mortality),c=scNum(v.culled);
    const yi=onY.find(x=>x.shed===info.shed);let yt=null;
    if(yi){const vy=scValues(yi,y),a=scNum(vy.mortality),b=scNum(vy.culled);if(a!=null||b!=null)yt=(a||0)+(b||0);}
    const placed=info.ref?Number(info.ref.initialPopulation)||0:0,bt=scBatchTotal(info,k);
    return {info,d,c,t:d==null&&c==null?null:(d||0)+(c||0),yt,bt,placed,pct:placed&&bt!=null?bt/placed*100:null,applied:!!(sc.list&&sc.list.cards&&sc.list.cards[scId(k,info.shed)])};
  });
}
function scGlanceHtml(){
  const k=sc.date||scToday(),isToday=k===scToday(),rows=scGlanceRows(k);
  const n=x=>x==null?'–':Number(x).toLocaleString('en-US'),max=Math.max(0,...rows.map(r=>r.t||0));
  const sum=f=>{const xs=rows.map(r=>r[f]).filter(x=>x!=null);return xs.length?xs.reduce((a,b)=>a+b,0):null;};
  const pr=rows.filter(r=>r.placed&&r.bt!=null),fp=pr.length?pr.reduce((a,r)=>a+r.bt,0)/pr.reduce((a,r)=>a+r.placed,0)*100:null;
  const when=isToday?`dead and culls today so far${skov.now&&skov.now.at&&skov.now.day===k?' · SKOV read '+fmtClock(skov.now.at):''}`:'dead and culls that day';
  const body=rows.map(r=>{const top=max>0&&r.t===max;
    return `<tr class="${top?'top':''}" data-sc-glshed="${r.info.shed}" tabindex="0" title="Open Shed ${r.info.shed}'s card"><td><b>Shed ${r.info.shed}</b></td><td>${r.info.age}</td><td>${n(r.d)}</td><td>${n(r.c)}</td>
      <td class="sc-gl-today"><span class="sc-gl-bar" style="width:${r.t?Math.max(4,Math.round(r.t/max*96)):0}px"></span>${top?`<b>${n(r.t)}</b>`:n(r.t)}</td><td>${n(r.yt)}</td><td>${n(r.bt)}</td><td>${r.pct==null?'–':r.pct.toFixed(2)+'%'}</td>
      <td><span class="sc-chip ${r.applied?'ok':'gr'}">${r.applied?'Applied':'Not yet'}</span></td></tr>`;}).join('');
  const done=rows.filter(r=>r.applied).length;
  return `<div class="sc-gl-ov"><section class="sc-gl" role="dialog" aria-modal="true" aria-label="All sheds mortality">
    <div class="sc-gl-head"><div><b>All sheds mortality</b><span>${escapeHtml(scDay(k).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}))} · ${escapeHtml(when)}</span></div>
      <button type="button" class="sc-btn" data-sc="glanceoff" title="Close (Esc)">Close</button></div>
    ${rows.length?`<div class="sc-gl-scroll"><table class="sc-gl-t"><thead><tr><th>Shed</th><th>Day</th><th>Dead</th><th>Culls</th><th class="l">${isToday?'Today':'That day'}</th><th>Day before</th><th>Batch total</th><th title="Batch total ÷ birds placed">% of placed</th><th>Card</th></tr></thead>
      <tbody>${body}<tr class="tot"><td>Farm</td><td></td><td>${n(sum('d'))}</td><td>${n(sum('c'))}</td><td class="l">${n(sum('t'))}</td><td>${n(sum('yt'))}</td><td>${n(sum('bt'))}</td><td>${fp==null?'–':fp.toFixed(2)+'%'}</td><td>${done} of ${rows.length}</td></tr></tbody></table></div>`
      :`<p class="sc-gl-empty">No shed has birds on this day.</p>`}
    <p class="sc-gl-foot">The highest ${isToday?'today':'that day'} is in amber. Click a shed to open its card. Batch total = dead + culls since placement (SKOV). % of placed = batch total ÷ birds placed.</p>
  </section></div>`;
}
document.addEventListener('keydown',e=>{
  if(!sc.glance||typeof activeTab==='undefined'||activeTab!=='shedcard')return;
  if(e.key==='Escape'){sc.glance=false;render();return;}
  if((e.key==='Enter'||e.key===' ')&&e.target.closest&&e.target.closest('[data-sc-glshed]')){e.preventDefault();e.target.closest('[data-sc-glshed]').click();}
});
