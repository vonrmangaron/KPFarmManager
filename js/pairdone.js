// ── A finished pair: its real result, against the last batch (2026-12-25, the user: 'this pair is finish and still says will
// fiinish, and can we add comparison on that one from last batch' → 'Yeds build it') ──
// Mock-up: https://claude.ai/artifact/Xiqmwdg6EzAW1WzUL89qsP
// Once both sheds are closed and the leftover is in, the feed the pair ate is known: its loads + the feed it started with −
// what is left. So the dark bar and this card use that, not the Guide's feed. Pairs still running keep the forecast, and so
// does the farm. The last batch is read from its own file (bcWith); it only shows, nothing here is saved to the farm.
const PD_KEY='pw_pairdone_last',PD_KEEP=30*60e3,PD_RETRY=60e3;
const pd={farm:'',cur:'',last:null,at:0,tried:0,busy:false,err:'',open:{}};

// ---------- The result ----------
// Works on the batch that is in farmData now. openKg = what this pair had left last batch; unknown → the farm's carry-over
// shared by birds placed.
function pdResult(g,openKg){
  const sh=pairPlaced(g).filter(s=>Number(s.initialPopulation)>0);if(!sh.length)return null;
  const o={g:Number(g),placed:0,mort:0,birds:0,lw:0,ageSum:0,noKg:0,est:0,sheds:[]};
  sh.forEach(s=>{
    const x={id:s.id,placed:Number(s.initialPopulation),mort:Math.max(0,Number(s.mortality)||0),birds:0,lw:0,noKg:0,last:null,out:null};
    (s.pickups||[]).forEach(p=>{const b=Number(p.birds)||0,kg=Number(p.totalWeightKg)||0;if(!(b>0))return;
      x.birds+=b;x.lw+=kg;o.ageSum+=pickupAge(s,p)*b;if(!(kg>0))x.noKg++;else if(p.weightEstimated)o.est++;});
    const fin=finalPickupOf(s),d=shedOutDate(s);if(fin)x.last=pickupAvgKg(fin);if(d)x.out=daysBetween(calDate(s.placementDate),d);
    o.placed+=x.placed;o.mort+=x.mort;o.birds+=x.birds;o.lw+=x.lw;o.noKg+=x.noKg;o.sheds.push(x);
  });
  const lo=(predState.pairLeftover||{})[g],all=(farmData.sheds||[]).filter(s=>s.placementDate).reduce((n,s)=>n+(Number(s.initialPopulation)||0),0),known=openKg!=null&&Number.isFinite(Number(openKg));
  o.loads=(farmLoads||[]).reduce((n,l)=>n+(l.date?loadKgToPairBefore(l,g):0),0);
  o.shared=!known;o.open=known?Number(openKg):all>0?carryoverTotalKg()*o.placed/all:0;
  o.left=lo?Number(lo.kg)||0:null;o.miss=pairMissingDockets(g).length;
  o.feed=lo&&o.loads>0?o.loads+o.open-o.left:null;
  o.mortPct=o.mort/o.placed*100;o.liv=100-o.mortPct;
  const kg=o.birds>0&&!o.noKg&&o.lw>0;o.alw=kg?o.lw/o.birds:null;o.age=o.birds>0?o.ageSum/o.birds:null;
  const k=kg&&o.feed>0?batchKpis({feedKg:o.feed,liveWeightKg:o.lw,birds:o.birds,ageBirdSum:o.ageSum,placed:o.placed,mortality:o.mort}):null;
  o.fcr=k?k.fcr:null;o.cfcr=k?k.cfcr:null;return o;
}
const pdLeft=()=>[1,2,3,4].reduce((m,g)=>{const r=(predState.pairLeftover||{})[g];if(r)m[g]=Number(r.kg)||0;return m;},{});
function pdNow(g){const L=pdLast();return pdResult(g,L&&L.left?L.left[g]:null);}

