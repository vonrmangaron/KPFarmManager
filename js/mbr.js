// iLeader Master Batch Record from ProdWise (2026-12-17, board BatchRecord). The office computer's Send also puts these into
// iLeader's Master Batch Record: received feed loads (Delivery), each silo's Sunday reading (Week End Stock) and pickups
// with the kill sheet's weight. The user's rules: only a load ticked Received; only the official (kill sheet) weight, never
// an estimate; feed / water / catch times are never touched; one load = one record (its sheds and silos ticked); Age is
// a must; ProdWise is right, but an iLeader record that differs is only changed when the manager taps Update iLeader.
// The script reports what the batch record holds (seen), so "in iLeader" here = in that list (a load by its docket,
// a pickup by shed + date, week end stock by date + silo).

const MB_FT={starter:'STARTER CC',grower:'GROWER',finisher:'FINISHER',withdrawal:'WITHDRAWAL'};
const MB_STOCK_DAYS=14;   // Sundays this far back (like Send's 14 days for cards)
const mb={seen:null,upd:{},at:0,hash:'',busy:''};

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
  // week end stock: each silo's reading on a Sunday (last 14 days); the feed in it = the last load into that silo
  const from=iso(addDays(dateOnly(new Date()),-MB_STOCK_DAYS));
  for(let g=1;g<=4;g++){
    const s=(typeof siloData!=='undefined'&&siloData[g])||{};
    (s.readings||[]).filter(r=>r&&r.date>=from&&r.date<=today&&new Date(r.date+'T12:00:00').getDay()===0).forEach(r=>{
      [1,2,3].forEach(i=>{
        const rings=r['silo'+i+'Rings'];if(rings==null||rings==='')return;
        const ft=mbSiloFeed(g,i,r.date);if(!ft)return;
        const n=siloNumber(g,i);
        out.push({id:'S'+r.date.replace(/-/g,'')+'_'+n,k:'feed',type:'Week End Stock',date:r.date,docket:'',ft,kg:Math.round(ringsToKg(rings)),sheds:mbGroupSheds(g),silos:[n]});
      });
    });
  }
  // pickups with the kill sheet's weight (never an estimate)
  ((farmData&&farmData.sheds)||[]).forEach(s=>{
    (s.pickups||[]).forEach(p=>{
      if(!p||!p.date||!(Number(p.birds)>0)||!(Number(p.totalWeightKg)>0)||p.weightEstimated)return;
      const d=mbIsoOf(p.date);if(d>today)return;
      out.push({id:'P'+d.replace(/-/g,'')+'_'+s.id,k:'pick',date:d,shed:Number(s.id),birds:Math.round(Number(p.birds)),kg:Math.round(Number(p.totalWeightKg)),age:ageInDays(s,dateOnly(p.date))});
    });
  });
  return out.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
}
// The feed in a silo on a day: the last received load into it on or before that day
function mbSiloFeed(g,i,date){
  const L=(farmLoads||[]).filter(l=>l&&l.received&&l.date&&mbIsoOf(l.date)<=date&&Number((l.splitKg||{})[g])>0&&mbIdxList((l.siloFor||{})[g]).includes(i)).sort((a,b)=>mbIsoOf(b.date).localeCompare(mbIsoOf(a.date)));
  return L.length?MB_FT[L[0].feedType]||'':'';
}

// ProdWise keeps the worker's copy up to date (written only when something changed: free-plan writes)
async function mbPublish(force){
  if(typeof skovFarm!=='function'||!skovFarm())return;
  const items=mbItems().map(({load,...x})=>x),batch=String(currentBatchKey()||''),body=JSON.stringify({batch,items});
  let h=0;for(let i=0;i<body.length;i++)h=(h*31+body.charCodeAt(i))|0;
  const key='pw_mb_hash_'+skovFarm(),was=(()=>{try{return localStorage.getItem(key);}catch(e){return null;}})();
  if(!force&&was===String(h))return;
  const r=await skovCall('mbsave',{batch,items});
  if(r.status===200){try{localStorage.setItem(key,String(h));}catch(e){}}
}

