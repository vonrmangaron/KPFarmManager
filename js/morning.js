// ── Morning report, one card per topic (2026-12-13, approved mockup boards Morning + MorningPhone on 9NaUuBvPcPyPZrj74E2yZy) ──
// Six cards instead of one long page: The farm now · Today's tasks · Sudden changes · Litter · Each shed · Weather.
// ProdWise works out every number and list here (no AI); Claude (or the free AI) only adds short lines:
//   v2 answer {farm, tasks:[{task,tag}], changes:[{shed,why}], litter:[{shed,why}], sheds:[{shed,note}], weather}
//   an older answer (overview, sheds, weather) still shows: overview → The farm now, its shed notes and weather advice.
// Sudden changes: yesterday against the six days before it, per shed: deaths + culls per 1,000 birds ≥ 1.5× the usual
// (and 10+ birds), water per bird ±15 %, max temperature ±3°. Litter: you judge it; the card lists what could be
// wetting it — max humidity (3 days), lowest temp, density, water vs the guide, and days since hoed ("Hoed today"
// on the daily shed card, saved in farmData.hoed, never sent to PMTS or iLeader).
const MR_WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function mrN(x){return x==null||x===''||!Number.isFinite(Number(x))?null:Number(x);}
function mrMedian(a){a=a.filter(x=>x!=null&&Number.isFinite(x)).sort((x,y)=>x-y);if(!a.length)return null;const m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2;}
function mrSk(id,k){try{return typeof scSkovFor==='function'?scSkovFor(id,k).v||{}:{};}catch(e){return {};}}
function mrLive(s,k){try{return Math.max(0,liveAtStartOfDay(s,parseExcelDate(k)));}catch(e){return 0;}}
function mrActive(){const t=mgrToday();return (farmData&&farmData.sheds||[]).filter(s=>s.placementDate&&!s.closed&&dateOnly(s.placementDate)<=t&&!(s.cleanoutDate&&dateOnly(s.cleanoutDate)<=t));}
function mrWd(k){const d=parseExcelDate(k);return d?MR_WD[d.getDay()]:'';}
// Hoed days: Routine's hoeing jobs (2026-12-15, scHoeDays in shedcard.js) + the old "Hoed today" ticks kept in farmData.hoed
function mrHoed(id){const h=farmData&&farmData.hoed&&farmData.hoed[String(id)],old=Array.isArray(h)?h:[];let r=[];try{r=typeof scHoeDays==='function'?Object.keys(scHoeDays(id)):[];}catch(e){}return [...new Set(old.concat(r))].sort();}
function mrHoedDays(id){const t=iso(mgrToday()),l=mrHoed(id).filter(k=>k<=t).sort().pop();return l?mgrDays(parseExcelDate(l),mgrToday()):null;}

