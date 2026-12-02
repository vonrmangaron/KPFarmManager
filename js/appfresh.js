// Keep every open ProdWise on the live version (2026-12-02). On 1 Dec a ProdWise window left open since
// before v324 was still running the old code: ticking loads Received there switched three morning silo
// readings to "delivery already in" and the feed forecast came out 120 t short. Now an open app checks
// the live version when it comes back to the screen, on focus and every 10 minutes; when a newer one
// is live it saves what's waiting to sync and reloads — straight away when nothing is being typed or
// edited, else as soon as the open form or unapplied settings are done.
let pwBootVer=null,pwStale=false,pwStaleToast=false,pwFreshBusyT=null;
async function pwLiveVer(){
  try{const r=await fetch('sw.js?fresh='+Date.now(),{cache:'no-store'});if(!r.ok)return null;
    const m=(await r.text()).match(/CACHE_NAME\s*=\s*'([^']+)'/);return m?m[1]:null;}catch(e){return null;}
}
function pwFreshBusy(){
  const a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&a.type!=='checkbox'&&a.type!=='radio')return true;
  try{if(typeof sdChanges==='function'&&sdChanges().length)return true;}catch(e){}
  try{if(typeof setupDraft!=='undefined'&&typeof suChanges==='function'&&Object.keys(setupDraft).some(g=>suChanges(g).length))return true;}catch(e){}
  // a form window open (add/edit a load or pickup, new batch…). Tool pages (Feed loads, Pickups, silo readings)
  // save each change as it's made, so they don't hold the update back.
  return !!document.querySelector('.sync-modal.open');
}
async function pwFreshReload(){
  try{if(typeof pushPending!=='undefined'&&pushPending&&typeof pushToCloud==='function'){clearTimeout(pushDebounceTimer);pushDebounceTimer=null;clearTimeout(pushMaxWaitTimer);pushMaxWaitTimer=null;pushPending=false;await Promise.race([pushToCloud(),new Promise(r=>setTimeout(r,6000))]);}}catch(e){}
  location.reload();
}
async function pwFreshCheck(){
  if(!pwStale){
    const v=await pwLiveVer();if(!v)return false;
    if(!pwBootVer){pwBootVer=v;return false;}
    if(v===pwBootVer)return false;
    pwStale=true;
  }
  if(pwFreshBusy()){
    if(!pwStaleToast&&typeof showToast==='function'){pwStaleToast=true;showToast('A newer ProdWise is ready — it updates as soon as you finish here.');}
    clearTimeout(pwFreshBusyT);pwFreshBusyT=setTimeout(pwFreshCheck,20000);return true;
  }
  await pwFreshReload();return true;
}
window.addEventListener('load',()=>{
  setTimeout(()=>{pwLiveVer().then(v=>{if(v&&!pwBootVer)pwBootVer=v;});},1500);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')pwFreshCheck();},true);
  window.addEventListener('focus',()=>{pwFreshCheck();});
  setInterval(()=>{if(document.visibilityState==='visible')pwFreshCheck();},10*60*1000);
});