// what the batch record holds for an item (null = not in it; undefined = not checked yet)
function mbFind(it){
  const s=mb.seen;if(!s)return undefined;
  if(it.k==='pick')return (s.pick||[]).find(x=>x.shed===it.shed&&x.date===it.date)||null;
  if(it.type==='Delivery')return (s.feed||[]).find(x=>x.docket===it.docket)||null;
  return (s.feed||[]).find(x=>x.type===it.type&&x.date===it.date&&(x.silos||[]).join()===it.silos.join())||null;
}
const mbList=a=>(a||[]).join(', ');
const mbDay=d=>{const x=scDay(d);return x?x.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}):d;};
const mbDmy=d=>d?`${d.slice(8,10)}/${d.slice(5,7)}`:'';
function mbDiff(it,x){
  const o=[];
  if(it.k==='pick'){if(x.birds!==it.birds)o.push(['Live birds',x.birds,it.birds]);if(Math.abs((x.kg||0)-it.kg)>0.5)o.push(['Live weight',x.kg,it.kg]);if(it.age!=null&&x.age!==it.age)o.push(['Age',x.age,it.age]);return o;}
  if(mbList(x.sheds)!==mbList(it.sheds))o.push(['Sheds',mbList(x.sheds),mbList(it.sheds)]);
  if(mbList(x.silos)!==mbList(it.silos))o.push(['Silos',mbList(x.silos),mbList(it.silos)]);
  if(x.date!==it.date)o.push(['Date',mbDmy(x.date),mbDmy(it.date)]);
  if(x.ft!==it.ft)o.push(['Feed',x.ft,it.ft]);
  if(Math.abs((x.kg||0)-it.kg)>0.5)o.push(['Amount',x.kg,it.kg]);
  return o;
}
// What Send sends: items not in the batch record yet, plus the ones you asked to update
function mbToSend(){
  const items=mbItems(),checked=!!mb.seen;
  return items.filter(it=>mb.upd[it.id]||(checked?mbFind(it)===null:true)).map(it=>it.id);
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
  const r=await skovCall('mbupd',{ids,on});mb.busy='';
  if(r.status===200&&r.j){mb.upd=r.j.upd||{};showToast(on?`On the next Send, iLeader ${ids.length===1?'gets this record':'gets these '+ids.length+' records'} updated to match ProdWise.`:'Left as it is in iLeader.');}
  else showToast(skovErrText(r),true);
  scRunRender();
}

