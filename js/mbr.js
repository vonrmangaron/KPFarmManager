// Shed Population and Shed Donor (2026-12-28, the user: 'can we do the shed population and shed donor in ileader as well'):
// one population record per placed shed and one donor record per donor on its docket, from the shed's Setup tab. They need
// Shed card filler v9.6 and the matching farm-skov, so they wait until both are in place.
// iLeader Master Batch Record from ProdWise (2026-12-17, board BatchRecord). The office computer's Send also puts these into
// iLeader's Master Batch Record: received feed loads (Delivery) and pickups
// with the kill sheet's weight. The user's rules: only a load ticked Received; only the official (kill sheet) weight, never
// an estimate; feed / water / catch times are never touched; one load = one record (its sheds and silos ticked); Age is
// a must; ProdWise is right, but an iLeader record that differs is only changed when the manager taps Update iLeader.
// The script reports what the batch record holds (seen), so "in iLeader" here = in that list (a load by its docket,
// a pickup by shed + date). Week end stock is not put in iLeader (the user, 2026-12-17).

const MB_FT={starter:'STARTER CC',grower:'GROWER',finisher:'FINISHER',withdrawal:'WITHDRAWAL'};
const mb={seen:null,upd:{},at:0,hash:'',busy:'',open:null};   // open: null = by itself (folded when all is in iLeader)

const mbGroupSheds=g=>[2*g-1,2*g];
const mbIdxList=v=>(Array.isArray(v)?v:[v]).map(Number).filter(n=>n>=1&&n<=3);
// a farm silo number → its pair and its place in the pair
function mbSiloPlace(n){for(let g=1;g<=4;g++)for(let i=1;i<=3;i++)if(siloNumber(g,i)===n)return {g,i};return null;}
const mbLoadGroups=l=>Object.entries(l.splitKg||{}).filter(([,v])=>Number(v)>0).map(([g])=>Number(g)).filter(g=>g>=1&&g<=4).sort((a,b)=>a-b);
function mbLoadSilos(l){
  const out=[];mbLoadGroups(l).forEach(g=>mbIdxList((l.siloFor||{})[g]).forEach(i=>out.push(siloNumber(g,i))));
  return [...new Set(out)].sort((a,b)=>a-b);
}
const mbIsoOf=d=>{try{return iso(dateOnly(d));}catch(e){return '';}};
const mbLoadId=l=>'L'+String(l.docket||'').replace(/[^A-Za-z0-9]/g,'').slice(0,30);

// ── Every running batch (2026-12-28, the user: 'whatever batch is open should send both batches. most of the time I am on
// the old batch file') ── The open batch is farmData as always. The others are read from their cloud files (mb.oth: key →
// { p: the file, at, seen, upd }) and looked at with bcWith, the same swap Batch Compare uses, so every rule below is the same.
// Needs farm-skov mbv 3 and script v9.9; before that only the open batch goes, as it used to.
mb.oth=mb.oth||{};mb.ctx='';
const mbCur=()=>mb.ctx||String(currentBatchKey()||'');
const mbBoth=()=>(mb.wv||0)>=3&&mbVer()>=909&&/^[A-Za-z0-9_-]{1,20}$/.test(String(currentBatchKey()||''));
const MB_OLD_DAYS=21;   // kill sheets can come in after the last shed is empty
function mbOtherKeys(){
  if(typeof pwRunOthers==='undefined'||pwRunFarm!==syncFarmName)return [];
  const cur=String(currentBatchKey()||'').toLowerCase(),t=dateOnly(new Date());
  return pwRunOthers.filter(o=>String(o.key).toLowerCase()!==cur&&/^[A-Za-z0-9_-]{1,20}$/.test(String(o.key))).filter(o=>{const s=pwBatchSummary(o.key,o.sheds);return s.firstPlace&&s.firstPlace<=t&&(s.running||(s.lastOut&&s.lastOut>=addDays(t,-MB_OLD_DAYS)));}).map(o=>String(o.key)).sort((a,b)=>compareBatchKeys(b,a));
}
const mbOthers=()=>mbBoth()?mbOtherKeys().filter(k=>mb.oth[k]&&mb.oth[k].p):[];
// Their files: read again after 5 minutes, and always for a Send. false = one couldn't be read
async function mbLoadOthers(force){
  if(!mbBoth())return true;let ok=true;
  for(const k of mbOtherKeys()){
    const o=mb.oth[k]||(mb.oth[k]={p:null,at:0,seen:null,upd:{}});if(!force&&o.p&&Date.now()-o.at<5*60e3)continue;
    try{const r=await fetch(buildBatchUrl(syncFarmName,k),{cache:'no-store'}),j=r.ok?await r.json():null,p=j&&j.data;
      if(p&&p.farmData&&Array.isArray(p.farmData.sheds)){o.p=p;o.at=Date.now();}else ok=false;}catch(e){ok=false;}
  }
  return ok;
}
// Run fn as if batch k were open (nothing async in fn)
function mbIn(k,fn){
  const o=mb.oth[k],was=[mb.seen,mb.upd,mb.ctx];
  try{mb.seen=o.seen;mb.upd=o.upd||{};mb.ctx=k;return bcWith(o.p,fn);}finally{[mb.seen,mb.upd,mb.ctx]=was;}
}
// What a run calls an item of the batch being looked at: "2703:H1", or just "H1" in an older run
const mbRid=(run,id)=>{const f=mbCur()+':'+id;return run&&(run.mb||[]).includes(f)?f:mb.ctx?'':id;};
const mbPart=id=>{const i=String(id).indexOf(':');return i<0?['',String(id)]:[id.slice(0,i),id.slice(i+1)];};
const mbIdName=id=>{const [b,x]=mbPart(id),t=x[0]==='H'?`Shed ${x.slice(1)} population`:x[0]==='D'?`Shed ${x.slice(1).split('_')[0]} donor`:x[0]==='L'?'Docket '+x.slice(1):x[0]==='P'?`Pickup Shed ${x.split('_')[1]}`:`Stock Silo ${x.split('_')[1]}`;return {b,x,t};};
// Everything Send sends, every running batch
function mbSendAll(){
  if(!mbBoth())return mbToSend();const k=String(currentBatchKey());
  return [...mbToSend().map(id=>k+':'+id),...mbOthers().flatMap(b=>mbIn(b,mbToSend).map(id=>b+':'+id))];
}
// The office's answer: what iLeader holds for each batch
function mbTake(j){
  mb.wv=Number(j.mbv)||0;mb.at=Date.now();const cur=String(currentBatchKey()||''),m=j.mb;mb.srv=m&&m.batch||'';
  const s=(j.mbs||{})[cur];
  if(mbBoth()&&s){mb.seen=s.seen||null;mb.upd=s.upd||{};}
  else{mb.seen=m&&m.seen&&(!m.seen.batch||m.seen.batch===cur)?m.seen:null;mb.upd=m&&m.upd||{};}
  Object.entries(j.mbs||{}).forEach(([k,x])=>{if(k===cur)return;const o=mb.oth[k]||(mb.oth[k]={p:null,at:0});o.seen=x.seen||null;o.upd=x.upd||{};});
  if(mbBoth())mbLoadOthers().then(()=>scRunRender()).catch(()=>{});
}
// The other batches in the panel: one line each, with what the next Send puts in
function mbOtherHtml(run){
  const cur=String(currentBatchKey()||'');
  return mbOthers().map(k=>mbIn(k,()=>{
    const its=mbItems(),todo=mbToSend(),bad=its.filter(it=>{const r=(run&&(run.res||{}).mbr||{})[mbRid(run,it.id)];return r&&!r.ok;}).length,open=mbPlaced().filter(p=>!p.ok);
    const T=its.filter(it=>todo.includes(it.id)),name=it=>it.k==='pop'?`Shed ${it.shed} population`:it.k==='don'?`Shed ${it.shed} donor ${it.flock}`:it.k==='pick'?`Pickup Shed ${it.shed} (${mbDmy(it.date)})`:`Docket ${it.docket}`;
    const list=!mb.seen?'Not checked yet: Send reads iLeader first and only puts in what is missing':T.slice(0,6).map(name).join(', ')+(T.length>6?` and ${T.length-6} more`:'');
    return `<div class="mb mb-min mb-oth"><span class="sc-chip ${todo.length||open.length?'am':'ok'}">${todo.length?`Batch ${escapeHtml(k)} record: ${todo.length} to send`:open.length?`Batch ${escapeHtml(k)} record`:`✓ Batch ${escapeHtml(k)} record up to date`}</span><span class="mb-sum">${escapeHtml(list)}${open.length?`${list?' · ':''}${open.map(p=>`Shed ${p.s.id} docket not finished: ${p.miss.join(', ')}`).map(escapeHtml).join(' · ')}`:''}${bad?` · ${bad} stopped in the last run`:''}</span><span class="sc-grow"></span><button type="button" class="sc-link" data-switch-batch="${escapeAttr(k)}" data-then-tab="shedcard" title="Open batch ${escapeAttr(k)} to see every record. You don't need to for Send: it does both batches (batch ${escapeAttr(cur)} is saved first)">Open ${escapeHtml(k)}</button></div>`;
  })).join('');
}

