// Silo reading popup (2026-12-02): the book icon next to a date in the Feed Balance Forecast opens that
// day's reading — each silo drawn with its level, tonnes and % full, its state (open / closed / held),
// and the delivery added after the reading into its booked silos. Desktop: a popup by the icon;
// phone: a bottom sheet. Closes on the X, a tap outside or Escape. (Before, a click deleted the reading.)
let readingPop=null;   // {g,date}
function readingPopData(g,dateIso){
  const r=readingOnDate(g,dateIso);if(!r)return null;
  const D=dateOnly(dateIso);const kg=[1,2,3].map(n=>ringsToKg(r['silo'+n+'Rings']));
  const off=[1,2,3].map(n=>r['silo'+n+'Rings']===null||r['silo'+n+'Rings']===undefined);
  const held=heldSilosOf(g,r);const open=readingOpenField(r).open||[];
  const loads=pairLoadsOn(g,D);const morning=readingIsMorning(r);
  const inc=readingIncludesDayDelivery(r,g);
  const add=[0,0,0];let added=0,overflow=0;
  if(morning&&!inc&&loads.length){
    const lvl=kg.slice();
    loads.forEach(l=>{let left=loadKgToPairBefore(l,g);const list=loadSilosFor(l,g);
      const targets=list.length?list:[[1,2,3].filter(n=>!held.includes(n)).sort((a,b)=>lvl[a-1]-lvl[b-1])[0]];
      targets.forEach(n=>{if(!n||left<=0.5)return;const put=Math.min(left,Math.max(0,SILO_CAP_KG-lvl[n-1]));lvl[n-1]+=put;add[n-1]+=put;left-=put;});
      if(left>0.5){const j=[1,2,3].filter(n=>!targets.includes(n)&&!held.includes(n)).sort((a,b)=>lvl[a-1]-lvl[b-1])[0];
        if(j){const put=Math.min(left,Math.max(0,SILO_CAP_KG-lvl[j-1]));lvl[j-1]+=put;add[j-1]+=put;left-=put;}overflow+=Math.max(0,left);}
      added+=loadKgToPairBefore(l,g);});
  }
  const total=kg[0]+kg[1]+kg[2];
  let eat=0;if(morning){try{eat=groupDailyFeedOn(shedsForGroup(g),D)||0;}catch(e){}}
  return {g,r,D,kg,off,held,open,loads,morning,inc,add,added,overflow,total,eat,end:Math.max(0,total+add.reduce((a,b)=>a+b,0)-eat),
    heldKg:held.reduce((a,n)=>a+kg[n-1],0)};
}
function readingPopSiloHtml(x,n){
  const i=n-1,k=x.kg[i],a=x.add[i];const pct=Math.round(k/SILO_CAP_KG*100),addPct=Math.round(Math.min(SILO_CAP_KG-k,a)/SILO_CAP_KG*100);
  const held=x.held.includes(n),open=x.open.includes(n);
  const st=x.off[i]&&!a?'Off':held?'Held':open?'Open':k<=0.5?'Empty':'Closed';
  const cls=held?'held':open?'open':'';
  const after=a>0.5?`<span class="rp-add">+${fmtFeed(a,1)} later${k+a>=SILO_CAP_KG-500?' · full':''}</span>`:held?`<span class="rp-sub">${escapeHtml(heldFeedLabel(x.g,n).toLowerCase())}</span>`:'<span class="rp-sub">&nbsp;</span>';
  return `<div class="rp-silo ${cls}"><div class="rp-tank" role="img" aria-label="Silo ${siloNumber(x.g,n)}: ${fmtFeed(k,0)}, ${pct}% full${a>0.5?`, ${fmtFeed(a,1)} added after the reading`:''}"><div class="rp-fill" style="height:${pct}%"></div>${a>0.5?`<div class="rp-fill-add" style="bottom:${pct}%;height:${addPct}%"></div>`:''}</div>
    <span class="rp-name">Silo ${siloNumber(x.g,n)} · ${st}</span><span class="rp-kg">${fmtFeed(k,0)} <small>${pct}%</small></span>${after}</div>`;
}
function readingPopHtml(g,dateIso){
  const x=readingPopData(g,dateIso);if(!x)return '';
  const when=x.r.at?' · '+fmtClock(x.r.at):'';
  const sil=arr=>[...new Set(arr)].map(n=>'Silo '+siloNumber(g,n)).join(', then ');
  let del='';
  if(x.loads.length){
    const kgDay=x.loads.reduce((a,l)=>a+loadKgToPairBefore(l,g),0);
    const types=[...new Set(x.loads.map(l=>l.feedType).filter(Boolean))].map(t=>feedTypeLabel(t).toLowerCase()).join(' + ');
    const dockets=x.loads.map(l=>l.docket).filter(Boolean);
    const booked=x.loads.flatMap(l=>loadSilosFor(l,g));
    if(x.morning&&!x.inc){
      const parts=[1,2,3].filter(n=>x.add[n-1]>0.5).map(n=>`Silo ${siloNumber(g,n)} +${fmtFeed(x.add[n-1],1)}${x.kg[n-1]+x.add[n-1]>=SILO_CAP_KG-500?' (full)':''}`);
      del=`<div class="rp-del">${SVG_TRUCK}<div><b>Delivery after the reading:</b> ${fmtFeed(kgDay,1)}${types?' '+escapeHtml(types):''}${dockets.length?` (docket ${escapeHtml(dockets.join(', '))})`:''}${booked.length?`, booked into ${sil(booked)}`:''}. ${parts.join(', ')}.${x.overflow>0.5?` ${fmtFeed(x.overflow,1)} has no room.`:''} <span class="rp-muted">Striped = added after the reading.</span></div></div>`;
    }else del=`<div class="rp-del in">${SVG_TRUCK}<div><b>Delivery already in this reading:</b> ${fmtFeed(kgDay,1)}${types?' '+escapeHtml(types):''}${booked.length?` into ${sil(booked)}`:''}.</div></div>`;
  }
  const isToday=iso(x.D)===iso(new Date());
  return `<div class="rp-head"><div><div class="rp-title">${escapeHtml(pairLabel(g))} · ${escapeHtml(x.D.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}))}</div>
      <div class="rp-meta">${x.morning?'Morning':'Evening'} reading${when} · ${fmtFeed(x.total,0)} in the silos</div></div>
      <button type="button" class="rp-x" data-rp-close aria-label="Close" title="Close">${SVG_X}</button></div>
    <div class="rp-silos">${[1,2,3].map(n=>readingPopSiloHtml(x,n)).join('')}</div>
    ${del}
    <div class="rp-foot"><span class="rp-end" title="The reading${x.add.some(a=>a>0.5)?' plus the delivery after it':''}${x.morning?', less the day\'s feed':''}">End of day <b>${fmtFeed(x.end,1)}</b>${x.heldKg>0.5?` <span class="rp-muted">(incl. ${fmtFeed(x.heldKg,0)} held)</span>`:''}</span>
      <span class="rp-btns"><button type="button" class="rp-btn rp-delete" data-rp-delete="${g}|${escapeAttr(x.r.date)}" title="Delete this reading (asks first)">Delete</button>${isToday?`<button type="button" class="rp-btn rp-edit" data-rp-edit="${g}" title="Open the silo readings to change today's rings">Edit reading</button>`:''}</span></div>`;
}
function readingPopPhone(){return window.matchMedia('(max-width:768px)').matches;}
function openReadingPop(g,dateIso,anchor){
  closeReadingPop();
  const html=readingPopHtml(g,dateIso);if(!html)return;
  readingPop={g,date:dateIso};
  const phone=readingPopPhone();
  const back=document.createElement('div');back.id='readingPopBack';back.className='rp-back'+(phone?' phone':'');back.setAttribute('data-rp-close','');
  const box=document.createElement('div');box.id='readingPop';box.className='rp-box'+(phone?' rp-sheet':' rp-pop');
  box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',`Silo reading, ${pairLabel(g)}, ${dateIso}`);
  box.innerHTML=(phone?'<div class="rp-grab" aria-hidden="true"></div>':'')+html;
  document.body.appendChild(back);document.body.appendChild(box);
  if(!phone&&anchor&&anchor.getBoundingClientRect){
    const a=anchor.getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight,vw=window.innerWidth,vh=window.innerHeight;
    let left=Math.min(Math.max(12,a.left-16),vw-w-12),top=a.bottom+8;
    if(top+h>vh-12)top=Math.max(12,a.top-h-8);
    box.style.left=left+'px';box.style.top=top+'px';
  }
  requestAnimationFrame(()=>box.classList.add('in'));
  const x=box.querySelector('.rp-x');if(x)try{x.focus({preventScroll:true});}catch(e){}
}
function closeReadingPop(){readingPop=null;['readingPop','readingPopBack'].forEach(id=>{const el=document.getElementById(id);if(el)el.remove();});}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-reading-pop]');
  if(b){e.preventDefault();e.stopPropagation();const [g,d]=b.dataset.readingPop.split('|');
    if(readingPop&&readingPop.g===Number(g)&&readingPop.date===d){closeReadingPop();return;}
    openReadingPop(Number(g),d,b);return;}
  if(!document.getElementById('readingPop'))return;
  if(e.target.closest('[data-rp-close]')){e.preventDefault();closeReadingPop();return;}
  const dl=e.target.closest('[data-rp-delete]');
  if(dl){e.preventDefault();e.stopPropagation();const [g,d]=dl.dataset.rpDelete.split('|');closeReadingPop();deleteSiloReading(Number(g),d);return;}
  const ed=e.target.closest('[data-rp-edit]');
  if(ed){e.preventDefault();e.stopPropagation();const g=Number(ed.dataset.rpEdit);closeReadingPop();openSiloModal();try{toggleSiloGroup(g,true);}catch(err){}return;}
},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('readingPop')){e.stopPropagation();closeReadingPop();}},true);
window.addEventListener('resize',()=>{if(readingPop&&document.getElementById('readingPop')){const p=readingPop,ph=readingPopPhone(),isSheet=document.getElementById('readingPop').classList.contains('rp-sheet');if(ph!==isSheet)closeReadingPop();}});
