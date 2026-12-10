// ── Compare feed: drag a load to another day or pair (approved mockup, 2026-12-11) ──
// Rules: the day belongs to the truck (a drop on another day changes the load's
// date — a truck shared by pairs moves as one); the tonnes belong to the pair (a
// drop in another pair's table moves this pair's tonnes there; other pairs on the
// truck don't change). Never changes how much is ordered. Drop targets are the
// rows that take an order now (future weekdays). Received loads and past days are
// locked. Test loads drag the same way and stay test loads. Computer only.
// Every move is one Undo step (js/undo.js wraps moveLoad / moveTestDelivery).

let dlDrag=null;          // {kind:'load'|'test', id, fromG, fromIso, kg, label}
let dlOverKey='';         // 'g|iso' of the row under the pointer
let dlLastMoveSub='';     // words for the History list

function dlDayName(isoStr){const d=parseExcelDate(isoStr);return d?fmtShortNoYear(d):isoStr;}
function dlTonnes(kg){return fmtFeed(kg,0);}

// The move itself (also used for the preview, on copies)
function dlApplyLoadMove(loads,id,fromG,toG,dateIso){
  const L=loads.find(l=>String(l.id)===String(id));if(!L)return null;
  const split={...L.splitKg};const siloFor={...(L.siloFor||{})};
  if(toG!==fromG){const amt=Math.round(Number(split[fromG])||0);split[toG]=Math.round(Number(split[toG])||0)+amt;split[fromG]=0;delete siloFor[fromG];delete siloFor[toG];}
  return {...L,date:parseExcelDate(dateIso)||L.date,splitKg:split,siloFor};
}
function moveLoad(id,fromG,toG,dateIso){
  const L=farmLoads.find(l=>String(l.id)===String(id));if(!L)return false;
  if(loadReceived(L)){showToast('This load has been received — edit it in Feed loads.',true);return false;}
  const nv=dlApplyLoadMove(farmLoads,id,fromG,toG,dateIso);
  const kg=Math.round(Number(L.splitKg[fromG])||0);
  const ft=(FEED_TYPES.find(f=>f.id===L.feedType)||{}).label||'';
  const fromDay=dlDayName(iso(dateOnly(L.date))),toDay=dlDayName(dateIso);
  const others=[1,2,3,4].filter(g=>g!==fromG&&g!==toG&&Number(L.splitKg[g])>0);
  const res=saveLoad({...nv,plannedKg:L.plannedKg,date:nv.date});
  if(!res||res.__error){showToast('Could not move the load.',true);return false;}
  if(typeof updateLoadsDot==='function')updateLoadsDot();
  dlLastMoveSub=`${dlTonnes(kg)}${ft?' '+ft:''} · ${pairLabel(fromG)} ${fromDay} → ${pairLabel(toG)} ${toDay}`;
  let extra='';
  if(others.length&&fromDay!==toDay)extra+=` The rest of this truck (${others.map(g=>`${dlTonnes(Number(L.splitKg[g]))} for ${pairLabel(g)}`).join(', ')}) moved with it.`;
  if(L.docket)extra+=` It has docket ${L.docket} — already dispatched?`;
  render();
  undoToast(`Moved ${dlLastMoveSub.replace(' · ',': ')}.${extra}`,'Undo',()=>undoStep('undo'));
  return true;
}
function moveTestDelivery(fromG,id,toG,dateIso){
  const list=testDeliveries[fromG]||[];const t=list.find(x=>x.id===id);if(!t)return false;
  const d=parseExcelDate(dateIso);if(!d)return false;
  const fromDay=dlDayName(iso(dateOnly(t.date)));
  testDeliveries[fromG]=list.filter(x=>x.id!==id);
  (testDeliveries[toG]=testDeliveries[toG]||[]).push({...t,date:d});
  testDeliveries[toG].sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
  dlLastMoveSub=`${dlTonnes(t.amountKg)} · ${pairLabel(fromG)} ${fromDay} → ${pairLabel(toG)} ${dlDayName(dateIso)}`;
  render();
  undoToast(`Moved test load ${dlLastMoveSub.replace(' · ',': ')}.`,'Undo',()=>undoStep('undo'));
  return true;
}

