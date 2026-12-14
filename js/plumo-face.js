// Plumo's look: the robot chick picture, rigged in code (2026-12-13). The user's own render ('can we make it look like
// this?' → 'can we make it into a code so we can move it freely?'): the transparent picture (icons/plumo-192.png and
// plumo-512.png, cut out of its blue background) is drawn in an SVG and clipped into parts that move on their own —
// head (with the helmet), comb, left and right fins, body, left and right arm — plus face-coloured eyelids that blink
// and a drawn mouth that talks. Coordinates are in the picture's own 512 × 512 space:
//   neck pivot (256,318) · shoulders (150,352) and (362,352) · fin roots (115,118) and (397,118) · comb root (260,74)
//   eyes (206,197) and (305,197) · mouth (256,231)
// States (same moods as before):
//   calm / happy → floats, arms sway, blinks, a wave hello now and then · rest → eyes closed, slow
//   thinking → head tilts, comb wobbles, "…" badge · writing → mouth talks, green "…" badge
//   stress (needs you) → amber badge · alert (urgent) → red pulsing badge, a small head shake · off → grey, still
// Same API, shared by ProdWise, Tasks and the Crew app:
//   PlumoFace.svg(mood, {size}) → the rigged svg · PlumoFace.html(mood, cls) → it in <span class="plumoF pf-<mood> cls">
//   PlumoFace.enter(el) / fly(el) → he waves · PlumoFace.wave(el) → the same
// Jolly and simple (2026-12-14, approved canvas board PlumoSimple; the user: 'simple animations … the best in web for AI
// assistance' → 'too boring, make it … a little bit jolly'): a bouncy bob to a 2.4 s beat with squash, head bops side to
// side, arms swing, comb jiggles, blinks; a happy hop with squash and stretch every 9 s; a glance left and right every
// 14 s; a wave now and then. Thinking: feet down, head tilt, fast comb, chest light pulses, "…". Writing: talking mouth,
// faster chest light. Urgent: no hops, red dot + head shake. Rest: eyes shut, slow bob. Reduce motion: only the blink.
// The booster jet, smoke, the 30 s transformer flight and the robo-rooster idea are gone (git history: v386–v398).
// No glow or halo (the user's brief). Stays still when the device asks for reduced motion.
(function(){
  const off = () => typeof window.pwPlumoOn === 'function' && !window.pwPlumoOn();
  const LOOK = { calm:'idle', happy:'idle', rest:'rest', thinking:'thinking', stress:'amber', alert:'red', writing:'writing', off:'off' };
  let base = 'icons/';
  try{ const cs = document.currentScript && document.currentScript.src; if(cs) base = new URL('../icons/', cs).href; }catch(e){}
  const IMG = size => base + (size > 120 ? 'plumo-512.png' : 'plumo-192.png');
  const CLIP = {
    head: '137,0 236,0 236,70 286,70 286,0 375,0 375,118 512,118 512,320 0,320 0,118 137,118',
    comb: '236,0 286,0 286,70 236,70',
    finL: '60,18 137,18 137,118 60,118',
    finR: '375,18 452,18 452,118 375,118',
    body: '157,316 355,316 352,372 358,384 364,512 148,512 154,384 160,372',
    armL: '40,326 162,326 160,372 154,384 148,512 40,512',
    armR: '350,326 472,326 472,512 364,512 358,384 352,372' };
  const ORIGIN = { head:'256px 318px', comb:'260px 74px', finL:'115px 118px', finR:'397px 118px', armL:'150px 352px', armR:'362px 352px' };
  const INK = '#18181C';
  let uid = 0;
  function svg(mood, opts){
    const look = LOOK[mood] || 'idle', id = 'pp' + (++uid), href = IMG(opts && opts.size || 0);
    const part = (k, extra) => `<g class="pr-${k}"${ORIGIN[k] ? ` style="transform-origin:${ORIGIN[k]}"` : ''}><image href="${href}" width="512" height="512" clip-path="url(#${id}-${k})"/>${extra || ''}</g>`;
    const lid = (cx, cy) => `<ellipse cx="${cx}" cy="${cy}" rx="25" ry="23" fill="url(#${id}-f)" filter="url(#${id}-soft)"/><path d="M${cx - 18} ${cy + 1}Q${cx} ${cy + 13} ${cx + 18} ${cy + 1}" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    const lids = `<g class="pr-lids${look === 'rest' ? ' shut' : ''}">${lid(206, 197)}${lid(305, 197)}</g>`;
    const talk = look === 'writing' ? `<g class="pr-talk"><ellipse cx="256" cy="232" rx="27" ry="19" fill="url(#${id}-f)" filter="url(#${id}-soft)"/><g class="pr-mouth"><path d="M238 222Q256 225 274 222Q273 244 256 246Q239 244 238 222Z" fill="${INK}"/><path d="M245 239Q256 233 267 239Q262 245 256 245Q250 245 245 239Z" fill="#E9837A"/></g></g>` : '';
    const badge = look === 'amber' ? `<circle class="pr-badge" cx="446" cy="66" r="30" fill="#F0A21A" stroke="#FFFFFF" stroke-width="8"/>`
      : look === 'red' ? `<circle class="pr-badge pr-pulse" cx="446" cy="66" r="30" fill="#E5483B" stroke="#FFFFFF" stroke-width="8" style="transform-origin:446px 66px"/>`
      : look === 'thinking' || look === 'writing' ? `<g class="pr-badge"><rect x="384" y="40" width="112" height="52" rx="26" fill="#16233A" stroke="#FFFFFF" stroke-width="6"/><g fill="${look === 'writing' ? '#7CC143' : '#FFFFFF'}" class="pr-dots"><circle cx="416" cy="66" r="8"/><circle cx="440" cy="66" r="8"/><circle cx="464" cy="66" r="8"/></g></g>` : '';
    const gem = look === 'thinking' || look === 'writing' ? `<circle class="pr-gem" cx="256" cy="352" r="30" fill="url(#${id}-gem)"/>` : '';
    return `<svg class="pc pr pc-${look}" viewBox="-28 0 568 568" aria-hidden="true" focusable="false"><defs>`
      + Object.keys(CLIP).map(k => `<clipPath id="${id}-${k}"><polygon points="${CLIP[k]}"/></clipPath>`).join('')
      + `<radialGradient id="${id}-f" gradientUnits="userSpaceOnUse" cx="256" cy="195" r="135"><stop offset="0" stop-color="#F39D47"/><stop offset=".45" stop-color="#F09441"/><stop offset="1" stop-color="#E8863A"/></radialGradient><radialGradient id="${id}-gem"><stop offset="0" stop-color="#E9FFD6" stop-opacity=".95"/><stop offset=".45" stop-color="#9BE35A" stop-opacity=".7"/><stop offset="1" stop-color="#7CC143" stop-opacity="0"/></radialGradient><filter id="${id}-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>`
      + `<g class="pr-hop" style="transform-origin:256px 512px"><g class="pr-all"><g style="transform-origin:150px 352px">${part('armL')}</g><g style="transform-origin:362px 352px">${part('armR')}</g>${part('body')}${gem}`
      + `<g class="pr-look" style="transform-origin:${ORIGIN.head}"><g class="pr-head" style="transform-origin:${ORIGIN.head}">${part('finL')}${part('finR')}<image href="${href}" width="512" height="512" clip-path="url(#${id}-head)"/>${part('comb')}${lids}${talk}</g></g>`
      + `</g></g>${badge}</svg>`;
  }
  function html(mood, cls, opts){ if(off()) return ''; const m = LOOK[mood] ? mood : 'calm'; return `<span class="plumoF pf-${m}${cls ? ' ' + cls : ''}">${svg(m, opts)}</span>`; }
  const faceOf = el => el && (el.matches && el.matches('.plumoF,.rossR') ? el : el.querySelector && el.querySelector('.plumoF,.rossR'));
  function wave(el){ const f = faceOf(el); if(!f) return; f.classList.remove('pr-waving'); void f.offsetWidth; f.classList.add('pr-waving'); setTimeout(()=> f.classList.remove('pr-waving'), 1700); }
  const enter = wave, fly = wave, emote = ()=>{}, setWeather = ()=>{}, back = ()=> svg('calm');
  // a wave hello now and then from whoever is on screen and calm
  (function waveTick(){ setTimeout(()=>{ try{ if(document.visibilityState === 'visible'){ const on = [...document.querySelectorAll('.plumoF,.rossR')].filter(f => f.querySelector('svg.pc-idle') && f.getBoundingClientRect().width > 40);
    if(on.length) wave(on[Math.floor(Math.random() * on.length)]); } }catch(e){} waveTick(); }, 20000 + Math.random() * 25000); })();
  if(!document.getElementById('plumoFaceCss')){
    const st = document.createElement('style'); st.id = 'plumoFaceCss';
    st.textContent = '.plumoF{display:inline-block;line-height:0}.plumoF svg.pr,.rossR svg.pr{width:100%;height:100%;display:block;overflow:visible}'
      + 'svg.pr g{transform-box:view-box}'
      + 'svg.pr .pr-all{transform-origin:256px 512px;animation:prBob 2.4s ease-in-out infinite}svg.pr .pr-hop{animation:prHop 9s ease-in-out infinite}svg.pr .pr-comb{animation:prCombJ 1.2s ease-in-out infinite alternate}'
      + 'svg.pr .pr-head{animation:prHead 4.8s ease-in-out infinite}svg.pr .pr-look{animation:prLook 14s ease-in-out infinite}'
      + 'svg.pr .pr-armL{animation:prArmL 2.4s ease-in-out infinite}svg.pr .pr-armR{animation:prArmR 2.4s ease-in-out infinite}'
      + 'svg.pr .pr-finL{animation:prFinL 5s ease-in-out infinite}svg.pr .pr-finR{animation:prFinR 5s ease-in-out infinite}'
      + 'svg.pr .pr-lids{opacity:0;animation:prBlink 5.2s infinite}svg.pr .pr-lids.shut{opacity:1;animation:none}'
      + 'svg.pr .pr-mouth{transform-box:fill-box;transform-origin:50% 0;animation:prTalk .3s ease-in-out infinite alternate}'
      + 'svg.pr .pr-dots circle{animation:prDot 1.2s infinite}svg.pr .pr-dots circle:nth-child(2){animation-delay:.15s}svg.pr .pr-dots circle:nth-child(3){animation-delay:.3s}'
      + 'svg.pr .pr-pulse{animation:prPulse 1.1s ease-in-out infinite}'
      + 'svg.pc-rest .pr-all{animation-duration:6s}svg.pc-rest .pr-head{animation-duration:12s}svg.pc-rest .pr-armL,svg.pc-rest .pr-armR{animation-duration:6s}svg.pc-rest .pr-comb{animation:none}'
      + 'svg.pc-thinking .pr-head{animation:prThink 2.4s ease-in-out infinite}svg.pc-thinking .pr-comb{animation:prComb .6s ease-in-out infinite alternate}svg.pc-thinking .pr-all{animation-duration:1.8s}'
      + 'svg.pc-red .pr-head{animation:prShake 2.6s ease-in-out infinite}'
      + 'svg.pr .pr-gem{transform-origin:256px 352px;animation:prGem 1.6s ease-in-out infinite}svg.pc-writing .pr-gem{animation-duration:.9s}svg.pc-rest .pr-hop,svg.pc-red .pr-hop,svg.pc-thinking .pr-hop,svg.pc-writing .pr-hop{animation:none}svg.pc-thinking .pr-look,svg.pc-writing .pr-look,svg.pc-red .pr-look,svg.pc-rest .pr-look{animation:none}'
      + 'svg.pc-off{filter:grayscale(1);opacity:.55}svg.pc-off *{animation:none!important}'
      + '.pr-waving svg.pr .pr-armR{animation:prWave 1.6s ease-in-out}'
      + '@keyframes prFinL{0%,80%,100%{transform:rotate(0)}88%{transform:rotate(-6deg)}94%{transform:rotate(2deg)}}@keyframes prFinR{0%,80%,100%{transform:rotate(0)}88%{transform:rotate(6deg)}94%{transform:rotate(-2deg)}}'
      + '@keyframes prBob{0%,100%{transform:translateY(0) scale(1.02,.98)}50%{transform:translateY(-9px) scale(.99,1.01)}}'
      + '@keyframes prHop{0%,78%,100%{transform:translateY(0) scale(1)}81%{transform:translateY(4px) scale(1.07,.9)}85%{transform:translateY(-30px) scale(.95,1.06) rotate(-4deg)}88%{transform:translateY(-34px) scale(1) rotate(4deg)}91%{transform:translateY(3px) scale(1.06,.92)}94%{transform:translateY(-8px) scale(.98,1.02)}97%{transform:translateY(0) scale(1)}}'
      + '@keyframes prCombJ{from{transform:rotate(-4deg)}to{transform:rotate(4deg)}}'
      + '@keyframes prHead{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}'
      + '@keyframes prArmL{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(8deg)}}@keyframes prArmR{0%,100%{transform:rotate(4deg)}50%{transform:rotate(-8deg)}}'
      + '@keyframes prLook{0%,40%,58%,72%,90%,100%{transform:translateX(0) rotate(0)}44%,54%{transform:translateX(6px) rotate(2.5deg)}76%,86%{transform:translateX(-6px) rotate(-2.5deg)}}'
      + '@keyframes prGem{0%,100%{opacity:.35;transform:scale(.85)}50%{opacity:1;transform:scale(1.1)}}'
      + '@keyframes prBlink{0%,93%,100%{opacity:0}95%,97%{opacity:1}}'
      + '@keyframes prTalk{from{transform:scaleY(.35)}to{transform:scaleY(1.1)}}'
      + '@keyframes prDot{0%,80%,100%{opacity:.3}40%{opacity:1}}@keyframes prPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.2)}}'
      + '@keyframes prThink{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(-3deg) translateY(-4px)}}'
      + '@keyframes prComb{from{transform:rotate(-5deg)}to{transform:rotate(5deg)}}'
      + '@keyframes prShake{0%,70%,100%{transform:rotate(0)}74%{transform:rotate(-4deg)}80%{transform:rotate(4deg)}86%{transform:rotate(-3deg)}92%{transform:rotate(2deg)}}'
      + '@keyframes prWave{0%,100%{transform:rotate(0)}20%{transform:rotate(-70deg)}35%{transform:rotate(-50deg)}50%{transform:rotate(-75deg)}65%{transform:rotate(-50deg)}80%{transform:rotate(-70deg)}}'
      + '@media (prefers-reduced-motion:reduce){svg.pr *:not(.pr-lids){animation:none!important}svg.pr .pr-lids:not(.shut){opacity:0}}';
    document.head.appendChild(st);
  }
  window.PlumoFace = { svg, html, back, fly, enter, wave, emote, setWeather, weather: ()=> '', moods: Object.keys(LOOK) };
})();