// What ProdWise would put in the batch record (this batch)
function mbItems(){
  const out=[],today=iso(dateOnly(new Date()));
  // feed: loads ticked Received (they have the docket and the docket's weight)
  (typeof farmLoads!=='undefined'&&farmLoads||[]).forEach(l=>{
    if(!l||!l.received||!String(l.docket||'').trim()||!(Number(l.actualKg)>0)||!l.date)return;
    const gs=mbLoadGroups(l),silos=mbLoadSilos(l),d=mbIsoOf(l.date);
    if(!gs.length||!silos.length||!MB_FT[l.feedType]||d>today)return;
    out.push({id:mbLoadId(l),k:'feed',type:'Delivery',date:d,docket:String(l.docket).trim(),ft:MB_FT[l.feedType],kg:Math.round(Number(l.actualKg)),sheds:gs.flatMap(mbGroupSheds),silos,load:String(l.id)});
  });
  // placement: only a finished docket, never the default bird count
  mbPlaced().forEach(({s,d,ok})=>{if(!ok)return;const date=mbIsoOf(s.placementDate),shed=Number(s.id);
    out.push({id:'H'+shed,k:'pop',date,shed,docket:d.no,birds:Math.round(dkStats(d).birds)});
    d.donors.filter(x=>(x.birds||0)>0).forEach(x=>out.push({id:'D'+shed+'_'+String(x.id).replace(/[^A-Za-z0-9]/g,'').slice(0,30),k:'don',date,shed,flock:x.flock,birds:Math.round(x.birds),g:Math.round(x.docG*10)/10,wk:Math.round(x.ageWk)}));});
  // (week end stock is not put in iLeader: the user, 2026-12-17)
  // pickups with the kill sheet's weight (never an estimate)
  ((farmData&&farmData.sheds)||[]).forEach(s=>{
    (s.pickups||[]).forEach(p=>{
      if(!p||!p.date||!(Number(p.birds)>0)||!(Number(p.totalWeightKg)>0)||p.weightEstimated)return;
      const d=mbIsoOf(p.date);if(d>today)return;
      out.push({id:'P'+d.replace(/-/g,'')+'_'+s.id,k:'pick',date:d,shed:Number(s.id),birds:Math.round(Number(p.birds)),kg:Math.round(Number(p.totalWeightKg)),age:ageInDays(s,dateOnly(p.date)),fin:!!p.isFinal});
    });
  });
  return out.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
}
// Sheds placed by today: ok = the docket has its number and every donor its name, birds, weight and age
function mbPlaced(){
  if(typeof dkNorm!=='function')return [];const today=iso(dateOnly(new Date()));
  return ((farmData&&farmData.sheds)||[]).filter(s=>s.placementDate&&mbIsoOf(s.placementDate)<=today).map(s=>{
    const d=dkNorm(s.docket),r=d.donors.filter(x=>(x.birds||0)>0),miss=[];
    if(!d.no)miss.push('docket number');if(!r.length)miss.push('donors');else{if(r.some(x=>!x.flock))miss.push('donor name');if(r.some(x=>!(x.docG>0)))miss.push('DOC weight');if(r.some(x=>!(x.ageWk>0)))miss.push('donor age');}
    return {s,d,miss,ok:!miss.length};});
}
// Which iLeader donor record is which donor of ProdWise, for one shed: the same name, else a name typed differently with the
// same birds (only when just one fits). The script v9.6 has the same rule.
function mbDonMap(want,have){
  const n = x => String(x == null ? '' : x).trim().toLowerCase(), out = {}, used = new Set();
  const take = (it, c) => { if (c && !out[it.id]) { out[it.id] = c; used.add(c.k); } };
  const left = f => have.filter(x => !used.has(x.k) && f(x)), todo = () => want.filter(it => !out[it.id]);
  todo().forEach(it => take(it, left(x => n(x.flock) === n(it.flock) && x.birds === it.birds)[0]));
  todo().forEach(it => take(it, left(x => n(x.flock) === n(it.flock))[0]));
  const names = new Set(want.map(it => n(it.flock)));
  todo().forEach(it => { const c = left(x => x.birds === it.birds && !names.has(n(x.flock))); if (c.length === 1 && todo().filter(q => q.birds === it.birds).length === 1) take(it, c[0]); });
  return out;
}
// ProdWise keeps the worker's copy up to date (written only when something changed: free-plan writes)
async function mbPublish(force){
  if(typeof skovFarm!=='function'||!skovFarm())return;
  if(mbBoth())return mbPublishAll(force);
  const items=mbItems().map(({load,fin,...x})=>x),batch=String(currentBatchKey()||''),body=JSON.stringify({batch,items});
  let h=0;for(let i=0;i<body.length;i++)h=(h*31+body.charCodeAt(i))|0;
  const key='pw_mb_hash_'+skovFarm(),was=(()=>{try{return localStorage.getItem(key);}catch(e){return null;}})();
  if(!force&&was===String(h))return;
  // The office copy is for one batch, and a copy of another batch throws away what was read from iLeader. Only looking at
  // another batch (the next one, or a past one) must not do that; Send (force) does change it over. (2026-12-23, the user:
  // the feed loads said 'Not checked' after they had been saved)
  if(!force&&mb.srv&&mb.srv!==batch)return;
  const r=await skovCall('mbsave',{batch,items});
  if(r.status===200){mb.srv=batch;try{localStorage.setItem(key,String(h));}catch(e){}}
}