// ---------- The last batch ----------
function pdLast(){
  const farm=syncFarmName||'',cur=currentBatchKey()||'';
  if(pd.farm!==farm||pd.cur!==cur){Object.assign(pd,{farm,cur,last:null,at:0,tried:0,err:''});
    try{const k=JSON.parse(localStorage.getItem(PD_KEY)||'null');if(k&&k.v===1&&farm&&k.farm===farm&&k.cur===cur&&k.last&&k.last.p){pd.last=k.last;pd.at=Number(k.at)||0;}}catch(e){}}
  return pd.last;
}
async function pdLoad(){
  pdLast();const {farm,cur}=pd;
  if(!farm||pd.busy||Date.now()-pd.at<PD_KEEP||Date.now()-pd.tried<PD_RETRY)return;
  if(!navigator.onLine){if(!pd.err){pd.err='offline';pdPaint();}return;}
  pd.busy=true;pd.tried=Date.now();const same=()=>pd.farm===farm&&pd.cur===cur;
  try{
    const res=await listFarmBatches(farm);if(!res.ok)throw new Error(res.reason);
    const older=res.files.filter(f=>!f.isLegacy&&(!cur||(f.batchKey!==cur&&compareBatchKeys(f.batchKey,cur)>0))).map(f=>f.batchKey),got=[];
    // the last batch, and the one before it only for the feed each pair started the last batch with
    for(const k of older){if(got.length>1)break;const r=await fetch(buildBatchUrl(farm,k),{cache:'no-store'});if(r.status===404)continue;if(!r.ok)throw new Error('HTTP '+r.status);
      const j=await r.json(),p=j&&j.data;if(p&&p.farmData&&Array.isArray(p.farmData.sheds)&&p.farmData.sheds.some(s=>s.placementDate))got.push({k,p});}
    if(!same())return;
    if(got.length){const was=got[1]?bcWith(got[1].p,pdLeft):{};pd.last=bcWith(got[0].p,()=>({key:got[0].k,left:pdLeft(),p:Object.fromEntries([1,2,3,4].map(g=>[g,pdResult(g,was[g])]))}));}
    else pd.last={key:'',left:{},p:{}};
    pd.at=Date.now();pd.err='';try{localStorage.setItem(PD_KEY,JSON.stringify({v:1,farm,cur,at:pd.at,last:pd.last}));}catch(e){}
  }catch(e){console.warn('Finished pair: last batch',e);if(same())pd.err=navigator.onLine?'failed':'offline';}
  finally{pd.busy=false;if(same())pdPaint();else if(document.querySelector('[data-pd-card]'))pdLoad();}
}
// Only the bar and the card are drawn again, so nothing else on the page moves
function pdPaint(){
  document.querySelectorAll('[data-pd-card]').forEach(e=>{const g=Number(e.dataset.pdCard);if(pairFinished(g))e.outerHTML=pdCardHtml(g);});
  document.querySelectorAll('[data-pd-fin]').forEach(e=>{const g=Number(e.dataset.pdFin);if(pairFinished(g))e.outerHTML=pdFinHtml(g);});
}

