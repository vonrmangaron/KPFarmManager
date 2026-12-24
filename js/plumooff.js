// ── Settings › AI: turn Plumo off (2026-12-13, approved mockup board PlumoOff on 9NaUuBvPcPyPZrj74E2yZy) ──
// One farm-wide switch (predState.plumoOff, synced with the batch file's predictions), waiting for Apply like every
// setting. Off: no Plumo panel on Home (the batch panel stays, with its own Batch Performance button), no morning report
// (no 7:00 pop-up, no Plumo button or tile in ProdWise or Tasks, no AI requests, so no Claude credit), and no Plumo
// face anywhere on this page (PlumoFace draws nothing). Still works: Batch Performance, the feed-off alert (a banner on
// every device, without his name), Finish batch, guide tips, all other alerts, and the AI read link for Muse.
// The Crew app (cluckwise/viewer.html) is a separate page and keeps its guide face.
function plumoOn(){return !(typeof predState!=='undefined'&&predState&&predState.plumoOff);}
window.pwPlumoOn=plumoOn;
function sdPlumoOff(){return typeof setDraft!=='undefined'&&setDraft&&setDraft.plumoOff!=null?setDraft.plumoOff:!plumoOn();}
// Hide every Plumo button (ProdWise header/tile, Tasks' floating head) and close an open report when he's off
function plumoApplyState(){
  const off=!plumoOn();
  document.body.classList.toggle('pw-noplumo',off);
  if(off){const m=document.getElementById('rsModal');if(m&&m.classList.contains('open')&&typeof rsClose==='function')rsClose();}
  if(typeof rsDockBtn==='function')rsDockBtn();
  if(typeof rsDot==='function')rsDot();
}
(function(){
  const st=document.createElement('style');st.id='plumoOffCss';
  st.textContent=`body.pw-noplumo #rossBtn,body.pw-noplumo #cwRossBtn,body.pw-noplumo #plumoHero{display:none!important}
.mgr-bevrow{display:flex;justify-content:flex-end;margin:8px 0 0}
.mgr-bevbtn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font-weight:700;font-size:14px;cursor:pointer;transition:background .15s,border-color .15s}
.mgr-bevbtn:hover{border-color:#F0A21A}
#aiPlumoCard{padding:16px;display:flex;flex-direction:column;gap:12px}
.ai-plumo-row{display:flex;align-items:center;gap:16px}
.ai-plumo-row .set-sub{font-size:13px;color:var(--muted)}
.ai-plumo-row .ai-plumo-t{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.ai-plumo-st{display:inline-flex;align-items:center;height:24px;padding:0 8px;border-radius:12px;font-weight:700;font-size:12px;background:var(--surface-soft);color:var(--ink)}
.ai-plumo-st.on{background:rgba(11,110,93,.12);color:#0B6E5D}
.ai-plumo-list{display:grid;grid-template-columns:20px minmax(0,1fr);gap:4px 8px;font-size:13px;line-height:1.5;margin:0;padding:12px 0 0;border-top:1px solid var(--line)}
.ai-plumo-list .ok{color:#13806D}
.ai-plumo-k{grid-column:1/-1;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding-top:4px}`;
  document.head.appendChild(st);
})();
// Home: the Batch Performance button that lives in Plumo's panel, on its own row when he's off
function plumoBevRowHtml(){
  return `<div class="mgr-bevrow"><button type="button" class="mgr-bevbtn" data-bev-open title="Batch Performance: where the batch will finish, compared with the two batches before"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>Batch Performance</button></div>`;
}
// Settings › AI › the switch card
function settingsPlumoHtml(){
  const off=sdPlumoOff(),on=!off;
  const row=(ok,txt)=>`<span class="${ok?'ok':''}" aria-hidden="true">${ok?'✓':'✕'}</span><span>${txt}</span>`;
  return `<section class="set-card" id="aiPlumoCard">
    <div class="ai-plumo-row"><div class="ai-plumo-t"><b>Plumo and the morning report</b><span class="set-sub">For the whole farm: this computer, your phone and Tasks. Waits for Apply.</span></div>
      <span class="ai-plumo-st${on?' on':''}">${on?'On':'Off'}</span>
      <button type="button" class="pn-sw${on?' on':''}" role="switch" aria-checked="${on}" aria-label="Plumo and the morning report" data-set-plumo title="Turn Plumo and the morning report ${on?'off':'on'} for the whole farm. Waits for Apply."></button></div>
    <div class="ai-plumo-list">
      <span class="ai-plumo-k">When it's off</span>
      ${row(false,'No Plumo panel on Home (the batch panel stays)')}
      ${row(false,'No morning report: no 7:00 pop-up, no Plumo button or tile, no AI requests (no Claude credit used)')}
      ${row(false,'No Plumo face in Tasks, the farm guide, the feed-off alert or Finish batch')}
      <span class="ai-plumo-k">Still works</span>
      ${row(true,'<b>Batch Performance</b> gets its own button on Home')}
      ${row(true,'<b>Feed-off alert</b>: banner and phone notification')}
      ${row(true,'<b>Finish batch</b>, <b>guide tips</b> and all other alerts')}
      ${row(true,'<b>AI read link</b> below, so Muse keeps reading the farm report')}
    </div>
  </section>`;
}
document.addEventListener('DOMContentLoaded',()=>setTimeout(plumoApplyState,0));
