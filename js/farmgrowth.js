// ── Home: End of batch vs Ross 308 (2026-12-26) ── The user: 'Estimate end of the batch Average Weight whole farm, Estimate
// end of the batch Average Age Whole Farm, that estimate will be compared to ross 308 standard that will tell us how much
// behind or above are we based on prediction'. One question, one answer. Weight and age are the final result's own
// (computeFarmTotals: every pickup, done and still to come), so they match Result detail. Nothing here is saved.
// The farm line is each shed's curve (gcModel) at the same bird age, averaged by birds placed, and it meets the estimate.
function hfDays(kg,age){let d=0;while(d<70&&rossWeightKg(d)<kg)d+=.1;return age-d;}   // days behind (+) Ross 308
function hfModel(){
  const T=dateOnly(new Date());let t=null;try{t=computeFarmTotals();}catch(e){}
  if(!t||!t.hasData||!(t.avgWeight>0)||!(t.weightedAge>0))return null;
  const ms=(farmData.sheds||[]).filter(s=>s.placementDate).map(s=>({m:gcModel(s),w:Number(s.initialPopulation)||1})).filter(x=>x.m);if(!ms.length||!ms.some(x=>x.m.place<=T))return null;
  const age=t.weightedAge,kg=t.avgWeight,ross=rossWeightKg(age),n=Math.round(age),end=n+4;
  const line=[];for(let d=0;d<=end;d++){let a=0,b=0;ms.forEach(x=>{let k=x.m.own[Math.min(d,x.m.end)];if(k==null)return;if(d>x.m.end)k*=rossWeightKg(d)/rossWeightKg(x.m.end);a+=k*x.w;b+=x.w;});line.push(b?a/b:null);}
  const f=line[n]?kg/line[n]*(rossWeightKg(n)/ross):1;
  return {age,kg,ross,end,f,done:ms.every(x=>x.m.done),pct:(kg/ross-1)*100,days:hfDays(kg,age),line:line.map((k,d)=>k==null?null:k*(1+(f-1)*Math.max(0,Math.min(1,(d-n+14)/14))))};
}
function hfSvg(m,W,H){
  const L=34,R=W<500?12:20,T=16,B=40,hi=Math.ceil((rossWeightKg(m.end)+.05)*2)/2,x=d=>L+(W-L-R)*d/m.end,y=k=>T+(H-T-B)*(1-k/hi);
  const tx=(X,Y,t,a,c)=>`<text x="${X.toFixed(1)}" y="${Y.toFixed(1)}" text-anchor="${a||'middle'}"${c?` class="${c}"`:''}>${t}</text>`;
  const P=(f,to)=>{let s='';for(let d=0;d<=to;d++){const v=f(d);if(v!=null)s+=(s?'L':'M')+x(d).toFixed(1)+','+y(v).toFixed(1);}return s;};
  let g='';for(let v=0;v<=hi+.01;v+=1)g+=`<line class="gc-grid" x1="${L}" x2="${W-R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`+tx(L-8,y(v)+4,v,'end');
  for(let d=0;d<=m.end;d+=7)g+=tx(x(d),H-22,d);g+=tx(L+(W-L-R)/2,H-4,'Bird age, days');
  const X=x(m.age),yr=y(m.ross),yf=y(m.kg),up=yf<yr;   // the higher weight is written above its point, the lower one under it
  g+=`<path class="gc-std" d="${P(rossWeightKg,m.end)}"/><path class="gc-own" d="${P(d=>m.line[d],Math.floor(m.age))}L${X.toFixed(1)},${yf.toFixed(1)}"/><line class="hf-gapl" x1="${X.toFixed(1)}" x2="${X.toFixed(1)}" y1="${yr.toFixed(1)}" y2="${yf.toFixed(1)}"/>`
    +`<circle class="hf-ross" cx="${X.toFixed(1)}" cy="${yr.toFixed(1)}" r="4"/><circle class="hf-farm" cx="${X.toFixed(1)}" cy="${yf.toFixed(1)}" r="6"/>`
    +tx(X-(up?8:12),yr+(up?26:-8),`Ross 308 ${m.ross.toFixed(2)} kg`,up?'start':'end')+tx(up?X-12:Math.min(W-2,X+90),yf+(up?-10:W<500?46:28),`Farm ${m.kg.toFixed(2)} kg`,'end','b');
  return `<svg class="gc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Whole farm at the end of the batch: ${m.kg.toFixed(2)} kg at ${m.age.toFixed(1)} days, Ross 308 ${m.ross.toFixed(2)} kg">${g}</svg>`;
}
function homeGrowthHtml(){
  const m=farmData&&hfModel();if(!m)return '';
  const ph=window.matchMedia('(max-width:640px)').matches,p=Math.round(m.pct),d=Math.abs(m.days),g=Math.abs(Math.round((m.kg-m.ross)*1000)).toLocaleString('en-US'),est=m.done?'':'Estimated ';
  const cap=s=>s.charAt(0).toUpperCase()+s.slice(1),tone=p<=-10?'bad':p<=-3?'warn':'ok',box=(l,v,t)=>`<div title="${escapeAttr(t)}"><span>${l}</span><b>${v}</b></div>`;
  const key=(c,t)=>`<span><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path class="${c}" d="M1 8h14"/></svg>${t}</span>`;
  return `<section class="mgr-card hf"><div class="hf-left">
      <span class="mgr-title">Whole farm at the end of the batch</span>
      <div class="hf-ans ${tone}" title="The whole farm’s average weight against Ross 308 at the same average age"><b>${p?`${Math.abs(p)}% ${p<0?'below':'above'} Ross 308`:'Level with Ross 308'}</b><span>${p?`${g} g ${p<0?'lighter':'heavier'} per bird${d>=.25?`, about ${d.toFixed(1)} days ${m.days>0?'behind':'ahead'}`:''}`:'Same weight for the same age'}</span></div>
      <div class="hf-nums">${box(cap(`${est}average weight`),m.kg.toFixed(2)+' kg','All pickups together, the ones done and the ones still to come. Same figure as the final result')}${box(cap(`${est}average age`),m.age.toFixed(1)+' days','Average age at pickup of every bird in the batch. Same figure as the final result')}${box(`Ross 308 at ${m.age.toFixed(1)} days`,m.ross.toFixed(2)+' kg','What Ross 308 weighs at the same average age')}</div>
    </div><div class="gc">${hfSvg(m,ph?330:620,ph?230:290)}<div class="gc-key">${key('gc-own','Whole farm')}${key('gc-std','Ross 308')}</div></div>
  </section>`;
}
