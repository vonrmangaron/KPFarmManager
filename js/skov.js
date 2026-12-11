// ── SKOV FarmOnline: mortality straight from the SKOV controllers (approved mockup, 2026-12-11) ──
// The farm-skov worker (workers/farm-skov.js) holds the FarmOnline login ENCRYPTED and reads every shed's dead and
// culled every hour. ProdWise only ever gets numbers:
//   • Settings › SKOV FarmOnline: connect (the login goes over HTTPS to the worker; nothing is kept on this device)
//   • Mortality › Today: each shed's dead + culled from SKOV; shed totals update by themselves
//   • Mortality › History: dead · culled per day per shed, from the first day it read (11 Dec 2026 for Kiripark 1)
// Rules: total = dead + culled (the number managers typed before). A number typed after SKOV's last read is kept
// until SKOV's next read. A shed whose SKOV day is far from its ProdWise day (another batch) is never filled in.
const SKOV_WORKER_URL='https://farm-skov.vonrmangaron.workers.dev';
const SKOV_POLL_MS=15*60e3;
let skov={st:null,stState:'idle',stErr:'',now:null,nowErr:'',hist:null,histErr:'',busy:'',form:{site:'',user:'',pass:''},editing:false,sure:'',changed:{},skip:{},lastPoll:0};
let mortTab='today',mortTyping=false,mortHistShed='',mortHistAll=false;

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
  const today=dateOnly(new Date());let n=0;const words=[];skov.skip={};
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
  }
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
  if(mortOpen)renderMortBody();
  skovRefreshSettings();
}
async function skovLoadHistory(){
  const r=await skovCall('history');
  if(r.status===200&&r.j&&r.j.days){skov.hist=r.j;skov.histErr='';}else skov.histErr=skovErrText(r);
  if(mortOpen&&mortTab==='history')renderMortBody();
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
  if(!skovOn()||!farmData||document.visibilityState==='hidden')return;
  if(Date.now()-skov.lastPoll<SKOV_POLL_MS-5e3)return;
  skovRefresh(false);
}
setInterval(skovPoll,60e3);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')skovPoll();});
setTimeout(skovPoll,4000);