// Each batch has its own office copy: the open one when it changed, all of them for a Send. false = one didn't go
async function mbPublishAll(force){
  let ok=true;mb.pubErr='';const cur=String(currentBatchKey());
  for(const k of [cur,...(force?mbOthers():[])]){
    const strip=()=>mbItems().map(({load,fin,...x})=>x),items=k===cur?strip():mbIn(k,strip),body=JSON.stringify({batch:k,items});
    let h=0;for(let i=0;i<body.length;i++)h=(h*31+body.charCodeAt(i))|0;
    const key=`pw_mb_hash3_${skovFarm()}_${k}`,was=(()=>{try{return localStorage.getItem(key);}catch(e){return null;}})();
    if(!force&&was===String(h))continue;
    const r=await skovCall('mbsave',{batch:k,items,v:3});
    if(r.status===200){try{localStorage.setItem(key,String(h));}catch(e){}}
    else{ok=false;mb.pubErr=r.status===413?`Batch ${k}'s record is too big for the worker in Cloudflare. Paste the updated farm-skov worker, then tap Send again.`:`Batch ${k}'s record didn't reach the office: ${skovErrText(r)}`;}
  }
  return ok;
}

// A docket (or a pickup's date) corrected in ProdWise is still the same iLeader record, so Send edits it (2026-12-22, the
// user: 'it made a new delivery entry, it did not edit the last one'). Same rule as the script v9.5: everything else is the
// same, and ProdWise has nothing for what iLeader shows. More than one that fits = not guessed.
const mbSameLoad=(it,x)=>x.type==='Delivery'&&x.date===it.date&&x.ft===it.ft&&Math.abs((x.kg||0)-it.kg)<=0.5;
const mbSamePick=(it,x)=>x.shed===it.shed&&x.birds===it.birds&&Math.abs((x.kg||0)-it.kg)<=0.5;
// iLeader records that no ProdWise load / pickup has
function mbOrphans(k){
  const s=mb.seen;if(!s)return [];const have=new Set(mbItems().filter(x=>x.k===k).map(x=>k==='pick'?x.shed+'|'+x.date:x.docket));
  return k==='pick'?(s.pick||[]).filter(x=>!have.has(x.shed+'|'+x.date)):(s.feed||[]).filter(x=>x.type==='Delivery'&&!have.has(x.docket));
}
function mbMoved(it){const c=mbOrphans(it.k).filter(x=>it.k==='pick'?mbSamePick(it,x):mbSameLoad(it,x));return c.length===1?c[0]:null;}
// The same load / pickup twice in iLeader: ours is there, and so is one with a docket / date ProdWise doesn't have
function mbTwice(){
  const s=mb.seen;if(!s)return [];const out=[];
  ['feed','pick'].forEach(k=>{const o=mbOrphans(k);if(!o.length)return;
    mbItems().filter(x=>x.k===k).forEach(it=>{const own=k==='pick'?(s.pick||[]).some(x=>x.shed===it.shed&&x.date===it.date):(s.feed||[]).some(x=>x.docket===it.docket);
      if(own)o.filter(x=>k==='pick'?mbSamePick(it,x):mbSameLoad(it,x)).forEach(x=>{if(!out.some(q=>q.x===x))out.push({it,x});});});});
  return out;
}
// An office script older than 9.5 would add a corrected docket again: those wait until it's updated
function mbOldScript(){const o=typeof sc!=='undefined'&&sc.run&&sc.run.office||{},v=String((o.ileader&&o.ileader.ver)||(o.pmts&&o.pmts.ver)||'');if(!v)return false;const [a,b]=v.split('.').map(Number);return a<9||(a===9&&(b||0)<5);}
const mbVer=()=>{const o=typeof sc!=='undefined'&&sc.run&&sc.run.office||{},[a,b]=String((o.ileader&&o.ileader.ver)||(o.pmts&&o.pmts.ver)||'0').split('.').map(Number);return a*100+(b||0);};
const mbIsPl=it=>it.k==='pop'||it.k==='don';
// placement records wait for the new worker and script; an older script would not know what they are
const mbPlHeld=()=>(mb.wv||0)<2?'worker':mbVer()<906?'script':'';
const mbHeld=it=>{if(mbIsPl(it))return !!mbPlHeld();const x=mbFind(it);return !!x&&(it.k==='pick'?x.date!==it.date:it.type==='Delivery'&&x.docket!==it.docket)&&mbOldScript();};
// what the batch record holds for an item (null = not in it; undefined = not checked yet)
function mbFind(it){
  const s=mb.seen;if(!s)return undefined;
  if(it.k==='pop')return s.pop?s.pop.find(x=>x.shed===it.shed)||null:undefined;
  if(it.k==='don')return s.don?mbDonMap(mbItems().filter(x=>x.k==='don'&&x.shed===it.shed),s.don.filter(x=>x.shed===it.shed))[it.id]||null:undefined;
  if(it.k==='pick')return (s.pick||[]).find(x=>x.shed===it.shed&&x.date===it.date)||mbMoved(it);
  if(it.type==='Delivery')return (s.feed||[]).find(x=>x.docket===it.docket)||mbMoved(it);
  return (s.feed||[]).find(x=>x.type===it.type&&x.date===it.date&&(x.silos||[]).join()===it.silos.join())||null;
}
function mbExtraDon(items){
  if(!mb.seen||!mb.seen.don)return [];
  return mbPlaced().filter(p=>p.ok).flatMap(p=>{const id=Number(p.s.id),h=mb.seen.don.filter(x=>x.shed===id),m=new Set(Object.values(mbDonMap(items.filter(x=>x.k==='don'&&x.shed===id),h)).map(x=>x.k));return h.filter(x=>!m.has(x.k));});
}
const mbList=a=>(a||[]).join(', ');
const mbDay=d=>{const x=scDay(d);return x?x.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}):d;};
const mbDmy=d=>d?`${d.slice(8,10)}/${d.slice(5,7)}`:'';
function mbDiff(it,x){
  const o=[];
  if(it.k==='pop'){if(x.docket!==it.docket)o.push(['Docket',x.docket||'none',it.docket]);if(x.date!==it.date)o.push(['Placed',mbDmy(x.date),mbDmy(it.date)]);if(x.birds!==it.birds)o.push(['Stock number',x.birds,it.birds]);return o;}
  if(it.k==='don'){if(String(x.flock||'').trim().toLowerCase()!==it.flock.trim().toLowerCase())o.push(['Donor',x.flock||'none',it.flock]);if(x.birds!==it.birds)o.push(['Numbers',x.birds,it.birds]);if(Math.abs((x.g||0)-it.g)>0.04)o.push(['Weight',(x.g||0)+' g',it.g+' g']);if(x.wk!==it.wk)o.push(['Age',(x.wk??'none')+' wk',it.wk+' wk']);return o;}
  if(it.k==='pick'){if(x.date!==it.date)o.push(['Date',mbDmy(x.date),mbDmy(it.date)]);if(x.birds!==it.birds)o.push(['Live birds',x.birds,it.birds]);if(Math.abs((x.kg||0)-it.kg)>0.5)o.push(['Live weight',x.kg,it.kg]);if(it.age!=null&&x.age!==it.age)o.push(['Age',x.age,it.age]);return o;}
  if(it.type==='Delivery'&&x.docket!==it.docket)o.push(['Docket',x.docket,it.docket]);
  if(mbList(x.sheds)!==mbList(it.sheds))o.push(['Sheds',mbList(x.sheds),mbList(it.sheds)]);
  if(mbList(x.silos)!==mbList(it.silos))o.push(['Silos',mbList(x.silos),mbList(it.silos)]);
  if(x.date!==it.date)o.push(['Date',mbDmy(x.date),mbDmy(it.date)]);
  if(x.ft!==it.ft)o.push(['Feed',x.ft,it.ft]);
  if(Math.abs((x.kg||0)-it.kg)>0.5)o.push(['Amount',x.kg,it.kg]);
  return o;
}
// What Send sends: items not in the batch record yet, plus the ones you asked to update
// ProdWise is the record (the user: 'should always follows prodwise'): one that differs in iLeader is changed on Send
const mbDiffers=it=>{const x=mbFind(it);return !!x&&mbDiff(it,x).length>0;};
function mbToSend(){
  const items=mbItems(),checked=!!mb.seen;
  return items.filter(it=>!mbHeld(it)&&(mb.upd[it.id]||(checked&&mbFind(it)!==undefined?mbFind(it)===null||mbDiffers(it):true))).map(it=>it.id);
}

