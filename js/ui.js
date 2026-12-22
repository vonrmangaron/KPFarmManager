function showToast(msg,isError){const el=document.getElementById('toast');if(!el)return;el.classList.remove('has-action');el.textContent=msg;el.classList.toggle('error',!!isError);el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200);}
// Toast with an Undo button (stays 10 s)
function showUndoToast(msg,undoFn){
  const el=document.getElementById('toast');if(!el)return;
  el.classList.remove('error');el.classList.add('has-action','show');
  el.innerHTML=`<span>${escapeHtml(msg)}</span><button type="button" class="toast-undo">Undo</button>`;
  el.querySelector('.toast-undo').addEventListener('click',()=>{clearTimeout(toastTimer);el.classList.remove('show','has-action');undoFn();});
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show','has-action'),10000);
}

// ── Bulk select & delete (Predicted pickups, Logged pickups, Feed loads,
//    Silo readings). One list can be in select mode at a time.
//    Keys: 'pp:<shed>' 'pk:<shed>' 'loads' 'rd:<group>' ──
let bulkSel=null; // {key, ids:Set}
function bulkActive(key){return !!bulkSel&&bulkSel.key===key;}
function bulkRefresh(){render();refreshLoadsViews();}
function bulkStart(key){bulkSel={key,ids:new Set()};bulkRefresh();}
function bulkCancel(){bulkSel=null;bulkRefresh();}
function bulkCheckbox(key,id,label){
  if(!bulkActive(key))return '';
  return `<input type="checkbox" class="bulk-cb" data-bulk-id="${escapeAttr(id)}" ${bulkSel.ids.has(String(id))?'checked':''} aria-label="Select ${escapeAttr(label||'row')}" />`;
}
// Header control: "Select" button, or the select-mode bar
function bulkToolbar(key,allIds,noun){
  if(!allIds.length)return '';
  if(!bulkActive(key))return `<button type="button" class="bulk-start" data-bulk-start="${escapeAttr(key)}" title="Select several to delete">☑ Select</button>`;
  const n=bulkSel.ids.size;const all=n>0&&allIds.every(id=>bulkSel.ids.has(String(id)));
  return `<span class="bulk-bar"><label class="bulk-all"><input type="checkbox" data-bulk-all="${escapeAttr(key)}" data-bulk-ids="${escapeAttr(allIds.join('\u001f'))}" ${all?'checked':''} /> All</label><button type="button" class="bulk-del" data-bulk-delete="${escapeAttr(key)}" ${n?'':'disabled'}>🗑 Delete ${n||''} ${noun}</button><button type="button" class="bulk-cancel" data-bulk-cancel="1">Cancel</button></span>`;
}
function bulkToggle(id,on){if(!bulkSel)return;id=String(id);if(on)bulkSel.ids.add(id);else bulkSel.ids.delete(id);bulkRefresh();}
function bulkToggleAll(ids,on){if(!bulkSel)return;ids.forEach(id=>{if(on)bulkSel.ids.add(String(id));else bulkSel.ids.delete(String(id));});bulkRefresh();}
function bulkDelete(){
  if(!bulkSel||!bulkSel.ids.size)return;
  const {key}=bulkSel;const ids=[...bulkSel.ids];const n=ids.length;
  const [kind,arg]=key.split(':');const num=Number(arg);
  const plural=(w)=>`${n} ${w}${n===1?'':'s'}`;
  let what,apply,snapshot,restore;
  if(kind==='pp'||kind==='pk'){
    const idx=num-1;const shed=farmData&&farmData.sheds[idx];if(!shed)return;
    snapshot=structuredClone(shed);
    restore=()=>{farmData.sheds[idx]=snapshot;saveState();};
    if(kind==='pp'){what=`${plural('planned pickup')} from Shed ${num}`;apply=()=>{shed.predictedPickups=(shed.predictedPickups||[]).filter(pp=>!ids.includes(String(pp.id)));saveState();};}
    else{what=`${plural('logged pickup')} from Shed ${num}`;apply=()=>{shed.pickups=(shed.pickups||[]).filter(p=>!ids.includes(iso(p.date)));reflowShedPickups(shed);reconcilePredictedPickups(shed);saveState();};}
  }else if(kind==='loads'){
    snapshot=structuredClone(farmLoads);
    what=plural('feed load');
    apply=()=>{farmLoads=farmLoads.filter(l=>!ids.includes(String(l.id)));saveFarmLoads();updateLoadsDot();};
    restore=()=>{farmLoads=snapshot;saveFarmLoads();updateLoadsDot();};
  }else if(kind==='rd'){
    const s=siloData[num];if(!s)return;
    snapshot=structuredClone({readings:s.readings||[],log:s.log||[]});
    what=`${plural('silo reading')} from ${pairLabel(num)}`;
    apply=()=>{
      const eids=ids.filter(x=>x.startsWith('e:')).map(x=>x.slice(2)),days=ids.filter(x=>x.startsWith('d:')).map(x=>x.slice(2));
      const touched=new Set();s.log=(s.log||[]).filter(e=>{if(eids.includes(e.id)){touched.add(e.date);return false;}return true;});
      s.readings=(s.readings||[]).filter(r=>!days.includes(String(r.date)));touched.forEach(d=>resyncDayReading(num,d));saveSiloData();};
    restore=()=>{siloData[num].readings=snapshot.readings;siloData[num].log=snapshot.log;saveSiloData();};
  }else return;
  const extra=kind==='pk'?'\n\nThese are official pickup records.':kind==='rd'?'\n\nThe feed balance re-anchors on the latest remaining reading.':'';
  if(!confirm(`Delete ${what}?${extra}\n\nYou can undo this for 10 seconds.`))return;
  apply();schedulePush();bulkSel=null;bulkRefresh();
  showUndoToast(`🗑️ Deleted ${what}.`,()=>{restore();schedulePush();bulkRefresh();showToast('↩ Restored.');});
}
function renderDeliveriesSummary(group){
  const summary=groupLoadSummary(group);const totalOrders=summary.loadCount;
  if(totalOrders===0)return `<span class="count">No loads affecting these sheds</span>`;
  const orderWord=totalOrders===1?'load':'loads';
  const activeTypes=['starter','grower','finisher','withdrawal','unspecified'].map(k=>({id:k,label:summary.buckets[k].label,loads:summary.buckets[k].loads,blocks:summary.buckets[k].blocks})).filter(x=>x.loads>0);
  const chips=activeTypes.map(t=>`<span class="chip ${t.id}">${t.label} <span class="num">${fmtBlocks(t.blocks)}</span></span>`).join('');
  return `<span class="count">${totalOrders} ${orderWord}</span><span class="delivery-type-chips">${chips}</span>`;
}
/* === END PART 1 — Part 2 continues with openSettingsDrawer through DOMContentLoaded === */
function openSettingsDrawer(){
  settingsDrawerOpen=true;renderSettingsDrawerBody();
  const drawer=document.getElementById('settingsDrawer');const scrim=document.getElementById('settingsScrim');
  if(drawer)drawer.classList.add('open');if(scrim)scrim.classList.add('open');
  if(drawer)drawer.setAttribute('aria-hidden','false');
}
function closeSettingsDrawer(){
  settingsDrawerOpen=false;
  const drawer=document.getElementById('settingsDrawer');const scrim=document.getElementById('settingsScrim');
  if(drawer)drawer.classList.remove('open');if(scrim)scrim.classList.remove('open');
  if(drawer)drawer.setAttribute('aria-hidden','true');
}
function settingsIcon(name){
  const icons={
    import:'<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    cloud:'<path d="M17.5 19H7a5 5 0 1 1 1.3-9.8 6 6 0 0 1 11.4 2.4A4 4 0 0 1 17.5 19z"/>',
    farm:'<path d="M3 21V10l9-6 9 6v11"/><path d="M9 21v-6h6v6"/><path d="M3 21h18"/>',
    archive:'<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    document:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/>',
    sync:'<path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
    swap:'<path d="M8 3 4 7l4 4"/><path d="M4 7h11a5 5 0 0 1 5 5v1"/><path d="m16 21 4-4-4-4"/><path d="M20 17H9a5 5 0 0 1-5-5v-1"/>',
    unplug:'<path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/>',
    scale:'<path d="M12 3v18"/><path d="M7 21h10"/><path d="M5 7h14"/><path d="m5 7-3 6a3 3 0 0 0 6 0z"/><path d="m19 7-3 6a3 3 0 0 0 6 0z"/>',
    shield:'<path d="M12 3 5 6v6c0 4.4 3 7.7 7 9 4-1.3 7-4.6 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    key:'<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 9.2-9.2"/><path d="m17 6 3 3"/><path d="m14 9 2 2"/>',
    bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
}
function renderSettingsDrawerBody(){
  const body=document.getElementById('settingsDrawerBody');if(!body)return;
  const sections=[renderSettingsUnitsCard(),renderSettingsDataCard(),renderSettingsSyncCard(),renderSettingsBatchHistoryCard(),renderSettingsFarmHistoryCard(),renderSettingsNotificationsCard(),renderSettingsReportsCard()];
  body.innerHTML=sections.join('<div class="settings-divider"></div>')+'<div class="settings-foot">Backed up to <strong>'+escapeHtml(SYNC_REPO)+'</strong> on GitHub</div><div class="settings-foot settings-credit">Made by Von Mangaron · Personal use only · Not for commercial use</div>';
  // Bind notification checkboxes directly — belt-and-braces alongside the
  // document-level delegated change handler.
  if(typeof bindNotifCheckboxes==='function')bindNotifCheckboxes();
}
// ── Farm profile: farm name and the silo numbers painted on the farm ──
let farmProfileOpen=false,fpDraft=null;
// Edits are a draft until Save changes; Cancel (or ✕) leaves everything as it was
function fpSiloNo(start,g,n){return start!=null?start+(g-1)*3+n-1:n;}
function fpManagerNow(){return typeof managerNameShown==='function'?managerNameShown():'';}
function fpDirty(){return !!fpDraft&&(String(fpDraft.name||'')!==String(farmDisplayName||'')||fpDraft.start!==siloStart()||String(fpDraft.manager||'').trim()!==String(fpManagerNow()||''));}
function farmProfileBodyHtml(){
  const d=fpDraft||{name:farmDisplayName,start:siloStart()};
  const cloudId=syncFarmName?`Your cloud farm ID stays <strong>${escapeHtml(syncFarmName)}</strong> — this only changes what you see.`:'Only changes what you see on this device.';
  const st=d.start;
  const preview=[1,2,3,4].map(g=>`<div class="fp-pair"><span>${pairLabel(g)}</span><b>${[1,2,3].map(n=>'Silo '+fpSiloNo(st,g,n)).join(' · ')}</b></div>`).join('');
  const mgr=syncFarmName?`<input type="text" class="settings-input" id="fpManager" value="${escapeAttr(d.manager||'')}" placeholder="e.g. Von" autocomplete="name" maxlength="40" />
      <p class="fp-note">One name for the whole farm. Tasks and the Crew app use it: tasks assigned to the manager stay off workers' phones.</p>`:`<p class="fp-note">Connect this device to a farm to set the manager.</p>`;
  return `<div class="fp-sec">
      <label class="fp-lbl" for="fpManager">Manager</label>
      ${mgr}
    </div>
    <div class="fp-sec">
      <label class="fp-lbl" for="fpFarmName">Farm name</label>
      <input type="text" class="settings-input" id="fpFarmName" value="${escapeAttr(d.name||'')}" placeholder="${escapeAttr(syncFarmName||'e.g. Kiripark Farm')}" autocomplete="off" maxlength="40" />
      <p class="fp-note">${cloudId} Leave empty to use the cloud farm ID.</p>
    </div>
    <div class="fp-sec">
      <div class="fp-lbl">Silo numbers</div>
      <p class="fp-note">The numbers painted on your silos, 3 per pair. Enter 1 to 12 and Sheds 1–2 get Silo 1 · 2 · 3, Sheds 3–4 get Silo 4 · 5 · 6, and so on.</p>
      <div class="fp-range"><input type="number" class="settings-input fp-num" id="fpSiloFrom" min="1" max="990" step="1" inputmode="numeric" value="${st!=null?st:''}" placeholder="1" aria-label="First silo number"><span>to</span><input type="number" class="settings-input fp-num" id="fpSiloTo" min="12" max="1001" step="1" inputmode="numeric" value="${st!=null?st+11:''}" placeholder="12" aria-label="Last silo number">${st!=null?'<button type="button" class="fp-clear" id="fpSiloClear">Clear</button>':''}</div>
      <div class="fp-preview">${preview}</div>
      ${st==null?'<p class="fp-note">Not set — each pair shows Silo 1 · 2 · 3.</p>':''}
    </div>
    <div class="fp-actions"><span class="fp-state" id="fpState">${fpDirty()?'Unsaved changes':'No changes'}</span><button type="button" class="fp-cancel" id="fpCancel">Cancel</button><button type="button" class="fp-save" id="fpSave"${fpDirty()?'':' disabled'}>Save changes</button></div>`;
}
function openFarmProfile(){const m=document.getElementById('farmProfileModal'),b=document.getElementById('farmProfileBody');if(!m||!b)return;fpDraft={name:farmDisplayName||'',start:siloStart(),manager:fpManagerNow()};b.innerHTML=farmProfileBodyHtml();farmProfileOpen=true;m.classList.add('open');m.setAttribute('aria-hidden','false');}
function closeFarmProfile(force){if(!force&&fpDirty()&&!confirm('Discard your changes to the farm profile?'))return;farmProfileOpen=false;fpDraft=null;const m=document.getElementById('farmProfileModal');if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}render();}
function refreshFarmProfile(){const b=document.getElementById('farmProfileBody');if(farmProfileOpen&&b)b.innerHTML=farmProfileBodyHtml();}
function fpRefreshState(){const d=fpDirty();const st=document.getElementById('fpState'),sv=document.getElementById('fpSave');if(st)st.textContent=d?'Unsaved changes':'No changes';if(sv)sv.disabled=!d;}
// Draft edits (nothing is saved until Save changes)
function fpSetName(v){if(!fpDraft)return;fpDraft.name=String(v||'').slice(0,40);fpRefreshState();}
function fpSetManager(v){if(!fpDraft)return;fpDraft.manager=String(v||'').slice(0,40);fpRefreshState();}
function fpSetStart(v){if(!fpDraft)return;const n=Number(v);fpDraft.start=(String(v??'').trim()===''||!Number.isInteger(n)||n<1||n>990)?null:n;refreshFarmProfile();}
async function saveFarmProfile(){if(!fpDraft)return;const d=fpDraft;
  const mgr=String(d.manager||'').trim().replace(/\s+/g,' ');
  if(syncFarmName&&mgr!==String(fpManagerNow()||'')){
    if(!mgr){showToast('Enter the manager’s name.',true);document.getElementById('fpManager')?.focus();return;}
    const sv=document.getElementById('fpSave');if(sv){sv.disabled=true;sv.textContent='Saving…';}
    const ok=await saveManagerName(mgr);
    if(sv){sv.textContent='Save changes';sv.disabled=false;}
    if(!ok){showToast('Could not save the manager name. Check your connection.',true);return;}
  }
  if(String(d.name||'')!==String(farmDisplayName||''))setFarmDisplayName(d.name);if(d.start!==siloStart())setSiloStart(d.start==null?'':d.start);closeFarmProfile(true);showToast('Farm profile saved.');}
// from = first silo number (the range is always 12: 3 per pair)
function setSiloStart(v){const n=Number(v);predState.siloStart=(String(v??'').trim()===''||!Number.isInteger(n)||n<1||n>990)?null:n;savePredState();schedulePush();refreshFarmProfile();render();}
function renderSettingsUnitsCard(){
  const u=typeof sdUnit==='function'?sdUnit():feedUnit();
  const opt=(v,lbl)=>`<button type="button" class="settings-seg-opt${u===v?' active':''}" data-feed-unit="${v}" aria-pressed="${u===v}">${lbl}</button>`;
  return `<div class="settings-section">
    <div class="settings-section-head"><span class="settings-icon">${settingsIcon('scale')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Units</h4></div></div>
    <p class="settings-section-desc">Unit for every feed amount you see or type: loads, dockets, silo stock, forecasts, carry-over and leftover.</p>
    <div class="settings-unit-row"><span class="settings-unit-lbl">Feed amounts</span><div class="settings-seg" role="group" aria-label="Feed unit">${opt('kg','Kilograms (kg)')}${opt('t','Tonnes (t)')}</div></div>
    <p class="settings-section-note">Saved on this device only. Bird weights stay in kg.</p>
  </div>`;
}
// Farm history: finished batches the app learns from
let fhFormOpen=false,fhEditId=null;
function renderSettingsFarmHistoryCard(){
  const rows=farmHistorySorted().map(fhRowHtml).join('');
  const ed=fhEditId?farmHistory().find(r=>r.id===fhEditId):null;
  const val={fhBatch:ed&&ed.batch,fhEnd:ed&&ed.endDate,fhPlaced:ed&&ed.placed,fhPicked:ed&&ed.picked,fhLive:ed&&Math.round(ed.liveWeightKg),fhFeed:ed&&feedIn(ed.feedKg),fhAge:ed&&ed.avgAge,fhThinAge:ed&&ed.firstThinAge,fhThinPct:ed&&ed.firstThinShare!=null?+(ed.firstThinShare*100).toFixed(1):null,fhFinalAge:ed&&ed.finalAge,fhFinalKg:ed&&ed.finalAvgKg};
  const f=(id,label,type,ph,extra='')=>`<label class="fh-field"><span>${label}</span><input class="settings-input" id="${id}" type="${type}" placeholder="${ph}" value="${val[id]!=null?escapeAttr(String(val[id])):''}" ${extra}/></label>`;
  const form=fhFormOpen?`<div class="fh-form">
      ${f('fhBatch','Batch','text','e.g. 2601','maxlength="32" autocomplete="off"')}
      ${f('fhEnd','Last pickup date','date','')}
      ${f('fhPlaced','Birds placed','number','421137','min="1" step="1" inputmode="numeric"')}
      ${f('fhPicked','Birds picked up','number','387474','min="1" step="1" inputmode="numeric"')}
      ${f('fhLive','Total live weight (kg)','number','1101060','min="1" step="1" inputmode="decimal"')}
      ${f('fhFeed',`Total feed (${feedUnit()}, after leftover)`,'number',feedUnit()==='t'?'1888.08':'1888080',`min="0" step="${feedStep()}" inputmode="decimal"`)}
      ${f('fhAge','Average age (days)','number','43.82','min="1" step="0.01" inputmode="decimal"')}
      ${f('fhThinAge','First thin age (days, optional)','number','32','min="1" step="1" inputmode="numeric"')}
      ${f('fhThinPct','First thin (% of birds, optional)','number','15','min="0" max="100" step="0.1" inputmode="decimal"')}
      ${f('fhFinalAge','Last pickup age (days, optional)','number','53','min="1" step="1" inputmode="numeric"')}
      ${f('fhFinalKg','Last pickup avg weight (kg, optional)','number','3.40','min="0" step="0.01" inputmode="decimal"')}
      <div class="settings-actions"><button class="settings-btn settings-btn-primary" type="button" data-fh-save>${ed?'Save changes':'Save batch'}</button><button class="settings-btn" type="button" data-fh-cancel>Cancel</button></div>
    </div>`:`<button class="fh-add-link" type="button" data-fh-add>＋ Enter a past batch by hand</button>`;
  const cloudHtml=fhCloudBatchesHtml();   // while it looks, don't also say there are none
  return `<div class="settings-section">
    <div class="settings-section-head"><span class="settings-icon">${settingsIcon('archive')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Farm history</h4></div></div>
    <p class="settings-section-desc">Finished batches, for “vs last batch” and pickup-planning suggestions. Saved automatically when you start a new batch.</p>
    ${fhSaveLoadedHtml()}
    ${cloudHtml}
    ${rows?`<div class="fh-list">${rows}</div>`:/Looking for finished/.test(cloudHtml)?'':'<p class="fh-empty">No finished batches yet.</p>'}
    ${form}
  </div>`;
}
// One batch: a compact summary line; tap to open the details
let fhOpenId=null;
function fhRowHtml(r){
  const k=historyKpis(r),open=fhOpenId===r.id;
  const end=r.endDate?fmtShortNoYear(dateOnly(r.endDate)):'';
  const birdsK=r.picked>=10000?Math.round(r.picked/1000)+'k':r.picked.toLocaleString();
  const dd=(label,val)=>val==null||val===''?'':`<div class="fh-kv"><dt>${label}</dt><dd>${val}</dd></div>`;
  const pct=v=>Math.round(v*100)+'%';
  const detail=open?`<div class="fh-detail">
      <dl class="fh-grid">
        ${dd('ALW',`${k.alw.toFixed(3)} kg`)}${dd('Avg age',`${r.avgAge.toFixed(1)} d`)}
        ${dd('Cfcr2.45',k.cfcr.toFixed(3))}
        ${dd('Livability',`${k.livability.toFixed(1)}%`)}${dd('PIF',Math.round(k.pif))}
        ${dd('Placed',r.placed.toLocaleString())}${dd('Picked up',r.picked.toLocaleString())}
        ${dd('Live weight',`${Math.round(r.liveWeightKg).toLocaleString()} kg`)}${dd('Feed',fmtFeed(r.feedKg))}
        ${r.firstThinAge?dd('First thin',`day ${Math.round(r.firstThinAge)}${r.firstThinShare?' · '+pct(r.firstThinShare):''}`):''}
        ${r.finalAge?dd('Last pickup',`day ${Math.round(r.finalAge)}${r.finalAvgKg?' · '+r.finalAvgKg.toFixed(2)+' kg':''}`):''}
        ${r.densTrigger?dd('Thinned at',`${r.densTrigger.toFixed(1)} → ${r.densTarget.toFixed(1)} kg/m²`):''}
        ${r.densMax?dd('Highest density',`${r.densMax.toFixed(1)} kg/m²`):''}${r.pickupsPerShed?dd('Pickups per shed',Math.round(r.pickupsPerShed)):''}
      </dl>
      <div class="fh-actions"><span class="fh-src">${r.source==='auto'?'From the app':'Entered by hand'}</span><button type="button" class="fh-btn" data-fh-edit="${escapeAttr(r.id)}">Edit</button><button type="button" class="fh-btn danger" data-fh-del="${escapeAttr(r.id)}">Delete</button></div>
    </div>`:'';
  return `<div class="fh-item${open?' open':''}">
      <button type="button" class="fh-sum" data-fh-toggle="${escapeAttr(r.id)}" aria-expanded="${open}">
        <span class="fh-id"><b>${escapeHtml(r.batch||'Batch')}</b><small>${end?escapeHtml(end)+' · ':''}${birdsK} birds</small></span>
        <span class="fh-stat"><small>FCR</small><b>${k.fcr.toFixed(3)}</b></span>
        <span class="fh-stat" title="Cfcr2.45: FCR − (ALW − 2.45) × 0.27"><small>Cfcr2.45</small><b>${k.cfcr.toFixed(3)}</b></span>
        <span class="fh-stat"><small>PIF</small><b>${Math.round(k.pif)}</b></span>
        <svg class="fh-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
      </button>${detail}
    </div>`;
}
// Offer to add a finished batch (on screen or found in the cloud): two lines
// plus the one thing to confirm — its total feed.
function fhOfferHtml(r,where,inputAttr,btnAttr){
  const k=historyKpis({...r,feedKg:r.feedKg>0?r.feedKg:1});
  return `<div class="fh-offer">
      <div class="fh-offer-head"><b>${escapeHtml(r.batch||'This batch')}</b> ${where}</div>
      <div class="fh-offer-sub">${r.picked.toLocaleString()} birds · ALW ${k.alw.toFixed(2)} kg · ${r.avgAge.toFixed(1)} d${r.finalAge?` · last pickup d${Math.round(r.finalAge)}`:''}</div>
      <div class="fh-offer-row"><label class="fh-offer-feed"><span>Total feed (${feedUnit()})</span><input class="settings-input" ${inputAttr} type="number" min="0" step="${feedStep()}" inputmode="decimal" value="${r.feedKg>0?feedIn(r.feedKg):''}" placeholder="after leftover" /></label><button class="settings-btn settings-btn-primary" type="button" ${btnAttr}>Add</button></div>
    </div>`;
}
// The batch on screen looks finished and isn't in the history yet: offer to
// save it, with everything worked out from its real pickups. Only the total
// feed is asked for (dockets aren't always in the app for an old batch).
function fhSaveLoadedHtml(){
  let rec=null;try{rec=summarizeCurrentBatch();}catch(e){}
  if(!rec)return '';
  const b=(rec.batch||'').trim();
  if(farmHistory().some(r=>b&&r.batch===b))return '';
  return fhOfferHtml({...rec,batch:b},'is finished — add it to Farm history?','id="fhLoadedFeed"','data-fh-save-loaded');
}
// Finished batches sitting in the cloud (other batch files of this farm)
// that aren't in Farm history yet — add them without switching batches.
let fhCloud={state:'idle',items:[],farm:''};
async function findCloudBatchesForHistory(){
  if(!syncFarmName||fhCloud.state==='loading')return;
  fhCloud={state:'loading',items:[],farm:syncFarmName};if(settingsDrawerOpen)renderSettingsDrawerBody();
  try{
    const listing=await listFarmBatches(syncFarmName);
    if(!listing.ok)throw new Error(listing.reason||'listing');
    const cur=currentBatchKey();const items=[];
    for(const f of listing.files){
      if(f.batchKey===cur)continue;
      try{const res=await fetch(buildBatchUrl(syncFarmName,f.batchKey),{cache:'no-store'});if(!res.ok)continue;const j=await res.json();if(!j||!j.data)continue;
        const rec=summarizeBatchPayload(j.data);if(!rec)continue;if(!rec.batch)rec.batch=f.batchKey||'';
        // Already in the history but saved before thinning-pattern fields existed: fill them in
        const have=farmHistory().find(r=>r.batch&&r.batch===rec.batch);
        if(have&&have.densTrigger==null&&rec.densTrigger!=null){const upd=normalizeHistoryRec({...have,densTrigger:rec.densTrigger,densTarget:rec.densTarget,densMax:rec.densMax,pickupsPerShed:rec.pickupsPerShed,finalAge:have.finalAge!=null?have.finalAge:rec.finalAge,finalAvgKg:have.finalAvgKg!=null?have.finalAvgKg:rec.finalAvgKg,savedAt:Date.now()});if(upd){predState.farmHistory=farmHistory().map(r=>r.id===have.id?upd:r);savePredState();scheduleHistoryPush();if(adjModalOpen)refreshAdjModal(true);}}
        items.push({key:f.batchKey||'',rec});}catch(e){}
    }
    fhCloud={state:'done',items,farm:syncFarmName};
  }catch(e){fhCloud={state:'error',items:[],farm:syncFarmName};}
  if(settingsDrawerOpen)renderSettingsDrawerBody();
  if(typeof activeTab!=='undefined'&&activeTab==='farmsettings'&&typeof setTab!=='undefined'&&setTab==='batches'&&typeof renderSettingsTabBody==='function')renderSettingsTabBody();   // the Settings page stayed on "Looking…"
}
function fhCloudBatchesHtml(){
  if(!syncFarmName)return '';
  if(fhCloud.farm!==syncFarmName&&fhCloud.state!=='loading'){setTimeout(findCloudBatchesForHistory,0);return '<p class="fh-empty">Looking for finished batches in the cloud…</p>';}
  if(fhCloud.state==='loading')return '<p class="fh-empty">Looking for finished batches in the cloud…</p>';
  if(fhCloud.state==='error')return '<p class="settings-section-note">Could not check the cloud for finished batches. <button type="button" class="fh-link" data-fh-find>Try again</button></p>';
  const items=fhCloud.items.filter(it=>!farmHistory().some(r=>r.batch&&r.batch===it.rec.batch));
  if(!items.length)return '';
  return items.map(it=>fhOfferHtml(it.rec,'found in the cloud — finished','data-fh-cloud-feed="'+escapeAttr(it.key)+'"','data-fh-add-cloud="'+escapeAttr(it.key)+'"')).join('');
}
function addCloudBatchToHistory(key){
  const it=fhCloud.items.find(x=>x.key===key);if(!it)return;
  const inp=document.querySelector(`[data-fh-cloud-feed="${CSS.escape(key)}"]`);
  const feedKg=feedOut(inp&&inp.value);
  if(!(feedKg>0)){showToast('Enter the total feed for this batch.',true);if(inp)inp.focus();return;}
  const saved=addFarmHistoryRec({...it.rec,feedKg,savedAt:Date.now()});
  if(!saved){showToast('Could not save this batch.',true);return;}
  renderSettingsDrawerBody();render();showToast(`📚 Added ${saved.batch} to Farm history — FCR ${historyKpis(saved).fcr.toFixed(3)}.`);
}
function saveLoadedBatchToHistory(){
  const rec=summarizeCurrentBatch();if(!rec)return;
  const feedKg=feedOut((document.getElementById('fhLoadedFeed')||{}).value);
  if(!(feedKg>0)){showToast('Enter the total feed for this batch.',true);return;}
  const saved=addFarmHistoryRec({...rec,source:'auto',feedKg});
  if(!saved){showToast('Could not save this batch.',true);return;}
  renderSettingsDrawerBody();render();showToast(`📚 Saved ${saved.batch||'batch'} to Farm history — FCR ${historyKpis(saved).fcr.toFixed(3)}.`);
}
function saveFarmHistoryForm(){
  const v=id=>(document.getElementById(id)||{}).value;
  const feedKg=feedOut(v('fhFeed'));const thinPct=numOrNull(v('fhThinPct'));
  const prev=fhEditId?farmHistory().find(r=>r.id===fhEditId):null;
  const rec=normalizeHistoryRec({...(prev||{}),id:prev?prev.id:undefined,batch:(v('fhBatch')||'').trim(),endDate:v('fhEnd')||'',source:prev?prev.source:'manual',savedAt:Date.now(),placed:v('fhPlaced'),picked:v('fhPicked'),liveWeightKg:v('fhLive'),feedKg,avgAge:v('fhAge'),firstThinAge:numOrNull(v('fhThinAge')),firstThinShare:thinPct!=null?thinPct/100:null,finalAge:numOrNull(v('fhFinalAge')),finalAvgKg:numOrNull(v('fhFinalKg'))});
  if(!rec||!(rec.liveWeightKg>0)||!(rec.feedKg>0)||!(rec.avgAge>0)){showToast('Fill in placed, picked up (≤ placed), live weight, feed and average age.',true);return;}
  predState.farmHistory=farmHistory().filter(r=>!prev||r.id!==prev.id).concat([rec]);savePredState();schedulePush();scheduleHistoryPush();
  fhFormOpen=false;fhEditId=null;renderSettingsDrawerBody();render();showToast(`📚 Saved ${rec.batch||'batch'} — FCR ${historyKpis(rec).fcr.toFixed(3)}.`);
}
function renderSettingsNotificationsCard(){
  return `<div class="settings-section">
    <div class="settings-section-head"><span class="settings-icon">${settingsIcon('bell')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Notifications</h4></div></div>
    <p class="settings-section-desc">Choose which alerts appear in the bell icon at the top of the app.</p>
    <label class="settings-toggle-row">
      <input type="checkbox" id="notifShedPerf" ${(typeof sdNotif==='function'?sdNotif('shedPerformance'):notifPrefs.shedPerformance)?'checked':''} />
      <span class="settings-toggle-text"><strong>Shed performance</strong><br><span class="settings-toggle-sub">Warns when a shed falls significantly behind the growth standard (Settings › Predictions: free range or Ross 308).</span></span>
    </label>
    <label class="settings-toggle-row">
      <input type="checkbox" id="notifFeedBalance" ${(typeof sdNotif==='function'?sdNotif('feedBalance'):notifPrefs.feedBalance)?'checked':''} />
      <span class="settings-toggle-text"><strong>Feed balance</strong><br><span class="settings-toggle-sub">Warns when a pair's silos will drop below the safety stock, so there's time to book a load — not when a load is already booked for that pair. Also when a silo reading is 3+ days old.</span></span>
    </label>
    <div class="settings-days-row"><label for="notifFeedDays">Warn</label><input type="number" id="notifFeedDays" class="settings-days-in" min="1" max="14" step="1" inputmode="numeric" value="${sdDays('feed')}" title="How many days before the silos run low to warn you: 1 to 14. Also used by the phone notification."><span>days before the silos run low</span></div>
    <div class="settings-toggle-row settings-toggle-row-static"><span class="settings-toggle-text"><strong>Starter silo</strong><br><span class="settings-toggle-sub">Reminds you to choose the next batch's starter silo and have it empty by clean-out. Earlier only if the silo has to be opened sooner to be empty in time.</span></span></div>
    <div class="settings-days-row"><label for="notifStarterDays">Warn</label><input type="number" id="notifStarterDays" class="settings-days-in" min="1" max="21" step="1" inputmode="numeric" value="${sdDays('starter')}" title="How many days before the pair's clean-out the starter silo reminders start: 1 to 21"><span>days before clean-out</span></div>
  </div>`;
}
function renderSettingsReportsCard(){
  const hasData=!!farmData;
  const batchLabel=(predState.batchNumber||(farmData&&farmData.batchNumber)||'').trim();
  const placedCount=farmData?farmData.sheds.filter(s=>s.placementDate).length:0;
  let noteHtml='';
  if(!hasData) noteHtml=`<p class="settings-section-note">Import Excel first.</p>`;
  else if(batchLabel) noteHtml=`<p class="settings-section-note">Batch <strong>${escapeHtml(batchLabel)}</strong> · ${placedCount} shed${placedCount===1?'':'s'} placed</p>`;
  else noteHtml=`<p class="settings-section-note">No batch number set — the report will still generate.</p>`;
  return `<div class="settings-section">
    <div class="settings-section-head"><span class="settings-icon">${settingsIcon('document')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Reports</h4></div></div>
    <p class="settings-section-desc">Generate a print-ready batch report with every detail — shed performance, pickups, feed loads, silo status, and estimates. Opens your browser's print dialog — choose "Save as PDF" to download.</p>
    ${noteHtml}
    <div class="settings-actions"><button class="settings-btn settings-btn-primary" id="settingsReportBtn" type="button" ${hasData?'':'disabled'}>${settingsIcon('document')}Generate batch report</button></div>
  </div>`;
}
function renderSettingsDataCard(){
  return `<div class="settings-section">
    <div class="settings-section-head"><span class="settings-icon">${settingsIcon('import')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Import data</h4></div></div>
    <p class="settings-section-desc">Import the sheds Excel file to fill in shed data for the current batch. In-yard readings, extra reading days, mortality rates, chick weights, and target-pickup settings are preserved across re-imports.</p>
    <div class="settings-actions"><button class="settings-btn settings-btn-primary" id="settingsImportBtn" type="button">${settingsIcon('import')}Import Excel</button></div>
  </div>`;
}
function renderSettingsSyncCard(){
  if(!syncFarmName){
    return `<div class="settings-section">
      <div class="settings-section-head"><span class="settings-icon">${settingsIcon('cloud')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Cloud sync</h4></div></div>
      <p class="settings-section-desc">Not connected yet. Enter a farm name to sync your data across devices. If the farm doesn't exist, you'll be asked to confirm creating it.</p>
      <span class="settings-field-label">Farm name</span>
      <input type="text" class="settings-input" id="settingsFarmInput" placeholder="e.g. kiripark1" autocomplete="off" spellcheck="false" maxlength="40" />
      <div class="settings-actions"><button class="settings-btn settings-btn-primary" id="settingsConnectBtn" type="button">${settingsIcon('cloud')}Connect</button></div>
      <p class="settings-section-note">Backed up to <strong>${escapeHtml(SYNC_REPO)}</strong> on GitHub.</p>
    </div>`;
  }
  const batch=currentBatchKey();
  const fileName=batch?`${sanitizeUserFarmName(syncFarmName)}${SYNC_SUFFIX}-${batch}.json`:`${sanitizeUserFarmName(syncFarmName)}${SYNC_SUFFIX}.json`;
  const isError=syncState==='error';
  const excelName=syncExcelMeta?(syncExcelMeta.name||'sheds.xlsx'):'';
  const excelWhen=syncExcelMeta&&syncExcelMeta.uploadedAt?fmtRelativeTime(new Date(syncExcelMeta.uploadedAt).getTime()):'';
  const statusRows=`<div class="settings-status-row"><span class="lbl">Batch</span><span class="val">${escapeHtml((farmData&&(predState.batchNumber||farmData.batchNumber))||batch||'—')}</span></div>
    <div class="settings-status-row"><span class="lbl">Last sync</span><span class="val${isError?' err':''}">${isError?'Last attempt failed':(syncLastSyncAt?fmtRelativeTime(syncLastSyncAt):'Never')}</span></div>
    <div class="settings-status-row"><span class="lbl">Backup file</span><span class="val file" title="${escapeAttr(fileName)}">${escapeHtml(fileName)}</span></div>${farmKeyStatusRow()}`;
  // List-style actions: icon · label + detail · chevron
  const row=(id,icon,label,sub)=>`<button type="button" class="settings-list-row" id="${id}"><span class="slr-ic">${settingsIcon(icon)}</span><span class="slr-text"><span class="slr-label">${label}</span>${sub?`<span class="slr-sub">${sub}</span>`:''}</span><svg class="slr-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>`;
  const changeForm=settingsChangeFarmOpen?`<div class="settings-subcard">
      <label class="settings-field-label" for="settingsSwitchFarmInput">Switch to farm</label>
      <input type="text" class="settings-input" id="settingsSwitchFarmInput" value="${escapeAttr(settingsChangeFarmDraft)}" placeholder="Farm name" autocomplete="off" spellcheck="false" maxlength="40" />
      <p class="settings-section-note">Your current data stays saved under <strong>${escapeHtml(syncFarmName)}</strong>.</p>
      <div class="settings-subcard-actions">
        <button class="settings-btn settings-btn-sm" id="settingsChangeFarmCancel" type="button">Cancel</button>
        <button class="settings-btn settings-btn-sm settings-btn-primary" id="settingsSwitchFarmBtn" type="button">${settingsIcon('swap')}Switch farm</button>
      </div>
    </div>`:'';
  return `<div class="settings-section">
    <div class="settings-section-head">
      <span class="settings-icon">${settingsIcon('cloud')}</span>
      <div class="settings-section-title-wrap">
        <h4 class="settings-section-title">Cloud sync</h4>
        <span class="settings-status-pill"><span class="settings-status-dot${isError?' error':''}"></span>${escapeHtml(syncFarmName)}</span>
      </div>
    </div>
    <div class="settings-status-block">${statusRows}</div>
    <button class="settings-btn settings-btn-primary" id="settingsSyncNowBtn" type="button">${settingsIcon('sync')}Sync now</button>
    ${changeForm}
    <div class="settings-list">
      ${settingsChangeFarmOpen?'':row('settingsChangeFarmBtn','swap','Change farm','Switch to another farm ID')}
      ${syncExcelMeta?row('settingsDlExcelBtn','import','Download Excel',`${escapeHtml(excelName)}${excelWhen?' · '+escapeHtml(excelWhen):''}`):''}
      ${row('settingsDlBatchBtn','import','Download backup','Current batch as JSON')}
    </div>
    <button class="settings-link-danger" id="settingsDisconnectBtn" type="button">${settingsIcon('unplug')}Disconnect this device</button>
  </div>`;
}
// Inline "Change farm" form inside Settings → Cloud sync (no separate modal).
let settingsChangeFarmOpen=false,settingsChangeFarmDraft='';
function openSettingsChangeFarm(){
  settingsChangeFarmOpen=true;settingsChangeFarmDraft='';renderSettingsDrawerBody();
  setTimeout(()=>document.getElementById('settingsSwitchFarmInput')?.focus(),50);
}
function cancelSettingsChangeFarm(){settingsChangeFarmOpen=false;settingsChangeFarmDraft='';renderSettingsDrawerBody();}
function submitSettingsChangeFarm(){
  const v=(document.getElementById('settingsSwitchFarmInput')?.value||'').trim();
  if(!v){showToast('Enter a farm name.',true);return;}
  if(v===syncFarmName){showToast(`Already connected to ${v}.`);return;}
  settingsChangeFarmOpen=false;settingsChangeFarmDraft='';
  handleConnectFarm(v);
}
function renderSettingsBatchHistoryCard(){
  const connected=!!syncFarmName;
  return `<div class="settings-section">
    <div class="settings-section-head"><span class="settings-icon">${settingsIcon('archive')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">Batch history</h4></div></div>
    <p class="settings-section-desc">Browse past batches stored in the cloud${connected?` for <strong>${escapeHtml(syncFarmName)}</strong>`:''}. Opening a past batch saves your current work first, then loads the chosen batch.</p>
    ${!connected?`<p class="settings-section-note">Connect to a farm first.</p>`:''}
    <div class="settings-actions"><button class="settings-btn" id="settingsBatchHistoryBtn" type="button" ${connected?'':'disabled'}>${settingsIcon('archive')}View past batches</button></div>
  </div>`;
}
function openSyncModal(){
  closeSettingsDrawer();
  const modal=document.getElementById('syncModal');const scrim=document.getElementById('syncScrim');const body=document.getElementById('syncModalBody');
  if(syncFarmName){
    const batch=currentBatchKey();
    const fileName=batch?`${sanitizeUserFarmName(syncFarmName)}${SYNC_SUFFIX}-${batch}.json`:`${sanitizeUserFarmName(syncFarmName)}${SYNC_SUFFIX}.json`;
    body.innerHTML=`<div class="sync-status-card"><div class="sync-status-row"><span class="lbl">Farm</span><span class="val ok">${escapeHtml(syncFarmName)}</span></div>${batch?`<div class="sync-status-row"><span class="lbl">Batch</span><span class="val ok">${escapeHtml(batch)}</span></div>`:''}<div class="sync-status-row"><span class="lbl">Backed up as</span><span class="val">${escapeHtml(fileName)}</span></div><div class="sync-status-row"><span class="lbl">Last sync</span><span class="val">${syncLastSyncAt?fmtRelativeTime(syncLastSyncAt):'never'}</span></div>${syncExcelMeta?`<div class="sync-status-row"><span class="lbl">Stored Excel</span><span class="val">📄 ${escapeHtml(syncExcelMeta.name||'sheds.xlsx')}</span></div>`:''}</div><div class="sync-actions"><div class="sync-btn-row"><button class="btn-sync-primary" id="syncNowBtn">🔄 Sync now</button><button class="btn-sync-primary ghost" id="syncChangeBtn">Change farm</button></div>${syncExcelMeta?`<button class="btn-sync-primary ghost" id="syncDownloadExcelBtn">📄 Download stored Excel</button>`:''}<button class="btn-sync-primary ghost" id="syncDownloadBatchBtn">📥 Download current batch (JSON)</button><button class="btn-sync-primary danger" id="syncDisconnectBtn">Disconnect</button></div><div class="sync-hint">Data is stored in <strong>${escapeHtml(SYNC_REPO)}</strong> on GitHub. Each batch has its own file — enter the same farm + batch to sync the same data on another device.</div>`;
    document.getElementById('syncNowBtn').addEventListener('click',async()=>{await pullFromCloud(false);});
    document.getElementById('syncChangeBtn').addEventListener('click',()=>{showConnectForm('Enter a new farm name to switch to. Your current data stays where it is.');});
    document.getElementById('syncDisconnectBtn').addEventListener('click',disconnectSync);
    const dl=document.getElementById('syncDownloadExcelBtn');if(dl)dl.addEventListener('click',async()=>{await downloadExcelFromCloud();});
    const dlb=document.getElementById('syncDownloadBatchBtn');if(dlb)dlb.addEventListener('click',()=>{downloadCurrentBatchAsJson();});
  }else{showConnectForm();}
  modal.classList.add('open');scrim.classList.add('open');
}
function showConnectForm(hint){
  const body=document.getElementById('syncModalBody');
  body.innerHTML=`<label for="syncFarmInput">Farm name</label><input id="syncFarmInput" type="text" placeholder="e.g. kiripark1" autocomplete="off" spellcheck="false" maxlength="40" /><div class="sync-hint">${hint?escapeHtml(hint):'Use the same name on every device to sync the same data.'}${hint?'<br><br>':''}Backed up to <strong>${escapeHtml(SYNC_REPO)}</strong> on GitHub. File will be saved as <strong>&lt;farm&gt;${SYNC_SUFFIX}.json</strong>.</div><button class="btn-sync-primary" id="syncConnectBtn">Connect</button><button class="btn-sync-primary ghost" id="syncCancelBtn">Cancel</button>`;
  const input=document.getElementById('syncFarmInput');setTimeout(()=>input&&input.focus(),100);
  const submit=()=>{const v=input.value.trim();if(!v){showToast('Enter a farm name.',true);return;}handleConnectFarm(v);};
  document.getElementById('syncConnectBtn').addEventListener('click',submit);
  input.addEventListener('keydown',e=>{if(e.key==='Enter')submit();});
  document.getElementById('syncCancelBtn').addEventListener('click',()=>{if(!syncFarmName)closeSyncModal();else openSyncModal();});
}
function closeSyncModal(){document.getElementById('syncModal').classList.remove('open');updateScrimVisibility();}
function closeFarmFoundModal(){const m=document.getElementById('farmFoundModal');if(m)m.classList.remove('open');updateScrimVisibility();}
function updateScrimVisibility(){const scrim=document.getElementById('syncScrim');if(!scrim)return;const anyOpen=document.querySelector('.sync-modal.open');scrim.classList.toggle('open',!!anyOpen);}
function disconnectSync(){
  if(!syncFarmName)return;
  if(!confirm('Disconnect cloud sync?\n\nYour data stays on this device and in the cloud. You can reconnect with the same farm name any time.'))return;
  syncFarmName=null;syncSha=null;syncExcelSha=null;syncExcelMeta=null;syncConnectedAt=null;syncLastSyncAt=null;
  saveSyncState();closeSyncModal();renderSettingsDrawerBody();render();
  showToast('Disconnected.');
}
async function handleConnectFarm(farmName){
  const clean=sanitizeUserFarmName(farmName);if(!clean){showToast('Enter a farm name.',true);return;}
  const btn=document.getElementById('settingsConnectBtn');const oldBtnHTML=btn?btn.innerHTML:null;
  if(btn){btn.disabled=true;btn.innerHTML='⏳ Connecting…';}
  try{
    const isSwitch=!!syncFarmName&&syncFarmName!==clean;
    if(isSwitch&&syncConnectedAt&&pushPending){try{await runScheduledPush();}catch(e){}}
    pwConnectingFarm=clean;
    const listing=await listFarmBatches(clean);
    pwConnectingFarm=null;
    if(!listing.ok&&listing.reason==='http-401'){farmKeyConnectPrompt(clean);return;}
    if(!listing.ok){showToast(listing.reason==='timeout'?'⏱️ Cloud did not respond — check your connection and try again.':'Could not reach the cloud — check your connection.',true);return;}
    if(listing.files.length===0){showCreateFarmForm(clean);return;}
    if(listing.files.length===1){await loadFarmBatchFromCloud(clean,listing.files[0].batchKey);return;}
    syncFarmName=clean;closeSettingsDrawer();openFarmBatchPickerModal(clean,listing.files);
  }finally{pwConnectingFarm=null;if(btn&&oldBtnHTML!==null){btn.disabled=false;btn.innerHTML=oldBtnHTML;}}
}
// A farm that isn't in the cloud yet: the guided new-farm setup (js/newfarm.js)
function showCreateFarmForm(clean){openNewFarmWizard(clean);}
function createNewFarm(clean,opts){
  // A brand-new farm starts empty: no loads, silo readings or settings carried over from the farm this
  // device had open (they used to be copied into the new farm's first cloud file)
  resetAllToDefaults('',{keepHistory:false});
  predState=JSON.parse(PRED_STATE_DEFAULTS);predState.batchNumber='';
  pwRunOthers=[];pwRunFarm=null;pwRunAt=0;
  syncFarmName=clean;
  syncSha=null;syncExcelSha=null;syncExcelMeta=null;syncConnectedAt=Date.now();syncLastSyncAt=null;
  savePredState();farmData=null;saveState();saveSyncState();
  closeSyncModal();closeSettingsDrawer();
  if(!(opts&&opts.quiet))openNewBatchModal('batchNumber');   // the new-farm setup starts its own batch
}
// Send any edits still waiting to go to the cloud before this batch is closed. False = couldn't (no signal).
async function flushBeforeLeavingBatch(){
  if(!(pushPending&&syncFarmName&&syncConnectedAt))return true;
  clearTimeout(pushDebounceTimer);pushDebounceTimer=null;clearTimeout(pushMaxWaitTimer);pushMaxWaitTimer=null;
  for(let i=0;pushInFlight&&i<50;i++)await new Promise(r=>setTimeout(r,200));
  pushPending=false;
  if(await pushToCloud())return true;
  pushPending=true;schedulePush();
  showToast('Your latest changes aren\'t saved to the cloud yet. Check the signal and try again.',true);
  return false;
}
async function loadFarmBatchFromCloud(farmName,batchKey){
  if(!(await flushBeforeLeavingBatch()))return;
  // Same farm: Farm history stays (and any pending upload finishes first)
  const sameFarm=!!syncFarmName&&sanitizeUserFarmName(syncFarmName)===sanitizeUserFarmName(farmName);
  if(sameFarm&&historyPushTimer){clearTimeout(historyPushTimer);historyPushTimer=null;try{await pushFarmHistory();}catch(e){}}
  // 2026-11-04: nothing else saves or checks the cloud during the switch, and the new batch is fetched BEFORE
  // this one is cleared — no signal means we stay where we are (it used to start blank sheds and save them over it)
  batchSwitching=true;
  try{
    await syncChain;   // a save or check already on its way finishes first
    syncState='pulling';renderSettingsDrawerBody();
    let payload=null,sha=null,got=false;
    try{const res=await fetch(buildBatchUrl(farmName,batchKey),{cache:'no-store'});if(res.status===404)got=true;else if(res.ok){const result=await res.json();got=true;if(!result.notFound&&result.data){payload=result.data;sha=result.sha||null;}}}catch(e){}
    if(!got){syncState='idle';renderSettingsDrawerBody();showToast(`Could not load ${batchKey?'batch '+batchKey:'the legacy batch'} — check the connection. Nothing changed${farmData&&currentBatchKey()?`, still on Batch ${currentBatchKey()}`:''}.`,true);return;}
    clearTimeout(pushDebounceTimer);pushDebounceTimer=null;clearTimeout(pushMaxWaitTimer);pushMaxWaitTimer=null;pushPending=false;
    resetAllToDefaults(batchKey,{keepHistory:sameFarm});
    syncFarmName=farmName;syncSha=null;syncExcelSha=null;syncExcelMeta=null;syncConnectedAt=Date.now();syncLastSyncAt=null;
    closeFarmBatchPickerModal();closeSyncModal();closeSettingsDrawer();
    if(payload){applyCloudPayload(payload,{isFirstPull:true});syncSha=sha;syncLastSyncAt=Date.now();saveSyncBase(localSyncPayload());showToast(`✅ Loaded ${batchKey?'batch '+batchKey:'legacy batch'}.`);}
    else showToast('No data found — starting with default sheds.');
    saveSyncState();syncState='idle';renderSettingsDrawerBody();
  }finally{batchSwitching=false;}
  render();
  historySha=null;pullFarmHistory();
  if(typeof refreshRunningBatches==='function')refreshRunningBatches(true);   // the other running batch (Batch Change Over)
}
function openFarmBatchPickerModal(farmName,files){
  const modal=document.getElementById('farmBatchPickerModal');const scrim=document.getElementById('syncScrim');
  renderFarmBatchPickerBody(farmName,files);modal.classList.add('open');scrim.classList.add('open');
}
function closeFarmBatchPickerModal(){document.getElementById('farmBatchPickerModal').classList.remove('open');updateScrimVisibility();}
function renderFarmBatchPickerBody(farmName,files){
  const body=document.getElementById('farmBatchPickerBody');if(!body)return;
  const rows=files.map(p=>{
    const sizeStr=fmtBytes(p.size);const metaBits=[];if(sizeStr)metaBits.push(sizeStr);if(p.isLegacy)metaBits.push('original file');
    const meta=metaBits.join(' · ');
    return `<div class="batch-row" data-pick-batch="${escapeAttr(p.batchKey)}"><div class="batch-row-info"><div class="batch-row-title"><span>${escapeHtml(p.label)}</span></div>${meta?`<div class="batch-row-meta">${escapeHtml(meta)}</div>`:''}</div><div class="batch-row-actions"><button class="batch-open-btn" type="button" data-pick-batch-open="${escapeAttr(p.batchKey)}">Load</button></div></div>`;
  }).join('');
  body.innerHTML=`<div class="sync-status-card"><div class="sync-status-row"><span class="lbl">Farm</span><span class="val ok">${escapeHtml(farmName)}</span></div><div class="sync-status-row"><span class="lbl">Batches found</span><span class="val">${files.length}</span></div></div><div class="nb-question">Choose a batch to load:</div><div class="batch-list">${rows}</div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;"><button class="btn-sync-primary success" id="fbpCreateNewBtn" type="button">➕ Create new batch</button><button class="btn-sync-primary ghost" id="fbpCancelBtn" type="button">Cancel</button></div>`;
  body.querySelectorAll('[data-pick-batch-open]').forEach(btn=>{btn.addEventListener('click',()=>{loadFarmBatchFromCloud(farmName,btn.dataset.pickBatchOpen||'');});});
  const createBtn=document.getElementById('fbpCreateNewBtn');if(createBtn)createBtn.addEventListener('click',()=>{closeFarmBatchPickerModal();openNewBatchModal('batchNumber');});
  const cancelBtn=document.getElementById('fbpCancelBtn');if(cancelBtn)cancelBtn.addEventListener('click',()=>{closeFarmBatchPickerModal();if(!syncConnectedAt){syncFarmName=null;saveSyncState();renderSettingsDrawerBody();}});
}
function openNewBatchModal(initialPhase){
  closeSettingsDrawer();newBatchModalPhase=initialPhase||'choice';
  const modal=document.getElementById('newBatchModal');const scrim=document.getElementById('syncScrim');
  renderNewBatchModalBody();modal.classList.add('open');scrim.classList.add('open');
}
function closeNewBatchModal(){document.getElementById('newBatchModal').classList.remove('open');updateScrimVisibility();}
function renderNewBatchModalBody(){
  const body=document.getElementById('newBatchModalBody');if(!body)return;
  const isConnected=!!(syncFarmName&&syncConnectedAt);
  if(newBatchModalPhase==='batchNumber'&&syncFarmName){renderNewBatchNumberPhase(body);return;}
  if(!isConnected){
    body.innerHTML=`<div class="farm-found-icon">🔌</div><div class="farm-found-title">Not connected</div><div class="farm-found-sub">Connect to a farm first, then come back here to start a new batch.</div><div class="sync-actions"><button class="btn-sync-primary" id="nbGoConnectBtn" type="button">☁️ Go to Cloud Sync</button><button class="btn-sync-primary ghost" id="nbCancelBtn" type="button">Cancel</button></div>`;
    document.getElementById('nbGoConnectBtn').addEventListener('click',()=>{closeNewBatchModal();setTimeout(()=>{openSettingsDrawer();openSyncModal();},150);});
    document.getElementById('nbCancelBtn').addEventListener('click',closeNewBatchModal);
    return;
  }
  if(newBatchModalPhase==='choice')renderNewBatchFarmChoicePhase(body);
  else if(newBatchModalPhase==='batchNumber')renderNewBatchNumberPhase(body);
  else if(newBatchModalPhase==='proceed')renderNewBatchProceedPhase(body);
  else renderNewBatchNumberPhase(body);
}
function renderNewBatchFarmChoicePhase(body){
  const farmName=syncFarmName||'';
  const currentBatch=(predState.batchNumber||(farmData&&farmData.batchNumber)||'').trim();
  body.innerHTML=`<div class="sync-status-card"><div class="sync-status-row"><span class="lbl">Currently connected to</span><span class="val ok">${escapeHtml(farmName)}</span></div>${currentBatch?`<div class="sync-status-row"><span class="lbl">Current batch</span><span class="val">${escapeHtml(currentBatch)}</span></div>`:''}</div><div class="nb-question">Where should this new batch live?</div><div class="ff-choices"><button class="ff-choice primary" id="nbSameFarmBtn" type="button"><span class="ff-icon">🏠</span><div><div class="ff-choice-title">Continue on ${escapeHtml(farmName)}</div><div class="ff-choice-sub">Start a new batch cycle on the same farm — keeps the cloud connection</div></div></button><button class="ff-choice secondary" id="nbNewFarmBtn" type="button"><span class="ff-icon">🌾</span><div><div class="ff-choice-title">Switch to a different farm</div><div class="ff-choice-sub">Disconnect from ${escapeHtml(farmName)} and connect to another farm</div></div></button></div><button class="ff-cancel" id="nbCancelBtn" type="button">Cancel</button>`;
  document.getElementById('nbSameFarmBtn').addEventListener('click',()=>{newBatchModalPhase='batchNumber';renderNewBatchModalBody();});
  document.getElementById('nbNewFarmBtn').addEventListener('click',()=>{
    const batchLabel=currentBatch?` (batch ${currentBatch})`:'';
    if(!confirm(`Switch to a different farm?\n\nYour current data on "${farmName}"${batchLabel} stays safe in the cloud.\n\nYou'll be asked to enter a new farm name next.`))return;
    flushPendingPush();
    syncFarmName=null;syncSha=null;syncExcelSha=null;syncExcelMeta=null;syncConnectedAt=null;syncLastSyncAt=null;
    saveSyncState();closeNewBatchModal();renderSettingsDrawerBody();render();
    setTimeout(()=>{openSettingsDrawer();openSyncModal();},200);
  });
  document.getElementById('nbCancelBtn').addEventListener('click',closeNewBatchModal);
}
function renderNewBatchNumberPhase(body){
  const farmName=syncFarmName||'';
  const currentBatch=(predState.batchNumber||(farmData&&farmData.batchNumber)||'').trim()||'Unnamed';
  const shedCount=farmData?farmData.sheds.filter(s=>s.initialPopulation>0).length:0;
  const totalPlaced=farmData?farmData.sheds.reduce((s,x)=>s+(x.initialPopulation||0),0):0;
  body.innerHTML=`<div class="sync-status-card"><div class="sync-status-row"><span class="lbl">Farm</span><span class="val ok">${escapeHtml(farmName||'(new)')}</span></div><div class="sync-status-row"><span class="lbl">Current batch</span><span class="val">${escapeHtml(currentBatch)}</span></div><div class="sync-status-row"><span class="lbl">Sheds placed</span><span class="val">${shedCount} of 8 · ${totalPlaced.toLocaleString()} birds</span></div></div><label for="newBatchNumberInput">New batch number</label><input id="newBatchNumberInput" type="text" placeholder="e.g. B12 or 2025-03" maxlength="32" autocomplete="off" spellcheck="false" /><div class="sync-hint">Your current batch's data <strong>stays safe</strong> in the cloud under its own file. A fresh cloud file will be created for the new batch and the app will reconnect automatically. All shed fields will reset to default (52,700 birds placed per shed, empty dates).</div><label class="new-batch-checkbox-label"><input type="checkbox" id="downloadBackupCheckbox" checked /><span>Download current batch as a JSON backup before starting</span></label><div class="sync-actions"><button class="btn-sync-primary danger" id="newBatchNextBtn" type="button">Next →</button><button class="btn-sync-primary ghost" id="backToFarmChoiceBtn" type="button">← Back</button></div>`;
  const inp=document.getElementById('newBatchNumberInput');setTimeout(()=>{if(inp)inp.focus();},100);
  document.getElementById('newBatchNextBtn').addEventListener('click',()=>{
    const raw=inp?inp.value.trim():'';
    const clean=sanitizeBatchNumber(raw);
    if(!clean){showToast('Enter a batch number (letters, numbers, dashes).',true);if(inp)inp.focus();return;}
    const currentClean=sanitizeBatchNumber(predState.batchNumber||(farmData&&farmData.batchNumber)||'');
    if(clean===currentClean){showToast('That is already the current batch number.',true);if(inp)inp.focus();return;}
    pendingNewBatchClean=clean;pendingNewBatchDownload=!!(document.getElementById('downloadBackupCheckbox')||{}).checked;
    newBatchModalPhase='proceed';renderNewBatchModalBody();
  });
  const backBtn=document.getElementById('backToFarmChoiceBtn');
  if(backBtn)backBtn.addEventListener('click',()=>{if(syncConnectedAt){newBatchModalPhase='choice';renderNewBatchModalBody();}else closeNewBatchModal();});
  if(inp){inp.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();document.getElementById('newBatchNextBtn').click();}if(e.key==='Escape'){e.preventDefault();closeNewBatchModal();}});}
}
function renderNewBatchProceedPhase(body){
  const clean=pendingNewBatchClean||'';
  const downloadBackup=pendingNewBatchDownload;
  const curSum=typeof pwCurrentSummary==='function'?pwCurrentSummary():null;
  const stillRunning=!!(curSum&&curSum.running);
  const curKey=currentBatchKey()||'the current batch';
  const along=stillRunning?`<div class="nb-along" role="radiogroup" aria-label="What happens to batch ${escapeAttr(curKey)}">
      <label class="nb-opt on"><input type="radio" name="nbAlong" value="along" checked><span><b>Run ${escapeHtml(clean)} alongside ${escapeHtml(curKey)}</b> <em>Recommended</em><small>${escapeHtml(curKey)} keeps running (${curSum.stillIn} of ${curSum.total} sheds still in${curSum.lastOut?', last clean-out '+escapeHtml(fmtShortNoYear(curSum.lastOut)):''}) and is saved to Farm history when its last shed is cleaned out. Both show in Batch Details — tap to switch.${curSum.firstOut?` Placements are filled in from each shed's clean-out + ${PW_TURNAROUND_DAYS} days; change them any time.`:''}</small></span></label>
      <label class="nb-opt"><input type="radio" name="nbAlong" value="finish"><span><b>Finish ${escapeHtml(curKey)} now</b><small>Only when every ${escapeHtml(curKey)} shed is already empty — saves it to Farm history with today's numbers.</small></span></label></div>`:'';
  body.innerHTML=along+`<div class="farm-found-icon">✅</div><div class="farm-found-title">Batch <strong>${escapeHtml(clean)}</strong> ready</div><div class="farm-found-sub">All shed fields will be reset to defaults: <strong>52,700 birds placed</strong> per shed, 0 mortality, 0.044 kg chick weight, empty placement &amp; cleanout dates.</div><div class="nb-question">How would you like to proceed?</div><div class="ff-choices"><button class="ff-choice primary" id="nbProceedUploadBtn" type="button"><span class="ff-icon">📥</span><div><div class="ff-choice-title">Upload Excel now</div><div class="ff-choice-sub">Replace the defaults with real shed data from your Excel file</div></div></button><button class="ff-choice secondary" id="nbProceedDefaultsBtn" type="button"><span class="ff-icon">▶️</span><div><div class="ff-choice-title">Continue with defaults</div><div class="ff-choice-sub">Start the batch with 8 default sheds — you can plan by hand and import later</div></div></button></div><button class="ff-cancel" id="nbProceedCancelBtn" type="button">← Back</button>`;
  const alongside=()=>stillRunning&&((body.querySelector('input[name="nbAlong"]:checked')||{}).value==='along');
  body.querySelectorAll('input[name="nbAlong"]').forEach(r=>r.addEventListener('change',()=>body.querySelectorAll('.nb-opt').forEach(o=>o.classList.toggle('on',o.querySelector('input').checked))));
  document.getElementById('nbProceedUploadBtn').addEventListener('click',async()=>{await startNewBatch(clean,{downloadBackup,openFilePicker:true,alongside:alongside()});});
  document.getElementById('nbProceedDefaultsBtn').addEventListener('click',async()=>{await startNewBatch(clean,{downloadBackup,openFilePicker:false,alongside:alongside()});});
  document.getElementById('nbProceedCancelBtn').addEventListener('click',()=>{newBatchModalPhase='batchNumber';renderNewBatchModalBody();});
}
function downloadCurrentBatchAsJson(){
  const batchRaw=(predState.batchNumber||(farmData&&farmData.batchNumber)||'').trim();
  const batchLabel=sanitizeBatchNumber(batchRaw)||'current';
  const farmLabel=sanitizeUserFarmName(syncFarmName||'farm');
  const payload=buildCloudPayload();
  payload.exportedAt=new Date().toISOString();payload.exportedBy='ProdWise.VM';
  const json=JSON.stringify(payload,null,2);
  const blob=new Blob([json],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=`${farmLabel}-feed-${batchLabel}-${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  showToast('📥 Batch backup downloaded.');
}
async function startNewBatch(cleanBatchNumber,opts){
  opts=opts||{};
  const clean=sanitizeBatchNumber(cleanBatchNumber);
  if(!clean){showToast('Enter a batch number.',true);return;}
  if(!(await flushBeforeLeavingBatch()))return;
  if(opts.downloadBackup!==false){try{downloadCurrentBatchAsJson();}catch(e){console.error(e);}}
  clearTimeout(pushDebounceTimer);pushDebounceTimer=null;clearTimeout(pushMaxWaitTimer);pushMaxWaitTimer=null;pushPending=false;
  const farmToKeep=syncFarmName;
  // Auto-snapshot current state before wiping — this is the safety net
  // against a glitched batch creation overwriting good data.
  try { await historyAutoSnapshot('auto-newbatch', `Before batch "${clean}"`); } catch(e) { console.warn('Snapshot before new batch failed', e); }
  syncSha=null;syncExcelSha=null;syncExcelMeta=null;syncConnectedAt=null;syncLastSyncAt=null;
  // Keep the finished batch's results with the farm before resetting
  let archived=null;
  const prevKey=currentBatchKey();
  const prevOuts=(farmData&&farmData.sheds||[]).map(s=>({id:s.id,out:s.cleanoutDate?dateOnly(new Date(s.cleanoutDate)):null}));
  if(opts.alongside){if(typeof pwMarkPending==='function')pwMarkPending(prevKey);}
  else{try{archived=summarizeCurrentBatch();if(archived)predState.farmHistory=farmHistory().concat([archived]);}catch(e){console.warn('Batch summary failed',e);}}
  const leftOver=predState.farmLeftoverFromPairs&&Number(predState.farmLeftoverKg)>0?{batch:prevKey||'',kg:Number(predState.farmLeftoverKg)}:null;
  saveSyncState();resetAllToDefaults(clean,{keepHistory:true});
  if(leftOver)predState.prevLeftover=leftOver;   // fallback if the Farm history record is missing
  predState.prevBatch=prevKey||null;   // its leftover becomes this batch's carry-over (applyAutoCarry)
  if(typeof applyAutoCarry==='function')applyAutoCarry();
  // Alongside: each shed's placement = its clean-out in the old batch + the usual turnaround
  if(opts.alongside&&farmData)farmData.sheds.forEach(s=>{const p=prevOuts.find(x=>String(x.id)===String(s.id));if(p&&p.out){s.placementDate=addDays(p.out,PW_TURNAROUND_DAYS);s.cleanoutDate=addDays(s.placementDate,DEFAULT_CLEANOUT_DAYS);s.cleanoutAuto=true;}});
  if(opts.alongside){saveState();scheduleHistoryPush();}
  if(farmToKeep){
    syncFarmName=farmToKeep;syncConnectedAt=Date.now();syncLastSyncAt=null;saveSyncState();
    closeNewBatchModal();renderSettingsDrawerBody();render();
    await pushToCloud();
  }else{closeNewBatchModal();renderSettingsDrawerBody();render();}
  if(opts.openFilePicker){showToast(`✅ Batch "${clean}" started — pick the Excel file now.`);setTimeout(()=>triggerImport(),220);}
  else if(!opts.quiet){showToast(`✅ Batch "${clean}" started — set up its sheds.`);activeTab='shedsetup';render();}
  if(archived){scheduleHistoryPush();}
  if(archived)setTimeout(()=>showToast(`📚 Last batch saved to Farm history — FCR ${historyKpis(archived).fcr.toFixed(3)}, ${archived.avgAge.toFixed(1)} d.`),2600);
  if(opts.alongside)setTimeout(()=>showToast(`Batch ${prevKey} keeps running alongside ${clean} — switch from Batch Details.`),2600);
  if(typeof refreshRunningBatches==='function')refreshRunningBatches(true);
}
function openBatchHistoryModal(){
  closeSettingsDrawer();batchHistoryPage=0;batchHistoryCache=null;
  const modal=document.getElementById('batchHistoryModal');const scrim=document.getElementById('syncScrim');
  modal.classList.add('open');scrim.classList.add('open');renderBatchHistoryModalBody();
}
function closeBatchHistoryModal(){document.getElementById('batchHistoryModal').classList.remove('open');batchHistoryPage=0;batchHistoryCache=null;updateScrimVisibility();}
async function renderBatchHistoryModalBody(){
  const body=document.getElementById('batchHistoryModalBody');if(!body)return;
  if(!syncFarmName){
    body.innerHTML=`<div class="farm-found-icon">🔌</div><div class="farm-found-title">Not connected</div><div class="farm-found-sub">Connect to a farm first to browse its past batches.</div><div class="sync-actions"><button class="btn-sync-primary" id="bhGoConnectBtn" type="button">☁️ Go to Cloud Sync</button><button class="btn-sync-primary ghost" id="bhCancelBtn" type="button">Cancel</button></div>`;
    document.getElementById('bhGoConnectBtn').addEventListener('click',()=>{closeBatchHistoryModal();setTimeout(()=>{openSettingsDrawer();openSyncModal();},150);});
    document.getElementById('bhCancelBtn').addEventListener('click',closeBatchHistoryModal);
    return;
  }
  const farmName=syncFarmName;const currentKey=currentBatchKey();
  body.innerHTML=`<div class="sync-status-card"><div class="sync-status-row"><span class="lbl">Farm</span><span class="val ok">${escapeHtml(farmName)}</span></div><div class="sync-status-row"><span class="lbl">Currently open</span><span class="val">${escapeHtml(currentKey||'Legacy (no batch)')}</span></div></div><div class="batch-list-status" id="batchListStatus">Loading batches…</div><div class="batch-list" id="batchListContainer"></div><div id="batchPaginationContainer"></div><div class="sync-hint">Opening a past batch switches the app to that batch's data. The current batch stays safe in the cloud. Files ending in <strong>-file.json</strong> (stored Excel) are hidden here.</div>`;
  try{
    const res=await fetch(buildListingUrl(farmName));
    if(!res.ok){showBatchListError('Could not list batches (server returned '+res.status+').');return;}
    const result=await res.json();
    const rawFiles=(result&&Array.isArray(result.files))?result.files:[];
    const parsed=[];
    for(const f of rawFiles){const info=parseBatchFileInfo(farmName,f.name);if(!info)continue;parsed.push({...info,size:f.size,sha:f.sha,fileName:f.name});}
    if(parsed.length===0){document.getElementById('batchListStatus').innerHTML='No batches found for this farm yet.';return;}
    parsed.sort((a,b)=>{if(a.isLegacy&&!b.isLegacy)return 1;if(b.isLegacy&&!a.isLegacy)return -1;return compareBatchKeys(a.batchKey,b.batchKey);});
    batchHistoryCache={farmName,files:parsed};batchHistoryPage=0;renderBatchListPage();
  }catch(e){console.error(e);showBatchListError('Could not reach the server. Check your connection.');}
}
function renderBatchListPage(){
  if(!batchHistoryCache)return;
  const {files}=batchHistoryCache;
  const totalCount=files.length;
  const totalPages=Math.max(1,Math.ceil(totalCount/BATCHES_PER_PAGE));
  if(batchHistoryPage>=totalPages)batchHistoryPage=totalPages-1;
  if(batchHistoryPage<0)batchHistoryPage=0;
  const start=batchHistoryPage*BATCHES_PER_PAGE;
  const end=Math.min(start+BATCHES_PER_PAGE,totalCount);
  const pageItems=files.slice(start,end);
  const currentKey=currentBatchKey();
  const rows=pageItems.map(p=>{
    const isCurrent=(p.batchKey===currentKey)||(p.isLegacy&&!currentKey);
    const sizeStr=fmtBytes(p.size);
    const metaBits=[];if(sizeStr)metaBits.push(sizeStr);if(p.isLegacy)metaBits.push('original file');
    const meta=metaBits.join(' · ');
    return `<div class="batch-row ${isCurrent?'current':''}" data-batch-key="${escapeAttr(p.batchKey)}"><div class="batch-row-info"><div class="batch-row-title"><span>${escapeHtml(p.label)}</span>${isCurrent?'<span class="batch-current-badge">Current</span>':''}</div>${meta?`<div class="batch-row-meta">${escapeHtml(meta)}</div>`:''}</div><div class="batch-row-actions">${!isCurrent?`<button class="batch-open-btn" data-batch-open="${escapeAttr(p.batchKey)}" type="button">Open</button>`:''}</div></div>`;
  }).join('');
  const statusEl=document.getElementById('batchListStatus');
  const listEl=document.getElementById('batchListContainer');
  const pagEl=document.getElementById('batchPaginationContainer');
  if(statusEl){statusEl.innerHTML=`${totalCount} batch${totalCount===1?'':'es'} found`;statusEl.classList.remove('error');}
  if(listEl)listEl.innerHTML=rows;
  if(pagEl){
    if(totalPages>1){pagEl.innerHTML=`<div class="batch-pagination" style="display:flex;gap:8px;justify-content:center;align-items:center;margin-top:12px;"><button class="batch-open-btn" data-batch-page="prev" type="button" ${batchHistoryPage===0?'disabled':''} style="background:var(--surface-soft);color:var(--ink);border:1px solid var(--line);">← Prev</button><span style="font-size:12px;color:var(--muted);">Page ${batchHistoryPage+1} of ${totalPages}</span><button class="batch-open-btn" data-batch-page="next" type="button" ${batchHistoryPage===totalPages-1?'disabled':''} style="background:var(--surface-soft);color:var(--ink);border:1px solid var(--line);">Next →</button></div>`;}
    else pagEl.innerHTML='';
  }
  const body=document.getElementById('batchHistoryModalBody');if(!body)return;
  body.querySelectorAll('[data-batch-open]').forEach(btn=>{btn.addEventListener('click',()=>{openPastBatch(btn.dataset.batchOpen);});});
  body.querySelectorAll('[data-batch-page]').forEach(btn=>{
    btn.addEventListener('click',()=>{
      const dir=btn.dataset.batchPage;
      const totalPages2=Math.max(1,Math.ceil(batchHistoryCache.files.length/BATCHES_PER_PAGE));
      if(dir==='prev'&&batchHistoryPage>0)batchHistoryPage--;
      else if(dir==='next'&&batchHistoryPage<totalPages2-1)batchHistoryPage++;
      renderBatchListPage();
    });
  });
}
function showBatchListError(msg){const el=document.getElementById('batchListStatus');if(el){el.textContent=msg;el.classList.add('error');}}
async function openPastBatch(targetBatchKey,opts){
  if(!syncFarmName)return;
  const targetLabel=targetBatchKey?`Batch ${targetBatchKey}`:'the Legacy batch';
  const currentLabel=currentBatchKey()||'the Legacy batch';
  if(!(opts&&opts.quiet)&&!confirm(`Switch to ${targetLabel}?\n\nYour current work on ${currentLabel} will be saved to the cloud first, then the app will load ${targetLabel}.`))return;
  if(syncFarmName&&syncConnectedAt&&syncSha){
    clearTimeout(pushDebounceTimer);pushDebounceTimer=null;clearTimeout(pushMaxWaitTimer);pushMaxWaitTimer=null;pushPending=false;
    const ok=await pushToCloud();
    if(!ok){showToast('Could not save current batch — check your connection.',true);return;}
  }
  closeBatchHistoryModal();await loadFarmBatchFromCloud(syncFarmName,targetBatchKey);
}

/* ---------- Manual pickup modal ---------- */
// Estimated live weight on a date — same growth curve the app uses for
// "current weight" (anchored to the last real weighing), projected to
// that date. Used to pre-fill kill-sheet pickups before they're weighed.
function estimatedPickupWeight(shed,dateObj){const e=dateObj?currentShedWeightEstimate(shed,dateObj):null;return e&&e.kg>0?Number(e.kg.toFixed(3)):null;}
// Logged pickups saved with an estimated weight follow the latest curve: when a
// real weighing arrives (e.g. day 31), a later est. pickup (day 35) re-projects
// from it. Birds stay; only the estimated total/average moves.
// The app's own estimate is kept on the pickup (estKg, kg a bird) until the kill sheet comes in, and stays there after, so the
// daily table can show how close it was (2026-12-22). Display only: nothing is worked out from it. A last pickup counts the
// "last pickup heavier" setting, as the clean-out weight does.
const estWithUplift=(kg,fin)=>kg>0?Number((kg*(fin?finalUpliftFactor():1)).toFixed(3)):null;
function keepPickupEstimate(shed,p){   // call before a kill-sheet weight goes in
  if(!p||p.estKg>0||(!p.weightEstimated&&Number(p.totalWeightKg)>0))return;
  const k=estWithUplift(estimatedPickupWeight(shed,dateOnly(p.date)),p.isFinal);if(k)p.estKg=k;
}
// For a pickup weighed before the app kept it: worked out again from only what was known before that day
const estBackCache=new Map();
function backEstimate(shed,p){
  const D=dateOnly(p.date),age=pickupAge(shed,p);if(!shed.placementDate||!(age>0))return null;
  const key=shed.id+'|'+iso(D)+'|'+finalUpliftFactor()+'|'+currentBiasFactor()+'|'+JSON.stringify(farmData.sheds.map(s=>[s.placementDate&&iso(s.placementDate),s.targetCurve,s.chickWeightKg,s.scaleOverride,(s.inYardSamples||[]).map(x=>[x.date&&iso(x.date),x.ageOverride,x.avgWeightKg]),(s.pickups||[]).map(x=>[iso(x.date),x.birds,x.totalWeightKg,x.weightEstimated,x.ageOverride])]));
  if(estBackCache.has(key))return estBackCache.get(key);
  if(estBackCache.size>200)estBackCache.clear();
  const before=s=>{const a=s.placementDate?daysBetween(dateOnly(s.placementDate),D):0;
    return {...s,pickups:(s.pickups||[]).filter(x=>x.date&&dateOnly(x.date)<D&&!x.weightEstimated),predictedPickups:[],
      inYardSamples:(s.inYardSamples||[]).filter(x=>x.date&&dateOnly(x.date)<=D),targetCurve:Object.fromEntries(Object.entries(s.targetCurve||{}).map(([d,v])=>[d,Number(d)<=a?v:null]))};};
  let kg=null;const keep=gompertzCache;
  try{
    const me=before(shed);
    // the scale correction as it stood then: from the kill sheets before that day (2 or more), else today's
    if(me.scaleOverride==null&&typeof plantScaleRatios==='function'){const r=[];farmData.sheds.forEach(s=>plantScaleRatios(before(s)).forEach(x=>{if(x.ratio>0)r.push(x.ratio);}));if(r.length>=2)me.scaleOverride=Math.max(MIN_BIAS_FACTOR,Math.min(MAX_BIAS_FACTOR,medianOf(r)));}
    gompertzCache=new Map();const f=forecastWeightModeAware(me,addDays(shed.placementDate,age));kg=f&&f.kg>0?estWithUplift(f.kg,p.isFinal):null;
  }catch(e){kg=null;}finally{gompertzCache=keep;}
  estBackCache.set(key,kg);return kg;
}
// {kg, kept, plant, pct}: pct + = the app said heavier than the plant; null while the plant weight is still to come
function pickupEstimateInfo(shed,p){
  const kept=Number(p.estKg)>0,plant=!p.weightEstimated&&pickupAvgKg(p)>0?pickupAvgKg(p):null;
  const kg=kept?Number(p.estKg):plant?backEstimate(shed,p):estWithUplift(pickupAvgKg(p),p.isFinal);
  if(!(kg>0))return null;
  return {kg,kept,plant,pct:plant?(kg/plant-1)*100:null};
}
function refreshEstimatedPickupWeights(shed){
  let changed=false;
  (shed.pickups||[]).forEach(p=>{
    if(!p.weightEstimated||!(Number(p.birds)>0))return;
    const est=estimatedPickupWeight(shed,dateOnly(p.date));if(!(est>0))return;
    const tot=est*Number(p.birds),keepK=estWithUplift(est,p.isFinal);
    if(!(Math.abs((Number(p.estKg)||0)-keepK)<0.0005)){p.estKg=keepK;changed=true;}
    if(!(p.totalWeightKg>0)||Math.abs(tot-p.totalWeightKg)>0.5){
      if(estMoveWatch&&p.totalWeightKg>0){const from=p.totalWeightKg/Number(p.birds);if(Math.abs(from-est)>=0.0005)estMoveWatch.push({shed:shed.id,date:iso(p.date),from,to:est});}
      p.totalWeightKg=tot;changed=true;}
  });
  return changed;
}
// A real pickup weight just went in (2026-12-02): the EST pickups it re-worked are named in a message and flash
// in the Pickups tool, so the update is seen (it used to happen silently and looked like nothing changed).
let estMoveWatch=null,estMoveFlash=null;
function watchEstMoves(){estMoveWatch=[];}
function reportEstMoves(){
  const m=estMoveWatch;estMoveWatch=null;if(!m||!m.length)return;
  const by={};m.forEach(x=>{(by[x.shed]=by[x.shed]||[]).push(x);});
  const txt=Object.keys(by).map(id=>`Shed ${id}: ${by[id].map(x=>`${fmtShortNoYear(dateOnly(x.date))} ${x.from.toFixed(3)} → ${x.to.toFixed(3)} kg`).join(', ')}`).join(' · ');
  showToast(`Estimate${m.length===1?'':'s'} updated from the real weight — ${txt}`);
  estMoveFlash={keys:m.map(x=>x.shed+'|'+x.date),until:Date.now()+4000};
  setTimeout(flashEstMoves,0);
}
function flashEstMoves(){
  if(!estMoveFlash||Date.now()>estMoveFlash.until)return;
  estMoveFlash.keys.forEach(k=>{const [sh,d]=k.split('|');
    document.querySelectorAll(`#pickupsBody [data-pickup-shed="${sh}"][data-pickup-date="${d}"],#pickupsBody [data-pickup-edit="${k}"]`).forEach(el=>{const row=el.closest('tr')||el;row.classList.remove('pk-est-moved');void row.offsetWidth;row.classList.add('pk-est-moved');});});
}
// Nearest planned pickup within ±3 days of a date (a logged pickup replaces it)
function nearbyPlannedPickup(shed,dateIso){
  const d=parseExcelDate(dateIso);if(!d)return null;let best=null,gap=Infinity;
  (shed.predictedPickups||[]).forEach(pp=>{if(!pp.date)return;const g=Math.abs(daysBetween(dateOnly(pp.date),dateOnly(d)));if(g<=3&&g<gap){gap=g;best=pp;}});
  return best;
}
function openManualPickupModal(shedId,editDateIso,presetDateIso){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const pickups=shed.pickups||[];
  if(editDateIso){
    const p=pickups.find(x=>iso(x.date)===editDateIso);if(!p)return;
    const avg=(p.totalWeightKg&&p.birds)?(p.totalWeightKg/p.birds):null;
    manualPickupState={shedId,mode:'edit',originalDateIso:editDateIso,dateIso:iso(p.date),ageValue:pickupAge(shed,p),ageTouched:(p.ageOverride!=null),birds:p.birds||'',avgWeight:avg!=null?Number(avg.toFixed(3)):'',totalWeight:p.totalWeightKg!=null?Number(p.totalWeightKg.toFixed(2)):'',lastEdited:'avg',isFinal:!!p.isFinal,weightEst:!!p.weightEstimated,replaceId:null,replaceOn:false};
  }else{
    if(pickups.length>=MAX_LOGGED_PICKUPS_PER_SHED){showToast(`This shed already has ${MAX_LOGGED_PICKUPS_PER_SHED} pickups (maximum).`,true);return;}
    const today=presetDateIso||todayIso();
    const computedAge=shed.placementDate?Math.max(0,daysBetween(shed.placementDate,dateOnly(today))):0;
    const est=estimatedPickupWeight(shed,dateOnly(today));const near=nearbyPlannedPickup(shed,today);
    manualPickupState={shedId,mode:'add',originalDateIso:null,dateIso:today,ageValue:computedAge,ageTouched:false,birds:near?Number(near.birds)||'':'',avgWeight:est!=null?est:'',totalWeight:'',lastEdited:'avg',isFinal:false,weightEst:est!=null,replaceId:near?near.id:null,replaceOn:!!near};
  }
  renderManualPickupModal();
  const modal=document.getElementById('manualPickupModal');const scrim=document.getElementById('syncScrim');
  modal.classList.add('open');scrim.classList.add('open');
}
function closeManualPickupModal(){document.getElementById('manualPickupModal').classList.remove('open');manualPickupState=null;updateScrimVisibility();}
function renderManualPickupModal(){
  const body=document.getElementById('manualPickupModalBody');const titleEl=document.getElementById('manualPickupModalTitle');
  const s=manualPickupState;if(!s||!body)return;
  const shed=farmData.sheds[s.shedId-1];
  if(titleEl)titleEl.innerHTML=s.mode==='add'?`<span>📝</span> Add Pickup — Shed ${s.shedId}`:`<span>✎</span> Edit Pickup — Shed ${s.shedId}`;
  const pickupCount=(shed.pickups||[]).length;
  const canSave=s.mode==='edit'||pickupCount<MAX_LOGGED_PICKUPS_PER_SHED;
  body.innerHTML=`<div class="sync-status-card"><div class="sync-status-row"><span class="lbl">Shed</span><span class="val">Shed ${s.shedId}</span></div><div class="sync-status-row"><span class="lbl">Placement</span><span class="val">${shed.placementDate?fmtShort(shed.placementDate):'—'}</span></div><div class="sync-status-row"><span class="lbl">Pickups</span><span class="val">${pickupCount} of ${MAX_PICKUPS_PER_SHED}</span></div></div><div class="mp-field"><label>Date</label><input type="date" id="mpDate" value="${s.dateIso}" /></div><div class="mp-field"><label>Age (days) <span class="auto-chip" id="mpAgeChip" style="${s.ageTouched?'display:none;':''}">auto</span></label><input type="number" id="mpAge" min="0" step="1" value="${s.ageValue}" /></div><div class="mp-field"><label>No. of Birds</label><input type="number" id="mpBirds" min="1" step="1" value="${s.birds}" placeholder="e.g. 5000" /></div><div class="mp-field"><label>Average Weight (kg/bird) <span class="auto-chip" id="mpAvgChip" style="display:none;">auto</span></label><input type="number" id="mpAvg" step="0.001" min="0" value="${s.avgWeight}" placeholder="kg per bird" /></div><div class="mp-field"><label>Total Weight (kg) <span class="auto-chip" id="mpTotalChip" style="display:none;">auto</span></label><input type="number" id="mpTotal" step="1" min="0" value="${s.totalWeight}" placeholder="kg total" /></div><div class="mp-est-row" id="mpEstRow"></div><div id="mpReplaceWrap"></div><label class="mp-checkbox-row"><input type="checkbox" id="mpFinal" ${s.isFinal?'checked':''} /><span>This is the final pickup (sets the clean-out date — you close the shed on the day)</span></label><div class="mp-hint" id="mpFinalHint"></div><div class="mp-hint">Enter <strong>Birds + Average</strong> to auto-calc Total, or <strong>Birds + Total</strong> to auto-calc Average.</div><div class="sync-actions"><button class="btn-sync-primary" id="mpSaveBtn" ${canSave?'':'disabled'}>${s.mode==='add'?'＋ Add Pickup':'✓ Save Changes'}</button><button class="btn-sync-primary ghost" id="mpCancelBtn">Cancel</button></div>${s.mode==='edit'?'<button type="button" class="mp-delete" id="mpDeleteBtn">Delete this pickup</button>':''}`;
  const dateEl=document.getElementById('mpDate');const ageEl=document.getElementById('mpAge');const birdsEl=document.getElementById('mpBirds');const avgEl=document.getElementById('mpAvg');const totalEl=document.getElementById('mpTotal');const ageChipEl=document.getElementById('mpAgeChip');
  const onDateChange=()=>{s.dateIso=dateEl.value;if(s.ageTouched)return;const d=parseExcelDate(dateEl.value);if(!d)return;const a=shed.placementDate?Math.max(0,daysBetween(shed.placementDate,d)):0;ageEl.value=a;s.ageValue=a;if(ageChipEl)ageChipEl.style.display='';};
  const onAgeChange=()=>{s.ageTouched=true;if(ageChipEl)ageChipEl.style.display='none';const a=Number(ageEl.value);if(Number.isFinite(a)&&a>=0)s.ageValue=Math.floor(a);};
  dateEl.addEventListener('input',onDateChange);dateEl.addEventListener('change',onDateChange);
  ageEl.addEventListener('input',onAgeChange);
  // Estimated-weight row: shows while the weight is the growth-curve estimate
  const estRow=document.getElementById('mpEstRow');const replaceWrap=document.getElementById('mpReplaceWrap');
  const refreshEst=()=>{
    const d=parseExcelDate(s.dateIso);const est=estimatedPickupWeight(shed,d?dateOnly(d):null);
    if(!estRow)return;
    if(est==null){estRow.innerHTML='';return;}
    estRow.innerHTML=s.weightEst
      ?`<span class="est-chip">est</span> Estimated weight for ${escapeHtml(fmtShort(dateOnly(d)))}: <strong>${est.toFixed(3)} kg</strong> from the growth curve. Saved as an <strong>estimated</strong> weight — replace it with the kill-sheet weight when it arrives.`
      :`Using a real weight. <button type="button" class="mp-link" id="mpUseEst">Use estimated ${est.toFixed(3)} kg instead</button>`;
    const useBtn=document.getElementById('mpUseEst');
    if(useBtn)useBtn.addEventListener('click',()=>{s.weightEst=true;s.lastEdited='avg';avgEl.value=est.toFixed(3);refreshManualPickupCalc();refreshEst();});
  };
  const refreshReplace=()=>{
    if(!replaceWrap||s.mode!=='add')return;
    const near=nearbyPlannedPickup(shed,s.dateIso);
    if(!near){s.replaceId=null;replaceWrap.innerHTML='';return;}
    if(s.replaceId!==near.id){s.replaceId=near.id;s.replaceOn=true;}
    // Kill sheet usually matches the plan — pre-fill birds if still empty
    if(birdsEl&&birdsEl.value===''){birdsEl.value=Number(near.birds)||'';refreshManualPickupCalc();}
    replaceWrap.innerHTML=`<label class="mp-checkbox-row"><input type="checkbox" id="mpReplace" ${s.replaceOn?'checked':''} /><span>Replaces the planned pickup on <strong>${escapeHtml(fmtShort(dateOnly(near.date)))}</strong> (${Number(near.birds).toLocaleString()} birds) — removes it so birds aren't counted twice</span></label>`;
    document.getElementById('mpReplace').addEventListener('change',e=>{s.replaceOn=e.target.checked;});
  };
  const applyEstForDate=()=>{if(!s.weightEst)return;const d=parseExcelDate(s.dateIso);const est=estimatedPickupWeight(shed,d?dateOnly(d):null);if(est!=null){avgEl.value=est.toFixed(3);s.lastEdited='avg';refreshManualPickupCalc();}};
  dateEl.addEventListener('change',()=>{applyEstForDate();refreshEst();refreshReplace();});
  dateEl.addEventListener('input',()=>{applyEstForDate();refreshEst();refreshReplace();});
  birdsEl.addEventListener('input',()=>refreshManualPickupCalc());
  // Typing a weight makes it a real (weighed) figure
  avgEl.addEventListener('input',()=>{s.lastEdited='avg';s.weightEst=false;refreshManualPickupCalc();refreshEst();});
  totalEl.addEventListener('input',()=>{s.lastEdited='total';s.weightEst=false;refreshManualPickupCalc();refreshEst();});
  // Final pickup: fill in every bird still in the shed on that date (placed − mortality − earlier
  // pickups, with the daily mortality rate run forward to a future date). Unticking puts back what was there.
  const finalEl=document.getElementById('mpFinal'),finalHint=document.getElementById('mpFinalHint');
  const birdsLeftOn=()=>{const d=parseExcelDate(s.dateIso);if(!d)return null;
    const others={...shed,pickups:(shed.pickups||[]).filter(p=>!(s.mode==='edit'&&iso(p.date)===s.originalDateIso))};
    return computeLiveBirdsBefore(others,dateOnly(d));};
  const fillFinal=()=>{
    if(!finalEl.checked){if(finalHint)finalHint.innerHTML='';return;}
    const left=birdsLeftOn();if(left==null)return;
    if(s.birdsBeforeFinal===undefined)s.birdsBeforeFinal=birdsEl.value;
    birdsEl.value=left;s.finalAuto=true;refreshManualPickupCalc();
    const d=dateOnly(parseExcelDate(s.dateIso)),future=d>dateOnly(new Date());
    if(finalHint)finalHint.innerHTML=`Birds left in Shed ${s.shedId} on ${escapeHtml(fmtShort(d))}: <strong>${left.toLocaleString()}</strong>${future?` (estimate — today's mortality plus ${shedMortRate(shed).toFixed(2)}% a day)`:''}. Change it to the kill-sheet number if it differs.`;
  };
  finalEl.addEventListener('change',()=>{
    if(finalEl.checked)fillFinal();
    else{if(s.finalAuto&&s.birdsBeforeFinal!==undefined){birdsEl.value=s.birdsBeforeFinal;refreshManualPickupCalc();}s.birdsBeforeFinal=undefined;s.finalAuto=false;if(finalHint)finalHint.innerHTML='';}
  });
  birdsEl.addEventListener('input',()=>{s.finalAuto=false;});
  dateEl.addEventListener('change',()=>{if(finalEl.checked&&s.finalAuto)fillFinal();});
  refreshManualPickupCalc();refreshEst();refreshReplace();
  document.getElementById('mpSaveBtn').addEventListener('click',saveManualPickup);
  document.getElementById('mpCancelBtn').addEventListener('click',closeManualPickupModal);
  const delBtn=document.getElementById('mpDeleteBtn');
  if(delBtn)delBtn.addEventListener('click',()=>{const sh=farmData.sheds[s.shedId-1];deleteManualPickup(s.shedId,s.originalDateIso);if(sh&&!(sh.pickups||[]).some(x=>iso(x.date)===s.originalDateIso))closeManualPickupModal();});
  setTimeout(()=>{birdsEl&&birdsEl.focus();},80);
}
function refreshManualPickupCalc(){
  const s=manualPickupState;if(!s)return;
  const avgEl=document.getElementById('mpAvg');const totalEl=document.getElementById('mpTotal');const birdsEl=document.getElementById('mpBirds');
  const avgChip=document.getElementById('mpAvgChip');const totalChip=document.getElementById('mpTotalChip');
  if(!avgEl||!totalEl||!birdsEl)return;
  const birds=Number(birdsEl.value);const avgVal=avgEl.value===''?null:Number(avgEl.value);const totalVal=totalEl.value===''?null:Number(totalEl.value);
  const birdsOK=Number.isFinite(birds)&&birds>0;
  const avgOK=avgVal!=null&&Number.isFinite(avgVal)&&avgVal>0;
  const totalOK=totalVal!=null&&Number.isFinite(totalVal)&&totalVal>0;
  avgEl.classList.remove('auto-calc');totalEl.classList.remove('auto-calc');
  if(avgChip)avgChip.style.display='none';if(totalChip)totalChip.style.display='none';
  if(s.lastEdited==='avg'&&birdsOK&&avgOK){const computed=birds*avgVal;totalEl.value=computed.toFixed(2);totalEl.classList.add('auto-calc');if(totalChip)totalChip.style.display='';s.totalWeight=computed;s.avgWeight=avgVal;}
  else if(s.lastEdited==='total'&&birdsOK&&totalOK){const computed=totalVal/birds;avgEl.value=computed.toFixed(3);avgEl.classList.add('auto-calc');if(avgChip)avgChip.style.display='';s.avgWeight=computed;s.totalWeight=totalVal;}
}
function saveManualPickup(){
  const s=manualPickupState;if(!s)return;
  const shed=farmData.sheds[s.shedId-1];if(!shed)return;
  const dateStr=document.getElementById('mpDate').value;
  const ageVal=Number(document.getElementById('mpAge').value);
  const birdsVal=Number(document.getElementById('mpBirds').value);
  const avgVal=Number(document.getElementById('mpAvg').value);
  const totalVal=Number(document.getElementById('mpTotal').value);
  const isFinal=document.getElementById('mpFinal').checked;
  const dateObj=parseExcelDate(dateStr);
  if(!dateObj){showToast('Pick a valid date.',true);return;}
  if(!Number.isFinite(birdsVal)||birdsVal<=0){showToast('Enter a valid number of birds.',true);return;}
  let avg=null,total=null;
  if(s.lastEdited==='avg'){if(!Number.isFinite(avgVal)||avgVal<=0){showToast('Enter an average weight or a total weight.',true);return;}avg=avgVal;total=birdsVal*avg;}
  else{if(!Number.isFinite(totalVal)||totalVal<=0){showToast('Enter a total weight or an average weight.',true);return;}total=totalVal;avg=total/birdsVal;}
  const age=(Number.isFinite(ageVal)&&ageVal>=0)?Math.floor(ageVal):0;
  const ageOverride=s.ageTouched?age:null;
  const newPickup={date:dateObj,birds:Math.floor(birdsVal),isFinal,variance:null,totalWeightKg:total,totalWeightKgFromExcel:null,totalWeightKgManual:true,source:'manual',ageOverride,weightEstimated:!!s.weightEst};
  if(!shed.pickups)shed.pickups=[];
  if(s.mode==='add'&&!s.weightEst)keepPickupEstimate(shed,Object.assign(newPickup,{totalWeightKg:null}));
  newPickup.totalWeightKg=total;
  if(s.mode==='add'){
    if(shed.pickups.length>=MAX_LOGGED_PICKUPS_PER_SHED){showToast(`This shed already has ${MAX_LOGGED_PICKUPS_PER_SHED} pickups.`,true);return;}
    const dup=shed.pickups.find(p=>iso(p.date)===iso(dateObj));
    if(dup&&!confirm('A pickup already exists for this date. Add another anyway?'))return;
    shed.pickups.push(newPickup);
    // Remove the planned pickup this logged one replaces (ticked in the form)
    if(s.replaceId&&s.replaceOn){const before=(shed.predictedPickups||[]).length;shed.predictedPickups=(shed.predictedPickups||[]).filter(pp=>pp.id!==s.replaceId);s.__replaced=before!==shed.predictedPickups.length;}
  }else{
    const idx=shed.pickups.findIndex(p=>iso(p.date)===s.originalDateIso);
    if(idx<0){showToast('Pickup not found.',true);return;}
    const original=shed.pickups[idx];
    // the estimate stays with the pickup, unless its date moved
    if(iso(original.date)===iso(dateObj)){keepPickupEstimate(shed,original);if(original.estKg>0)newPickup.estKg=original.estKg;}
    newPickup.source=original.source||'excel';
    newPickup.totalWeightKgFromExcel=original.totalWeightKgFromExcel;
    if(newPickup.source==='manual')newPickup.totalWeightKgManual=true;
    else newPickup.totalWeightKgManual=(original.totalWeightKgFromExcel==null)?true:(Math.abs(Number(total)-Number(original.totalWeightKgFromExcel))>0.01);
    shed.pickups[idx]=newPickup;
  }
  reflowShedPickups(shed);reconcilePredictedPickups(shed);
  saveState();schedulePush();
  if(!s.weightEst)watchEstMoves();
  closeManualPickupModal();render();refreshPickupsModal();
  const estNote=s.weightEst?' with an estimated weight':'';
  showToast(s.mode==='add'?`✅ Pickup added${estNote}${s.__replaced?' — replaced the planned pickup':''}.`:`✅ Pickup updated${estNote}.`);
  if(estMoveWatch)setTimeout(reportEstMoves,1600);
}
function reflowShedPickups(shed){
  if(!shed||!Array.isArray(shed.pickups))return;
  shed.pickups.sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
  let finalSeen=false;
  for(const p of shed.pickups){if(p.isFinal&&!finalSeen)finalSeen=true;else if(p.isFinal&&finalSeen)p.isFinal=false;}
  const fp=shed.pickups.find(p=>p.isFinal);
  // The final pickup sets the clean-out date. Mortality is balanced when the shed is closed (js/closeout.js).
  if(fp){shed.cleanoutDate=dateOnly(fp.date);shed.cleanoutAuto=false;}
}
function deleteManualPickup(shedId,dateIso){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const p=(shed.pickups||[]).find(x=>iso(x.date)===dateIso);if(!p)return;
  const label=p.source==='manual'?'manually-entered':'Excel-imported';
  if(!confirm(`Delete this ${label} pickup from ${fmtShort(p.date)}?`))return;
  shed.pickups=(shed.pickups||[]).filter(x=>iso(x.date)!==dateIso);
  reflowShedPickups(shed);reconcilePredictedPickups(shed);
  saveState();schedulePush();render();refreshPickupsModal();
  showToast('Pickup deleted.');
}

/* ---------- Sample modal ---------- */
function openSampleModal(shedId,editIdx){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  if(!shed.inYardSamples)shed.inYardSamples=[];
  const samples=shed.inYardSamples;
  if(editIdx!=null&&samples[editIdx]){
    const x=samples[editIdx];
    sampleState={shedId,mode:'edit',editIdx,dateIso:iso(x.date),ageValue:sampleAge(shed,x),ageTouched:(x.ageOverride!=null),avgWeight:x.avgWeightKg!=null?Number(x.avgWeightKg.toFixed(3)):'',isOfficial:!!x.isOfficial};
  }else{
    const today=todayIso();
    const computedAge=shed.placementDate?Math.max(0,daysBetween(shed.placementDate,today)):0;
    sampleState={shedId,mode:'add',editIdx:null,dateIso:today,ageValue:computedAge,ageTouched:false,avgWeight:'',isOfficial:false};
  }
  renderSampleModal();
  const modal=document.getElementById('sampleModal');const scrim=document.getElementById('syncScrim');
  modal.classList.add('open');scrim.classList.add('open');
}
function closeSampleModal(){document.getElementById('sampleModal').classList.remove('open');sampleState=null;updateScrimVisibility();}
function renderSampleModal(){
  const body=document.getElementById('sampleModalBody');const titleEl=document.getElementById('sampleModalTitle');
  const s=sampleState;if(!s||!body)return;
  const shed=farmData.sheds[s.shedId-1];
  if(titleEl)titleEl.innerHTML=s.mode==='add'?`<span>📏</span> Extra Reading Day — Shed ${s.shedId}`:`<span>✎</span> Edit Extra Reading — Shed ${s.shedId}`;
  const count=(shed.inYardSamples||[]).length;
  body.innerHTML=`<div class="sync-status-card"><div class="sync-status-row"><span class="lbl">Shed</span><span class="val">Shed ${s.shedId}</span></div><div class="sync-status-row"><span class="lbl">Placement</span><span class="val">${shed.placementDate?fmtShort(shed.placementDate):'—'}</span></div><div class="sync-status-row"><span class="lbl">Extra readings</span><span class="val">${count}</span></div></div><div class="mp-field"><label>Date</label><input type="date" id="smDate" value="${s.dateIso}" /></div><div class="mp-field"><label>Age (days) <span class="auto-chip" id="smAgeChip" style="${s.ageTouched?'display:none;':''}">auto</span></label><input type="number" id="smAge" min="0" step="1" value="${s.ageValue}" /></div><div class="mp-field"><label>Average weight (kg/bird)</label><input type="number" id="smAvg" step="0.001" min="0" value="${s.avgWeight}" placeholder="e.g. 0.485" /></div><label class="mp-checkbox-row"><input type="checkbox" id="smOfficial" ${s.isOfficial?'checked':''} /><span>This number came from the plant or company (not your shed scale)</span></label><div class="mp-hint">Use this for weigh-ins that don't land on Day 7, 14, 21, or 28. Shed scale readings are adjusted ×${(currentBiasFactor()*100).toFixed(0)}% to match plant weights.</div><div class="sync-actions"><button class="btn-sync-primary" id="smSaveBtn">${s.mode==='add'?'＋ Add Extra Reading':'✓ Save Changes'}</button><button class="btn-sync-primary ghost" id="smCancelBtn">Cancel</button></div>`;
  const dateEl=document.getElementById('smDate');const ageEl=document.getElementById('smAge');const avgEl=document.getElementById('smAvg');const ageChipEl=document.getElementById('smAgeChip');
  const onDateChange=()=>{s.dateIso=dateEl.value;if(s.ageTouched)return;const d=parseExcelDate(dateEl.value);if(!d)return;const a=shed.placementDate?Math.max(0,daysBetween(shed.placementDate,d)):0;ageEl.value=a;s.ageValue=a;if(ageChipEl)ageChipEl.style.display='';};
  const onAgeChange=()=>{s.ageTouched=true;if(ageChipEl)ageChipEl.style.display='none';const a=Number(ageEl.value);if(Number.isFinite(a)&&a>=0)s.ageValue=Math.floor(a);};
  dateEl.addEventListener('input',onDateChange);dateEl.addEventListener('change',onDateChange);ageEl.addEventListener('input',onAgeChange);
  document.getElementById('smSaveBtn').addEventListener('click',saveSample);
  document.getElementById('smCancelBtn').addEventListener('click',closeSampleModal);
  setTimeout(()=>{avgEl&&avgEl.focus();},80);
}
function saveSample(){
  const s=sampleState;if(!s)return;
  const shed=farmData.sheds[s.shedId-1];if(!shed)return;
  const dateStr=document.getElementById('smDate').value;
  const ageVal=Number(document.getElementById('smAge').value);
  const avgVal=Number(document.getElementById('smAvg').value);
  const isOfficial=document.getElementById('smOfficial').checked;
  const dateObj=parseExcelDate(dateStr);
  if(!dateObj){showToast('Pick a valid date.',true);return;}
  if(!Number.isFinite(avgVal)||avgVal<=0){showToast('Enter a valid average weight.',true);return;}
  const age=(Number.isFinite(ageVal)&&ageVal>=0)?Math.floor(ageVal):0;
  const ageOverride=s.ageTouched?age:null;
  const sampleObj={date:dateObj,ageOverride,birds:0,avgWeightKg:avgVal,isOfficial};
  if(!shed.inYardSamples)shed.inYardSamples=[];
  if(s.mode==='add')shed.inYardSamples.push(sampleObj);
  else shed.inYardSamples[s.editIdx]=sampleObj;
  shed.inYardSamples.sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
  saveState();schedulePush();closeSampleModal();render();
  showToast(s.mode==='add'?'✅ Extra reading day added.':'✅ Extra reading day updated.');
}
function deleteSample(shedId,idx){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];
  if(!shed||!shed.inYardSamples||!shed.inYardSamples[idx])return;
  const x=shed.inYardSamples[idx];
  if(!confirm(`Delete this extra reading from ${fmtShort(x.date)}?`))return;
  shed.inYardSamples.splice(idx,1);saveState();schedulePush();render();
  showToast('Extra reading day deleted.');
}

/* ---------- Predicted pickup modal ---------- */
function openPredictedPickupModal(shedId,editId){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const ds=getShedDensitySettings(shed);
  const cleanout=shed.cleanoutDate?dateOnly(shed.cleanoutDate):null;
  if(editId){
    const pp=(shed.predictedPickups||[]).find(x=>x.id===editId);if(!pp)return;
    predictedPickupState={shedId,mode:'edit',editId,dateIso:iso(pp.date),birds:pp.birds,isFinal:!!pp.isFinal,userEditedBirds:true};
  }else{
    // Strict target enforcement — real + predicted must not exceed target.
    const realCount=(shed.pickups||[]).length;
    const predictedCount=(shed.predictedPickups||[]).length;
    const targetN=ds.targetPickups;
    if(realCount+predictedCount>=targetN){
      showToast(`This shed already has its target of ${targetN} pickups (${realCount} real + ${predictedCount} planned).`,true);
      return;
    }
    let defaultDate=addDays(new Date(),7);
    if(shed.placementDate){
      let cursor=addDays(new Date(),1);
      const maxDate=cleanout||addDays(new Date(),40);
      while(cursor<=maxDate){
        const info=densityOnDate(shed,cursor);
        if(info.density>=ds.triggerDensity){defaultDate=cursor;break;}
        cursor=addDays(cursor,1);
      }
      // If the found date lands on a blocked day, push forward
      defaultDate=nextAllowedPickupDate(defaultDate);
    }
    predictedPickupState={shedId,mode:'add',editId:null,dateIso:iso(defaultDate),birds:null,isFinal:false,userEditedBirds:false};
  }
  renderPredictedPickupModal();
  const modal=document.getElementById('predictedPickupModal');const scrim=document.getElementById('syncScrim');
  modal.classList.add('open');scrim.classList.add('open');
}
function closePredictedPickupModal(){document.getElementById('predictedPickupModal').classList.remove('open');predictedPickupState=null;updateScrimVisibility();}
function renderPredictedPickupModal(){
  const body=document.getElementById('predictedPickupModalBody');const titleEl=document.getElementById('predictedPickupModalTitle');
  const s=predictedPickupState;if(!s||!body)return;
  const shed=farmData.sheds[s.shedId-1];const ds=getShedDensitySettings(shed);
  const cleanout=shed.cleanoutDate?dateOnly(shed.cleanoutDate):null;
  if(titleEl)titleEl.innerHTML=s.mode==='add'?`<span>🎯</span> New Predicted Pickup — Shed ${s.shedId}`:`<span>✎</span> Edit Predicted Pickup — Shed ${s.shedId}`;
  const dateLocked=!!s.isFinal&&!!cleanout;const dateValue=dateLocked?iso(cleanout):s.dateIso;
  body.innerHTML=`<div class="sync-status-card"><div class="sync-status-row"><span class="lbl">Shed</span><span class="val">Shed ${s.shedId}</span></div><div class="sync-status-row"><span class="lbl">Floor area</span><span class="val">${FIXED_FLOOR_AREA_M2.toLocaleString()} m²</span></div><div class="sync-status-row"><span class="lbl">Trigger / Target</span><span class="val">${ds.triggerDensity} / ${ds.targetDensity} kg/m²</span></div>${cleanout?`<div class="sync-status-row"><span class="lbl">Cleanout date</span><span class="val">${fmtShort(cleanout)}</span></div>`:''}</div><label class="mp-checkbox-row ${s.isFinal?'emphasis':''}" id="ppFinalLabel"><input type="checkbox" id="ppFinal" ${s.isFinal?'checked':''} /><span>This is the final <strong>cleanout</strong> pickup — removes all remaining birds on the cleanout date</span></label><div class="mp-field"><label>Pickup date ${dateLocked?'<span style="color:var(--primary-dark);text-transform:none;font-weight:600;">· 🔒 locked to cleanout</span>':''}</label><input type="date" id="ppDate" value="${dateValue}" ${dateLocked?'disabled':''} /></div><div class="pp-density-preview" id="ppPreview"></div><div class="mp-field"><label>Birds to remove</label><input type="number" id="ppBirds" min="0" step="50" value="${s.birds==null?'':s.birds}" placeholder="auto-suggested" /></div><div class="mp-hint" id="ppHint"></div><div class="sync-actions"><button class="btn-sync-primary" id="ppSaveBtn">${s.mode==='add'?'＋ Save Predicted Pickup':'✓ Save Changes'}</button><button class="btn-sync-primary ghost" id="ppCancelBtn">Cancel</button></div>`;
  const dateEl=document.getElementById('ppDate');const birdsEl=document.getElementById('ppBirds');const finalEl=document.getElementById('ppFinal');const hintEl=document.getElementById('ppHint');const labelEl=document.getElementById('ppFinalLabel');
  const refreshHint=()=>{
    if(hintEl)hintEl.innerHTML=s.isFinal?`The <strong>cleanout pickup</strong> removes every remaining bird on the shed's cleanout date (${cleanout?fmtShort(cleanout):'not set'}).`:`The recommendation brings density back to <strong>${ds.targetDensity} kg/m²</strong>. The <strong>Birds to remove</strong> input mirrors the recommendation — edit it any time to override.`;
    if(labelEl)labelEl.classList.toggle('emphasis',s.isFinal);
  };
  const autoFillBirds=()=>{
    if(s.isFinal){
      if(!cleanout)return;
      const priorPredicted=(shed.predictedPickups||[]).filter(x=>x.id!==s.editId);
      const liveAtCleanout=computeLiveBirdsBefore(shed,cleanout,priorPredicted.map(pp=>({date:pp.date,birds:pp.birds})));
      s.birds=Math.floor(liveAtCleanout/50)*50;if(birdsEl)birdsEl.value=s.birds;
    }else{
      const rec=recommendPickupForDate(shed,s.dateIso,{excludePredictedId:s.editId});
      if(rec){s.birds=rec.recommendedRemove;if(birdsEl)birdsEl.value=rec.recommendedRemove;}
    }
  };
  const onDateChange=()=>{s.dateIso=dateEl.value;if(!s.userEditedBirds)autoFillBirds();refreshPredictedPickupPreview();};
  const onBirdsChange=()=>{const v=birdsEl.value;if(v===''){s.birds=null;s.userEditedBirds=false;autoFillBirds();}else{s.birds=Number(v);s.userEditedBirds=true;}refreshPredictedPickupPreview();};
  const onFinalToggle=()=>{
    s.isFinal=!!finalEl.checked;s.userEditedBirds=false;
    if(s.isFinal&&cleanout){s.dateIso=iso(cleanout);if(dateEl)dateEl.value=s.dateIso;if(dateEl)dateEl.disabled=true;}
    else if(dateEl)dateEl.disabled=false;
    autoFillBirds();refreshHint();refreshPredictedPickupPreview();
  };
  dateEl.addEventListener('input',onDateChange);dateEl.addEventListener('change',onDateChange);
  birdsEl.addEventListener('input',onBirdsChange);
  if(finalEl)finalEl.addEventListener('change',onFinalToggle);
  if(s.mode==='add'&&(s.birds==null||s.birds===''))autoFillBirds();
  refreshHint();refreshPredictedPickupPreview();
  document.getElementById('ppSaveBtn').addEventListener('click',savePredictedPickup);
  document.getElementById('ppCancelBtn').addEventListener('click',closePredictedPickupModal);
}
function refreshPredictedPickupPreview(){
  const s=predictedPickupState;if(!s)return;
  const shed=farmData.sheds[s.shedId-1];if(!shed)return;
  const el=document.getElementById('ppPreview');if(!el)return;
  const ds=getShedDensitySettings(shed);
  const cleanout=shed.cleanoutDate?dateOnly(shed.cleanoutDate):null;
  const effectiveDate=s.isFinal&&cleanout?cleanout:parseExcelDate(s.dateIso);
  if(!effectiveDate){el.innerHTML='<div style="color:var(--danger);font-weight:600;">Pick a valid date.</div>';return;}
  const info=densityOnDate(shed,effectiveDate,null,s.editId);
  const age=info.age;const weight=info.weight;const liveBefore=info.live;const densityBefore=info.density;
  const rec=s.isFinal?null:recommendPickupForDate(shed,s.dateIso,{excludePredictedId:s.editId});
  const birdsToRemove=(s.birds==null||s.birds==='')?(rec?rec.recommendedRemove:0):Math.max(0,Math.floor(Number(s.birds)));
  const liveAfter=Math.max(0,liveBefore-birdsToRemove);
  const densityAfter=(liveAfter*weight)/FIXED_FLOOR_AREA_M2;
  const colorFor=d=>{if(d>ds.maxDensity)return 'danger';if(d>ds.triggerDensity)return 'warn';return 'safe';};
  const recStr=s.isFinal?`All ${liveBefore.toLocaleString()} remaining birds`:(rec?rec.recommendedRemove.toLocaleString()+' birds':'—');
  const note=(!s.isFinal&&densityBefore<ds.targetDensity)?'<div style="margin-top:6px;font-size:11.5px;color:var(--muted);line-height:1.4;">ℹ️ Density is already under target on this date — a pickup is not strictly needed.</div>':(s.isFinal&&!cleanout)?'<div style="margin-top:6px;font-size:11.5px;color:var(--danger);line-height:1.4;">⚠️ This shed has no cleanout date set.</div>':'';
  el.innerHTML=`<div class="pp-density-row"><span class="lbl">Age at pickup</span><span class="val">Day ${age}</span></div><div class="pp-density-row"><span class="lbl">Forecast weight</span><span class="val">${weight.toFixed(3)} kg</span></div><div class="pp-density-row"><span class="lbl">Live birds before</span><span class="val">${liveBefore.toLocaleString()}</span></div><div class="pp-density-row"><span class="lbl">Density before</span><span class="val ${colorFor(densityBefore)}">${densityBefore.toFixed(1)} kg/m²</span></div><div class="pp-density-row"><span class="lbl">${s.isFinal?'Cleanout removal':'Recommended removal'}</span><span class="val">${recStr}</span></div><div class="pp-density-row"><span class="lbl">Live birds after</span><span class="val">${liveAfter.toLocaleString()}</span></div><div class="pp-density-row"><span class="lbl">Density after</span><span class="val ${colorFor(densityAfter)}">${densityAfter.toFixed(1)} kg/m²</span></div>${note}`;
}
function savePredictedPickup(){
  const s=predictedPickupState;if(!s)return;
  const shed=farmData.sheds[s.shedId-1];if(!shed)return;
  const dateStr=document.getElementById('ppDate').value;
  const birdsStr=document.getElementById('ppBirds').value;
  let dateObj;
  if(s.isFinal){if(!shed.cleanoutDate){showToast("Set the shed's cleanout date first.",true);return;}dateObj=dateOnly(shed.cleanoutDate);}
  else dateObj=parseExcelDate(dateStr);
  if(!dateObj){showToast('Pick a valid date.',true);return;}
  let birds=Number(birdsStr);if(!Number.isFinite(birds)||birds<0)birds=0;
  const realMatch=(shed.pickups||[]).some(rp=>iso(rp.date)===iso(dateObj));
  if(realMatch){showToast('A real pickup already exists on this date — predicted pickup not saved.',true);return;}
  if(!shed.predictedPickups)shed.predictedPickups=[];
  let editedId=null;
  if(s.mode==='add'){
    editedId=uid('pp');
    shed.predictedPickups.push({id:editedId,date:dateObj,birds:Math.floor(birds),isFinal:!!s.isFinal});
    showToast(s.isFinal?'✅ Cleanout predicted pickup added.':'✅ Predicted pickup added.');
  }else{
    const idx=shed.predictedPickups.findIndex(x=>x.id===s.editId);
    if(idx<0){showToast('Predicted pickup not found.',true);return;}
    editedId=s.editId;
    shed.predictedPickups[idx]={...shed.predictedPickups[idx],date:dateObj,birds:Math.floor(birds),isFinal:!!s.isFinal};
    showToast('✅ Predicted pickup updated.');
  }
  shed.predictedPickups.sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
  // Cascade: resize everything after the edited pickup to hit target density,
  // then resize the final cleanout to absorb the remainder.
  if(!s.isFinal&&editedId)cascadePredictedPickups(shed,editedId);
  saveState();schedulePush();closePredictedPickupModal();render();
}
// Adopt the background auto plan as the user's planned pickups
function adoptAutoPlan(shedId){
  const shed=farmData&&farmData.sheds[shedId-1];if(!shed)return;
  const autos=autoPlanForShed(shed);if(!autos.length)return;
  if(!confirm(`Add ${autos.length} auto-planned pickup${autos.length===1?'':'s'} to Shed ${shedId}'s planned pickups?\n\nThey will then also be used in the feed forecast. You can edit or delete them any time.`))return;
  shed.predictedPickups=(shed.predictedPickups||[]).concat(autos.map(a=>({id:uid('pp'),date:dateOnly(a.date),birds:Math.round(Number(a.birds)||0),isFinal:!!a.isFinal}))).sort((x,y)=>dateOnly(x.date)-dateOnly(y.date));
  saveState();schedulePush();render();showToast(`✓ ${autos.length} auto pickup${autos.length===1?'':'s'} added to Shed ${shedId}'s plan.`);
}
function deletePredictedPickup(shedId,ppId){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const pp=(shed.predictedPickups||[]).find(x=>x.id===ppId);if(!pp)return;
  const label=pp.isFinal?'cleanout predicted pickup':'predicted pickup';
  if(!confirm(`Delete the ${label} on ${fmtShort(pp.date)}?`))return;
  shed.predictedPickups=shed.predictedPickups.filter(x=>x.id!==ppId);
  // Cascade: find the latest regular pickup before the deleted one and
  // resize everything after it.
  if(!pp.isFinal){
    const sorted=shed.predictedPickups.slice().sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
    const before=sorted.filter(x=>!x.isFinal&&dateOnly(x.date)<dateOnly(pp.date));
    if(before.length>0)cascadePredictedPickups(shed,before[before.length-1].id);
    else recalcFinalPredictedBirds(shed);
  }
  saveState();schedulePush();render();
  showToast('Predicted pickup removed.');
}
function autoFillPredictedPickupsForShed(shedId){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];
  if(!shed||!shed.placementDate){showToast('Set a placement date first.',true);return;}
  const realFinal=(shed.pickups||[]).some(p=>p.isFinal);
  if(realFinal){showToast('Target reached — a cleanout pickup is already recorded for this shed.',true);return;}
  if((shed.predictedPickups||[]).length>0){if(!confirm('This will replace your existing predicted pickups with an auto-generated plan. Continue?'))return;}
  const generated=autoFillPredictedPickups(shed);
  if(generated.length===0){showToast('Could not auto-generate a plan — check placement/cleanout dates and target pickups.',true);return;}
  shed.predictedPickups=generated;saveState();schedulePush();render();
  const finals=generated.filter(g=>g.isFinal).length;
  const regulars=generated.length-finals;
  showToast(`✨ Auto-filled ${regulars} regular + ${finals} cleanout pickup${generated.length===1?'':'s'}.`);
}
function autoFillAllSheds(){
  if(!farmData){showToast('Import Excel first.',true);return;}
  const placed=farmData.sheds.filter(s=>s.placementDate&&s.initialPopulation>0);
  if(placed.length===0){showToast('No sheds are placed yet.',true);return;}
  const eligible=placed.filter(s=>!(s.pickups||[]).some(p=>p.isFinal));
  const skipped=placed.length-eligible.length;
  if(eligible.length===0){showToast('All sheds already have their cleanout pickup recorded.',true);return;}
  if(!confirm(`Auto-fill predicted pickups for ${eligible.length} placed shed${eligible.length===1?'':'s'}?\n\nExisting predicted pickups will be replaced — including any you made planned from the feed forecast.${skipped>0?`\n\n(${skipped} shed${skipped===1?'':'s'} skipped — cleanout already recorded.)`:''}`))return;
  let totalRegular=0,totalFinal=0,shedsTouched=0;
  for(const shed of eligible){const generated=autoFillPredictedPickups(shed);shed.predictedPickups=generated;totalRegular+=generated.filter(g=>!g.isFinal).length;totalFinal+=generated.filter(g=>g.isFinal).length;if(generated.length>0)shedsTouched++;}
  saveState();schedulePush();render();
  const total=totalRegular+totalFinal;
  if(total===0)showToast('Auto-fill produced no pickups — check placement dates and density settings.',true);
  else showToast(`✨ Auto-filled ${totalRegular} regular + ${totalFinal} cleanout pickup${total===1?'':'s'} across ${shedsTouched} shed${shedsTouched===1?'':'s'}.`);
}
function clearAllPredictedPickups(){
  if(!farmData){showToast('Nothing to clear.',true);return;}
  const withAny=farmData.sheds.filter(s=>(s.predictedPickups||[]).length>0);
  if(withAny.length===0){showToast('No predicted pickups to clear.',true);return;}
  let total=0;for(const shed of withAny)total+=(shed.predictedPickups||[]).length;
  if(!confirm(`Clear all predicted pickups?\n\nThis will remove ${total} predicted pickup${total===1?'':'s'} across ${withAny.length} shed${withAny.length===1?'':'s'}.\n\nActual pickups are not affected.`))return;
  for(const shed of withAny)shed.predictedPickups=[];
  saveState();schedulePush();render();
  showToast(`🗑️ Cleared ${total} predicted pickup${total===1?'':'s'}.`);
}
function clearPredictedPickupsForShed(shedId){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const count=(shed.predictedPickups||[]).length;
  if(count===0){showToast('No predicted pickups to clear.',true);return;}
  if(!confirm(`Clear all ${count} predicted pickup${count===1?'':'s'} from Shed ${shedId}?`))return;
  shed.predictedPickups=[];saveState();schedulePush();render();
  showToast(`🗑️ Cleared ${count} predicted pickup${count===1?'':'s'} from Shed ${shedId}.`);
}

/* ---------- Excel import ---------- */
function detectPickupCollisions(currentFarmData,incomingSheds){
  const result={hasAny:false,byShed:{}};
  if(!currentFarmData||!Array.isArray(currentFarmData.sheds))return result;
  for(const inc of incomingSheds){
    const cur=currentFarmData.sheds[inc.id-1];
    if(!cur||!cur.pickups||cur.pickups.length===0)continue;
    const curDates=new Map();cur.pickups.forEach(p=>curDates.set(iso(p.date),p));
    const incPickups=inc.pickups||[];const incDates=new Set(incPickups.map(p=>iso(p.date)));
    const conflicts=[],newOnly=[],existingOnly=[];
    for(const ip of incPickups){const k=iso(ip.date);if(curDates.has(k))conflicts.push({dateIso:k,existing:curDates.get(k),imported:ip});else newOnly.push(ip);}
    for(const cp of cur.pickups){const k=iso(cp.date);if(!incDates.has(k))existingOnly.push(cp);}
    if(conflicts.length>0){result.hasAny=true;result.byShed[inc.id]={shedId:inc.id,conflicts,newOnly,existingOnly};}
  }
  return result;
}
function openImportConflictModal(){
  const body=document.getElementById('importConflictBody');if(!body||!pendingImport)return;
  const c=pendingImport.collisions;
  let totalConflicts=0,shedCount=0;
  Object.values(c.byShed).forEach(x=>{totalConflicts+=x.conflicts.length;shedCount++;});
  body.innerHTML=`<div class="farm-found-icon">⚠️</div><div class="farm-found-title">Existing pickup data found</div><div class="farm-found-sub">${totalConflicts} conflicting record${totalConflicts===1?'':'s'} across ${shedCount} shed${shedCount===1?'':'s'}. Choose how to proceed.</div><div class="ff-choices"><button class="ff-choice primary" id="impReviewBtn" type="button"><span class="ff-icon">🔀</span><div><div class="ff-choice-title">Review and choose</div><div class="ff-choice-sub">Compare each conflict and pick record by record</div></div></button><button class="ff-choice danger" id="impReplaceAllBtn" type="button"><span class="ff-icon">♻️</span><div><div class="ff-choice-title">Replace all with Excel</div><div class="ff-choice-sub">Use the imported file verbatim — manual edits will be discarded</div></div></button><button class="ff-choice secondary" id="impCancelBtn" type="button"><span class="ff-icon">🛡️</span><div><div class="ff-choice-title">Keep existing pickups</div><div class="ff-choice-sub">Imported shed metadata will still be applied</div></div></button></div><button class="ff-cancel" id="impFullCancelBtn" type="button">Cancel entire import</button>`;
  document.getElementById('impReviewBtn').addEventListener('click',()=>{closeImportConflictModal();openImportReviewModal();});
  document.getElementById('impReplaceAllBtn').addEventListener('click',()=>{closeImportConflictModal();finalizeImport('replace');});
  document.getElementById('impCancelBtn').addEventListener('click',()=>{closeImportConflictModal();finalizeImport('skip');});
  document.getElementById('impFullCancelBtn').addEventListener('click',()=>{closeImportConflictModal();pendingImport=null;showToast('Import cancelled.');});
  const modal=document.getElementById('importConflictModal');const scrim=document.getElementById('syncScrim');
  modal.classList.add('open');scrim.classList.add('open');
}
function closeImportConflictModal(){document.getElementById('importConflictModal').classList.remove('open');updateScrimVisibility();}
function openImportReviewModal(){
  if(!pendingImport)return;
  reviewChoices={};
  Object.values(pendingImport.collisions.byShed).forEach(shed=>{shed.conflicts.forEach(c=>{reviewChoices[`${shed.shedId}|${c.dateIso}`]='existing';});});
  renderImportReviewBody();
  const modal=document.getElementById('importReviewModal');const scrim=document.getElementById('syncScrim');
  modal.classList.add('open');scrim.classList.add('open');
}
function closeImportReviewModal(){document.getElementById('importReviewModal').classList.remove('open');updateScrimVisibility();}
function renderImportReviewBody(){
  const body=document.getElementById('importReviewBody');if(!body||!pendingImport)return;
  const c=pendingImport.collisions;
  const shedIds=Object.keys(c.byShed).map(Number).sort((a,b)=>a-b);
  let totalConflicts=0,totalNew=0,totalExistingOnly=0;
  shedIds.forEach(sid=>{totalConflicts+=c.byShed[sid].conflicts.length;totalNew+=c.byShed[sid].newOnly.length;totalExistingOnly+=c.byShed[sid].existingOnly.length;});
  const shedSections=shedIds.map(sid=>{
    const s=c.byShed[sid];
    const conflictRows=s.conflicts.map(cf=>{
      const key=`${sid}|${cf.dateIso}`;
      const cur=cf.existing,imp=cf.imported;
      const curBirds=cur.birds||0,impBirds=imp.birds||0;
      const curAvg=(cur.totalWeightKg&&cur.birds)?(cur.totalWeightKg/cur.birds):null;
      const impAvg=(imp.totalWeightKg&&imp.birds)?(imp.totalWeightKg/imp.birds):null;
      const curSrc=cur.source==='manual'?'Manual':'Excel';
      const impSrc=imp.source==='manual'?'Manual':'Excel';
      const fmtNum=n=>(n==null)?'—':Math.round(n).toLocaleString();
      const fmtW=n=>(n==null)?'—':Number(n).toFixed(3)+' kg';
      const fmtT=n=>(n==null)?'—':Math.round(Number(n)).toLocaleString()+' kg';
      const isChecked=v=>reviewChoices[key]===v?'checked':'';
      return `<div class="conflict-row"><div class="conflict-row-info"><div class="conflict-row-date">${fmtShort(cf.existing.date)}</div><div class="side existing"><span class="lbl">Existing (${curSrc})</span><span class="val">${fmtNum(curBirds)} birds · ${fmtW(curAvg)} · ${fmtT(cur.totalWeightKg)} total</span></div><div class="side imported"><span class="lbl">Imported (${impSrc})</span><span class="val">${fmtNum(impBirds)} birds · ${fmtW(impAvg)} · ${fmtT(imp.totalWeightKg)} total</span></div></div><div class="conflict-radio"><label><input type="radio" name="c-${sid}-${cf.dateIso}" value="existing" ${isChecked('existing')} /> Keep</label><label><input type="radio" name="c-${sid}-${cf.dateIso}" value="imported" ${isChecked('imported')} /> Use Imported</label></div></div>`;
    }).join('');
    const newLines=s.newOnly.length?`<div class="conflict-new">＋ ${s.newOnly.length} new imported record${s.newOnly.length===1?'':'s'} will be added</div>`:'';
    const existingOnlyLines=s.existingOnly.length?`<div class="conflict-existing-only">🛡️ ${s.existingOnly.length} existing-only record${s.existingOnly.length===1?'':'s'} will be kept</div>`:'';
    return `<div class="conflict-shed"><div class="conflict-shed-title"><span>Shed ${sid}</span><span class="count">${s.conflicts.length} conflict${s.conflicts.length===1?'':'s'}</span></div>${conflictRows}${newLines}${existingOnlyLines}</div>`;
  }).join('');
  body.innerHTML=`<div class="sync-hint">Choose per conflict whether to <strong>keep your existing record</strong> or <strong>use the imported Excel record</strong>. Nothing is written until you press Apply.</div><div class="conflict-bulk"><button type="button" data-bulk="all-existing">All: keep existing</button><button type="button" data-bulk="all-imported">All: use imported</button></div>${shedSections}<div class="sync-actions"><button class="btn-sync-primary" id="impReviewApplyBtn">✓ Apply (${totalConflicts} conflict${totalConflicts===1?'':'s'}, ${totalNew} new, ${totalExistingOnly} kept)</button><button class="btn-sync-primary ghost" id="impReviewBackBtn">← Back</button></div>`;
  body.querySelectorAll('input[type="radio"]').forEach(r=>{r.addEventListener('change',e=>{const parts=e.target.name.split('-');const sid=parts[1];const dateIso=parts.slice(2).join('-');reviewChoices[`${sid}|${dateIso}`]=e.target.value;});});
  body.querySelectorAll('[data-bulk]').forEach(btn=>{btn.addEventListener('click',()=>{const val=btn.dataset.bulk==='all-existing'?'existing':'imported';body.querySelectorAll('input[type="radio"]').forEach(r=>{const parts=r.name.split('-');const sid=parts[1];const dateIso=parts.slice(2).join('-');if(r.value===val){r.checked=true;reviewChoices[`${sid}|${dateIso}`]=val;}});});});
  document.getElementById('impReviewApplyBtn').addEventListener('click',()=>{closeImportReviewModal();finalizeImport('review');});
  document.getElementById('impReviewBackBtn').addEventListener('click',()=>{closeImportReviewModal();openImportConflictModal();});
}
function finalizeImport(mode){
  if(!pendingImport)return;
  const {file,result,manualTargets,shedRates,shedSamples,shedChickWeights,shedPredictedPickups,shedTargetPickups}=pendingImport;
  const reviewMap=mode==='review'?{...reviewChoices}:null;
  pendingImport=null;reviewChoices={};
  let removedPredictedCount=0;
  const finalSheds=result.sheds.map(inc=>{
    const cur=farmData?farmData.sheds[inc.id-1]:null;
    const curPickups=(cur&&cur.pickups)?cur.pickups:[];
    const incPickups=inc.pickups||[];
    let finalPickups;
    if(!cur||curPickups.length===0){finalPickups=incPickups.map(p=>({...p}));}
    else if(mode==='replace'){finalPickups=incPickups.map(p=>({...p}));}
    else if(mode==='skip'){finalPickups=curPickups.map(p=>({...p}));}
    else{
      const incMap=new Map();incPickups.forEach(p=>incMap.set(iso(p.date),p));
      const curMap=new Map();curPickups.forEach(p=>curMap.set(iso(p.date),p));
      const allDates=new Set([...incMap.keys(),...curMap.keys()]);
      finalPickups=[];
      for(const dk of allDates){const cc=curMap.get(dk);const i=incMap.get(dk);if(cc&&i){const key=`${inc.id}|${dk}`;const choice=reviewMap[key]||'existing';finalPickups.push(choice==='imported'?{...i}:{...cc});}else if(i)finalPickups.push({...i});else if(cc)finalPickups.push({...cc});}
    }
    finalPickups.sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
    let finalSeen=false;
    for(const p of finalPickups){if(p.isFinal&&!finalSeen)finalSeen=true;else if(p.isFinal&&finalSeen)p.isFinal=false;}
    if(finalPickups.length===5&&!finalPickups.some(p=>p.isFinal))finalPickups[4].isFinal=true;
    const tc=manualTargets[inc.id]?{...manualTargets[inc.id]}:inc.targetCurve;
    const rate=(shedRates&&shedRates[inc.id]!=null)?shedRates[inc.id]:(inc.mortalityRatePercent!=null?inc.mortalityRatePercent:DEFAULT_MORT_RATE_PCT);
    const cw=(shedChickWeights&&shedChickWeights[inc.id]!=null)?shedChickWeights[inc.id]:(inc.chickWeightKg!=null?inc.chickWeightKg:DEFAULT_CHICK_WEIGHT_KG);
    const samples=(shedSamples&&shedSamples[inc.id])?shedSamples[inc.id]:[];
    const tpPrev=(cur&&cur.targetPickups!=null)?cur.targetPickups:(shedTargetPickups&&shedTargetPickups[inc.id]!=null)?shedTargetPickups[inc.id]:null;
    const tp=(tpPrev!=null&&Number.isFinite(Number(tpPrev)))?Math.max(MIN_PICKUPS_PER_SHED,Math.min(MAX_PICKUPS_PER_SHED,Math.floor(Number(tpPrev)))):null;
    let predicted=(shedPredictedPickups&&shedPredictedPickups[inc.id])?shedPredictedPickups[inc.id].map(x=>({...x})):((cur&&cur.predictedPickups)?cur.predictedPickups.map(x=>({...x})):[]);
    let cleanoutDate=inc.cleanoutDate;let mortality=inc.mortality;
    const fp=finalPickups.find(p=>p.isFinal);
    if(fp){cleanoutDate=dateOnly(fp.date);const totalPicked=finalPickups.reduce((sum,p)=>sum+(Number(p.birds)||0),0);mortality=Math.max(0,(inc.initialPopulation||0)-totalPicked);}
    const realDates=new Set(finalPickups.map(p=>iso(p.date)));
    const hasRealFinal=finalPickups.some(p=>p.isFinal);
    if(hasRealFinal){removedPredictedCount+=predicted.length;predicted=[];}
    else{const before=predicted.length;predicted=predicted.filter(pp=>!realDates.has(iso(pp.date)));removedPredictedCount+=(before-predicted.length);if(cleanoutDate){predicted.forEach(pp=>{if(pp.isFinal)pp.date=dateOnly(cleanoutDate);});predicted.sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));}}
    const densitySettings=(cur&&cur.densitySettings)?{...cur.densitySettings}:{useGlobal:true,maxDensity:null,triggerDensity:null,targetDensity:null};
    let mortalityUpdatedAt=(cur&&cur.mortalityUpdatedAt)?cur.mortalityUpdatedAt:null;
    if(mortality>0)mortalityUpdatedAt=dateOnly(new Date());
    return {...inc,closed:cur&&cur.closed?cur.closed:undefined,docket:cur&&cur.docket?cur.docket:undefined,pickups:finalPickups,predictedPickups:predicted,targetPickups:tp,densitySettings,targetCurve:tc,cleanoutDate,mortality,mortalityUpdatedAt,mortalityRatePercent:rate,chickWeightKg:cw,inYardSamples:samples};
  });
  if(!predState.batchNumber&&result.batchNumber){predState.batchNumber=sanitizeBatchNumber(result.batchNumber);savePredState();}
  farmData={batchNumber:predState.batchNumber||result.batchNumber||'',importDate:new Date().toISOString(),fileName:file.name,biasFactor:(farmData&&farmData.biasFactor)?farmData.biasFactor:DEFAULT_BIAS_FACTOR,sheds:finalSheds};
  activeTab='g1';saveState();
  (async()=>{
    if(syncFarmName&&syncConnectedAt){await uploadExcelToCloud(file);}else{schedulePush();}
    render();
    const manualTargetCount=Object.keys(manualTargets).length;
    const modeLabel=mode==='replace'?'replaced':(mode==='skip'?'kept existing':'merged');
    showToast(`✅ Imported ${result.matched} shed${result.matched===1?'':'s'}${result.skipped?` · ${result.skipped} row(s) skipped`:''} · pickups ${modeLabel}${manualTargetCount>0?` · kept ${manualTargetCount} in-yard curve${manualTargetCount===1?'':'s'}`:''}${removedPredictedCount>0?` · removed ${removedPredictedCount} predicted pickup${removedPredictedCount===1?'':'s'}`:''}${farmData.batchNumber?` · Batch ${farmData.batchNumber}`:''}`);
  })();
}
function triggerImport(){const input=document.getElementById('excelFile');input.value='';input.click();}
async function handleFile(file){
  if(!file)return;
  // ProdWise JSON backup — routed through history.js for import.
  if(/\.json$/i.test(file.name||'')){
    const ok = await tryImportProdwiseJson(file);
    if(!ok) showToast('This JSON file is not a ProdWise backup.', true);
    return;
  }
  if(typeof XLSX==='undefined'){showToast('Excel reader not available. Check your internet connection.',true);return;}
  if(file.size>MAX_EXCEL_WARN_BYTES){const mb=(file.size/(1024*1024)).toFixed(1);if(!confirm(`This file is ${mb} MB — larger than usual.\n\nLoading and cloud upload may take a few seconds.\n\nContinue?`))return;}
  // Auto-snapshot before the import replaces farmData.
  try { await historyAutoSnapshot('auto-import', 'Before Excel import: ' + (file.name||'file')); } catch(e) { console.warn('Snapshot before import failed', e); }
  try{
    const manualTargets={},shedRates={},shedSamples={},shedChickWeights={},shedPredictedPickups={},shedTargetPickups={};
    if(farmData&&Array.isArray(farmData.sheds)){
      farmData.sheds.forEach(s=>{
        const tc=s.targetCurve||{};
        if(tc[7]||tc[14]||tc[21]||tc[28])manualTargets[s.id]={...tc};
        if(s.mortalityRatePercent!=null&&Number.isFinite(Number(s.mortalityRatePercent)))shedRates[s.id]=Number(s.mortalityRatePercent);
        if(s.chickWeightKg!=null&&Number.isFinite(Number(s.chickWeightKg))&&s.chickWeightKg>0)shedChickWeights[s.id]=Number(s.chickWeightKg);
        if(Array.isArray(s.inYardSamples)&&s.inYardSamples.length>0)shedSamples[s.id]=s.inYardSamples.map(x=>({...x}));
        if(Array.isArray(s.predictedPickups)&&s.predictedPickups.length>0)shedPredictedPickups[s.id]=s.predictedPickups.map(x=>({...x}));
        if(s.targetPickups!=null&&Number.isFinite(Number(s.targetPickups)))shedTargetPickups[s.id]=Number(s.targetPickups);
      });
    }
    const buf=await file.arrayBuffer();
    const wb=XLSX.read(buf,{type:'array',cellDates:true});
    const result=parseShedsFromWorkbook(wb);
    const collisions=detectPickupCollisions(farmData,result.sheds);
    if(collisions.hasAny){pendingImport={file,result,manualTargets,shedRates,shedSamples,shedChickWeights,shedPredictedPickups,shedTargetPickups,collisions};openImportConflictModal();return;}
    pendingImport={file,result,manualTargets,shedRates,shedSamples,shedChickWeights,shedPredictedPickups,shedTargetPickups,collisions:{hasAny:false,byShed:{}}};
    finalizeImport('replace');
  }catch(err){console.error(err);showToast('Import failed: '+(err&&err.message?err.message:'Unknown error.'),true);}
}

/* ---------- Field editors ---------- */
function updateShedField(shedIdx,key,rawValue){
  if(!farmData)return;
  const shed=farmData.sheds[shedIdx];if(!shed)return;
  if(key==='placementDate'||key==='cleanoutDate'){
    // Clean-out defaults to placement + 52 days; a date the manager types is kept as typed
    const autoBefore=!shed.cleanoutDate||!!shed.cleanoutAuto;
    // with a final pickup booked, a new clean-out date moves that pickup (it used to jump back without a word)
    if(key==='cleanoutDate'&&rawValue&&finalPickupOf(shed)){const why=moveFinalPickup(shed,parseExcelDate(rawValue));if(why){showToast(why,true);scheduleRender(60);return why;}}
    shed[key]=rawValue?parseExcelDate(rawValue):null;
    const fp=finalPickupOf(shed);
    if(key==='placementDate'&&autoBefore&&!fp){
      if(shed.placementDate){shed.cleanoutDate=addDays(shed.placementDate,DEFAULT_CLEANOUT_DAYS);shed.cleanoutAuto=true;}
      else{shed.cleanoutDate=null;shed.cleanoutAuto=false;}
      reconcilePredictedPickups(shed);
    }
    if(key==='cleanoutDate'){
      shed.cleanoutAuto=false;
      if(!shed.cleanoutDate&&shed.placementDate&&!fp){shed.cleanoutDate=addDays(shed.placementDate,DEFAULT_CLEANOUT_DAYS);shed.cleanoutAuto=true;}
      if(fp){shed.cleanoutDate=dateOnly(fp.date);reflowShedPickups(shed);}reconcilePredictedPickups(shed);}
  }else if(key==='initialPopulation'){const n=Number(rawValue);shed.initialPopulation=Number.isFinite(n)&&n>=0?Math.floor(n):0;}
  else if(key==='mortality'){const n=Number(rawValue);shed.mortality=Number.isFinite(n)&&n>=0?Math.floor(n):0;shed.mortalityUpdatedAt=dateOnly(new Date());}
  else if(key==='feedAdjustPct'){const s=String(rawValue??'').trim();const n=Number(s);shed.feedAdjustPct=(s===''||!Number.isFinite(n)||n<=0)?null:Math.max(50,Math.min(150,Math.round(n)));shed.customFeedKg=null;}
  else if(key==='customFeedKg'){const s=String(rawValue??'').trim();if(s==='')shed.customFeedKg=null;else{const n=Number(s);shed.customFeedKg=(Number.isFinite(n)&&n>0)?n:null;}}
  else if(key==='mortalityRatePercent'){const n=Number(rawValue);if(Number.isFinite(n)&&n>=0)shed.mortalityRatePercent=Math.max(0,Math.min(MAX_MORT_RATE_PCT,n));}
  else if(key==='chickWeightGrams'){const n=Number(rawValue);if(Number.isFinite(n)&&n>0){const kg=n/1000;if(kg>=MIN_CHICK_WEIGHT_KG&&kg<=MAX_CHICK_WEIGHT_KG)shed.chickWeightKg=kg;}}
  saveState();schedulePush();scheduleRender(60);
}
// Dashboard Clean-out card: one date for every shed still open (sheds with a
// logged final pickup keep that pickup's date)
function setAllCleanoutDates(rawValue){
  if(!farmData||!rawValue)return 0;
  const d=parseExcelDate(rawValue);if(!d)return 0;
  let n=0;
  farmData.sheds.forEach(shed=>{if(!shed.placementDate||finalPickupOf(shed))return;shed.cleanoutDate=d;shed.cleanoutAuto=false;reconcilePredictedPickups(shed);n++;});
  if(n){saveState();schedulePush();render();showToast(`Clean-out set to ${fmtShortNoYear(d)} for ${n} shed${n>1?'s':''}.`);}
  return n;
}
function setBatchNumber(v){
  const s=String(v??'').trim();
  if(!s){if(predState.batchNumber)return;predState.batchNumber='';if(farmData)farmData.batchNumber='';savePredState();saveState();schedulePush();return;}
  if(predState.batchNumber)return;
  predState.batchNumber=s;if(farmData)farmData.batchNumber=s;
  savePredState();saveState();schedulePush();
}
function setShedView(group,view){if(view==='growth')view='overview';if(!['overview','planner','pickups','setup'].includes(view))return;shedViewByGroup[group]=view;inlineDeliveryState=null;saveShedViews();schedulePush();render();}
function setShedTargetPickups(shedId,value){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const n=Math.floor(Number(value));
  if(!Number.isFinite(n))shed.targetPickups=null;
  else shed.targetPickups=Math.max(MIN_PICKUPS_PER_SHED,Math.min(MAX_PICKUPS_PER_SHED,n));
  saveState();schedulePush();render();
}
function setPickupTotalWeight(shedId,pickupDateIso,value){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const pickup=(shed.pickups||[]).find(p=>iso(p.date)===pickupDateIso);if(!pickup)return;
  keepPickupEstimate(shed,pickup);
  const v=String(value).trim();
  if(v===''){pickup.totalWeightKg=null;pickup.totalWeightKgManual=false;pickup.weightEstimated=false;}
  else{const n=Number(v);if(!Number.isFinite(n)||n<=0)return;pickup.totalWeightKg=n;pickup.totalWeightKgManual=true;pickup.weightEstimated=false;if(pickup.totalWeightKgFromExcel==null)pickup.totalWeightKgFromExcel=n;}
  watchEstMoves();saveState();schedulePush();render();reportEstMoves();
}
function setPickupAvgWeight(shedId,pickupDateIso,value){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const pickup=(shed.pickups||[]).find(p=>iso(p.date)===pickupDateIso);if(!pickup)return;
  keepPickupEstimate(shed,pickup);
  const v=String(value).trim();
  if(v===''){pickup.totalWeightKg=null;pickup.totalWeightKgManual=false;pickup.weightEstimated=false;}
  else{const n=Number(v);if(!Number.isFinite(n)||n<=0)return;const birds=Number(pickup.birds)||0;if(birds<=0)return;const total=n*birds;pickup.totalWeightKg=total;pickup.totalWeightKgManual=true;pickup.weightEstimated=false;if(pickup.totalWeightKgFromExcel==null)pickup.totalWeightKgFromExcel=total;}
  watchEstMoves();saveState();schedulePush();render();reportEstMoves();
}
function revertPickupTotalWeight(shedId,pickupDateIso){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const pickup=(shed.pickups||[]).find(p=>iso(p.date)===pickupDateIso);if(!pickup)return;
  pickup.totalWeightKg=pickup.totalWeightKgFromExcel||null;pickup.totalWeightKgManual=false;pickup.weightEstimated=false;
  saveState();schedulePush();render();
  showToast('↺ Weight reverted to Excel value.');
}
function setTargetCurveValue(shedId,day,value){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  if(!shed.targetCurve)shed.targetCurve={7:null,14:null,21:null,28:null};
  const v=String(value).trim();
  if(v==='')shed.targetCurve[day]=null;
  else{const n=Number(v);shed.targetCurve[day]=(Number.isFinite(n)&&n>0)?n:null;}
  saveState();schedulePush();render();
}
function setPredBeta(v){let n=Number(v);if(!Number.isFinite(n))n=0.27;n=Math.max(0,Math.min(0.6,n));predState.beta=n;savePredState();schedulePush();}
function setTargetHarvestWeight(group,v){setFarmTargetKg(v);savePredState();schedulePush();render();}
// Shed-performance alert → that shed's Daily Performance (actual + forecast)
// on its group's Predictions page.
function openShedPerformance(shedId){
  const g=Math.ceil(shedId/2);
  const idx=shedsForGroup(g).findIndex(s=>s.id===shedId);
  activeTab='g'+g;shedViewByGroup[g]='growth';saveShedViews();predState.predGroup=g;
  if(feedCompareState.modalOpen)closeCompareModal();
  render();
  requestAnimationFrame(()=>{
    const el=document.getElementById('dailyPerf-'+shedId);if(!el)return;
    el.scrollIntoView({behavior:'smooth',block:'start'});
    el.classList.add('flash-target');setTimeout(()=>el.classList.remove('flash-target'),1600);
  });
}
// Feed alert → that group's Feed Balance Forecast on the Feed & Silo view.
function openFeedForecast(g){
  activeTab='g'+g;inlineDeliveryState=null;
  shedViewByGroup[g]='planner';saveShedViews();
  if(feedCompareState.modalOpen)closeCompareModal();
  render();
  requestAnimationFrame(()=>{
    const el=document.getElementById('feedForecast-'+g);if(!el)return;
    el.scrollIntoView({behavior:'smooth',block:'start'});
    el.classList.add('flash-target');setTimeout(()=>el.classList.remove('flash-target'),1600);
  });
}
function setPredGroup(g){predState.predGroup=g;predState.predView='shed1';groupDockOpen=false;savePredState();render();}
function setPredView(v){if(!['shed1','shed2','both'].includes(v))return;predState.predView=v;savePredState();render();}
function setPredDailyPreset(start,end){dailyRangeState={mode:'today',start,end};render();}
function setPredDailyCycle(start,end){
  let s=Number(start),e=Number(end);
  if(!Number.isFinite(s))s=1;if(!Number.isFinite(e))e=21;
  s=Math.max(0,Math.min(200,Math.floor(s)));e=Math.max(0,Math.min(200,Math.floor(e)));
  if(e<s)e=s;
  dailyRangeState={mode:'cycle',start:s,end:e};render();
}
function setFarmFeedOverride(rawVal){const s=String(rawVal??'').trim();if(s==='')predState.farmFeedOverride=null;else{const n=feedOut(s);predState.farmFeedOverride=(Number.isFinite(n)&&n>0)?n:null;}savePredState();schedulePush();}
function setFarmLeftover(rawVal){predState.farmLeftoverFromPairs=false;const s=String(rawVal??'').trim();if(s==='')predState.farmLeftoverKg=null;else{const n=feedOut(s);predState.farmLeftoverKg=(Number.isFinite(n)&&n>0)?n:null;}savePredState();schedulePush();}
function setBiasFactor(value){if(!farmData)return;const n=Number(value);if(!Number.isFinite(n)||n<=0)return;const v=Math.max(MIN_BIAS_FACTOR,Math.min(MAX_BIAS_FACTOR,n));farmData.biasFactor=v;saveState();schedulePush();}
function setShedMortRate(shedId,value){if(!farmData)return;const shed=farmData.sheds[shedId-1];if(!shed)return;const n=Number(value);if(!Number.isFinite(n)||n<0)return;shed.mortalityRatePercent=Math.max(0,Math.min(MAX_MORT_RATE_PCT,n));saveState();schedulePush();scheduleRender(30);}
function liveUpdateShedMortality(shedIdx,rawValue){
  if(!farmData)return;
  const shed=farmData.sheds[shedIdx];if(!shed)return;
  const n=Number(rawValue);
  shed.mortality=(Number.isFinite(n)&&n>=0)?Math.floor(n):0;
  shed.mortalityUpdatedAt=dateOnly(new Date());
  saveState();schedulePush();
  if(activeTab==='predictions')updateFarmKpiValues();
}
function toggleAdjCollapse(){
  if(!adjModalOpen){const gm=/^g([1-4])$/.exec(activeTab);if(gm)predState.predGroup=Number(gm[1]);adjModalOpen=true;adjDraft=null;adjDraftBase='';render();return;}
  closeAdjModal(false);
}
// Close the adjustments modal (asks before discarding unapplied changes)
function closeAdjModal(skipConfirm){
  if(!skipConfirm&&adjIsDirty()&&!confirm('Discard your unapplied changes?'))return;
  const finish=()=>{adjModalOpen=false;adjDraft=null;adjDraftBase='';render();};
  const m=document.querySelector('#adjModalRoot .adj-modal');
  if(!m||m.classList.contains('closing')||window.matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return;}
  m.classList.add('closing');setTimeout(finish,150);
}
function setDensityGlobal(field,value){
  const dg=predState.densityGlobal||{...DEFAULT_DENSITY_GLOBAL};
  const n=Number(value);if(!Number.isFinite(n))return;
  if(field==='maxDensity')dg.maxDensity=Math.max(28,Math.min(45,n));
  else if(field==='triggerDensity')dg.triggerDensity=Math.max(20,Math.min(45,n));
  else if(field==='targetDensity')dg.targetDensity=Math.max(15,Math.min(35,n));
  else if(field==='targetPickups')dg.targetPickups=Math.max(MIN_PICKUPS_PER_SHED,Math.min(MAX_PICKUPS_PER_SHED,Math.floor(n)));
  predState.densityGlobal=dg;savePredState();schedulePush();
}
function setShedDensityOverride(shedId,field,value){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  if(!shed.densitySettings)shed.densitySettings={useGlobal:true,maxDensity:null,triggerDensity:null,targetDensity:null};
  if(field==='useGlobal')shed.densitySettings.useGlobal=!!value;
  else{const n=Number(value);if(Number.isFinite(n))shed.densitySettings[field]=n;}
  saveState();schedulePush();render();
}

/* ---------- Loads modal ---------- */
function openLoadsModal(){
  closeSettingsDrawer();loadsModalState.open=true;
  const m=document.getElementById('loadsModal');
  if(m){m.classList.add('open');m.setAttribute('aria-hidden','false');}
  const lb=document.getElementById('loadsBody');if(lb)lb.scrollTop=0;
  renderLoadsModalBody();
}
function closeLoadsModal(){
  loadsModalState.open=false;
  const m=document.getElementById('loadsModal');
  if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}
}
function refreshLoadsViews(){if(loadsModalState.open)renderLoadsModalBody();}
function setLoadsFilter(f){loadsModalState.filter=f;renderLoadsModalBody();}
// One view only (the one-line view was removed)
function setLoadsView(){renderLoadsModalBody();}
function loadLoadsView(){loadsModalState.view='table';}
function updateLoadsDot(){
  const dot=document.getElementById('loadsDot');if(!dot)return;
  const summary=farmLoadsSummary();
  if(summary.needsActual>0){dot.textContent=String(summary.needsActual);dot.classList.add('show');}
  else{dot.textContent='';dot.classList.remove('show');}
  const btn=document.getElementById('loadsBtn');
  if(btn)btn.title=summary.needsActual>0?`Feed loads — ${summary.needsActual} need an actual`:'Feed loads';
}
// Loads to order for the batch, per feed type: whole 60 t loads to reach the
// integrator quota (starter/grower/finisher) and what the birds need to
// clean-out (withdrawal). Just the count — the manager picks the pairs.
const FEED_PLAN_LABEL={starter:'Starter',grower:'Grower',finisher:'Finisher',withdrawal:'Withdrawal'};
function feedPlanHtml(){
  let p=null;try{p=feedPlan();}catch(e){console.warn('Feed plan failed',e);}
  if(!p)return '';
  const n=v=>{const r=Math.round(v*10)/10;return Number.isInteger(r)?String(r):r.toFixed(1);};
  let totOrd=0,totLeft=0;
  const tiles=FEED_PLAN_TYPES.map(t=>{
    // count trucks (planned 60 t each), not docket kg — dockets run a bit over 60 t
    const ordered=farmLoads.filter(l=>l.feedType===t).reduce((s2,l)=>s2+(Number(l.plannedKg)||0),0)/TRUCK_KG;
    const left=p.left[t];   // whole loads, with the small-shortfall allowance (data.js feedPlan)
    totOrd+=ordered;totLeft+=left;
    return `<div class="fp-tile ${left>0?'due':'ok'}"><span class="fp-t">${FEED_PLAN_LABEL[t]}</span><span class="fp-n">${n(ordered+left)}</span><span class="fp-s">${n(ordered)} ordered</span><span class="fp-l"${t!=='withdrawal'&&left===0&&p.farm[t].still>0?` title="${Math.round(p.farm[t].still/100)/10} t under the quota: not worth a load, withdrawal makes it up"`:''}>${left>0?`${left} to order`:'✓ done'}</span></div>`;}).join('');
  return `<div class="feed-plan">
    <div class="fp-head"><span class="fp-title">Loads for this batch</span><span class="fp-tot">${n(totOrd+totLeft)} loads · ${n(totOrd)} ordered · <b>${totLeft} to order</b></span></div>
    <div class="fp-tiles">${tiles}</div>
    <p class="fp-note">60 t loads to clean-out${p.carry>0?' · withdrawal includes carry-over':''}</p>
  </div>`;
}
// The load to watch: today's not-received load, else the oldest overdue one, else the next one coming
function currentLoad(){
  const today=dateOnly(new Date()).getTime();
  const open=farmLoads.filter(l=>!loadReceived(l)).sort((a,b)=>dateOnly(a.date)-dateOnly(b.date)||String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
  const t=open.find(l=>dateOnly(l.date).getTime()===today);if(t)return {load:t,when:'today'};
  const late=open.filter(l=>dateOnly(l.date).getTime()<today);if(late.length)return {load:late[0],when:'overdue'};
  const next=open.find(l=>dateOnly(l.date).getTime()>today);if(next)return {load:next,when:'next'};
  return null;
}
function loadsTotals(){
  const rec=farmLoads.filter(loadReceived),up=farmLoads.filter(l=>!loadReceived(l));
  const recKg=rec.reduce((s,l)=>s+(l.actualKg!=null?Number(l.actualKg)||0:Number(l.plannedKg)||0),0);
  const recEst=rec.filter(l=>l.actualKg==null).length;
  const upKg=up.reduce((s,l)=>s+(Number(l.plannedKg)||0),0);
  const today=dateOnly(new Date());
  const needsDocket=farmLoads.filter(l=>!l.migrated&&!loadReceived(l)&&dateOnly(l.date)<=today).length;
  return {rec,up,recKg,recEst,upKg,needsDocket};
}
const LOAD_LOCK_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const LOAD_CHECK_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function loadPairsText(l){return [1,2,3,4].filter(g=>Number(l.splitKg[g])>0).map(pairShort).join(', ');}
function currentLoadHtml(nums){
  const c=currentLoad();
  if(!c)return `<div class="lc-card lc-none"><div class="lc-top"><span class="lc-lbl">Current load</span></div><b class="lc-date">All loads received</b><div class="lc-sub">Add the next load when it's ordered.</div></div>`;
  const l=c.load,n=nums.get(l.id)||0;
  const badge=c.when==='today'?'<span class="lc-badge today">Today</span>':c.when==='overdue'?'<span class="lc-badge late">Overdue</span>':`<span class="lc-badge next">Next · ${dayDiffLabel(l.date)}</span>`;
  const chips=[1,2,3,4].filter(g=>Number(l.splitKg[g])>0).map(g=>{const sl=loadSilosFor(l,g);return `<span class="lc-chip">Sheds ${pairShort(g)} · ${fmtFeedNum(Number(l.splitKg[g]),1)}${sl.length?` → Silo ${sl.map(x=>siloNumber(g,x)).join('+')}`:''}</span>`;}).join('');
  const ok=loadComplete(l);
  const status=ok
    ?`<div class="lc-status ok">${LOAD_CHECK_SVG}<span>Docket ${escapeHtml(l.docket)} · ${fmtFeed(l.actualKg)} — ready to tick received</span><button type="button" class="lc-rcv" data-load-received="${escapeAttr(l.id)}">Mark received</button></div>`
    :`<div class="lc-status">${LOAD_LOCK_SVG}<span>${!String(l.docket||'').trim()&&l.actualKg==null?'Needs the docket no. and actual delivery':!String(l.docket||'').trim()?'Needs the docket no.':'Needs the actual delivery'} before it can be ticked received</span><button type="button" class="lc-edit" data-load-edit="${escapeAttr(l.id)}">Enter docket</button></div>`;
  return `<div class="lc-card ${c.when}"><div class="lc-top"><span class="lc-lbl">Current load · #${n}</span>${badge}</div>
    <div class="lc-main"><b class="lc-date">${fmtShort(l.date)}</b>${feedTypeTagHtml(l.feedType)}<span class="lc-kg">${fmtFeed(l.plannedKg)}</span></div>
    <div class="lc-chips">${chips}</div>${status}</div>`;
}
function dayDiffLabel(d){const n=Math.round((dateOnly(d)-dateOnly(new Date()))/86400000);return n===1?'tomorrow':`in ${n} days`;}
function renderLoadsModalBody(){
  const body=document.getElementById('loadsBody');if(!body)return;
  const prevScroll=body.scrollTop;
  const summary=farmLoadsSummary();
  const tot=loadsTotals();
  const today=dateOnly(new Date());
  const all=farmLoads.slice().sort((a,b)=>{const t=dateOnly(a.date)-dateOnly(b.date);if(t!==0)return t;return String(a.createdAt||'').localeCompare(String(b.createdAt||''));});
  const loadNumberMap=new Map();
  all.forEach((l,i)=>loadNumberMap.set(l.id,i+1));
  let filter=loadsModalState.filter||'all';
  if(!['all','upcoming','needs','received'].includes(filter))filter='all';
  let filtered=all;
  if(filter==='upcoming')filtered=all.filter(l=>!loadReceived(l));
  else if(filter==='needs')filtered=all.filter(l=>!l.migrated&&!loadReceived(l)&&dateOnly(l.date)<=today);
  else if(filter==='received')filtered=all.filter(loadReceived);
  // Received loads first, then the rest — each by date
  filtered=filtered.slice().sort((a,b)=>(loadReceived(b)?1:0)-(loadReceived(a)?1:0)||(dateOnly(a.date)-dateOnly(b.date))||String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
  const dateCounts={};
  all.forEach(l=>{const k=iso(l.date);dateCounts[k]=(dateCounts[k]||0)+1;});
  const cur=currentLoad();const curId=cur?cur.load.id:null;
  const nextUp=tot.up.filter(l=>dateOnly(l.date)>today).sort((a,b)=>dateOnly(a.date)-dateOnly(b.date))[0];

  const coTotal=carryoverTotalKg();
  const sumHtml=`<div class="loads-head-actions">
      <button class="btn-load-sum" id="loadsSumBtn" type="button" title="Received and upcoming loads with totals, ready to copy">Generate summary</button>
      <button class="btn-load-add" id="loadsAddBtn" type="button">＋ Add load</button>
    </div>
    <div class="loads-top">
      ${currentLoadHtml(loadNumberMap)}
      <div class="lt-tile"><div class="lbl">Received</div><div class="val ok">${tot.rec.length} load${tot.rec.length===1?'':'s'}</div><div class="sub">${fmtFeed(tot.recKg+coTotal)}${coTotal>0?` incl. ${fmtFeed(coTotal)} carried over`:tot.recEst?` · ${tot.recEst} without a docket weight`:' on dockets'}</div></div>
      <div class="lt-tile"><div class="lbl">Upcoming</div><div class="val">${tot.up.length} load${tot.up.length===1?'':'s'}</div><div class="sub">${fmtFeed(tot.upKg)} planned${nextUp?` · next ${fmtShortNoYear(nextUp.date)}`:''}</div></div>
      <div class="lt-tile"><label class="lbl" for="loadsCarryInput">Carried over</label><div class="lc-in"><input id="loadsCarryInput" type="number" min="0" step="${feedStep(true)}" class="lc-input" data-carryover-total="1" value="${coTotal?feedIn(coTotal):''}" placeholder="0" aria-label="Feed carried over from last batch, ${feedUnitWord()}" /> ${feedUnit()}</div><div class="sub">${typeof carryNoteHtml==='function'?carryNoteHtml():'from last batch · withdrawal'}</div></div>
    </div>${typeof leftoverStripHtml==='function'?leftoverStripHtml():''}`;
  const planHtml=feedPlanHtml();
  const chipsHtml=`<div class="loads-filter-chips">
    <button type="button" class="loads-chip ${filter==='all'?'active':''}" data-loads-filter="all">All <span class="count">${summary.total}</span></button>
    <button type="button" class="loads-chip ${filter==='upcoming'?'active':''}" data-loads-filter="upcoming">Upcoming <span class="count">${tot.up.length}</span></button>
    <button type="button" class="loads-chip ${filter==='needs'?'active':''}" data-loads-filter="needs" title="Due or past, not received yet — enter the docket no. and actual">Needs docket <span class="count">${tot.needsDocket}</span></button>
    <button type="button" class="loads-chip ${filter==='received'?'active':''}" data-loads-filter="received">Received <span class="count">${tot.rec.length}</span></button>
    <span class="loads-bulk">${bulkToolbar('loads',filtered.map(l=>String(l.id)),'loads')}</span>
  </div>`;
  const wire=()=>{
    const ab1=document.getElementById('loadsAddBtn');if(ab1)ab1.addEventListener('click',()=>openLoadModal(null,null));
    const sb=document.getElementById('loadsSumBtn');if(sb)sb.addEventListener('click',openLoadsSummary);
    body.querySelectorAll('[data-loads-filter]').forEach(b=>b.addEventListener('click',()=>setLoadsFilter(b.dataset.loadsFilter)));
    body.querySelectorAll('[data-load-edit]').forEach(b=>b.addEventListener('click',()=>openLoadModal(b.dataset.loadEdit,null)));
    body.querySelectorAll('[data-load-received]').forEach(b=>b.addEventListener('click',()=>toggleLoadReceived(b.dataset.loadReceived)));
  };

  if(filtered.length===0){
    let emptyIcon='🚛',emptyTitle='No feed loads planned yet',emptySub='Add your first load to start planning deliveries. One load = one truckload = one docket.';
    if(filter==='needs'&&summary.total>0){emptyIcon='✅';emptyTitle='Nothing needs a docket right now';emptySub='Every load that is due has been received.';}
    else if(filter==='upcoming'){emptyIcon='📅';emptyTitle='No upcoming loads';emptySub='Every load has been received.';}
    else if(filter==='received'){emptyIcon='📜';emptyTitle='No loads received yet';emptySub='Tick a load once its docket no. and actual are in.';}
    const emptyHtml=`<div class="loads-empty"><div class="emoji">${emptyIcon}</div><div class="title">${emptyTitle}</div><div class="sub">${emptySub}</div>${filter==='all'?'<button class="btn-load-add" type="button" id="loadsEmptyAddBtn">＋ Add first load</button>':''}</div>`;
    body.innerHTML=sumHtml+planHtml+chipsHtml+emptyHtml;
    wire();
    const ab2=document.getElementById('loadsEmptyAddBtn');if(ab2)ab2.addEventListener('click',()=>openLoadModal(null,null));
    requestAnimationFrame(()=>{body.scrollTop=prevScroll;});
    return;
  }

  const rowBase=l=>{
    const isWeekendRow=isWeekend(l.date);
    const isPast=dateOnly(l.date)<today;
    const dc=dateCounts[iso(l.date)]||0;
    const badge=dc>1?`<span class="loads-count-badge">${dc} loads</span>`:'';
    const loadNum=loadNumberMap.get(l.id)||0;
    const rcv=loadReceived(l);
    const due=!l.migrated&&!rcv&&dateOnly(l.date)<=today;
    const isCur=l.id===curId;
    const rowCls=[isWeekendRow?'is-weekend':'',isPast?'is-past':'',due&&!isCur?'load-needs-actual':'',(!isPast&&!isWeekendRow&&!rcv)?'load-upcoming':'',rcv?'is-received':'',isCur?'is-current':''].filter(Boolean).join(' ');
    const why=[];
    if(isCur)why.push('Current load — highlighted at the top');
    if(rcv)why.push('Green: received');
    else if(due&&!isCur)why.push('Red: due and not received — enter the docket no. and actual, then tick it');
    else if(!isWeekendRow)why.push('Orange: upcoming load, not delivered yet');
    if(isWeekendRow)why.push(`Tinted, orange bar: weekend delivery (${l.date.toLocaleDateString(undefined,{weekday:'long'})})`);
    if(dc>1)why.push(`${dc} loads on this date`);
    return {badge,loadNum,rowCls,tip:escapeAttr(why.join(' · ')),rcv,isCur,due};
  };
  const rcvCell=(l,r)=>{
    const ok=loadComplete(l);const lock=!r.rcv&&!ok;
    const title=r.rcv?'Received — tap to undo':lock?'Add the docket no. and actual delivery first':'Tap to mark received';
    return `<td class="load-rcv-cell"><button type="button" class="load-rcv ${r.rcv?'on':''}${lock?' locked':''}" data-load-received="${escapeAttr(l.id)}" aria-pressed="${r.rcv}" title="${title}" aria-label="Load #${r.loadNum}: ${title}">${lock?LOAD_LOCK_SVG:LOAD_CHECK_SVG}</button></td>`;
  };
  const rows=filtered.map(l=>{
    const r=rowBase(l);
    const splitCell=g=>{const v=Number(l.splitKg[g])||0;if(v<=0)return `<td class="split-cell zero">—</td>`;const sl=loadSilosFor(l,g);return `<td class="split-cell on">${fmtFeedNum(v,1)}${sl.length?`<span class="split-silo">S${sl.map(n=>siloNumber(g,n)).join('+S')}</span>`:''}</td>`;};
    const actualStr=(l.actualKg!=null&&Number.isFinite(Number(l.actualKg)))?feedIn(l.actualKg):'';
    const needCls=r.due?'needs':'';
    return `<tr class="${r.rowCls}" data-load-row="${escapeAttr(l.id)}" title="${r.tip}">
      ${rcvCell(l,r)}
      <td class="loads-date">${bulkCheckbox('loads',l.id,'load #'+r.loadNum)}<span class="load-num-badge" data-load-why="${r.tip}" role="button" tabindex="0" aria-label="Load #${r.loadNum}: ${r.tip}">#${r.loadNum}</span>${fmtShort(l.date)}${r.isCur?'<span class="lc-row-tag">Current</span>':''}${r.badge}</td>
      <td>${feedTypeTagHtml(l.feedType)}</td>
      <td class="num loads-planned">${fmtFeed(l.plannedKg)}</td>
      ${splitCell(1)}${splitCell(2)}${splitCell(3)}${splitCell(4)}
      <td class="loads-docket-cell"><input type="text" class="loads-docket-input ${l.docket?'filled':''} ${!l.docket?needCls:''}" maxlength="30" data-load-docket="${escapeAttr(l.id)}" value="${escapeAttr(l.docket||'')}" placeholder="Docket no." aria-label="Docket number for load #${r.loadNum}" /></td>
      <td class="loads-actual-cell"><span class="loads-actual-wrap"><input type="number" class="loads-actual-input ${l.actualKg!=null?'filled':''} ${l.actualKg==null?needCls:''}" step="${feedStep()}" min="0" data-load-actual="${escapeAttr(l.id)}" placeholder="${fmtFeedNum(l.plannedKg)} est" value="${actualStr}" title="${feedUnit()==='t'?'Tonnes (e.g. 60.12). Kilograms like 60120 are converted automatically.':'Kilograms (e.g. 60120). Tonnes like 60.12 are converted automatically.'}" /><span class="loads-actual-unit">${feedUnit()}</span></span></td>
      <td><div class="loads-actions"><button type="button" class="edit" data-load-edit="${escapeAttr(l.id)}" title="Edit load">✎</button><button type="button" class="del" data-load-delete="${escapeAttr(l.id)}" title="Delete load">✕</button></div></td>
    </tr>`;
  }).join('');
  const bodyHtml=`<div class="loads-table-wrap"><table class="loads-table">
    <thead><tr>
      <th class="load-rcv-cell" title="Received — needs the docket no. and actual first">Rcvd</th>
      <th>Date</th><th>Type</th><th class="num">Planned</th>
      ${[1,2,3,4].map(g=>`<th class="split-cell" style="text-align:center;" title="${pairLabel(g)}">${pairShort(g)}</th>`).join('')}
      <th>Docket no.</th>
      <th>Actual delivery</th>
      <th style="width:80px;text-align:right;">Actions</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  <div class="loads-hint">💡 Enter the <strong>docket no.</strong> and the docket weight in <strong>${feedUnitWord()}</strong>, then tick <strong>Rcvd</strong>. The tick stays locked until both are in. Change the unit in Settings → Units. <strong>Actual is record-only</strong> and does not affect the balance forecast.</div>`;

  body.innerHTML=sumHtml+planHtml+chipsHtml+bodyHtml;
  wire();
  body.querySelectorAll('[data-load-delete]').forEach(b=>b.addEventListener('click',()=>confirmDeleteLoad(b.dataset.loadDelete)));
  body.querySelectorAll('[data-load-why]').forEach(b=>{const go=e=>{if(e.type==='keydown'&&e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();showToast(b.dataset.loadWhy);};b.addEventListener('click',go);b.addEventListener('keydown',go);});
  body.querySelectorAll('[data-load-actual]').forEach(inp=>{
    inp.addEventListener('blur',()=>handleLoadActualBlur(inp));
    inp.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();inp.blur();}
      if(e.key==='Escape'){e.preventDefault();const load=farmLoads.find(l=>l.id===inp.dataset.loadActual);if(load)inp.value=(load.actualKg!=null)?feedIn(load.actualKg):'';inp.classList.remove('invalid');inp.blur();}
    });
  });
  body.querySelectorAll('[data-load-docket]').forEach(inp=>{
    inp.addEventListener('blur',()=>handleLoadDocketBlur(inp));
    inp.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();inp.blur();}
      if(e.key==='Escape'){e.preventDefault();const load=farmLoads.find(l=>l.id===inp.dataset.loadDocket);if(load)inp.value=load.docket||'';inp.blur();}
    });
  });
  requestAnimationFrame(()=>{body.scrollTop=prevScroll;});
}
// Point at the empty docket / actual boxes of one load
function flagLoadInputs(id){
  const body=document.getElementById('loadsBody');if(!body)return;
  const load=farmLoads.find(l=>l.id===id);if(!load)return;
  const sel=v=>body.querySelector(`[data-load-${v}="${CSS.escape(id)}"]`);
  const d=sel('docket'),a=sel('actual');
  const miss=[];if(d&&!String(load.docket||'').trim())miss.push(d);if(a&&load.actualKg==null)miss.push(a);
  miss.forEach(x=>{x.classList.add('flag');setTimeout(()=>x.classList.remove('flag'),1600);});
  if(miss[0]){miss[0].scrollIntoView({block:'center',behavior:'smooth'});setTimeout(()=>miss[0].focus(),250);}
}
function confirmExact60(load){
  return confirm(`Is the docket exactly ${fmtFeed(EXACT_LOAD_KG)}?\n\nDockets are usually a little over or under 60 t, and ${fmtFeed(EXACT_LOAD_KG)} is the planned amount.${load&&load.docket?`\nCheck the weight on docket ${load.docket}.`:''}\n\nOK = yes, it's exactly 60 t.  Cancel = let me fix it.`);
}
// Un-ticked to fix a docket and ticked again within 30 minutes: the same truck, so its first Received time and the
// reading's own answer come back (2026-12-22, see readingMustHoldDayLoad)
const RETICK_MS=30*60000,UNTICK_KEY='prodwise_unticked_v1';
const untickedLoads=(()=>{try{const v=JSON.parse(localStorage.getItem(UNTICK_KEY)||'null');return v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([,x])=>x&&Array.isArray(x.answers)&&Date.now()-x.at<RETICK_MS)):{};}catch(e){return {};}})();
function saveUnticked(){try{localStorage.setItem(UNTICK_KEY,JSON.stringify(untickedLoads));}catch(e){}}   // kept if the app is closed in between
function toggleLoadReceived(id){
  const load=farmLoads.find(l=>l.id===id);if(!load)return;
  const on=!loadReceived(load);
  if(on&&!loadComplete(load)){
    const need=[!String(load.docket||'').trim()?'docket no.':'',load.actualKg==null?'actual delivery':''].filter(Boolean).join(' and the ');
    showToast(`Add the ${need} first.`,true);
    if(loadsModalState.filter==='received')setLoadsFilter('all');
    flagLoadInputs(id);
    return;
  }
  if(on&&loadLooksPlanned(load.actualKg)&&!confirmExact60(load)){flagLoadInputs(id);const a=document.querySelector(`[data-load-actual="${CSS.escape(id)}"]`);if(a){a.focus();a.select&&a.select();}return;}
  const back=on&&untickedLoads[id]&&Date.now()-untickedLoads[id].at<RETICK_MS?untickedLoads[id]:null;
  if(on)delete untickedLoads[id];else untickedLoads[id]={at:Date.now(),receivedAt:load.receivedAt,answers:[]};
  load.received=on;if(on)load.receivedAt=back&&back.receivedAt||new Date().toISOString();else delete load.receivedAt;
  if(back&&back.answers.length){
    back.answers.forEach(a=>{const r=(siloData[a.g]&&siloData[a.g].readings||[]).find(x=>x.date===a.date);if(!r||r.deliveryIn!==false)return;if(typeof a.was==='boolean')r.deliveryIn=a.was;else delete r.deliveryIn;});
    saveSiloData();if(typeof scheduleRender==='function')scheduleRender(60);
  }
  // A load due today marked NOT received: today's morning reading can't have it in yet.
  // Ticking it Received leaves the reading alone: the truck usually comes after the reading, and
  // the reading's own answer says whether it was in when the rings were read (2026-11-30).
  if(!load.received&&dateOnly(load.date).getTime()===dateOnly(new Date()).getTime()){
    let touched=false;
    [1,2,3,4].forEach(g=>{if(!(Number(load.splitKg&&load.splitKg[g])>0))return;const r=(siloData[g]&&siloData[g].readings||[]).find(x=>x.date===iso(load.date));if(r&&readingIsMorning(r)){untickedLoads[id].answers.push({g,date:r.date,was:r.deliveryIn});r.deliveryIn=false;touched=true;}});
    if(touched){saveSiloData();if(typeof scheduleRender==='function')scheduleRender(60);}
  }
  saveUnticked();saveFarmLoads();schedulePush();
  renderLoadsModalBody();updateLoadsDot();
  showToast(load.received?`Load on ${fmtShort(load.date)} marked received.`:`Load on ${fmtShort(load.date)} marked not received. To fix a docket or weight, just type over it: no need to un-tick.`);
}
function handleLoadDocketBlur(inp){
  const load=farmLoads.find(l=>l.id===inp.dataset.loadDocket);if(!load)return;
  const v=String(inp.value||'').trim().slice(0,30);
  if(v===(load.docket||''))return;
  load.docket=v;
  saveFarmLoads();schedulePush();
  renderLoadsModalBody();
}
function handleLoadActualBlur(inp){
  const id=inp.dataset.loadActual;
  const load=farmLoads.find(l=>l.id===id);if(!load)return;
  const raw=inp.value.trim();
  const currentVal=(load.actualKg!=null)?feedIn(load.actualKg):'';
  if(raw===currentVal)return;
  if(raw===''){
    if(typeof load.received!=='boolean')load.received=loadReceived(load);
    load.actualKg=null;
    saveFarmLoads();schedulePush();updateLoadsDot();renderLoadsModalBody();
    return;
  }
  const n=Number(raw);
  if(!Number.isFinite(n)||n<=0){
    showToast('Enter a positive number for the actual.',true);
    inp.classList.add('invalid');
    setTimeout(()=>{inp.classList.remove('invalid');inp.value=currentVal;},900);
    return;
  }
  const kg=docketToKg(n);
  if(loadLooksPlanned(kg)&&!confirmExact60(load)){inp.value=currentVal;setTimeout(()=>{inp.focus();},0);return;}
  // Entering the weight no longer ticks the load by itself: pin what it is now, the tick does the rest
  if(typeof load.received!=='boolean')load.received=loadReceived(load);
  load.actualKg=kg;
  if(feedUnit()==='t'&&n>MAX_LOAD_T)showToast(`Read ${n.toLocaleString()} as kg → ${fmtFeed(load.actualKg)}.`);
  else if(feedUnit()==='kg'&&n<=MAX_LOAD_T)showToast(`Read ${n.toLocaleString()} as tonnes → ${fmtFeed(load.actualKg)}.`);
  saveFarmLoads();schedulePush();updateLoadsDot();renderLoadsModalBody();
}
function updateLoadsSummaryInline(){renderLoadsModalBody();}
/* ---------- Generate summary: received and upcoming loads with totals ---------- */
function loadsSummaryData(){
  const byDate=(a,b)=>dateOnly(a.date)-dateOnly(b.date)||String(a.createdAt||'').localeCompare(String(b.createdAt||''));
  const t=loadsTotals();
  return {rec:t.rec.slice().sort(byDate),up:t.up.slice().sort(byDate),recKg:t.recKg,upKg:t.upKg,co:carryoverTotalKg()};
}
function loadsSummaryText(){
  const d=loadsSummaryData();const batch=(farmData&&farmData.batchNumber)?`Batch ${farmData.batchNumber} · `:'';
  const ln=[`Feed loads — ${batch}${fmtShort(new Date())}`,'',`RECEIVED (${d.rec.length}${d.co>0?' + carried over':''})`];
  if(d.co>0)ln.push(`Carried over from last batch · ${fmtFeed(d.co)}`);
  d.rec.forEach(l=>ln.push(`${fmtShortNoYear(l.date)} · ${feedTypeLabel(l.feedType)} · ${l.docket?'docket '+l.docket:'no docket'} · ${l.actualKg!=null?fmtFeed(l.actualKg):fmtFeed(l.plannedKg)+' est'}`));
  ln.push(`Total received${d.co>0?' (incl. carried over)':''}: ${fmtFeed(d.recKg+d.co)}`,'',`UPCOMING (${d.up.length})`);
  d.up.forEach(l=>ln.push(`${fmtShortNoYear(l.date)} · ${feedTypeLabel(l.feedType)} · Sheds ${loadPairsText(l)||'—'} · ${fmtFeed(l.plannedKg)}`));
  ln.push(`Total upcoming: ${fmtFeed(d.upKg)}`);
  return ln.join('\n');
}
function openLoadsSummary(){
  const m=document.getElementById('loadsSumModal');const body=document.getElementById('loadsSumBody');if(!m||!body)return;
  const d=loadsSummaryData();const today=dateOnly(new Date());
  const recRows=d.rec.map(l=>`<tr><td>${fmtShortNoYear(l.date)}</td><td>${feedTypeTagHtml(l.feedType)}</td><td class="ls-dk">${l.docket?escapeHtml(l.docket):'<span class="ls-muted">no docket</span>'}</td><td class="num">${l.actualKg!=null?fmtFeed(l.actualKg):`<span class="ls-muted">${fmtFeed(l.plannedKg)} est</span>`}</td></tr>`).join('');
  const upRows=d.up.map(l=>{const late=dateOnly(l.date)<today;return `<tr${late?' class="ls-late"':''}><td>${fmtShortNoYear(l.date)}${late?' <span class="ls-tag">overdue</span>':dateOnly(l.date).getTime()===today.getTime()?' <span class="ls-tag today">today</span>':''}</td><td>${feedTypeTagHtml(l.feedType)}</td><td>${loadPairsText(l)||'—'}</td><td class="num">${fmtFeed(l.plannedKg)}</td></tr>`;}).join('');
  const batch=(farmData&&farmData.batchNumber)?`Batch ${escapeHtml(String(farmData.batchNumber))} · `:'';
  body.innerHTML=`<div class="ls-sub">${batch}as of ${fmtShort(new Date())}</div>
    <section class="ls-sec rec"><div class="ls-h"><span class="ls-dot"></span><b>Received</b><span class="ls-n">${d.rec.length} load${d.rec.length===1?'':'s'}${d.co>0?' + carried over':''}</span></div>
      ${d.rec.length||d.co>0?`<table class="ls-table"><thead><tr><th>Date</th><th>Type</th><th>Docket</th><th class="num">Actual</th></tr></thead><tbody>${d.co>0?`<tr class="ls-co"><td colspan="3">Carried over from last batch <span class="ls-muted">· withdrawal</span></td><td class="num">${fmtFeed(d.co)}</td></tr>`:''}${recRows}</tbody></table>`:'<div class="ls-empty">No loads received yet.</div>'}
      <div class="ls-total"><span>Total received${d.co>0?' (incl. carried over)':''}</span><b>${fmtFeed(d.recKg+d.co)}</b></div></section>
    <section class="ls-sec up"><div class="ls-h"><span class="ls-dot"></span><b>Upcoming</b><span class="ls-n">${d.up.length} load${d.up.length===1?'':'s'}</span></div>
      ${d.up.length?`<table class="ls-table"><thead><tr><th>Date</th><th>Type</th><th>Sheds</th><th class="num">Planned</th></tr></thead><tbody>${upRows}</tbody></table>`:'<div class="ls-empty">Nothing else planned.</div>'}
      <div class="ls-total"><span>Total upcoming</span><b>${fmtFeed(d.upKg)}</b></div></section>
    <div class="ls-actions"><button type="button" class="ls-copy" id="loadsSumCopy">Copy summary</button><button type="button" class="ls-close" id="loadsSumDone">Close</button></div>`;
  document.getElementById('loadsSumCopy').addEventListener('click',()=>{
    const txt=loadsSummaryText();
    const done=()=>showToast('Summary copied — paste it into a message.');
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done).catch(()=>fallbackCopy(txt,done));else fallbackCopy(txt,done);
  });
  document.getElementById('loadsSumDone').addEventListener('click',closeLoadsSummary);
  m.classList.add('open');m.setAttribute('aria-hidden','false');
}
function fallbackCopy(txt,done){const ta=document.createElement('textarea');ta.value=txt;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();try{document.execCommand('copy');done();}catch(e){showToast('Could not copy — select the text and copy it.',true);}ta.remove();}
function closeLoadsSummary(){const m=document.getElementById('loadsSumModal');if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}}
function confirmDeleteLoad(id){
  const load=farmLoads.find(l=>l.id===id);if(!load)return;
  const label=`${fmtShort(load.date)}${load.feedType?' · '+feedTypeLabel(load.feedType):''} · ${fmtFeed(load.plannedKg)}`;
  if(!confirm(`Delete this load?\n\n${label}\n\nThis affects the feed balance forecast for the groups it was routed to.`))return;
  deleteLoad(id);updateLoadsDot();renderLoadsModalBody();render();
  showToast('🗑️ Load deleted.');
}
function openLoadModal(editId,preset){
  if(editId){
    const load=farmLoads.find(l=>l.id===editId);if(!load){showToast('Load not found.',true);return;}
    const v=g=>feedIn(Number(load.splitKg[g])||0);
    loadModalState={mode:'edit',editId,date:iso(load.date),feedType:load.feedType||'',planned:feedIn(load.plannedKg),split:{1:v(1),2:v(2),3:v(3),4:v(4)},note:load.note||'',docket:load.docket||'',actual:load.actualKg!=null?feedIn(load.actualKg):'',siloFor:{...(load.siloFor||{})}};
  }else{
    // preset: {date, feedType, plannedT, splitT:{group:t}} (tonnes) — e.g. from a forecast row's Order
    const p=preset||{};const sp=p.splitT||{};const t=v=>feedIn((Number(v)||0)*1000);
    // No type given: the next feed type due for the pairs on this truck (or most pairs)
    const due=(()=>{const gs=Object.keys(sp).filter(g=>Number(sp[g])>0).map(Number);const list=(gs.length?gs:[1,2,3,4]).map(g=>nextFeedTypeDue(g)).filter(Boolean);if(!list.length)return '';const c={};list.forEach(t=>c[t]=(c[t]||0)+1);return Object.keys(c).sort((a,b)=>c[b]-c[a])[0];})();
    loadModalState={mode:'add',editId:null,date:p.date||todayIso(),feedType:p.feedType||due,planned:p.plannedT!=null?t(p.plannedT):t(FEED_BLOCK_T),split:{1:t(sp[1]),2:t(sp[2]),3:t(sp[3]),4:t(sp[4])},note:'',docket:'',actual:'',siloFor:{}};
  }
  renderLoadModal();
  const modal=document.getElementById('loadModal');const scrim=document.getElementById('syncScrim');
  modal.classList.add('open');scrim.classList.add('open');
}
function closeLoadModal(){document.getElementById('loadModal').classList.remove('open');loadModalState=null;updateScrimVisibility();}
function renderLoadModal(){
  const body=document.getElementById('loadModalBody');const titleEl=document.getElementById('loadModalTitle');
  const s=loadModalState;if(!s||!body)return;
  // Edit load v2 (2026-12-11, approved mockup): 880 px, buttons always in view, one row per pair, colour only where it means something
  const LM_IC={truck:'<path d="M1 6h13v10H1zM14 10h4l3 3v3h-7"/><circle cx="5.5" cy="18" r="1.5"/><circle cx="17.5" cy="18" r="1.5"/>',chk:'<path d="M5 12l5 5L20 7"/>',trash:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',scale:'<path d="M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>',plus:'<path d="M12 5v14M5 12h14"/>'};
  const lmIc=(k,sz)=>`<svg viewBox="0 0 24 24" width="${sz||16}" height="${sz||16}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LM_IC[k]}</svg>`;
  const prevLoad=s.mode==='edit'?(farmLoads.find(l=>l.id===s.editId)||null):null;
  const lmSub=()=>{const d=parseExcelDate(s.date);const ft=(FEED_TYPES.find(f=>f.id===s.feedType)||{}).label;const gs=[1,2,3,4].filter(g=>Number(feedOut(s.split[g]))>0);
    return [d?fmtShortNoYear(d):'',ft||'',`${fmtFeedCompact(Math.round(feedOut(s.planned)||0))}${gs.length?' for '+gs.map(g=>pairLabel(g)).join(', '):''}`].filter(Boolean).join(' · ');};
  const lmStatus=!prevLoad?'':loadReceived(prevLoad)?'<span class="lm2-st ok" title="This load has been ticked received">Received</span>':prevLoad.docket?'<span class="lm2-st doc" title="Docket number entered, not ticked received yet">Docket in</span>':'<span class="lm2-st book" title="Ordered, not delivered yet">Booked</span>';
  if(titleEl)titleEl.innerHTML=`<span class="lm2-ti">${lmIc('truck',20)}</span><span class="lm2-tt"><b>${s.mode==='add'?'Add load':'Edit load'}</b><span id="lmSubline">${escapeHtml(lmSub())}</span></span>${lmStatus}`;
  const siloNotes=[1,2,3,4].map(g=>{const bal=currentBalanceKg(g);return bal!=null?`${fmtFeed(bal)} in silos now`:'no silo reading yet';});
  body.innerHTML=`<div class="lm-layout"><div class="lm-l1"><div class="lm2-row2"><div class="mp-field"><label for="lmDate">Date</label><input type="date" id="lmDate" value="${s.date}" title="The day the truck delivers" /></div>
    <div class="mp-field"><label for="lmType">Feed type</label><select id="lmType"><option value="" ${s.feedType===''?'selected':''}>— Unspecified —</option>${FEED_TYPES.map(f=>`<option value="${f.id}" ${s.feedType===f.id?'selected':''}>${f.label}</option>`).join('')}</select></div></div>
    <div class="mp-field"><label for="lmPlanned">Planned total</label><span class="lm2-unit"><input type="number" id="lmPlanned" step="${feedStep(true)}" min="0" value="${s.planned}" title="How much the truck brings in total" /><i>${feedUnit()}</i></span></div>
    <div class="load-form-section lm2-sec"><div class="load-form-section-title"><span>Split across pairs</span><span class="split-sum" id="lmSum"></span><button type="button" class="btn-split-evenly" id="lmSplitEven" title="Share the planned total evenly between the pairs that have some (or all four)">${lmIc('scale',14)}Split evenly</button></div>
      <div class="split-grid">${[1,2,3,4].map(g=>`<div class="split-input-group"><i class="lm2-dot" style="background:var(--pair${g})" aria-hidden="true"></i><span class="lm2-pn"><label for="lmSplit${g}">${pairLabel(g)}</label><span class="silo-note">${escapeHtml(siloNotes[g-1])}</span></span><span class="lm2-unit"><input type="number" id="lmSplit${g}" min="0" step="${feedStep(true)}" data-lm-split="${g}" value="${s.split[g]}" title="How much of this truck goes to ${escapeAttr(pairLabel(g))}" /><i>${feedUnit()}</i></span></div>`).join('')}</div>
    </div></div>
    <div class="lm-r"><div class="lm-silo-box">${[1,2,3,4].map(g=>`<div class="lm-silos" id="lmSilos-${g}"></div>`).join('')}</div></div>
    <div class="lm-l2"><div class="lm-dk-row"><div class="mp-field"><label for="lmDocket">Docket no.</label><input type="text" id="lmDocket" maxlength="30" value="${escapeAttr(s.docket)}" placeholder="e.g. D-48602" /></div>
      <div class="mp-field"><label for="lmActual">Actual delivery</label><span class="lm2-unit"><input type="number" id="lmActual" min="0" step="${feedStep()}" value="${s.actual}" placeholder="from the docket" title="The weight on the docket" /><i>${feedUnit()}</i></span></div></div>
    <div class="mp-hint lm2-hint" title="One load = one truck = one docket. The planned split drives each pair's feed forecast.">${lmIc('info',16)}<span>Add the docket no. and weight when the truck arrives. Then the load can be ticked received.</span></div>
    </div></div>
    <div class="load-modal-actions">
      ${s.mode==='edit'?`<button type="button" class="danger" id="lmDeleteBtn" title="Delete this load (asks first)">${lmIc('trash')}<span>Delete load</span></button>`:''}
      <span class="lm2-gap"></span>
      <button type="button" class="ghost" id="lmCancelBtn" title="Close without saving">Cancel</button>
      ${s.mode==='add'?`<button type="button" class="ghost" id="lmSaveAnotherBtn" title="Save this load and start another for the same day">${lmIc('plus')}Save &amp; add another</button>`:''}
      <button type="button" class="primary" id="lmSaveBtn" title="${s.mode==='add'?'Save this load':'Save the changes to this load'}">${lmIc('chk')}${s.mode==='add'?'Save load':'Save changes'}</button>
    </div>`;
  const dateEl=document.getElementById('lmDate');const typeEl=document.getElementById('lmType');const plannedEl=document.getElementById('lmPlanned');const docketEl=document.getElementById('lmDocket');const actualEl=document.getElementById('lmActual');
  const splitInputs=[1,2,3,4].map(g=>body.querySelector(`[data-lm-split="${g}"]`));
  const sumEl=document.getElementById('lmSum');
  const refreshSum=()=>{
    const planned=Math.round(feedOut(plannedEl.value)||0);
    const sum=splitInputs.reduce((s,inp)=>s+Math.round(feedOut(inp.value)||0),0);
    const diff=sum-planned;const ok=diff===0;
    sumEl.className='split-sum '+(ok?'ok':'warn');
    sumEl.title=ok?'The split adds up to the planned total':'The split must add up to the planned total before you can save';
    if(ok)sumEl.textContent=`✓ ${fmtFeedNum(sum)} of ${fmtFeed(planned)}`;
    else if(diff<0)sumEl.textContent=`${fmtFeed(Math.abs(diff))} short`;
    else sumEl.textContent=`${fmtFeed(diff)} over`;
    const sl=document.getElementById('lmSubline');if(sl){s.date=dateEl.value;s.feedType=typeEl.value;s.planned=plannedEl.value;[1,2,3,4].forEach((g,i)=>{s.split[g]=splitInputs[i].value;});sl.textContent=lmSub();}
  };
  const splitEvenly=()=>{
    const planned=Math.round(feedOut(plannedEl.value)||0);if(planned<=0)return;
    let nonZero=splitInputs.filter(inp=>(feedOut(inp.value)||0)>0);
    if(nonZero.length===0)nonZero=splitInputs;
    // Whole kg (or 10 kg = 0.01 t); the last pair takes the remainder
    const n=nonZero.length;const q=feedUnit()==='t'?10:1;const each=Math.floor(planned/n/q)*q;
    nonZero.forEach((inp,i)=>{const v=(i===n-1)?(planned-each*(n-1)):each;inp.value=feedIn(v);});
    refreshSum();
  };
  // Silo per pair: expected level the day before the truck, room, starter silo
  const refreshSilos=()=>{
    const d=parseExcelDate(dateEl.value);const type=typeEl.value;
    [1,2,3,4].forEach((g,gi)=>{
      const box=document.getElementById('lmSilos-'+g);if(!box)return;
      const amt=Math.round(feedOut(splitInputs[gi].value)||0);
      if(!(amt>0)||!d){box.innerHTML='';return;}
      const plan=siloLevelPlan(g,{until:d,excludeLoadId:s.editId});
      const before=plan?(siloPlanOn(plan,addDays(d,-1))||plan.start):null;
      const win=starterWindowStart(g);const st=starterSiloOf(g);
      const starterLocked=n=>st===n&&win&&dateOnly(d)>=win&&type!=='starter';
      const L=v=>(Array.isArray(v)?v:v?[v]:[]).map(Number).filter(n=>n>=1&&n<=3);
      const roomOf=n=>before?Math.max(0,SILO_CAP_KG-before.kg[n-1]):Infinity;
      if(!L(s.siloFor[g]).length&&before){
        const open=(before.open||[])[0];const ok=[1,2,3].filter(n=>!starterLocked(n));
        const fit=ok.filter(n=>roomOf(n)>=amt);
        if(fit.length)s.siloFor[g]=[open&&fit.includes(open)?open:fit.sort((a,b)=>before.kg[a-1]-before.kg[b-1])[0]];
        else if(ok.length){const first=open&&ok.includes(open)&&roomOf(open)>0?open:ok.sort((a,b)=>roomOf(b)-roomOf(a))[0];const then=ok.filter(n=>n!==first).sort((a,b)=>roomOf(b)-roomOf(a))[0];s.siloFor[g]=then?[first,then]:[first];}
      }
      const list=L(s.siloFor[g]);s.siloFor[g]=list;
      // how much goes where: fill the first, the rest into the second
      let left=amt;const share=list.map(n=>{const put=Math.min(roomOf(n),left);left-=put;return put;});
      // Silo cards (2026-12-06, approved mockup): a small silo drawing (now + what this load adds), tonnes in and free,
      // tap in fill order (1, 2). Same picking rules and saving as before.
      const pctOf=v=>Math.max(0,Math.min(1,(v-CONE_KG)/(RING_KG*MAX_RINGS)))*100;
      const chips=[1,2,3].map(n=>{
        const kg=before?before.kg[n-1]:null;const room=kg!=null?Math.max(0,SILO_CAP_KG-kg):null;
        const fits=room==null||room>=amt;const isOpen=before&&(before.open||[]).includes(n);
        const pos=list.indexOf(n);const held=before&&(before.held||[]).includes(n);
        const tag=isOpen?['open','Open']:held?['held','Held']:starterLocked(n)||st===n?['starter','Starter']:before&&before.next===n?['next','Next']:null;
        const level=kg==null?'No reading yet':kg<=0.5?`Empty · ${fmtFeedCompact(room)} free`:`${fmtFeedCompact(kg)} in · ${fmtFeedCompact(room)} free`;
        const gets=pos>=0&&list.length>1&&pos>0&&share[pos]<=0.5?'Not needed: the first silo takes it all':pos>=0?(list.length>1?(pos===0?'Fills first: +':'Then: +'):'Gets +')+fmtFeedCompact(share[pos]):starterLocked(n)?'Kept for the next Starter · tap to use':kg==null?'Tap to add':fits?'Tap to add':'Not enough room for all of it';
        const add=pos>=0&&kg!=null?Math.min(SILO_CAP_KG,kg+share[pos]):kg;
        const draw=kg==null?'':`<span class="lm-sd" aria-hidden="true"><span class="lm-sd-roof"></span><span class="lm-sd-body"><span class="lm-sd-add" style="height:${pctOf(add).toFixed(0)}%"></span><span class="lm-sd-fill" style="height:${pctOf(kg).toFixed(0)}%"></span></span><span class="lm-sd-cone${add>0.5?'':' empty'}"></span></span>`;
        return `<button type="button" class="lm-silo lm-card${pos>=0?' on':''}${starterLocked(n)?' starter':''}${!fits&&!(pos>=0&&list.length>1)?' tight':''}" data-lm-silo="${g}|${n}" aria-pressed="${pos>=0}" title="${escapeAttr(`Silo ${siloNumber(g,n)}: ${level}${pos>=0?' — '+gets:''}`)}">${draw}<span class="lm-card-txt"><span class="lm-card-name"><b>Silo ${siloNumber(g,n)}</b>${tag?`<span class="lm-tag lm-tag-${tag[0]}">${tag[1]}</span>`:''}</span><span class="lm-card-lvl">${level}</span><span class="lm-fit">${gets}</span></span><span class="lm-ord-badge">${pos>=0?pos+1:'+'}</span></button>`;}).join('');
      let warn='',info='';
      if(list.length&&before){
        const bad=list.filter(starterLocked);
        if(bad.length)warn=`Silo ${siloNumber(g,bad[0])} is the starter silo for next batch — it should be empty by ${fmtShortNoYear(pairCleanoutDate(g))}. You can still save; the app will watch it until it's empty.`;
        else if(left>0.5)warn=list.length>1?`Still ${fmtFeed(left,0)} over — both silos are too full.`:`Silo ${siloNumber(g,list[0])} has room for ${fmtFeed(share[0],0)}. Tap another silo for the rest (e.g. ${siloListLabel([list[0],[1,2,3].find(n=>n!==list[0]&&!starterLocked(n))].filter(Boolean),g)}).`;
        if(!warn&&left<=0.5)info=`<div class="lm-fit-line">All ${fmtFeedCompact(amt)} fit${list.length>1?': '+list.filter((n,i)=>share[i]>0.5).map(n=>`Silo ${siloNumber(g,n)} +${fmtFeedCompact(share[list.indexOf(n)])}`).join(', then '):' in Silo '+siloNumber(g,list[0])}</div>`;
      }
      box.innerHTML=`<div class="lm-silo-lbl"><i class="lm2-dot" style="background:var(--pair${g})" aria-hidden="true"></i><b>${pairLabel(g)} silos · ${fmtShortNoYear(d)}</b><span>${fmtFeed(amt,0)} · tap in fill order</span></div><div class="lm-silo-row lm-cards">${chips}</div>${info}${warn?`<div class="lm-silo-warn">${warn}</div>`:''}`;
    });
  };
  if(body._lmSilo)body.removeEventListener('click',body._lmSilo);
  body._lmSilo=e=>{
    // (silo labels are kept on the load itself; the note field became the docket no.)
    const b=e.target.closest('[data-lm-silo]');if(!b)return;const [g,n]=b.dataset.lmSilo.split('|').map(Number);
    const list=(Array.isArray(s.siloFor[g])?s.siloFor[g]:s.siloFor[g]?[s.siloFor[g]]:[]).slice();
    const d=parseExcelDate(dateEl.value);const amt=Math.round(feedOut(splitInputs[g-1].value)||0);
    if(list.includes(n))s.siloFor[g]=list.filter(x=>x!==n);
    else if(!list.length)s.siloFor[g]=[n];
    else{const plan=d?siloLevelPlan(g,{until:d,excludeLoadId:s.editId}):null;const before=plan?(siloPlanOn(plan,addDays(d,-1))||plan.start):null;
      const firstRoom=before?SILO_CAP_KG-before.kg[list[0]-1]:Infinity;
      s.siloFor[g]=firstRoom<amt?[list[0],n]:[n];}
    refreshSilos();};body.addEventListener('click',body._lmSilo);
  plannedEl.addEventListener('input',refreshSum);
  splitInputs.forEach(inp=>inp.addEventListener('input',()=>{refreshSum();refreshSilos();}));
  dateEl.addEventListener('change',()=>{refreshSilos();refreshSum();});typeEl.addEventListener('change',()=>{refreshSilos();refreshSum();});
  refreshSilos();
  document.getElementById('lmSplitEven').addEventListener('click',()=>{splitEvenly();refreshSilos();});
  refreshSum();
  const doSave=thenAnother=>{
    const plannedKg=Math.round(feedOut(plannedEl.value));
    if(!Number.isFinite(plannedKg)||plannedKg<=0){showToast('Enter a positive planned total.',true);return;}
    const sk=i=>Math.round(feedOut(splitInputs[i].value)||0);
    const splitKg={1:sk(0),2:sk(1),3:sk(2),4:sk(3)};
    const sumKg=splitKg[1]+splitKg[2]+splitKg[3]+splitKg[4];
    if(sumKg!==plannedKg){showToast('Splits must add up to the planned total.',true);return;}
    const dateObj=parseExcelDate(dateEl.value);
    if(!dateObj){showToast('Pick a valid date.',true);return;}
    const siloFor=normSiloFor(Object.fromEntries([1,2,3,4].filter(g=>splitKg[g]>0&&s.siloFor[g]).map(g=>[g,s.siloFor[g]])));
    const prev=s.mode==='edit'?(farmLoads.find(l=>l.id===s.editId)||{}):{};
    const rawAct=String(actualEl.value||'').trim();let actualKg=null;
    if(rawAct!==''){const n=Number(rawAct);if(!Number.isFinite(n)||n<=0){showToast('Enter a positive actual delivery, or leave it empty.',true);return;}actualKg=docketToKg(n);}
    if(actualKg!=null&&loadLooksPlanned(actualKg)&&!(prev.actualKg!=null&&loadLooksPlanned(prev.actualKg))&&!confirmExact60({docket:String(docketEl.value||'').trim()})){actualEl.focus();return;}
    const docket=String(docketEl.value||'').trim();
    // A received load keeps its tick only while it still has its docket and actual
    const keepRcv=typeof prev.received==='boolean'?prev.received:(s.mode==='edit'?loadReceived(prev):false);
    const payload={id:s.mode==='edit'?s.editId:undefined,date:dateObj,feedType:typeEl.value,plannedKg,splitKg,siloFor,note:prev.note||'',docket,actualKg,...(typeof keepRcv==='boolean'?{received:keepRcv}:{})};
    // Booked into a held silo (last batch's leftover): ask first (2026-12-02)
    {const hits=[];[1,2,3,4].forEach(g=>{const list=loadSilosFor({siloFor},g);if(!list.length)return;let pl=null;try{pl=siloLevelPlan(g,{until:dateObj,excludeLoadId:s.editId});}catch(e){}
      const row=pl?(siloPlanOn(pl,addDays(dateObj,-1))||pl.start):null;const h=row&&row.held?row.held:[];list.filter(n=>h.includes(n)).forEach(n=>hits.push(`Silo ${siloNumber(g,n)} (${pairLabel(g)})`));});
      if(hits.length&&!confirm(`${hits.join(', ')} ${hits.length===1?'is':'are'} held — it holds leftover feed you're keeping back.\n\nBook this load into it anyway?`))return;}
    const result=saveLoad(payload);
    if(!result||result.__error){showToast('Could not save load.',true);return;}
    updateLoadsDot();
    if(thenAnother){
      const d=iso(dateObj);showToast('✅ Load saved — add another.');
      closeLoadModal();renderLoadsModalBody();
      setTimeout(()=>openLoadModal(null,{date:d,feedType:typeEl.value}),80);
    }else{
      closeLoadModal();refreshLoadsViews();render();
      showToast(s.mode==='add'?'✅ Load added.':'✅ Load updated.');
    }
  };
  document.getElementById('lmSaveBtn').addEventListener('click',()=>doSave(false));
  const sa=document.getElementById('lmSaveAnotherBtn');if(sa)sa.addEventListener('click',()=>doSave(true));
  const del=document.getElementById('lmDeleteBtn');if(del)del.addEventListener('click',()=>{
    if(!confirm('Delete this load permanently?'))return;
    deleteLoad(s.editId);updateLoadsDot();closeLoadModal();refreshLoadsViews();render();showToast('🗑️ Load deleted.');
  });
  document.getElementById('lmCancelBtn').addEventListener('click',closeLoadModal);
  setTimeout(()=>plannedEl.focus(),80);
}

/* ---------- Compare modal ---------- */
function openCompareModal(groups){
  closeSettingsDrawer();inlineDeliveryState=null;inlinePickupState=null;feedCompareState.modalOpen=true;
  // Always open with nothing selected — the user picks which groups to compare.
  // A pair can be passed in (e.g. Home's Test a delivery) — otherwise nothing is selected
  feedCompareState.selectedGroups=Array.isArray(groups)?groups.map(Number).filter(g=>[1,2,3,4].includes(g)):[];
  feedCompareState.layoutMode='auto';
  // a phone starts with the four columns that fit (age and birds can be turned back on)
  feedCompareState.visibleColumns=comparePhone()?{date:true,age:false,liveBirds:false,dailyFeed:true,delivery:true,endBalance:true}:{date:true,age:true,liveBirds:true,dailyFeed:true,delivery:true,endBalance:true};
  const m=document.getElementById('compareFeedModal');
  if(m){m.classList.add('open');m.setAttribute('aria-hidden','false');}
  renderCompareModalBody();
}
function closeCompareModal(){
  feedCompareState.modalOpen=false;inlineDeliveryState=null;inlinePickupState=null;
  const m=document.getElementById('compareFeedModal');
  if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}
}
function renderCompareGroupPicker(currentGroup){
  const groups=[1,2,3,4];
  const cards=groups.map(g=>{
    const isSelected=feedCompareState.selectedGroups.includes(g);const isCurrent=g===currentGroup;
    const info=groupStatusSummary(g);
    let balText='—',statusText='',statusEmoji='';
    if(info.hasReading){
      balText=fmtFeed(info.balance);
      if(info.daysUntil!=null){statusEmoji=info.daysUntil<=2?'🔴':(info.daysUntil<=7?'🟡':'🟢');statusText=`Runs out in ${info.daysUntil}d`;}
      else{statusEmoji='🟢';statusText=`Lasts > ${siloRange.end}d`;}
    }else{balText='No reading';statusEmoji='⚪';statusText='Tap rings to record';}
    const cls='cmp-group-card'+(isSelected?' selected':'');
    return `<button type="button" class="${cls}" data-compare-group="${g}" aria-pressed="${isSelected?'true':'false'}"><div class="cmp-group-top"><span class="cmp-group-name">${pairLabel(g)}</span>${isCurrent?'<span class="cmp-group-current">Current</span>':''}${isSelected?'<span class="cmp-group-check">✓</span>':''}</div><div class="cmp-group-bal">${escapeHtml(balText)}</div><div class="cmp-group-status">${statusEmoji} ${escapeHtml(statusText)}</div></button>`;
  }).join('');
  const count=feedCompareState.selectedGroups.length;const total=groups.length;
  return `<div class="compare-picker"><span class="compare-picker-label">Sheds shown · click to toggle · ${count} of ${total} shown</span><div class="compare-picker-cards">${cards}</div></div>`;
}
function renderCompareColumnPicker(){
  const cols=feedCompareState.visibleColumns;
  const items=[{id:'date',label:'Date',locked:true},{id:'age',label:'Age'},{id:'liveBirds',label:'Live birds'},{id:'dailyFeed',label:'Daily Feed'},{id:'delivery',label:'Delivery'},{id:'endBalance',label:'End Balance'}];
  const list=items.map(item=>{const checked=cols[item.id]?'checked':'';const disabled=item.locked?'disabled':'';const cls='cmp-col-toggle'+(item.locked?' locked':'');return `<label class="${cls}"><input type="checkbox" data-compare-col="${item.id}" ${checked} ${disabled} /><span>${item.label}</span></label>`;}).join('');
  return `<div class="compare-col-picker"><span class="compare-picker-label">Columns:</span><div class="cmp-col-list">${list}</div></div>`;
}
// Farm-numbered silos for a pair, e.g. "Silo 4 – 5 – 6"
function compareSiloChips(g){
  return `<span class="cch-silos">Silo ${[1,2,3].map(n=>siloNumber(g,n)).join(' – ')}</span>`;
}
// "Clear tests" buttons for one compare column (only when tests exist)
function compareTestActions(g){
  const nl=(testDeliveries[g]||[]).length,np=testPickupCountForGroup(g);
  if(!nl&&!np)return '';
  return `<div class="cch-tests">${nl?`<button class="btn-clear-tests" data-clear-tests="${g}" type="button">🧹 Test loads (${nl})</button>`:''}${np?`<button class="btn-clear-tests" data-tp-clear="${g}" type="button">🧹 Test pickups (${np})</button>`:''}</div>`;
}
// Silo planning settings — where they're used: the Silo reading sheet and
// Compare Feed (ordering). Reading accuracy scales each reading for the
// forecast; safety stock is when "runs out" is flagged.
function siloSettingsBarHtml(){
  if(typeof siloSettingsLineHtml==='function')return siloSettingsLineHtml();
  const conf=Math.round(siloConfidence()*100),safety=siloSafetyDays();
  const step=(k,d,lbl,dis)=>`<button type="button" class="ss-btn" data-silo-set="${k}" data-step="${d}" aria-label="${lbl}" ${dis?'disabled':''}>${d>0?'+':'−'}</button>`;
  return `<div class="silo-set" role="group" aria-label="Silo planning">
      <div class="ss-item" title="Plan as if the silos hold this share of what you read — 80% turns a 50 t reading into 40 t. Feed eaten (FCR) still uses the real reading."><span class="ss-lbl">Reading accuracy</span><span class="ss-step">${step('conf',-5,'Lower reading accuracy',conf<=50)}<b>${conf}%</b>${step('conf',5,'Raise reading accuracy',conf>=100)}</span></div>
      <div class="ss-item" title="'Runs out' and the feed alerts trigger when the silos would drop below this much feed."><span class="ss-lbl">Safety stock</span><span class="ss-step">${step('safety',-0.5,'Less safety stock',safety<=0)}<b>${safety} day${safety===1?'':'s'}</b>${step('safety',0.5,'More safety stock',safety>=3)}</span></div>
      <div class="ss-item ss-timing" title="When do feed trucks usually arrive? Early morning means a morning reading already includes that day's delivery, so it isn't counted twice."><span class="ss-lbl">Deliveries arrive</span><span class="ss-seg"><button type="button" class="ss-seg-btn${deliveryTimingEarly()?' active':''}" data-silo-set="timing" data-step="1" aria-pressed="${deliveryTimingEarly()}">Early AM</button><button type="button" class="ss-seg-btn${deliveryTimingEarly()?'':' active'}" data-silo-set="timing" data-step="0" aria-pressed="${!deliveryTimingEarly()}">During day</button></span></div>
    </div>`;
}
function changeSiloSetting(key,delta){
  if(key==='conf')predState.siloConfidencePct=Math.max(50,Math.min(100,Math.round(siloConfidence()*100)+delta));
  else if(key==='safety')predState.safetyDays=Math.max(0,Math.min(3,Math.round((siloSafetyDays()+delta)*2)/2));
  else if(key==='timing')predState.deliveryTiming=delta===1?'early':'day';
  else return;
  savePredState();schedulePush();
  if(document.getElementById('siloModal')?.classList.contains('open'))renderSiloModalBody();
  if(feedCompareState.modalOpen)renderCompareModalBody();
  render();
}
// Compare feed on a phone: view only (2026-12-06, approved mockup). Four pair cards (now, low from, next load) and one
// table: a row per day, a column per pair, the feed left at the end of the day coloured by level, loads marked. Same
// forecast as the computer version (real loads only, no test deliveries); nothing here changes anything.
function compareDeskView(){try{return localStorage.getItem('pw-compare-view')==='glance'?'glance':'full';}catch(e){return 'full';}}
function setCompareDeskView(v){try{localStorage.setItem('pw-compare-view',v==='glance'?'glance':'full');}catch(e){}renderCompareModalBody();}
function compareViewToggleHtml(){const v=compareDeskView();return `<div class="cmp-view-toggle" role="group" aria-label="View"><button type="button" data-cmp-view="glance" class="${v==='glance'?'on':''}" aria-pressed="${v==='glance'}" title="Every pair side by side, a row per day — view only">At a glance</button><button type="button" data-cmp-view="full" class="${v==='full'?'on':''}" aria-pressed="${v==='full'}" title="The full tables: plan loads, test deliveries and pickups">Full table</button></div>`;}
function compareViewHtml(){
  const days=[14,21].includes(feedCompareState.phoneDays)?feedCompareState.phoneDays:7;const today=dateOnly(new Date());
  const t1=kg=>(Math.round(kg/100)/10).toFixed(1);
  const fc=[1,2,3,4].map(g=>{const has=shedsForGroup(g).some(s=>s.placementDate)&&!!latestReading(g);
    if(!has)return {g,has};const f=computeSiloForecast(g,{start:0,end:days-1},{realOnly:true});return {g,has,rows:f.rows};});
  const cards=fc.map(x=>{
    if(!x.has)return `<button type="button" class="cmpv-card" data-cmp-pair="${x.g}"><b>${pairLabel(x.g)}</b><span class="cmpv-now">—</span><span class="cmpv-out">No reading</span></button>`;
    const now=currentBalanceKg(x.g);const low=x.rows.find(r=>r.level==='low'||r.level==='empty');const nx=x.rows.find(r=>r.delivery>0.5);
    const lowDays=low?daysBetween(today,dateOnly(low.date)):null;
    const out=low?`<span class="cmpv-out ${lowDays<=2?'bad':'warn'}">${lowDays<=0?'Low today':'Low from '+escapeHtml(fmtShortNoYear(low.date))}</span>`:`<span class="cmpv-out ok">Enough for ${days}+ days</span>`;
    return `<button type="button" class="cmpv-card" data-cmp-pair="${x.g}" title="Open ${escapeAttr(pairLabel(x.g))}"><b>${pairLabel(x.g)}</b><span class="cmpv-now">${now!=null?t1(now)+' t now':'—'}</span>${out}<span class="cmpv-next">${nx?'Next load '+escapeHtml(fmtShortNoYear(nx.date))+' · +'+t1(nx.delivery).replace(/\.0$/,'')+' t':'No load booked'}</span></button>`;}).join('');
  // the first day each pair runs empty (2026-12-06: highlighted)
  const emptyAt=fc.map(x=>x.has?x.rows.findIndex(r=>r.balance!=null&&r.balance<=0):-1);
  const rows=[];for(let i=0;i<days;i++){const D=addDays(today,i);const wk=D.getDay()===0||D.getDay()===6;
    const cells=fc.map((x,k)=>{if(!x.has)return '<span class="cmpv-c none">—</span>';const r=x.rows[i];if(!r||r.balance==null)return '<span class="cmpv-c none">—</span>';
      const lv=r.level==='empty'||r.balance<=0?'bad':r.level==='low'?'warn':'ok';
      const first=emptyAt[k]===i;
      return `<span class="cmpv-c ${lv}${first?' empty-day':''}" title="${escapeAttr(pairLabel(x.g)+', '+fmtShortNoYear(D)+': '+fmtFeed(r.balance,0)+' left'+(r.delivery>0.5?' after a '+fmtFeed(r.delivery,0)+' load':'')+(first?' — the silos run empty this day':''))}">${first?'<em>Empty</em>':''}${t1(r.balance)}${r.delivery>0.5?`<small>+${t1(r.delivery).replace(/\.0$/,'')}</small>`:''}</span>`;}).join('');
    rows.push(`<div class="cmpv-row${i===0?' today':''}${wk?' wkend':''}"><span class="cmpv-day">${escapeHtml(fmtShortNoYear(D).replace(/^(\w+) (\d+).*$/,'$1 $2'))}</span>${cells}</div>`);}
  return `<div class="cmpv">
    <p class="cmpv-sub">Feed left in the silos at the end of each day.</p>
    <div class="cmpv-cards">${cards}</div>
    <div class="cmpv-days" role="group" aria-label="Days shown"><button type="button" data-cmp-days="7" class="${days===7?'on':''}" aria-pressed="${days===7}">7 days</button><button type="button" data-cmp-days="14" class="${days===14?'on':''}" aria-pressed="${days===14}">14 days</button><button type="button" data-cmp-days="21" class="${days===21?'on':''}" aria-pressed="${days===21}">21 days</button></div>
    <div class="cmpv-table"><div class="cmpv-row head"><span class="cmpv-day">Day</span>${[1,2,3,4].map(g=>`<span class="cmpv-h">${SILO_GROUP_SHEDS[g].join('–')}</span>`).join('')}</div>${rows.join('')}</div>
    <div class="cmpv-key"><span><i class="ok"></i>OK</span><span><i class="warn"></i>Below safety stock</span><span><i class="bad"></i>Runs out</span><span><i class="empty"></i>Empty day</span><span><i class="wk"></i>Weekend</span><span><b>+30</b> load (t) that day</span></div>
    <p class="cmpv-note">Tonnes, from the latest silo reading, the booked loads and the birds' daily feed. View only: ${comparePhone()?'plan loads in Feed loads or on a computer':'switch to Full table to plan loads, test deliveries and pickups'}. Tap a pair for its page.</p>
  </div>`;
}
function renderCompareModalBody(){
  const body=document.getElementById('compareFeedBody');if(!body)return;
  if(comparePhone()){body.innerHTML=compareViewHtml();return;}
  // a computer can switch to the same at-a-glance view (2026-12-06); remembered on this device
  if(compareDeskView()==='glance'){body.innerHTML=compareViewToggleHtml()+compareViewHtml();return;}
  // Determine the "current" group for highlighting — null when we're not
  // on a group page, so nothing gets wrongly tagged as "Current".
  // (Previously this read activeTab.replace('g','') which became NaN on
  // Dashboard/Predictions and silently closed the modal.)
  const groupMatch=/^g([1-4])$/.exec(activeTab);
  const currentGroup=groupMatch?Number(groupMatch[1]):null;
  let selected=(feedCompareState.selectedGroups||[]).filter(g=>[1,2,3,4].includes(g));
  selected=[...new Set(selected)].sort((a,b)=>a-b);feedCompareState.selectedGroups=selected;
  const cols=feedCompareState.visibleColumns||{date:true,age:true,liveBirds:true,dailyFeed:true,delivery:true,endBalance:true};
  cols.date=true;feedCompareState.visibleColumns=cols;
  const layout=effectiveCompareLayout();
  const tablesHtml=selected.length===0
    ? `<div class="compare-empty-state">Pick one or more shed pairs above to compare their feed balance side by side.</div>`
    : selected.map(g=>{
        const forecast=computeSiloForecast(g,siloRange);const isCurrent=g===currentGroup;const info=groupStatusSummary(g);
        let statusChip='';
        if(info.hasReading){const emoji=info.daysUntil!=null?(info.daysUntil<=2?'🔴':(info.daysUntil<=7?'🟡':'🟢')):'🟢';const daysStr=info.daysUntil!=null?`runs out in ${info.daysUntil}d`:`lasts > ${siloRange.end}d`;statusChip=`${emoji} ${fmtFeed(info.balance)} · ${daysStr}`;}
        else statusChip='⚪ No reading';
        return `<div class="compare-col"><div class="compare-col-head ${isCurrent?'current':''}"><span class="cch-name">${pairLabel(g)}${compareSiloChips(g)}${isCurrent?' <span class="cth-tag">Current</span>':''}</span><span class="cch-status">${escapeHtml(statusChip)}</span><div class="cch-deliveries">${renderDeliveriesSummary(g)}</div>${compareTestActions(g)}</div>${renderSiloForecastTable(forecast,g,{inModal:true,columns:cols})}</div>`;
      }).join('');
  body.innerHTML=`${compareViewToggleHtml()}${siloSettingsBarHtml()}${rangeBarHtml(siloRange,'compare')}${renderCompareGroupPicker(currentGroup)}${renderCompareColumnPicker()}<div class="compare-layout-toggle"><span class="clt-label">Layout:</span><button type="button" data-compare-layout="stacked" class="${layout==='stacked'?'active':''}">☰ Stacked</button><button type="button" data-compare-layout="grid" class="${layout==='grid'?'active':''}">▦ Grid</button></div><div class="compare-tables ${layout}">${tablesHtml}</div><div style="font-size:11px;color:var(--muted);margin-top:4px;line-height:1.5;">💡 Click any future weekday row in <strong>any</strong> table to plan a load for that group. Rows with a load already scheduled show a small <strong>✎</strong> button to edit it.</div>`;
  if(inlineDeliveryState){const inp=body.querySelector('.inline-del-input');if(inp)requestAnimationFrame(()=>{try{inp.focus();}catch(e){}});}
}

/* ---------- Main render ---------- */
/* ---------- Batch Report (print-to-PDF) ---------- */
function ensureReportContainer(){
  let rpt=document.getElementById('reportPrint');
  if(!rpt){rpt=document.createElement('div');rpt.id='reportPrint';document.body.appendChild(rpt);}
  return rpt;
}
function buildBatchReportHTML(){
  if(!farmData)return '';
  const now=new Date();
  const batchLabel=(predState.batchNumber||(farmData&&farmData.batchNumber)||'').trim()||'—';
  const farmLabel=syncFarmName||'—';
  const dateStr=fmtShort(now)+' · '+fmtClock(now);
  let html=`<div class="rpt-header">
    <div class="rpt-brand">ProdWise.VM — Batch Report</div>
    <div class="rpt-meta">Batch ${escapeHtml(batchLabel)} · Farm ${escapeHtml(farmLabel)}</div>
    <div class="rpt-meta">Generated ${escapeHtml(dateStr)}</div>
    ${(()=>{const n=predState.noPickupDays||[];if(!n.length)return '';const dn=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];return `<div class="rpt-meta">No-pickup days: ${n.map(d=>dn[d]).join(', ')}</div>`;})()}
  </div>`;

  /* Whole Farm KPIs */
  const t=computeFarmTotals();
  if(t.hasData){
    html+=`<section><h2>Whole Farm KPIs</h2><table class="rpt-kv">
      <tr><th>Est. Total Live Weight</th><td class="num">${fmtKgAlways(t.totalLiveWeight)}</td></tr>
      <tr><th>Est. Total Feed Consumption</th><td class="num">${fmtTonnesAlways(t.totalFeed)}</td></tr>
      <tr><th>Est. FCR</th><td class="num">${t.fcr.toFixed(3)}</td></tr>
      <tr><th>Cfcr2.45</th><td class="num">${t.cfcr.toFixed(3)}</td></tr>
      <tr><th>Est. PIF</th><td class="num">${t.pif.toFixed(2)}</td></tr>
      <tr><th>Est. Average Age</th><td class="num">${t.weightedAge.toFixed(1)} days</td></tr>
      <tr><th>Cage2.45</th><td class="num">${t.cage?t.cage.toFixed(1)+' days':'—'}</td></tr>
      <tr><th>Est. Total Average Weight</th><td class="num">${t.avgWeight.toFixed(3)} kg</td></tr>
      <tr><th>Est. Livability</th><td class="num">${t.livability.toFixed(2)}%</td></tr>
      <tr><th>Est. Total Mortality</th><td class="num">${t.mortality.toLocaleString()}</td></tr>
    </table>`;
    if(t.usingManualFeed||t.leftoverApplied){
      html+=`<div style="font-size:9pt;margin-top:4px;">`;
      if(t.usingManualFeed)html+=`Note: Feed consumption uses a manual override (${fmtFeed(t.totalFeed)}). `;
      if(t.leftoverApplied)html+=`Leftover at cleanout applied: ${fmtFeed(t.leftoverKg)}.`;
      html+=`</div>`;
    }
    html+=`</section>`;
  } else {
    html+=`<section><h2>Whole Farm KPIs</h2><div class="rpt-notplaced">No sheds placed this batch.</div></section>`;
  }

  /* Feed Deliveries */
  const sortedLoads=farmLoads.slice().sort((a,b)=>{const d=dateOnly(a.date)-dateOnly(b.date);if(d!==0)return d;return String(a.createdAt||'').localeCompare(String(b.createdAt||''));});
  if(sortedLoads.length>0){
    html+=`<section><h2>Feed Deliveries</h2><table>
      <thead><tr><th>#</th><th>Date</th><th>Type</th><th class="num">Planned</th>
        <th class="num">Sheds ${pairShort(1)}</th><th class="num">Sheds ${pairShort(2)}</th><th class="num">Sheds ${pairShort(3)}</th><th class="num">Sheds ${pairShort(4)}</th>
        <th class="num">Actual Delivery</th><th>Docket</th></tr></thead><tbody>`;
    sortedLoads.forEach((l,i)=>{
      const splitCell=g=>{const v=Number(l.splitKg[g])||0;const sl=loadSilosFor(l,g);return v>0?fmtFeedNum(v,1)+(sl.length?` <span class="split-silo">S${sl.map(n=>siloNumber(g,n)).join('+S')}</span>`:''):'—';};
      const actualStr=l.actualKg!=null?fmtFeed(l.actualKg):`${fmtFeed(l.plannedKg)} (est)`;
      html+=`<tr>
        <td class="num">#${i+1}</td>
        <td>${fmtShort(l.date)}</td>
        <td>${escapeHtml(feedTypeLabel(l.feedType))}</td>
        <td class="num">${fmtFeed(l.plannedKg)}</td>
        <td class="num">${splitCell(1)}</td>
        <td class="num">${splitCell(2)}</td>
        <td class="num">${splitCell(3)}</td>
        <td class="num">${splitCell(4)}</td>
        <td class="num">${escapeHtml(actualStr)}</td>
        <td>${escapeHtml(l.docket||'')}</td>
      </tr>`;
    });
    const sumPlanned=farmLoads.reduce((s,l)=>s+(Number(l.plannedKg)||0),0);
    const sumActual=farmLoads.reduce((s,l)=>s+(l.actualKg!=null?Number(l.actualKg)||0:Number(l.plannedKg)||0),0);
    const missing=farmLoads.filter(l=>!l.migrated&&l.actualKg==null&&dateOnly(l.date)<dateOnly(now)).length;
    html+=`<tr class="total-row">
      <td colspan="3">Totals</td>
      <td class="num">${fmtTonnesAlways(sumPlanned)}</td>
      <td colspan="4" class="num" style="font-weight:normal;font-family:Georgia,serif;">${missing>0?`${missing} missing actual${missing===1?'':'s'}`:'All actuals recorded'}</td>
      <td class="num">${sumActual>0?fmtTonnesAlways(sumActual):'—'}</td>
      <td></td>
    </tr></tbody></table></section>`;
  } else {
    html+=`<section><h2>Feed Deliveries</h2><div class="rpt-notplaced">No loads recorded this batch.</div></section>`;
  }

  /* Feed Summary */
  if(farmLoads.length>0){
    const buckets={starter:{label:'Starter',tonnes:0,loads:0},grower:{label:'Grower',tonnes:0,loads:0},finisher:{label:'Finisher',tonnes:0,loads:0},withdrawal:{label:'Withdrawal',tonnes:0,loads:0},unspecified:{label:'Unspecified',tonnes:0,loads:0}};
    farmLoads.forEach(l=>{
      const tt=(Number(l.plannedKg)||0)/1000;
      const key=FEED_TYPES.some(f=>f.id===l.feedType)?l.feedType:'unspecified';
      buckets[key].tonnes+=tt;buckets[key].loads+=1;
    });
    const active=Object.entries(buckets).filter(([k,v])=>v.loads>0);
    if(active.length>0){
      html+=`<section><h2>Feed Summary</h2><table>
        <thead><tr><th>Type</th><th class="num">Total</th><th class="num">Loads</th><th class="num">60 T blocks</th></tr></thead><tbody>`;
      let tT=0,tL=0,tB=0;
      active.forEach(([k,v])=>{
        const blocks=v.tonnes/FEED_BLOCK_T;
        tT+=v.tonnes;tL+=v.loads;tB+=blocks;
        html+=`<tr><td>${escapeHtml(v.label)}</td><td class="num">${fmtFeed(v.tonnes*1000)}</td><td class="num">${v.loads}</td><td class="num">${fmtBlocks(blocks)}</td></tr>`;
      });
      html+=`<tr class="total-row"><td>Total</td><td class="num">${fmtFeed(tT*1000)}</td><td class="num">${tL}</td><td class="num">${fmtBlocks(tB)}</td></tr></tbody></table></section>`;
    }
  }

  /* Silo Status */
  html+=`<section><h2>Silo Status</h2><div class="rpt-silo-grid">`;
  [1,2,3,4].forEach(g=>{
    const latest=latestReading(g);
    const bal=currentBalanceKg(g);
    const lo=projectedLeftoverForGroup(g);
    html+=`<div class="rpt-silo-block"><div class="rpt-silo-title">${pairLabel(g)}</div>`;
    if(latest){
      const s1=latest.silo1Rings==null?'off':latest.silo1Rings+'r';
      const s2=latest.silo2Rings==null?'off':latest.silo2Rings+'r';
      const s3=latest.silo3Rings==null?'off':latest.silo3Rings+'r';
      html+=`<div class="rpt-shed-line">Last reading: ${fmtShort(dateOnly(latest.date))}</div>
        <div class="rpt-shed-line">Rings: S1 ${s1} · S2 ${s2} · S3 ${s3}</div>
        <div class="rpt-shed-line">Reading total: ${fmtFeed(readingTotalKg(latest))}</div>
        <div class="rpt-shed-line">Projected today: ${bal!=null?fmtFeed(bal):'—'}</div>
        <div class="rpt-shed-line">Leftover at cleanout: ${lo&&lo.balance!=null?fmtFeed(lo.balance):'—'}</div>`;
    } else {
      html+=`<div class="rpt-shed-line" style="font-style:italic;">No silo reading recorded.</div>`;
    }
    html+=`</div>`;
  });
  html+=`</div></section>`;

  /* Per-Shed Detail */
  html+=`<section><h2>Per-Shed Detail</h2>`;
  farmData.sheds.forEach(shed=>{
    const grp=Math.floor((shed.id-1)/2)+1;
    const pred=computePredictions(shed,grp);
    if(!shed.placementDate){
      html+=`<div class="rpt-shed"><div class="rpt-shed-title">Shed ${shed.id}</div><div class="rpt-notplaced">Not placed this batch.</div></div>`;
      return;
    }
    const age=ageInDays(shed,now);
    const live=liveAtStartOfDay(shed,now);
    const mortPct=shed.initialPopulation>0?(Number(shed.mortality||0)/shed.initialPopulation)*100:0;
    const livPct=100-mortPct;
    const chickG=Math.round(shedChickWeight(shed)*1000);
    const customFeedStr=`${shedFeedPct(shed)}% of Ross intake`;
    html+=`<div class="rpt-shed">
      <div class="rpt-shed-title">Shed ${shed.id}</div>
      <div class="rpt-shed-line">Placed: <strong>${shed.initialPopulation.toLocaleString()}</strong> birds · Placement: ${fmtShort(shed.placementDate)} · Age ${age}d</div>
      <div class="rpt-shed-line">Live: <strong>${live.toLocaleString()}</strong> · Mortality: ${Number(shed.mortality||0).toLocaleString()} (${mortPct.toFixed(2)}%) · Livability: ${livPct.toFixed(2)}%</div>
      <div class="rpt-shed-line">Chick weight: ${chickG} g · Feed intake: ${escapeHtml(customFeedStr)}</div>`;
    const hasGrid=TARGET_DAYS.some(d=>shed.targetCurve&&shed.targetCurve[d]>0);
    const hasSamples=(shed.inYardSamples||[]).length>0;
    if(hasGrid||hasSamples){
      html+=`<div class="rpt-shed-sub">In-Yard Readings</div><table class="rpt-shed-table">
        <thead><tr><th>Day</th><th class="num">Weight</th><th>Source</th></tr></thead><tbody>`;
      TARGET_DAYS.forEach(day=>{
        const v=shed.targetCurve&&shed.targetCurve[day];
        if(v!=null&&Number(v)>0)html+=`<tr><td>Day ${day}</td><td class="num">${Number(v).toFixed(3)} kg</td><td>Shed scale</td></tr>`;
      });
      (shed.inYardSamples||[]).forEach(x=>{
        const a=sampleAge(shed,x);
        html+=`<tr><td>Day ${a}</td><td class="num">${x.avgWeightKg.toFixed(3)} kg</td><td>${x.isOfficial?'Plant weight':'Shed scale'} (extra reading)</td></tr>`;
      });
      html+=`</tbody></table>`;
    }
    const fit=getShedGompertzFit(shed);
    if(fit){
      const nGrid=TARGET_DAYS.filter(d=>shed.targetCurve&&shed.targetCurve[d]>0).length;
      const nCustom=(shed.inYardSamples||[]).length;
      html+=`<div class="rpt-shed-line" style="margin-top:5px;"><strong>AI Growth Curve:</strong> Active — based on chick weight + ${nGrid} check-day reading${nGrid===1?'':'s'}${nCustom>0?' + '+nCustom+' extra reading'+(nCustom===1?'':'s'):''}.</div>`;
    } else if(hasGrid||hasSamples){
      html+=`<div class="rpt-shed-line" style="margin-top:5px;"><strong>Growth Curve:</strong> Adjusted standard (not enough readings for AI fit).</div>`;
    } else {
      html+=`<div class="rpt-shed-line" style="margin-top:5px;"><strong>Growth Curve:</strong> Standard Ross 308 (no shed readings).</div>`;
    }
    const pickups=computeEffectivePickups(shed);
    if(pickups.length>0){
      html+=`<div class="rpt-shed-sub">Pickups</div><table class="rpt-shed-table">
        <thead><tr><th>#</th><th>Date</th><th class="num">Age</th><th class="num">Birds</th><th class="num">Avg wt</th><th class="num">Total wt</th><th>Type</th></tr></thead><tbody>`;
      pickups.forEach((p,i)=>{
        const a=pickupAge(shed,p);
        const isPred=p.__source==='predicted';
        const avg=pickupAvgKg(p);
        const avgStr=avg!=null?avg.toFixed(3)+' kg':(isPred?'—':'est. '+(p.avgWeightKg||0).toFixed(3)+' kg');
        const totalKg=Number(p.birds)*(avg!=null?avg:(p.avgWeightKg||0));
        const totalStr=totalKg>0?Math.round(totalKg).toLocaleString()+' kg':'—';
        const typeStr=isPred?(p.isFinal?'FINAL (predicted)':'Predicted'):'Actual';
        html+=`<tr><td>#${i+1}</td><td>${fmtShort(p.date)}</td><td class="num">Day ${a}</td><td class="num">${Number(p.birds||0).toLocaleString()}</td><td class="num">${avgStr}</td><td class="num">${totalStr}</td><td>${typeStr}</td></tr>`;
      });
      html+=`</tbody></table>`;
    } else {
      html+=`<div class="rpt-shed-line" style="margin-top:5px;font-style:italic;">No pickups recorded.</div>`;
    }
    html+=`<div class="rpt-shed-sub">Estimates</div>
      <div class="rpt-shed-line">Last pickup avg: <strong>${pred.estFinalALW.toFixed(3)} kg</strong> · ALW (all pickups): <strong>${pred.alw.toFixed(3)} kg</strong> · Avg age: <strong>${pred.avgAge.toFixed(1)} d</strong> · FCR: <strong>${pred.fcr.toFixed(3)}</strong> · Cfcr2.45: <strong>${pred.cfcr.toFixed(3)}</strong> · PIF: <strong>${pred.pif.toFixed(2)}</strong></div>
      <div class="rpt-shed-line">Confidence: ${pred.confidence}% ${confidenceLabel(pred.confidence).label}</div>
    </div>`;
  });
  html+=`</section>`;

  /* Signature + Disclaimer */
  html+=`<div class="rpt-signature">
    <div class="rpt-sig">Grower signature</div>
    <div class="rpt-sig">Date</div>
  </div>
  <div class="rpt-disclaimer">
    Prepared by <strong>Von Mangaron</strong>.<br>
    This report was generated by ProdWise.VM — a personal tool.<br>
    Not an official production record.
  </div>`;

  return html;
}
function generateBatchReport(){
  if(!farmData){showToast('Import Excel first.',true);return;}
  const rpt=ensureReportContainer();
  rpt.innerHTML=buildBatchReportHTML();
  const origTitle=document.title;
  const batchLabel=(predState.batchNumber||(farmData&&farmData.batchNumber)||'').trim();
  const safeBatch=batchLabel?batchLabel.replace(/[^a-z0-9\-]/gi,'-'):'batch';
  const dateStr=new Date().toISOString().slice(0,10);
  document.title=`ProdWise-${safeBatch}-${dateStr}`;
  const restore=()=>{document.title=origTitle;window.removeEventListener('afterprint',restore);};
  window.addEventListener('afterprint',restore);
  setTimeout(()=>{window.print();},150);
  setTimeout(restore,60000);
}

// Session state for the silo sheet: which silos were tapped since it
// opened, and which groups had today's reading created by this session
// (their untouched silos are still yesterday's values carried forward).
let siloModalTouched={1:new Set(),2:new Set(),3:new Set(),4:new Set()};
let siloModalCreatedToday={1:false,2:false,3:false,4:false};
function siloReadToday(g){const latest=latestReading(g);return !!latest&&latest.date===iso(new Date());}
function siloIsCarried(g,n){
  if(!siloReadToday(g))return true;
  return siloModalCreatedToday[g]&&!siloModalTouched[g].has(n);
}
function siloGroupStatusHtml(g){
  const latest=latestReading(g);
  if(!latest)return `<span class="sms-status none">No readings</span>`;
  if(latest.date===iso(new Date())){
    const carried=[1,2,3].filter(n=>siloIsCarried(g,n)).length;
    const t=latest.at?' '+fmtClock(latest.at):'';
    return carried?`<span class="sms-status partial">${3-carried}/3 read${t}</span>`:`<span class="sms-status done">✓ Today${t}</span>`;
  }
  const days=daysBetween(dateOnly(latest.date),new Date());
  return `<span class="sms-status stale">${days===1?'Yesterday':days+'d ago'}${latest.at?' '+fmtClock(latest.at):''}</span>`;
}
function openSiloModal(){
  closeSettingsDrawer();
  siloModalTouched={1:new Set(),2:new Set(),3:new Set(),4:new Set()};
  siloModalCreatedToday={1:false,2:false,3:false,4:false};
  // Open the first group that still needs today's reading.
  const next=[1,2,3,4].find(g=>!siloReadToday(g))||1;
  siloModalOpenGroups={1:false,2:false,3:false,4:false};siloModalOpenGroups[next]=true;
  const m=document.getElementById('siloModal');
  if(m){m.classList.add('open');m.setAttribute('aria-hidden','false');}
  renderSiloModalBody();
}
function closeSiloModal(){
  const m=document.getElementById('siloModal');
  if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}
  render();
}
const SILO_GROUP_SHEDS={1:[1,2],2:[3,4],3:[5,6],4:[7,8]};
const SILO_GROUP_COLORS={
  1:'linear-gradient(135deg,#F0A21A,#8A5300)',
  2:'linear-gradient(135deg,#7C8388,#5E2E22)',
  3:'linear-gradient(135deg,#C9774A,#8F4A28)',
  4:'linear-gradient(135deg,#A89055,#6E5A32)'
};
// Which silos are open: marked on the latest reading, else the app's guess
function openSilosDisplay(g){
  const r=latestReading(g);if(!r)return {set:[],auto:false};
  const m=readingOpenField(r).open;if(m)return {set:m,auto:false};
  const p=siloLevelPlan(g,{until:dateOnly(r.date)});return {set:p?p.start.open:[],auto:true};
}
// Reading sheet: Open | Closed | Held (2026-12-02). Held = feed kept back (last batch's leftover):
// counted as stock for ordering, never eaten until it opens (first Finisher load, or tap Open).
function siloOpenSegHtml(g,n){
  const r=latestReading(g);if(!r)return '<span class="lbl">This silo</span>';
  const held=heldSilosOf(g,r).includes(n);
  const od=openSilosDisplay(g);const on=!held&&od.set.includes(n);const auto=on&&od.auto;
  const st=held?'held':on?'open':nextSiloChoice(g)===n?'next':'closed';
  const b=(k,lbl,tip)=>`<button type="button" class="sos-btn sos-${k}${st===k?' on':''}${k==='open'&&auto?' auto':''}" data-silo-state="${g}|${n}|${k}" aria-pressed="${st===k&&!(k==='open'&&auto)}" title="${escapeAttr(tip)}">${k==='open'&&auto?'Open?':lbl}</button>`;
  return `<span class="silo-open-seg" role="group" aria-label="Silo ${siloNumber(g,n)}: open, next, closed or held">${b('open','Open',auto?'Guessed open — tap to confirm':'The birds are eating from this silo (one or two can be open)')}${b('next','Next','Opens next, when the open silo runs out — tap again to let the app choose (oldest feed first)')}${b('closed','Closed','Has feed, not open yet — opens when the open silo runs out')}${b('held','Held','Feed kept back (e.g. last batch\'s leftover): counted when you order, not eaten until it opens — on the first Finisher load, or tap Open')}</span>`;
}
function setSiloState(g,n,k){
  const r=latestReading(g);if(!r){showToast('Record a silo reading first.',true);return;}
  const held=heldSilosOf(g,r);
  // Next (2026-12-06): which silo opens when the open one runs out. Tap again to clear (the app's own order).
  const setNext=v=>{predState.nextSilo={1:null,2:null,3:null,4:null,...(predState.nextSilo||{}),[g]:v};savePredState();};
  if(k==='next'){
    if(nextSiloChoice(g)===n){setNext(null);delete siloLevelSel[g];schedulePush();render();renderSiloModalBody();showToast(`${pairLabel(g)}: the app picks the next silo again (oldest feed first).`);return;}
    const od=openSilosDisplay(g);
    if(od.set.includes(n)&&!od.auto){showToast(`Silo ${siloNumber(g,n)} is open now — pick a closed silo to open next.`,true);return;}
    const w=nextSiloStarterWarning(g,n);
    if(w&&!confirm(w+'\n\nOpen it next anyway?'))return;
    if(held.includes(n)){r.held=held.filter(x=>x!==n);if(!r.held.length)delete r.held;saveSiloData();}
    // the app had guessed this silo open: the other silo with feed (fewest rings) is the open one instead
    if(od.auto&&od.set.includes(n)){const h=heldSilosOf(g,r);const o=[1,2,3].filter(x=>x!==n&&!h.includes(x)&&ringsToKg(r['silo'+x+'Rings'])>0.5).sort((a,b)=>ringsToKg(r['silo'+a+'Rings'])-ringsToKg(r['silo'+b+'Rings']))[0];if(o){r.open=[o];saveSiloData();}}
    setNext(n);delete siloLevelSel[g];schedulePush();render();renderSiloModalBody();
    showToast(`Silo ${siloNumber(g,n)} opens next, when the open silo runs out.`);return;
  }
  if(nextSiloChoice(g)===n)setNext(null);
  if(k==='held'){
    if(ringsToKg(r['silo'+n+'Rings'])<=0.5){showToast('An empty silo can\'t be held.',true);return;}
    r.held=[...new Set([...held,n])].sort();
    if(Array.isArray(r.open)){r.open=r.open.filter(x=>x!==n);if(!r.open.length)delete r.open;}
    delete siloLevelSel[g];saveSiloData();schedulePush();render();renderSiloModalBody();
    showToast(`Silo ${siloNumber(g,n)} held: counted as stock, not eaten until it opens.`);return;
  }
  if(held.includes(n)){r.held=held.filter(x=>x!==n);saveSiloData();}
  setSiloOpen(g,n,k==='open');
  if(held.includes(n)){delete siloLevelSel[g];schedulePush();render();renderSiloModalBody();}
}
// Picking the starter silo as Next close to the next batch: a warning, never a block (2026-12-06)
function nextSiloStarterWarning(g,n){
  if(starterSiloOf(g)!==n)return '';const win=starterWindowStart(g);const today=dateOnly(new Date());
  if(!win||today<win)return '';const co=pairCleanoutDate(g);
  return `Silo ${siloNumber(g,n)} is the starter silo for the next batch${co?` (clean-out ${fmtShortNoYear(co)}, next chicks about a week later)`:''}. Opening it now means it must still empty and be ready for the next Starter — check the feed timing.`;
}
// What a held silo holds: the feed type of the last load booked into it (else "leftover feed")
function heldFeedLabel(g,n){
  const t=dateOnly(new Date());const l=farmLoads.filter(x=>x.date&&dateOnly(x.date)<=t&&Number(x.splitKg&&x.splitKg[g])>0&&loadSilosFor(x,g).includes(n)).sort((a,b)=>dateOnly(b.date)-dateOnly(a.date))[0];
  return l&&l.feedType?'Leftover '+feedTypeLabel(l.feedType).toLowerCase():'Leftover feed';
}
function setSiloOpen(g,n,want){const od=openSilosDisplay(g);const on=od.set.includes(n);if(on===want&&!(want&&od.auto))return;toggleSiloOpen(g,n);}
// Toggle a silo open/closed on the latest reading (one or two can be open)
function toggleSiloOpen(g,n){
  const r=latestReading(g);if(!r){showToast('Record a silo reading first.',true);return;}
  const od=openSilosDisplay(g);let cur=od.auto?[]:od.set.slice();
  if(od.auto&&od.set.includes(n)){cur=[n];}
  else cur=cur.includes(n)?cur.filter(x=>x!==n):[...cur,n];
  if(cur.length>2){showToast('At most two silos open at once.',true);return;}
  if(cur.length)r.open=cur.sort();else delete r.open;
  delete siloLevelSel[g];
  saveSiloData();schedulePush();render();renderSiloModalBody();
}
function siloRowHtml(g,n){
  const latest=latestReading(g);
  const rings=latest?latest[`silo${n}Rings`]:null;
  const isOff=(rings===null||rings===undefined||rings==='');
  const kg=ringsToKg(rings);
  const totalStr=isOff?'Off':fmtFeed(kg);
  const carried=latest&&siloIsCarried(g,n);
  // A carried value comes from the last reading before today.
  const todayIso=iso(new Date());
  const prior=readingsSorted(g).filter(r=>r.date<todayIso).pop();
  const fromDate=prior?dateOnly(prior.date):null;
  const fromLbl=carried&&fromDate?`<span class="sms-silo-from">from ${fromDate.getDate()} ${fromDate.toLocaleString('en',{month:'short'})}</span>`:(siloModalTouched[g].has(n)?'<span class="sms-silo-saved">✓ Saved</span>':'');
  const ringBtns=[0,1,2,3,4,5].map(r=>
    `<button type="button" class="sms-ring-btn${r===rings?' active':''}" data-sms-group="${g}" data-sms-silo="${n}" data-sms-ring="${r}" aria-pressed="${r===rings}" aria-label="Silo ${siloNumber(g,n)} at ${r} rings, ${fmtFeed(ringsToKg(r),0)}"><span class="sms-ring-n">${r}</span><span class="sms-ring-t">${fmtFeedCompact(ringsToKg(r))}</span></button>`
  ).join('');
  const isHeld=!!latest&&!isOff&&heldSilosOf(g,latest).includes(n);
  const rel=isHeld?heldReleaseDay(g,latest):null;
  // Open silo: the day it runs empty, and which silo opens then (2026-12-06)
  let nextTag='',emptyLine='';
  if(latest&&!isOff&&!isHeld){
    const picked=nextSiloChoice(g);let p=null;try{p=siloLevelPlan(g,{until:addDays(new Date(),45)});}catch(e){}
    const od=openSilosDisplay(g);
    if(picked===n)nextTag='<span class="silo-next-tag" title="You picked this silo to open next">Next</span>';
    else if(!picked&&p&&p.start.next===n&&!od.set.includes(n))nextTag='<span class="silo-next-tag auto" title="The app opens this silo next (oldest feed first). Tap Next on another silo to change it.">Next · auto</span>';
    if(od.set.includes(n)){const so=(openSiloOutlook(g).silos||{})[n]||{};const eb=so.date;const nx=p?p.start.next:null;const ld=so.loads||[];
      // what the date counts (2026-12-06): the loads booked into this silo before it empties, and the day without them
      const cnt=ld.length?`<span class="sms-eb-loads">Counts ${ld.length===1?'the load':ld.length+' loads'} going into it: ${ld.map(x=>`${escapeHtml(fmtShortNoYear(x.date))} +${fmtFeedCompact(x.kg)}`).join(', ')}.${so.dateNoLoads?` Without ${ld.length===1?'it':'them'}: empty by ${escapeHtml(fmtShortNoYear(so.dateNoLoads))}.`:''}</span>`:'';
      emptyLine=`<div class="sms-empty-by" title="From this reading, the loads booked into each silo and the birds' daily feed for their age"><span>${eb?`Empty by <b>${escapeHtml(fmtShortNoYear(eb))}</b>`:'Lasts 45+ days'}${eb&&nx&&nx!==n?` · then Silo ${siloNumber(g,nx)} opens`:''}</span>${cnt}</div>`;}
  }
  const heldNote=isHeld?`<div class="sms-held-note">Held: counted as stock when you order, but the birds don't eat from it. ${rel?`Opens by itself on ${escapeHtml(fmtShortNoYear(rel))} (first Finisher load), or tap Open.`:'Tap Open when you start using it.'}</div>`:'';
  // Compact card (2026-12-06, approved mockup): name + tags + tonnes, one row of ring buttons, Open | Next | Closed | Held
  const isOpenNow=!!latest&&!isOff&&!isHeld&&openSilosDisplay(g).set.includes(n);
  const ringRow=['off',0,1,2,3,4,5].map(r=>{const off=r==='off';const on=off?isOff:r===rings;
    return `<button type="button" class="sms-ring-btn${off?' sms-ring-off':''}${on?' active':''}" data-sms-group="${g}" data-sms-silo="${n}" data-sms-ring="${r}" aria-pressed="${on}" title="${off?'Silo off (empty, not in use)':r+' ring'+(r===1?'':'s')+' = '+fmtFeed(ringsToKg(r),0)}" aria-label="Silo ${siloNumber(g,n)} ${off?'off':'at '+r+' rings, '+fmtFeed(ringsToKg(r),0)}">${off?'Off':r}</button>`;}).join('');
  return `<div class="sms-silo-row sms-card${carried?' carried':''}${isHeld?' held':''}${isOpenNow?' is-open':''}" id="smsRow-${g}-${n}">
    <div class="sms-silo-head"><span class="sms-silo-name">Silo ${siloNumber(g,n)}</span>${starterSiloOf(g)===n?'<span class="silo-starter-tag">Starter</span>':''}${nextTag}${isHeld?`<span class="silo-held-tag" title="Held silo">${SVG_LOCK}${escapeHtml(heldFeedLabel(g,n))}</span>`:''}${fromLbl}<span class="sms-silo-total${isOff?' off':''}">${totalStr}</span></div>
    <div class="sms-ring-group" role="group" aria-label="Silo ${siloNumber(g,n)} rings">${ringRow}</div>
    ${isOff?'':`<div class="sms-state-row">${siloOpenSegHtml(g,n)}</div>`}${emptyLine}${heldNote}
  </div>`;
}
function renderSiloModalBody(){
  const body=document.getElementById('siloBody');if(!body)return;
  let grandTotalKg=0;
  const groupsHtml=[1,2,3,4].map(g=>{
    const latest=latestReading(g);
    const totalKg=latest?readingTotalKg(latest):0;
    grandTotalKg+=totalKg;
    const shedsLabel=`Sheds ${SILO_GROUP_SHEDS[g].join(' & ')}`;
    const isOpen=siloModalOpenGroups[g]===true;
    const silosHtml=[1,2,3].map(n=>siloRowHtml(g,n)).join('');
    const nextBtn=g<4
      ?`<button type="button" class="sms-next-btn" data-sms-next="${g+1}">Next: ${pairLabel(g+1)} →</button>`
      :`<button type="button" class="sms-next-btn" data-sms-finish>Finish</button>`;
    return `<div class="sms-group-section${isOpen?' open':''}" data-sms-section="${g}">
      <div class="sms-pair-head"><span class="sms-group-name">${pairLabel(g)}</span><span class="sms-group-total" id="smsGroupTotal-${g}">${fmtFeed(totalKg)}</span><span class="sms-status-wrap" id="smsStatus-${g}">${siloGroupStatusHtml(g)}</span>${sameReadingBtnHtml(g)}</div>
      <div class="sms-group-body"><div id="smsSilos-${g}" class="sms-silos">${silosHtml}</div>${smsComingHtml(g)}${deliveryInQuestionHtml(g)}${nextBtn}</div>
    </div>`;
  }).join('');
  const tabs=`<div class="sms-tabs" role="tablist" aria-label="Pair">${[1,2,3,4].map(g=>smsTabHtml(g)).join('')}</div>`;
  body.innerHTML=`<div class="sms-date-bar">
      <div class="sms-date-main"><span class="sms-date-label">Recording for</span><span class="sms-date-value">${fmtShort(new Date())}</span></div>
      ${readTimeToggleHtml()}
      <span class="sms-date-hint">${siloReadTime()==='am'?`Morning = stock <strong>before</strong> today's feeding${deliveryTimingEarly()?', after an early delivery':' and delivery'}`:'Evening = stock at <strong>end of day</strong>, after today\'s delivery'} · tap the ring level for each silo · saves instantly</span>
    </div>
    ${siloSettingsBarHtml()}
    ${tabs}
    ${groupsHtml}
    <div class="sms-grand-total"><span class="sms-gt-label">Total feed on hand</span><span class="sms-gt-value" id="smsGrandTotal">${fmtFeed(grandTotalKg)}</span></div>
    <div class="sms-actions"><button type="button" class="sms-done-btn" id="siloModalDone">✓ Done</button></div>`;
  if(body.dataset.bound)return;
  body.dataset.bound='1';
  // Delegated so re-rendered rows keep working.
  body.addEventListener('click',e=>{
    const btn=e.target.closest('[data-sms-ring]');
    if(btn){
      const g=Number(btn.dataset.smsGroup),n=Number(btn.dataset.smsSilo),raw=btn.dataset.smsRing;
      if(raw==='off')setSiloRingFromModal(g,n,null);
      else{
        const r=Number(raw);
        const latest=latestReading(g);
        const current=latest?latest[`silo${n}Rings`]:null;
        // Tapping the already-lit level on a silo that was read this
        // session turns it off; on a carried-forward value it confirms it.
        if(current===r&&!siloIsCarried(g,n))setSiloRingFromModal(g,n,null);
        else setSiloRingFromModal(g,n,r);
      }
      return;
    }
    const same=e.target.closest('[data-same-reading]');
    if(same){const g=Number(same.dataset.sameReading);if(copyLastSiloReading(g)){[1,2,3].forEach(n=>siloModalTouched[g].add(n));renderSiloModalBody();scheduleRender(120);}return;}
    const tog=e.target.closest('[data-sms-toggle]');
    if(tog){toggleSiloGroup(Number(tog.dataset.smsToggle));return;}
    const nx=e.target.closest('[data-sms-next]');
    if(nx){const g=Number(nx.dataset.smsNext);[1,2,3,4].forEach(x=>toggleSiloGroup(x,x===g));body.querySelector(`[data-sms-section="${g}"]`)?.scrollIntoView({behavior:'smooth',block:'start'});return;}
    if(e.target.closest('[data-sms-finish]')||e.target.closest('#siloModalDone')){closeSiloModal();return;}
  });
  body.addEventListener('keydown',e=>{
    const tog=e.target.closest('[data-sms-toggle]');
    if(tog&&(e.key==='Enter'||e.key===' ')){e.preventDefault();toggleSiloGroup(Number(tog.dataset.smsToggle));}
  });
}
// Loads still to come for a pair and which silo each goes into (2026-12-06): from the silo plan, so a load with no silo
// picked shows where the app expects it to go
function smsComingHtml(g){
  let o=null;try{o=openSiloOutlook(g);}catch(e){}const list=o?o.coming.slice(0,4):[];if(!list.length)return '';
  const rows=list.map(c=>`<li><span class="sms-cm-d">${escapeHtml(fmtShortNoYear(c.date))}</span><span class="sms-cm-t">${c.feedType?escapeHtml(feedTypeLabel(c.feedType))+' ':''}${fmtFeedCompact(c.kg)}</span><span class="sms-cm-into">→ ${c.into.map(x=>`Silo ${siloNumber(g,x.silo)}${c.into.length>1?' '+fmtFeedCompact(x.kg):''}${x.spill?' (overflow)':x.set?'':' (app\'s pick)'}`).join(', then ')}</span></li>`).join('');
  return `<div class="sms-coming"><span class="sms-cm-h">Loads coming · where they go</span><ul>${rows}</ul></div>`;
}
// Pair tabs (2026-12-06): one pair at a time; each tab says whether today's reading is in
function smsTabHtml(g){const on=siloModalOpenGroups[g]===true,read=siloReadToday(g);return `<button type="button" class="sms-tab${on?' on':''}${read?' read':''}" role="tab" aria-selected="${on}" data-sms-next="${g}" data-sms-tab="${g}" title="${escapeAttr(pairLabel(g))}"><b>${SILO_GROUP_SHEDS[g].join('–')}</b><span>${read?'Read':'To read'}</span></button>`;}
function refreshSmsTabs(){const body=document.getElementById('siloBody');if(!body)return;body.querySelectorAll('[data-sms-tab]').forEach(t=>{t.outerHTML=smsTabHtml(Number(t.dataset.smsTab));});}
function toggleSiloGroup(g,force){
  if(!Number.isFinite(g))return;
  siloModalOpenGroups[g]=force===undefined?!siloModalOpenGroups[g]:force;
  const body=document.getElementById('siloBody');if(!body)return;
  const section=body.querySelector(`[data-sms-section="${g}"]`);
  if(section)section.classList.toggle('open',siloModalOpenGroups[g]);
  const head=body.querySelector(`[data-sms-toggle="${g}"]`);
  if(head)head.setAttribute('aria-expanded',siloModalOpenGroups[g]?'true':'false');
  refreshSmsTabs();
  // Desktop: a pair page behind the window follows the pair being read
  if(siloModalOpenGroups[g]&&/^g[1-4]$/.test(activeTab)&&activeTab!=='g'+g&&window.matchMedia('(min-width:769px)').matches){activeTab='g'+g;render();}
}
function setSiloRingFromModal(group,siloNum,rings){
  if(!siloData[group])siloData[group]={readings:[],deliveries:[]};
  const s=siloData[group];
  const todayIso=iso(new Date());
  let reading=s.readings.find(r=>r.date===todayIso);
  if(!reading){
    const prev=s.readings.length?s.readings[s.readings.length-1]:null;
    reading={date:todayIso,silo1Rings:prev?prev.silo1Rings:null,silo2Rings:prev?prev.silo2Rings:null,silo3Rings:prev?prev.silo3Rings:null};
    s.readings.push(reading);
    s.readings.sort((a,b)=>a.date.localeCompare(b.date));
    siloModalCreatedToday[group]=true;
  }
  reading[`silo${siloNum}Rings`]=(rings===null)?null:normalizeRing(rings);
  reading.time=siloReadTime();
  logSiloReading(group,reading);
  siloModalTouched[group].add(siloNum);
  saveSiloData();schedulePush();
  scheduleRender(120); // the page behind the window shows the new feed balance
  if(feedCompareState.modalOpen){clearTimeout(window.__cmpT);window.__cmpT=setTimeout(()=>{try{renderCompareModalBody();}catch(e){}},120);}
  try{navigator.vibrate&&navigator.vibrate(12);}catch(e){}
  // Refresh just this group's rows, status and totals.
  const silos=document.getElementById(`smsSilos-${group}`);
  if(silos)silos.innerHTML=[1,2,3].map(n=>siloRowHtml(group,n)).join('');
  const st=document.getElementById(`smsStatus-${group}`);
  if(st)st.innerHTML=siloGroupStatusHtml(group);
  refreshSmsTabs();
  const gTotalEl=document.getElementById(`smsGroupTotal-${group}`);
  if(gTotalEl){
    const latest=latestReading(group);
    gTotalEl.textContent=fmtFeed(latest?readingTotalKg(latest):0);
  }
  let totalKg=0;
  [1,2,3,4].forEach(g=>{const latest=latestReading(g);if(latest)totalKg+=readingTotalKg(latest);});
  const gtEl=document.getElementById('smsGrandTotal');
  if(gtEl)gtEl.textContent=fmtFeed(totalKg);
}

/* ---------- Main render ---------- */

// ---------- Current batch window (same content in ProdWise, CluckWise and the Viewer's Batch page) ----------
function biD(k){ const p = String(k).slice(0,10).split('-').map(Number); return new Date(p[0], p[1]-1, p[2]); }
function biDays(a, b){ return Math.round((biD(b) - biD(a)) / 86400000); }
function biFmt(k, o){ return biD(k).toLocaleDateString(undefined, o || { day:'numeric', month:'short' }); }
function biEsc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c=> ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
function biInt(n){ return Math.round(n).toLocaleString(); }
// x = { number, start, end, today, sheds:[{name, placement, cleanout}], birds:'loading'|null|{placed,now,picked,mort,pct,updated}, events:'loading'|null|[{name,date,color,batchNumber}] }
function batchInfoHtml(x){
  const total = Math.max(1, biDays(x.start, x.end));
  const ended = x.today > x.end;
    const day = Math.min(total, Math.max(0, biDays(x.start, x.today)));
  const left = Math.max(0, biDays(x.today, x.end));
  const pct = Math.min(100, Math.round(day / total * 100));
  let h = `<div class="bi-hero"><div class="bi-hero-top"><span class="bi-chip">Batch #${biEsc(x.number)}</span><span class="bi-left">${ended ? 'Ended' : left ? left + ' day' + (left === 1 ? '' : 's') + ' left' : 'Last day'}</span></div>
    <div class="bi-day">Day ${day}<small> of ${total}</small></div>
    <div class="bi-bar"><span style="width:${pct}%"></span></div>
    <div class="bi-dates"><span>Placed ${biFmt(x.start, { day:'numeric', month:'short', year:'numeric' })}</span><span>Clean-out ${biFmt(x.end, { day:'numeric', month:'short', year:'numeric' })}</span></div></div>`;
  if(x.birds === 'loading') h += `<div class="bi-note">Loading bird numbers…</div>`;
  else if(!x.birds) h += `<div class="bi-note">Bird numbers aren't available for this batch yet.</div>`;
  else {
    const b = x.birds;
    h += `<div class="bi-stats">
      <div class="bi-tile"><span class="bi-tl">Birds placed</span><span class="bi-tv">${biInt(b.placed)}</span><span class="bi-ts">at placement</span></div>
      <div class="bi-tile"><span class="bi-tl">Birds now</span><span class="bi-tv">${biInt(b.now)}</span><span class="bi-ts">${b.picked ? biInt(b.picked) + ' picked up' : 'on the farm'}</span></div>
        <div class="bi-tile bi-after"><span class="bi-tl">After pickups this week</span><span class="bi-tv">${biInt(b.afterWeek != null ? b.afterWeek : b.now)}</span><span class="bi-ts">${b.weekPick ? '−' + biInt(b.weekPick) + ' · ' + b.weekDays.map(d=> biFmt(d, { weekday:'short' })).join(', ') : 'no pickups booked'}</span></div>
      <div class="bi-tile bi-mort"><span class="bi-tl">Mortality</span><span class="bi-tv">${b.pct.toFixed(1)}%</span><span class="bi-ts">${biInt(b.mort)} birds${b.updated ? ' · updated ' + biFmt(b.updated) : ''}</span></div></div>`;
  }
  const sheds = (x.sheds || []).filter(s=> s.placement);
  if(sheds.length){
    h += `<div class="bi-sec">Shed age &amp; clean-out</div><div class="bi-table"><div class="bi-tr bi-th"><span>Shed</span><span>Age</span><span class="bi-num">Now</span><span class="bi-num" title="Birds left once this week's pickups (next 7 days, from the kill sheet) are done"><span class="bi-lg">After this week</span><span class="bi-sm">After</span></span><span class="bi-num">Clean-out</span></div>`;
    sheds.forEach(s=>{
      const co = s.cleanout || x.end, done = x.today > co, notYet = x.today < s.placement;
      const coLeft = biDays(x.today, co);
      h += `<div class="bi-tr${done ? ' done' : ''}"><span class="bi-s">${biEsc(s.name)}</span><span class="bi-a">${done ? '✓' : notYet ? '—' : 'Day ' + biDays(s.placement, x.today)}</span>${biShedBirdsCell(x, s, done)}<span class="bi-o"><b>${biFmt(co)}</b><small>${done ? 'Cleaned out' : coLeft + ' day' + (coLeft === 1 ? '' : 's') + ' left'}</small></span></div>`;
    });
    h += `</div>`;
  }
  h += `<div class="bi-sec">Audits &amp; events</div>`;
  if(x.events === 'loading') h += `<div class="bi-note">Loading audits…</div>`;
  else if(!x.events) h += `<div class="bi-note">Audits and events show here from Tasks.</div>`;
  else {
    const up = x.events.filter(e=> e.date >= x.today).sort((a,b)=> a.date.localeCompare(b.date)).slice(0, 8);
    if(!up.length) h += `<div class="bi-note">No audits or events coming up.</div>`;
    up.forEach(e=>{
      const d = biDays(x.today, e.date);
      h += `<div class="bi-ev"><span class="bi-dot" style="background:${biEsc(e.color || '#888')}"></span><span class="bi-ev-t"><b>${biEsc(e.batchNumber ? e.name + ' · #' + e.batchNumber : e.name)}</b><small>${biFmt(e.date, { weekday:'short', day:'numeric', month:'short' })}</small></span><span class="bi-when">${d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : 'in ' + d + ' days'}</span></div>`;
    });
  }
  return h;
}
// Shed row: birds now, and after the coming week's kill-sheet pickups (matched by shed number)
function biShedBirdsCell(x, s, done){
  const ps = x.birds && x.birds !== 'loading' && x.birds.perShed;
  const m = String(s.name || '').match(/\d+/); const b = ps && m ? ps[String(Number(m[0]))] : null;
  if(!b || done) return '<span class="bi-num bi-b">—</span><span class="bi-num bi-b">—</span>';
  return `<span class="bi-num bi-b"><b>${biInt(b.now)}</b></span><span class="bi-num bi-b${b.week ? ' has-pick' : ''}"><b>${biInt(b.after)}</b>${b.week ? `<small>−${biInt(b.week)}</small>` : ''}</span>`;
}
function biBirdStats(sheds, today){
  let placed = 0, mort = 0, picked = 0, updated = '', weekPick = 0;
  // The coming week (next 7 days, the kill sheet's week): pickups entered from the kill sheet — never predicted ones
  const t0 = new Date(today + 'T00:00:00'), sun = biKey(new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + 7));
  const weekDays = new Set();
  const perShed = {};
  (sheds || []).forEach((sh, i)=>{
    const sp = Number(sh.initialPopulation) || 0, sm = Number(sh.mortality) || 0; let sPick = 0, sWeek = 0;
    placed += sp;
    mort += sm;
    (sh.pickups || []).forEach(p=>{ const d = p ? biNorm(p.date) : ''; const n = Number(p && p.birds) || 0; if(d && d <= today){ picked += n; sPick += n; } else if(d && d <= sun && n > 0){ weekPick += n; sWeek += n; weekDays.add(d); } });
    const sNow = Math.max(0, sp - sm - sPick);
    if(sp) perShed[String(sh.id != null ? sh.id : i + 1)] = { now: sNow, week: sWeek, after: Math.max(0, sNow - sWeek) };
    const u = biNorm(sh.mortalityUpdatedAt);
    if(u > updated) updated = u;
  });
  if(!placed) return null;
  const now = Math.max(0, placed - mort - picked);
  return { placed, mort, picked, now, pct: mort / placed * 100, updated, weekPick, afterWeek: Math.max(0, now - weekPick), weekDays: [...weekDays].sort(), perShed };
}
// Dates arrive as 'YYYY-MM-DD' or full ISO times saved in UTC: read them as the local calendar day
function biNorm(v){ if(!v) return ''; if(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v; const d = new Date(v); return isNaN(d) ? '' : biKey(d); }
function biKey(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }

let batchInfoOpen=false;
const biEventsCache={at:0,v:undefined};
async function biLoadEvents(){
  if(!syncFarmName)return null;
  if(biEventsCache.v!==undefined&&Date.now()-biEventsCache.at<600000)return biEventsCache.v;
  let v=null;
  for(const name of [...new Set([syncFarmName,syncFarmName.toLowerCase()])]){
    try{const res=await fetch(`${SYNC_WORKER_URL}/?farm=${encodeURIComponent(name)}&repo=${encodeURIComponent(SYNC_REPO)}`);if(!res.ok)continue;
      const j=await res.json();const ev=j&&j.data&&Array.isArray(j.data.events)?j.data.events:null;
      if(ev){v=ev.filter(e=>e&&e.date&&e.name).map(e=>({name:e.name,date:String(e.date).slice(0,10),color:e.color,batchNumber:e.batchNumber}));break;}}catch(e){}
  }
  biEventsCache.at=Date.now();biEventsCache.v=v;return v;
}
function batchInfoForProdwise(){
  if(!farmData)return null;
  const sheds=(farmData.sheds||[]).map((s,i)=>({name:String(s.id||i+1),placement:s.placementDate?iso(s.placementDate):'',cleanout:s.cleanoutDate?iso(s.cleanoutDate):''}));
  const placed=sheds.map(s=>s.placement).filter(Boolean).sort();
  if(!placed.length)return null;
  const start=placed[0];
  const ends=sheds.map(s=>s.cleanout).filter(Boolean).sort();
  const end=ends.length?ends[ends.length-1]:iso(addDays(dateOnly(start),56));
  sheds.forEach(s=>{if(!s.cleanout)s.cleanout=end;});
  const birds=biBirdStats(farmData.sheds,iso(new Date()));
  // Same figures as the dashboard: birds on hand from the shed model, picked up from logged pickups
  // Birds now = the dashboard's shed model; picked up = pickups up to today; after this week = now − the coming week's kill-sheet pickups
  if(birds){const td=dateOnly(new Date());birds.now=(farmData.sheds||[]).reduce((t,x)=>t+liveAtStartOfDay(x,td),0);birds.afterWeek=Math.max(0,birds.now-birds.weekPick);(farmData.sheds||[]).forEach(x=>{const k=String(x.id);const b=birds.perShed&&birds.perShed[k];if(b){b.now=liveAtStartOfDay(x,td);b.after=Math.max(0,b.now-b.week);}});}
  return {number:predState.batchNumber||farmData.batchNumber||'—',start,end,today:iso(new Date()),sheds,birds,events:'loading'};
}
function openBatchInfoModal(){
  const info=batchInfoForProdwise();
  const m=document.getElementById('batchInfoModal'),body=document.getElementById('batchInfoBody');if(!m||!body)return;
  body.innerHTML=info?batchInfoHtml(info):'<div class="bi-note">Add placement dates to your sheds to see the batch details.</div>';
  batchInfoOpen=true;m.classList.add('open');m.setAttribute('aria-hidden','false');
  if(info)biLoadEvents().then(ev=>{info.events=ev;if(batchInfoOpen)body.innerHTML=batchInfoHtml(info);});
}
function closeBatchInfoModal(){
  batchInfoOpen=false;const m=document.getElementById('batchInfoModal');if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}
}

// Reading sheet, morning + a delivery today: is that load already in the silos?
function deliveryInQuestionHtml(g){
  if(siloReadTime()!=='am')return '';
  const today=dateOnly(new Date());const kg=deliveriesKgOn(g,today);if(!(kg>0))return '';
  const r=(siloData[g]&&siloData[g].readings||[]).find(x=>x.date===iso(today));
  // Answer: today's reading, else the Received tick on today's loads, else the farm's usual timing
  const tl=todaysLoadsFor(g),known=tl.filter(l=>typeof l.received==='boolean'||l.actualKg!=null);
  const asked=r&&typeof r.deliveryIn==='boolean'?r.deliveryIn:known.length?known.some(loadReceived):deliveryTimingEarly();
  // The booked silos say it can't be in yet (2026-12-02): No, whatever was tapped
  const cant=!!r&&(readingCantHoldDayLoad(r,g)||readingBookedSilosCantHold(r,g));
  const must=!!r&&!cant&&readingMustHoldDayLoad(r,g);   // the silos went up: it's in, whatever was tapped (2026-12-22)
  const yes=must||(asked&&!cant);
  const types=[...new Set(tl.map(l=>l.feedType).filter(Boolean))].map(t=>feedTypeLabel(t).toLowerCase()).join(' + ');
  const silos=[...new Set(tl.flatMap(l=>loadSilosFor(l,g)))];
  const into=silos.length?` is booked into <b>${silos.map(n=>'Silo '+siloNumber(g,n)).join(', then ')}</b>.`:'.';
  const noLine=silos.length?`No: the app adds it to ${silos.map(n=>'Silo '+siloNumber(g,n)).join(', then ')} (up to ${fmtFeed(SILO_CAP_KG,0)} each) when the truck comes.`:'No: the app adds it after this reading.';
  const why=cant?`<div class="sms-delin-why">${silos.length?`Silo ${silos.map(n=>siloNumber(g,n)).join(' + ')} didn't go up since the last reading`:'This reading is lower than the load'}, so the ${fmtFeed(kg)} isn't in yet. The app keeps it out of this reading.</div>`:must?`<div class="sms-delin-why">The silos went up since the last reading, so the ${fmtFeed(kg)} is already in. The app doesn't add it again.</div>`:'';
  return `<div class="sms-delin" role="group" aria-label="Today's delivery"><span class="sms-delin-ic">${SVG_TRUCK}</span><div class="sms-delin-main"><span class="sms-delin-q">Today's ${fmtFeed(kg)}${types?' '+escapeHtml(types):''}${into} Already in the silo?</span><span class="ss-seg"><button type="button" class="ss-seg-btn${yes?' active':''}" data-delin="${g}" data-val="1" aria-pressed="${yes}" title="The truck came before you read the rings"${cant?' disabled':''}>Yes</button><button type="button" class="ss-seg-btn${yes?'':' active'}" data-delin="${g}" data-val="0" aria-pressed="${!yes}" title="The truck comes after this reading"${must?' disabled':''}>No, comes later</button></span>${must?'':`<div class="sms-delin-hint">${noLine}</div>`}${why}</div></div>`;
}
function setDeliveryIn(g,val){
  const todayIso=iso(new Date());const s=siloData[g]=siloData[g]||{readings:[],deliveries:[]};
  let r=s.readings.find(x=>x.date===todayIso);
  if(!r){const prev=s.readings.length?s.readings[s.readings.length-1]:null;r={date:todayIso,silo1Rings:prev?prev.silo1Rings:null,silo2Rings:prev?prev.silo2Rings:null,silo3Rings:prev?prev.silo3Rings:null,time:siloReadTime()};s.readings.push(r);s.readings.sort((a,b)=>a.date.localeCompare(b.date));}
  r.deliveryIn=!!val;
  // Same answer on the Feed loads Received tick for today's loads to this pair
  todaysLoadsFor(g).forEach(l=>{if(!val)l.received=false;else if(loadComplete(l))l.received=true;});saveFarmLoads();
  saveSiloData();schedulePush();renderSiloModalBody();render();
}
function todaysLoadsFor(g){const t=dateOnly(new Date()).getTime();return farmLoads.filter(l=>l.date&&dateOnly(l.date).getTime()===t&&Number(l.splitKg&&l.splitKg[g])>0);}

// Birds on a logged pickup, edited inline. The kill-sheet total stays and the average
// follows; if the weight is only an estimate, the average stays and the total follows.
function setPickupBirds(shedId,pickupDateIso,value){
  if(!farmData)return;
  const shed=farmData.sheds[shedId-1];if(!shed)return;
  const pickup=(shed.pickups||[]).find(p=>iso(p.date)===pickupDateIso);if(!pickup)return;
  const n=Math.floor(Number(value));
  if(!Number.isFinite(n)||n<=0){showToast('Enter the number of birds picked up.',true);render();refreshPickupsModal();return;}
  const old=Number(pickup.birds)||0;if(n===old)return;
  if(pickup.totalWeightKg!=null&&old>0&&(pickup.weightEstimated||!(pickup.totalWeightKg>0))){const avg=pickup.totalWeightKg/old;pickup.totalWeightKg=avg*n;}
  pickup.birds=n;
  reflowShedPickups(shed);reconcilePredictedPickups(shed);
  saveState();schedulePush();render();refreshPickupsModal();
  showToast(`Shed ${shedId} · ${fmtShortNoYear(pickup.date)}: ${n.toLocaleString()} birds.`);
}
// Tools → Pickups: every logged pickup per shed, editable inline
let pickupsModalOpen=false;
function openPickupsModal(){pickupsModalOpen=true;const m=document.getElementById('pickupsModal');if(m){m.classList.add('open');m.setAttribute('aria-hidden','false');}refreshPickupsModal();}
function closePickupsModal(){pickupsModalOpen=false;const m=document.getElementById('pickupsModal');if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}}
// ── Pickups tool: List or Calendar (catches by day; tap one to edit, + to add) ──
// Short "vs standard" for a pickup: −2 behind, +1 ahead, 0 on standard (same calc and colours as the shed pages)
function pkVsStdHtml(age,avg){
  if(!(avg>0)||!(age>0))return '<span class="pk-vs-none">—</span>';
  const dv=daysVsTarget(age,avg);if(dv==null)return '<span class="pk-vs-none">—</span>';
  const n=Math.round(dv),sev=daysBehindSeverity(dv);
  const txt=n>0?'+'+n:n<0?'−'+Math.abs(n):'0';
  const tip=n<0?`${Math.abs(dv).toFixed(1)} days behind ${stdName()}`:n>0?`${dv.toFixed(1)} days ahead of ${stdName()}`:`On ${stdName()}`;
  return `<span class="pk-vs-badge ${sev}" title="${tip}">${txt}</span>`;
}
// Phones (2026-10-26, mockup AUKY4X8BfBCD24BRy7QqM3): one line per pickup, tap to edit; computers keep the editable table
const PK_PHONE=window.matchMedia?matchMedia('(max-width:768px)'):{matches:false};
function pkPhone(){return PK_PHONE.matches;}
if(PK_PHONE.addEventListener)PK_PHONE.addEventListener('change',()=>{if(typeof refreshPickupsModal==='function')refreshPickupsModal();});
let pkView=(()=>{try{return localStorage.getItem('pw-pk-view')==='cal'?'cal':'list';}catch(e){return 'list';}})(),pkMonth=null,pkAddDate=null;
function pkCalendarHtml(){
  const today=dateOnly(new Date());
  if(!pkMonth)pkMonth=new Date(today.getFullYear(),today.getMonth(),1);
  const first=new Date(pkMonth.getFullYear(),pkMonth.getMonth(),1),last=new Date(pkMonth.getFullYear(),pkMonth.getMonth()+1,0);
  const start=addDays(first,-((first.getDay()+6)%7)),end=addDays(last,(7-last.getDay())%7);
  // every logged pickup (kill sheet, weighed or not) — predicted ones are not catches
  const byDay={};let monthBirds=0;
  (farmData.sheds||[]).forEach(sh=>(sh.pickups||[]).forEach(p=>{if(!p.date)return;const k=iso(p.date);(byDay[k]=byDay[k]||[]).push({shed:sh.id,p});const d=dateOnly(p.date);if(d>=first&&d<=last)monthBirds+=Number(p.birds)||0;}));
  const k1=n=>n>=1000?(n/1000).toFixed(n>=10000?0:1)+'k':String(n);
  let rows='';
  for(let w=start;w<=end;w=addDays(w,7)){
    let cells='',wk=0;
    for(let i=0;i<7;i++){
      const d=addDays(w,i),k=iso(d),list=(byDay[k]||[]).sort((a,b)=>a.shed-b.shed);
      list.forEach(x=>wk+=Number(x.p.birds)||0);
      const chips=list.map(x=>{const b=Number(x.p.birds)||0;const avg=pickupAvgKg(x.p);
        const tip=`Shed ${x.shed} · ${b.toLocaleString()} birds${avg?` · ${avg.toFixed(3)} kg${x.p.weightEstimated?' (est)':''}`:''}${x.p.isFinal?' · final':''} — tap to edit`;
        return `<div class="pkc-item"><button type="button" class="pkc-chip${x.p.weightEstimated?' est':''}${x.p.isFinal?' final':''}" data-pickup-edit="${x.shed}|${k}" title="${escapeAttr(tip)}"><b>S${x.shed}</b><span class="pkc-n">${b.toLocaleString()}</span><span class="pkc-k">${k1(b)}</span></button><button type="button" class="pkc-del" data-pickup-delete="${x.shed}|${k}" title="Delete the Shed ${x.shed} pickup on ${escapeAttr(fmtShortNoYear(d))}" aria-label="Delete the Shed ${x.shed} pickup on ${escapeAttr(fmtShortNoYear(d))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div>`;}).join('');
      const adding=pkAddDate===k;
      const picker=adding?`<div class="pkc-pick">${(farmData.sheds||[]).map(sh=>`<button type="button" data-pkc-shed="${sh.id}|${k}">S${sh.id}</button>`).join('')}<button type="button" class="pkc-x" data-pkc-add="" aria-label="Cancel">✕</button></div>`:'';
      cells+=`<div class="pkc-day${d.getMonth()!==pkMonth.getMonth()?' out':''}${k===iso(today)?' today':''}${d.getDay()===0||d.getDay()===6?' wk':''}"><div class="pkc-top"><span class="pkc-d">${d.getDate()}</span>${adding?'':`<button type="button" class="pkc-add" data-pkc-add="${k}" aria-label="Add a pickup on ${escapeAttr(fmtShortNoYear(d))}">+</button>`}</div>${chips}${picker}</div>`;
    }
    rows+=`${cells}<div class="pkc-week">${wk?`<b>${wk.toLocaleString()}</b><span>birds</span>`:''}</div>`;
  }
  const head=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>`<div class="pkc-h">${x}</div>`).join('')+'<div class="pkc-h pkc-wh">Week</div>';
  return `<div class="pkc-bar"><button type="button" class="pkc-nav" data-pkc-month="-1" aria-label="Previous month">‹</button><b class="pkc-title">${pkMonth.toLocaleDateString(undefined,{month:'long',year:'numeric'})}</b><button type="button" class="pkc-nav" data-pkc-month="1" aria-label="Next month">›</button><button type="button" class="pkc-today" data-pkc-month="0">Today</button><span class="pkc-sum">${monthBirds.toLocaleString()} birds this month</span></div>
    <div class="pkc-grid">${head}${rows}</div>
    <div class="pkc-legend"><span><i class="pkc-chip"></i>Weighed</span><span><i class="pkc-chip est"></i>Weight to come</span><span><i class="pkc-chip final"></i>Final</span><span>Tap a pickup to edit · bin to delete · + to add · predicted pickups aren't shown</span></div>`;
}
// ── Pickups List (2026-12-07, approved mockup round 2): totals + progress, one toolbar (search, shed, status),
// one table on a computer (a group per shed, sticky header), cards on a phone with Add pickup fixed at the bottom.
// Same data and the same edit hooks as before; planned rows are the shed's saved pickup plan (predictedPickups).
let pkSearch='',pkShed='all',pkStatus='all',pkAddPick=false;
const PK_IC={
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cal:'<path d="M3 5h18v16H3zM16 3v4M8 3v4M3 10h18"/>',
  share:'<path d="M4 12v8h16v-8M16 6l-4-4-4 4M12 2v13"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  clock:'<path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2"/>',
  edit:'<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  del:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  open:'<path d="M7 17 17 7M8 7h9v9"/>',
  next:'<path d="m9 6 6 6-6 6"/>',
  truck:'<path d="M1 6h13v10H1zM14 10h4l3 3v3h-7M5.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/>',
  scale:'<path d="M6 7h12l2 13H4zM9 7a3 3 0 0 1 6 0"/>',
  trend:'<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>'
};
function pkIc(k,s){return `<svg viewBox="0 0 24 24" width="${s||18}" height="${s||18}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PK_IC[k]}</svg>`;}
const PK_ST={done:['Done','check','A weighed pickup from the kill sheet'],wait:['Weight to come','clock','Logged; the kill-sheet weight is still to come'],plan:['Planned','cal',"From the shed's pickup plan; not picked up yet"]};
function pkStatusPill(st){const s=PK_ST[st];return `<span class="pkl-st ${st}" title="${escapeAttr(s[2])}">${pkIc(s[1],14)}${s[0]}</span>`;}
function pkViewBarHtml(){
  const v=k=>pkView===k;
  return `<div class="pk-viewbar pkl-viewbar"><span class="pkl-seg" role="group" aria-label="View"><button type="button" class="${v('list')?'on':''}" data-pk-view="list" aria-pressed="${v('list')}" title="Every pickup as a list">${pkIc('list')}List</button><button type="button" class="${v('cal')?'on':''}" data-pk-view="cal" aria-pressed="${v('cal')}" title="Pickups on a calendar">${pkIc('cal')}Calendar</button></span><button type="button" class="pkl-btn pk-sum-btn" data-pk-summary title="Average live weight and total weight per shed and for the farm, from the plant's kill sheets — ready to copy">${pkIc('share')}Share summary</button></div>`;
}
// every row the list can show: logged pickups (done / weight to come) and the shed's saved plan
function pkAllRows(){
  const out=[];
  (farmData.sheds||[]).forEach(shed=>{
    const real=(shed.pickups||[]).slice().sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
    const rd=new Set(real.map(p=>iso(p.date)));
    real.forEach(p=>{const b=Number(p.birds)||0,tot=p.totalWeightKg!=null&&p.totalWeightKg>0?Number(p.totalWeightKg):null;
      out.push({shed,p,date:dateOnly(p.date),d:iso(p.date),birds:b,tot,avg:tot!=null&&b>0?tot/b:null,age:pickupAge(shed,p),st:(tot==null||p.weightEstimated)?'wait':'done',final:!!p.isFinal,est:!!p.weightEstimated});});
    (shed.predictedPickups||[]).filter(pp=>pp.date&&!rd.has(iso(pp.date))).forEach(pp=>{
      out.push({shed,pp,date:dateOnly(pp.date),d:iso(pp.date),birds:Number(pp.birds)||0,tot:null,avg:null,age:shed.placementDate?daysBetween(shed.placementDate,pp.date):0,st:'plan',final:!!pp.isFinal});});
  });
  return out;
}
function pkMatches(r){
  if(pkShed!=='all'&&String(r.shed.id)!==String(pkShed))return false;
  if(pkStatus!=='all'&&r.st!==pkStatus)return false;
  let q=pkSearch.trim().toLowerCase();if(!q)return true;
  // "shed 3" / "s3" means that shed exactly (a bare "3" would also match dates)
  const m=q.match(/\b(?:shed\s*|s)(\d+)\b/);if(m){if(String(r.shed.id)!==m[1])return false;q=q.replace(m[0],'').trim();if(!q)return true;}
  const hay=[`shed ${r.shed.id}`,`s${r.shed.id}`,fmtShortNoYear(r.date),r.date.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}),iso(r.date),PK_ST[r.st][0],r.final?'final':''].join(' ').toLowerCase();
  return q.split(/\s+/).every(w=>hay.includes(w));
}
function pkStatsHtml(all){
  const placed=(farmData.sheds||[]).filter(s=>s.placementDate).reduce((n,s)=>n+(Number(s.initialPopulation)||0),0);
  const logged=all.filter(r=>r.st!=='plan'),planned=all.filter(r=>r.st==='plan'),done=all.filter(r=>r.st==='done');
  const birds=logged.reduce((n,r)=>n+r.birds,0),planBirds=planned.reduce((n,r)=>n+r.birds,0);
  const kg=done.reduce((n,r)=>n+r.tot,0),wB=done.reduce((n,r)=>n+r.birds,0);
  const closed=(farmData.sheds||[]).filter(s=>s.placementDate&&s.closed).length,nSheds=(farmData.sheds||[]).filter(s=>s.placementDate).length;
  const pct=placed>0?Math.min(100,birds/placed*100):0,pPct=placed>0?Math.min(100-pct,planBirds/placed*100):0;
  const waitN=all.filter(r=>r.st==='wait').length;
  const tile=(ic,k,v,s)=>`<div class="pkl-tile"><span class="pkl-k">${pkIc(ic)}${k}</span><b>${v}</b><span class="pkl-s">${s}</span></div>`;
  return `<div class="pkl-stats">
    <div class="pkl-tile pkl-hero"><span class="pkl-k">Birds picked up</span><span class="pkl-big"><b>${birds.toLocaleString()}</b>${placed>0?`<span>of ${placed.toLocaleString()} placed</span>`:''}</span>
      <span class="pkl-prog" title="${pct.toFixed(0)}% of the birds placed are picked up${planBirds?`; ${planBirds.toLocaleString()} more are planned`:''}"><span class="pkl-bar"><i class="d" style="width:${pct.toFixed(2)}%"></i><i class="p" style="width:${pPct.toFixed(2)}%"></i></span><b>${pct.toFixed(0)}%</b></span>
      <span class="pkl-lg"><span><i class="d"></i>Picked up</span>${planBirds?`<span><i class="p"></i>Planned ${planBirds.toLocaleString()}</span>`:''}<span>${closed} of ${nSheds} shed${nSheds===1?'':'s'} closed</span></span></div>
    ${tile('scale','Total weight',kg>0?(kg/1000).toLocaleString(undefined,{maximumFractionDigits:1,minimumFractionDigits:1})+' t':'—','weighed pickups')}
    ${tile('trend','Average weight',wB>0?(kg/wB).toFixed(3)+' kg':'—','weighed pickups')}
    ${tile('check','Pickups',`${logged.length} done`,[planned.length?`${planned.length} planned`:'',waitN?`${waitN} waiting for a weight`:''].filter(Boolean).join(' · ')||'none planned')}
  </div>`;
}
function pkToolbarHtml(all){
  const n=k=>k==='all'?all.length:all.filter(r=>r.st===k).length;
  const sheds=(farmData.sheds||[]);
  const seg=[['all','All'],['done','Done'],['wait','Weight to come'],['plan','Planned']].map(([k,l])=>`<button type="button" class="${pkStatus===k?'on':''}" data-pk-status="${k}" aria-pressed="${pkStatus===k}" title="${k==='all'?'Show every pickup':'Show only: '+l}">${l}<span class="pkl-n">${n(k)}</span></button>`).join('');
  const pick=pkAddPick?`<div class="pkl-pick" role="group" aria-label="Add a pickup to which shed?"><span>Add to which shed?</span>${sheds.map(s=>`<button type="button" data-pickup-add="${s.id}" ${(s.pickups||[]).length>=MAX_LOGGED_PICKUPS_PER_SHED?'disabled':''} title="Add a pickup to Shed ${s.id}">Shed ${s.id}</button>`).join('')}<button type="button" class="pkl-pick-x" data-pk-addpick="0" aria-label="Cancel" title="Cancel">${pkIc('x')}</button></div>`:'';
  return `<div class="pkl-tools">
    <label class="pkl-search">${pkIc('search',20)}<input type="search" data-pk-search value="${escapeAttr(pkSearch)}" placeholder="Search a date or shed" aria-label="Search a date or shed"></label>
    <span class="pkl-sel">${'<select data-pk-shed aria-label="Shed" title="Show one shed or all sheds">'+`<option value="all">All sheds</option>`+sheds.map(s=>`<option value="${s.id}" ${String(pkShed)===String(s.id)?'selected':''}>Shed ${s.id}</option>`).join('')+'</select>'}</span>
    <span class="pkl-sel pkl-sel-st"><select data-pk-status-sel aria-label="Status" title="Show pickups with this status">${[['all','All statuses'],['done','Done'],['wait','Weight to come'],['plan','Planned']].map(([k,l])=>`<option value="${k}" ${pkStatus===k?'selected':''}>${l} (${n(k)})</option>`).join('')}</select></span>
    <span class="pkl-seg pkl-stseg" role="group" aria-label="Status">${seg}</span>
    <span class="pkl-sp"></span>
    <button type="button" class="pkl-btn primary pkl-add" data-pk-addpick="1" title="Add a pickup from the kill sheet">${pkIc('plus',20)}Add pickup</button>
  </div>${pick}`;
}
function pkShedHeadBits(shed,rows){
  const lg=rows.filter(r=>r.st!=='plan'),pl=rows.length-lg.length,birds=lg.reduce((n,r)=>n+r.birds,0);
  const w=lg.filter(r=>r.st==='done'),wB=w.reduce((n,r)=>n+r.birds,0),avg=wB>0?w.reduce((n,r)=>n+r.tot,0)/wB:null;
  const kg=w.reduce((n,r)=>n+r.tot,0);
  const sum=`${lg.length} done${pl?` · ${pl} planned`:''} · ${birds.toLocaleString()} birds${kg>0?` · ${(kg/1000).toLocaleString(undefined,{maximumFractionDigits:1,minimumFractionDigits:1})} t`:''}${avg!=null?` · avg ${avg.toFixed(3)} kg`:''}`;
  const sub=(k,v,t)=>`<span class="pkl-sub" title="${escapeAttr(t)}"><span>${k}</span><b>${v}</b></span>`;
  const subs=sub('Pickups',`${lg.length} done${pl?` · ${pl} planned`:''}`,`Shed ${shed.id}: pickups logged${pl?' and planned':''}`)
    +sub('Birds picked up',birds.toLocaleString(),`Shed ${shed.id}: birds in the logged pickups`)
    +sub('Total weight',kg>0?(kg/1000).toLocaleString(undefined,{maximumFractionDigits:1,minimumFractionDigits:1})+' t':'—',`Shed ${shed.id}: kill-sheet weight of the weighed pickups`)
    +sub('Avg weight',avg!=null?avg.toFixed(3)+' kg':'—',`Shed ${shed.id}: average weight of the weighed pickups`);
  const day=shed.placementDate&&!shed.closed?`<span class="pkl-pill" title="Bird age today">Day ${daysBetween(shed.placementDate,dateOnly(new Date()))}</span>`:'';
  const chip=shed.closed?(typeof csChipHtml==='function'?csChipHtml(shed.id):'<span class="cs-chip">Closed</span>'):'';
  const close=!shed.closed&&typeof shedNeedsClosing==='function'&&shedNeedsClosing(shed)?`<button type="button" class="pkl-btn pk-close" data-cs-open="${shed.id}" title="Enter the birds taken out and the final mortality for Shed ${shed.id}">Close shed</button>`:'';
  const canAdd=(shed.pickups||[]).length<MAX_LOGGED_PICKUPS_PER_SHED;
  return {sum,subs,day,chip,close,canAdd};
}
// Round 3 (2026-12-08): every shed its own card, edged in its pair colour; on a phone a shed folds away (remembered on the device)
const PK_COLS=`<tr class="pkl-cols"><th>Date</th><th class="num">Age</th><th class="num">Birds</th><th class="num">Total weight</th><th class="num">Avg weight</th><th class="c" title="Days vs the growth standard at that weight: −2 = 2 days behind, +1 = 1 day ahead">vs standard</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr>`;
function pkShedColor(shed){return `var(--pair${Math.min(4,Math.max(1,Math.ceil(Number(shed.id)/2)))})`;}
let pkFold=new Set();try{pkFold=new Set(JSON.parse(localStorage.getItem('pw-pk-fold')||'[]').map(Number));}catch(e){}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-pk-fold]');if(!b)return;const id=Number(b.dataset.pkFold);
  b.classList.add('turning');setTimeout(()=>{if(pkFold.has(id))pkFold.delete(id);else pkFold.add(id);try{localStorage.setItem('pw-pk-fold',JSON.stringify([...pkFold]));}catch(err){}
    const l=document.getElementById('pkList');if(l)l.innerHTML=pkListHtml();},180);});
function pkListHtml(){
  const all=pkAllRows(),vis=all.filter(pkMatches),phone=pkPhone();
  const sheds=(farmData.sheds||[]).filter(s=>pkShed==='all'||String(s.id)===String(pkShed));
  const filtering=!!pkSearch.trim()||pkStatus!=='all';
  const groups=sheds.map(shed=>({shed,rows:vis.filter(r=>r.shed===shed).sort((a,b)=>a.date-b.date)})).filter(g=>g.rows.length||!filtering);
  if(!groups.length)return `<div class="pkl-empty pkl-none"><span class="pkl-empty-ic">${pkIc('search',24)}</span><b>No pickups match</b><span>Try another date, shed or status.</span><button type="button" class="pkl-btn" data-pk-clear-filter title="Show every pickup again">Clear search and filters</button></div>`;
  const today=dateOnly(new Date());
  const emptyHtml=shed=>{const nextPlan=(shed.predictedPickups||[]).filter(pp=>pp.date).map(pp=>dateOnly(pp.date)).sort((a,b)=>a-b)[0];
    return `<div class="pkl-empty"><span class="pkl-empty-ic">${pkIc('truck',24)}</span><b>No pickups yet</b><span>${nextPlan?`The first one is planned for ${escapeHtml(fmtShortNoYear(nextPlan))}.`:shed.placementDate?'Add one when the kill sheet comes in.':'This shed has no chicks placed.'}</span>${shed.placementDate?`<button type="button" class="pkl-btn" data-pickup-add="${shed.id}" title="Add a pickup to Shed ${shed.id}">Add a pickup to Shed ${shed.id}</button>`:''}</div>`;};
  if(phone){
    return groups.map(({shed,rows})=>{const h=pkShedHeadBits(shed,rows);
      const cards=rows.map(r=>{
        const plan=r.st==='plan',when=escapeHtml(r.date.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}));
        const cell=(k,v,cls)=>`<span class="pkl-cell"><span>${k}</span><b class="${cls||''}">${v}</b></span>`;
        const grid=plan?cell('Age',`${r.age} days`)+cell('From','Shed pickup plan','mu')
          :cell(r.est?'Avg weight (est)':'Avg weight',r.avg!=null?r.avg.toFixed(3)+' kg':'—',r.st==='wait'?'wt':'')
           +cell('Total weight',r.tot!=null&&!r.est?Math.round(r.tot).toLocaleString()+' kg':'Kill sheet to come',r.tot!=null&&!r.est?'':'mu')
           +cell('Age',`${r.age} days`)
           +`<span class="pkl-cell"><span>vs standard</span>${r.st==='done'?pkVsStdHtml(r.age,r.avg):'<b class="mu">After weighing</b>'}</span>`;
        const attrs=plan?`data-pk-goto-shed="${shed.id}" aria-label="Planned pickup ${when}: open Shed ${shed.id}'s page" title="Planned: open it on Shed ${shed.id}'s page"`:`data-pickup-edit="${shed.id}|${r.d}" aria-label="Edit the Shed ${shed.id} pickup on ${when}" title="Tap to change this pickup"`;
        return `<button type="button" class="pkl-card ${r.st}" ${attrs}><span class="pkl-ctop"><span class="pkl-cl"><span class="pkl-cd">${when}${r.final?'<span class="pkl-fin">Final</span>':''}</span><span class="pkl-cb"><b>${plan?'≈ ':''}${r.birds.toLocaleString()}</b><span>birds</span></span></span>${pkStatusPill(r.st)}</span><span class="pkl-grid">${grid}</span></button>`;}).join('');
      const fold=!filtering&&pkFold.has(shed.id);
      return `<section class="pkl-shed${fold?' folded':''}" style="--sc:${pkShedColor(shed)}"><div class="pkl-shead"><span class="pkl-sh-t"><span class="pkl-sh-n"><b>Shed ${shed.id}</b>${h.day}${h.chip}</span><span class="pkl-ssum">${h.sum}</span></span><button type="button" class="co-tog pkl-fold" data-pk-fold="${shed.id}" aria-expanded="${!fold}" aria-label="${fold?'Show':'Hide'} Shed ${shed.id}'s pickups" title="${fold?'Show':'Hide'} Shed ${shed.id}'s pickups">${typeof CO_CHEV!=='undefined'?CO_CHEV:pkIc('next',20)}</button></div>
        ${fold?'':`<div class="pkl-sbody"><div class="pkl-sacts">${h.close}<button type="button" class="pkl-link" data-pk-goto-shed="${shed.id}" title="Open Shed ${shed.id}'s page">Shed page${pkIc('next',16)}</button></div>${rows.length?cards:emptyHtml(shed)}</div>`}</section>`;}).join('');
  }
  const body=groups.map(({shed,rows})=>{const h=pkShedHeadBits(shed,rows);
    const head=`<tr class="pkl-grp"><th colspan="8"><div class="pkl-grp-in"><span class="pkl-sh-n"><b>Shed ${shed.id}</b>${h.day}${h.chip}</span><span class="pkl-subs">${h.subs}</span><span class="pkl-sp"></span>${h.close}<button type="button" class="pkl-link" data-pk-goto-shed="${shed.id}" title="Open Shed ${shed.id}'s pickup list on its shed page">Shed page${pkIc('next',16)}</button><button type="button" class="pkl-btn sm" data-pickup-add="${shed.id}" ${h.canAdd?'':'disabled'} title="Add a pickup to Shed ${shed.id}">${pkIc('plus',16)}Add</button></div></th></tr>`;
    const open=`<section class="pkl-sc" style="--sc:${pkShedColor(shed)}"><table class="pkl-t"><colgroup><col style="width:17%"><col style="width:8%"><col style="width:13%"><col style="width:15%"><col style="width:14%"><col style="width:11%"><col style="width:14%"><col style="width:96px"></colgroup><thead>${head}${PK_COLS}</thead><tbody>`,close='</tbody></table></section>';
    if(!rows.length)return open+`<tr class="pkl-erow"><td colspan="8">${emptyHtml(shed)}</td></tr>`+close;
    return open+rows.map(r=>{
      const plan=r.st==='plan';
      const inp=(f,v,step,ph,lbl,cls)=>`<input class="pred-pickup-input pkl-in${cls?' '+cls:''}" type="number" min="${f==='birds'?1:0}" step="${step}" inputmode="${f==='birds'?'numeric':'decimal'}" value="${v}" placeholder="${ph}" data-pickup-shed="${shed.id}" data-pickup-date="${r.d}" data-pickup-field="${f}" aria-label="${lbl}" title="${lbl}: change it here, it saves when you leave the box">`;
      const cells=plan
        ?`<td class="num"><span class="pkl-plan-n" title="Planned birds">≈ ${r.birds.toLocaleString()}</span></td><td class="num mu">—</td><td class="num mu">—</td><td class="c mu">—</td>`
        :`<td class="num">${inp('birds',r.birds||'',1,'birds','Birds','pk-birds')}</td>
          <td class="num"><span class="pkl-u">${inp('total',r.tot!=null?Math.round(r.tot):'',1,'total','Total weight kg')}<i>kg</i></span></td>
          <td class="num"><span class="pkl-u">${inp('avg',r.avg!=null?r.avg.toFixed(3):'','0.001','avg','Average weight kg',r.est?'est':'')}<i>kg</i></span></td>
          <td class="c">${r.st==='done'?pkVsStdHtml(r.age,r.avg):'<span class="pk-vs-none" title="Shown once the kill-sheet weight is in">—</span>'}</td>`;
      const acts=plan?`<button type="button" class="pkl-ib" data-pk-goto-shed="${shed.id}" title="Planned pickup: open it on Shed ${shed.id}'s page" aria-label="Open on Shed ${shed.id}'s page">${pkIc('open')}</button>`
        :`<button type="button" class="pkl-ib pk-edit" data-pickup-edit="${shed.id}|${r.d}" title="Edit date, age or final" aria-label="Edit pickup">${pkIc('edit')}</button><button type="button" class="pkl-ib del pk-del" data-pickup-delete="${shed.id}|${r.d}" title="Delete pickup" aria-label="Delete pickup">${pkIc('del')}</button>`;
      return `<tr class="pkl-row ${r.st}${r.final?' is-final':''}"><td><span class="pkl-date">${escapeHtml(fmtShortNoYear(r.date))}${r.final?'<span class="pkl-fin">Final</span>':''}${r.date.getTime()===today.getTime()?'<span class="pkl-today">Today</span>':''}</span></td><td class="num mu">${r.age} d</td>${cells}<td>${pkStatusPill(r.st)}</td><td class="pkl-acts"><div>${acts}</div></td></tr>`;}).join('')+close;}).join('');
  return `<div class="pkl-scs">${body}</div>
    <p class="pkl-note">Birds, total and average are changed right in the row and save when you leave the box. The pencil changes the date, age or final. Planned rows come from the shed's pickup plan and open on its shed page.</p>`;
}
function refreshPickupsModal(){
  if(!pickupsModalOpen)return;
  const body=document.getElementById('pickupsBody');if(!body)return;
  if(!farmData){body.innerHTML=`<div class="pkl-empty pkl-none"><span class="pkl-empty-ic">${pkIc('truck',24)}</span><b>No batch loaded</b><span>Load a batch to see its pickups.</span></div>`;return;}
  if(pkView==='cal'){const keep=body.scrollTop;body.innerHTML=pkViewBarHtml()+pkCalendarHtml();body.scrollTop=keep;return;}
  const keepScroll=body.scrollTop,all=pkAllRows(),phone=pkPhone();
  const foc=document.activeElement&&document.activeElement.matches&&document.activeElement.matches('[data-pk-search]')?document.activeElement.selectionStart:null;
  body.innerHTML=`<div class="pkl${phone?' pkl-phone':''}">${pkViewBarHtml()}${pkStatsHtml(all)}${pkToolbarHtml(all)}<div id="pkList">${pkListHtml()}</div>
    ${phone?`<div class="pkl-dock"><button type="button" class="pkl-btn pkl-dock-share" data-pk-summary aria-label="Share summary" title="Share summary: average and total weight per shed, ready to copy">${pkIc('share',20)}</button><button type="button" class="pkl-btn primary" data-pk-addpick="1" title="Add a pickup from the kill sheet">${pkIc('plus',20)}Add pickup</button></div>`:''}</div>`;
  body.scrollTop=keepScroll;
  if(foc!=null){const s=body.querySelector('[data-pk-search]');if(s){s.focus();try{s.setSelectionRange(foc,foc);}catch(e){}}}
}
// toolbar: search re-draws only the list (the box keeps focus); shed / status re-draw the page
document.addEventListener('input',e=>{const t=e.target;if(!t.matches||!t.matches('[data-pk-search]'))return;pkSearch=t.value;const l=document.getElementById('pkList');if(l)l.innerHTML=pkListHtml();});
document.addEventListener('change',e=>{const t=e.target;if(!t.matches)return;
  if(t.matches('[data-pk-shed]')){pkShed=t.value;refreshPickupsModal();}
  else if(t.matches('[data-pk-status-sel]')){pkStatus=t.value;refreshPickupsModal();}});
document.addEventListener('click',e=>{
  const s=e.target.closest('[data-pk-status]');if(s){pkStatus=s.dataset.pkStatus;refreshPickupsModal();return;}
  const a=e.target.closest('[data-pk-addpick]');if(a){
    const shed=pkShed!=='all'?(farmData.sheds||[]).find(x=>String(x.id)===String(pkShed)):null;
    if(a.dataset.pkAddpick==='1'&&shed){openManualPickupModal(Number(shed.id));return;}
    pkAddPick=a.dataset.pkAddpick==='1'&&!pkAddPick;refreshPickupsModal();
    if(pkAddPick){const p=document.querySelector('#pickupsBody .pkl-pick');if(p)p.scrollIntoView({block:'nearest'});}return;}
  if(e.target.closest('[data-pk-clear-filter]')){pkSearch='';pkShed='all';pkStatus='all';refreshPickupsModal();return;}
  if(pkAddPick&&e.target.closest('#pickupsBody [data-pickup-add]')){pkAddPick=false;setTimeout(refreshPickupsModal,0);}
});

// Pickups tool → that shed's pickup list on its pair page (the Pickups tab, scrolled to the shed)
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-pk-goto-shed]');if(!b||!farmData)return;
  const id=b.dataset.pkGotoShed,g=[1,2,3,4].find(x=>shedsForGroup(x).some(s=>String(s.id)===String(id)));if(!g)return;
  if(typeof closeToolPages==='function')closeToolPages();else closePickupsModal();
  gotoPair(g,'pickups',id);
  // a short glow so it's clear which of the pair's two sheds you came for
  requestAnimationFrame(()=>{const c=document.getElementById('pred-shed-card-'+id);if(c){c.classList.add('pk-flash');setTimeout(()=>c.classList.remove('pk-flash'),1800);}});
});
// Settings → Cloud sync: is this device signed in with the manager password?
function farmKeyStatusRow(){
  if(!window.FarmKey||!syncFarmName)return '';
  const signed=!!FarmKey.get(syncFarmName,'manager');
  if(!signed&&!(typeof pwFarmKeyInfo!=='undefined'&&pwFarmKeyInfo&&pwFarmKeyInfo.setup))return '';
  return `<div class="settings-status-row"><span class="lbl">Manager sign-in</span><span class="val">${signed?'Signed in':'<button type="button" class="settings-btn settings-btn-sm settings-btn-primary" data-farmkey-signin>Sign in</button>'}</span></div>`;
}
document.addEventListener('click',e=>{if(e.target.closest('[data-farmkey-signin]'))farmKeyPrompt(null);});

/* ---------- Pickup summary (2026-10-20, mockup CyYZtqjDRdTKHhN8EdNqvP): plant weights only ----------
   Only pickups with the plant's kill-sheet weight count (no estimates, no "weight to come"):
   per shed the latest weighed pickup and everything weighed so far; the farm adds all 8 sheds.
   Averages are total weight ÷ birds, never an average of averages. */
function pkWeighed(p){return p&&p.date&&!p.weightEstimated&&Number(p.birds)>0&&Number(p.totalWeightKg)>0;}
function pickupSummaryData(){
  const today=dateOnly(new Date());
  const rows=(farmData&&farmData.sheds||[]).map(sh=>{
    const all=(sh.pickups||[]).filter(p=>p.date).sort((a,b)=>dateOnly(a.date)-dateOnly(b.date));
    const w=all.filter(pkWeighed),last=w[w.length-1]||null;
    const birds=w.reduce((s,p)=>s+Number(p.birds),0),kg=w.reduce((s,p)=>s+Number(p.totalWeightKg),0);
    const ageB=w.reduce((s,p)=>s+pickupAge(sh,p)*Number(p.birds),0);   // bird-weighted age at pickup (2026-10-28)
    // every pickup so far, weighed or not — for the farm's current average age
    const gone=all.filter(p=>dateOnly(p.date)<=today&&Number(p.birds)>0),allB=gone.reduce((s,p)=>s+Number(p.birds),0),allAgeB=gone.reduce((s,p)=>s+pickupAge(sh,p)*Number(p.birds),0);
    const waiting=all.filter(p=>!pkWeighed(p)&&dateOnly(p.date)<=today).length;
    return {id:sh.id,last,lastAge:last?pickupAge(sh,last):null,lastBirds:last?Number(last.birds):0,lastKg:last?Number(last.totalWeightKg):0,n:w.length,birds,kg,waiting,ageB,allB,allAgeB,allN:gone.length,lastAgeB:last?pickupAge(sh,last)*Number(last.birds):0,avgAge:birds?ageB/birds:null};
  });
  const sum=(k)=>rows.reduce((s,r)=>s+r[k],0);
  const lb=sum('lastBirds'),tb=sum('birds');
  return {rows,latest:{birds:lb,kg:sum('lastKg'),sheds:rows.filter(r=>r.last).length,age:lb?sum('lastAgeB')/lb:null},todate:{birds:tb,kg:sum('kg'),n:sum('n'),age:tb?sum('ageB')/tb:null},waiting:sum('waiting'),all:{birds:sum('allB'),n:sum('allN'),age:sum('allB')?sum('allAgeB')/sum('allB'):null}};
}
// Estimate (kept apart from the plant weights): each shed's total live weight by its clean-out — the
// same per-shed projection as Result detail (logged + planned + auto-planned pickups at estimated weights,
// last pickup heavier) — 2026-10-23
function pickupEstimateData(){
  const today=dateOnly(new Date());
  const rows=(farmData&&farmData.sheds||[]).filter(sh=>sh.placementDate).map(sh=>{
    let co=null;try{co=typeof shedCleanoutInfo==='function'?shedCleanoutInfo(sh,today):null;}catch(e){co=null;}
    return {id:sh.id,end:co&&co.endDate?dateOnly(co.endDate):null,birds:co?co.birdsAll:0,kg:co?co.totalKgAll:0,closed:!!sh.closed,ok:!!co};
  });
  const off=pickupSummaryData().todate;
  const totB=rows.reduce((n,r)=>n+r.birds,0),totKg=rows.reduce((n,r)=>n+r.kg,0);
  return {rows,offB:off.birds,offKg:off.kg,restB:Math.max(0,totB-off.birds),restKg:Math.max(0,totKg-off.kg),totB,totKg};
}
function pkSumAvg(kg,b){return b>0?kg/b:null;}
function pkSumFmtKg(v){return Math.round(v).toLocaleString('en-US')+' kg';}
function pkSumFmtAvg(v){return v!=null?v.toFixed(3)+' kg':'—';}
function pkSumFmtAge(v){return v!=null?'day '+v.toFixed(1):'—';}
function pickupSummaryText(){
  const d=pickupSummaryData(),batch=(farmData&&farmData.batchNumber)?`Batch ${farmData.batchNumber} · `:'';
  const L=[`Pickup summary · ${batch}${fmtShort(new Date())}`,'Plant weights (kill sheets) only',''];
  d.rows.forEach(r=>{L.push(r.last?`Shed ${r.id}: latest ${fmtShortNoYear(r.last.date)} · ${r.lastBirds.toLocaleString('en-US')} birds · ${pkSumFmtAvg(pkSumAvg(r.lastKg,r.lastBirds))} · ${pkSumFmtKg(r.lastKg)} | to date ${r.birds.toLocaleString('en-US')} birds · ${pkSumFmtAvg(pkSumAvg(r.kg,r.birds))} · ${pkSumFmtKg(r.kg)} · avg age ${pkSumFmtAge(r.avgAge)}`:`Shed ${r.id}: no kill-sheet weights yet`);});
  L.push('');
  L.push(`Farm latest pickups (${d.latest.sheds} sheds): ${d.latest.birds.toLocaleString('en-US')} birds · ${pkSumFmtAvg(pkSumAvg(d.latest.kg,d.latest.birds))} · ${pkSumFmtKg(d.latest.kg)} · avg age ${pkSumFmtAge(d.latest.age)}`);
  L.push(`Farm batch to date (8 sheds): ${d.todate.birds.toLocaleString('en-US')} birds · ${pkSumFmtAvg(pkSumAvg(d.todate.kg,d.todate.birds))} · ${pkSumFmtKg(d.todate.kg)} · avg age ${pkSumFmtAge(d.todate.age)}`);
  if(d.all.age!=null)L.push(`Current average age: ${pkSumFmtAge(d.all.age)} (all ${d.all.n} pickups so far · ${d.all.birds.toLocaleString('en-US')} birds)`);
  if(d.waiting)L.push(`${d.waiting} pickup${d.waiting===1?'':'s'} still waiting for the plant's weights (not included)`);
  const e=pickupEstimateData();
  L.push('','ESTIMATE — total live weight by clean-out (not plant weights)');
  e.rows.forEach(r=>{if(r.ok)L.push(`Shed ${r.id}: clean-out ${r.end?fmtShortNoYear(r.end):'—'} · ${r.birds.toLocaleString('en-US')} birds · avg ${pkSumFmtAvg(pkSumAvg(r.kg,r.birds))} · est. ${pkSumFmtKg(r.kg)}`);});
  L.push(`Shipped so far (plant weights): ${pkSumFmtKg(e.offKg)}`);
  L.push(`Still to come (est.): ${e.restB.toLocaleString('en-US')} birds · ${pkSumFmtKg(e.restKg)}`);
  L.push(`Total by clean-out (est.): ${e.totB.toLocaleString('en-US')} birds · ${pkSumFmtAvg(pkSumAvg(e.totKg,e.totB))} · ${pkSumFmtKg(e.totKg)}`);
  return L.join('\n');
}
function openPickupSummary(){
  const m=document.getElementById('pkSumModal'),body=document.getElementById('pkSumBody');if(!m||!body||!farmData)return;
  const d=pickupSummaryData(),batch=(farmData.batchNumber)?`Batch ${escapeHtml(String(farmData.batchNumber))} · `:'';
  const n=v=>v.toLocaleString('en-US');
  const rows=d.rows.map(r=>r.last
    ?`<tr><td><b>Shed ${r.id}</b></td><td class="pks-when">${escapeHtml(fmtShortNoYear(r.last.date))}${r.lastAge!=null?` · day ${r.lastAge}`:''}${r.last.isFinal?' · final':''}<span class="pks-sub">${n(r.lastBirds)} birds</span></td><td class="num">${pkSumFmtAvg(pkSumAvg(r.lastKg,r.lastBirds))}</td><td class="num">${pkSumFmtKg(r.lastKg)}</td><td class="num">${n(r.birds)}<span class="pks-sub">${r.n} pickup${r.n===1?'':'s'}</span></td><td class="num">${pkSumFmtAvg(pkSumAvg(r.kg,r.birds))}<span class="pks-sub">avg ${pkSumFmtAge(r.avgAge)}</span></td><td class="num">${pkSumFmtKg(r.kg)}</td></tr>`
    :`<tr class="pks-none"><td><b>Shed ${r.id}</b></td><td colspan="6">No kill-sheet weights yet${r.waiting?` · ${r.waiting} waiting`:''}</td></tr>`).join('');
  const cards=d.rows.map(r=>r.last
    ?`<div class="pks-card"><b>Shed ${r.id} · ${escapeHtml(fmtShortNoYear(r.last.date))}${r.lastAge!=null?` · day ${r.lastAge}`:''}</b><span class="r"><b>${pkSumFmtKg(r.lastKg)}</b></span><span class="m">${n(r.lastBirds)} birds · to date ${pkSumFmtKg(r.kg)}</span><span class="r">${pkSumFmtAvg(pkSumAvg(r.lastKg,r.lastBirds))}</span></div>`
    :`<div class="pks-card none"><b>Shed ${r.id}</b><span class="r m">no weights yet</span></div>`).join('');
  body.innerHTML=`<div class="ls-sub">${batch}as of ${fmtShort(new Date())} · plant weights (kill sheets) only</div>
    ${d.all.age!=null?`<div class="pks-stats">
      <div class="pks-st"><span>Current average age</span><b>${pkSumFmtAge(d.all.age)}</b><em>all ${n(d.all.n)} pickup${d.all.n===1?'':'s'} so far</em></div>
      <div class="pks-st"><span>Average weight</span><b>${pkSumFmtAvg(pkSumAvg(d.todate.kg,d.todate.birds))}</b><em>batch to date</em></div>
      <div class="pks-st"><span>Picked up so far</span><b>${n(d.todate.birds)}</b><em>birds · ${d.todate.n} pickup${d.todate.n===1?'':'s'} · ${d.rows.length} sheds</em></div>
      <div class="pks-st"><span>Latest pickups</span><b>${n(d.latest.birds)}</b><em>birds · avg ${pkSumFmtAge(d.latest.age)}</em></div></div>`:''}
    <section class="ls-sec pks-sec"><div class="ls-h"><span class="ls-dot"></span><b>Pickups</b><span class="ls-n">latest + batch to date</span></div>
      <div class="pks-tw"><table class="ls-table pks-table"><thead><tr><th>Shed</th><th>Latest pickup</th><th class="num">Avg live weight</th><th class="num">Total weight</th><th class="num">To date · birds</th><th class="num">To date · avg · age</th><th class="num">To date · total</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td><b>Farm</b></td><td class="pks-when">Latest pickups</td><td class="num">${pkSumFmtAvg(pkSumAvg(d.latest.kg,d.latest.birds))}</td><td class="num">${pkSumFmtKg(d.latest.kg)}</td><td class="num">${n(d.todate.birds)}</td><td class="num">${pkSumFmtAvg(pkSumAvg(d.todate.kg,d.todate.birds))}</td><td class="num">${pkSumFmtKg(d.todate.kg)}</td></tr></tfoot></table></div>
      <div class="pks-cards">${cards}<div class="pks-card tot"><b>Farm · latest</b><span class="r"><b>${pkSumFmtKg(d.latest.kg)}</b></span><span class="m">${n(d.latest.birds)} birds · avg ${pkSumFmtAge(d.latest.age)}</span><span class="r">${pkSumFmtAvg(pkSumAvg(d.latest.kg,d.latest.birds))}</span></div><div class="pks-card tot"><b>Farm · batch to date</b><span class="r"><b>${pkSumFmtKg(d.todate.kg)}</b></span><span class="m">${n(d.todate.birds)} birds</span><span class="r">${pkSumFmtAvg(pkSumAvg(d.todate.kg,d.todate.birds))}</span></div></div>
      <p class="pks-note">Only pickups with the plant's kill-sheet weight are counted.${d.waiting?` <b>${d.waiting} pickup${d.waiting===1?' is':'s are'} still waiting for weights</b> and not included.`:''} Averages are total weight ÷ birds.</p>
    </section>
    ${(()=>{const e=pickupEstimateData();if(!e.rows.length)return '';
      const fd=d=>d?escapeHtml(fmtShortNoYear(d)):'—';
      const er=e.rows.map(r=>r.ok?`<tr><td><b>Shed ${r.id}</b>${r.closed?'<span class="pks-sub">closed</span>':''}</td><td>${fd(r.end)}</td><td class="num">${r.birds.toLocaleString('en-US')}</td><td class="num">${pkSumFmtAvg(pkSumAvg(r.kg,r.birds))}</td><td class="num"><b>${pkSumFmtKg(r.kg)}</b></td></tr>`:`<tr class="pks-none"><td><b>Shed ${r.id}</b></td><td colspan="4">Not enough data yet</td></tr>`).join('');
      return `<section class="ls-sec pks-est"><div class="ls-h"><span class="ls-dot"></span><b>Estimate · total live weight by clean-out</b><span class="pks-chip">est</span><span class="ls-n">not plant weights</span></div>
      <div class="pks-tw"><table class="ls-table pks-table pks-etable"><thead><tr><th>Shed</th><th>Clean-out</th><th class="num">Birds · all pickups</th><th class="num">Avg weight</th><th class="num">Est. total live weight</th></tr></thead><tbody>${er}</tbody>
        <tfoot><tr><td>Farm</td><td></td><td class="num">${e.totB.toLocaleString('en-US')}</td><td class="num">${pkSumFmtAvg(pkSumAvg(e.totKg,e.totB))}</td><td class="num">${pkSumFmtKg(e.totKg)}</td></tr></tfoot></table></div>
      <div class="pks-elist">${e.rows.filter(r=>r.ok).map(r=>`<div><b>Shed ${r.id}</b><span>${fd(r.end)} · ${r.birds.toLocaleString('en-US')} birds</span><em>${pkSumFmtKg(r.kg)}</em></div>`).join('')}</div>
      <div class="pks-sum"><div><span>Shipped so far · plant weights</span><b>${pkSumFmtKg(e.offKg)}</b></div><div><span>Still to come · est.</span><b>${pkSumFmtKg(e.restKg)}</b></div>
        <div class="tot"><span>Total by clean-out · est.</span><b>${pkSumFmtKg(e.totKg)}</b><em>${e.totB.toLocaleString('en-US')} birds · avg ${pkSumFmtAvg(pkSumAvg(e.totKg,e.totB))}</em></div></div>
      <p class="pks-note">Each shed's total = the weight already picked up + every planned pickup to its clean-out at the estimated weight (the last pickup runs heavier). The same projection as the batch result. Separate from the official figures above.</p></section>`;})()}
    <div class="ls-actions"><button type="button" class="ls-copy" id="pkSumCopy">Copy summary</button><button type="button" class="ls-close" id="pkSumDone">Close</button></div>`;
  document.getElementById('pkSumCopy').addEventListener('click',()=>{const txt=pickupSummaryText();const done=()=>showToast('Summary copied — paste it into a message.');
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done).catch(()=>fallbackCopy(txt,done));else fallbackCopy(txt,done);});
  document.getElementById('pkSumDone').addEventListener('click',closePickupSummary);
  m.classList.add('open');m.setAttribute('aria-hidden','false');
}
function closePickupSummary(){const m=document.getElementById('pkSumModal');if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true');}}
document.addEventListener('click',e=>{
  if(!e.target.closest)return;
  if(e.target.closest('[data-pk-summary]')){openPickupSummary();return;}
  if(e.target.closest('#pkSumClose')||e.target.id==='pkSumModal')closePickupSummary();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('pkSumModal')?.classList.contains('open')){e.stopImmediatePropagation();closePickupSummary();}},true);