// ── Mortality page: tabs, Today from SKOV, History ──
function skovReadChip(){
  const n=skov.now;if(!n)return '';
  const old=Date.now()-(n.at||0)>2*3600e3||!!skov.nowErr;
  const when=n.at?(iso(new Date(n.at))===iso(new Date())?fmtClock(n.at):fmtShortNoYear(new Date(n.at))+' '+fmtClock(n.at)):'';
  return `<span class="skv-src${old?' old':''}" title="${escapeAttr(old?(skov.nowErr||'SKOV hasn’t been read for a while')+' — numbers from the last read':'Numbers from the SKOV controllers (FarmOnline), read '+when)}"><i></i>${old?'SKOV last read':'From SKOV'}<span>· ${escapeHtml(when)}</span></span>`;
}
function mortTopBar(){
  const on=skovOn()||!!skov.now;
  const tabs=`<div class="skv-tabs" role="tablist" aria-label="Mortality view"><button type="button" role="tab" class="skv-tab${mortTab==='today'?' on':''}" data-mort-tab="today" aria-selected="${mortTab==='today'}" title="Each shed's total dead and culled">Today</button><button type="button" role="tab" class="skv-tab${mortTab==='history'?' on':''}" data-mort-tab="history" aria-selected="${mortTab==='history'}" title="Dead and culled per day, every shed"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>History</button></div>`;
  if(!on)return `<div class="skv-bar">${tabs}<span class="skv-grow"></span><button type="button" class="skv-btn" data-skov-goset title="Take dead and culled straight from your SKOV controllers">Connect SKOV</button></div>`;
  return `<div class="skv-bar">${tabs}<span class="skv-grow"></span>${skovReadChip()}
    <button type="button" class="skv-btn" data-skov-refresh ${skov.busy?'disabled':''} title="Read SKOV again now"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5"/></svg>${skov.busy?'Reading…':'Refresh'}</button>
    ${mortTab==='today'?`<button type="button" class="skv-btn${mortTyping?' on':''}" data-mort-typing title="${mortTyping?'Back to the numbers from SKOV':'Type totals by hand (only if SKOV can’t be reached)'}">${mortTyping?'Use SKOV numbers':'Type instead'}</button>`:''}</div>`;
}
function skovPctCls(p){return p<4?'ok':p<6?'warn':'bad';}
function skovTodayRow(id){
  const h=skov.hist&&skov.hist.days,day=skov.now&&skov.now.day,r=h&&day&&h[day]&&h[day][String(id)];
  const s=skovShedNow(id)||{};
  return {d:s.deadToday!=null?s.deadToday:r&&r.d,c:s.culledToday!=null?s.culledToday:r&&r.c};
}
function skovCardHtml(shed,g){
  const s=skovShedNow(shed.id),tot=skovTotal(s);
  const placed=Number(shed.initialPopulation)||Number(s&&s.stocked)||0;
  if(tot==null)return `<div class="skv-card off" style="--pc:var(--pair${g})"><div class="skv-hd"><b>Shed ${shed.id}</b></div><span class="skv-none">Not found in SKOV — check the shed is named “Shed ${shed.id}” in FarmOnline.</span></div>`;
  const p=placed>0?tot/placed*100:0,t=skovTodayRow(shed.id),sk=skov.skip[shed.id],pwTot=Math.max(0,Number(shed.mortality)||0);
  let chk;
  if(sk&&sk.why==='day')chk=`<div class="skv-chk warn" title="SKOV’s day count doesn’t match this shed in ProdWise, so its numbers aren’t used">SKOV day ${sk.skov}, ProdWise day ${sk.pw} — not used</div>`;
  else if(sk&&sk.why==='typed')chk=`<div class="skv-chk warn" title="Typed after SKOV’s last read; SKOV’s next read replaces it">Typed ${pwTot.toLocaleString('en-US')} at ${fmtClock(sk.at)} · SKOV’s next read replaces it</div>`;
  else if(sk&&sk.why==='out')chk=`<div class="skv-chk muted" title="This shed isn’t in the batch today in ProdWise">Not in this batch today</div>`;
  else if(sk&&sk.why==='big')chk=`<div class="skv-chk warn" title="More than the birds placed in ProdWise — check the placement">More than the birds placed — not used</div>`;
  else if(skov.changed[shed.id]!=null)chk=`<div class="skv-chk warn" title="ProdWise had a different total; SKOV’s number is used">ProdWise had ${skov.changed[shed.id].toLocaleString('en-US')} · now ${tot.toLocaleString('en-US')}</div>`;
  else chk=`<div class="skv-chk" title="ProdWise’s total for this shed is the same as SKOV’s dead + culled"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>Same as ProdWise</div>`;
  const today=t.d!=null||t.c!=null?`<span class="skv-tday" title="Added since midnight (SKOV’s day)">Today <b>+${t.d!=null?t.d:'–'}</b> dead · <b>+${t.c!=null?t.c:'–'}</b> culled</span>`:'';
  return `<div class="skv-card" style="--pc:var(--pair${g})" data-skov-shed="${shed.id}">
    <div class="skv-hd"><b>Shed ${shed.id}</b><small>${s.day!=null?'Day '+s.day+' · ':''}${s.alive!=null?s.alive.toLocaleString('en-US')+' alive':''}</small></div>
    <div class="skv-big" title="Dead + culled so far this batch">${tot.toLocaleString('en-US')}<span>dead + culled</span></div>
    <div class="skv-split"><span title="Birds found dead">Dead <b>${s.dead.toLocaleString('en-US')}</b></span><span title="Birds culled">Culled <b>${s.culled.toLocaleString('en-US')}</b></span></div>
    <div class="skv-line"><span class="skv-pct ${skovPctCls(p)}" title="Mortality: dead + culled ÷ birds placed (${placed.toLocaleString('en-US')}). Green under 4 %, amber 4–6 %, red over 6 %.">${p.toFixed(2)}%</span>${today}</div>
    ${chk}</div>`;
}
function skovTodayHtml(){
  if(!skov.now){
    return `<div class="skv-empty">${skov.nowErr?`<b>SKOV couldn’t be read</b><span>${escapeHtml(skov.nowErr)}</span>`:'<b>Reading SKOV…</b>'}<button type="button" class="skv-btn" data-mort-typing title="Type totals by hand">Type instead</button></div>`;
  }
  const sheds=[1,2,3,4].flatMap(g=>shedsForGroup(g).map(sh=>({sh,g})));
  let D=0,C=0,P=0,td=0,tc=0,any=false;
  sheds.forEach(({sh})=>{const s=skovShedNow(sh.id);if(skovTotal(s)==null)return;D+=s.dead;C+=s.culled;P+=Number(sh.initialPopulation)||Number(s.stocked)||0;const t=skovTodayRow(sh.id);if(t.d!=null){td+=t.d;any=true;}if(t.c!=null)tc+=t.c;});
  return `<div class="skv-cards">${sheds.map(({sh,g})=>skovCardHtml(sh,g)).join('')}</div>
    <div class="skv-foot"><span>Farm <b>${(D+C).toLocaleString('en-US')}</b> dead + culled · <b>${P?((D+C)/P*100).toFixed(2):'0.00'}%</b></span><span>Dead <b>${D.toLocaleString('en-US')}</b> · Culled <b>${C.toLocaleString('en-US')}</b></span>${any?`<span>Today <b>+${td}</b> dead · <b>+${tc}</b> culled</span>`:''}<span class="skv-grow"></span><span>Shed totals in ProdWise update by themselves</span></div>`;
}
// History: one row a day, newest first
function skovHistDays(){
  const h=skov.hist&&skov.hist.days;if(!h)return [];
  let keys=Object.keys(h).sort().reverse();
  if(!mortHistAll&&farmData){
    const first=(farmData.sheds||[]).map(s=>s.placementDate?dateOnly(s.placementDate):null).filter(Boolean).sort((a,b)=>a-b)[0];
    if(first)keys=keys.filter(k=>k>=iso(first));
  }
  return keys;
}
function skovHistShedIds(){
  const ids=new Set();(farmData&&farmData.sheds||[]).forEach(s=>ids.add(String(s.id)));
  const h=skov.hist&&skov.hist.days||{};Object.values(h).forEach(r=>Object.keys(r).forEach(k=>ids.add(k)));
  return [...ids].sort((a,b)=>a-b);
}
const skovN=v=>v==null?'–':Number(v).toLocaleString('en-US');
function skovPairOf(id){const i=farmData?(farmData.sheds||[]).findIndex(s=>String(s.id)===String(id)):-1;return i>=0?Math.floor(i/2)+1:Math.min(4,Math.ceil(Number(id)/2)||1);}
function skovDayLabel(k){const d=parseExcelDate(k);const t=iso(new Date());return `${d?d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}):k}${k===t?'<small>today so far</small>':''}`;}
function skovHistHtml(){
  if(!skov.hist)return `<div class="skv-empty">${skov.histErr?`<b>History couldn’t be loaded</b><span>${escapeHtml(skov.histErr)}</span>`:'<b>Loading history…</b>'}</div>`;
  const days=skovHistDays(),ids=skovHistShedIds(),h=skov.hist.days;
  const start=skov.hist.start?parseExcelDate(skov.hist.start):null,startTxt=start?start.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'';
  const filt=`<div class="skv-filt"><label class="skv-sel" title="Every shed, or one shed with its totals and mortality %"><span class="sr-only">Shed</span><select data-mort-hshed><option value="">Every shed</option>${ids.map(i=>`<option value="${i}"${mortHistShed===i?' selected':''}>Shed ${i}</option>`).join('')}</select></label>
    <label class="skv-sel" title="Only this batch’s days, or every day saved"><span class="sr-only">Days</span><select data-mort-hall><option value="">This batch</option><option value="1"${mortHistAll?' selected':''}>Every day saved</option></select></label>
    <span class="skv-note">${mortHistShed?'One row a day for Shed '+escapeHtml(mortHistShed):'Each box: <b>dead</b> · culled that day'}</span><span class="skv-grow"></span>
    <button type="button" class="skv-btn" data-skov-csv ${days.length?'':'disabled'} title="Download this table as a spreadsheet (CSV)"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>Download</button></div>`;
  const foot=`<div class="skv-foot"><span>History starts <b>${escapeHtml(startTxt||'today')}</b> · one row a day, saved even when nobody opens ProdWise</span></div>`;
  if(!days.length)return filt+`<div class="skv-empty"><b>No days yet</b><span>The first row is saved within the hour after SKOV is connected.</span></div>`+foot;
  let body;
  if(mortHistShed){
    const sh=farmData&&(farmData.sheds||[]).find(s=>String(s.id)===mortHistShed),placed=sh?Number(sh.initialPopulation)||0:0;
    body=`<table class="skv-ht"><thead><tr><th>Day</th><th class="num">Bird age</th><th class="num">Dead</th><th class="num">Culled</th><th class="num">Day total</th><th class="num">Batch total</th><th class="num">Mortality</th><th class="num">Alive</th></tr></thead><tbody>${days.map(k=>{const r=h[k][mortHistShed]||{};const bt=r.td!=null&&r.tc!=null?r.td+r.tc:null;const st=placed||r.st||0;
      return `<tr${k===iso(new Date())?' class="today"':''}><td class="d">${skovDayLabel(k)}</td><td class="num">${skovN(r.day)}</td><td class="num"><b>${skovN(r.d)}</b></td><td class="num">${skovN(r.c)}</td><td class="num"><b>${r.d!=null&&r.c!=null?skovN(r.d+r.c):'–'}</b></td><td class="num">${skovN(bt)}</td><td class="num">${bt!=null&&st?(bt/st*100).toFixed(2)+'%':'–'}</td><td class="num">${skovN(r.alive)}</td></tr>`;}).join('')}</tbody></table>`;
  }else{
    const colT={};let TD=0,TC=0;
    const rows=days.map(k=>{let dd=0,cc=0,has=false;const cells=ids.map(i=>{const r=h[k][i];if(!r)return '<td class="num skv-c">–</td>';if(r.d!=null){dd+=r.d;has=true;colT[i]=colT[i]||[0,0];colT[i][0]+=r.d;}if(r.c!=null){cc+=r.c;colT[i]=colT[i]||[0,0];colT[i][1]+=r.c;}return `<td class="num skv-c" title="Shed ${i}: ${skovN(r.d)} dead, ${skovN(r.c)} culled"><b>${skovN(r.d)}</b><span>· ${skovN(r.c)}</span></td>`;}).join('');
      TD+=dd;TC+=cc;
      return `<tr${k===iso(new Date())?' class="today"':''}><td class="d">${skovDayLabel(k)}</td>${cells}<td class="num skv-c"><b>${has?dd:'–'}</b><span>· ${has?cc:'–'}</span></td><td class="num"><b>${has?(dd+cc).toLocaleString('en-US'):'–'}</b></td></tr>`;}).join('');
    const tot=`<tr class="tot"><td class="d">${days.length} day${days.length===1?'':'s'}</td>${ids.map(i=>`<td class="num skv-c"><b>${colT[i]?colT[i][0]:'–'}</b><span>· ${colT[i]?colT[i][1]:'–'}</span></td>`).join('')}<td class="num skv-c"><b>${TD}</b><span>· ${TC}</span></td><td class="num"><b>${(TD+TC).toLocaleString('en-US')}</b></td></tr>`;
    body=`<table class="skv-ht"><thead><tr><th>Day</th>${ids.map(i=>`<th class="num"><i class="skv-pd" style="background:var(--pair${skovPairOf(i)})"></i>Shed ${i}</th>`).join('')}<th class="num">Farm</th><th class="num">Total</th></tr></thead><tbody>${rows}${tot}</tbody></table>`;
  }
  return filt+`<div class="skv-tw">${body}</div>`+foot;
}
function skovCsv(){
  const days=skovHistDays(),ids=skovHistShedIds(),h=skov.hist&&skov.hist.days||{};
  const q=v=>v==null?'':String(v);
  let lines;
  if(mortHistShed){lines=[['Date','Bird age','Dead','Culled','Day total','Batch dead','Batch culled','Alive'].join(',')].concat(days.map(k=>{const r=h[k][mortHistShed]||{};return [k,q(r.day),q(r.d),q(r.c),r.d!=null&&r.c!=null?r.d+r.c:'',q(r.td),q(r.tc),q(r.alive)].join(',');}));}
  else{lines=[['Date'].concat(ids.flatMap(i=>[`Shed ${i} dead`,`Shed ${i} culled`])).join(',')].concat(days.map(k=>[k].concat(ids.flatMap(i=>{const r=h[k][i]||{};return [q(r.d),q(r.c)];})).join(',')));}
  const blob=new Blob([lines.join('\n')+'\n'],{type:'text/csv'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`mortality-${skovFarm()||'farm'}${mortHistShed?'-shed'+mortHistShed:''}-${iso(new Date())}.csv`;
  document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
  showToast('Mortality history downloaded.');
}

// ── Settings › SKOV FarmOnline ──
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
      <div><span>Last read</span><b>${escapeHtml(read)}</b></div><div><span>Sheds found</span><b>${st.sheds&&st.sheds.length?st.sheds.map(s=>'Shed '+s).join(', '):'none'}</b></div></div>
      ${st.lastErr?`<p class="settings-section-desc skv-err" title="The last time the worker tried to read SKOV">Last try${st.errAt?' '+fmtClock(st.errAt):''}: ${escapeHtml(st.lastErr)}</p>`:''}
      <div class="ai-link-btns"><button type="button" class="set-btn primary" data-skov="test" ${skov.busy?'disabled':''} title="Read SKOV now and update the shed totals">${skov.busy==='refresh'?'Reading…':'Read now'}</button>
      <button type="button" class="set-btn" data-skov="edit" title="Type a new FarmOnline username or password">Change login</button>
      <button type="button" class="set-btn set-btn-danger${skov.sure==='off'?' on':''}" data-skov="off" title="Forget the login. The saved history stays.">${skov.sure==='off'?'Tap again to disconnect':'Disconnect'}</button></div>`;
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
function skovSetupHelp(){return `<p class="settings-section-desc">Set up once: paste <b>workers/farm-skov.js</b> into a new Cloudflare worker named <b>farm-skov</b>, add the secret <b>SKOV_SECRET</b> (from .private/skov-secret.txt), the KV storage <b>SKOV</b>, the sync server’s <b>KEYS</b>, and a Cron Trigger <b>5 * * * *</b>.</p>`;}
function skovRefreshSettings(){const c=document.getElementById('skovCard');if(c&&!(document.activeElement&&c.contains(document.activeElement)&&document.activeElement.matches('input')))c.outerHTML=skovSettingsHtml();}
async function skovAct(what){
  if(what==='status'){skovLoadStatus();return;}
  if(what==='edit'){skov.editing=true;skov.sure='';skov.form={site:skov.st&&skov.st.site||'',user:'',pass:''};skovRefreshSettings();return;}
  if(what==='cancel'){skov.editing=false;skov.form={site:'',user:'',pass:''};skovRefreshSettings();return;}
  if(what==='test'){await skovRefresh(true);skovLoadStatus();return;}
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
  if(e.target.closest&&e.target.closest('[data-skov-goset]')){if(typeof closeMortModal==='function')closeMortModal();if(typeof goSettings==='function')goSettings('skov');return;}
  if(!mortOpen)return;
  const t=e.target.closest('[data-mort-tab]');if(t){mortTab=t.dataset.mortTab;if(mortTab==='history')skovLoadHistory();renderMortBody();return;}
  if(e.target.closest('[data-mort-typing]')){mortTyping=!mortTyping;mortDraft={};renderMortBody();return;}
  if(e.target.closest('[data-skov-refresh]')){skovRefresh(true).then(()=>{if(mortTab==='history')skovLoadHistory();});renderMortBody();return;}
  if(e.target.closest('[data-skov-csv]')){skovCsv();return;}
});
document.addEventListener('change',e=>{
  if(!mortOpen)return;
  const s=e.target.closest&&e.target.closest('[data-mort-hshed]');if(s){mortHistShed=s.value;renderMortBody();return;}
  const a=e.target.closest&&e.target.closest('[data-mort-hall]');if(a){mortHistAll=a.value==='1';renderMortBody();}
});
document.addEventListener('keydown',e=>{
  const i=e.target.closest&&e.target.closest('#skovCard [data-skov-f]');
  if(i&&e.key==='Enter'){e.preventDefault();skovAct('connect');}
});
