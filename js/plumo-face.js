// Plumo's look: the core (2026-12-13, approved mockup board PlumoSpark "the core, abstract, Jarvis-style" on
// 9NaUuBvPcPyPZrj74E2yZy). Replaces the action-anime chicken (the user: 'not keep it on chicken … a good assistant
// look, more professional … like jarvis'). A bright centre inside thin HUD rings on a navy disc: tick marks outside,
// three arc segments in the middle, a dashed ring and a short arc inside, turning at different speeds and directions.
// Colour = state: cyan all well, amber needs you, red urgent, grey off. Same API as before, shared by ProdWise, Tasks
// and the Crew app:
//   PlumoFace.svg(mood)  → '<svg …>' for mood calm | thinking | happy | alert | stress | rest
//   PlumoFace.html(mood, cls) → the svg in a <span class="plumoF pf-<mood> cls">
//   fly / enter / emote / setWeather / back stay for older callers and do nothing much (no flying, no outfits).
// Drawn in code, no images; stays still when the device asks for reduced motion.
(function(){
  const off = () => typeof window.pwPlumoOn === 'function' && !window.pwPlumoOn();
  // mood → look: calm, happy and rest are the quiet cyan core; thinking spins; stress = amber (needs you); alert = red
  const LOOK = { calm:'idle', happy:'idle', rest:'rest', thinking:'thinking', stress:'amber', alert:'red', writing:'writing', off:'off' };
  const COL = { idle:['#4FD1FF','#BFF1FF'], rest:['#4FD1FF','#BFF1FF'], thinking:['#4FD1FF','#FFFFFF'], writing:['#4FD1FF','#FFD27A'],
    amber:['#F0A21A','#FFD27A'], red:['#FF6B5E','#FFB4AA'], off:['#6B7480','#8E95A3'] };
  const P = (r, a) => [50 + r * Math.cos(a * Math.PI / 180), 50 + r * Math.sin(a * Math.PI / 180)].map(v => v.toFixed(2));
  const arc = (r, a0, a1) => { const [x0, y0] = P(r, a0), [x1, y1] = P(r, a1); return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  let TICKS = ''; for(let a = 0; a < 360; a += 10){ const [x0, y0] = P(44, a), [x1, y1] = P(a % 30 ? 42 : 40, a); TICKS += `M${x0} ${y0}L${x1} ${y1}`; }
  const A1 = arc(34, -80, 20), A2 = arc(34, 60, 140), A3 = arc(34, 170, 250), A4 = arc(24, 200, 320);
  let uid = 0;
  function svg(mood, opts){
    const look = LOOK[mood] || 'idle', [ring, glow] = COL[look], id = 'pfc' + (++uid);
    const centre = look === 'writing'
      ? `<g class="pc-wave" fill="${glow}"><rect x="42" y="44" width="3.2" height="12" rx="1.6"/><rect x="48.4" y="40" width="3.2" height="20" rx="1.6"/><rect x="54.8" y="44" width="3.2" height="12" rx="1.6"/></g>`
      : `<circle class="pc-glow" cx="50" cy="50" r="18" fill="url(#${id})"/><circle cx="50" cy="50" r="6" fill="#FFFFFF"/>`;
    return `<svg class="pc pc-${look}" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs><radialGradient id="${id}"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".35" stop-color="${glow}"/><stop offset="1" stop-color="${ring}" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="${id}b" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#1F3563"/><stop offset="1" stop-color="#0E1830"/></radialGradient></defs>`
      + (opts && opts.bare ? '' : `<circle cx="50" cy="50" r="49" fill="url(#${id}b)"/>`)
      + `<g class="pc-r1" stroke="${ring}" stroke-width="1.2" opacity=".55"><path d="${TICKS}"/></g>`
      + `<g class="pc-r2" fill="none" stroke="${ring}" stroke-width="3" stroke-linecap="round"><path d="${A1}"/><path d="${A2}" opacity=".7"/><path d="${A3}" opacity=".45"/></g>`
      + `<g class="pc-r3" fill="none" stroke="${ring}" stroke-width="1.4" opacity=".8"><circle cx="50" cy="50" r="24" stroke-dasharray="3 5"/></g>`
      + `<g class="pc-r4" fill="none" stroke="${ring}" stroke-width="2.2" stroke-linecap="round"><path d="${A4}"/></g>`
      + centre + '</svg>';
  }
  function html(mood, cls){ if(off()) return ''; const m = LOOK[mood] ? mood : 'calm'; return `<span class="plumoF pf-${m}${cls ? ' ' + cls : ''}">${svg(m)}</span>`; }
  const faceOf = el => el && (el.matches && el.matches('.plumoF,.rossR') ? el : el.querySelector && el.querySelector('.plumoF,.rossR'));
  // a short flare when a new state comes in (the old entrance / fly)
  function enter(el){ const f = faceOf(el); if(!f) return; f.classList.remove('pc-flare'); void f.offsetWidth; f.classList.add('pc-flare'); setTimeout(()=> f.classList.remove('pc-flare'), 900); }
  const fly = enter, emote = ()=>{}, setWeather = ()=>{}, back = ()=> svg('calm');
  if(!document.getElementById('plumoFaceCss')){
    const st = document.createElement('style'); st.id = 'plumoFaceCss';
    st.textContent = '.plumoF{display:inline-block;line-height:0}.plumoF svg,.rossR svg.pc{width:100%;height:100%;display:block;overflow:visible}'
      + 'svg.pc{filter:drop-shadow(0 0 6px rgba(79,209,255,.3))}svg.pc-amber{filter:drop-shadow(0 0 6px rgba(240,162,26,.45))}svg.pc-red{filter:drop-shadow(0 0 8px rgba(255,107,94,.5))}svg.pc-off{filter:none}'
      + 'svg.pc g,svg.pc circle,svg.pc rect{transform-box:view-box;transform-origin:50px 50px}'
      + 'svg.pc .pc-r1{animation:pcCw 40s linear infinite}svg.pc .pc-r2{animation:pcCw 9s linear infinite}svg.pc .pc-r3{animation:pcCcw 14s linear infinite}svg.pc .pc-r4{animation:pcCcw 6s linear infinite}'
      + 'svg.pc .pc-glow{animation:pcBreathe 3.2s ease-in-out infinite}'
      + 'svg.pc-rest .pc-r2{animation-duration:18s}svg.pc-rest .pc-r4{animation-duration:12s}svg.pc-rest .pc-glow{animation-duration:6s;opacity:.7}'
      + 'svg.pc-thinking .pc-r2{animation-duration:2.2s}svg.pc-thinking .pc-r4{animation-duration:1.6s}svg.pc-thinking .pc-r3{animation-duration:4s}svg.pc-thinking .pc-glow{animation:pcFlare 1.2s ease-in-out infinite}'
      + 'svg.pc-writing .pc-r2{animation-duration:3s}svg.pc-writing .pc-wave rect{transform-box:fill-box;transform-origin:center;animation:pcWave .9s ease-in-out infinite}svg.pc-writing .pc-wave rect:nth-child(2){animation-delay:.15s}svg.pc-writing .pc-wave rect:nth-child(3){animation-delay:.3s}'
      + 'svg.pc-red .pc-r2,svg.pc-red .pc-r4{animation:pcCw 4s linear infinite,pcPulse 1.2s ease-in-out infinite}'
      + 'svg.pc-off *{animation:none!important}'
      + '.pc-flare svg.pc .pc-glow{animation:pcFlare .45s ease-in-out 2}'
      + '@keyframes pcCw{to{transform:rotate(360deg)}}@keyframes pcCcw{to{transform:rotate(-360deg)}}'
      + '@keyframes pcBreathe{0%,100%{opacity:.75;transform:scale(.92)}50%{opacity:1;transform:scale(1.08)}}'
      + '@keyframes pcFlare{0%,100%{opacity:.8;transform:scale(.9)}50%{opacity:1;transform:scale(1.25)}}'
      + '@keyframes pcWave{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1)}}@keyframes pcPulse{0%,100%{opacity:1}50%{opacity:.45}}'
      + '@media (prefers-reduced-motion:reduce){svg.pc *{animation:none!important}}';
    document.head.appendChild(st);
  }
  window.PlumoFace = { svg, html, back, fly, enter, emote, setWeather, weather: ()=> '', moods: Object.keys(LOOK) };
})();