// Sudden changes: yesterday vs the six days before
function mrChanges(){
  const t=mgrToday(),y=iso(addDays(t,-1)),prev=[];for(let i=7;i>=2;i--)prev.push(iso(addDays(t,-i)));
  const out=[],steady=[];
  mrActive().forEach(s=>{
    const id=s.id,items=[],ly=mrLive(s,y);if(ly<=0){steady.push(id);return;}
    const v=mrSk(id,y),P=prev.map(k=>({k,v:mrSk(id,k),live:mrLive(s,k)})).filter(x=>x.live>0);
    const dy=mrN(v.mortality),cy=mrN(v.culled);
    if(dy!=null){const tot=dy+(cy||0),rate=tot/ly*1000,pr=P.map(x=>{const d=mrN(x.v.mortality);return d==null?null:(d+(mrN(x.v.culled)||0))/x.live*1000;}).filter(x=>x!=null);
      const pt=P.map(x=>{const d=mrN(x.v.mortality);return d==null?null:d+(mrN(x.v.culled)||0);}).filter(x=>x!=null);
      const md=mrMedian(pr);
      if(pr.length>=3&&md>0&&tot>=10&&rate>=1.5*md){const r=rate/md;
        items.push({kind:'deaths',tone:r>=2?'r':'a',label:r>=2?`Deaths ×${r.toFixed(1)}`:'Deaths up',text:`${dy} dead${cy?' + '+cy+' culls':''} ${mrWd(y)} (usual ${Math.min(...pt)}–${Math.max(...pt)})`});}}
    const wy=mrN(v.water);
    if(wy!=null&&wy>0){const pb=P.map(x=>{const w=mrN(x.v.water);return w!=null&&w>0?w/x.live:null;}).filter(x=>x!=null),md=mrMedian(pb);
      if(pb.length>=3&&md>0){const r=(wy/ly)/md;if(Math.abs(r-1)>=0.15)items.push({kind:'water',tone:r<0.75?'r':'a',label:`Water ${r>1?'+':'−'}${Math.round(Math.abs(r-1)*100)}%`,text:`${Math.round(wy).toLocaleString('en-US')} L ${mrWd(y)}, ${r>1?'more':'less'} a bird than the days before`});}}
    const ty=mrN(v.tempHigh);
    if(ty!=null){const md=mrMedian(P.map(x=>mrN(x.v.tempHigh)));if(md!=null&&Math.abs(ty-md)>=3)items.push({kind:'temp',tone:'a',label:`Max ${Math.round(ty)}°`,text:`max ${Math.round(ty)}° ${mrWd(y)} (usual ${Math.round(md)}°)`});}
    if(items.length)out.push({id,items,tone:items.some(x=>x.tone==='r')?'r':'a'});else steady.push(id);
  });
  out.sort((a,b)=>(a.tone==='r'?0:1)-(b.tone==='r'?0:1)||a.id-b.id);
  return {list:out,steady,day:y};
}
// Litter: what could be wetting it, per shed
function mrLitter(){
  const t=mgrToday(),T=iso(t),y=iso(addDays(t,-1)),ks=[iso(addDays(t,-2)),y,T];
  const dens=(typeof predState!=='undefined'&&predState.densityGlobal)||(typeof DEFAULT_DENSITY_GLOBAL!=='undefined'?DEFAULT_DENSITY_GLOBAL:{triggerDensity:27});
  return mrActive().map(s=>{
    const id=s.id,rh=ks.map(k=>mrN(mrSk(id,k).humidity)).filter(x=>x!=null),tl=ks.map(k=>mrN(mrSk(id,k).tempLow)).filter(x=>x!=null);
    let dn=null;try{dn=typeof arDensity==='function'?arDensity(s,t,true):null;}catch(e){}
    let wp=null;try{const w=mrN(mrSk(id,y).water),age=ageInDays(s,parseExcelDate(y)),g=mrLive(s,y)*(typeof skovGuideMl==='function'?skovGuideMl(age):0)/1000;if(w!=null&&g>0)wp=Math.round(w/g*100);}catch(e){}
    const hd=mrHoedDays(id),rhMax=rh.length?Math.max(...rh):null,rhMin=rh.length?Math.min(...rh):null,tMin=tl.length?Math.min(...tl):null;
    const why=[];
    if(rhMax!=null&&rhMax>=85)why.push('humid');
    if(dn!=null&&dn>=Number(dens.triggerDensity||27)+1)why.push('crowded');
    if(wp!=null&&wp>=115)why.push('drinking a lot');
    if(hd!=null&&hd>=7)why.push(`not hoed for ${hd} days`);
    return {id,rhMax,rhMin,tMin,dn,wp,hd,hasHoed:mrHoed(id).length>0,why,look:why.length>0};
  }).sort((a,b)=>(b.look?1:0)-(a.look?1:0)||b.why.length-a.why.length||a.id-b.id);
}
// Water card (approved mockup board MorningWater): the last 7 full days of SKOV water per bird (mL) per shed, against
// the guide, with the shed's usual band (±15 % of the median of the 6 days before yesterday). Yesterday's dot turns
// amber / red with the same rule as Sudden changes (red = a drop below 75 %).
function mrWater(){
  const t=mgrToday(),ks=[];for(let i=7;i>=1;i--)ks.push(iso(addDays(t,-i)));
  return mrActive().map(s=>{
    const id=s.id,pts=ks.map(k=>{const w=mrN(mrSk(id,k).water),live=mrLive(s,k),d=parseExcelDate(k),age=ageInDays(s,d);
      return {k,ml:w!=null&&w>0&&live>0?Math.round(w/live*1000):null,L:w,g:age>0&&typeof skovGuideMl==='function'?skovGuideMl(age):null};});
    const md=mrMedian(pts.slice(0,6).map(p=>p.ml)),y=pts[6];
    let tone='',pct=null;if(md>0&&y.ml!=null&&pts.slice(0,6).filter(p=>p.ml!=null).length>=3){const r=y.ml/md;pct=Math.round((r-1)*100);if(Math.abs(r-1)>=0.15)tone=r<0.75?'r':'a';}
    return {id,age:ageInDays(s,t),pts,md,tone,pct,has:pts.some(p=>p.ml!=null)};
  }).filter(x=>x.has).sort((a,b)=>(a.tone==='r'?0:a.tone?1:2)-(b.tone==='r'?0:b.tone?1:2)||a.id-b.id);
}
function mrWaterSvg(x){
  const W=300,H=130,pl=4,pr=10,pt=12,pb=22,P=x.pts,n=P.length;
  const vals=P.flatMap(p=>[p.ml,p.g]).filter(v=>v!=null);if(x.md)vals.push(x.md*1.15,x.md*0.85);
  let lo=Math.min(...vals),hi=Math.max(...vals);const pad=Math.max(8,(hi-lo)*0.12);lo-=pad;hi+=pad;
  const X=i=>pl+i*(W-pl-pr)/(n-1),Y=v=>pt+(hi-v)/(hi-lo)*(H-pt-pb),f=v=>v.toFixed(1);
  const path=key=>{let d='',on=false;P.forEach((p,i)=>{if(p[key]==null){on=false;return;}d+=(on?'L':'M')+f(X(i))+' '+f(Y(p[key]))+' ';on=true;});return d.trim();};
  const band=x.md?`<rect class="mr-wb" x="${f(X(0))}" y="${f(Y(x.md*1.15))}" width="${f(X(n-2)-X(0))}" height="${f(Y(x.md*0.85)-Y(x.md*1.15))}" rx="4"/>`:'';
  const dots=P.map((p,i)=>p.ml==null?'':i<n-1?`<circle class="mr-wd" cx="${f(X(i))}" cy="${f(Y(p.ml))}" r="3"/>`:`<circle class="mr-wl ${x.tone||'n'}" cx="${f(X(i))}" cy="${f(Y(p.ml))}" r="${x.tone?6:4}"/>`).join('');
  const lab=[0,n-1].map(i=>`<text class="mr-wx2" x="${f(X(i))}" y="${H-5}" text-anchor="${i?'end':'start'}">${mrWd(P[i].k)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="mr-wsvg" role="img" aria-label="Shed ${x.id}: water per bird, last 7 days, against the guide">${band}<path class="mr-wg2" d="${path('g')}"/><path class="mr-wln" d="${path('ml')}"/>${dots}${lab}</svg>`;
}

// Each shed: age, weight, the one chip that matters, and what's next
function mrSheds(){
  const t=mgrToday(),trig=Number(((typeof predState!=='undefined'&&predState.densityGlobal)||{}).triggerDensity||27);
  return mrActive().map(s=>{
    const age=ageInDays(s,t);let kg=null,dv=null;try{const f=currentShedWeightEstimate(s,t);if(f&&f.kg!=null){kg=f.kg;dv=daysVsTarget(age,f.kg);}}catch(e){}
    let dn=null;try{dn=typeof arDensity==='function'?arDensity(s,t,true):null;}catch(e){}
    let chip=null;
    if(dn!=null&&dn>=trig+2)chip={tone:'r',text:dn.toFixed(1)+' kg/m²'};
    else if(dv!=null){const sev=typeof daysBehindSeverity==='function'?daysBehindSeverity(dv):'ok';chip={tone:sev==='bad'?'a':'g',text:Math.abs(dv)<0.5?'on target':dv>0?dv.toFixed(1)+' d ahead':(-dv).toFixed(1)+' d behind'};}
    let next='';try{const nx=mgrComingPickups(s)[0],out=typeof shedOutDate==='function'?shedOutDate(s):null;
      if(nx)next=`${pkWhen(nx.date)==='tonight'?'Pickup tonight':'Next pickup '+fmtShortNoYear(nx.date)} · ${Number(nx.birds).toLocaleString('en-US')} birds`;else if(out)next=`Out ${fmtShortNoYear(out)}`;}catch(e){}
    return {id:s.id,g:Math.ceil(s.id/2),age,kg,chip,next};
  });
}
// The text Claude reads about these cards, so it explains them instead of guessing
function mrContext(){
  const L=[];
  try{const c=mrChanges();L.push('SUDDEN CHANGES (yesterday vs the 6 days before, found by the app — explain why each matters, never add others):');
    c.list.forEach(x=>L.push(`- Shed ${x.id}: `+x.items.map(i=>`${i.label}: ${i.text}`).join('; ')));if(!c.list.length)L.push('- none');L.push(`- steady: ${c.steady.map(i=>'Shed '+i).join(', ')||'none'}`);}catch(e){}
  try{L.push('LITTER RISK (the manager judges the litter; say what could be wetting it, from these numbers):');
    mrLitter().forEach(x=>L.push(`- Shed ${x.id}: max RH 3 days ${x.rhMax!=null?x.rhMin+'–'+x.rhMax+'%':'n/a'}, lowest temp ${x.tMin!=null?x.tMin+'°':'n/a'}, density ${x.dn!=null?x.dn.toFixed(1)+' kg/m²':'n/a'}, water ${x.wp!=null?x.wp+'% of guide':'n/a'}, last hoed ${x.hd!=null?x.hd+' days ago':x.hasHoed?'n/a':'no record'}${x.look?' — flagged: '+x.why.join(', '):''}`));}catch(e){}
  return L.join('\n');
}

// ---------- the cards ----------
function mrIc(p,bg,fg){return `<span class="mr-ic" style="background:${bg};color:${fg}" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg></span>`;}
const MR_I={home:'<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',task:'<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  up:'<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',litter:'<path d="M3 20h18"/><path d="M5 20c1-4 3-6 7-6s6 2 7 6"/><path d="M9 10l1-6M15 10l-1-6"/>',
  shed:'<path d="M3 21V9l9-6 9 6v12"/><path d="M9 21v-6h6v6"/>',cloud:'<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"/>'};
function mrAiMap(list,key){const m={};(Array.isArray(list)?list:[]).forEach(x=>{if(x&&x[key]!=null){const k=key==='shed'?String(x.shed).replace(/\D/g,''):String(x[key]).trim().toLowerCase();if(k)m[k]=x;}});return m;}
// Key facts in the AI lines stand out (2026-12-13, the user: 'important character like temps must be highlighted or
// bolded … easy to see and check'): temperatures (35° and up in red), %, kg / L, days, times, days of the week and
// dates, shed numbers and FCR. Done here on the text, so no AI change and no credit.
const MR_HI=(()=>{const n='\\d[\\d,]*(?:\\.\\d+)?',r=`${n}(?:\\s?[–-]\\s?${n})?`,D='Mon(?:day)?|Tue(?:s|sday)?|Wed(?:nesday)?|Thu(?:rs|rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?',M='Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
  return new RegExp([`(${r}\\s?°C?)`,`(${r}\\s?%)`,`${r}\\s?(?:kg\\/m²|kg|mL|L|g)(?![\\w])`,`${r}\\s(?:days?|d|weeks?|hours?|h|birds|dead|culls?)\\b`,
    `\\b\\d{1,2}(?::\\d{2})?\\s?(?:AM|PM|am|pm)\\b`,`\\b(?:${D})(?:\\s\\d{1,2}(?:\\s(?:${M}))?)?\\b`,`\\b\\d{1,2}\\s(?:${M})\\b`,
    `\\bSheds?\\s\\d+(?:(?:,\\s|\\sand\\s|\\s?[–-]\\s?)\\d+)*`,`\\b(?:C?FCR(?:2\\.45)?)\\s\\d\\.\\d+`].join('|'),'g');})();
function mrHi(html){
  let inB=0;
  return String(html||'').split(/(<[^>]+>|&[#\w]+;)/).map(p=>{
    if(!p)return p;
    if(p[0]==='<'){if(/^<b\b/i.test(p))inB++;else if(/^<\/b>/i.test(p))inB=Math.max(0,inB-1);return p;}
    if(p[0]==='&'||inB)return p;
    return p.replace(MR_HI,(m,t)=>{const hot=t&&Math.max(...(t.match(/\d+(?:\.\d+)?/g)||[0]).map(Number))>=35;return `<b class="mr-hi${hot?' hot':''}">${m}</b>`;});
  }).join('');
}
// Water has its own tab (2026-12-13, the user: 'separate Water Graph Card in a new tab'); the Report tab keeps the six cards
let mrTab='overview';   // 2026-12-15: Overview first; 'report' is now the Yesterday tab
function mrIcSm(p){return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;}
function mrHtml(st,d,R){
  const wTab=mrTab==='water',oTab=mrTab==='overview';
  const M=st.main||{},esc=escapeHtml,inl=x=>mrHi(typeof rsInl==='function'?rsInl(x):esc(x)),busy=!!st.busy;
  const now=new Date(),by=st.by?` · written by ${esc(st.by)}`:'';
  let bd='';try{const pl=mgrPlaced();if(pl.length){const ages=pl.map(s=>ageInDays(s,mgrToday())).filter(a=>a>=0);bd=`Batch ${esc(String(predState.batchNumber||farmData.batchNumber||''))}${ages.length?` · day ${Math.min(...ages)}–${Math.max(...ages)}`:''}`;}}catch(e){}
  const meta=[bd,`numbers at ${fmtClock(st.at||Date.now())}`].filter(Boolean).join(' · ')+by;
  const ai=(txt,cls)=>txt?`<p class="mr-say${cls?' '+cls:''}">${inl(String(txt))}</p>`:busy?'<p class="mr-say mr-wait">Writing…</p>':'';
  const card=(o)=>`<section class="mr-cd${o.edge?' mr-'+o.edge:''}" id="mr-${o.id}"><div class="mr-hd">${o.ic}<b>${o.title}</b>${o.ct?`<span class="mr-ct">${o.ct}</span>`:''}</div>${o.body}</section>`;
  // 1 the farm now
  const kp=(d.kpi||[]).filter(k=>!/^Tasks/.test(k.k)).slice(0,4);
  const farmTxt=M.farm||M.overview||'';
  const c1=card({id:'farm',edge:'amber',ic:mrIc(MR_I.home,'#FFF3DC','#8A5300'),title:'The farm now',
    body:ai(farmTxt)+(!farmTxt&&!busy&&st.err?`<p class="mr-mut">${esc(st.err)}</p>`:'')+`<div class="mr-kp">${kp.map(k=>`<div><span>${esc(k.k.replace(' finish',''))}</span><b>${k.v}</b><em>${k.s}</em></div>`).join('')}</div>`});
  // 2 tasks
  const cw=d.cw,tAi=mrAiMap(M.tasks,'task');
  const tl=cw?[...(cw.overdue||[]).map(t=>({...t,od:true})),...(cw.today||[])]:[];
  const nDone=cw?(cw.today||[]).filter(t=>t.done).length:0;
  const c2=card({id:'tasks',ic:mrIc(MR_I.task,'#E8F0FB','#1F5FAD'),title:"Today's tasks",ct:cw?`${nDone} of ${(cw.today||[]).length} done${cw.overdue&&cw.overdue.length?` · ${cw.overdue.length} overdue`:' · none overdue'}`:'',
    body:cw?(tl.length?`<div class="mr-list">${tl.map(t=>{const tag=tAi[String(t.name).trim().toLowerCase()];
      return `<div class="mr-tk${t.done?' done':''}"><span class="mr-bx${t.done?' on':''}" aria-hidden="true">${t.done?'✓':''}</span><span class="mr-tn">${esc(t.name)}${t.od?' <span class="mr-p r">overdue</span>':''}${tag&&tag.tag?` <span class="mr-p a">${esc(tag.tag)}</span>`:''}</span><span class="mr-who">${esc((t.who||[]).join(', ')||'anyone')}</span></div>`;}).join('')}</div>`:'<p class="mr-mut">No tasks today.</p>')
      +`<button type="button" class="mr-link" data-mr-go="tasks" title="Open today in Tasks">Open in Tasks</button>`:'<p class="mr-mut">Tasks hasn\'t loaded yet.</p>'});
  // 3 sudden changes
  let ch={list:[],steady:[]};try{ch=mrChanges();}catch(e){}
  const cAi=mrAiMap(M.changes,'shed');
  const c3=card({id:'changes',edge:ch.list.length?'red':'',ic:mrIc(MR_I.up,'#FDE8E6','#A02A1E'),title:ch.list.length?'Sudden changes · go and look':'Sudden changes',ct:ch.list.length?`${ch.list.length} of ${ch.list.length+ch.steady.length} sheds`:'',
    body:(ch.list.length?`<div class="mr-list">${ch.list.map(x=>`<div class="mr-ch"><button type="button" class="mr-sh" data-mr-shed="${x.id}" title="Open Shed ${x.id}">Shed ${x.id}</button><span class="mr-cht">${x.items.map(i=>esc(i.text)).join(' · ')}${cAi[x.id]&&cAi[x.id].why?`<em>${inl(cAi[x.id].why)}</em>`:''}</span><span class="mr-chips">${x.items.map(i=>`<span class="mr-p ${i.tone}">${esc(i.label)}</span>`).join('')}</span></div>`).join('')}</div>`:`<p class="mr-mut">No sudden changes yesterday: water, deaths and temps within each shed's usual range.</p>`)
      +(ch.list.length&&ch.steady.length?`<p class="mr-mut">Steady: Sheds ${ch.steady.join(', ')}.</p>`:'')});
  // 4 litter
  let lt=[];try{lt=mrLitter();}catch(e){}
  const lAi=mrAiMap(M.litter,'shed'),look=lt.filter(x=>x.look),ok=lt.filter(x=>!x.look),anyHoed=lt.some(x=>x.hasHoed);
  const cell=(v,bad)=>`<td class="${bad?'mr-bad':''}">${v}</td>`;
  const lRow=x=>`<tr class="${x.look?'look':''}"><th scope="row"><button type="button" class="mr-sh sm" data-mr-shed="${x.id}" title="Open Shed ${x.id}">${x.id}</button>${x.look?' <span class="mr-p a">look</span>':''}</th>`
    +cell(x.rhMax!=null?(x.rhMin!==x.rhMax?x.rhMin+'–':'')+x.rhMax+'%':'—',x.why.includes('humid'))+cell(x.tMin!=null?x.tMin+'°':'—')+cell(x.dn!=null?x.dn.toFixed(1):'—',x.why.includes('crowded'))
    +cell(x.wp!=null?x.wp+'%':'—',x.why.includes('drinking a lot'))+cell(x.hd!=null?(x.hd===0?'today':x.hd+(x.hd===1?' day':' days')):'—',x.hd!=null&&x.hd>=7)+'</tr>';
  const lWhy=look.map(x=>lAi[x.id]&&lAi[x.id].why?`<p class="mr-say sm"><b>Shed ${x.id}:</b> ${inl(lAi[x.id].why)}</p>`:'').join('');
  const c4=card({id:'litter',ic:mrIc(MR_I.litter,'#F3EDE4','#7A5A2E'),title:'Litter · what could be wetting it',ct:'you judge the litter',
    body:lt.length?`<div class="mr-tw"><table class="mr-t"><thead><tr><th scope="col">Shed</th><th scope="col">Max RH 3 days</th><th scope="col">Min temp</th><th scope="col">kg/m²</th><th scope="col">Water vs guide</th><th scope="col">Last hoed</th></tr></thead><tbody>${look.map(lRow).join('')}${ok.map(lRow).join('')}</tbody></table></div>`
      +lWhy+(look.length?'':`<p class="mr-mut">Nothing pushing the litter wet in any shed.</p>`)+(anyHoed?'':`<p class="mr-note">Tick a hoeing job (with "hoe" in its name) done in Routine, and this shows the days since.</p>`):'<p class="mr-mut">No sheds with birds.</p>'});
  // 5 each shed
  const sAi=st.sheds&&st.sheds.sheds?st.sheds.sheds:{},mS=mrAiMap(M.sheds,'shed');
  const c5=card({id:'sheds',ic:mrIc(MR_I.shed,'var(--surface-soft)','var(--ink)'),title:'Each shed',ct:'tap a shed to open it',
    body:`<div class="mr-sg">${mrSheds().map(s=>{const note=(mS[s.id]&&mS[s.id].note)||sAi[String(s.id)]||s.next;
      return `<button type="button" class="mr-st" data-mr-shed="${s.id}" title="Open Shed ${s.id}"><span class="mr-stt"><b>Shed ${s.id}</b><em>day ${s.age}${s.kg!=null?' · '+s.kg.toFixed(2)+' kg':''}</em>${s.chip?`<span class="mr-p ${s.chip.tone}">${esc(s.chip.text)}</span>`:''}</span><span class="mr-stn">${inl(note||'')}</span></button>`;}).join('')}</div>`});
  // 6 weather
  const wx=d.wx||[];let rg=null;try{rg=typeof mgrRangeCall==='function'?mgrRangeCall():null;}catch(e){}
  const hot=wx.filter(w=>(w.alerts||[]).length);
  const c6=card({id:'wx',ic:mrIc(MR_I.cloud,'#E8F0FB','#1F5FAD'),title:'Weather',ct:hot.length?hot.map(w=>MR_WD[new Date(w.date+'T12:00:00').getDay()]).join(', ')+': '+[...new Set(hot.flatMap(w=>w.alerts))].join(', '):'next 7 days',
    body:(wx.length?`<div class="mr-wx">${wx.map(w=>{const al=(w.alerts||[]).length;return `<div class="${al?'hot':''}" title="${escapeAttr((w.label||'')+(al?' · '+w.alerts.join(', '):''))}"><span>${MR_WD[new Date(w.date+'T12:00:00').getDay()]}</span><b>${esc(String(w.maxT))}</b><span>${al?esc(w.alerts[0].replace(/^\W+\s*/,'')):esc(String(w.minT))}</span></div>`;}).join('')}</div>`:'<p class="mr-mut">No weather location set in Tasks.</p>')
      +(rg?`<p class="mr-say sm"><b>Pop doors:</b> ${esc(rg.text)}</p>`:'')+ai(M.weather,'sm')});
  // 3b water
  let wa=[];try{wa=mrWater();}catch(e){}
  const wCh=wa.filter(x=>x.tone),wWhy=wCh.map(x=>{const c=ch.list.find(z=>z.id===x.id&&z.items.some(i=>i.kind==='water'));return c&&cAi[x.id]&&cAi[x.id].why?`<p class="mr-say sm"><b>Shed ${x.id}:</b> ${inl(cAi[x.id].why)}</p>`:'';}).join('');
  const wTile=x=>{const y=x.pts[x.pts.length-1];return `<button type="button" class="mr-wt${x.tone?' chg '+x.tone:''}" data-mr-shed="${x.id}" title="Open Shed ${x.id}"><span class="mr-wth"><b>Shed ${x.id}</b><em>day ${x.age}</em>${x.tone?`<span class="mr-p ${x.tone}">${x.pct>0?'+':'−'}${Math.abs(x.pct)}% vs usual</span>`:'<span class="mr-p n">steady</span>'}</span>${mrWaterSvg(x)}<span class="mr-wtf"><span><b>${y.ml!=null?y.ml+' mL':'—'}</b> a bird ${mrWd(y.k)}</span><span>${y.L!=null?Math.round(y.L).toLocaleString('en-US')+' L':''}</span></span></button>`;};
  const wKey=`<div class="mr-wkey"><span><i class="ln"></i>mL a bird a day (SKOV)</span><span><i class="gd"></i>Guide</span><span><i class="bd"></i>Usual range (±15% of the 6 days before)</span><span><i class="dt"></i>Yesterday outside it</span></div>`;
  const c3w=card({id:'water',edge:wCh.some(x=>x.tone==='r')?'red':'',ic:mrIc('<path d="M12 2.7s-6 6.6-6 11.3a6 6 0 0 0 12 0c0-4.7-6-11.3-6-11.3z"/>','#E3F0F7','#1F6E99'),title:'Water',ct:`7 days${wa.length?` · ${wCh.length?wCh.length+' shed'+(wCh.length===1?'':'s')+' changed':'all steady'}`:''}`,
    body:wa.length?wKey+`<div class="mr-wgrid">${wa.map(wTile).join('')}</div>`+wWhy:'<p class="mr-mut">No SKOV water for the last 7 days yet.</p>'});
  const face=(typeof plumoOn!=='function'||plumoOn())&&typeof rsFace==='function'?`<div class="mr-face" aria-hidden="true">${rsFace(busy?'writing':R&&R.mood||'calm')}</div>`:'';
  const chips=[['farm','Farm'],['tasks','Tasks'],['changes','Changes'],['litter','Litter'],['sheds','Sheds'],['wx','Weather']];
  return `<div class="mr-h">${face}<div class="mr-ht"><small>${typeof plumoOn!=='function'||plumoOn()?'Plumo · ':''}Morning report</small><h2 id="rsTitle">${esc(now.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}))}</h2><span class="mr-meta">${meta}</span></div>
      <button type="button" class="mr-hb" data-rs-redo title="Refresh with the latest farm data (the AI lines stay today's)"${busy?' disabled':''} aria-label="Refresh">↻</button><button type="button" class="mr-hb" data-rs-close title="Close" aria-label="Close">✕</button></div>
    <div class="mr-tabs" role="tablist" aria-label="Morning report views"><button type="button" role="tab" aria-selected="${oTab}" class="${oTab?'on':''}" data-mr-tab="overview" title="The whole farm right now: today and this week, every shed, feed, crew, weather">Overview</button><button type="button" role="tab" aria-selected="${!wTab&&!oTab}" class="${!wTab&&!oTab?'on':''}" data-mr-tab="report" title="Yesterday's 24-hour readings: sudden changes, litter, each shed, tasks">Yesterday</button><button type="button" role="tab" aria-selected="${wTab}" class="${wTab?'on':''}" data-mr-tab="water" title="Water per bird for each shed, last 7 days, against the guide">${mrIcSm('<path d="M12 2.7s-6 6.6-6 11.3a6 6 0 0 0 12 0c0-4.7-6-11.3-6-11.3z"/>')}Water${wCh.length?`<i class="${wCh.some(x=>x.tone==='r')?'r':'a'}" aria-label="${wCh.length} changed"></i>`:''}</button></div>
    ${wTab||oTab?'':`<nav class="mr-nav" aria-label="Cards">${chips.map(([k,l])=>`<button type="button" data-mr-jump="${k}" title="Go to ${l}">${l}${k==='changes'&&ch.list.length?'<i></i>':''}</button>`).join('')}</nav>`}
    <div class="rs-scroll mr-scroll" id="rsScroll">${oTab?mrOverviewHtml(st,d,M,ai,c6):wTab?`<div class="mr-grid mr-wtab"><div class="mr-full">${c3w}</div></div>`:`<div class="mr-grid"><div class="mr-col">${c1}${c2}${c4}</div><div class="mr-col">${c3}${c5}${c6}</div></div>`}
      <p class="mr-foot">Numbers from ProdWise${d.cw?' and Tasks':''}${st.by?` · lines by ${esc(st.by)}`:''} · AI can be wrong — check before acting</p></div>`;
}
// ── Overview tab (2026-12-15, approved board MorningOverview; the user: 'the morning report only put yesterdays reading
// … feels like useless as I know it already … a new tab as main tab … overview of all whats happening in the farm').
// The farm right now: Plumo's lines, then now-tiles (birds, today so far from SKOV, sheds now, water last hour, feed
// cover), today and this week, feed, every shed (live SKOV), crew and jobs, weather. All numbers are ProdWise's.
function mrOverviewHtml(st,d,M,ai,wxCard){
  const esc=escapeHtml,t=mgrToday(),tk=iso(t),sk=typeof skov!=='undefined'&&skov.now&&skov.now.sheds&&skov.now.day===tk?skov.now:null;
  const act=mrActive(),N=v=>Number(v).toLocaleString('en-US');
  const pill=(c,x,tip)=>`<span class="mo-pill ${c}"${tip?` title="${escapeAttr(tip)}"`:''}>${esc(x)}</span>`;
  const tile=(k,v,sub,tip)=>`<div class="mo-t"${tip?` title="${escapeAttr(tip)}"`:''}><span class="mo-k">${k}</span><b>${v}</b><em>${sub}</em></div>`;
  // birds
  let live=0,placed=0;act.forEach(s=>{live+=mrLive(s,tk);placed+=Number(s.initialPopulation)||0;});
  // today so far (SKOV since midnight) against yesterday's whole day
  let tdD=null,ydD=null;if(sk){tdD=0;act.forEach(s=>{const x=sk.sheds[String(s.id)];if(x)tdD+=(Number(x.deadToday)||0)+(Number(x.culledToday)||0);});
    ydD=0;let anyY=false;act.forEach(s=>{const v=mrSk(s.id,iso(addDays(t,-1)));const n=mrN(v.mortality);if(n!=null){anyY=true;ydD+=n+(mrN(v.culled)||0);}});if(!anyY)ydD=null;}
  // each shed right now: what needs a look
  const rows=mrSheds().map(r=>{const s=act.find(x=>x.id===r.id),x=sk&&sk.sheds[String(r.id)]||null,live1=s?mrLive(s,tk):0;
    const rh=x?(x.hMaxT!=null?x.hMaxT:x.hMax):null,tAvg=x&&x.tAvg!=null?x.tAvg:null,dc=x?(Number(x.deadToday)||0)+(Number(x.culledToday)||0):null;
    let wp=null;if(x&&x.water24!=null&&typeof skovGuideMl==='function'){const g=live1*skovGuideMl(r.age)/1000;if(g>0)wp=Math.round(x.water24/g*100);}
    const flags=[];if(rh!=null&&rh>=85)flags.push({t:`humid ${Math.round(rh)}%`,c:'warn'});if(wp!=null&&(wp<85||wp>115))flags.push({t:`water ${wp}%`,c:wp<70||wp>130?'bad':'warn'});
    if(r.chip&&r.chip.tone==='r')flags.push({t:r.chip.text,c:'bad'});
    return {...r,live:live1,rh,tAvg,dc,wp,flags};});
  const look=rows.filter(r=>r.flags.length);
  // water last hour, all sheds, against the same hour yesterday
  let wh=null;if(typeof skov!=='undefined'&&skov.whr&&typeof skovHourRows==='function'){let now=0,y=0,n=0,k='';act.forEach(s=>{const rr=skovHourRows(s),l=[...rr].reverse().find(q=>q.v!=null);if(l){now+=l.v;if(l.y!=null)y+=l.y;n++;k=l.h;}});if(n)wh={now,y,h:k};}
  // feed cover (first pair to run out)
  const infos=[1,2,3,4].map(g=>{try{return dashPairInfo(g,t);}catch(e){return null;}}).filter(p=>p&&p.open.length);
  const first=infos.filter(p=>p.runsOut).sort((a,b)=>a.runsOut-b.runsOut)[0]||null,cover=first?mgrDays(t,first.runsOut):null;
  const tiles=[
    tile('Birds on hand',N(live),placed?`${Math.round(live/placed*100)}% of ${N(placed)} placed`:'','Birds in the sheds at the start of today'),
    tdD!=null?tile('Today so far',`${N(tdD)} <small>dead + culls</small>`,`SKOV since midnight${ydD!=null?` · yesterday ${N(ydD)}`:''}`,`Dead + culled since midnight in every shed, read ${sk&&sk.at?fmtClock(sk.at):''}`)
      :tile('Today so far','—','connect SKOV to see it'),
    tile('Sheds now',`${rows.length-look.length} <small>fine</small>`,look.length?look.slice(0,2).map(r=>pill(r.flags.some(f=>f.c==='bad')?'bad':'warn',`Shed ${r.id} ${r.flags[0].t}`)).join(' ')+(look.length>2?` +${look.length-2}`:''):pill('ok','all fine'),'Humidity 85%+ today, water outside 85–115% of the guide, or too crowded'),
    wh?tile('Water last hour',`${N(wh.now)} L`,`all sheds · ${wh.y?(wh.now<0.65*wh.y?pill('bad','low'):pill('ok','normal'))+' yesterday '+N(wh.y)+' L':''}`,'Water meter 1, the last full hour, every shed')
      :tile('Water 24 h',sk?N(Math.round(act.reduce((a,s)=>{const x=sk.sheds[String(s.id)];return a+(x&&x.water24?x.water24:0);},0)))+' L':'—','all sheds, last 24 hours'),
    tile('Feed cover',first?`${cover} day${cover===1?'':'s'}`:infos.length?'To clean-out':'—',first?`${esc(pairLabel(first.g))} first · ${esc(fmtShortNoYear(first.runsOut))} ${cover<=3?pill('bad','order now'):cover<=7?pill('warn','order'):''}`:'booked loads cover every pair')];
  // today and this week: the week list + heat, feed off and silos running out
  const wx=d.wx||[],byDay={};
  (d.week||[]).forEach(w=>{byDay[iso(w.date)]=(w.ev||[]).map(e=>({c:e.k==='p'?'pick':e.k==='f'?'feed':e.k==='c'?'co':'', t:e.t}));});
  const add=(k,ev)=>{(byDay[k]=byDay[k]||[]).push(ev);};
  wx.forEach(w=>{if((w.alerts||[]).length)add(w.date,{c:'hot',t:`${w.maxT} ${String(w.alerts[0]).replace(/^\W+\s*/,'')}`});});
  act.forEach(s=>{if(s.cleanoutDate){const k=iso(addDays(dateOnly(s.cleanoutDate),-1));add(k,{c:'off',t:`Feed off ${feedOffLabel()} S${s.id}`});}});
  infos.forEach(p=>{if(p.runsOut)add(iso(p.runsOut),{c:'bad',t:`${pairLabel(p.g)} silos run out`});});
  const cw=d.cw;if(cw&&(cw.today||[]).length){const open=(cw.today||[]).filter(x=>!x.done);if(open.length)(byDay[tk]=byDay[tk]||[]).unshift(...open.slice(0,4).map(x=>({c:'task',t:x.name})),...(open.length>4?[{c:'task',t:`+${open.length-4} more`}]:[]));}
  const keys=Object.keys(byDay).filter(k=>k>=tk&&k<=iso(addDays(t,7))&&byDay[k].length).sort();
  const dayName=k=>k===tk?'Today':k===iso(addDays(t,1))?'Tomorrow':(()=>{const x=parseExcelDate(k);return x?MR_WD[x.getDay()]+' '+x.getDate():k;})();
  const week=keys.length?keys.map(k=>`<div class="mo-day"><span>${esc(dayName(k))}</span><div class="mo-evs">${byDay[k].filter(e=>!/^\d+ tasks?$/.test(e.t)||k!==tk).map(e=>`<span class="mo-e ${e.c}">${esc(e.t)}</span>`).join('')}</div></div>`).join(''):'<p class="mr-mut">Nothing booked this week.</p>';
  // feed
  const fo=typeof farmFeedToOrder==='function'?farmFeedToOrder():null,inS=infos.reduce((a,p)=>a+Math.max(0,Number(p.stock)||0),0);
  const nl=(farmLoads||[]).filter(l=>l.date&&dateOnly(l.date)>=t).sort((a,b)=>dateOnly(a.date)-dateOnly(b.date))[0]||null;
  const runs=infos.slice().sort((a,b)=>(a.runsOut?a.runsOut.getTime():9e15)-(b.runsOut?b.runsOut.getTime():9e15)).map(p=>{const dd=p.runsOut?mgrDays(t,p.runsOut):null,c=dd==null?(p.stock==null?'':'ok'):dd<=3?'bad':dd<=7?'warn':'ok',pct=p.stock!=null&&p.cap>0?Math.max(2,Math.min(100,p.stock/p.cap*100)):0;
    return `<div class="mo-run"><span><i style="background:var(--pair${p.g})"></i>${esc(pairLabel(p.g))}</span><div class="mo-bar"><b class="${c}" style="width:${pct.toFixed(0)}%"></b></div><em class="${c}">${p.stock==null?'no reading':p.runsOut?esc(fmtShortNoYear(p.runsOut)):'lasts'}</em></div>`;}).join('');
  const feed=`<div class="mo-ft"><div class="r"><span class="mo-k">To order</span><b>${fo?mgrT(fo.expected):'—'}</b></div><div class="b"><span class="mo-k">In silos</span><b>${infos.some(p=>p.stock!=null)?mgrT(inS):'—'}</b></div><div class="a"><span class="mo-k">Next load</span><b>${nl?esc(fmtShortNoYear(dateOnly(nl.date))):'none'}</b></div></div>${runs?`<span class="mo-k">Silos run out</span><div class="mo-runs">${runs}</div>`:''}`;
  // every shed right now
  const head=`<tr><th>Shed</th><th>Day</th><th>Birds</th><th>Weight</th><th title="SKOV's average house temperature today">Temp today</th><th title="Highest humidity today">Humidity</th><th title="Water meter 1, last 24 hours, against the guide">Water</th><th title="Dead + culled since midnight (SKOV)">Today</th><th>Next</th></tr>`;
  const shedRows=rows.map(r=>`<tr class="${r.flags.length?'look':''}"><td><button type="button" class="mo-sn" style="--pc:var(--pair${r.g})" data-mr-shed="${r.id}" title="Open Shed ${r.id}">${r.id}</button>${r.flags.length?`<span class="mo-dot ${r.flags.some(f=>f.c==='bad')?'bad':'warn'}"></span>`:'<span class="mo-dot ok"></span>'}</td><td>${r.age}</td><td>${N(r.live)}</td><td>${r.kg!=null?r.kg.toFixed(2):'—'}${r.chip&&r.chip.tone!=='r'?` <small>${esc(r.chip.text)}</small>`:''}</td><td>${r.tAvg!=null?r.tAvg.toFixed(1)+'°':'—'}</td><td class="${r.rh!=null&&r.rh>=85?'warn':''}">${r.rh!=null?Math.round(r.rh)+'%':'—'}</td><td class="${r.wp!=null&&(r.wp<85||r.wp>115)?'warn':''}">${r.wp!=null?r.wp+'%':'—'}</td><td>${r.dc!=null?r.dc:'—'}</td><td class="mo-next">${esc(r.next||'')}</td></tr>`).join('');
  // crew and jobs
  const crew=(d.crew||[]).filter(c=>c.list&&c.list.length);
  const crewHtml=crew.length?`<div class="mo-crew">${crew.map(c=>`<div><b>${esc(c.who||'Not assigned')}</b><span>${c.list.map(x=>`${x.done?'<s>':''}${esc(x.name)}${x.done?'</s>':''}${x.od?' '+pill('bad','overdue'):''}`).join(' · ')}</span></div>`).join('')}</div>`:'<p class="mr-mut">No jobs for today.</p>';
  const cd=(id,ic,title,sub,body,link)=>`<section class="mr-cd mo-cd" id="mo-${id}"><div class="mr-hd">${ic}<b>${title}</b>${sub?`<span class="mr-ct">${sub}</span>`:''}${link||''}</div>${body}</section>`;
  return `<div class="mo">
    ${ai(M.farm||M.overview||'','mo-say')}
    <span class="mo-k mo-now">Right now · ${esc(fmtClock(Date.now()))}${sk&&sk.at?` · SKOV read ${esc(fmtClock(sk.at))}`:''}</span>
    <div class="mo-tiles">${tiles.join('')}</div>
    <div class="mo-g2">${cd('week',mrIc(MR_I.task,'#F1E8FA','#6A3F8C'),'Today and this week','pickups, feed, jobs, weather',`<div class="mo-week">${week}</div>`)}
      ${cd('feed',mrIc('<path d="M4 20h16M6 20V9l6-5 6 5v11"/><path d="M10 20v-6h4v6"/>','#DFF4EF','#0B6E5D'),'Feed','to clean-out',feed,'<button type="button" class="mr-link mo-lk" data-mo-go="feed" title="Open Feed Balance">Feed Balance</button>')}</div>
    ${cd('sheds',mrIc(MR_I.shed,'#E4EEFA','#2E5E99'),'Every shed right now',sk?'live from SKOV':'SKOV not read today',`<div class="mr-tw"><table class="mo-tab"><thead>${head}</thead><tbody>${shedRows}</tbody></table></div>`)}
    <div class="mo-g2">${cd('crew',mrIc(MR_I.task,'#FFF1D6','#9A6200'),'Crew and jobs','today',crewHtml,'<button type="button" class="mr-link mo-lk" data-mr-go="tasks" title="Open today in Tasks">Tasks</button>')}${wxCard}</div>
  </div>`;
}
document.addEventListener('click',e=>{const g=e.target.closest&&e.target.closest('[data-mo-go="feed"]');if(!g)return;if(typeof rsClose==='function')rsClose();try{const b=document.getElementById('toolsCompareBtn');if(b)b.click();else if(typeof openCompareModal==='function')openCompareModal([1,2,3,4]);}catch(er){}});
(function(){const st=document.createElement('style');st.id='moCss';st.textContent=`
.mo{display:flex;flex-direction:column;gap:16px;padding:16px 20px}
.mo-say{font-size:16px!important;line-height:1.55}
.mo-k{font:700 11px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.mo-tiles{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
.mo-t{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;min-width:0}
.mo-t b{font:700 22px Inter,sans-serif;font-variant-numeric:tabular-nums;color:var(--ink)}.mo-t b small{font-size:13px;font-weight:500;color:var(--muted)}
.mo-t em{font-style:normal;font-size:12px;color:var(--muted);line-height:1.6}
.mo-pill{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:10px;font:700 11px Inter,sans-serif;white-space:nowrap}
.mo-pill.ok{background:rgba(15,138,117,.14);color:#0B6E5D}.mo-pill.warn{background:rgba(240,162,26,.18);color:#7A4E00}.mo-pill.bad{background:rgba(229,72,59,.14);color:#B3261E}
.mo-g2{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:16px;align-items:start}
.mo-lk{margin-left:8px;min-height:32px}
.mo-week{display:flex;flex-direction:column}
.mo-day{display:grid;grid-template-columns:84px minmax(0,1fr);gap:10px;padding:8px 0;border-top:1px solid var(--line)}.mo-day:first-child{border-top:0}
.mo-day>span{font:700 12px Inter,sans-serif;color:var(--ink);padding-top:4px}
.mo-evs{display:flex;flex-wrap:wrap;gap:6px}
.mo-e{display:inline-flex;align-items:center;min-height:26px;padding:2px 10px;border-radius:13px;font-size:12px;border:1px solid var(--line);background:var(--surface-soft);color:var(--ink)}
.mo-e.pick{background:color-mix(in srgb,#F0A21A 12%,var(--surface));border-color:color-mix(in srgb,#F0A21A 32%,var(--surface))}
.mo-e.feed{background:color-mix(in srgb,#0F8A75 10%,var(--surface));border-color:color-mix(in srgb,#0F8A75 26%,var(--surface))}
.mo-e.co,.mo-e.off{background:color-mix(in srgb,#7A4E9E 10%,var(--surface));border-color:color-mix(in srgb,#7A4E9E 28%,var(--surface))}
.mo-e.hot,.mo-e.bad{background:color-mix(in srgb,#E5483B 9%,var(--surface));border-color:color-mix(in srgb,#E5483B 26%,var(--surface))}
.mo-ft{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.mo-ft>div{border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;border:1px solid transparent}.mo-ft b{font:700 18px Inter,sans-serif;color:var(--ink)}
.mo-ft .r{background:color-mix(in srgb,#E5483B 9%,var(--surface));border-color:color-mix(in srgb,#E5483B 22%,var(--surface))}
.mo-ft .b{background:color-mix(in srgb,#5B9BD9 10%,var(--surface));border-color:color-mix(in srgb,#5B9BD9 24%,var(--surface))}
.mo-ft .a{background:color-mix(in srgb,#F0A21A 11%,var(--surface));border-color:color-mix(in srgb,#F0A21A 28%,var(--surface))}
.mo-runs{display:flex;flex-direction:column;gap:6px}
.mo-run{display:grid;grid-template-columns:90px minmax(0,1fr) 84px;gap:10px;align-items:center;font-size:12px}
.mo-run span{display:flex;align-items:center;gap:6px;color:var(--ink)}.mo-run i{width:10px;height:10px;border-radius:3px}
.mo-run em{font-style:normal;font-weight:700;text-align:right;color:var(--muted)}.mo-run em.ok{color:#0B6E5D}.mo-run em.warn{color:#9A6200}.mo-run em.bad{color:#B3261E}
.mo-bar{height:6px;border-radius:3px;background:var(--surface-soft);overflow:hidden}.mo-bar b{display:block;height:100%;border-radius:3px;background:#0F8A75}.mo-bar b.warn{background:#F0A21A}.mo-bar b.bad{background:#D0453A}
.mo-tab{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums}
.mo-tab th{font:700 10.5px Inter,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);text-align:right;padding:0 0 6px 8px;white-space:nowrap}
.mo-tab th:first-child,.mo-tab td:first-child{text-align:left;padding-left:0}
.mo-tab td{padding:6px 0 6px 8px;border-top:1px solid var(--line);text-align:right;white-space:nowrap;color:var(--ink)}
.mo-tab td small{color:var(--muted)}.mo-tab td.warn{color:#9A6200;font-weight:700}.mo-tab td.mo-next{color:var(--muted);font-size:12px}
.mo-tab tr.look td{background:color-mix(in srgb,#F0A21A 6%,var(--surface))}
.mo-sn{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:28px;border-radius:8px;border:0;background:color-mix(in srgb,var(--pc) 20%,var(--surface));color:var(--ink);font:700 12px Inter,sans-serif;cursor:pointer;margin-right:6px}
.mo-dot{display:inline-block;width:8px;height:8px;border-radius:4px;vertical-align:1px}.mo-dot.ok{background:#0F8A75}.mo-dot.warn{background:#F0A21A}.mo-dot.bad{background:#D0453A}
.mo-crew{display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:1.5}.mo-crew b{display:block;color:var(--ink)}.mo-crew span{color:var(--ink)}.mo-crew s{color:var(--muted)}
body.theme-dark .mo-pill.ok{color:#7FE0C9}body.theme-dark .mo-pill.warn{color:#FFD58A}body.theme-dark .mo-pill.bad{color:#FFB4AA}
@media (max-width:900px){.mo-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.mo-t:last-child{grid-column:1/-1}.mo-g2{grid-template-columns:1fr}.mo{padding:12px}}
`;document.head.appendChild(st);})();
// The new cards replace the old report body; the rest of the report (open, refresh, AI request) stays in ask.js
if(typeof rsHtml==='function'){rsHtml=function(st,d,R){return mrHtml(st,d,R);};}
document.addEventListener('click',e=>{
  const m=e.target.closest&&e.target.closest('#rsModal');if(!m)return;
  const tb=e.target.closest('[data-mr-tab]');if(tb){mrTab=['water','overview'].includes(tb.dataset.mrTab)?tb.dataset.mrTab:'report';const inner=document.getElementById('rsInner');if(inner&&typeof rsCur!=='undefined'&&rsCur)inner.innerHTML=mrHtml(rsCur.st,rsCur.d,rsCur.R);const sc=document.getElementById('rsScroll');if(sc)sc.scrollTop=0;const nb=document.querySelector('#rsModal [data-mr-tab="'+mrTab+'"]');if(nb)nb.focus();return;}
  const j=e.target.closest('[data-mr-jump]');if(j){const el=document.getElementById('mr-'+j.dataset.mrJump);if(el)el.scrollIntoView({behavior:'smooth',block:'start'});return;}
  const s=e.target.closest('[data-mr-shed]');if(s){const id=Number(s.dataset.mrShed);if(typeof rsClose==='function')rsClose();if(typeof gotoPair==='function')gotoPair(Math.ceil(id/2),'overview',id);return;}
  const g=e.target.closest('[data-mr-go="tasks"]');if(g){if(typeof rsClose==='function')rsClose();try{openTasksSection();const go=()=>{try{cwFrame.contentWindow.__cwOpen('today');}catch(er){}};setTimeout(go,300);}catch(er){}}
});
// "Hoed today" on the daily shed card: saved straight away in the farm file (not part of the card, so PMTS/iLeader marks stay)
document.addEventListener('change',e=>{
  const c=e.target.closest&&e.target.closest('[data-sc-hoed]');if(!c||!farmData)return;
  const [shed,day]=c.dataset.scHoed.split('|');farmData.hoed=farmData.hoed&&typeof farmData.hoed==='object'?farmData.hoed:{};
  const l=new Set(farmData.hoed[shed]||[]);c.checked?l.add(day):l.delete(day);farmData.hoed[shed]=[...l].sort().slice(-60);
  try{saveState();schedulePush();}catch(er){}
  if(typeof pwActivity==='function')pwActivity('shedcard',`Shed ${shed} ${c.checked?'hoed':'not hoed'} ${day}`);
  if(typeof showToast==='function')showToast(c.checked?`Shed ${shed}: hoed ${day===iso(mgrToday())?'today':day} ✓`:`Shed ${shed}: hoeing removed`);
});
(function(){const st=document.createElement('style');st.id='mrCss';st.textContent=`
.rs:has(.mr-h){width:min(1120px,100%)}
.mr-h{flex:none;display:flex;align-items:center;gap:12px;padding:16px 20px;background:linear-gradient(120deg,#16233A,#22365A);color:#fff}
.mr-face{width:44px;height:44px;flex:none}.mr-face .rossR,.mr-face svg{width:100%;height:100%;display:block}
.mr-ht{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}.mr-ht small{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.75}
.mr-ht h2{margin:0;font:700 20px Sora,Inter,sans-serif;color:#fff}.mr-meta{font-size:12px;opacity:.8}
.mr-hb{flex:none;width:44px;height:44px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font-size:18px;cursor:pointer;transition:background .15s}.mr-hb:hover{background:rgba(255,255,255,.18)}.mr-hb:disabled{opacity:.4}
.mr-nav{flex:none;display:flex;gap:8px;padding:8px 20px;overflow-x:auto;border-bottom:1px solid var(--line);background:var(--surface)}
.mr-nav button{flex:none;display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border-radius:18px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font-weight:700;font-size:13px;cursor:pointer}
.mr-nav button i{width:8px;height:8px;border-radius:4px;background:#C8443A}
.mr-scroll{background:var(--bg)}
.mr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding:16px 20px}.mr-col{display:flex;flex-direction:column;gap:16px;min-width:0}
.mr-cd{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:12px;scroll-margin-top:8px;min-width:0}
.mr-cd.mr-amber{box-shadow:inset 4px 0 0 #F0A21A}.mr-cd.mr-red{box-shadow:inset 4px 0 0 #C8443A}
.mr-hd{display:flex;align-items:center;gap:8px}.mr-hd b{font:700 16px Sora,Inter,sans-serif;color:var(--ink)}.mr-ct{margin-left:auto;font-size:12px;color:var(--muted);text-align:right}
.mr-ic{width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;flex:none}
.mr-say{margin:0;font-size:14px;line-height:1.55;color:var(--ink)}.mr-say.sm{font-size:13px}.mr-wait{color:var(--muted)}
.mr-mut{margin:0;font-size:13px;color:var(--muted)}
.mr-note{margin:0;font-size:12px;line-height:1.5;color:#5E3A00;background:#FFF3DC;border-radius:8px;padding:8px 12px}
.mr-kp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.mr-kp div{background:var(--surface-soft);border-radius:12px;padding:8px 12px;display:flex;flex-direction:column;gap:2px;min-width:0}
.mr-kp span{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}.mr-kp b{font-size:18px;font-variant-numeric:tabular-nums;color:var(--ink)}.mr-kp em{font-style:normal;font-size:12px;color:var(--muted)}
.mr-list{display:flex;flex-direction:column}
.mr-tk{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:8px;align-items:center;min-height:44px;border-top:1px solid var(--line);font-size:14px;color:var(--ink)}.mr-tk:first-child{border-top:0}
.mr-tk.done .mr-tn{color:var(--muted);text-decoration:line-through}
.mr-bx{width:20px;height:20px;border-radius:6px;border:2px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:12px}.mr-bx.on{background:#13806D;border-color:#13806D;color:#fff}
.mr-who{font-size:12px;color:var(--muted);text-align:right}
.mr-link{align-self:flex-start;min-height:36px;padding:0 12px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font-weight:700;font-size:13px;cursor:pointer}
.mr-p{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:11px;font-weight:700;font-size:12px;white-space:nowrap;vertical-align:middle}
.mr-p.r{background:#FDE8E6;color:#A02A1E}.mr-p.a{background:#FFF0D1;color:#7A4B00}.mr-p.g{background:#DFF4EF;color:#0B6E5D}
.mr-ch{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:14px;color:var(--ink)}.mr-ch:first-child{border-top:0}
.mr-cht em{display:block;font-style:normal;font-size:13px;color:var(--muted);margin-top:2px}.mr-chips{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
.mr-sh{min-height:32px;padding:0 10px;border-radius:8px;border:0;background:var(--surface-soft);color:var(--ink);font-weight:700;font-size:13px;cursor:pointer}.mr-sh.sm{min-height:28px;padding:0 8px}
.mr-tw{overflow-x:auto}.mr-t{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;color:var(--ink)}
.mr-t th,.mr-t td{padding:6px 4px;text-align:right;border-top:1px solid var(--line);white-space:nowrap}.mr-t thead th{border-top:0;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.mr-t th:first-child{text-align:left}.mr-t tr.look{background:rgba(240,162,26,.08)}.mr-t .mr-bad{font-weight:700;color:#A0560B}
.mr-sg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.mr-st{display:flex;flex-direction:column;gap:4px;text-align:left;padding:8px 12px;border-radius:12px;border:1px solid var(--line);background:var(--surface-soft);color:var(--ink);cursor:pointer;min-height:44px;font:inherit;transition:border-color .15s}.mr-st:hover{border-color:#F0A21A}
.mr-stt{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.mr-stt b{font-size:13px}.mr-stt em{font-style:normal;font-size:12px;color:var(--muted)}.mr-stt .mr-p{margin-left:auto}.mr-stn{font-size:13px;line-height:1.4}
.mr-wx{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}.mr-wx div{border-radius:12px;padding:8px 2px;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11px;background:var(--surface-soft);color:var(--ink);min-width:0;overflow:hidden}
.mr-wx b{font-size:14px}.mr-wx .hot{background:#FDE8E6;color:#A02A1E}
.mr-full{grid-column:1/-1;min-width:0}
.mr-hi{font-weight:700;color:var(--ink)}.mr-hi.hot{color:#A02A1E;background:#FDE8E6;border-radius:4px;padding:0 3px}
.mr-tabs{flex:none;display:flex;gap:4px;padding:8px 20px 0;background:var(--surface);border-bottom:1px solid var(--line)}
.mr-tabs button{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border:0;border-bottom:3px solid transparent;background:none;color:var(--muted);font:700 14px Inter,sans-serif;cursor:pointer;transition:color .15s,border-color .15s}
.mr-tabs button:hover{color:var(--ink)}.mr-tabs button.on{color:var(--ink);border-bottom-color:#F0A21A}
.mr-tabs button i{width:8px;height:8px;border-radius:4px;background:#C77700}.mr-tabs button i.r{background:#C8443A}
.mr-wkey{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:12px;color:var(--muted)}.mr-wkey span{display:inline-flex;align-items:center;gap:6px}
.mr-wkey i{display:inline-block;width:20px;height:0;border-top:2px solid var(--ink)}.mr-wkey i.gd{border-top:2px dashed #13806D}.mr-wkey i.bd{width:16px;height:10px;border:0;border-radius:3px;background:color-mix(in srgb,var(--ink) 9%,transparent)}.mr-wkey i.dt{width:10px;height:10px;border:0;border-radius:5px;background:#C77700}
.mr-wgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.mr-wt{display:flex;flex-direction:column;gap:8px;text-align:left;padding:12px 16px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer;font:inherit;font-size:14px;min-width:0;transition:border-color .15s}.mr-wt:hover{border-color:#F0A21A}
.mr-wt.chg.a{border-color:#F3D9A6}.mr-wt.chg.r{border-color:#F2B8B0}
.mr-wth{display:flex;align-items:center;gap:8px}.mr-wth b{font-size:15px}.mr-wth em{font-style:normal;font-size:12px;color:var(--muted)}.mr-wth .mr-p{margin-left:auto}
.mr-p.n{background:var(--surface-soft);color:var(--muted)}
.mr-wsvg{display:block;width:100%;height:auto;overflow:visible}
.mr-wb{fill:var(--ink);fill-opacity:.06}.mr-wg2{fill:none;stroke:#13806D;stroke-width:1.5;stroke-dasharray:4 3}.mr-wln{fill:none;stroke:var(--ink);stroke-width:2;stroke-linejoin:round}
.mr-wd{fill:var(--ink)}.mr-wl{stroke:var(--surface);stroke-width:2;fill:var(--ink)}.mr-wl.a{fill:#C77700}.mr-wl.r{fill:#C8443A}
.mr-wx2{font:500 11px Inter,sans-serif;fill:var(--muted)}
.mr-wtf{display:flex;gap:8px;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}.mr-wtf b{color:var(--ink)}.mr-wtf span:last-child{margin-left:auto}
.mr-foot{margin:0;padding:0 20px 20px;font-size:12px;color:var(--muted)}
@media (max-width:760px){.mr-grid{grid-template-columns:1fr;padding:12px}.mr-tabs{padding:4px 12px 0}.mr-wgrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.mr-wt{padding:8px 12px}.mr-wt.chg{grid-column:1/-1}.mr-wt:not(.chg) .mr-wth em{display:none}.mr-h{padding:12px 16px;padding-top:max(12px,env(safe-area-inset-top))}.mr-nav{padding:8px 12px}.mr-kp{grid-template-columns:repeat(2,minmax(0,1fr))}.mr-sg{grid-template-columns:1fr}.mr-face{display:none}}
`;document.head.appendChild(st);})();
