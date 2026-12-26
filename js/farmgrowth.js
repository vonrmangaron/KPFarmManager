// ── Home: Farm growth vs Ross 308 (2026-12-26, the user: 'whole farm average age and average weight graph and with
// comparison with standard growth ross 308' → 'yes') ── Mock-up: https://claude.ai/artifact/7cL6Ev7yz76BKK2we2aXUi
// Everything is by bird age: each shed's curve (gcModel, as on the shed cards) at the same age, averaged by birds placed.
// The graph before it averaged all sheds on one calendar day and put them at the oldest shed's age, so the farm looked
// far under the standard. Today = the birds in the sheds now, their average age and weight. Only shows; saves nothing.
function hfModel(){
  const T=dateOnly(new Date()),ms=(farmData.sheds||[]).filter(s=>s.placementDate&&dateOnly(s.placementDate)<=T).map(s=>({s,m:gcModel(s),w:Number(s.initialPopulation)||1})).filter(x=>x.m);if(!ms.length)return null;   // ms: placed sheds
  const live=ms.filter(x=>!x.m.done).map(x=>({...x,n:Math.max(0,liveAtStartOfDay(x.s,T)),kg:gcAt(x.m,x.m.age).kg})).filter(x=>x.n>0&&x.kg),B=live.reduce((n,x)=>n+x.n,0);
  let age=B?live.reduce((n,x)=>n+x.m.age*x.n,0)/B:null,kg=B?live.reduce((n,x)=>n+x.kg*x.n,0)/B:null;const done=!B;
  const L=ms.filter(x=>x.m.last),lb=x=>x.m.last.birds||x.w,LB=L.reduce((n,x)=>n+lb(x),0),last=L.length?{d:L.reduce((n,x)=>n+x.m.last.d*lb(x),0)/LB,kg:L.reduce((n,x)=>n+x.m.last.kg*lb(x),0)/LB,real:L.every(x=>x.m.last.real)&&L.length===ms.length}:null;
  if(done&&last&&last.real){age=last.d;kg=last.kg;}   // every shed finished: the last pickups stand in for today
  const at=d=>{let a=0,b=0,lo=1e9,hi=0;ms.forEach(x=>{let k=x.m.own[Math.min(d,x.m.end)];if(k==null)return;if(d>x.m.end)k*=rossWeightKg(d)/rossWeightKg(x.m.end);a+=k*x.w;b+=x.w;lo=Math.min(lo,k);hi=Math.max(hi,k);});return b?{kg:a/b,lo,hi,n:b}:null;};
  const end=Math.round(last?last.d:(age||0)+7),line=[];for(let d=0;d<=end;d++)line.push(at(d));
  // meet today's own average (birds in the sheds now), eased in over the two weeks before
  if(end<1)return null;const t=age!=null?Math.min(end,Math.round(age)):end,k=kg&&line[t]?kg/line[t].kg*(rossWeightKg(t)/rossWeightKg(age)):1;
  line.forEach((p,d)=>{if(!p)return;const f=1+(k-1)*Math.max(0,Math.min(1,(d-t+14)/14));p.kg*=f;});
  const yard={};ms.forEach(x=>x.m.yard.forEach(p=>{(yard[p.d]=yard[p.d]||[]).push([p.kg,x.w]);}));
  const pts=ms.flatMap(x=>x.m.plant.concat(x.m.last&&x.m.last.real?[x.m.last]:[]).map(p=>({d:p.d,kg:p.kg,id:x.s.id})));
  return {done,age,kg,t,end,line,last,pts,sheds:live.length,birds:B,k,yard:Object.entries(yard).filter(e=>e[1].length>1).map(([d,l])=>({d:+d,kg:l.reduce((n,p)=>n+p[0]*p[1],0)/l.reduce((n,p)=>n+p[1],0)}))};
}
function hfDays(kg,age){let d=0;while(d<70&&rossWeightKg(d)<kg)d+=.1;return age-d;}   // days behind (+) Ross
const hfPct=(a,b)=>{const p=Math.round((a/b-1)*100);return (p>0?'+':p<0?'−':'')+Math.abs(p)+'%';};
function hfSvg(m,W,H){
  const L=34,R=W<500?14:46,T=26,B=40,x1=Math.max(m.end,m.pts.reduce((n,p)=>Math.max(n,p.d),0)),hi=Math.ceil((Math.max(rossWeightKg(x1),...m.pts.map(p=>p.kg),m.last?m.last.kg:0)+.05)*2)/2;
  const x=d=>L+(W-L-R)*d/x1,y=k=>T+(H-T-B)*(1-k/hi),tx=(X,Y,t,a,c)=>`<text x="${X.toFixed(1)}" y="${Y.toFixed(1)}" text-anchor="${a||'middle'}"${c?` class="${c}"`:''}>${t}</text>`;
  const P=(f,a,b)=>{let s='';for(let d=a;d<=b;d++){const v=f(d);if(v!=null)s+=(s?'L':'M')+x(d).toFixed(1)+','+y(v).toFixed(1);}return s;};
  let g='';const step=W<500?1:.5;for(let v=0;v<=hi+.01;v+=step)g+=`<line class="gc-grid" x1="${L}" x2="${W-R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`+tx(L-8,y(v)+4,v.toFixed(1),'end');
  for(let d=0;d<=x1;d+=7)g+=tx(x(d),H-22,d);g+=tx(L+(W-L-R)/2,H-4,'Bird age, days');
  if(m.end>m.t)g+=`<rect class="gc-future" x="${x(m.t).toFixed(1)}" y="${T}" width="${(x(m.end)-x(m.t)).toFixed(1)}" height="${H-T-B}"/>`;
  const gap=P(d=>rossWeightKg(d),0,m.end)+(()=>{let s='';for(let d=m.end;d>=0;d--)if(m.line[d])s+='L'+x(d).toFixed(1)+','+y(m.line[d].kg).toFixed(1);return s;})()+'Z';
  g+=`<path class="hf-gap" d="${gap}"/><path class="gc-std" d="${P(d=>rossWeightKg(d),0,x1)}"/>`;
  g+=m.pts.map(p=>`<rect class="hf-pt" x="${(x(p.d)-3).toFixed(1)}" y="${(y(p.kg)-3).toFixed(1)}" width="6" height="6" rx="1"><title>Shed ${p.id}, day ${p.d}: ${p.kg.toFixed(2)} kg plant weight</title></rect>`).join('');
  g+=`<path class="gc-own" d="${P(d=>m.line[d]&&m.line[d].kg,0,m.t)}"/>`;if(m.end>m.t)g+=`<path class="gc-own next" d="${P(d=>m.line[d]&&m.line[d].kg,m.t,m.end)}"/>`;
  g+=m.yard.map(p=>gcSym('yard',x(p.d),y(p.kg),5)).join('');
  if(!m.done){const X=x(m.t),Y=y(m.line[m.t].kg);g+=`<line class="gc-now" x1="${X.toFixed(1)}" x2="${X.toFixed(1)}" y1="${T}" y2="${H-B}"/>`+tx(X-4,T-10,`Today, ${W>500?'average ':''}day ${Math.round(m.age)}`,'end','b')+`<circle class="hf-now" cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="6"/>`+tx(X+(W>500?-2:-10),Y+(W>500?24:32),m.kg.toFixed(2)+' kg',W>500?'start':'middle','b');}
  if(m.last&&!m.last.real&&m.line[m.end])g+=`<line class="gc-up" x1="${x(m.end).toFixed(1)}" x2="${x(m.end).toFixed(1)}" y1="${y(m.line[m.end].kg).toFixed(1)}" y2="${y(m.last.kg).toFixed(1)}"/>`;
  if(m.last)g+=gcSym(m.last.real?'lastreal':'last',x(m.end),y(m.last.kg),6)+tx(W>500?x(m.end)+12:W-2,W>500?y(m.last.kg)+14:T-10,m.last.kg.toFixed(2),W>500?'start':'end','b');
  if(W>500&&x1>=35)g+=tx(x(21),y(rossWeightKg(21))-14,'Ross 308','end')+tx(x(30),y(m.line[30]?m.line[30].kg:0)+26,'Farm average','start');
  g+=`<line class="gc-cur hf-cur" x1="0" x2="0" y1="${T}" y2="${H-B}" visibility="hidden"/>`;
  return `<svg class="gc-svg hf-svg" data-l="${L}" data-w="${W-L-R}" data-x1="${x1}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Farm average weight by bird age against Ross 308">${g}</svg>`;
}
function hfKey(m){
  const i=(x,t)=>`<span><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${x}</svg>${t}</span>`;
  return `<div class="gc-key">${i('<path class="gc-own" d="M1 8h14"/>','Farm average')}${m.end>m.t?i('<path class="gc-own next" d="M1 8h14"/>','Estimate'):''}${i('<path class="gc-std" d="M1 8h14"/>','Ross 308')}${m.yard.length?i(gcSym('yard',8,8,5),'In-yard average'):''}${m.pts.length?i('<rect class="hf-pt" x="5" y="5" width="6" height="6" rx="1"/>','Each pickup, plant weight'):''}${m.last?i(gcSym(m.last.real?'lastreal':'last',8,8,4),'Last pickups, average'):''}</div>`;
}
let hfNow=null,hfDay=null;   // the model on screen, the day under the pointer
function hfReadHtml(m,d){
  const p=d!=null&&m.line[d];if(!p)return `<span>${m.done?'':'Move along the graph to see any day.'}</span>`;
  const last=m.last&&d===m.end,kg=last?m.last.kg:d===m.t&&!m.done?m.kg:p.kg,r=rossWeightKg(last?m.last.d:d===m.t&&!m.done?m.age:d);
  return `<b>Day ${d}</b><span>Farm <b>${kg.toFixed(2)} kg</b></span><span>Ross 308 <b>${r.toFixed(2)} kg</b></span><b>${hfPct(kg,r)}</b><span>${last?(m.last.real?'last pickups':'last pickups, estimate'):d>m.t?'estimate':''}</span>`;
}
function homeGrowthHtml(){
  const m=hfNow=hfModel();if(!m||!m.kg)return '';const ph=window.matchMedia('(max-width:640px)').matches;
  hfDay=null;const R=rossWeightKg(m.age),beh=hfDays(m.kg,m.age),f1=v=>v.toFixed(1),bw=v=>Math.abs(v)<.25?'level with Ross 308':`${f1(Math.abs(v))} days ${v>0?'behind':'ahead'}`;let t=null;try{t=computeFarmTotals();}catch(e){}
  const box=(l,v,s,tt)=>`<div title="${escapeAttr(tt)}"><span>${l}</span><b>${v}</b><small>${s}</small></div>`;
  const rows=[7,14,21,28,35,42,49].filter(d=>d<m.t-1).map(d=>[`Day ${d}`,m.line[d].kg,rossWeightKg(d),'']);if(!m.done)rows.push([`Today, day ${Math.round(m.age)}`,m.kg,R,'on']);
  if(m.last)rows.push([`${ph?'Last':'Last pickups'}, day ${Math.round(m.last.d)}`,m.last.kg,rossWeightKg(m.last.d),m.last.real?'':'est']);
  const g=v=>(v>0?'+':v<0?'−':'')+Math.abs(Math.round(v*1000)).toLocaleString('en-US')+' g';
  const tone=(a,b)=>{const p=Math.round((a/b-1)*100);return p<=-10?'bad':p<=-3?'warn':'ok';};
  return `<section class="mgr-card hf">
    <div class="hf-head"><span class="mgr-title">Farm growth vs Ross 308</span></div>
    <div class="hf-nums">${box(m.done?'Last pickups, average age':'Average age',f1(m.age)+' days',m.done?'all sheds finished':`${m.sheds} shed${m.sheds===1?'':'s'} with birds`,'Birds in the sheds now, weighted by birds')}${box('Average weight',m.kg.toFixed(2)+' kg',m.done?'plant weight':'estimate, today','Each shed’s curve, lined up with its latest plant weight, weighted by birds')}${box('Ross 308 at that age',R.toFixed(2)+' kg',`farm is ${hfPct(m.kg,R)}`,'Ross 308 for the same average age')}${box('Against Ross 308',bw(beh),`${g(m.kg-R)} per bird`,'The day Ross 308 reaches your average weight, against your average age')}${t&&t.hasData&&t.avgWeight>0?box('Whole batch at the finish',t.avgWeight.toFixed(2)+' kg',`${m.done?'':'estimate, '}average age ${f1(t.weightedAge)} days`,'All pickups together: the weight and age the final result uses'):''}</div>
    <div class="hf-main"><div class="gc"><div class="hf-read" aria-live="off">${hfReadHtml(m,hfDay)}</div>${hfSvg(m,ph?330:700,ph?250:330)}
      ${hfKey(m)}</div>
    <table class="hf-t"><thead><tr><th>Bird age</th><th>${ph?'Farm':'Farm, kg'}</th><th>${ph?'Ross 308':'Ross 308, kg'}</th><th${ph?'':' colspan="2"'}>${ph?'Gap':'Difference'}</th></tr></thead><tbody>${rows.map(r=>`<tr class="${r[3]}"><th scope="row">${r[0]}${r[3]==='est'?' <small>est.</small>':''}</th><td><b>${r[1].toFixed(2)}</b></td><td>${r[2].toFixed(2)}</td>${ph?'':`<td>${g(r[1]-r[2])}</td>`}<td class="${tone(r[1],r[2])}"><b>${hfPct(r[1],r[2])}</b></td></tr>`).join('')}</tbody></table></div>
  </section>`;
}
// Any day's numbers under the mouse or the finger; the page still scrolls up and down
function hfMove(e){
  const v=e.target.closest&&e.target.closest('.hf-svg');
  if(!v){if(hfDay!=null&&e.type==='pointermove'&&e.pointerType!=='touch')hfPaint(null);return;}
  const q=v.getBoundingClientRect(),X=(e.clientX-q.left)*v.viewBox.baseVal.width/q.width,d=Math.round((X-Number(v.dataset.l))/Number(v.dataset.w)*Number(v.dataset.x1));
  if(hfNow)hfPaint(Math.max(0,Math.min(hfNow.end,d)));
}
function hfPaint(d){
  const v=document.querySelector('.hf-svg'),r=document.querySelector('.hf-read');hfDay=d;if(!v||!r||!hfNow)return;
  r.innerHTML=hfReadHtml(hfNow,d);const c=v.querySelector('.hf-cur');
  if(d==null){c.setAttribute('visibility','hidden');return;}
  const X=(Number(v.dataset.l)+Number(v.dataset.w)*d/Number(v.dataset.x1)).toFixed(1);c.setAttribute('x1',X);c.setAttribute('x2',X);c.setAttribute('visibility','visible');
}
document.addEventListener('pointermove',hfMove);document.addEventListener('pointerdown',hfMove);