// Fix a load's silos before Send (the user: fix them here, it changes the load in ProdWise too). Only silos within the
// load's own sheds: moving a load to other sheds is done in Compare feed.
function mbSetSilos(loadId,text){
  const l=(farmLoads||[]).find(x=>String(x.id)===String(loadId));if(!l)return;
  const want=[...new Set(String(text||'').split(/[^0-9]+/).map(Number).filter(n=>n>0))];
  if(!want.length){showToast('Type the silo numbers, like 8, 11.',true);scRunRender();return;}
  const gs=mbLoadGroups(l),by={};
  for(const n of want){const p=mbSiloPlace(n);if(!p||!gs.includes(p.g)){showToast(`Silo ${n} isn't one of this load's sheds (${gs.flatMap(mbGroupSheds).join(', ')}). Move the load in Compare feed.`,true);scRunRender();return;}(by[p.g]=by[p.g]||[]).push(p.i);}
  const miss=gs.filter(g=>!by[g]);
  if(miss.length){showToast(`Give Sheds ${miss.flatMap(mbGroupSheds).join(', ')} a silo too (this load goes there).`,true);scRunRender();return;}
  l.siloFor=Object.assign({},l.siloFor);gs.forEach(g=>{const a=by[g].sort((x,y)=>x-y);l.siloFor[g]=a.length===1?a[0]:a;});
  saveFarmLoads();if(typeof schedulePush==='function')schedulePush();
  if(typeof pwActivity==='function')pwActivity('feed',`Docket ${l.docket}: silos set to ${want.sort((a,b)=>a-b).join(', ')} (for iLeader)`);
  showToast(`Docket ${l.docket}: silos ${want.sort((a,b)=>a-b).join(', ')}.`);
  mbPublish();scRunRender();if(typeof render==='function')try{render();}catch(e){}
}
async function mbSetUpd(ids,on){
  mb.busy='upd';scRunRender();
  const r=await skovCall('mbupd',mbBoth()?{ids,on,v:3,batch:String(currentBatchKey())}:{ids,on});mb.busy='';
  if(r.status===200&&r.j){mb.upd=r.j.upd||{};showToast(on?`On the next Send, iLeader ${ids.length===1?'gets this record':'gets these '+ids.length+' records'} updated to match ProdWise.`:'Left as it is in iLeader.');}
  else showToast(skovErrText(r),true);
  scRunRender();
}