// ── The two lists in the office panel ──
const mbPen='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
function mbHtml(run){
  const items=mbItems(),checked=!!mb.seen,live=scRunLive(run),res=run&&(run.res||{}).mbr||{},inRun=id=>!!(run&&(run.mb||[]).includes(id));
  const st=it=>{
    const x=mbFind(it),rr=res[it.id];
    if(inRun(it.id)&&rr)return rr.ok?`<span class="sc-chip ok" title="${escapeAttr(rr.why||'Saved in iLeader')}">✓ saved</span>`:`<span class="sc-chip am" title="${escapeAttr(rr.why||'')}">Stopped</span>`;
    if(inRun(it.id)&&live)return `<span class="sc-chip gr" title="In this run">In this run</span>`;
    if(mb.upd[it.id])return `<span class="sc-chip am" title="On the next Send, this iLeader record is changed to match ProdWise">To update</span>`;
    if(x===undefined)return `<span class="sc-chip gr" title="Send checks iLeader first: what's there already is never entered twice">Not checked</span>`;
    if(x===null)return `<span class="sc-chip am" title="Not in iLeader's batch record yet: Send puts it in">To send${it.k==='feed'&&it.type==='Delivery'&&it.date<iso(addDays(dateOnly(new Date()),-2))?' · missed':''}</span>`;
    return `<span class="sc-chip ok" title="In iLeader's batch record (record ${x.k})">✓ in iLeader</span>`;
  };
  const feed=items.filter(x=>x.k==='feed'&&x.type==='Delivery'),stock=items.filter(x=>x.k==='feed'&&x.type!=='Delivery'),pick=items.filter(x=>x.k==='pick');
  const recent=a=>{const todo=a.filter(it=>mbFind(it)!==undefined?mbFind(it)===null||mb.upd[it.id]||inRun(it.id):true);const done=a.filter(it=>!todo.includes(it)).slice(-3);return [...todo,...done].sort((x,y)=>x.date<y.date?-1:1);};
  const fRows=recent(feed).map(it=>{const x=mbFind(it),open=!x&&!inRun(it.id);
    return `<tr><td>${escapeHtml(mbDay(it.date))}</td><td>${escapeHtml(it.docket)}</td><td>${escapeHtml(feedTypeLabel(Object.keys(MB_FT).find(k=>MB_FT[k]===it.ft)))}</td><td class="num">${it.kg.toLocaleString()} kg</td><td>${mbList(it.sheds)}</td>
      <td>${open?`<label class="mb-ed" title="The silos this load went into (iLeader gets these). Changes the load in ProdWise too."><input type="text" inputmode="numeric" value="${escapeAttr(mbList(it.silos))}" data-mb-silos="${escapeAttr(it.load)}" aria-label="Silos for docket ${escapeAttr(it.docket)}">${mbPen}</label>`:escapeHtml(mbList(it.silos))}</td><td>${st(it)}</td></tr>`;}).join('');
  const sRows=recent(stock).map(it=>`<tr><td>${escapeHtml(mbDay(it.date))}</td><td>Silo ${it.silos[0]}</td><td>${escapeHtml(feedTypeLabel(Object.keys(MB_FT).find(k=>MB_FT[k]===it.ft)))}</td><td class="num">${it.kg.toLocaleString()} kg</td><td>${mbList(it.sheds)}</td><td>${st(it)}</td></tr>`).join('');
  const pRows=recent(pick).map(it=>`<tr><td>${escapeHtml(mbDay(it.date))}</td><td>${it.shed}</td><td class="num">${it.age}</td><td class="num">${it.birds.toLocaleString()}</td><td class="num">${it.kg.toLocaleString()} kg</td><td class="num">${(it.kg/it.birds).toFixed(3)} kg</td><td>${st(it)}</td></tr>`).join('');
  // Sundays with no reading: nothing is sent, so say so
  const sundays=[];for(let d=dateOnly(new Date()),k=0;k<=MB_STOCK_DAYS;k++){const x=addDays(d,-k);if(x.getDay()===0)sundays.push(iso(x));}
  const noRead=sundays.filter(d=>![1,2,3,4].some(g=>((siloData[g]||{}).readings||[]).some(r=>r.date===d)));
  // records that differ from ProdWise (ProdWise is right; changed only when you tap Update)
  const dif=items.map(it=>({it,x:mbFind(it)})).filter(o=>o.x&&!mb.upd[o.it.id]&&!inRun(o.it.id)).map(o=>({...o,d:mbDiff(o.it,o.x)})).filter(o=>o.d.length);
  const label=it=>it.k==='pick'?`Pickup · Shed ${it.shed} · ${mbDmy(it.date)}`:it.type==='Delivery'?`Docket ${escapeHtml(it.docket)}`:`Week end stock · Silo ${it.silos[0]} · ${mbDmy(it.date)}`;
  const dRows=dif.map(o=>`<tr><td><b>${label(o.it)}</b></td><td>${o.d.map(([k,a])=>`${k} <span class="mb-dif">${escapeHtml(String(a))}</span>`).join(' · ')}</td><td>${o.d.map(([k,,b])=>`${k} ${escapeHtml(String(b))}`).join(' · ')}</td><td><button type="button" class="sc-btn sm" data-mb-upd="${escapeAttr(o.it.id)}" ${mb.busy?'disabled':''} title="On the next Send, change this iLeader record to match ProdWise">Update iLeader</button></td></tr>`).join('');
  const sum=t=>`<span class="sc-chip gr">${t}</span>`;
  return `<div class="mb" id="mbLists">
    <div class="mb-h"><b>Feed loads → iLeader</b>${sum('only loads ticked Received')}</div>
    ${fRows?`<div class="sc-tw"><table class="mb-t"><thead><tr><th>Date</th><th>Docket</th><th>Feed</th><th class="num">Amount</th><th>Sheds</th><th>Silos</th><th></th></tr></thead><tbody>${fRows}</tbody></table></div>
    <p class="sc-help">Fix the silos here before Send (it changes the load in ProdWise too). What this list shows is what goes into iLeader.</p>`:`<p class="sc-help">No received loads this batch yet.</p>`}
    <div class="mb-h"><b>Week end stock → iLeader</b>${sum('Sunday silo readings')}</div>
    ${sRows?`<div class="sc-tw"><table class="mb-t"><thead><tr><th>Sunday</th><th>Silo</th><th>Feed</th><th class="num">In it</th><th>Sheds</th><th></th></tr></thead><tbody>${sRows}</tbody></table></div>`:''}
    ${noRead.length?`<p class="sc-help mb-warn">${noRead.map(mbDay).join(', ')}: no silo reading, so no week end stock is sent. Read the silos on Sundays.</p>`:''}
    <div class="mb-h"><b>Pickups → iLeader</b>${sum('only kill-sheet weights')}</div>
    ${pRows?`<div class="sc-tw"><table class="mb-t"><thead><tr><th>Date</th><th>Shed</th><th class="num">Age</th><th class="num">Live birds</th><th class="num">Total weight</th><th class="num">Avg</th><th></th></tr></thead><tbody>${pRows}</tbody></table></div>`:`<p class="sc-help">No pickups with a kill sheet weight yet.</p>`}
    ${dRows?`<div class="mb-h"><b>Differs from iLeader</b><span class="sc-chip am">${dif.length}</span><span class="sc-grow"></span>${dif.length>1?`<button type="button" class="sc-btn sm" data-mb-updall="1" ${mb.busy?'disabled':''} title="On the next Send, change all of these iLeader records to match ProdWise">Update all in iLeader</button>`:''}</div>
    <div class="sc-tw"><table class="mb-t"><thead><tr><th>Record</th><th>iLeader has</th><th>ProdWise has</th><th></th></tr></thead><tbody>${dRows}</tbody></table></div>`:''}
    ${checked?`<p class="sc-help">iLeader's batch record last checked ${escapeHtml(scAgo(Date.now()-(mb.seen.at||0)))}. A load is matched by its docket, a pickup by shed and date: nothing is entered twice.</p>`:`<p class="sc-help">Not checked yet: the next Send reads iLeader's batch record first, and only puts in what isn't there.</p>`}
  </div>`;
}

// run progress: the batch record row
function mbRunRow(run){
  const ids=run.mb||[];if(!ids.length)return '';
  const res=(run.res||{}).mbr||{},live=scRunLive(run),cur=live&&run.phase==='mbr'&&run.state==='running'?ids.find(id=>!res[id]):null;
  const chips=ids.map(id=>{const x=res[id],c=x?(x.ok?'ok':'x'):id===cur?'now':'w',t=id[0]==='L'?'Docket '+id.slice(1):id[0]==='P'?`Pickup Shed ${id.split('_')[1]}`:`Stock Silo ${id.split('_')[1]}`;
    return `<span class="sc-rc ${c}" title="${escapeAttr(t)}${x?(x.ok?' · '+escapeAttr(x.why||'saved'):' · stopped: '+escapeAttr(x.why||'')):id===cur?' · saving now':''}">${x?(x.ok?'✓':'!'):id===cur?'…':id[0]==='L'?'F':id[0]==='P'?'P':'S'}</span>`;}).join('');
  const note=cur?'Saving':Object.keys(res).length>=ids.length?'Done':live&&run.phase!=='mbr'?'After iLeader':'';
  return `<tr><th scope="row">Batch record</th><td><div class="sc-rcs">${chips}</div></td><td class="sc-rn">${escapeHtml(note)}</td></tr>`;
}

document.addEventListener('change',e=>{
  const t=e.target;if(!t||!t.dataset)return;
  if(t.dataset.mbSilos){mbSetSilos(t.dataset.mbSilos,t.value);}
});
document.addEventListener('click',e=>{
  const u=e.target.closest&&e.target.closest('[data-mb-upd]');if(u){mbSetUpd([u.dataset.mbUpd],true);return;}
  const a=e.target.closest&&e.target.closest('[data-mb-updall]');
  if(a){const ids=mbItems().filter(it=>{const x=mbFind(it);return x&&mbDiff(it,x).length;}).map(it=>it.id);if(ids.length)mbSetUpd(ids,true);}
});
