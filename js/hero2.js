// ── Home hero v2: the farm briefing (2026-12-13, approved mockup board HeroBold on 9NaUuBvPcPyPZrj74E2yZy) ──
// The user: 'lets redesign this, it a bit unprofessional' → 'need a new more awesome design' → navy in both modes.
// Replaces the cartoon farm scene, speech bubble and mood words with one deep-navy panel (the same on computers and
// phones, stacked on a phone): greeting + status pill, the AI headline (two sentences, key facts bold, 35°+ in red),
// the top two items, Open morning report + Birds Eye View; on the right a batch ring (day, % done, first clean-out)
// and today's weather with a 7-day max-temp bar chart (heat days red); a strip of key numbers along the bottom
// (birds, mortality, Cfcr2.45, feed cover, today's shed cards). Only the sun turns and the bars grow in.
// Plumo off: Home keeps the plain batch banner (manager.js), so this never shows.
function hbTxt(t){return typeof mrHi==='function'?mrHi(escapeHtml(t)):escapeHtml(t);}
function hbHeadline(st,D){
  const M=st&&st.main||{};let t=String(M.farm||M.overview||'').replace(/\s+/g,' ').trim();
  if(!t)return D.say||'';
  t=t.replace(/^(good\s+)?(morning|afternoon|evening)\b[^.!?]{0,30}[.!?]\s*/i,'');
  const parts=t.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);let out='';
  for(const p of parts){if(!out){out=p;continue;}if((out+' '+p).length>190)break;out+=' '+p;}
  return out||t;
}
function hbNum(x){const n=parseFloat(String(x==null?'':x).replace(/[^\d.\-]/g,''));return Number.isFinite(n)?n:null;}
function hbData(){
  const today=mgrToday(),D=typeof phData==='function'?phData():{items:[],red:0,say:''};
  let st={},d={kpi:[],wx:[]};try{st=rsLoad();d=rsData();}catch(e){}
  const sh=mgrPlaced();let batch=null;
  if(sh.length){
    const first=sh.map(s=>dateOnly(s.placementDate)).reduce((a,b)=>b<a?b:a),day=Math.max(0,mgrDays(first,today));
    const cleans=sh.map(s=>s.cleanoutDate?dateOnly(s.cleanoutDate):null).filter(Boolean).sort((a,b)=>a-b);
    const last=cleans.length?cleans[cleans.length-1]:null,tot=last?Math.max(1,mgrDays(first,last)):null;
    const next=cleans.find(c=>c>=today)||null;
    batch={no:String(predState.batchNumber||farmData.batchNumber||''),first,day,starts:first>today,pct:tot?Math.max(0,Math.min(100,day/tot*100)):null,first0:cleans[0]||null,last,next,inDays:next?mgrDays(today,next):null};
  }
  const amber=(D.items||[]).filter(i=>i.tone&&i.tone!=='r').length;
  return {D,st,d,batch,status:D.red?{c:'r',t:`${D.red} red item${D.red===1?'':'s'}`}:amber?{c:'a',t:`${amber} to watch`}:{c:'g',t:'On track'}};
}
function hbRing(b){
  const C=2*Math.PI*36,p=b&&b.pct!=null?b.pct/100:0;
  return `<svg class="hb-ring" viewBox="0 0 88 88" width="88" height="88" aria-hidden="true"><circle cx="44" cy="44" r="36" class="hb-rt"/><circle cx="44" cy="44" r="36" class="hb-rv" stroke-dasharray="${(C*p).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 44 44)"/><text x="44" y="44" class="hb-rn">${b?(b.starts?'–':b.day):'–'}</text><text x="44" y="60" class="hb-rl">DAY</text></svg>`;
}
function hbWx(wx){
  if(!wx||!wx.length)return `<div class="hb-glass hb-wx"><p class="hb-mut">Weather shows here once Tasks has a weather location.</p></div>`;
  const w0=wx[0],mx=wx.map(w=>hbNum(w.maxT)).filter(v=>v!=null),hi=Math.max(...mx),lo=Math.min(...mx),hot=wx.filter(w=>(w.alerts||[]).length);
  const days=hot.map(w=>MR_WD[new Date(w.date+'T12:00:00').getDay()]);
  const bars=wx.slice(0,7).map((w,i)=>{const v=hbNum(w.maxT),h=v==null?8:Math.round(12+(hi>lo?(v-lo)/(hi-lo):.5)*48),al=(w.alerts||[]).length;
    return `<div class="${al?'hot':''}" title="${escapeAttr(`${MR_WD[new Date(w.date+'T12:00:00').getDay()]}: ${w.maxT} / ${w.minT}, ${w.label||''}${al?' · '+w.alerts.join(', '):''}`)}"><b>${v==null?'–':Math.round(v)}</b><i style="height:${h}px;animation-delay:${i*50}ms"></i><span>${MR_WD[new Date(w.date+'T12:00:00').getDay()]}</span></div>`;}).join('');
  return `<div class="hb-glass hb-wx">
    <div class="hb-wxh"><svg class="hb-sun" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><g class="hb-rays"><path d="M20 3v5M20 32v5M3 20h5M32 20h5M8 8l3.5 3.5M28.5 28.5L32 32M8 32l3.5-3.5M28.5 11.5L32 8"/></g><circle cx="20" cy="20" r="8"/></svg>
      <div class="hb-wxt"><b>${escapeHtml(String(w0.maxT||'–'))}</b><span>${escapeHtml([w0.label,w0.minT?'low '+w0.minT:''].filter(Boolean).join(' · '))}</span></div>
      ${hot.length?`<span class="hb-pill r" title="${escapeAttr(hot.map(w=>w.alerts.join(', ')).join(' · '))}">${escapeHtml((hot[0].alerts[0]||'Heat').replace(/^\W+\s*/,''))} ${escapeHtml(days.length>1?days[0]+'–'+days[days.length-1]:days[0])}</span>`:''}</div>
    <div class="hb-bars">${bars}</div>
  </div>`;
}
function hbInner(){
  const H=hbData(),{D,st,d,batch,status}=H,esc=escapeHtml,who=typeof aiName==='function'?aiName():'';
  const h=new Date().getHours(),hi=h<12?'Good morning':h<18?'Good afternoon':'Good evening';
  const day=new Date().toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
  const by=st&&st.main?`Plumo's briefing · ${st.by?'written by '+esc(st.by)+' at ':'written at '}${esc(fmtClock(st.at||Date.now()))}`:"Plumo's briefing · today's report isn't written yet";
  const head=hbHeadline(st,D);
  const items=(D.items||[]).slice(0,2).map(i=>`<div class="hb-it"><i class="${i.tone==='r'?'r':i.tone?'a':'n'}"></i><span>${hbTxt(i.t)}</span></div>`).join('');
  const face=window.PlumoFace?`<span class="hb-face" aria-hidden="true" title="Plumo">${PlumoFace.html(D.red?'alert':(D.items||[]).some(i=>i.tone&&i.tone!=='r')?'stress':'calm')}</span>`:'';
  const b=batch;
  const bp=b?`<button type="button" class="hb-glass hb-batch" data-batch-info title="Batch details">${hbRing(b)}<span class="hb-bt"><span class="hb-k">Batch ${esc(b.no)}${b.pct!=null?' · '+Math.round(b.pct)+'%':''}</span>
      <b>${b.starts?'Starts '+esc(fmtShortNoYear(b.first)):b.next?(()=>{const w=b.first0&&iso(b.next)===iso(b.first0)?'First':'Next';return b.inDays<=0?w+' out today':`${w} out in ${b.inDays} day${b.inDays===1?'':'s'}`;})():'Day '+b.day}</b>
      <span>${b.next?esc(fmtShortNoYear(b.next)):''}${b.last&&(!b.next||iso(b.last)!==iso(b.next))?`${b.next?' · ':''}last ${esc(fmtShortNoYear(b.last))}`:''}</span></span></button>`:'';
  const kp=(d.kpi||[]).filter(k=>!/^Tasks/.test(k.k)).slice(0,4).map(k=>`<div class="hb-stat"><span>${esc(k.k.replace(' finish',''))}</span><b>${k.v}</b><em>${k.s||''}</em></div>`);
  let scs=null;try{scs=typeof scbState==='function'?scbState():null;}catch(e){}
  if(scs&&scs.done!=null)kp.push(`<button type="button" class="hb-stat hb-statb" data-hb-cards title="Open today's daily shed cards (press D)"><span>Shed cards</span><b class="${scs.done===scs.total?'ok':'am'}">${scs.done===scs.total?'✓ '+scs.total:scs.done+' of '+scs.total}</b><em>${scs.done===scs.total?'all done today':'press D'}</em></button>`);
  return `<div class="hb-grain" aria-hidden="true"></div>
  <div class="hb-main">
    <div class="hb-l">
      <div class="hb-top">${face}<div class="hb-greet"><span class="hb-k am">${esc(hi)}${who?', '+esc(who):''} · ${esc(day)}</span><span class="hb-by">${by}</span></div>
        <span class="hb-pill ${status.c}"><i></i>${esc(status.t)}</span></div>
      <div id="phFoWrap">${typeof foHeroHtml==='function'?foHeroHtml():''}</div>
      <p class="hb-h">${hbTxt(head)}</p>
      ${items?`<div class="hb-items">${items}</div>`:''}
      <div class="hb-acts"><button type="button" class="hb-btn pri" data-ph-report title="Open today's morning report"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>Open morning report</button>
        <button type="button" class="hb-btn" data-bev-open title="Birds Eye View: where the batch will finish, against the last batch"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>Birds Eye View</button></div>
    </div>
    <div class="hb-r">${bp}${hbWx(d.wx)}</div>
  </div>
  ${kp.length?`<div class="hb-strip" style="--n:${kp.length}">${kp.join('')}</div>`:''}`;
}
plumoHeroWrap=function(){return `<section class="hb-hero" id="plumoHero" aria-label="Farm briefing">${hbInner()}</section>`;};
function hbRefresh(){const h=document.getElementById('plumoHero');if(!h||!h.classList.contains('hb-hero'))return;const x=hbInner();if(h.__hb!==x){h.__hb=x;h.innerHTML=x;}}
if(typeof phRefresh==='function'){const _ph=phRefresh;phRefresh=function(){try{_ph();}catch(e){}hbRefresh();};}
document.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('[data-hb-cards]');if(c&&typeof scbOpen==='function')scbOpen();});
(function(){const st=document.createElement('style');st.id='hbCss';st.textContent=`
.hb-hero{container:hb/inline-size;position:relative;overflow:hidden;border-radius:16px;color:#FFFFFF;background:radial-gradient(120% 140% at 85% -10%,#2B4C86 0%,#18284A 42%,#0E1830 100%);box-shadow:0 12px 32px rgba(14,24,48,.28);margin-bottom:16px}
.hb-hero::before{content:'';position:absolute;right:-120px;top:-160px;width:520px;height:520px;border-radius:50%;background:radial-gradient(circle,rgba(240,162,26,.26),rgba(240,162,26,0) 65%);animation:hbGlow 6s ease-in-out infinite;pointer-events:none}
.hb-grain{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.05) 1px,transparent 1px);background-size:16px 16px;pointer-events:none}
@keyframes hbGlow{0%,100%{opacity:.6}50%{opacity:1}}@keyframes hbSpin{to{transform:rotate(360deg)}}@keyframes hbRise{from{transform:scaleY(.15)}to{transform:scaleY(1)}}
.hb-main{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:24px;padding:24px 28px}
.hb-l{display:flex;flex-direction:column;justify-content:center;gap:16px;min-width:0}.hb-r{display:flex;flex-direction:column;gap:12px;min-width:0}
.hb-top{display:flex;align-items:center;gap:16px}
.hb-face{width:88px;height:88px;flex:none;display:flex;margin:-8px 0}
.hb-face .plumoF{width:100%;height:100%}
.hb-greet{display:flex;flex-direction:column;gap:2px;min-width:0}
.hb-k{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.6)}.hb-k.am{color:#FFD58A}
.hb-by{font-size:12px;color:rgba(255,255,255,.6)}
.hb-pill{margin-left:auto;display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:14px;font-weight:700;font-size:12px;white-space:nowrap;flex:none}
.hb-pill i{width:8px;height:8px;border-radius:4px;background:currentColor}
.hb-pill.g{background:rgba(61,214,160,.14);color:#3DD6A0}.hb-pill.g i{box-shadow:0 0 0 4px rgba(61,214,160,.18)}
.hb-pill.a{background:rgba(240,162,26,.18);color:#FFD58A}.hb-pill.r{background:rgba(200,68,58,.24);color:#FFB4AA}
.hb-h{margin:0;font:700 24px/1.4 Sora,Inter,sans-serif;color:#FFFFFF;text-wrap:balance}
.hb-hero .mr-hi{color:#FFD58A}.hb-hero .mr-hi.hot{color:#FFFFFF;background:#C8443A;border-radius:6px;padding:0 6px}
.hb-items{display:flex;flex-direction:column;gap:10px}
.hb-it{display:flex;align-items:center;gap:10px;font-size:14px;line-height:1.45;color:rgba(255,255,255,.88)}
.hb-it i{width:8px;height:8px;border-radius:4px;flex:none;background:rgba(255,255,255,.5)}
.hb-it i.r{background:#FF7A6B;box-shadow:0 0 0 4px rgba(255,122,107,.2)}.hb-it i.a{background:#F0A21A;box-shadow:0 0 0 4px rgba(240,162,26,.2)}
.hb-acts{display:flex;gap:12px;flex-wrap:wrap}
.hb-btn{display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:0 20px;border-radius:8px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#FFFFFF;font:700 14px Inter,sans-serif;cursor:pointer;transition:background .15s,border-color .15s}
.hb-btn:hover{background:rgba(255,255,255,.16)}
.hb-btn.pri{background:#F0A21A;border-color:#F0A21A;color:#16191B;box-shadow:0 6px 16px rgba(240,162,26,.35)}.hb-btn.pri:hover{background:#E39512}
.hb-glass{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:12px;color:#FFFFFF}
.hb-batch{display:flex;align-items:center;gap:16px;padding:12px 16px;text-align:left;font:inherit;cursor:pointer;transition:background .15s}.hb-batch:hover{background:rgba(255,255,255,.12)}
.hb-ring{flex:none}.hb-rt{fill:none;stroke:rgba(255,255,255,.14);stroke-width:8}.hb-rv{fill:none;stroke:#F0A21A;stroke-width:8;stroke-linecap:round}
.hb-rn{fill:#FFFFFF;font:700 20px Sora,Inter,sans-serif;text-anchor:middle}.hb-rl{fill:rgba(255,255,255,.6);font:700 10px Inter,sans-serif;text-anchor:middle}
.hb-bt{display:flex;flex-direction:column;gap:4px;min-width:0}.hb-bt b{font:700 17px Sora,Inter,sans-serif}.hb-bt>span:last-child{font-size:12px;color:rgba(255,255,255,.6)}
.hb-wx{padding:16px;display:flex;flex-direction:column;gap:12px}
.hb-wxh{display:flex;align-items:center;gap:12px}
.hb-sun{flex:none}.hb-sun circle{fill:#F0A21A}.hb-rays{stroke:#FFD58A;stroke-width:2.4;stroke-linecap:round;transform-origin:20px 20px;animation:hbSpin 18s linear infinite}
.hb-wxt{display:flex;flex-direction:column;min-width:0}.hb-wxt b{font:700 26px/1 Sora,Inter,sans-serif}.hb-wxt span{font-size:12px;color:rgba(255,255,255,.6)}
.hb-wxh .hb-pill{margin-left:auto}
.hb-bars{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;align-items:end;height:104px}
.hb-bars div{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;font-size:11px;color:rgba(255,255,255,.7);height:100%}
.hb-bars i{display:block;width:100%;border-radius:4px 4px 2px 2px;background:rgba(255,255,255,.28);transform-origin:bottom;animation:hbRise .6s ease-out both}
.hb-bars .hot i{background:linear-gradient(#FF7A6B,#C8443A)}.hb-bars .hot span{color:#FFB4AA}.hb-bars b{font-size:12px;line-height:16px;color:#FFFFFF}.hb-bars span{line-height:16px}
.hb-mut{margin:0;font-size:12px;color:rgba(255,255,255,.6)}
.hb-strip{position:relative;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));border-top:1px solid rgba(255,255,255,.1);background:rgba(0,0,0,.16)}
.hb-stat{display:flex;flex-direction:column;gap:4px;padding:12px 16px;min-width:0;border:0;border-left:1px solid rgba(255,255,255,.08);background:none;color:#FFFFFF;text-align:left;font:inherit}
.hb-stat:first-child{border-left:0}.hb-statb{cursor:pointer;transition:background .15s}.hb-statb:hover{background:rgba(255,255,255,.06)}
.hb-stat span{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.hb-stat b{font-size:20px;font-variant-numeric:tabular-nums}.hb-stat b.am{color:#FFD58A}.hb-stat b.ok{color:#3DD6A0}
.hb-stat em{font-style:normal;font-size:12px;color:rgba(255,255,255,.6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* the panel's own width decides (not the screen's): a side panel or a half-width window keeps the stacked layout */
@container hb (min-width:1280px){.hb-main{grid-template-columns:minmax(0,1fr) minmax(0,600px)}.hb-r{flex-direction:row;align-items:stretch}.hb-r>*{flex:1 1 0;min-width:0}
  .hb-batch{flex-direction:column;align-items:flex-start;justify-content:center;gap:12px}}
@container hb (max-width:1000px){.hb-main{grid-template-columns:minmax(0,1fr) 260px}.hb-h{font-size:21px}}
@container hb (max-width:760px){.hb-main{grid-template-columns:1fr}}
@media (max-width:768px){.hb-main{grid-template-columns:1fr;padding:16px;gap:16px}.hb-h{font-size:19px}.hb-by{display:none}.hb-face{width:64px;height:64px;margin:-4px 0}
  .hb-acts .hb-btn{flex:1;justify-content:center}.hb-acts .hb-btn:not(.pri){display:none}
  .hb-strip{grid-template-columns:repeat(2,minmax(0,1fr))}.hb-stat:nth-child(odd){border-left:0}.hb-stat:nth-child(n+3){border-top:1px solid rgba(255,255,255,.08)}.hb-stat b{font-size:17px}}
/* bigger flight on the Home briefing (12-13): same 30 s timing, but he grows about 2x in the air and flies out right across the greeting and back */
.hb-face{position:relative;z-index:3}
.hb-face svg.pr:not(.pc-rest):not(.pc-off) .pr-fly{animation-name:prFlyHb}
@keyframes prFlyHb{0.0%,41.333%{transform:translate(0px,0px) rotate(0deg) scale(1,1);animation-timing-function:cubic-bezier(.45,0,.25,1)}42.0%{transform:translate(0px,10px) rotate(0deg) scale(1.05,0.92);animation-timing-function:cubic-bezier(.45,0,.25,1)}43.333%{transform:translate(-4px,4px) rotate(0deg) scale(1,1);animation-timing-function:cubic-bezier(.45,0,.25,1)}44.333%{transform:translate(3px,-16px) rotate(0deg) scale(1,1);animation-timing-function:cubic-bezier(.45,0,.25,1)}45.333%{transform:translate(-3px,3px) rotate(0deg) scale(1.03,0.95);animation-timing-function:cubic-bezier(.45,0,.25,1)}46.667%{transform:translate(3px,-30px) rotate(1deg) scale(1,1);animation-timing-function:cubic-bezier(.45,0,.25,1)}48.0%{transform:translate(-3px,2px) rotate(0deg) scale(1.03,0.95);animation-timing-function:cubic-bezier(.45,0,.25,1)}49.333%{transform:translate(2px,-24px) rotate(-2deg) scale(1,1);animation-timing-function:cubic-bezier(.45,0,.25,1)}51.0%{transform:translate(48px,-40px) rotate(4deg) scale(1.1,1.1);animation-timing-function:cubic-bezier(.45,0,.25,1)}55.0%{transform:translate(288px,360px) rotate(10deg) scale(1.8,1.8);animation-timing-function:cubic-bezier(.45,0,.25,1)}60.0%{transform:translate(832px,450px) rotate(12deg) scale(2,2);animation-timing-function:cubic-bezier(.45,0,.25,1)}63.333%{transform:translate(1248px,470px) rotate(6deg) scale(2,2);animation-timing-function:cubic-bezier(.45,0,.25,1)}66.0%{transform:translate(1536px,450px) rotate(0deg) scale(2,2);animation-timing-function:cubic-bezier(.45,0,.25,1)}68.333%{transform:translate(1440px,430px) rotate(-8deg) scale(2,2);animation-timing-function:cubic-bezier(.45,0,.25,1)}73.333%{transform:translate(896px,445px) rotate(-12deg) scale(2,2);animation-timing-function:cubic-bezier(.45,0,.25,1)}76.667%{transform:translate(512px,465px) rotate(-8deg) scale(2,2);animation-timing-function:cubic-bezier(.45,0,.25,1)}81.667%{transform:translate(144px,430px) rotate(-6deg) scale(1.95,1.95);animation-timing-function:cubic-bezier(.45,0,.25,1)}85.0%{transform:translate(0px,220px) rotate(0deg) scale(1.4,1.4);animation-timing-function:cubic-bezier(.45,0,.25,1)}88.333%{transform:translate(0px,-40px) rotate(0deg) scale(1,1);animation-timing-function:cubic-bezier(.45,0,.25,1)}90.333%{transform:translate(0px,-8px) rotate(0deg) scale(1,1);animation-timing-function:cubic-bezier(.45,0,.25,1)}91.333%{transform:translate(0px,12px) rotate(0deg) scale(1.12,0.84);animation-timing-function:cubic-bezier(.45,0,.25,1)}92.333%{transform:translate(0px,-10px) rotate(0deg) scale(0.95,1.06);animation-timing-function:cubic-bezier(.45,0,.25,1)}93.333%{transform:translate(0px,2px) rotate(0deg) scale(1.03,0.97);animation-timing-function:cubic-bezier(.45,0,.25,1)}94.333%,100.0%{transform:translate(0px,0px) rotate(0deg) scale(1,1);animation-timing-function:cubic-bezier(.45,0,.25,1)}}
@media (prefers-reduced-motion:reduce){.hb-hero::before,.hb-rays,.hb-bars i{animation:none}}
`;document.head.appendChild(st);})();