// ── The office panel's batch record (2026-12-22, option A of the redesign: summary, rows in plain words, to-send first) ──
const mbPen='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const mbTick='<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const mbWarnI='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>';
const mbInfoI='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/></svg>';
mb.all=mb.all||{};mb.grp=mb.grp||{};   // all: show every record of a list; grp: same-day pickups opened shed by shed
// "Sheds 5 & 6", "Sheds 5, 6, 7 & 8", "Shed 1"
const mbSheds=a=>{a=[...new Set(a)].sort((x,y)=>x-y);return a.length===1?`Shed ${a[0]}`:`Sheds ${a.slice(0,-1).join(', ')} &amp; ${a[a.length-1]}`;};
// One record's state: rank (lower = needs you more), pill class, words, tooltip
function mbState(it,run){
  const x=mbFind(it),res=run&&(run.res||{}).mbr||{},rid=mbRid(run,it.id),rr=res[rid],inRun=!!(run&&rid&&(run.mb||[]).includes(rid)),live=scRunLive(run);
  if(inRun&&rr)return rr.ok?{r:5,c:'ok',t:'Saved in the last run',h:rr.why||'Saved in iLeader on the last Send'}:{r:0,c:'bad',t:'Stopped',h:rr.why||'The last Send stopped on this record'};
  if(inRun&&live)return {r:3,c:'run',t:'Saving now',h:'In this run'};
  if(mbIsPl(it)&&mbPlHeld())return mbPlHeld()==='worker'?{r:1,c:'am',t:'Update the worker',h:'Paste the updated farm-skov worker into Cloudflare first'}:{r:1,c:'am',t:'Update the script',h:'The office computer needs Shed card filler v9.6 for shed population and donors'};
  if(mbHeld(it))return {r:1,c:'am',t:'Update the script',h:'Corrected in ProdWise. The office computer needs Shed card filler v9.5 to edit this record; an older one would add it again, so it waits'};
  if(mb.upd[it.id]||mbDiffers(it))return {r:1,c:'am',t:'To update',h:'iLeader differs: the next Send changes it to match ProdWise'};
  if(x===undefined)return {r:4,c:'gr',t:'Not checked',h:"Send checks iLeader first: what's there already is never entered twice"};
  if(x===null){const late=it.k==='feed'&&it.date<iso(addDays(dateOnly(new Date()),-2));return {r:2,c:'am',t:late?'To send · missed':'To send',h:late?'Not in iLeader yet and more than 2 days old: the next Send puts it in':"Not in iLeader's batch record yet: the next Send puts it in"};}
  return {r:6,c:'ok',t:'In iLeader',h:`In iLeader's batch record (record ${x.k})`};
}
const mbPill=s=>`<span class="mb-pill ${s.c}" title="${escapeAttr(s.h)}">${s.c==='ok'?mbTick:''}${escapeHtml(s.t)}</span>`;
const mbDayBox=d=>{const x=scDay(d);if(!x)return `<div class="mb-day"><b>${escapeHtml(d)}</b></div>`;
  return `<div class="mb-day" title="${escapeAttr(x.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}"><span>${x.toLocaleDateString('en-GB',{weekday:'short'})}</span><b>${x.getDate()}</b><span>${x.toLocaleDateString('en-GB',{month:'short'})}</span></div>`;};
