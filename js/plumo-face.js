// Plumo's look: the core (2026-12-13, approved mockup board PlumoSpark "the core, abstract, Jarvis-style" on
// later the same day, from the user's reference picture 'make it like this': a warm glowing orb with a small friendly
// face (eyes that blink, freckles, a mouth per state) inside layered cyan arcs, a dashed ring and a tick ring on
// deep-navy discs —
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
  const COL = { idle:'#4FD8FF', rest:'#4FD8FF', thinking:'#4FD8FF', writing:'#4FD8FF', amber:'#F5B13D', red:'#FF6B5E', off:'#7A828C' };
  const P = (r, a) => [50 + r * Math.cos(a * Math.PI / 180), 50 + r * Math.sin(a * Math.PI / 180)].map(v => v.toFixed(2));
  const arc = (r, a0, a1) => { const [x0, y0] = P(r, a0), [x1, y1] = P(r, a1); return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  let TICKS = ''; for(let a = 0; a < 360; a += 6){ const [x0, y0] = P(46, a), [x1, y1] = P(a % 30 ? 43.6 : 42.2, a); TICKS += `M${x0} ${y0}L${x1} ${y1}`; }
  const ARC_A = [[-70, 20], [45, 125], [160, 235], [262, 278]].map(([a, b]) => arc(33, a, b)).join('');
  const ARC_B = [[95, 205], [228, 300], [318, 378]].map(([a, b]) => arc(29.6, a, b)).join('');
  const ARC_C = [[190, 290], [15, 85]].map(([a, b]) => arc(26.2, a, b)).join('');
  const INK = '#17171F';
  const EYES = `<circle cx="43.8" cy="48" r="2.9"/><circle cx="56.2" cy="48" r="2.9"/><circle cx="42.9" cy="47.1" r=".9" fill="#fff"/><circle cx="55.3" cy="47.1" r=".9" fill="#fff"/>`;   // bigger (the user: 'make plumo eyes and mouth bigger')
  const FRECK = `<g fill="${INK}" opacity=".85"><circle cx="40.2" cy="51.4" r=".65"/><circle cx="59.9" cy="51.6" r=".65"/><circle cx="59.6" cy="45.8" r=".5"/></g>`;
  const MOUTH = {
    idle: `<path d="M46.2 53.2Q50 53.5 53.8 53.2Q53.5 58.6 50 58.9Q46.5 58.6 46.2 53.2Z" fill="${INK}"/><path d="M47.9 57.4Q50 56.2 52.1 57.4Q51 58.5 50 58.5Q49 58.5 47.9 57.4Z" fill="#E9837A"/>`,
    thinking: `<ellipse cx="50.8" cy="55.2" rx="1.9" ry="2.2" fill="${INK}"/>`,
    writing: `<g class="pc-talk"><path d="M46.2 53.2Q50 53.5 53.8 53.2Q53.5 58.6 50 58.9Q46.5 58.6 46.2 53.2Z" fill="${INK}"/></g>`,
    amber: `<path d="M46.6 55Q50 56.2 53.4 55" stroke="${INK}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
    red: `<path d="M46.4 56.6Q50 53.8 53.6 56.6" stroke="${INK}" stroke-width="1.7" fill="none" stroke-linecap="round"/>`,
    rest: `<path d="M47.6 54.6Q50 56 52.4 54.6" stroke="${INK}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
    off: `<path d="M47 55h6" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>` };
  let uid = 0;
  function svg(mood, opts){
    const look = LOOK[mood] || 'idle', ring = COL[look], id = 'pfc' + (++uid), grey = look === 'off';
    const eyes = look === 'rest' ? `<g fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"><path d="M41.6 48.4q2.2 1.7 4.4 0"/><path d="M54 48.4q2.2 1.7 4.4 0"/></g>`
      : `<g class="pc-eyes" fill="${INK}"${look === 'thinking' ? ' transform="translate(.8 -.9)"' : ''}>${EYES}</g>`;
    return `<svg class="pc pc-${look}" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs>`
      + `<radialGradient id="${id}d" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#1E2558"/><stop offset="1" stop-color="#0B0F2C"/></radialGradient>`
      + `<radialGradient id="${id}h"><stop offset=".55" stop-color="${grey ? '#8E95A3' : '#E3A04A'}" stop-opacity=".55"/><stop offset="1" stop-color="${grey ? '#8E95A3' : '#E3A04A'}" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="${id}o" cx="46%" cy="42%" r="60%"><stop offset="0" stop-color="${grey ? '#E6E8EA' : '#FFFDF5'}"/><stop offset=".7" stop-color="${grey ? '#C9CDD0' : '#FBEBC8'}"/><stop offset="1" stop-color="${grey ? '#AEB4BA' : '#EFC98A'}"/></radialGradient>`
      + `<filter id="${id}g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation=".9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
      + (opts && opts.bare ? '' : `<circle cx="50" cy="50" r="49.5" fill="url(#${id}d)"/>`)
      + `<g class="pc-r1" stroke="${ring}" stroke-width=".9" stroke-linecap="round" opacity=".8"><path d="${TICKS}"/></g>`
      + `<circle cx="50" cy="50" r="40" fill="#131A44" stroke="#FFFFFF" stroke-opacity=".06" stroke-width=".6"/>`
      + `<g class="pc-r3"><circle cx="50" cy="50" r="37.2" fill="none" stroke="${ring}" stroke-width=".8" stroke-dasharray="2.2 2" opacity=".9"/></g>`
      + `<g filter="url(#${id}g)" fill="none" stroke="${ring}" stroke-linecap="round">`
      + `<g class="pc-r2" stroke-width="2.3"><path d="${ARC_A}"/></g><g class="pc-r4" stroke-width="2.3"><path d="${ARC_B}"/></g><g class="pc-r5" stroke-width="2.1"><path d="${ARC_C}"/></g></g>`
      + `<circle class="pc-glow" cx="50" cy="50" r="25" fill="url(#${id}h)"/>`
      + `<circle cx="50" cy="50" r="20.5" fill="url(#${id}o)"/>`
      + `<g class="pc-face">${eyes}${look === 'rest' || grey ? '' : FRECK}${MOUTH[look] || MOUTH.idle}</g></svg>`;
  }
  function html(mood, cls){ if(off()) return ''; const m = LOOK[mood] ? mood : 'calm'; return `<span class="plumoF pf-${m}${cls ? ' ' + cls : ''}">${svg(m)}</span>`; }
  const faceOf = el => el && (el.matches && el.matches('.plumoF,.rossR') ? el : el.querySelector && el.querySelector('.plumoF,.rossR'));
  // a short flare when a new state comes in (the old entrance / fly)
  function enter(el){ const f = faceOf(el); if(!f) return; f.classList.remove('pc-flare'); void f.offsetWidth; f.classList.add('pc-flare'); setTimeout(()=> f.classList.remove('pc-flare'), 900); }
  const fly = enter, emote = ()=>{}, setWeather = ()=>{}, back = ()=> svg('calm');
  if(!document.getElementById('plumoFaceCss')){
    const st = document.createElement('style'); st.id = 'plumoFaceCss';
    st.textContent = '.plumoF{display:inline-block;line-height:0}.plumoF svg,.rossR svg.pc{width:100%;height:100%;display:block;overflow:visible}'
      + 'svg.pc{filter:drop-shadow(0 0 6px rgba(79,216,255,.28))}svg.pc-amber{filter:drop-shadow(0 0 6px rgba(245,177,61,.4))}svg.pc-red{filter:drop-shadow(0 0 8px rgba(255,107,94,.45))}svg.pc-off{filter:none}'
      + 'svg.pc g,svg.pc circle{transform-box:view-box;transform-origin:50px 50px}'
      + 'svg.pc .pc-r1{animation:pcCw 60s linear infinite}svg.pc .pc-r3{animation:pcCcw 40s linear infinite}svg.pc .pc-r2{animation:pcCw 14s linear infinite}svg.pc .pc-r4{animation:pcCcw 10s linear infinite}svg.pc .pc-r5{animation:pcCw 7s linear infinite}'
      + 'svg.pc .pc-glow{animation:pcBreathe 3.4s ease-in-out infinite}'
      + 'svg.pc .pc-eyes{transform-box:fill-box;transform-origin:center;animation:pcBlink 5.5s ease-in-out infinite}'
      + 'svg.pc-rest .pc-r2,svg.pc-rest .pc-r4,svg.pc-rest .pc-r5{animation-duration:30s}svg.pc-rest .pc-glow{animation-duration:6s}'
      + 'svg.pc-thinking .pc-r2{animation-duration:2.6s}svg.pc-thinking .pc-r4{animation-duration:2s}svg.pc-thinking .pc-r5{animation-duration:1.5s}svg.pc-thinking .pc-glow{animation:pcFlare 1.2s ease-in-out infinite}'
      + 'svg.pc-writing .pc-r2{animation-duration:5s}svg.pc-writing .pc-r4{animation-duration:4s}svg.pc-writing .pc-talk{transform-box:fill-box;transform-origin:50% 0;animation:pcTalk .32s ease-in-out infinite alternate}'
      + 'svg.pc-red .pc-r2,svg.pc-red .pc-r4{animation:pcCw 5s linear infinite,pcPulse 1.2s ease-in-out infinite}'
      + 'svg.pc-off *{animation:none!important}'
      + '.pc-flare svg.pc .pc-glow{animation:pcFlare .45s ease-in-out 2}'
      + '@keyframes pcCw{to{transform:rotate(360deg)}}@keyframes pcCcw{to{transform:rotate(-360deg)}}'
      + '@keyframes pcBreathe{0%,100%{opacity:.7;transform:scale(.96)}50%{opacity:1;transform:scale(1.06)}}'
      + '@keyframes pcFlare{0%,100%{opacity:.8;transform:scale(.95)}50%{opacity:1;transform:scale(1.18)}}'
      + '@keyframes pcBlink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}'
      + '@keyframes pcTalk{from{transform:scaleY(.35)}to{transform:scaleY(1.1)}}@keyframes pcPulse{0%,100%{opacity:1}50%{opacity:.45}}'
      + '@media (prefers-reduced-motion:reduce){svg.pc *{animation:none!important}}';
    document.head.appendChild(st);
  }
  window.PlumoFace = { svg, html, back, fly, enter, emote, setWeather, weather: ()=> '', moods: Object.keys(LOOK) };
})();