// ── Preview: End balance old → new in the pairs the move touches ──
function dlPreview(toG,dateIso){
  dlClearPreview();
  if(!dlDrag)return;
  const groups=[...new Set([dlDrag.fromG,toG])];
  const keepLoads=farmLoads,keepTests=testDeliveries;
  let after={};
  try{
    if(dlDrag.kind==='load'){
      const nv=dlApplyLoadMove(farmLoads,dlDrag.id,dlDrag.fromG,toG,dateIso);if(!nv)return;
      const L=farmLoads.find(l=>String(l.id)===String(dlDrag.id));
      [1,2,3,4].forEach(g=>{if(Number(L.splitKg[g])>0&&!groups.includes(g))groups.push(g);});   // a day move shifts the whole truck
      farmLoads=farmLoads.map(l=>String(l.id)===String(dlDrag.id)?nv:l);
    }else{
      const t=(testDeliveries[dlDrag.fromG]||[]).find(x=>x.id===dlDrag.id);if(!t)return;
      const td={...testDeliveries};td[dlDrag.fromG]=(td[dlDrag.fromG]||[]).filter(x=>x.id!==dlDrag.id);td[toG]=(td[toG]||[]).concat([{...t,date:parseExcelDate(dateIso)}]);
      testDeliveries=td;
    }
    groups.forEach(g=>{const f=computeSiloForecast(g,siloRange);after[g]={};(f.rows||[]).forEach(r=>{after[g][iso(r.date)]=r.balance;});});
  }catch(e){after={};}
  finally{farmLoads=keepLoads;testDeliveries=keepTests;}
  document.querySelectorAll('#compareFeedModal td[data-eb]').forEach(td=>{
    const [g,d]=td.dataset.eb.split('|');const nb=after[g]&&after[g][d];
    if(nb==null)return;const ob=td.dataset.ebv!=null?Number(td.dataset.ebv):null;
    if(ob==null||Math.abs(nb-ob)<1)return;
    td.dataset.ebOld=td.innerHTML;
    td.classList.add('dl-pv');td.classList.toggle('dl-pv-bad',nb<=0);
    td.innerHTML=`<s>${fmtFeed(ob)}</s> <b>${fmtFeed(nb)}</b>`;
  });
}
function dlClearPreview(){
  document.querySelectorAll('#compareFeedModal td.dl-pv').forEach(td=>{if(td.dataset.ebOld!=null)td.innerHTML=td.dataset.ebOld;delete td.dataset.ebOld;td.classList.remove('dl-pv','dl-pv-bad');});
}
function dlClearOver(){document.querySelectorAll('#compareFeedModal tr.dl-over').forEach(tr=>{tr.classList.remove('dl-over');tr.removeAttribute('data-dl-label');});dlOverKey='';}
function dlEnd(){dlClearOver();dlClearPreview();document.body.classList.remove('dl-dragging');document.querySelectorAll('.dl-item.dl-lift').forEach(x=>x.classList.remove('dl-lift'));dlDrag=null;}

// ── Pointer events (HTML drag and drop) ──
document.addEventListener('dragstart',e=>{
  const it=e.target.closest&&e.target.closest('#compareFeedModal [data-drag-load],#compareFeedModal [data-drag-test]');if(!it)return;
  if(it.dataset.dragLoad){const [id,g,d]=it.dataset.dragLoad.split('|');const L=farmLoads.find(l=>String(l.id)===id);if(!L){e.preventDefault();return;}
    const ft=(FEED_TYPES.find(f=>f.id===L.feedType)||{}).label||'';
    dlDrag={kind:'load',id,fromG:Number(g),fromIso:d,kg:Math.round(Number(L.splitKg[g])||0),label:`${dlTonnes(Number(L.splitKg[g])||0)}${ft?' '+ft:''}`};}
  else{const [g,id,d]=it.dataset.dragTest.split('|');const t=(testDeliveries[g]||[]).find(x=>x.id===id);if(!t){e.preventDefault();return;}
    dlDrag={kind:'test',id,fromG:Number(g),fromIso:d,kg:Number(t.amountKg)||0,label:`test ${dlTonnes(t.amountKg)}`};}
  try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dlDrag.label);}catch(_){}
  // the picture under the pointer: "Move 30 t Finisher · from Sheds 3–4 Thu 10 Dec"
  const gh=document.createElement('div');gh.className='dl-ghost';gh.innerHTML=`<b>Move ${escapeHtml(dlDrag.label)}</b><span>${escapeHtml(pairLabel(dlDrag.fromG))} · ${escapeHtml(dlDayName(dlDrag.fromIso))}</span>`;
  document.body.appendChild(gh);try{e.dataTransfer.setDragImage(gh,16,16);}catch(_){}setTimeout(()=>gh.remove(),0);
  requestAnimationFrame(()=>{document.body.classList.add('dl-dragging');it.classList.add('dl-lift');});
});
document.addEventListener('dragover',e=>{
  if(!dlDrag)return;
  const tr=e.target.closest&&e.target.closest('#compareFeedModal tr[data-forecast-date]');
  if(!tr){if(dlOverKey){dlClearOver();dlClearPreview();}return;}
  const g=Number(tr.dataset.forecastGroup),d=tr.dataset.forecastDate;
  if(g===dlDrag.fromG&&d===dlDrag.fromIso){if(dlOverKey){dlClearOver();dlClearPreview();}return;}
  e.preventDefault();try{e.dataTransfer.dropEffect='move';}catch(_){}
  const key=g+'|'+d;if(key===dlOverKey)return;
  dlClearOver();dlOverKey=key;tr.classList.add('dl-over');
  tr.setAttribute('data-dl-label',`Drop here · +${dlTonnes(dlDrag.kg)}${g!==dlDrag.fromG?' to '+pairLabel(g):''}`);
  const cell=tr.querySelector('td.dl-cell');if(cell)cell.setAttribute('data-dl-label',tr.getAttribute('data-dl-label'));
  dlPreview(g,d);
});
document.addEventListener('drop',e=>{
  if(!dlDrag)return;
  const tr=e.target.closest&&e.target.closest('#compareFeedModal tr[data-forecast-date]');
  const drag=dlDrag;dlEnd();
  if(!tr)return;e.preventDefault();
  const g=Number(tr.dataset.forecastGroup),d=tr.dataset.forecastDate;
  if(g===drag.fromG&&d===drag.fromIso)return;
  if(drag.kind==='load')moveLoad(drag.id,drag.fromG,g,d);else moveTestDelivery(drag.fromG,drag.id,g,d);
});
document.addEventListener('dragend',()=>{if(dlDrag)dlEnd();});