// A docket with a different number of digits from the others (the 22 Dec 1900864711, 10 digits, the rest 9)
function mbDocketLen(feed){
  const n={};feed.forEach(it=>{const l=String(it.docket).replace(/\D/g,'').length;if(l)n[l]=(n[l]||0)+1;});
  const ks=Object.keys(n);if(feed.length<3||ks.length<2)return null;
  const top=ks.sort((a,b)=>n[b]-n[a])[0];return n[top]*2>feed.length?Number(top):null;
}
function mbHtml(run){
  const items=mbItems(),checked=!!mb.seen,live=scRunLive(run);
  // all in iLeader and matching, nothing running: one line, so the shed cards come first (the user, 2026-12-17)
  const todo=mbToSend().length,busyRun=live&&(run.mb||[]).length>0,allIn=checked&&!todo&&!busyRun&&!mbTwice().length&&!mbExtraDon(items).length&&!items.some(mbHeld);
  const shown=mb.open!=null?mb.open:!allIn;
  const nH=items.filter(x=>x.k==='pop').length,nF=items.filter(x=>x.k==='feed').length,nP=items.filter(x=>x.k==='pick').length;
  const tog=`<button type="button" class="sc-btn sm" data-mb-toggle="1" aria-expanded="${shown}" title="${shown?'Fold the iLeader batch record lists':'Show the iLeader batch record lists'}">${shown?'Hide':'Show'}</button>`;
  if(!shown)return `<div class="mb mb-min" id="mbLists">${allIn?`<span class="sc-chip ok">✓ iLeader batch record up to date</span>`:`<span class="sc-chip am">iLeader batch record: ${todo} to send</span>`}<span class="mb-sum">${nH?`${nH} shed${nH===1?'':'s'} placed · `:''}${nF} load${nF===1?'':'s'} · ${nP} pickup${nP===1?'':'s'}</span><span class="sc-grow"></span>${tog}</div>`;
  const S={};items.forEach(it=>S[it.id]=mbState(it,run));
  const isTodo=it=>S[it.id].r<5,byNew=(x,y)=>x.date<y.date?1:x.date>y.date?-1:0;
  const mine=id=>{const b=mbPart(id)[0];return !b||b===mbCur();},resOk=Object.entries(run&&(run.res||{}).mbr||{}).filter(([id,x])=>mine(id)&&x&&x.ok).length,inIl=items.filter(it=>S[it.id].r===6).length;
  const batch=String((typeof currentBatchKey==='function'&&currentBatchKey())||'');
  // the summary
  const tile=(c,n,t,h)=>`<div class="mb-st ${c}" title="${escapeAttr(h)}"><b>${n}</b><span>${t}</span></div>`;
  const stats=`<div class="mb-stats">${tile(todo?'am':'',todo,'to send on the next Send',checked?'Records the next Send puts in or changes in iLeader':'Not checked yet: the next Send reads iLeader first and only puts in what is missing')}
    ${tile(resOk?'ok':'',run&&(run.mb||[]).some(mine)?resOk:'–',run&&(run.mb||[]).some(mine)?'saved in the last run':'no batch record in the last run','Batch records the last Send saved in iLeader')}
    ${tile('',checked?inIl:'–',checked?'already in iLeader':'not checked yet',checked?"In iLeader's batch record and matching ProdWise":'The next Send reads what iLeader holds')}</div>`;
  // one list: everything still to do, then the newest done ones (the last 3, or all)
  const list=(k,rows,groups,noun,empty)=>{
    const all=items.filter(x=>x.k===k&&(k==='pick'||x.type==='Delivery'));
    if(!all.length)return `<div class="mb-sec"><div class="mb-sh"><h3>${k==='feed'?'Feed loads':'Pickups'}</h3><small>${k==='feed'?'Loads ticked Received':'Kill-sheet weights only'}</small></div><p class="sc-help">${empty}</p></div>`;
    const open=all.filter(isTodo).sort(byNew),done=all.filter(it=>!isTodo(it)).sort(byNew);
    const gOpen=groups(open),gDone=groups(done),showAll=!!mb.all[k],gShow=showAll?gDone:gDone.slice(0,3);
    const hid=gDone.slice(gShow.length).reduce((n,g)=>n+g.length,0);
    const more=gDone.length>3?`<button type="button" class="mb-link" data-mb-all="${k}" aria-expanded="${showAll}" title="${showAll?`Show only the newest ${noun}s already in iLeader`:`Show every ${noun} of this batch`}">${showAll?'Show fewer':`Show all ${all.length}`}</button>`:'';
    return `<div class="mb-sec"><div class="mb-sh"><h3>${k==='feed'?'Feed loads':'Pickups'}</h3><small>${k==='feed'?'Loads ticked Received':'Kill-sheet weights only'}</small><span class="sc-grow"></span>${more}</div>
      <div class="mb-list">${[...gOpen,...gShow].map(rows).join('')}${hid?`<div class="mb-done">${hid} earlier ${noun}${hid===1?'':'s'} in iLeader · <button type="button" class="mb-link" data-mb-all="${k}" aria-expanded="false" title="Show every ${noun} of this batch">Show</button></div>`:''}</div></div>`;
  };
  // feed loads: one row each
  const feedAll=items.filter(x=>x.k==='feed'&&x.type==='Delivery'),dLen=mbDocketLen(feedAll);
  const fRow=g=>{const it=g[0],s=S[it.id],t=isTodo(it),edit=t&&s.r!==3,dl=String(it.docket).replace(/\D/g,'').length;
    const ftl=feedTypeLabel(Object.keys(MB_FT).find(k=>MB_FT[k]===it.ft))||it.ft;
    const silos=edit?`<label class="mb-ed" title="The silos this load went into (iLeader gets these). Changes the load in ProdWise too."><input type="text" inputmode="numeric" value="${escapeAttr(mbList(it.silos))}" data-mb-silos="${escapeAttr(it.load)}" aria-label="Silos for docket ${escapeAttr(it.docket)}">${mbPen}</label>`
      :it.silos.map(n=>`<span class="mb-chip" title="Silo ${n}">${n}</span>`).join('');
    const warn=dLen&&dl!==dLen?`<span class="mb-warn2" title="Check this docket against the paper docket before Send puts it in iLeader">${mbWarnI}${dl} digits, the others have ${dLen}</span>`:'';
    return `<div class="mb-row${t?' todo':''}">${mbDayBox(it.date)}<div class="mb-what"><div class="mb-l1"><b>${escapeHtml(ftl)}</b><b class="mb-kg">${it.kg.toLocaleString()} kg</b><span class="mb-mut">→ ${mbSheds(it.sheds)}</span></div>
      <div class="mb-l2"><span>Docket <i>${escapeHtml(it.docket)}</i></span>${warn}<span class="mb-silo">${!edit&&it.silos.length===1?'Silo':'Silos'} ${silos}</span></div></div>${mbPill(s)}</div>`;};
  // pickups: the same day (and the same state) on one line, tap to see each shed
  const pGroups=a=>{const out=[];a.forEach(it=>{const g=out.find(g=>g[0].date===it.date);if(g)g.push(it);else out.push([it]);});out.forEach(g=>g.sort((x,y)=>x.shed-y.shed));return out;};
  const kind=g=>{const f=g.filter(x=>x.fin).length;return f===g.length?'final':f?`${f} final · ${g.length-f} thinning`:'thinning';};
  const ages=g=>{const a=g.map(x=>x.age).filter(x=>x!=null);if(!a.length)return '';const lo=Math.min(...a),hi=Math.max(...a);return lo===hi?`day ${lo}`:`days ${lo}–${hi}`;};
  const pRow=g=>{const it=g[0],worst=g.map(x=>S[x.id]).sort((a,b)=>a.r-b.r)[0],t=g.some(isTodo);
    if(g.length===1)return `<div class="mb-row${t?' todo':''}">${mbDayBox(it.date)}<div class="mb-what"><div class="mb-l1"><b>Shed ${it.shed}</b><span class="mb-mut">${[ages(g),kind(g)].filter(Boolean).join(' · ')}</span></div>
      <div class="mb-l2"><span><i>${it.birds.toLocaleString()}</i> birds</span><span><i>${it.kg.toLocaleString()} kg</i></span><span>avg <i>${(it.kg/it.birds).toFixed(3)} kg</i></span></div></div>${mbPill(worst)}</div>`;
    const key=it.date+(t?'t':'d'),op=!!mb.grp[key],b=g.reduce((n,x)=>n+x.birds,0),kg=g.reduce((n,x)=>n+x.kg,0),av=g.map(x=>x.kg/x.birds),lo=Math.min(...av),hi=Math.max(...av);
    const subs=op?`<div class="mb-subs">${g.map(x=>`<div class="mb-sub"><b>Shed ${x.shed}</b><span>${x.age!=null?`day ${x.age}`:''}${x.fin?' · final':''}</span><span><i>${x.birds.toLocaleString()}</i> birds</span><span><i>${x.kg.toLocaleString()} kg</i></span><span>avg <i>${(x.kg/x.birds).toFixed(3)} kg</i></span>${mbPill(S[x.id])}</div>`).join('')}</div>`:'';
    return `<div class="mb-row${t?' todo':''}">${mbDayBox(it.date)}<div class="mb-what"><div class="mb-l1"><b>${mbSheds(g.map(x=>x.shed))}</b><span class="mb-mut">${[kind(g),ages(g)].filter(Boolean).join(' · ')}</span></div>
      <div class="mb-l2"><span><i>${b.toLocaleString()}</i> birds</span><span><i>${kg.toLocaleString()} kg</i></span><span>avg <i>${lo.toFixed(3)}${hi-lo>=0.0005?'–'+hi.toFixed(3):''} kg</i></span><button type="button" class="mb-link" data-mb-grp="${escapeAttr(key)}" aria-expanded="${op}" title="${op?'Fold the sheds back into one line':'See each shed of this day'}">${g.length} records ${op?'▴':'▾'}</button></div>${subs}</div>${mbPill(worst)}</div>`;};
  // placement: a line per shed, with its donors
  const pl=mbPlaced(),plRow=({s,d,ok,miss})=>{const id=Number(s.id),its=items.filter(x=>mbIsPl(x)&&x.shed===id);
    if(!ok)return `<div class="mb-row">${mbDayBox(mbIsoOf(s.placementDate))}<div class="mb-what"><div class="mb-l1"><b>Shed ${id}</b></div><div class="mb-l2"><span>Docket not finished: ${escapeHtml(miss.join(', '))}. Fill it on the shed's Setup tab.</span></div></div><span class="mb-pill gr" title="Only a finished docket goes to iLeader">Not ready</span></div>`;
    const worst=its.map(x=>S[x.id]).sort((a,b)=>a.r-b.r)[0],h=its[0];
    return `<div class="mb-row${its.some(isTodo)?' todo':''}">${mbDayBox(h.date)}<div class="mb-what"><div class="mb-l1"><b>Shed ${id}</b><b class="mb-kg">${h.birds.toLocaleString()} birds</b><span class="mb-mut">Docket ${escapeHtml(h.docket)}</span></div>
      <div class="mb-l2">${its.filter(x=>x.k==='don').map(x=>`<span title="Donor ${escapeAttr(x.flock)}: birds, average weight, age"><i>${escapeHtml(x.flock)}</i> ${x.birds.toLocaleString()} · ${x.g} g · ${x.wk} wk</span>`).join('')}</div></div>${mbPill(worst)}</div>`;};
  const plDone=pl.filter(p=>p.ok&&!items.some(x=>mbIsPl(x)&&x.shed===Number(p.s.id)&&isTodo(x))),plOpen=pl.filter(p=>!plDone.includes(p)),plAll=!!mb.all.pl;
  const place=pl.length?`<div class="mb-sec"><div class="mb-sh"><h3>Shed population and donors</h3><small>From the placement dockets</small><span class="sc-grow"></span></div>
      <div class="mb-list">${[...plOpen,...(plAll?plDone:[])].map(plRow).join('')}${plDone.length?`<div class="mb-done">${plDone.length} shed${plDone.length===1?'':'s'} in iLeader · <button type="button" class="mb-link" data-mb-all="pl" aria-expanded="${plAll}" title="${plAll?'Hide':'Show'} the sheds already in iLeader">${plAll?'Hide':'Show'}</button></div>`:''}</div></div>`:'';
  // donors iLeader has and ProdWise doesn't: never deleted by the script
  const exDon=mbExtraDon(items);
  // records that differ from ProdWise (ProdWise is right; the next Send changes iLeader)
  const dif=items.map(it=>({it,x:mbFind(it)})).filter(o=>o.x&&S[o.it.id].r!==3).map(o=>({...o,d:mbDiff(o.it,o.x)})).filter(o=>o.d.length);
  const label=it=>it.k==='pop'?`Shed ${it.shed} · population`:it.k==='don'?`Shed ${it.shed} · donor ${escapeHtml(it.flock)}`:it.k==='pick'?`Pickup · Shed ${it.shed} · ${mbDmy(it.date)}`:`Docket ${escapeHtml(it.docket)}`;
  const dRows=dif.map(o=>`<div class="mb-drow"><b>${label(o.it)}</b><span>${o.d.map(([k,a,b])=>`${k}: iLeader has <span class="mb-dif">${escapeHtml(String(a))}</span>, ProdWise has <b>${escapeHtml(String(b))}</b>`).join(' · ')}</span></div>`).join('');
  const twice=mbTwice(),exD=exDon.length?`<div class="mb-sec"><div class="mb-sh"><h3>Donors only in iLeader</h3><span class="sc-chip bad mb-twc">${exDon.length}</span><small>Check the docket. Delete the record in iLeader yourself if it's wrong</small></div><div class="mb-list">${exDon.map(x=>`<div class="mb-drow"><b>Shed ${x.shed} · donor ${escapeHtml(x.flock||'none')}</b><span>Record ${x.k}: ${(x.birds||0).toLocaleString()} birds, ${x.g||0} g</span></div>`).join('')}</div></div>`:'',tw=twice.length?`<div class="mb-sec"><div class="mb-sh"><h3>Twice in iLeader</h3><span class="sc-chip bad mb-twc">${twice.length}</span><small>Delete the wrong one in iLeader yourself</small></div><div class="mb-list">${twice.map(({it,x})=>`<div class="mb-drow"><b>${it.k==='pick'?`Pickup · Shed ${it.shed}`:`${it.kg.toLocaleString()} kg · ${escapeHtml(mbDay(it.date))}`}</b><span>Delete record ${x.k}: <span class="mb-dif">${it.k==='pick'?mbDmy(x.date):'docket '+escapeHtml(x.docket||'none')}</span>. Keep <b>${it.k==='pick'?mbDmy(it.date):'docket '+escapeHtml(it.docket)}</b>, the one in ProdWise.</span></div>`).join('')}</div></div>`:'';
  return `<div class="mb" id="mbLists">
    <div class="mb-top"><div class="mb-tt"><b>iLeader batch record${batch?' · '+escapeHtml(batch):''}</b><span>${checked?`Checked ${escapeHtml(scAgo(Date.now()-(mb.seen.at||0)))}`:'Not checked yet'} · a load is matched by its docket, a pickup by shed and date, a donor by shed and name</span></div>${tog}</div>
    ${stats}
    ${tw}
    ${exD}
    ${dRows?`<div class="mb-sec"><div class="mb-sh"><h3>Differs from iLeader</h3><span class="sc-chip am">${dif.length}</span><small>Send changes iLeader to match ProdWise</small></div><div class="mb-list">${dRows}</div></div>`:''}
    ${place}
    ${list('feed',fRow,a=>a.map(x=>[x]),'load','No received loads this batch yet.')}
    ${list('pick',pRow,pGroups,'pickup','No pickups with a kill sheet weight yet.')}
    <p class="mb-foot">${mbInfoI}<span>What you see here is what Send puts into iLeader, and nothing is entered twice. ${checked?'':'The next Send reads iLeader first. '}Fix a silo number in its amber box before Send: it changes the load in ProdWise too.</span></p>
  </div>`;
}

