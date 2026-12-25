// Tasks inside ProdWise's own page — no frame (merging the apps, step 3, 25 Nov 2026).
// Tasks' page (cluckwise/index.html) is read and put in #cwRoot: its markup and its scripts (run here, once).
// Each app's styles are fenced to its own part of the page:
//   · Tasks' rules (its own and Bootstrap's) only reach inside #cwRoot: cluckwise/tasks-inline.css, made once per
//     release by tools/build-tasks-css.js (js/cwscope.js does the fencing). Its width rules ask #cwRoot's width
//     (container queries) and vh/vw are #cwRoot's size, so it lays out exactly as it did in the frame.
//   · ProdWise's rules never reach inside #cwRoot (fenced here, once, in the page's own style sheets).
// Both fences use :where(), which adds nothing to a rule's weight, so each app's own styles behave as before.
// ProdWise code that talked to the frame (cwFrame.contentWindow…) keeps working through a stand-in object.
// Speed: a few seconds after ProdWise opens, Tasks loads hidden in the background (tasks.js), so opening it is just a
// switch. Turned off (localStorage pw-tasks-inline = '0'), on a browser too old for the fences, or when Tasks' styles
// can't be loaded, Tasks opens in the frame as before.
const CW_INLINE_KEY='pw-tasks-inline',CW_INLINE_DEFAULT=true;
// Scripts both apps load: ProdWise has them already
const CW_SHARED_JS=/\/js\/(core|farmsync|taskstore|readings|reminders|reportform|farmkey|notify|plumo-face)\.js(\?|$)/;
// Style sheets made by shared scripts: they belong to both apps
const CW_SHARED_CSS=['plumoFaceCss','plumoMovesCss','fkCss','rdCss','pkCss','rfCss'];   // rdCss: task readings (js/readings.js), 2026-12-14
let cwInline=null,cwInlineFailed=false;
function cwInlineSupported(){
  try{return !!(window.CSS&&CSS.supports('selector(:where(a))')&&CSS.supports('selector(:not(a b))')&&CSS.supports('container-type:size')&&window.DOMParser&&window.ResizeObserver&&window.CWScope);}catch(e){return false;}
}
function cwInlineWanted(){
  if(cwInlineFailed||!cwInlineSupported())return false;
  try{const v=localStorage.getItem(CW_INLINE_KEY);if(v==='0')return false;if(v==='1')return true;}catch(e){}
  return CW_INLINE_DEFAULT;
}
// ── ProdWise's own style sheets: never inside #cwRoot (the fence goes on the element a rule styles, before any ::pseudo-element) ──
const CW_PSEUDO_EL=/(::?(?:before|after|first-line|first-letter|placeholder|selection|marker|backdrop|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+))+$/;
function cwFenceOne(sel){
  if(sel.includes('#cwRoot')||sel.includes('#cwDrag'))return sel;
  const m=sel.match(CW_PSEUDO_EL),base=m?sel.slice(0,m.index):sel,pe=m?m[0]:'';
  return (base||'*')+':where(:not(#cwRoot, #cwRoot *, #cwDrag, #cwDrag *))'+pe;
}
const cwFenceSel=sel=>CWScope.splitSel(sel).map(cwFenceOne).join(', ');
function cwFenceRules(rules){for(const r of rules){if(r.selectorText!==undefined){try{r.selectorText=cwFenceSel(r.selectorText);}catch(e){}if(r.cssRules&&r.cssRules.length)cwFenceRules(r.cssRules);}else if(r.cssRules)cwFenceRules(r.cssRules);}}
function cwFenceProdWiseCss(){
  for(const sh of document.styleSheets){
    const n=sh.ownerNode;if(!n||n.dataset.cwFenced||(n.id&&(CW_SHARED_CSS.includes(n.id)||/^cw/.test(n.id))))continue;
    if(n.tagName==='LINK'&&!/prodwise\.css/.test(n.href||''))continue;
    try{cwFenceRules(sh.cssRules);n.dataset.cwFenced='1';}catch(e){}
  }
}
// Tasks' guide scripts add their own small <style>: fence it to #cwRoot too
function cwScopeStyleEl(st){if(!st||st.dataset.cwScoped)return;st.textContent=CWScope.scopeCss(st.textContent);st.dataset.cwScoped='1';}
// ── the stand-in for the old frame ──
function cwFrameStandIn(root){
  const doc={documentElement:document.documentElement,body:root,querySelector:s=>root.querySelector(s),querySelectorAll:s=>root.querySelectorAll(s),getElementById:id=>document.getElementById(id)};
  return {id:'cwFrame',title:'Tasks',dataset:{},src:'inline',inline:true,contentWindow:window,contentDocument:doc,
    addEventListener(t,fn){if(t!=='load')return;if(cwInline&&cwInline.ready)setTimeout(fn,0);else if(cwInline)cwInline.waiting.push(fn);},
    removeEventListener(){},focus(){try{root.focus({preventScroll:true});}catch(e){}}};
}
function cwLoadScript(src){return new Promise(res=>{const s=document.createElement('script');s.src=src;s.onload=()=>res(true);s.onerror=()=>res(false);document.head.appendChild(s);});}
function cwRunInline(code){const s=document.createElement('script');s.textContent=code;document.body.appendChild(s);}
function cwLoadCss(href,id){return new Promise(res=>{const l=document.createElement('link');l.rel='stylesheet';l.href=href;if(id)l.id=id;l.onload=()=>res(true);l.onerror=()=>{l.remove();res(false);};document.head.appendChild(l);});}
// Tasks into the page (once). Resolves true when its scripts have run, false when it couldn't (then the frame is used).
// This page's release, from the number on its own files (tools/stamp.js); '' when they have none
const pwBuild=(()=>{const s=document.querySelector&&document.querySelector('script[src*="js/tasksinline.js?v="]');return s?s.getAttribute('src').split('?v=')[1]:'';})();
function cwMountInline(farm){
  if(cwInline)return cwInline.p;
  const root=document.createElement('div');root.id='cwRoot';root.className='cw-root';root.tabIndex=-1;
  document.body.appendChild(root);
  cwWindowsInView(root);
  cwInline={root,farm,ready:false,waiting:[]};
  cwFrame=cwFrameStandIn(root);
  cwInline.p=(async()=>{
    const base=new URL(CLUCKWISE_URL,location.href);
    // Tasks' page and its ready-made styles, side by side, both of this page's release
    const bv=pwBuild?'?v='+pwBuild:'';
    const [html,cssOk]=await Promise.all([
      fetch(new URL('index.html'+bv,base),{cache:'no-cache'}).then(r=>r.ok?r.text():null).catch(()=>null),
      cwLoadCss(new URL('tasks-inline.css'+bv,base).href,'cwCss')]);
    if(!html||!cssOk)throw new Error(!html?'Tasks page unavailable':'Tasks styles unavailable');
    // Another release came: never mix the two (2026-12-25). ProdWise loads again when nothing is being typed; until then
    // Tasks opens in the frame, which loads all its own files.
    const got=(html.match(/js\/core\.js\?v=(\d+)/)||[])[1]||'';
    if(pwBuild&&got!==pwBuild){if(typeof pwFreshNow==='function')pwFreshNow('prodwise-v'+got);throw new Error('Tasks is release '+got+', this page '+pwBuild);}
    const doc=new DOMParser().parseFromString(html,'text/html');
    for(const l of doc.querySelectorAll('link[rel="stylesheet"]')){
      const href=new URL(l.getAttribute('href'),base).href;
      if(/fonts\.googleapis/.test(href)&&!document.querySelector(`link[href="${href}"]`))cwLoadCss(href);
    }
    cwFenceProdWiseCss();
    // markup (scripts run below, in order)
    const scripts=[...doc.querySelectorAll('script')];scripts.forEach(s=>s.remove());
    doc.body.querySelectorAll('[src],[href]').forEach(el=>{['src','href'].forEach(a=>{const v=el.getAttribute(a);if(v&&!/^(?:[a-z]+:|\/|#|data:)/i.test(v))el.setAttribute(a,new URL(v,base).href);});});
    root.className+=' '+(doc.body.className||'');
    for(const n of [...doc.body.childNodes])root.appendChild(document.adoptNode(n));
    window.__cwInline={farm:farm||''};
    for(const s of scripts){
      const src=s.getAttribute('src');
      if(src){const abs=new URL(src,base).href;if(CW_SHARED_JS.test(abs)||[...document.scripts].some(x=>x.src===abs))continue;await cwLoadScript(abs);continue;}
      const code=s.textContent;
      if(/serviceWorker/.test(code)||/cw-onerail/.test(code)&&code.length<600)continue;   // the frame's first-paint rail and Tasks' own service worker
      try{cwRunInline(code);}catch(e){console.error('Tasks script',e);}
    }
    ['cwGuide2Css','cwGuideMgrCss'].forEach(id=>cwScopeStyleEl(document.getElementById(id)));
    cwInline.ready=true;
    const w=cwInline.waiting.splice(0);w.forEach(fn=>setTimeout(fn,0));
    return true;
  })().catch(e=>{
    // couldn't come in (e.g. no signal and never opened before): use the frame this time
    console.warn('Tasks opens in the frame:',e.message);
    cwInlineFailed=true;
    try{root.remove();}catch(er){}
    const wasOpen=typeof pwSection!=='undefined'&&pwSection==='tasks',waiting=cwInline.waiting.splice(0);
    cwInline=null;cwFrame=null;
    if(wasOpen&&typeof openTasksSection==='function')openTasksSection({push:false});
    else if(waiting.length&&typeof pwEnsureTasksFrame==='function')pwEnsureTasksFrame();
    if(waiting.length&&cwFrame)waiting.forEach(fn=>cwFrame.addEventListener('load',()=>setTimeout(fn,400),{once:true}));
    return false;
  });
  return cwInline.p;
}
// ── Theme and text size: in the frame each app heard the other's change as a 'storage' event; on one page the browser
// doesn't send it to the page that made the change, so it is sent here (only these keys, only when the value changes) ──
const CW_SHARED_KEYS=new Set(['prodwise_vm_theme_v1','prodwise_text_size_v1']);
(function(){
  try{const S=Storage.prototype,set=S.setItem;
    S.setItem=function(k,v){
      const echo=cwInline&&this===window.localStorage&&CW_SHARED_KEYS.has(k),old=echo?this.getItem(k):null;
      set.call(this,k,v);
      if(echo&&old!==String(v))setTimeout(()=>{try{window.dispatchEvent(new StorageEvent('storage',{key:k,oldValue:old,newValue:String(v),url:location.href}));}catch(e){}},0);
    };}catch(e){}
})();
// ── One Settings (2026-11-26): ProdWise draws the Settings page for both sections — header, menu, background, bottom
// bar. A Tasks page (Alerts, Display, Calendar…) fills only ProdWise's content area: #cwRoot sits over #stTasksSlot and
// Tasks shows just that page (window.__cwSlot in Tasks). A Tasks button there that opens more of Tasks shows all of Tasks.
let cwSlotOn=null;
function cwSlotPlace(){
  const slot=document.getElementById('stTasksSlot'),R=cwInline&&cwInline.root;if(!slot||!R)return;
  const r=slot.getBoundingClientRect();let bottom=window.innerHeight;
  const nav=document.querySelector('.mobile-bottom-nav');if(nav&&nav.offsetParent){const n=nav.getBoundingClientRect();if(n.height&&n.top>r.top)bottom=Math.min(bottom,n.top);}
  const h=Math.max(160,Math.floor(bottom-r.top));
  if(Math.abs(slot.offsetHeight-h)>1)slot.style.height=h+'px';
  const s=R.style;s.top=r.top+'px';s.left=r.left+'px';s.width=r.width+'px';s.height=h+'px';
}
function cwSlotClear(){
  cwSlotOn=null;document.body.classList.remove('pw-tasks-slot');
  if(cwInline){const s=cwInline.root.style;s.top=s.left=s.width=s.height='';if(cwInline.ready&&window.__cwSlot)window.__cwSlot(null);}
}
function pwTasksSlotSync(){
  const slot=document.getElementById('stTasksSlot');
  const want=slot&&pwSection==='production'&&typeof activeTab!=='undefined'&&activeTab==='farmsettings'&&SET_TASKS_PAGES.includes(setTab)?setTab:null;
  if(!want){if(cwSlotOn)cwSlotClear();return;}
  if(cwSlotOn===want&&document.body.classList.contains('pw-tasks-slot')){cwSlotPlace();return;}
  cwSlotOn=want;
  const go=()=>{
    if(cwSlotOn!==want||!document.getElementById('stTasksSlot'))return;
    if(!(cwInline&&cwInline.ready&&window.__cwSlot)){cwSlotOn=null;if(typeof setOpenInTasks==='function')setOpenInTasks(want);return;}   // Tasks is in the frame after all
    window.__cwSlot(want);cwSlotPlace();document.body.classList.add('pw-tasks-slot');
  };
  if(cwInline&&cwInline.ready)go();
  else{if(typeof pwEnsureTasksFrame==='function')pwEnsureTasksFrame();if(cwFrame)cwFrame.addEventListener('load',go,{once:true});}
}
// Tasks closed its Settings page to open something else: show all of Tasks
function pwTasksSlotLeave(){if(!cwSlotOn)return;cwSlotClear();if(typeof openTasksSection==='function')openTasksSection();}
window.addEventListener('resize',()=>{if(cwSlotOn)cwSlotPlace();});
document.addEventListener('scroll',()=>{if(cwSlotOn)cwSlotPlace();},true);
// where #cwRoot sits: where the frame sat. Hidden, it keeps its own size (Tasks measures it) but draws nothing inside.
(function(){
  const st=document.createElement('style');st.id='cwHostCss';
  st.textContent=`#cwRoot{position:fixed;left:0;right:0;top:env(safe-area-inset-top,0px);bottom:max(0px,calc(env(safe-area-inset-bottom,0px) - 14px));height:calc(100% - env(safe-area-inset-top,0px) - max(0px,calc(env(safe-area-inset-bottom,0px) - 14px)));z-index:5000;visibility:hidden;content-visibility:hidden;pointer-events:none;container:cwroot/size;contain:size layout style;overflow-x:hidden;overflow-y:auto;isolation:isolate;outline:none}
#cwRoot:has(>.form-modal.open,>.mlog-page.open,>.reports-modal.open,>.history-drawer.open:not(.settings-drawer)){overflow-y:hidden}
#cwRoot #bottomNav{padding-bottom:0}
@media (max-width:760px){html.has-home-bar body #cwRoot .shell{padding-bottom:64px}}
body.pw-in-tasks #cwRoot{visibility:visible;content-visibility:visible;pointer-events:auto}
@media (min-width:1109px){body.pw-in-tasks #cwRoot{left:84px}}
body.pw-tasks-slot:not(.pw-in-tasks) #cwRoot{visibility:visible;content-visibility:visible;pointer-events:auto;right:auto;bottom:auto;z-index:40}
.st2-slot{display:block;position:relative;min-height:160px}
.st2-slot-wait{display:block;padding:24px 4px;color:var(--muted,#888);font-size:13px}
body.pw-tasks-slot .st2-slot-wait{visibility:hidden}`;
  document.head.appendChild(st);
})();
// Tasks' windows open where you are looking (2026-12-23). #cwRoot is what scrolls, and its layout containment makes fixed
// windows scroll with it: opened with the page a little way down, a window sat that much too high (its title cut off on a
// phone). An opening window is moved down by the same amount, and the page behind stays still while one is open (cwHostCss).
// 2026-12-25: full pages too (Routine, Prep, Maintenance, History): opened from a planner scrolled down they sat off the top.
// Not Settings: ProdWise draws that one in its own page (#stTasksSlot).
const CW_IN_VIEW='.form-modal,#scrim,.mlog-page,.reports-modal,.history-drawer:not(.settings-drawer)';
function cwWindowsInView(root){
  new MutationObserver(list=>{for(const m of list){const e=m.target;if(e.parentNode!==root||!e.matches(CW_IN_VIEW))continue;
    const on=e.classList.contains(e.id==='scrim'?'show':'open');if(on===!!e._cwOn)continue;e._cwOn=on;
    if(on){const y=root.scrollTop;e.style.translate=y?`0 ${y}px`:'';}
    else setTimeout(()=>{if(!e._cwOn)e.style.translate='';},400);}
  }).observe(root,{subtree:true,attributes:true,attributeFilter:['class']});
}
// Tasks never scrolls sideways (2026-12-03). #cwRoot's layout containment makes Tasks' own fixed panels (Settings,
// History), parked just past its right edge, count as scrollable width — 420 px on a computer, a whole screen on
// a phone — so a sideways swipe or a scroll-into-view slid all of Tasks left (the Maintenance board half off the
// screen with an empty strip on the right). overflow-x:hidden stops swipes; this puts it back if code scrolls it.
document.addEventListener('scroll',e=>{const t=e.target;if(t&&t.id==='cwRoot'&&t.scrollLeft)t.scrollLeft=0;},true);
// The card that follows the finger while a task is dragged (2026-12-05). Tasks' drag lists put that copy on the page
// body (Sortable fallbackOnBody), outside #cwRoot, where Tasks' styles don't reach: it showed unstyled, its icon at full
// size. It goes into #cwDrag instead: Tasks' rules reach it there (js/cwscope.js), with #cwRoot's classes (theme) and
// width (so its width rules answer the same). #cwDrag sits at the screen's top-left corner with no size of its own, so
// the copy's screen position is unchanged (an iPhone's page-placed copy: #cwDrag moves up by the page's scroll); nothing in it takes a tap. Tasks' page-wide rules (the page glow and backdrop it draws with ::before/::after) are
// off on #cwDrag: on 5 Dec they filled the whole screen while dragging.
(function(){
  const st=document.createElement('style');st.id='cwDragCss';
  st.textContent='#cwDrag{position:fixed!important;left:0;top:0;height:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;background:none!important;overflow:visible!important;pointer-events:none!important;z-index:6000!important;container:cwroot/inline-size}#cwDrag::before,#cwDrag::after{content:none!important;display:none!important}';
  document.head.appendChild(st);
  let fromTasks=false;
  document.addEventListener('pointerdown',e=>{fromTasks=!!(cwInline&&cwInline.root&&cwInline.root.contains(e.target));},true);
  document.addEventListener('touchstart',e=>{fromTasks=!!(cwInline&&cwInline.root&&cwInline.root.contains(e.target));},{capture:true,passive:true});
  function host(){
    let h=document.getElementById('cwDrag');
    if(!h){h=document.createElement('div');h.id='cwDrag';h.setAttribute('aria-hidden','true');document.body.appendChild(h);}
    h.className=[...cwInline.root.classList].filter(c=>c!=='cw-slot').join(' ');h.style.width=cwInline.root.clientWidth+'px';return h;
  }
  new MutationObserver(ms=>{
    if(!fromTasks||!cwInline||!cwInline.root)return;
    for(const m of ms)for(const n of m.addedNodes)
      if(n.nodeType===1&&n.parentNode===document.body&&n.classList.contains('sortable-fallback')){
        // on iPhone Sortable places the copy from the page's top (absolute), elsewhere from the screen's (fixed)
        const h=host(),abs=getComputedStyle(n).position==='absolute';
        h.style.left=(abs?-window.scrollX:0)+'px';h.style.top=(abs?-window.scrollY:0)+'px';h.appendChild(n);
      }
  }).observe(document.body,{childList:true});
})();
