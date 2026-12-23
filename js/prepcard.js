/* Shed prep card (2026-12-23, mock-up "Shed prep card"; the user: 'can you redesign the shed prep task card, 1 manager
   side and crew'). The pieces both sides share: the shed drawn with its number, the dark band with the days to chicks,
   one block per job, the late label and the job rows. Tasks (cluckwise/index.html) and the Crew app (viewer.html) put
   them together their own way. Moving to the next day and what counts as late stay in js/prepcarry.js. */
(function(){
  const CSS = `
.pk{--pk-card:#FFFFFF;--pk-ink:#16191B;--pk-mut:#565F64;--pk-line:#DFE3E1;--pk-soft:#ECEFED;--pk-bg:#F4F5F3;--pk-band:#1B2430;--pk-box:#8A97A0;--pk-grn:#0F6B4F;--pk-grnbg:#DFF3EA;--pk-lb:#FFE9BF;--pk-lc:#6B4200}
.theme-dark .pk,.pk.theme-dark{--pk-card:#15213A;--pk-ink:#EEF2F8;--pk-mut:#A9B5C8;--pk-line:#2B3A57;--pk-soft:#1C2A46;--pk-bg:#101B31;--pk-band:#22314F;--pk-box:#8494B0;--pk-grn:#7FDDB8;--pk-grnbg:#123A33;--pk-lb:#4A3510;--pk-lc:#FFD58F}
.pk svg{display:block;flex:none}
.pk-shed{position:relative;flex:none;display:block;width:var(--s);height:var(--s)}
.pk-shed svg{width:100%;height:100%}
.pk-shed b{position:absolute;left:0;right:0;top:36%;text-align:center;font:700 calc(var(--s)*.46)/calc(var(--s)*.5) Sora,Inter,sans-serif;color:#16191B}
.pk-band{box-sizing:border-box;width:100%;background:var(--pk-band);padding:12px 16px;display:flex;align-items:center;gap:12px;text-align:left}
.pk-id{flex:1;min-width:0}
.pk-id b,.pk-id h3{display:block;margin:0;font:700 18px/24px Sora,Inter,sans-serif;color:#fff}
.pk-id small,.pk-cd small{display:block;font:500 13px/20px Inter,sans-serif;color:#C9D3E0}
.pk-cd{flex:none;text-align:right}
.pk-cd b{display:block;font:700 22px/24px Sora,Inter,sans-serif;color:#FFC56B;white-space:nowrap}
.pk-segs{display:flex;gap:3px}
.pk-segs i{flex:1;min-width:0;height:var(--h);border-radius:3px;background:var(--pk-line)}
.pk-segs.many{gap:1px} .pk-segs.many i{border-radius:1px}
.pk-segs i.on{background:#1B9A6C}
.pk-late{flex:none;box-sizing:border-box;min-height:28px;padding:4px 10px;border-radius:14px;display:inline-flex;align-items:center;background:var(--pk-lb);color:var(--pk-lc);font:700 13px/20px Inter,sans-serif;white-space:nowrap}
.pk-late.red{background:#C62828;color:#fff}
.pk-row{-webkit-appearance:none;appearance:none;box-sizing:border-box;width:100%;min-height:var(--mh);margin:0;padding:4px 0;border:0;background:none;color:inherit;text-align:left;cursor:pointer;display:flex;align-items:center;gap:12px;-webkit-tap-highlight-color:transparent}
.pk-row.right{flex-direction:row-reverse}
.pk-t{flex:1;min-width:0;font:700 var(--fs)/calc(var(--fs) + 6px) Inter,sans-serif;color:var(--pk-ink);overflow-wrap:anywhere}
.pk-t small{display:block;font:500 13px/20px Inter,sans-serif;color:var(--pk-mut)}
.pk-aft{flex:none;font:500 13px/20px Inter,sans-serif;color:var(--pk-mut)}
.pk-box{flex:none;box-sizing:border-box;width:var(--bs);height:var(--bs);border:2px solid var(--pk-box);border-radius:calc(var(--bs)/3);display:flex;align-items:center;justify-content:center;color:#fff;transition:background .15s,border-color .15s}
.pk-box svg{width:62%;height:62%}
.pk-row:hover .pk-box{border-color:#1B7447}
.pk-row.on .pk-box{background:#1B7447;border-color:#1B7447}
.pk-row.on .pk-nm{text-decoration:line-through;color:var(--pk-mut)}
.pk-row:focus-visible,.pk button:focus-visible{outline:2px solid #F0A21A;outline-offset:2px;border-radius:8px}
.pk-gh{margin:0 0 4px;font:700 14px/20px Inter,sans-serif;color:var(--pk-mut)}
.pk-day{display:flex;flex-direction:column;gap:4px}
.pk-day>b{font:700 14px/20px Inter,sans-serif;color:var(--pk-ink)}
.pk-day>span{display:flex;align-items:flex-start;gap:8px;font:500 14px/24px Inter,sans-serif;color:var(--pk-mut)}
.pk-day>span>span{flex:1;min-width:0;overflow-wrap:anywhere}
.pk-day svg{width:16px;height:16px;margin-top:4px;color:var(--pk-grn)}
.pk-day em{flex:none;max-width:55%;font-style:normal;text-align:right}
.pk-rec{box-sizing:border-box;width:100%;padding:12px 16px;display:flex;align-items:center;gap:12px;text-align:left}
.pk-rec>i{flex:none;width:36px;height:36px;border-radius:18px;background:var(--pk-grnbg);color:var(--pk-grn);display:flex;align-items:center;justify-content:center}
.pk-rec>i svg{width:20px;height:20px}
.pk-rec>span{flex:1;min-width:0}
.pk-rec b{display:block;font:700 15px/20px Inter,sans-serif;color:var(--pk-ink)}
.pk-rec small{display:block;font:500 13px/20px Inter,sans-serif;color:var(--pk-mut)}
@media (prefers-reduced-motion:reduce){.pk-box{transition:none}}`;
  if(typeof document !== 'undefined' && document.head && !document.getElementById('pkCss')){ const s = document.createElement('style'); s.id = 'pkCss'; s.textContent = CSS; document.head.appendChild(s); }

  const esc = s=> String(s == null ? '' : s).replace(/[&<>"']/g, c=> ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const norm = s=> String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const svg = (p, w)=> `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = { check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>', 3), dots: svg('<path d="M6 12h.01M12 12h.01M18 12h.01"/>', 3), x: svg('<path d="M6 6l12 12M18 6L6 18"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'), note: svg('<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5M8 9h8M8 13h4"/>'),
    day: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'), who: svg('<circle cx="12" cy="8" r="4"/><path d="M5 20c1-4 4-5 7-5s6 1 7 5"/>'), down: svg('<path d="M6 9l6 6 6-6"/>'), back: svg('<path d="M15 5l-7 7 7 7"/>') };

  const isCard = t=> !!(t && t.prep && t.prep.bundle);
  const shed = (no, size)=> `<span class="pk-shed" style="--s:${size}px" aria-hidden="true"><svg viewBox="0 0 44 44"><path d="M22 3L42 15v24a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V15z" fill="#F0A21A"/></svg><b>${esc(no)}</b></span>`;
  // o: no, title, sub, cd {big, small}, size (the shed), lead / tail (html before / after), h3 (a window's title)
  const band = o=> `<span class="pk-band">${o.lead || ''}${shed(o.no, o.size || 44)}<span class="pk-id">${o.h3 ? `<h3>${esc(o.title)}</h3>` : `<b>${esc(o.title)}</b>`}${o.tag || ''}<small>${esc(o.sub)}</small></span>${o.cd ? `<span class="pk-cd">${o.cd.big ? `<b>${esc(o.cd.big)}</b>` : ''}<small>${esc(o.cd.small)}</small></span>` : ''}${o.tail || ''}</span>`;
  const segs = (done, total, label, h)=> `<span class="pk-segs${total > 24 ? ' many' : ''}" role="img" aria-label="${esc(label)}" style="--h:${h || 8}px">${Array.from({ length: total }, (_, i)=> `<i${i < done ? ' class="on"' : ''}></i>`).join('')}</span>`;
  const late = (text, red, tip)=> `<span class="pk-late${red ? ' red' : ''}" title="${esc(tip)}">${esc(text)}</span>`;
  // o: attr (what a tap does), after (label), sub (small line), right (box on the right), mh / fs / bs sizes, tip
  const row = (x, o)=> `<button type="button" class="pk-row${x.done ? ' on' : ''}${o.right ? ' right' : ''}" ${o.attr} aria-pressed="${!!x.done}"${o.tip ? ` title="${esc(o.tip)}"` : ''} style="--mh:${o.mh}px;--fs:${o.fs}px;--bs:${o.bs}px"><span class="pk-box" aria-hidden="true">${x.done ? I.check : ''}</span>${o.right && o.after ? `<span class="pk-aft">${esc(o.after)}</span>` : ''}<span class="pk-t"><span class="pk-nm">${esc(x.t)}</span>${(o.sub || []).filter(Boolean).map(s=> `<small>${esc(s)}</small>`).join('')}</span>${!o.right && o.after ? `<span class="pk-aft">${esc(o.after)}</span>` : ''}</button>`;
  const time = at=>{ const d = new Date(at || ''); return isNaN(d) ? '' : d.toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit', hour12:true }); };
  const day = (title, subs)=> `<div class="pk-day"><b>${esc(title)}</b>${subs.map(x=> `<span>${I.check}<span>${esc(x.t)}</span><em>${esc([x.doneBy, time(x.doneAt)].filter(Boolean).join(', '))}</em></span>`).join('')}</div>`;
  const rec = (title, sub)=> `<span class="pk-rec"><i>${I.check}</i><span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></span>`;

  // the finished days of a card, newest first
  const days = (tasks, t)=> (tasks || []).filter(x=> x.prep && x.prep.log && x.prep.of === t.id && (x.subs || []).length).sort((a, b)=> String(b.date).localeCompare(String(a.date)));
  // the whole job list: what is on the card plus what was done on earlier days (a finished card too)
  function count(tasks, t){
    const a = t.subs || [], e = t.prep.log ? 0 : days(tasks, t).reduce((n, x)=> n + x.subs.length, 0);
    return { done: a.filter(x=> x.done).length + e, total: a.length + e, left: a.filter(x=> !x.done).length, earlier: e };
  }
  // everything already done for this shed's prep that is not on the card itself (2026-12-23, the user: 'include there the
  // past task that was ticked within that shed prep task list … and what time and date'): ticked on this card on earlier
  // days, on another card or in the checklist. By day, newest first: [{ date ('' = not saved), subs }]
  function history(tasks, t, c){
    const here = new Set(), seen = new Set(), out = [];
    (t.subs || []).forEach(x=>{ here.add(x.id); if(x.prepUid) here.add(x.prepUid); });
    const add = (key, x)=>{ if(!key || here.has(key) || seen.has(key)) return; seen.add(key); out.push(x); };
    (tasks || []).forEach(k=>{ if(k === t || !isCard(k) || k.prep.cid !== t.prep.cid) return;   // the cards first: they know who ticked it
      (k.subs || []).forEach(x=>{ if(x.done) add(x.prepUid || x.id, { t: x.t, sec: x.sec || (secOf(c, x) || {}).t, doneBy: x.doneBy, doneAt: x.doneAt || (k.prep.log ? k.date + 'T' : '') }); }); });
    (c && c.sections || []).forEach(s=> ((s.items || []).length ? s.items : [s]).forEach(u=>{ if(u.done && !u.skip) add(u.id, { t: u.t, sec: u === s ? '' : s.t, doneBy: u.doneBy, doneAt: u.doneAt }); }));
    const names = {}; out.forEach(x=>{ const n = norm(x.t); names[n] = (names[n] || 0) + 1; });
    const by = new Map(), p2 = n=> String(n).padStart(2, '0');
    out.forEach(x=>{ if(names[norm(x.t)] > 1 && x.sec) x.t += ` (${x.sec})`; const d = new Date(x.doneAt || ''), k = isNaN(d) ? String(x.doneAt || '').slice(0, 10) : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; if(!by.has(k)) by.set(k, []); by.get(k).push(x); });
    return [...by].sort((a, b)=> b[0].localeCompare(a[0])).map(([date, subs])=> ({ date, subs: subs.sort((a, b)=> String(b.doneAt || '').localeCompare(String(a.doneAt || ''))) }));
  }
  // the checklist section a job belongs to; is it a job for after the chicks (settings.prepAfter)?
  const secOf = (c, x)=> c && x.prepUid ? (c.sections || []).find(s=> s.id === x.prepUid || (s.items || []).some(i=> i.id === x.prepUid)) : null;
  function isAfter(c, x, after){
    const s = secOf(c, x); if(!s || !Array.isArray(after)) return false;
    const it = (s.items || []).find(i=> i.id === x.prepUid); return after.includes(norm(s.t) + '|' + (it ? norm(it.t) : ''));
  }
  // two jobs with one name ("Wash" the walls, "Wash" the pans): show the section under it
  const twin = (t, x)=> x.sec && (t.subs || []).some(y=> y !== x && norm(y.t) === norm(x.t) && y.sec !== x.sec) ? x.sec : '';

  // a job ticked on the card stays there, crossed out, for a moment, so a wrong tap can be undone on the spot
  const HOLD = 4000, held = new Map();
  function hold(id, redraw){ held.set(id, Date.now()); setTimeout(()=>{ if(!held.has(id) || Date.now() - held.get(id) < HOLD - 50) return; held.delete(id); try{ redraw(); }catch(e){ console.warn('Shed prep card', e); } }, HOLD); }
  const drop = id=> held.delete(id);
  // the jobs a card shows: the open ones, those for after the chicks last
  const onCard = (t, after)=>{ const a = (t.subs || []).filter(x=> !x.done || held.has(x.id)); return after ? a.filter(x=> !after(x)).concat(a.filter(after)) : a; };

  window.PrepCard = { esc, I, isCard, shed, band, segs, late, row, day, rec, days, history, count, secOf, isAfter, twin, hold, drop, onCard };
})();
