// ── Daily shed card: one tap from anywhere (2026-12-13, approved mockup board ShedCardBtn on 9NaUuBvPcPyPZrj74E2yZy) ──
// The user: 'daily Shed card will be the most I check everyday, can we have a shortcut key to open it or a button
// somewhere visible'. A "Shed cards" button in the top bar on every page (left of the alerts bell): amber with
// "N to do" while today's sheds aren't all applied, white with a green ✓ when they are. It (or the D key, when you're
// not typing) opens today's card at the first shed not done yet. The Tools entry stays.
const SCB_IC='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h6"/></svg>';
function scbState(){
  try{
    const k=scToday(),on=scShedsOn(k);if(!on.length)return null;
    if(!sc.list)return {k,on,total:on.length,done:null,first:on[0]};
    const todo=on.filter(i=>scStatus(k,i).cls!=='ok');
    // 2026-12-16 (the user: 'make sure it checks as well if it was sent to pmts and ileader'): how many of today's
    // applied cards are in PMTS / iLeader (the script's tick or Done by hand), and how many differ from the card
    const M=sc.list.marks||{},C=sc.list.cards||{},ids=on.map(i=>scId(k,i.shed)).filter(id=>C[id]);
    const pm=ids.filter(id=>(M[id]||{}).pmts).length,il=ids.filter(id=>(M[id]||{}).ileader).length,diff=ids.filter(id=>(M[id]||{}).pmtsDiff||(M[id]||{}).ileaderDiff).length;
    return {k,on,total:on.length,done:on.length-todo.length,first:todo[0]||on[0],pm,il,diff};
  }catch(e){return null;}
}
function scbPaint(){
  const b=document.getElementById('scbBtn');if(!b)return;
  const s=scbState();b.hidden=!s;if(!s)return;
  const all=s.done!=null&&s.done===s.total,left=s.done==null?null:s.total-s.done;
  b.classList.toggle('done',all);
  b.querySelector('.scb-n').textContent=s.done==null?'':all?'✓ '+s.total:left+(window.matchMedia('(max-width:760px)').matches?'':' to do');
  b.querySelector('.scb-n').hidden=s.done==null;
  const t=`Today's daily shed cards${s.done==null?'':' · '+s.done+' of '+s.total+' checked'+(s.pm!=null?` · PMTS ${s.pm} of ${s.total} · iLeader ${s.il} of ${s.total}`:'')} (press D from any page)`;
  b.title=t;b.setAttribute('aria-label',t);
}
function scbOpen(){
  const s=scbState();
  if(typeof rsClose==='function'){const m=document.getElementById('rsModal');if(m&&m.classList.contains('open'))rsClose();}
  if(typeof closeToolPages==='function')try{closeToolPages();}catch(e){}
  sc.date=scToday();sc.catch=false;sc.glance=false;sc.err='';sc.bad=[];
  if(s&&s.first)sc.shed=s.first.shed;
  activeTab='shedcard';
  if(typeof inlineDeliveryState!=='undefined')inlineDeliveryState=null;
  if(typeof inlinePickupState!=='undefined')inlinePickupState=null;
  render();try{window.scrollTo(0,0);}catch(e){}
  if(sc.listState==='idle'||!sc.list)scLoad();
}
function scbPlace(){
  if(document.getElementById('scbBtn')){scbPaint();return;}
  const bell=document.querySelector('#pageHeader .alerts-bell-wrap');if(!bell)return;
  const anchor=document.getElementById('rossBtn')&&document.getElementById('rossBtn').parentNode===bell.parentNode?document.getElementById('rossBtn'):bell;
  anchor.insertAdjacentHTML('beforebegin',`<button type="button" class="scb-btn" id="scbBtn" hidden>${SCB_IC}<span class="scb-l">Shed cards</span><span class="scb-n" hidden></span><kbd class="scb-k" aria-hidden="true">D</kbd></button>`);
  document.getElementById('scbBtn').addEventListener('click',scbOpen);
  scbPaint();
  if(skovFarm()&&sc.listState==='idle')setTimeout(()=>scLoad(),1500);
}
document.addEventListener('keydown',e=>{
  if(e.key!=='d'&&e.key!=='D')return;
  if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
  const t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;
  if(!document.getElementById('scbBtn')||document.getElementById('scbBtn').hidden)return;
  e.preventDefault();scbOpen();
});
// keep the count fresh: after the cards load or are applied, and once a minute
if(typeof scLoad==='function'){const _scl=scLoad;scLoad=async function(...a){const r=await _scl.apply(this,a);scbPaint();return r;};}
if(typeof scRerender==='function'){const _scr=scRerender;scRerender=function(...a){const r=_scr.apply(this,a);scbPaint();return r;};}
document.addEventListener('DOMContentLoaded',()=>setTimeout(scbPlace,0));
setInterval(()=>{if(document.visibilityState==='visible')scbPlace();},30000);
(function(){const st=document.createElement('style');st.id='scbCss';st.textContent=`
.scb-btn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:8px;border:1px solid #F0A21A;background:#F0A21A;color:#16191B;font:700 14px Inter,sans-serif;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s}
.scb-btn:hover{background:#E39512;border-color:#E39512}
.scb-btn[hidden]{display:none}
.scb-n{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:#16191B;color:#FFFFFF;font-size:12px}
.scb-n[hidden]{display:none}
.scb-k{font:700 11px Inter,sans-serif;padding:2px 6px;border-radius:4px;background:rgba(22,25,27,.12)}
.scb-btn.done{background:var(--surface);border-color:var(--line);color:var(--ink)}
.scb-btn.done:hover{border-color:#F0A21A;background:var(--surface)}
.scb-btn.done .scb-n{background:rgba(11,110,93,.14);color:#0B6E5D}
.scb-btn.done .scb-k{background:var(--surface-soft)}
@media (max-width:760px){.scb-btn{padding:0 12px}.scb-k{display:none}.scb-l{font-size:0}.scb-l::after{content:'Cards';font-size:14px}}
`;document.head.appendChild(st);})();