// ---------- Drawing ----------
const pdDay=d=>`${dateOnly(d).getDate()} ${MO[dateOnly(d).getMonth()]}`;
const PD_OK='M5 12l5 5 9-10',PD_CHART='M3 17l6-6 4 4 8-8M15 7h6v6';
function pdSumHtml(g){
  const d=pairPlaced(g).map(shedOutDate).filter(Boolean).sort((a,b)=>b-a)[0];
  return d?`<div class="gvh-sum" title="The day the last birds of this pair were picked up"><span>last birds out <b>${pdDay(d)}</b></span></div>`:'';
}
function pdFinHtml(g){
  const r=pdNow(g);if(!r)return '';const pill=`<span class="pd-pill">${psIcon(PD_OK,16)}Pair finished</span>`,liv=`<span><strong>${r.liv.toFixed(1)}%</strong> liv.</span>`;
  if(r.cfcr==null)return `<div class="ps-fin pd-fin" data-pd-fin="${g}" title="Cfcr and FCR show here when every pickup has its plant weight and the loads are in">${pill}<span>result waits for ${r.noKg?'plant weights':'feed loads'}</span>${liv}</div>`;
  return `<div class="ps-fin pd-fin" data-pd-fin="${g}" title="The final result of this pair, from the plant weights and the feed it really ate">${pill}<b>${r.cfcr.toFixed(3)}</b><span>Cfcr</span><span>FCR <strong>${r.fcr.toFixed(3)}</strong></span><span><strong>${r.alw.toFixed(2)}</strong> kg</span>${liv}</div>`;
}
// one figure against the last batch, worked out from the figures as shown. dir −1 = lower is better, 0 = no better or worse
function pdChip(a,b,dp,dir,unit,up,down){
  if(a==null||b==null)return null;const d=Number(a.toFixed(dp))-Number(b.toFixed(dp));if(Math.abs(d)<Math.pow(10,-dp)/2)return {c:'n',t:'same'};
  return {c:dir?(d*dir>0?'g':'r'):'n',t:`${Math.abs(d).toFixed(dp)}${unit} ${d>0?up:down}`};
}
function pdTiles(r,l){
  const f=(v,dp,u)=>v==null?'—':v.toFixed(dp)+(u||''),x=l||{},feed=v=>v==null?'—':fmtFeed(v,1);
  const fd=r.feed!=null&&x.feed!=null?r.feed-x.feed:null;
  return [['Cfcr',f(r.cfcr,3),f(x.cfcr,3),pdChip(r.cfcr,x.cfcr,3,-1,'','worse','better'),'FCR corrected to 2.45 kg. Lower is better'],
    ['FCR',f(r.fcr,3),f(x.fcr,3),pdChip(r.fcr,x.fcr,3,-1,'','worse','better'),'Feed eaten per kg of live weight. Lower is better'],
    ['Mortality',f(r.mortPct,2,'%'),f(x.mortPct,2,'%'),pdChip(r.mortPct,x.mortPct,2,-1,'%','more','less'),'Dead and culled, as a share of the birds placed'],
    ['Average weight',f(r.alw,2,' kg'),f(x.alw,2,' kg'),pdChip(r.alw,x.alw,2,0,' kg','heavier','lighter'),'All pickups together, from the plant weights'],
    ['Average age',f(r.age,1,' days'),f(x.age,1,' days'),pdChip(r.age,x.age,1,0,' days','older','younger'),'Age of the birds when they were picked up'],
    ['Feed eaten',feed(r.feed),feed(x.feed),fd==null?null:Math.abs(fd)<50?{c:'n',t:'same'}:{c:'n',t:fmtFeed(Math.abs(fd),1)+(fd>0?' more':' less')},'Loads and the feed it started with, less what is left in the silos']];
}
function pdShedTable(r,l,key){
  const old=id=>l&&l.sheds?l.sheds.find(s=>String(s.id)===String(id)):null,pct=s=>s.mort/s.placed*100,avg=s=>s.birds>0&&!s.noKg?s.lw/s.birds:null;
  const rows=[['Mortality',pct,v=>v.toFixed(2)+'%',1],['Average weight',avg,v=>v.toFixed(2)+' kg'],['Last pickup',s=>s.last,v=>v.toFixed(2)+' kg'],['Clean-out',s=>s.out,v=>'day '+v],['Birds picked up',s=>s.birds,v=>v.toLocaleString('en-US')]];
  const cell=(s,[,get,fmt,col])=>{const o=old(s.id),a=get(s),b=o?get(o):null,d=col&&b!=null?Number(a.toFixed(2))-Number(b.toFixed(2)):0;
    return `<td class="${d>0?'r':d<0?'g':''}"><b>${a==null?'—':fmt(a)}</b>${key?`<span>${b==null?'—':fmt(b)}</span>`:''}</td>`;};
  return `<table class="pd-tab"><thead><tr><th scope="col">Each shed</th>${r.sheds.map(s=>`<th scope="col">Shed ${s.id}${key?`<span>${escapeHtml(currentBatchKey())} / ${escapeHtml(key)}</span>`:''}</th>`).join('')}</tr></thead><tbody>${rows.map(w=>`<tr><th scope="row">${w[0]}</th>${r.sheds.map(s=>cell(s,w)).join('')}</tr>`).join('')}</tbody></table>`;
}
function pdNote(g,r,L){
  const kg=v=>Math.round(v).toLocaleString('en-US')+' kg',n=[],s=(c,w)=>`${c} ${w}${c===1?'':'s'}`;
  if(r.noKg)n.push(`<b>Not final yet:</b> ${s(r.noKg,'pickup')} still need${r.noKg===1?'s':''} a plant weight.`);
  if(r.miss)n.push(`<b>Not final yet:</b> ${s(r.miss,'load')} still need${r.miss===1?'s':''} a docket weight.`);
  if(r.est)n.push(`${s(r.est,'pickup')} use${r.est===1?'s':''} an estimated weight.`);
  if(r.feed!=null){
    n.push(`Feed eaten is real: ${kg(r.loads)} ${r.miss?'in loads':'on dockets'}${r.open>0?` + ${kg(r.open)} ${r.shared?'as its share of the carry-over':'from batch '+escapeHtml(L.key)}`:''}, less ${kg(r.left)} left.`);
    if(r.cfcr!=null){let e=null;try{e=computeGroupPredictions(g);}catch(x){}if(e&&e.hasData&&e.cfcr>0)n.push(`Before the pair finished, this was an estimate (Cfcr ${e.cfcr.toFixed(3)}).`);}
  }
  return n.join(' ');
}
function pdCardHtml(g){
  const lo=pairLeftovers()[g],r=pdNow(g),L=pd.last,key=L&&L.key||'',l=L&&L.p?L.p[g]:null,name=escapeHtml(pairLabel(g));
  if(syncFarmName)setTimeout(pdLoad,0);
  const say=!syncFarmName?'Connect ProdWise to your farm to see the last batch here.':L?(!key?'No earlier batch to compare with yet.':l?'':`Batch ${escapeHtml(key)} has no birds in this pair.`):pd.err==='offline'?'You are offline. The last batch shows when you are connected.':pd.err?'Could not read the last batch. It tries again when you come back to this page.':'Reading the last batch…';
  const hd=`<div class="pd-hd"><span class="pd-ic">${psIcon(PD_OK,18)}</span><span class="pd-tt"><b>${name} finished</b><span>${fmtFeed(Number(lo.kg)||0,1)} left in the silos${lo.weighed?' (weighed)':''}, carries over ${allPairsFinished()?'to the next batch':'when every pair is done'}</span></span><button type="button" class="pd-btn" data-lo-edit="${g}" title="Change the leftover for ${name}">Edit</button><button type="button" class="pd-btn" data-lo-undo="${g}" title="Open ${name} again and remove its leftover">Undo</button></div>`;
  if(!r)return `<section class="pd-card" data-pd-card="${g}" aria-label="Pair result">${hd}</section>`;
  const open=!!pd.open[g],tiles=pdTiles(r,l).map(([k,v,o,c,tip])=>`<div class="pd-tile" title="${tip}"><span>${k}</span><b>${v}</b>${l?`<span>${escapeHtml(key)}: <strong>${o}</strong></span>${c?`<em class="${c.c}">${c.t}</em>`:''}`:''}</div>`).join('');
  return `<section class="pd-card" data-pd-card="${g}" aria-label="Pair result">${hd}<div class="pd-body">
    <div class="pd-cap"><h2>${l?'This batch against the last one':'The result of this pair'}</h2>${l?`<button type="button" class="pd-link" data-pd-cmp="${g}" title="Opens Batch Performance, Compare, on this pair">${psIcon(PD_CHART,18)}See the graphs for 3 batches</button>`:''}</div>
    ${say?`<p class="pd-note" role="status">${say}</p>`:''}<div class="pd-grid">${tiles}</div>
    <button type="button" class="pd-btn" data-pd-sheds="${g}" aria-expanded="${open}" title="${open?'Fold the shed by shed table':'Each shed on its own'+(l?', against the last batch':'')}">${open?'Hide':'Show'} each shed</button>${open?pdShedTable(r,l,l?key:''):''}
    <p class="pd-note">${pdNote(g,r,L)}</p></div></section>`;
}
document.addEventListener('click',e=>{
  if(!e.target.closest)return;
  const s=e.target.closest('[data-pd-sheds]');if(s){const g=s.dataset.pdSheds;pd.open[g]=!pd.open[g];pdPaint();const b=document.querySelector(`[data-pd-sheds="${g}"]`);if(b)b.focus({preventScroll:true});return;}
  const c=e.target.closest('[data-pd-cmp]');if(c){bevOpen();bevTab='cmp';bc.g=c.dataset.pdCmp;bc.d=null;bevDraw();}
});
