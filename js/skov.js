// ── SKOV FarmOnline: mortality straight from the SKOV controllers (approved mockup, 2026-12-11) ──
// The farm-skov worker (workers/farm-skov.js) holds the FarmOnline login ENCRYPTED and reads every shed's dead and
// culled every hour. ProdWise only ever gets numbers:
//   • Settings › SKOV FarmOnline: connect (the login goes over HTTPS to the worker; nothing is kept on this device)
//   • Each shed card (pair › Overview): water vs the Guide, today's dead/culled, batch totals; shed totals fill in
//   • Pair › Day by day: dead · culled and water per day, from the first day it read (11 Dec 2026 for Kiripark 1)
// Rules: total = dead + culled (the number managers typed before). A number typed after SKOV's last read is kept
// until SKOV's next read. A shed whose SKOV day is far from its ProdWise day (another batch) is never filled in.
const SKOV_WORKER_URL='https://farm-skov.vonrmangaron.workers.dev';
const SKOV_POLL_MS=15*60e3;
let skov={st:null,stState:'idle',stErr:'',now:null,nowErr:'',hist:null,histErr:'',busy:'',form:{site:'',user:'',pass:''},editing:false,sure:'',changed:{},skip:{},lastPoll:0};

function skovFarm(){return syncFarmName?sanitizeUserFarmName(syncFarmName):'';}
function skovFlagKey(){return 'pw-skov:'+skovFarm();}
function skovOn(){try{return !!skovFarm()&&localStorage.getItem(skovFlagKey())==='1';}catch(e){return false;}}
function skovSetOn(on){try{if(on)localStorage.setItem(skovFlagKey(),'1');else localStorage.removeItem(skovFlagKey());}catch(e){}}
async function skovCall(action,body){
  if(!skovFarm())return {status:0,j:{error:'Connect ProdWise to your farm first (Settings › Sync & cloud).'}};
  if(!navigator.onLine)return {status:0,j:{error:'You are offline — try again when connected.'}};
  try{
    const res=await fetch(`${SKOV_WORKER_URL}/?action=${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({farm:skovFarm()},body||{}))});
    let j=null;try{j=await res.json();}catch(e){}
    return {status:res.status,j:j||{}};
  }catch(e){return {status:0,j:{error:'Can’t reach the SKOV worker. If it isn’t set up in Cloudflare yet, see the steps below.',down:true}};}
}
function skovErrText(r){
  const j=r&&r.j||{};
  if(r&&r.status===401)return 'Sign in to this farm with the manager password first (Settings › Security).';
  if(j.needPw)return 'Turn on the farm passwords first (Settings › Security). The SKOV login is only kept for a farm with passwords.';
  if(j.setup)return 'The SKOV worker isn’t finished in Cloudflare yet (storage or secret missing).';
  return j.error||'Something went wrong. Try again.';
}

// ── Fill in each shed's total from SKOV ──
function skovShedNow(id){return skov.now&&skov.now.sheds?skov.now.sheds[String(id)]||null:null;}
function skovTotal(s){return s&&s.dead!=null&&s.culled!=null?s.dead+s.culled:null;}
function skovApply(now){
  if(!farmData||!now||!now.sheds)return 0;
  const today=dateOnly(new Date());let n=0,stamped=0;const words=[];skov.skip={};
  for(const shed of farmData.sheds||[]){
    const s=now.sheds[String(shed.id)],tot=skovTotal(s);if(tot==null)continue;
    const placed=shed.placementDate?dateOnly(shed.placementDate):null,clean=shed.cleanoutDate?dateOnly(shed.cleanoutDate):null;
    if(shed.closed||!placed||placed>today||(clean&&clean<today)||!(Number(shed.initialPopulation)>0)){skov.skip[shed.id]={why:'out'};continue;}
    const age=mgrDays(placed,today);
    if(s.day!=null&&Math.abs(s.day-age)>3){skov.skip[shed.id]={why:'day',skov:s.day,pw:age};continue;}
    if(tot>Number(shed.initialPopulation)){skov.skip[shed.id]={why:'big'};continue;}
    if((Number(shed.mortTypedAt)||0)>(now.at||0)){skov.skip[shed.id]={why:'typed',at:shed.mortTypedAt};continue;}
    const old=Math.max(0,Number(shed.mortality)||0);
    if(tot!==old){skov.changed[shed.id]=old;shed.mortality=tot;shed.mortalityUpdatedAt=today;n++;words.push(`Shed ${shed.id} ${tot.toLocaleString('en-US')}`);}
    // same total, but read today: counts as updated (no "Enter mortality" reminder)
    else if(!shed.mortalityUpdatedAt||dateOnly(shed.mortalityUpdatedAt)<today){shed.mortalityUpdatedAt=today;stamped++;}
  }
  if(stamped&&!n){saveState();schedulePush();}
  if(n){
    if(typeof pwActivity==='function')pwActivity('mortality','Mortality from SKOV: '+words.join(', '));
    saveState();schedulePush();autoPlanCache=new Map();farmRangeCache=null;scheduleRender(60);
  }
  return n;
}
async function skovRefresh(force){
  if(!skovFarm())return;
  skov.busy=force?'refresh':skov.busy;skov.lastPoll=Date.now();
  const r=await skovCall('now',{refresh:!!force});
  skov.busy='';
  const j=r.j||{};
  if(r.status===200&&j.connected===false){skovSetOn(false);skov.now=null;skov.st={connected:false};}
  else if(r.status===200&&j.sheds){skovSetOn(true);skov.now=j;skov.nowErr=j.stale?(j.error||'SKOV could not be read'):'';skovApply(j);}
  else skov.nowErr=skovErrText(r);
  if(force&&r.status===200&&j.sheds&&!j.stale)showToast('Read SKOV at '+fmtClock(j.at)+'.');
  else if(force&&skov.nowErr)showToast(skov.nowErr,true);
  skovRefreshSettings();
  if(r.status===200&&j.sheds){skovLoadHistory();skovLoadWater();}else skovRerender();
}
async function skovLoadHistory(){
  const r=await skovCall('history');
  if(r.status===200&&r.j&&r.j.days){skov.hist=r.j;skov.histErr='';}else skov.histErr=skovErrText(r);
  skovRerender();
}
async function skovLoadStatus(){
  skov.stState='loading';skovRefreshSettings();
  const r=await skovCall('status');
  if(r.status===200&&r.j){skov.st=r.j;skov.stState='ready';skov.stErr='';skovSetOn(!!r.j.connected);}
  else{skov.stState='error';skov.stErr=skovErrText(r);}
  skovRefreshSettings();
  return skov.st;
}
// Every 15 minutes while ProdWise is open (the worker reads FarmOnline at most every 15 minutes, every hour by itself)
function skovPoll(){
  if(!farmData||document.visibilityState==='hidden')return;
  // v362: a device that never opened Settings › SKOV has no 'pw-skov' flag, so it never asked for water (mortality
  // still arrived through the cloud, so nothing looked wrong). Ask once per session; a good reply turns the flag on.
  if(!skovOn()){if(skov.probed||!skovFarm()||!navigator.onLine)return;skov.probed=true;skovRefresh(false);return;}
  if(!skov.whr&&!skov.whrErr)skovLoadHours();
  if(Date.now()-skov.lastPoll<SKOV_POLL_MS-5e3)return;
  skovRefresh(false);
}
setInterval(skovPoll,60e3);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')skovPoll();});
setTimeout(skovPoll,4000);

// ── On each shed (approved mockup, 2026-12-11): the Mortality page is gone; each shed card on the pair's Overview
// has a "From SKOV" box (water vs the Guide, today's dead/culled, the batch totals) and the pair has Day by day. ──
// The Guide's water standard (cluckwise/index.html GUIDE_ROSS_FEED × GUIDE_WATER_RATIO): Ross 308 feed a bird a day × 1.8
const SKOV_GUIDE_FEED=[0,12,16,20,24,27,31,35,39,44,48,52,57,62,67,72,77,83,88,94,100,105,111,117,122,128,134,139,145,150,156,161,166,171,176,180,185,189,193,197,201,204,207,211,213,216,219,221,223,225,227,229,230,231,233,233,234,234,234,234,234];
function skovGuideMl(age){age=Math.floor(Number(age)||0);return age<=0?0:Math.round(SKOV_GUIDE_FEED[Math.min(60,age)]*1.8);}
function skovWaterTone(pct){return pct>=85&&pct<=115?'ok':pct>=70&&pct<=130?'warn':'bad';}
let skovTypeOpen=null;   // shed id whose Type total box is open
const skovN=v=>v==null?'–':Number(v).toLocaleString('en-US');
function skovReadChip(){
  const n=skov.now;if(!n)return '';
  const old=Date.now()-(n.at||0)>2*3600e3||!!skov.nowErr;
  const when=n.at?(iso(new Date(n.at))===iso(new Date())?fmtClock(n.at):fmtShortNoYear(new Date(n.at))+' '+fmtClock(n.at)):'';
  return `<span class="skv-src${old?' old':''}" title="${escapeAttr(old?(skov.nowErr||'SKOV hasn’t been read for a while')+' — numbers from the last read':'Read from the SKOV controllers (FarmOnline) at '+when+'. Tap to read again.')}" data-skov-refresh role="button" tabindex="0"><i></i>${old?'last read':'read'}<span>${escapeHtml(when)}</span></span>`;
}
// The check line: only when something changed or a SKOV number wasn't used
function skovCheckHtml(shed){
  const sk=skov.skip[shed.id],s=skovShedNow(shed.id),tot=skovTotal(s),pw=Math.max(0,Number(shed.mortality)||0);
  if(sk&&sk.why==='day')return `<div class="skv-chk warn" title="SKOV’s day count doesn’t match this shed in ProdWise, so its numbers aren’t used">SKOV day ${sk.skov}, ProdWise day ${sk.pw} — not used</div>`;
  if(sk&&sk.why==='typed')return `<div class="skv-chk warn" title="Typed after SKOV’s last read; SKOV’s next read replaces it">Typed ${pw.toLocaleString('en-US')} at ${fmtClock(sk.at)} · SKOV’s next read replaces it</div>`;
  if(sk&&sk.why==='big')return `<div class="skv-chk warn" title="More than the birds placed in ProdWise — check the placement">SKOV total is more than the birds placed — not used</div>`;
  if(skov.changed[shed.id]!=null&&tot!=null)return `<div class="skv-chk warn" title="ProdWise had a different total; SKOV’s number is used">ProdWise had ${skov.changed[shed.id].toLocaleString('en-US')} · now ${tot.toLocaleString('en-US')}</div>`;
  return '';
}
function skovTypeBoxHtml(shed){
  const pw=Math.max(0,Number(shed.mortality)||0);
  return `<div class="skv-type" data-skov-typebox="${shed.id}"><label><span>Total morts so far (dead + culled)</span><input type="number" min="0" step="1" inputmode="numeric" data-skov-typein="${shed.id}" value="${pw}" aria-label="Shed ${shed.id}: total dead + culled so far this batch" title="Total birds dead and culled in this shed so far this batch"></label>
    <div class="skv-type-b"><button type="button" class="skv-btn" data-skov-typecancel title="Close without saving">Cancel</button><button type="button" class="skv-btn pri" data-skov-typesave="${shed.id}" title="Save this shed’s total">Save</button></div></div>`;
}
function skovShedBoxHtml(shed){
  if(!farmData||!shed)return '';
  const on=skovOn()||!!skov.now,today=dateOnly(new Date());
  const editBtn=`<button type="button" class="skv-ed" data-skov-type="${shed.id}" title="${on?'Type the total by hand (only if SKOV can’t be reached)':'Type this shed’s total morts (dead + culled)'}" aria-label="Type total morts for Shed ${shed.id}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg><span>${on?'Type instead':'Type total'}</span></button>`;
  if(!on){
    const u=shed.mortalityUpdatedAt?dateOnly(shed.mortalityUpdatedAt):null;
    return `<div class="skv-box skv-off"><div class="skv-bh"><span>Morts <b>${Math.max(0,Number(shed.mortality)||0).toLocaleString('en-US')}</b>${u?` · updated ${mgrDays(u,today)===0?'today':escapeHtml(fmtShortNoYear(u))}`:''}</span>${editBtn}</div>${skovTypeOpen===String(shed.id)?skovTypeBoxHtml(shed):''}</div>`;
  }
  const s=skovShedNow(shed.id);
  const head=`<div class="skv-bh"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z"/></svg><b>From SKOV</b>${skovReadChip()}<span class="skv-grow"></span>${editBtn}</div>`;
  if(!s)return `<div class="skv-box">${head}<div class="skv-none">${skov.now?`Not found in SKOV — check the shed is named “Shed ${shed.id}” in FarmOnline.`:skov.nowErr?escapeHtml(skov.nowErr):'Reading SKOV…'}</div>${skovTypeOpen===String(shed.id)?skovTypeBoxHtml(shed):''}</div>`;
  const placed=Number(shed.initialPopulation)||Number(s.stocked)||0,tot=skovTotal(s);
  // Water against the Guide: birds now × Ross 308 water for the day (feed × 1.8), as on the Guide page
  let water='';
  if(s.water24!=null){
    const age=shed.placementDate?ageInDays(shed,today):null,live=Math.max(0,liveAtStartOfDay(shed,today)),ml=skovGuideMl(age),std=Math.round(live*ml/1000);
    const pct=std>0?Math.round(s.water24/std*100):null,tone=pct!=null?skovWaterTone(pct):'',max=Math.max(s.water24,std)*1.15||1;
    const dW=s.waterY!=null?Math.round(s.water24-s.waterY):null;
    water=`<div class="skv-wr"><span class="skv-wi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.7 6.3 8.4a8 8 0 1 0 11.4 0z"/></svg></span>
      <div class="skv-wm"><div class="skv-wv"><b>${skovN(Math.round(s.water24))} L</b><span>water · last 24 h (meter 1)</span></div>
        ${std>0?`<div class="skv-wbar" role="img" aria-label="${skovN(Math.round(s.water24))} litres against the Guide's ${skovN(std)}"><i class="${tone}" style="width:${Math.min(100,s.water24/max*100).toFixed(1)}%"></i><u style="left:${(std/max*100).toFixed(1)}%" title="Guide: ${skovN(std)} L"></u></div>`:''}
        <div class="skv-wsub">${std>0?`Guide <b>${skovN(std)} L</b> · ${skovN(live)} birds × ${ml} ml (day ${age})`:'No Guide figure (no birds or age)'}${s.waterY!=null?` · yesterday <b>${skovN(Math.round(s.waterY))} L</b>${dW!=null?` (${dW>=0?'+':'−'}${skovN(Math.abs(dW))})`:''}`:''}</div></div>
      ${pct!=null?`<span class="skv-wp ${tone}" title="Water against the Guide (Ross 308 water for the day × birds now). Green 85–115 %, amber 70–85 or 115–130 %, red outside: too little can mean sick birds or a blocked line, too much a leak.">${pct}% of Guide</span>`:''}</div>`;
  }
  const t=skovTodayRow(shed.id),p=placed>0&&tot!=null?tot/placed*100:null;
  return `<div class="skv-box" data-skov-shed="${shed.id}">${head}${water}
    <div class="skv-mr"><div class="skv-mc"><span class="skv-k">Today so far</span><div class="skv-trio"><span title="Found dead since midnight (SKOV’s day)">Dead<b>${skovN(t.d)}</b></span><span title="Culled since midnight">Culled<b>${skovN(t.c)}</b></span><span class="tot" title="Dead + culled since midnight">Total<b>${t.d!=null&&t.c!=null?t.d+t.c:'–'}</b></span></div></div>
      <div class="skv-mc"><span class="skv-k">This batch</span><div class="skv-trio"><span title="Found dead this batch">Dead<b>${skovN(s.dead)}</b></span><span title="Culled this batch">Culled<b>${skovN(s.culled)}</b></span><span class="tot" title="All morts: dead + culled">Morts<b>${skovN(tot)}</b></span><span title="Dead + culled ÷ birds placed (${skovN(placed)})">Mortality<b>${p!=null?p.toFixed(2)+'%':'–'}</b></span></div></div></div>
    ${skovCheckHtml(shed)}${skovTypeOpen===String(shed.id)?skovTypeBoxHtml(shed):''}</div>`;
}
function skovTodayRow(id){
  const h=skov.hist&&skov.hist.days,day=skov.now&&skov.now.day,r=h&&day&&h[day]&&h[day][String(id)];
  const s=skovShedNow(id)||{};
  return {d:s.deadToday!=null?s.deadToday:r?r.d:null,c:s.culledToday!=null?s.culledToday:r?r.c:null};
}
function skovSaveTyped(id){
  const shed=farmData&&(farmData.sheds||[]).find(s=>String(s.id)===String(id));if(!shed)return;
  const inp=document.querySelector(`[data-skov-typein="${id}"]`);const v=inp?String(inp.value).trim():'';
  const n=Number(v);
  if(v===''||!Number.isFinite(n)||n<0||Math.floor(n)!==n){showToast('Whole birds only.',true);return;}
  if(n>(Number(shed.initialPopulation)||0)){showToast('More than the birds placed.',true);return;}
  shed.mortality=n;shed.mortalityUpdatedAt=dateOnly(new Date());shed.mortTypedAt=Date.now();delete skov.changed[shed.id];
  if(skov.now)skov.skip[shed.id]={why:'typed',at:shed.mortTypedAt};
  if(typeof pwActivity==='function')pwActivity('mortality',`Shed ${shed.id} morts typed: ${n.toLocaleString('en-US')}`);
  skovTypeOpen=null;saveState();schedulePush();autoPlanCache=new Map();farmRangeCache=null;render();
  showToast(`Shed ${shed.id}: ${n.toLocaleString('en-US')} morts saved.`);
}
// Day by day for the pair (enhanced 2026-12-11, the user: "clear separation of two sheds and add filter 7 14 21 days
// and custom"): each shed is its own column group (Dead, Culled, Water, vs Guide) with a coloured band, a divider and
// a tint; filters Last 7 / 14 / 21 days, This batch, Custom; water back to day 1 (SKOV's history), dead · culled from
// the first SKOV read; a totals row for the days shown. On a phone only the shed picked with the Shed switch shows.
const skovRange={};   // per pair: {r:'7'|'14'|'21'|'batch'|'custom', from, to}
function skovRangeOf(g){return skovRange[g]||(skovRange[g]={r:'7',from:'',to:''});}
function skovPairRows(g){
  const sheds=shedsForGroup(g).filter(s=>s.placementDate);
  const h=skov.hist&&skov.hist.days||{},today=dateOnly(new Date()),tIso=iso(today);
  const first=sheds.map(s=>dateOnly(s.placementDate)).sort((a,b)=>a-b)[0];
  const per={};sheds.forEach(sh=>{per[sh.id]={};skovWaterDays(sh).forEach(o=>{per[sh.id][o.k]=o;});});
  const keys=new Set(Object.keys(h));
  ['dead','culled'].forEach(f=>{const m=skov.whist&&skov.whist[f];if(m)sheds.forEach(sh=>Object.keys(m[String(sh.id)]||{}).forEach(k=>keys.add(k)));});
  sheds.forEach(sh=>Object.keys(per[sh.id]).forEach(k=>{if(per[sh.id][k].w!=null)keys.add(k);}));
  let days=[...keys].filter(k=>first&&k>=iso(first)&&k<=tIso).sort().reverse();
  const R=skovRangeOf(g);
  if(['7','14','21'].includes(R.r)){const from=iso(addDays(today,-(Number(R.r)-1)));days=days.filter(k=>k>=from);}
  else if(R.r==='custom'){if(R.from)days=days.filter(k=>k>=R.from);if(R.to)days=days.filter(k=>k<=R.to);}
  return {sheds,days:days.map(k=>({k,date:parseExcelDate(k),today:k===tIso,cells:sheds.map(sh=>{
    const r=(h[k]||{})[String(sh.id)]||null,o=per[sh.id][k]||null;
    let w=o&&o.w!=null?o.w:(r&&r.w!=null?r.w:null),gl=o?o.g:null;
    if(k===tIso){w=r&&r.w!=null?r.w:null;const live=Math.max(0,liveAtStartOfDay(sh,today));gl=Math.round(live*skovGuideMl(ageInDays(sh,today))/1000);}
    const pct=w!=null&&gl>0?Math.round(w/gl*100):null;
    // dead · culled: SKOV's own day totals (history) for past days; today from the hourly read
    const wd=skov.whist&&skov.whist.dead&&skov.whist.dead[String(sh.id)],wc=skov.whist&&skov.whist.culled&&skov.whist.culled[String(sh.id)];
    let d=r&&r.d!=null?r.d:null,c=r&&r.c!=null?r.c:null;
    if(k!==tIso){if(wd&&wd[k]!=null)d=Math.round(wd[k]);if(wc&&wc[k]!=null)c=Math.round(wc[k]);}
    return {d,c,w,g:gl,pct,glitch:!!(o&&o.glitch)};})}))};
}
function skovPairHistHtml(g,extraHead){
  if(!(skovOn()||skov.now))return '';
  const sheds0=shedsForGroup(g).filter(s=>s.placementDate);if(!sheds0.length)return '';
  const R=skovRangeOf(g);
  const chip=(v,l,t)=>`<button type="button" class="skv-rc${R.r===v?' on':''}" data-skov-range="${g}|${v}" aria-pressed="${R.r===v}" title="${escapeAttr(t)}">${l}</button>`;
  const filt=`<div class="skv-rf" role="group" aria-label="Days shown">${chip('7','7 days','The last 7 days')}${chip('14','14 days','The last 14 days')}${chip('21','21 days','The last 21 days')}${chip('batch','This batch','Every day of this batch')}${chip('custom','Custom','Pick the first and last day')}
    ${R.r==='custom'?`<span class="skv-rd"><label><span>From</span><input type="date" value="${escapeAttr(R.from||'')}" data-skov-from="${g}" aria-label="First day"></label><label><span>To</span><input type="date" value="${escapeAttr(R.to||'')}" max="${iso(new Date())}" data-skov-to="${g}" aria-label="Last day"></label></span>`:''}</div>`;
  const icon=`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>`;
  if(!skov.hist&&!skov.whist)return `<section class="skv-hist"><div class="skv-hh">${icon}<b>Day by day</b><span class="skv-grow"></span>${extraHead||''}</div><div class="skv-none" style="padding:16px 20px">${skov.histErr?escapeHtml(skov.histErr):'Loading…'}</div></section>`;
  const {sheds,days}=skovPairRows(g);
  const csv=`<button type="button" class="skv-btn" data-skov-csv="${g}" ${days.length?'':'disabled'} title="Download the days shown as a spreadsheet (CSV)"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>Download</button>`;
  const head=`<div class="skv-hh">${icon}<b>Day by day</b><span class="skv-note">dead · culled, and water against the Guide</span><span class="skv-grow"></span>${extraHead||''}${csv}</div>${filt}`;
  const start=skov.hist&&skov.hist.start?parseExcelDate(skov.hist.start):null;
  const fromHist=!!(skov.whist&&skov.whist.v===2);
  const foot=`<div class="skv-hf">${fromHist?'Dead, culled and water from day 1 (SKOV’s own history)':`Water from day 1 (SKOV history) · dead and culled from <b>${start?escapeHtml(start.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'})):'the first SKOV read'}</b>`} · today from the hourly read, even when nobody opens ProdWise</div>`;
  if(!days.length)return `<section class="skv-hist">${head}<div class="skv-none" style="padding:16px 20px">No days in this range.</div>${foot}</section>`;
  const today=dateOnly(new Date()),phone=sheds.length>1&&typeof psPhoneShed==='function'?String(psPhoneShed(g)):null;
  const cls=(i,sh,first)=>`sg sg${i}${first?' sgf':''}${phone&&String(sh.id)!==phone?' sg-off':''}`;
  const pctCell=(c)=>c.glitch?`<span class="skv-pill bad" title="One day well above the days either side and the Guide — likely a meter glitch; left out of the totals">glitch?</span>`:c.pct!=null?`<span class="skv-pill ${skovWaterTone(c.pct)}" title="Guide ${skovN(c.g)} L (birds that day × Ross 308 water)">${c.pct}%</span>`:'<span class="skv-dash">–</span>';
  const rows=days.map(r=>`<tr${r.today?' class="today"':''}><th scope="row" class="d">${r.date?escapeHtml(r.date.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})):r.k}${r.today?'<small>today so far</small>':''}</th>${r.cells.map((c,i)=>{const sh=sheds[i];
    const ag=r.date?ageInDays(sh,r.date):null;
    return `<td class="num skv-age ${cls(i,sh,true)}" title="Shed ${sh.id} birds ${ag!=null&&ag>=0?ag+' days old':'not placed yet'} on this day">${ag!=null&&ag>=0?ag:'–'}</td><td class="num ${cls(i,sh)}"><b>${skovN(c.d)}</b></td><td class="num ${cls(i,sh)}">${skovN(c.c)}</td><td class="num ${cls(i,sh)}${c.glitch?' gl':''}">${c.w!=null?skovN(Math.round(c.w))+' L':'–'}</td><td class="num ${cls(i,sh)}">${pctCell(c)}</td>`;}).join('')}</tr>`).join('');
  // totals for the days shown (glitch days left out of the water)
  const tot=sheds.map((sh,i)=>{let d=0,c=0,w=0,gs=0,nd=0;days.forEach(r=>{const x=r.cells[i];if(x.d!=null){d+=x.d;nd++;}if(x.c!=null)c+=x.c;if(x.w!=null&&!x.glitch&&x.g>0&&!r.today){w+=x.w;gs+=x.g;}});
    const p=gs>0?Math.round(w/gs*100):null;
    return `<td class="num ${cls(i,sh,true)}"></td><td class="num ${cls(i,sh)}"><b>${nd?skovN(d):'–'}</b></td><td class="num ${cls(i,sh)}">${nd?skovN(c):'–'}</td><td class="num ${cls(i,sh)}">${w?skovN(Math.round(w))+' L':'–'}</td><td class="num ${cls(i,sh)}">${p!=null?`<span class="skv-pill ${skovWaterTone(p)}" title="Water against the Guide over the full days shown">${p}%</span>`:'–'}</td>`;}).join('');
  const label=R.r==='batch'?'This batch':R.r==='custom'?`${days.length} day${days.length===1?'':'s'}`:`Last ${R.r} days`;
  return `<section class="skv-hist">${head}<div class="skv-tw"><table class="skv-ht skv-ht2"><thead>
    <tr class="skv-gh"><th rowspan="2" class="d" scope="col">Day</th>${sheds.map((sh,i)=>`<th colspan="5" scope="colgroup" class="${cls(i,sh,true)}" style="--pc:var(--pair${g})"><span class="skv-sgh"><i class="skv-pd" style="background:var(--pair${g})"></i>Shed ${sh.id}<small>day ${ageInDays(sh,today)}</small></span></th>`).join('')}</tr>
    <tr>${sheds.map((sh,i)=>`<th scope="col" class="num skv-age ${cls(i,sh,true)}" title="Bird age in days on each day">Age</th><th scope="col" class="num ${cls(i,sh)}">Dead</th><th scope="col" class="num ${cls(i,sh)}">Culled</th><th scope="col" class="num ${cls(i,sh)}">Water</th><th scope="col" class="num ${cls(i,sh)}">vs Guide</th>`).join('')}</tr></thead>
    <tbody>${rows}</tbody><tfoot><tr><th scope="row" class="d">${escapeHtml(label)}<small>total</small></th>${tot}</tr></tfoot></table></div>${foot}</section>`;
}
function skovCsv(g){
  const {sheds,days}=skovPairRows(g);
  const q=v=>v==null?'':String(v);
  const lines=[['Date'].concat(sheds.flatMap(s=>[`Shed ${s.id} age`,`Shed ${s.id} dead`,`Shed ${s.id} culled`,`Shed ${s.id} water L`,`Shed ${s.id} Guide L`,`Shed ${s.id} % of Guide`,`Shed ${s.id} meter glitch`])).join(',')]
    .concat(days.map(r=>[r.k].concat(r.cells.flatMap((c,i)=>[(()=>{const a=r.date?ageInDays(sheds[i],r.date):null;return a!=null&&a>=0?a:'';})(),q(c.d),q(c.c),c.w!=null?Math.round(c.w):'',q(c.g),q(c.pct),c.glitch?'yes':''])).join(',')));
  const blob=new Blob([lines.join('\n')+'\n'],{type:'text/csv'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`skov-${skovFarm()||'farm'}-sheds-${sheds.map(s=>s.id).join('-')}-${iso(new Date())}.csv`;
  document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
  showToast('Day by day downloaded.');
}
document.addEventListener('click',e=>{
  const r=e.target.closest&&e.target.closest('[data-skov-range]');if(!r)return;
  const [g,v]=r.dataset.skovRange.split('|');const R=skovRangeOf(g);R.r=v;
  if(v==='custom'&&!R.from){R.to=iso(new Date());R.from=iso(addDays(new Date(),-6));}
  render();
});
document.addEventListener('change',e=>{
  const f=e.target.closest&&e.target.closest('[data-skov-from],[data-skov-to]');if(!f)return;
  const g=f.dataset.skovFrom||f.dataset.skovTo,R=skovRangeOf(g);
  if(f.dataset.skovFrom)R.from=f.value;else R.to=f.value;
  if(R.from&&R.to&&R.from>R.to){const t=R.from;R.from=R.to;R.to=t;}
  render();
});
// ── Growth tab: the water curve under the growth curve (2026-12-11) ──
// Daily water (meter 1) from day 1, from SKOV's own history, against the Guide: birds alive that day × Ross 308 water
// for the age (feed × 1.8). Thinning lowers the Guide the same day. A one-day spike well above the days either side and
// the Guide is flagged "meter glitch?" and left out of the comparison. Display only: nothing feeds the forecasts.
async function skovLoadWater(){
  if(!farmData)return;
  const first=(farmData.sheds||[]).map(s=>s.placementDate?dateOnly(s.placementDate):null).filter(Boolean).sort((a,b)=>a-b)[0];if(!first)return;
  if(skov.whist&&skov.whist.v===2&&Date.now()-(skov.whistAt||0)<30*60e3&&skov.whist.from<=iso(addDays(first,-1)))return;
  const r=await skovCall('water',{from:iso(addDays(first,-1))});
  if(r.status===200&&r.j&&r.j.sheds){skov.whist=r.j;skov.whistAt=Date.now();skov.whistErr='';}
  else skov.whistErr=r.j&&/Unknown action/.test(r.j.error||'')?'Paste the updated farm-skov worker into Cloudflare to see the water history.':skovErrText(r);
  skovRerender();
}
function skovWaterDays(shed){
  if(!shed.placementDate)return [];
  const place=dateOnly(shed.placementDate),today=dateOnly(new Date()),id=String(shed.id);
  const wh=skov.whist&&skov.whist.sheds&&skov.whist.sheds[id]||{},dh=skov.hist&&skov.hist.days||{};
  let last=mgrDays(place,today)-1;
  if(shed.cleanoutDate)last=Math.min(last,ageInDays(shed,dateOnly(shed.cleanoutDate)));
  const out=[];
  for(let d=0;d<=last;d++){
    const date=addDays(place,d),k=iso(date);
    let w=wh[k];if(w==null){const r=dh[k]&&dh[k][id];if(r&&r.w!=null&&k<iso(today))w=r.w;}
    const live=Math.max(0,liveAtStartOfDay(shed,date)),g=Math.round(live*skovGuideMl(d)/1000);
    out.push({d,date,k,w:w==null?null:Number(w),g,live,glitch:false});
  }
  // meter glitch: one day well above both neighbours and the Guide
  for(let i=1;i<out.length-1;i++){const a=out[i],p=out[i-1],n=out[i+1];
    if(a.w!=null&&p.w!=null&&n.w!=null&&a.w>1.35*Math.max(p.w,n.w)&&a.g>0&&a.w>1.3*a.g)a.glitch=true;}
  return out;
}
function skovWaterChartSvg(shed){
  if(!(skovOn()||skov.now)||!shed.placementDate)return '';
  const head=`<div class="skv-wch"><span class="mgr-k">Water curve · meter 1</span>`;
  if(!skov.whist&&!skov.hist)return `${head}</div><p class="gr2-note">${skov.whistErr?escapeHtml(skov.whistErr):'Loading the water history from SKOV…'}</p>`;
  const days=skovWaterDays(shed),have=days.filter(x=>x.w!=null);
  if(!have.length)return `${head}</div><p class="gr2-note">${skov.whistErr?escapeHtml(skov.whistErr):'No water days from SKOV yet for this shed.'}</p>`;
  const end=Math.max(days.length-1,7),W=320,H=130,L=34,R=8,T=8,B=20;
  const okW=have.filter(x=>!x.glitch).map(x=>x.w);
  let top=Math.max(...days.map(x=>x.g),...okW)*1.12||1;
  const step=top>20000?5000:top>8000?2000:top>3000?1000:500;top=Math.ceil(top/step)*step;
  const x=d=>L+(W-L-R)*d/end,y=v=>T+(H-T-B)*(1-Math.min(v,top)/top);
  const path=(sel)=>{let p='',pen=false;days.forEach(o=>{const v=sel(o);if(v==null){pen=false;return;}p+=(pen?'L':'M')+x(o.d).toFixed(1)+','+y(v).toFixed(1);pen=true;});return p;};
  const fmtK=v=>v>=1000?(v/1000).toFixed(v%1000?1:0)+'k':String(v);
  const ticks=[0,top/2,top].map(v=>`<line x1="${L}" x2="${W-R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--line)"/><text x="${L-4}" y="${(y(v)+3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--muted)">${fmtK(v)}</text>`).join('');
  const xt=[0,Math.round(end/2),end].map(d=>`<text x="${x(d).toFixed(1)}" y="${H-6}" text-anchor="middle" font-size="9" fill="var(--muted)">d${d}</text>`).join('');
  const lastOk=[...have].reverse().find(o=>!o.glitch);
  const glitches=have.filter(o=>o.glitch);
  const hit=days.map(o=>{const pct=o.w!=null&&o.g>0?Math.round(o.w/o.g*100):null;
    const t=`Day ${o.d} · ${fmtShortNoYear(o.date)}: ${o.w!=null?skovN(Math.round(o.w))+' L':'no reading'} · Guide ${skovN(o.g)} L (${skovN(o.live)} birds)${pct!=null?` · ${pct}% of Guide`:''}${o.glitch?' · meter glitch? left out':''}`;
    const w=(W-L-R)/end;return `<rect x="${(x(o.d)-w/2).toFixed(1)}" y="${T}" width="${w.toFixed(1)}" height="${H-T-B}" fill="transparent"><title>${escapeHtml(t)}</title></rect>`;}).join('');
  const svg=`<svg class="gr2-chart skv-wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Shed ${shed.id} water a day against the Guide">${ticks}${xt}
    <path d="${path(o=>o.g||null)}" fill="none" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="4 4"/>
    <path d="${path(o=>o.glitch?null:o.w)}" fill="none" stroke="var(--info)" stroke-width="2.4"/>
    ${glitches.map(o=>`<circle cx="${x(o.d).toFixed(1)}" cy="${y(o.w).toFixed(1)}" r="4" fill="var(--surface)" stroke="var(--danger)" stroke-width="2"/>`).join('')}
    ${lastOk?`<circle cx="${x(lastOk.d).toFixed(1)}" cy="${y(lastOk.w).toFixed(1)}" r="4.5" fill="var(--info)" stroke="var(--surface)" stroke-width="1.5"/>`:''}${hit}</svg>`;
  const recent=have.filter(o=>!o.glitch&&o.g>0).slice(-7),avg=recent.length?Math.round(recent.reduce((a,o)=>a+o.w/o.g,0)/recent.length*100):null;
  const lp=lastOk&&lastOk.g>0?Math.round(lastOk.w/lastOk.g*100):null;
  const sum=lastOk?`<div class="skv-wsum"><span>${escapeHtml(fmtShortNoYear(lastOk.date))} (day ${lastOk.d}) <b>${skovN(Math.round(lastOk.w))} L</b></span>${lp!=null?`<span class="skv-wp ${skovWaterTone(lp)}" title="Last full day against the Guide">${lp}% of Guide</span>`:''}${avg!=null?`<span title="Average of the last ${recent.length} full days against the Guide">last ${recent.length} days <b>${avg}%</b></span>`:''}</div>`:'';
  const gl=glitches.length?`<p class="skv-glitch" title="A single day well above the days either side and the Guide — usually a meter fault or a flush. Left out of the averages.">${glitches.length===1?'1 day':glitches.length+' days'} flagged as a meter glitch: ${glitches.map(o=>`${escapeHtml(fmtShortNoYear(o.date))} (${skovN(Math.round(o.w))} L)`).join(', ')}</p>`:'';
  return `${head}</div>${svg}<div class="gr2-key"><span><i style="background:var(--info)"></i>Water a day</span><span><i class="dash"></i>Guide (birds × Ross water)</span>${glitches.length?'<span><i style="background:var(--surface);border:2px solid var(--danger);border-radius:50%;box-sizing:border-box"></i>Meter glitch?</span>':''}</div>${sum}${gl}`;
}
function skovRerender(){if(/^g[1-4]$/.test(activeTab||''))scheduleRender(60);}

// ── Settings › SKOV FarmOnline ──
function skovAvgLine(st){
  const a=st&&st.avgNow||{},ids=Object.keys(a).sort((x,y)=>x-y);
  if(ids.length)return escapeHtml(ids.slice(0,4).map(i=>'Shed '+i+' '+a[i]+'°').join(' · ')+(ids.length>4?' …':'')+(st.avgName?' ('+st.avgName+')':''));
  if(st&&Array.isArray(st.avgFound)&&!st.avgFound.length)return 'not found in SKOV yet';
  return 'not read yet';
}
function skovSettingsHtml(){
  const st=skov.st,f=skov.form;
  if(!skovFarm())return `<div class="settings-section"><p class="settings-section-desc">Connect ProdWise to your farm first (Settings › Sync &amp; cloud).</p></div>`;
  if(skov.stState==='idle')setTimeout(skovLoadStatus,0);
  const lock=`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
  const how=`<p class="skv-safe">${lock}<span>The login goes straight to the SKOV worker over a secure connection. It is checked with FarmOnline, then kept <b>encrypted</b> (AES-256) on the server. It is never saved on this device, never synced and never shown again. ProdWise only gets the numbers, and it can only read from SKOV — never change anything.</span></p>`;
  let body;
  if(skov.stState==='loading'&&!st)body='<p class="settings-section-desc">Checking…</p>';
  else if(skov.stState==='error'&&!st)body=`<p class="settings-section-desc skv-err">${escapeHtml(skov.stErr)}</p><button type="button" class="set-btn" data-skov="status" title="Ask the SKOV worker again">Try again</button>${skovSetupHelp()}`;
  else if(st&&st.connected&&!skov.editing){
    const read=st.readAt?fmtShortNoYear(new Date(st.readAt))+' '+fmtClock(st.readAt):'not yet';
    body=`<div class="skv-st"><div><span>Site</span><b>${escapeHtml(String(st.site||'').replace(/^https:\/\//,''))}</b></div><div><span>Username</span><b>${escapeHtml(st.user||'')}</b></div>
      <div><span>Last read</span><b>${escapeHtml(read)}</b></div><div><span>Sheds found</span><b>${st.sheds&&st.sheds.length?st.sheds.map(s=>'Shed '+s).join(', '):'none'}</b></div>
      <div title="SKOV's average house temperature today, used as Max temp on today's daily shed card. Check it against FarmOnline."><span>Avg temp today</span><b>${skovAvgLine(st)}</b></div></div>
      ${st.lastErr?`<p class="settings-section-desc skv-err" title="The last time the worker tried to read SKOV">Last try${st.errAt?' '+fmtClock(st.errAt):''}: ${escapeHtml(st.lastErr)}</p>`:''}
      <div class="ai-link-btns"><button type="button" class="set-btn primary" data-skov="test" ${skov.busy?'disabled':''} title="Read SKOV now and update the shed totals">${skov.busy==='refresh'?'Reading…':'Read now'}</button>
      <button type="button" class="set-btn" data-skov="edit" title="Type a new FarmOnline username or password">Change login</button>
      <button type="button" class="set-btn set-btn-danger${skov.sure==='off'?' on':''}" data-skov="off" title="Forget the login. The saved history stays.">${skov.sure==='off'?'Tap again to disconnect':'Disconnect'}</button></div>
      ${skovFuelHtml()}${skovInvHtml()}`;
  }else{
    const site=f.site||(st&&st.site)||'';
    body=`<div class="skv-form">
      <label><span>FarmOnline address</span><input type="url" data-skov-f="site" value="${escapeAttr(site)}" placeholder="https://yourfarm.connect.farmonline.net" autocomplete="off" spellcheck="false" title="The address you open FarmOnline WebExplorer at"></label>
      <label><span>Username</span><input type="text" data-skov-f="user" value="${escapeAttr(f.user)}" autocomplete="off" autocapitalize="off" spellcheck="false" title="Your FarmOnline username"></label>
      <label><span>Password</span><input type="password" data-skov-f="pass" value="" autocomplete="new-password" title="Your FarmOnline password — kept encrypted on the server, never on this device"></label></div>
      <div class="ai-link-btns"><button type="button" class="set-btn primary" data-skov="connect" ${skov.busy?'disabled':''} title="Check the login with FarmOnline and keep it encrypted">${skov.busy==='connect'?'Checking…':'Connect'}</button>${skov.editing?'<button type="button" class="set-btn" data-skov="cancel" title="Keep the login you have">Cancel</button>':''}</div>
      ${skov.stErr&&skov.stState==='error'?`<p class="settings-section-desc skv-err">${escapeHtml(skov.stErr)}</p>`:''}`;
  }
  return `<div class="settings-section" id="skovCard"><div class="settings-section-head"><span class="settings-icon">${settingsIcon('key')}</span><div class="settings-section-title-wrap"><h4 class="settings-section-title">SKOV FarmOnline</h4></div></div>
    <p class="settings-section-desc">Takes each shed’s dead and culled straight from your SKOV controllers, every hour. Mortality then fills in by itself and keeps a day-by-day history.</p>
    ${how}<div id="skovBody">${body}</div></div>`;
}
// What SKOV has (2026-12-14, the user: 'add the check'): every value the controllers fill in at one shed, by topic,
// so we know what else the farm's SKOV data could be used for (silo weights, scales, CO₂, gas, alarms…). Read only.
function skovInvHtml(){
  const v=skov.inv,busy=skov.busy==='inv';
  const head=`<div class="skv-inv-h"><div><b>What SKOV has</b><span>${v&&v.at?`Shed ${escapeHtml(v.shed||'')}${v.others&&v.others.length?' + '+escapeHtml(v.others.join(', ')):''} · ${v.filled} values filled in${v.zero?`, ${v.zero} reading 0`:''}${v.names?` (of ${Number(v.names).toLocaleString()} SKOV names)`:''} · checked ${escapeHtml(fmtShortNoYear(new Date(v.at))+' '+fmtClock(v.at))}`:'Lists every value your controllers fill in, sorted by topic. Read only.'}</span></div>
    <button type="button" class="set-btn" data-skov="inv" ${skov.busy?'disabled':''} title="Ask SKOV which values your controllers fill in (about 25 quick reads, nothing is changed)">${busy?'Checking…':v?'Check again':'Check what’s available'}</button>${v&&v.groups?`<button type="button" class="set-btn" data-skov="invcopy" title="Copy the whole list as text, to paste in a message">Copy list</button>`:''}</div>`;
  if(skov.invErr&&!v)return `<div class="skv-inv">${head}<p class="settings-section-desc skv-err">${escapeHtml(skov.invErr)}</p></div>`;
  if(!v||!v.groups)return `<div class="skv-inv">${head}</div>`;
  const g=v.groups.map(x=>{const on=x.list.filter(i=>!i.z).length,z=x.list.length-on;
    return `<details class="skv-inv-g"><summary title="Show the values in ${escapeAttr(x.t)}"><b>${escapeHtml(x.t)}</b><span>${on} filled in${z?` · ${z} at 0`:''}</span></summary><div class="skv-inv-l">${x.list.map(i=>`<div class="${i.z?'z':''}" title="${escapeAttr(i.n+(i.c?' · '+i.c:'')+(i.w?' · '+i.w:''))}"><span>${escapeHtml(i.n)}${i.w?` <em>${escapeHtml(i.w)}</em>`:''}</span><b>${escapeHtml(i.v)}${i.u?' '+escapeHtml(i.u):''}</b></div>`).join('')}</div></details>`;}).join('');
  return `<div class="skv-inv">${head}${v.stale?`<p class="settings-section-desc skv-err">Showing the last check: ${escapeHtml(v.error||'')}</p>`:''}${g}</div>`;
}
function skovInvText(){const v=skov.inv;if(!v||!v.groups)return '';
  return [`SKOV values · Shed ${v.shed} · ${v.filled} filled in, ${v.zero} at 0 · ${new Date(v.at).toLocaleString('en-AU')}`].concat(...v.groups.map(x=>['',`## ${x.t}`].concat(x.list.map(i=>`${i.n}${i.w?' ['+i.w+']':''} = ${i.v}${i.u?' '+i.u:''}${i.z?' (0)':''}`)))).join('\n');}
function skovSetupHelp(){return `<p class="settings-section-desc">Set up once: paste <b>workers/farm-skov.js</b> into a new Cloudflare worker named <b>farm-skov</b>, add the secret <b>SKOV_SECRET</b> (from .private/skov-secret.txt), the KV storage <b>SKOV</b>, the sync server’s <b>KEYS</b>, and a Cron Trigger <b>5 * * * *</b>.</p>`;}
function skovRefreshSettings(){const c=document.getElementById('skovCard');if(c&&!(document.activeElement&&c.contains(document.activeElement)&&document.activeElement.matches('input')))c.outerHTML=skovSettingsHtml();}
async function skovAct(what){
  if(what==='status'){skovLoadStatus();return;}
  if(what==='edit'){skov.editing=true;skov.sure='';skov.form={site:skov.st&&skov.st.site||'',user:'',pass:''};skovRefreshSettings();return;}
  if(what==='cancel'){skov.editing=false;skov.form={site:'',user:'',pass:''};skovRefreshSettings();return;}
  if(what==='test'){await skovRefresh(true);skovLoadStatus();return;}
  if(what==='inv'){skov.busy='inv';skov.invErr='';skovRefreshSettings();const r=await skovCall('inventory',{refresh:!!skov.inv});skov.busy='';
    if(r.status===200&&r.j&&r.j.groups){skov.inv=r.j;showToast(`SKOV check done · ${r.j.filled} values filled in.`);}
    else if(r.status===200&&r.j&&r.j.connected===false)skov.invErr='Connect SKOV first.';
    else{skov.invErr=r.status===400?'Paste the new farm-skov worker into Cloudflare first (it has the check).':skovErrText(r);showToast(skov.invErr,true);}
    skovRefreshSettings();return;}
  if(what==='invcopy'){const t=skovInvText();try{await navigator.clipboard.writeText(t);showToast('List copied. Paste it in a message.');}catch(e){showToast('Could not copy on this device.',true);}return;}
  if(what==='off'){
    if(skov.sure!=='off'){skov.sure='off';skovRefreshSettings();return;}
    skov.busy='off';const r=await skovCall('disconnect');skov.busy='';skov.sure='';
    if(r.status===200){skovSetOn(false);skov.now=null;skov.st={connected:false};skov.stState='ready';showToast('SKOV disconnected. The login is forgotten; the history stays.');}
    else showToast(skovErrText(r),true);
    skovRefreshSettings();return;
  }
  if(what==='connect'){
    const card=document.getElementById('skovCard');
    const val=k=>{const i=card&&card.querySelector(`[data-skov-f="${k}"]`);return i?i.value:'';};
    const site=val('site').trim(),user=val('user').trim(),pass=val('pass');
    if(!site||!user||!pass){showToast('Type the FarmOnline address, username and password.',true);return;}
    skov.form={site,user,pass:''};skov.busy='connect';skovRefreshSettings();
    const r=await skovCall('connect',{site,user,pass,name:(typeof fpManagerNow==='function'&&fpManagerNow())||'Manager'});
    skov.busy='';
    if(r.status===200&&r.j&&r.j.connected){skov.st=r.j;skov.stState='ready';skov.stErr='';skov.editing=false;skov.form={site:'',user:'',pass:''};skovSetOn(true);
      showToast(`SKOV connected · ${r.j.sheds&&r.j.sheds.length||0} sheds found. Mortality now fills in by itself.`);skovRefresh(false);}
    else{skov.stState='error';skov.stErr=skovErrText(r);showToast(skov.stErr,true);}
    skovRefreshSettings();
  }
}
document.addEventListener('click',e=>{
  const a=e.target.closest&&e.target.closest('[data-skov]');if(a){skovAct(a.dataset.skov);return;}
  if(!e.target.closest)return;
  if(e.target.closest('[data-skov-goset]')){if(typeof goSettings==='function')goSettings('skov');return;}
  if(e.target.closest('[data-skov-refresh]')){skovRefresh(true);return;}
  const ty=e.target.closest('[data-skov-type]');if(ty){skovTypeOpen=skovTypeOpen===ty.dataset.skovType?null:ty.dataset.skovType;render();requestAnimationFrame(()=>{const i=document.querySelector(`[data-skov-typein="${skovTypeOpen}"]`);if(i){i.focus();i.select();}});return;}
  if(e.target.closest('[data-skov-typecancel]')){skovTypeOpen=null;render();return;}
  const sv=e.target.closest('[data-skov-typesave]');if(sv){skovSaveTyped(sv.dataset.skovTypesave);return;}
  const c=e.target.closest('[data-skov-csv]');if(c){skovCsv(Number(c.dataset.skovCsv));return;}
  // Home / Plumo "Enter mortality": open the first late shed's card with its Type box (the Mortality page is gone)
  if(e.target.closest('#mortBtn,[data-mgr-mort]')){
    const today=dateOnly(new Date());
    const late=(farmData&&farmData.sheds||[]).filter(s=>s.placementDate&&!s.closed&&Number(s.initialPopulation)>0&&(!s.mortalityUpdatedAt||mgrDays(dateOnly(s.mortalityUpdatedAt),today)>=2));
    const shed=late[0]||(farmData&&farmData.sheds||[]).find(s=>s.placementDate);if(!shed)return;
    const i=farmData.sheds.indexOf(shed);skovTypeOpen=skovOn()?null:String(shed.id);
    gotoPair(Math.floor(i/2)+1,'overview');
    requestAnimationFrame(()=>{const el=document.getElementById('pair-shed-'+shed.id);if(el)el.scrollIntoView({block:'start'});});
    return;
  }
});
document.addEventListener('keydown',e=>{
  const t=e.target.closest&&e.target.closest('[data-skov-typein]');
  if(t&&e.key==='Enter'){e.preventDefault();skovSaveTyped(t.dataset.skovTypein);return;}
  if(t&&e.key==='Escape'){skovTypeOpen=null;render();return;}
  const r=e.target.closest&&e.target.closest('.skv-src[data-skov-refresh]');
  if(r&&(e.key==='Enter'||e.key===' ')){e.preventDefault();skovRefresh(true);}
});
document.addEventListener('keydown',e=>{
  const i=e.target.closest&&e.target.closest('#skovCard [data-skov-f]');
  if(i&&e.key==='Enter'){e.preventDefault();skovAct('connect');}
});

// ── Water by the hour + heater hours (2026-12-14, approved board SkovWaterHeat on 9NaUuBvPcPyPZrj74E2yZy) ──
// The user: '5 and 6' (from the SKOV ideas) → 'for the heater, can we compare it from the last batch?' → 'build that'.
// Water: the shed card's chart has a third view, Hourly: litres per hour for the last 24 hours (lights-off hours
// shaded, same hour yesterday dashed), tiles for water per bird yesterday, the last hour, the share drunk at night and
// the lights-on peak; a lit hour 35 %+ below the same hour yesterday turns red with a note. Heating: a panel on the shed
// card with this batch's heater hours against the batch before up to the same day (SKOV's day number marks where each
// batch started), each heater, hours per day with the last batch dashed, the nights' outside temperature, and a fuel
// estimate when Settings › SKOV › Fuel has a burn rate and price.
const SKH_KEY='pw-skov-heat';
function skovHmLabel(h){return h===0?'12 am':h===12?'12 pm':h>12?(h-12)+' pm':h+' am';}
async function skovLoadHours(force){
  if(skov.whrBusy||(!force&&skov.whr&&Date.now()-(skov.whrAt||0)<20*60e3))return;
  skov.whrBusy=true;const r=await skovCall('waterhour');skov.whrBusy=false;
  if(r.status===200&&r.j&&r.j.sheds){skov.whr=r.j;skov.whrAt=Date.now();skov.whrErr='';}
  else skov.whrErr=r.status===400?'Paste the updated farm-skov worker into Cloudflare to see water by the hour.':skovErrText(r);
  skovRerender();
}
// the last 24 hours that have a reading, each with the same hour yesterday and the lights
function skovHourRows(shed){
  const id=String(shed.id),w=skov.whr&&skov.whr.sheds&&skov.whr.sheds[id]||{},L=skov.whr&&skov.whr.light&&skov.whr.light[id]||{};
  const keys=Object.keys(w).sort();if(!keys.length)return [];
  const end=new Date(keys[keys.length-1]+':00:00Z'),kOf=d=>d.toISOString().slice(0,13),rows=[];
  for(let i=23;i>=0;i--){const d=new Date(end.getTime()-i*3600e3),k=kOf(d),yk=kOf(new Date(d.getTime()-864e5));
    rows.push({k,h:d.getUTCHours(),v:w[k]!=null?w[k]:null,y:w[yk]!=null?w[yk]:null,dark:L[k]===0,ydark:L[yk]===0,known:L[k]!=null});}
  // no light switch from SKOV: a run of 3+ hours with almost no drinking is the lights-off time (marked as from water)
  if(!rows.some(r=>r.known)){
    const vals=rows.map(r=>r.v).filter(v=>v!=null).sort((a,b)=>a-b),med=vals.length?vals[Math.floor(vals.length*0.6)]:0;
    const mark=(key,dk)=>{let i=0;while(i<rows.length){if(rows[i][key]!=null&&rows[i][key]<=0.15*med){let j=i;while(j<rows.length&&rows[j][key]!=null&&rows[j][key]<=0.15*med)j++;if(j-i>=3)for(let x=i;x<j;x++){rows[x][dk]=true;if(dk==='dark')rows[x].known=true;}i=j;}else i++;}};
    if(med>0){mark('v','dark');mark('y','ydark');rows.inferred=rows.some(r=>r.dark);}
  }
  return rows;
}
function skovHourModel(shed,rows){
  const have=rows.filter(r=>r.v!=null),tot=have.reduce((a,r)=>a+r.v,0),dark=have.filter(r=>r.dark),lit=have.filter(r=>!r.dark);
  const night=dark.length&&tot>0?Math.round(dark.reduce((a,r)=>a+r.v,0)/tot*100):null;
  let peak=null;for(let i=1;i<rows.length;i++)if(rows[i-1].dark&&!rows[i].dark&&rows[i].v!=null){const n=rows[i+1]&&rows[i+1].v!=null?rows[i+1].v:0;peak={v:Math.max(rows[i].v,n),h:rows[i].h};}
  const sorted=lit.map(r=>r.v).sort((a,b)=>a-b),med=sorted.length?sorted[Math.floor(sorted.length/2)]:null;
  const drops=rows.filter(r=>r.v!=null&&r.y!=null&&!r.dark&&!r.ydark&&r.known&&r.y>=100&&r.v<0.65*r.y).map(r=>({...r,pct:Math.round((1-r.v/r.y)*100)}));
  return {tot,night,peak,med,drops,last:[...rows].reverse().find(r=>r.v!=null)||null};
}
function skovHourChartHtml(shed){
  if(!skov.whr&&!skov.whrErr)setTimeout(()=>skovLoadHours(),0);
  if(!skov.whr)return `<p class="gr2-note">${skov.whrErr?escapeHtml(skov.whrErr):'Loading water by the hour from SKOV…'}</p>`;
  const rows=skovHourRows(shed);if(!rows.some(r=>r.v!=null))return `<p class="gr2-note">${skov.whrErr?escapeHtml(skov.whrErr):'No hourly water from SKOV for this shed yet.'}</p>`;
  const M=skovHourModel(shed,rows),today=mgrToday(),age=ageInDays(shed,today),sk=skovShedNow(shed.id);
  const yLive=Math.max(0,liveAtStartOfDay(shed,addDays(today,-1))),yMl=sk&&sk.waterY!=null&&yLive>0?Math.round(sk.waterY/yLive*1000):null,gMl=skovGuideMl(Math.max(1,age-1));
  const pctG=yMl!=null&&gMl>0?Math.round(yMl/gMl*100):null;
  const tile=(k,v,sub,cls,t)=>`<div class="skh-tile" title="${escapeAttr(t)}"><span>${k}</span><b>${v}</b><em class="${cls||''}">${sub}</em></div>`;
  const lt=M.last,nTone=M.night==null?'':M.night<=8?'ok':M.night<=12?'warn':'bad';
  const tiles=`<div class="skh-tiles">${tile('Per bird',yMl!=null?skovN(yMl)+' ml':'—',pctG!=null?'yesterday · '+pctG+'% of Guide':'no reading',pctG!=null?skovWaterTone(pctG):'',`Water meter 1 yesterday (midnight to midnight) ÷ ${skovN(yLive)} birds, against the Ross 308 guide for day ${Math.max(1,age-1)} (${gMl} ml)`)}
    ${tile('Last hour',lt?skovN(lt.v)+' L':'—',lt&&lt.y!=null?'yesterday '+skovN(lt.y)+' L':'',lt&&lt.y!=null&&lt.v<0.65*lt.y&&!lt.dark?'bad':'',lt?`${skovHmLabel(lt.h)}–${skovHmLabel((lt.h+1)%24)}, against the same hour yesterday`:'')}
    ${tile('At night',M.night!=null?M.night+'%':'—',M.night!=null?(nTone==='ok'?'settled (normal 3–8 %)':'restless (normal 3–8 %)'):'no lights-off hours',nTone,'Share of the last 24 hours’ water drunk while the lights were off. Birds should rest at night: usually 3–8 %.')}
    ${tile('Lights-on peak',M.peak?skovN(M.peak.v)+' L':'—',M.peak&&M.med?(M.peak.v/M.med).toFixed(1)+'× the day’s hour':'',M.peak&&M.med&&M.peak.v<1.15*M.med?'warn':'','The first hours after the lights come on: birds should drink hard. A weak peak can mean a water or feed problem.')}</div>`;
  const W=560,H=200,PL=40,PB=30,bw=(W-PL-8)/24;
  let top=Math.max(...rows.map(r=>Math.max(r.v||0,r.y||0)))*1.12||1;const step=top>1500?500:top>600?200:100;top=Math.ceil(top/step)*step;
  const y=v=>12+(H-PB-12)*(1-Math.min(v,top)/top);
  const dropK=new Set(M.drops.map(d=>d.k));
  let svg=rows.map((r,i)=>r.dark?`<rect x="${(PL+i*bw).toFixed(1)}" y="8" width="${bw.toFixed(1)}" height="${H-PB-8}" fill="var(--ink)" opacity=".06"/>`:'').join('');
  for(let v=0;v<=top;v+=step)svg+=`<line x1="${PL}" x2="${W-8}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--line)"/><text x="${PL-6}" y="${(y(v)+4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--muted)">${v}</text>`;
  svg+=rows.map((r,i)=>r.v==null?'':`<rect x="${(PL+i*bw+2).toFixed(1)}" y="${y(r.v).toFixed(1)}" width="${(bw-4).toFixed(1)}" height="${(H-PB-y(r.v)).toFixed(1)}" rx="3" fill="${dropK.has(r.k)?'var(--danger)':'var(--info)'}" opacity="${r.dark?.45:1}"><title>${escapeHtml(`${skovHmLabel(r.h)}–${skovHmLabel((r.h+1)%24)}: ${skovN(r.v)} L${r.y!=null?` · yesterday ${skovN(r.y)} L`:''}${r.dark?' · lights off':''}`)}</title></rect>`).join('');
  let pen=false,pts='';rows.forEach((r,i)=>{if(r.y==null){pen=false;return;}pts+=(pen?'L':'M')+(PL+i*bw+bw/2).toFixed(1)+','+y(r.y).toFixed(1);pen=true;});
  if(pts)svg+=`<path d="${pts}" fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 3" opacity=".55"/>`;
  svg+=rows.map((r,i)=>i%3===0?`<text x="${(PL+i*bw+bw/2).toFixed(1)}" y="${H-12}" text-anchor="middle" font-size="11" fill="var(--muted)">${skovHmLabel(r.h)}</text>`:'').join('');
  svg+=M.drops.map(d=>{const i=rows.findIndex(r=>r.k===d.k);return `<text x="${(PL+i*bw+bw/2).toFixed(1)}" y="${(y(d.v)-6).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--danger)">−${d.pct}%</text>`;}).join('');
  const darkRows=rows.filter(r=>r.dark),off=darkRows.length?`${skovHmLabel(darkRows[0].h)}–${skovHmLabel((darkRows[darkRows.length-1].h+1)%24)}`:'';
  const offLab=rows.inferred?'Lights off (from the water)':'Lights off';
  const flags=M.drops.map(d=>`<div class="skh-flag"><b>${skovHmLabel(d.h)}: ${skovN(d.v)} L, ${d.pct}% below the same hour yesterday.</b> A one-hour dip is usually a line flush or a stuck regulator; check the drinker lines if it happens again.</div>`).join('');
  return `${tiles}<div class="skh-wrap"><svg class="skh-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Shed ${shed.id} water per hour, last 24 hours">${svg}</svg></div>
    <div class="gr2-key"><span><i style="background:var(--info)"></i>Litres per hour</span>${off?`<span title="${rows.inferred?'SKOV’s light switch history isn’t available, so the hours with almost no drinking are taken as lights off':'From SKOV’s light switch'}"><i style="background:var(--info);opacity:.45"></i>${offLab} · ${off}</span>`:''}<span><i class="dash"></i>Same hour yesterday</span>${M.drops.length?'<span><i style="background:var(--danger)"></i>Big drop</span>':''}</div>${flags}`;
}

// ---------- Heater hours ----------
async function skovLoadHeat(id,force){
  id=String(id);skov.heat=skov.heat||{};skov.heatErr=skov.heatErr||{};skov.heatBusy=skov.heatBusy||{};
  const sh=farmData&&(farmData.sheds||[]).find(s=>String(s.id)===id);if(!sh||!sh.placementDate)return;
  const from=iso(addDays(dateOnly(sh.placementDate),-150));
  if(skov.heatBusy[id]||(!force&&skov.heat[id]&&Date.now()-(skov.heat[id]._at||0)<60*60e3))return;
  skov.heatBusy[id]=true;const r=await skovCall('heat',{shed:id,from});skov.heatBusy[id]=false;
  if(r.status===200&&r.j&&r.j.heaters){skov.heat[id]=Object.assign(r.j,{_at:Date.now()});skov.heatErr[id]='';}
  else if(r.status===200&&r.j&&r.j.connected===false)skov.heatErr[id]='Connect SKOV first.';
  else skov.heatErr[id]=r.status===400?'Paste the updated farm-skov worker into Cloudflare to see the heater hours.':skovErrText(r);
  skovRerender();
}
function skovHeatModel(shed){
  const H=skov.heat&&skov.heat[String(shed.id)];if(!H||!H.heaters)return null;
  const ids=Object.keys(H.heaters).sort((a,b)=>a-b);if(!ids.length)return {none:true};
  const day=k=>new Date(k+'T12:00:00Z'),kAdd=(k,n)=>{const d=day(k);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  // hours each heater ran on each day = its total at the next midnight − at this one (a restart counts from 0)
  const per={};ids.forEach(h=>{const t=H.heaters[h];Object.keys(t).sort().forEach(k=>{const n=kAdd(k,1);if(t[n]==null)return;let d=t[n]-t[k];if(d<0)d=t[n];if(d<0||d>24.5)return;(per[k]=per[k]||{})[h]=d;});});
  const today=iso(mgrToday()),place=iso(dateOnly(shed.placementDate)),gap=(x,y)=>Math.round((Date.parse(x)-Date.parse(y))/864e5);
  // Where each batch starts: the heater counters restart at 0 when a batch is started on the controller (2026-12-14:
  // this farm's SKOV keeps no day-number history). A reset = a midnight total well below the one before; it happened
  // on the day before (or on that day, when the total is exactly 0).
  const allD=[...new Set(ids.flatMap(h=>Object.keys(H.heaters[h])))].sort(),tot=k=>ids.reduce((a,h)=>a+(Number(H.heaters[h][k])||0),0);
  const starts=[];for(let i=1;i<allD.length;i++){const a=tot(allD[i-1]),b=tot(allD[i]);if(a>=10&&b<a*0.5)starts.push(b===0?allD[i]:kAdd(allD[i],-1));}
  const curR=starts.filter(k=>Math.abs(gap(k,place))<=10).pop(),cur=curR||place,N=Math.max(0,gap(today,cur));
  // the batch before: the counters' reset before this batch; else SKOV's day number (the last day above 0, counted back)
  const prevR=starts.filter(k=>k<kAdd(cur,-3)).pop();
  const dn=Object.keys(H.dayNo||{}).sort().filter(k=>k<kAdd(cur,-3)&&H.dayNo[k]>0),dl=dn[dn.length-1];
  const prev=prevR||(dl?kAdd(dl,-Math.round(H.dayNo[dl])):null),how=prevR?'the heater counters':dl?'SKOV’s day numbers':'';
  const sum=(start,n,h)=>{let s=0,got=0;for(let i=0;i<n;i++){const r=per[kAdd(start,i)];if(!r)continue;got++;s+=h?(r[h]||0):ids.reduce((a,x)=>a+(r[x]||0),0);}return got?Math.round(s*10)/10:null;};
  const series=start=>start?Array.from({length:N},(_,i)=>{const r=per[kAdd(start,i)];return r?ids.reduce((a,x)=>a+(r[x]||0),0):null;}):[];
  const nights=start=>{if(!start)return null;const v=[];for(let i=0;i<Math.min(21,N);i++){const t=H.minOut&&H.minOut[kAdd(start,i)];if(t!=null)v.push(t);}return v.length?Math.round(v.reduce((a,b)=>a+b,0)/v.length*10)/10:null;};
  const now=sum(cur,N),last=prev?sum(prev,N):null,wk=sum(kAdd(today,-7),7);
  const hist=typeof lastHistoryRec==='function'?lastHistoryRec():null,lab=hist&&hist.batch?'batch '+hist.batch:'last batch';
  const sn=H.seen||{},h1=sn.HouseHeatingHeaterTotal1,dn1=sn.DayNumber;
  const back=h1||dn1?`SKOV history for this shed: heater hours from ${h1?h1.first:'—'}, day numbers from ${dn1?dn1.first:'—'}.`:'';
  return {back,how,ids,N,cur,prev,lab,now,last,wk,each:ids.map(h=>({h,now:sum(cur,N,h),last:prev?sum(prev,N,h):null})),sNow:series(cur),sLast:series(prev),nNow:nights(cur),nLast:nights(prev)};
}
function skovFuel(){const f=typeof predState!=='undefined'&&predState&&predState.heatFuel;return f&&f.rate>0&&f.price>0?f:null;}
function skovFuelCost(h){const f=skovFuel();return f&&h!=null?h*f.rate*f.price:null;}
const skovMoney=v=>'$'+Math.round(v).toLocaleString('en-AU');
function skovHeatOpen(id){if(!psState.heat){try{const h=JSON.parse(localStorage.getItem(SKH_KEY)||'{}');psState.heat=h&&typeof h==='object'?h:{};}catch(e){psState.heat={};}}return !!psState.heat[id];}
function skovHeatBtnHtml(shed){
  const open=skovHeatOpen(shed.id),M=open?skovHeatModel(shed):null;
  if(open&&!(skov.heat&&skov.heat[String(shed.id)])&&!(skov.heatErr&&skov.heatErr[String(shed.id)]))setTimeout(()=>skovLoadHeat(shed.id),0);
  const sub=M&&!M.none&&M.now!=null?`${skovN(Math.round(M.now))} h this batch${M.last?` · ${M.now<=M.last?'−':'+'}${Math.abs(Math.round((M.now-M.last)/M.last*100))}% vs ${escapeHtml(M.lab)}`:''}`:'heater hours, against the batch before';
  const ic='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2c1 3 4 5 4 9a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-8z"/></svg>';
  return `<button type="button" class="ps-days skh-btn" data-ps-heat="${shed.id}" aria-expanded="${open}" title="${open?'Hide':'Show'} heater hours for Shed ${shed.id}">${ic}<b>Heating</b><span>${sub}</span><span class="ps-grow"></span>${psIcon(PS_CHEV,14)}</button>${open?`<div class="skh-heat">${skovHeatHtml(shed)}</div>`:''}`;
}
function skovHeatHtml(shed){
  const id=String(shed.id),M=skovHeatModel(shed);
  if(!M)return `<p class="gr2-note">${skov.heatErr&&skov.heatErr[id]?escapeHtml(skov.heatErr[id]):'Loading heater hours from SKOV…'}</p>`;
  if(M.none||M.now==null)return '<p class="gr2-note">SKOV has no heater hours for this shed.</p>';
  const tile=(k,v,sub,cls,t)=>`<div class="skh-tile" title="${escapeAttr(t)}"><span>${k}</span><b>${v}</b><em class="${cls||''}">${sub}</em></div>`;
  const pct=M.last?Math.round((M.now-M.last)/M.last*100):null,cN=skovFuelCost(M.now),cL=skovFuelCost(M.last),placed=Number(shed.initialPopulation)||0;
  const tiles=`<div class="skh-tiles three">${tile('Heater hours',skovN(Math.round(M.now))+' h',`${M.ids.length} heater${M.ids.length===1?'':'s'} · to yesterday`,'',`All heaters’ run hours this batch from ${fmtShortNoYear(new Date(M.cur+'T12:00:00'))} (when SKOV started counting it), added up to yesterday`)}
    ${tile(M.last!=null?`${escapeHtml(M.lab)}, day ${M.N}`:'Batch before',M.last!=null?skovN(Math.round(M.last))+' h':'—',pct!=null?`${pct<=0?'−':'+'}${Math.abs(pct)}% this batch`:M.prev?'no hours in SKOV':'not in SKOV’s history',pct==null?'':pct<=0?'ok':'warn',`The batch before, up to the same point (${M.N} days in), from SKOV’s history${M.prev?' · started '+fmtShortNoYear(new Date(M.prev+'T12:00:00'))+(M.how?' (found from '+M.how+')':''):''}`)}
    ${cN!=null?tile('Fuel (est.)',skovMoney(cN),placed?`${skovMoney(cN/placed*1000)} per 1,000 birds`:'',  '',`Heater hours × ${predState.heatFuel.rate} ${predState.heatFuel.unit||'kg'}/h × $${predState.heatFuel.price} (Settings › SKOV › Fuel)`):tile('Last 7 days',M.wk!=null?skovN(Math.round(M.wk))+' h':'—',M.wk!=null&&M.wk<10?'brooding done':'','ok','Heater run hours in the last 7 days')}</div>`;
  const nights=M.nNow!=null&&M.nLast!=null?`<div class="skh-note" title="Average of SKOV’s lowest outside temperature each night, first ${Math.min(21,M.N)} days of each batch"><b>Nights, first ${Math.min(21,M.N)} days:</b> this batch ${M.nNow}° · ${escapeHtml(M.lab)} ${M.nLast}°${pct!=null&&Math.abs(M.nNow-M.nLast)>=1.5?` <span>${(M.nNow>M.nLast)===(pct<0)?`${M.nNow>M.nLast?'Warmer':'Colder'} nights explain much of the difference.`:'The nights don’t explain it: worth checking the heaters and setpoints.'}</span>`:''}${cL!=null&&cN!=null?` <span>Fuel est. ${skovMoney(cN)} vs ${skovMoney(cL)}.</span>`:''}</div>`:'';
  const mx=Math.max(1,...M.each.map(e=>Math.max(e.now||0,e.last||0)));
  const rows=M.each.map(e=>{const p=e.now!=null&&e.last?Math.round((e.now-e.last)/e.last*100):null;
    return `<div class="skh-hr" title="Heater ${e.h}: ${e.now!=null?Math.round(e.now)+' h':'—'} this batch${e.last!=null?` · ${Math.round(e.last)} h ${M.lab}`:''}"><span>Heater ${e.h}</span><i><b style="width:${((e.now||0)/mx*100).toFixed(0)}%"></b>${e.last!=null?`<s style="left:${(e.last/mx*100).toFixed(0)}%"></s>`:''}</i><em>${e.now!=null?Math.round(e.now)+' h':'—'}</em><em class="mut">${e.last!=null?Math.round(e.last)+' h':''}</em><em class="${p==null?'':p<=0?'ok':'warn'}">${p==null?'':(p<=0?'−':'+')+Math.abs(p)+'%'}</em></div>`;}).join('');
  const lo=M.each.filter(e=>e.now!=null).sort((a,b)=>a.now-b.now)[0];
  // hours per day, this batch bars, the batch before dashed
  const W=560,H=170,L=30,mxD=Math.max(4,...M.sNow.filter(v=>v!=null),...M.sLast.filter(v=>v!=null)),top=Math.ceil(mxD/8)*8,bw=(W-L)/Math.max(1,M.N);
  const y=v=>10+(H-40)*(1-v/top);
  let svg='';for(let v=0;v<=top;v+=top/4)svg+=`<line x1="${L}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--line)"/><text x="${L-6}" y="${(y(v)+4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--muted)">${Math.round(v)}</text>`;
  svg+=M.sNow.map((v,i)=>v==null?'':`<rect x="${(L+i*bw+.8).toFixed(1)}" y="${y(v).toFixed(1)}" width="${Math.max(1,bw-1.6).toFixed(1)}" height="${(H-30-y(v)).toFixed(1)}" rx="1.5" fill="#F0A21A"><title>Day ${i}: ${v.toFixed(1)} h${M.sLast[i]!=null?` · ${M.lab} ${M.sLast[i].toFixed(1)} h`:''}</title></rect>`).join('');
  let pen=false,pts='';M.sLast.forEach((v,i)=>{if(v==null){pen=false;return;}pts+=(pen?'L':'M')+(L+i*bw+bw/2).toFixed(1)+','+y(v).toFixed(1);pen=true;});
  if(pts)svg+=`<path d="${pts}" fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 3" opacity=".6"/>`;
  svg+=[0,7,14,21,28,35,42,49,56].filter(d=>d<M.N).map(d=>`<text x="${(L+d*bw+bw/2).toFixed(1)}" y="${H-12}" text-anchor="middle" font-size="11" fill="var(--muted)">d${d}</text>`).join('');
  const backNote=!M.prev&&M.back?`<p class="gr2-note">${escapeHtml(M.back)} The batch before starts further back than that.</p>`:'';
  return `${tiles}${backNote}${nights}<span class="mgr-k">Each heater · this batch vs ${escapeHtml(M.lab)} (same day)</span><div class="skh-hh"><span>Heater</span><span></span><span>Now</span><span>Before</span><span>Change</span></div><div class="skh-hrs">${rows}</div>
    ${lo&&M.each.length>1?`<p class="gr2-note">Black tick = ${escapeHtml(M.lab)}. Heater ${lo.h} ran least this batch (${Math.round(lo.now)} h): if that end of the shed runs cold, check it first.</p>`:''}
    <span class="mgr-k">All heaters, hours per day</span><svg class="skh-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Heater hours per day">${svg}</svg>
    <div class="gr2-key"><span><i style="background:#F0A21A"></i>This batch</span>${pts?`<span><i class="dash"></i>${escapeHtml(M.lab)}, same day</span>`:''}</div>${skovFuel()?'':'<p class="gr2-note">Add your heater’s burn rate and fuel price in Settings › SKOV FarmOnline › Fuel to see a cost.</p>'}`;
}
// Settings › SKOV › Fuel (waits for Apply like every setting: setDraft.fuel)
function sdFuel(){const d=typeof setDraft!=='undefined'&&setDraft&&setDraft.fuel;const f=(typeof predState!=='undefined'&&predState.heatFuel)||{};return d||{rate:f.rate||'',unit:f.unit||'kg',price:f.price||''};}
function skovFuelHtml(){
  const f=sdFuel();
  return `<div class="skv-inv"><div class="skv-inv-h"><div><b>Fuel (optional)</b><span>For a fuel cost on each shed’s Heating panel: heater hours × burn rate × price. Leave empty for hours only.</span></div></div>
    <div class="skh-fuel"><label><span>Burn rate per heater</span><div class="skh-in"><input type="number" inputmode="decimal" min="0" step="0.1" data-skh-fuel="rate" value="${escapeAttr(String(f.rate))}" placeholder="e.g. 2.8" title="How much fuel one heater burns in an hour (from its plate or your supplier)"><select data-skh-fuel="unit" title="Fuel unit"><option value="kg"${f.unit==='kg'?' selected':''}>kg/h</option><option value="L"${f.unit==='L'?' selected':''}>L/h</option></select></div></label>
    <label><span>Fuel price</span><div class="skh-in"><span class="skh-pre">$</span><input type="number" inputmode="decimal" min="0" step="0.01" data-skh-fuel="price" value="${escapeAttr(String(f.price))}" placeholder="e.g. 1.40" title="Price per kg or litre"><span class="skh-post">per ${f.unit==='L'?'L':'kg'}</span></div></label></div></div>`;
}
function skovCleanFuel(f){const r=Number(f&&f.rate),p=Number(f&&f.price);return r>0&&p>0?{rate:Math.round(r*100)/100,price:Math.round(p*1000)/1000,unit:f.unit==='L'?'L':'kg'}:null;}
document.addEventListener('change',e=>{const k=e.target.dataset&&e.target.dataset.skhFuel;if(!k||typeof sdTouch!=='function')return;
  const d=sdTouch();d.fuel=Object.assign({},sdFuel(),{[k]:e.target.value});sdRefresh();});
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-ps-heat]');if(!b)return;
  const id=b.dataset.psHeat;skovHeatOpen(id);psState.heat[id]=!psState.heat[id];
  try{localStorage.setItem(SKH_KEY,JSON.stringify(psState.heat));}catch(err){}
  if(psState.heat[id])skovLoadHeat(id);render();});