// run progress: the batch record row
function mbRunRow(run){
  const ids=run.mb||[];if(!ids.length)return '';
  const res=(run.res||{}).mbr||{},live=scRunLive(run),cur=live&&run.phase==='mbr'&&run.state==='running'?ids.find(id=>!res[id]):null;
  const two=new Set(ids.map(id=>mbPart(id)[0])).size>1;
  const chips=ids.map(id=>{const x=res[id],c=x?(x.ok?'ok':'x'):id===cur?'now':'w',n=mbIdName(id),t=(two?n.b+' · ':'')+n.t;
    return `<span class="sc-rc ${c}" title="${escapeAttr(t)}${x?(x.ok?' · '+escapeAttr(x.why||'saved'):' · stopped: '+escapeAttr(x.why||'')):id===cur?' · saving now':''}">${escapeHtml((two?n.b+' · ':'')+(n.x[0]==='L'?'Feed '+n.x.slice(1):n.t))}${x?(x.ok?' ✓':' !'):id===cur?' …':''}</span>`;}).join('');
  const note=cur?'Saving':Object.keys(res).length>=ids.length?'Done':live&&run.phase!=='mbr'?'After iLeader':'';
  return `<tr><th scope="row">Batch record</th><td><div class="sc-rcs">${chips}</div></td><td class="sc-rn">${escapeHtml(note)}</td></tr>`;
}

document.addEventListener('change',e=>{
  const t=e.target;if(!t||!t.dataset)return;
  if(t.dataset.mbSilos){mbSetSilos(t.dataset.mbSilos,t.value);}
});
document.addEventListener('click',e=>{
  const tg=e.target.closest&&e.target.closest('[data-mb-toggle]');if(tg){mb.open=tg.getAttribute('aria-expanded')!=='true';scRunRender();return;}
  const al=e.target.closest&&e.target.closest('[data-mb-all]');if(al){mb.all[al.dataset.mbAll]=al.getAttribute('aria-expanded')!=='true';scRunRender();return;}
  const gp=e.target.closest&&e.target.closest('[data-mb-grp]');if(gp){mb.grp[gp.dataset.mbGrp]=gp.getAttribute('aria-expanded')!=='true';scRunRender();return;}
  const u=e.target.closest&&e.target.closest('[data-mb-upd]');if(u){mbSetUpd([u.dataset.mbUpd],true);return;}
  const a=e.target.closest&&e.target.closest('[data-mb-updall]');
  if(a){const ids=mbItems().filter(it=>{const x=mbFind(it);return x&&mbDiff(it,x).length;}).map(it=>it.id);if(ids.length)mbSetUpd(ids,true);}
});
