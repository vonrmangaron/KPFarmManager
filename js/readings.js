// ── Readings on any task (2026-12-14, approved mockup board TaskReadings on 9NaUuBvPcPyPZrj74E2yZy) ──
// The user: 'water reading and pre checks that I need to type in number … I don't want it to be only on a specific task …
// I want it to be a new feature on creating a task, where I tap the task and input value there'.
// task.rd = [{ id, n: name, u: unit, lo, hi, up: counts up (meter / hours / odometer), v: the value typed, by, at }]
// task.rdReq = true: every reading is needed before Done. A repeating task copies the boxes (RD.fresh), each day keeps
// its own numbers. Shared by Tasks (inline in ProdWise too) and the Crew app; ProdWise's AI report reads them.
(function(){
  const esc = s=> String(s == null ? '' : s).replace(/[&<>"']/g, c=> ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const num = s=>{ if(s == null || s === '') return null; const n = Number(String(s).replace(/,/g, '').trim()); return Number.isFinite(n) ? n : null; };
  const fmt = n=>{ if(n == null || !Number.isFinite(+n)) return '–'; const a = Math.abs(n); return (+n).toLocaleString('en-AU', { maximumFractionDigits: a >= 100 ? 1 : 2 }); };
  const key = s=> String(s || '').trim().toLowerCase();
  const list = t=> Array.isArray(t && t.rd) ? t.rd : [];
  const has = t=> list(t).length > 0;
  const fresh = a=> (a || []).filter(r=> r && String(r.n || '').trim()).map(r=>{ const o = { id: rid(), n: String(r.n).trim() };
    if(r.u) o.u = String(r.u).trim(); if(num(r.lo) != null) o.lo = num(r.lo); if(num(r.hi) != null) o.hi = num(r.hi); if(r.up) o.up = true; return o; });
  function rid(){ return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  const count = t=>{ const a = list(t); return { filled: a.filter(r=> num(r.v) != null).length, total: a.length }; };
  const missing = t=> list(t).filter(r=> num(r.v) == null);
  // the same task on earlier days: its repeating series, or the same name when it doesn't repeat
  function family(tasks, t){
    const k = key(t.name);
    return (tasks || []).filter(x=> x && has(x) && (t.seriesId ? x.seriesId === t.seriesId : !x.seriesId && key(x.name) === k));
  }
  function prev(tasks, t, r){
    if(!t || !t.date) return null; let best = null;
    family(tasks, t).forEach(x=>{ if(x === t || x.id === t.id || !x.date || x.date >= t.date) return;
      const p = list(x).find(y=> key(y.n) === key(r.n)); const v = p ? num(p.v) : null;
      if(v != null && (!best || x.date > best.date)) best = { v, date: x.date }; });
    return best;
  }
  function out(r, v){ if(v == null) return null; if(r.lo != null && v < r.lo) return 'lo'; if(r.hi != null && v > r.hi) return 'hi'; return null; }
  const range = r=> r.lo != null && r.hi != null ? `${fmt(r.lo)}–${fmt(r.hi)}` : r.lo != null ? `${fmt(r.lo)} or more` : r.hi != null ? `up to ${fmt(r.hi)}` : '';
  function info(tasks, t, r){
    const v = num(r.v), p = prev(tasks, t, r);
    return { v, prev: p, delta: r.up && v != null && p ? +(v - p.v).toFixed(3) : null, out: out(r, v) };
  }
  // the usual change between readings (meters): smallest and largest of the last few
  function usual(tasks, t, r){
    if(!r.up) return null;
    const pts = family(tasks, t).filter(x=> x.date && t.date && x.date < t.date).map(x=>{ const p = list(x).find(y=> key(y.n) === key(r.n)); return { d: x.date, v: p ? num(p.v) : null }; })
      .filter(x=> x.v != null).sort((a, b)=> a.d.localeCompare(b.d));
    const ds = []; for(let i = 1; i < pts.length; i++) ds.push(pts[i].v - pts[i - 1].v);
    const last = ds.slice(-6); if(last.length < 2) return null;
    return [Math.min(...last), Math.max(...last)];
  }
  const dshort = d=>{ try{ return new Date(d + 'T12:00:00').toLocaleDateString('en-AU', { day:'numeric', month:'short' }); }catch(e){ return d; } };
  const dwk = d=>{ try{ return new Date(d + 'T12:00:00').toLocaleDateString('en-AU', { weekday:'short', day:'numeric', month:'short' }); }catch(e){ return d; } };
  function hintHtml(tasks, t, r){
    const I = info(tasks, t, r), bits = [];
    if(I.out) bits.push(`<span class="trd-w">${I.out === 'lo' ? 'Below' : 'Above'} normal (${esc(range(r))})</span>`);
    if(I.delta != null){ const us = usual(tasks, t, r);
      bits.push(`${I.delta < 0 ? '<span class="trd-w">Lower than last time</span> ' : 'Used since last time '}<b>${esc(fmt(Math.abs(I.delta)))}${r.u ? ' ' + esc(r.u) : ''}</b>${us ? ` · usual ${esc(fmt(us[0]))}–${esc(fmt(us[1]))}` : ''}`); }
    else if(I.v == null && range(r)) bits.push('Normal ' + esc(range(r)));
    return bits.join(' · ');
  }
  // the number boxes (Tasks' task window and the Crew app's sheet): data-rd-in="taskId|readingId"
  function fieldsHtml(tasks, t, opts){
    const a = list(t); if(!a.length) return ''; const c = count(t), ro = opts && opts.readOnly;
    return `<div class="trd-box" data-rd-task="${esc(t.id)}"><div class="trd-head"><span class="trd-title">${opts && opts.title ? esc(opts.title) : 'Readings'}</span><span class="trd-n${c.filled === c.total ? ' all' : ''}" data-rd-count>${c.filled} of ${c.total}</span></div>
      ${a.map(r=>{ const I = info(tasks, t, r);
        return `<div class="trd-f"><div class="trd-top"><label class="trd-l" for="rdi-${esc(r.id)}">${esc(r.n)}</label><span class="trd-last">${I.prev ? `last ${esc(dshort(I.prev.date))} <b>${esc(fmt(I.prev.v))}</b>` : range(r) ? 'normal ' + esc(range(r)) : ''}</span></div>
          <div class="trd-inw${I.out ? ' warn' : ''}"><input id="rdi-${esc(r.id)}" class="trd-in" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" data-rd-in="${esc(t.id + '|' + r.id)}" value="${I.v == null ? '' : esc(String(I.v))}" placeholder="Type" aria-label="${esc(r.n + (r.u ? ' in ' + r.u : ''))}" title="${esc('Type the ' + r.n + (r.u ? ' (' + r.u + ')' : '') + (range(r) ? ', normal ' + range(r) : ''))}"${ro ? ' readonly' : ''}>${r.u ? `<span class="trd-u">${esc(r.u)}</span>` : ''}</div>
          <div class="trd-hint" data-rd-hint="${esc(r.id)}">${hintHtml(tasks, t, r)}</div></div>`; }).join('')}
      ${t.rdReq && c.filled < c.total ? '<p class="trd-req">Every reading is needed before Done.</p>' : ''}</div>`;
  }
  // after typing (no re-draw, so the keyboard stays up): the box colour, the hint and the count
  function refresh(root, tasks, t){
    if(!root || !t) return;
    list(t).forEach(r=>{ const h = root.querySelector(`[data-rd-hint="${r.id}"]`); if(h) h.innerHTML = hintHtml(tasks, t, r);
      const i = root.querySelector(`[data-rd-in="${t.id}|${r.id}"]`); if(i && i.parentNode) i.parentNode.classList.toggle('warn', !!out(r, num(r.v))); });
    const c = count(t), n = root.querySelector('[data-rd-count]'); if(n){ n.textContent = `${c.filled} of ${c.total}`; n.classList.toggle('all', c.filled === c.total); }
    const q = root.querySelector('.trd-req'); if(q) q.hidden = c.filled === c.total;
  }
  // set (or clear) one value; returns the reading or null
  function set(t, readingId, raw, who){
    const r = list(t).find(x=> x.id === readingId); if(!r) return null;
    const v = num(raw); if(v == null){ delete r.v; delete r.by; delete r.at; } else { r.v = v; r.by = who || ''; r.at = new Date().toISOString(); }
    return r;
  }
  // compact lines for a board card
  function cardHtml(tasks, t){
    const a = list(t); if(!a.length) return ''; const c = count(t);
    return `<button type="button" class="trd-card" data-rd-open="${esc(t.id)}" title="Open the readings · ${c.filled} of ${c.total} typed in">${a.slice(0, 6).map(r=>{ const I = info(tasks, t, r);
      return `<span class="trd-cn">${esc(r.n)}</span><b class="${I.out ? 'trd-w' : I.v == null ? 'trd-nil' : ''}">${I.v == null ? '–' : esc(fmt(I.v)) + (r.u ? ' ' + esc(r.u) : '')}${I.delta != null ? ` <span class="trd-dl">${I.delta >= 0 ? '+' : '−'}${esc(fmt(Math.abs(I.delta)))}</span>` : ''}${I.out ? (I.out === 'lo' ? ' ▾' : ' ▴') : ''}</b>`; }).join('')}<span class="trd-cnt${c.filled === c.total ? ' full' : ''}${a.some(r=> out(r, num(r.v))) ? ' warn' : ''}"><span class="trd-cl">${c.filled === c.total ? '✓ ' : ''}${c.filled} of ${c.total} readings</span><span class="trd-cs" aria-hidden="true">${c.filled}/${c.total}</span></span></button>`;
  }
  // past days of this task, newest first: [{ t, date, cells: [{ v, delta, out }] }] in the columns of `t`
  function history(tasks, t, max){
    const cols = list(t), fam = family(tasks, t).filter(x=> x.date).sort((a, b)=> a.date.localeCompare(b.date));
    const last = {}, rows = [];
    fam.forEach(x=>{ const cells = cols.map(r=>{ const p = list(x).find(y=> key(y.n) === key(r.n)); const v = p ? num(p.v) : null; const k = key(r.n);
        const delta = r.up && v != null && last[k] != null ? +(v - last[k]).toFixed(3) : null; if(v != null) last[k] = v; return { v, delta, out: out(r, v) }; });
      if(cells.some(c=> c.v != null)) rows.push({ t: x, date: x.date, cells }); });
    return rows.reverse().slice(0, max || 12);
  }
  function historyHtml(tasks, t){
    const cols = list(t), rows = history(tasks, t, 12); if(!cols.length) return '';
    if(!rows.length) return '<p class="trd-none">No readings typed in yet. They show here, one row per day, newest on top.</p>';
    return `<div class="trd-tw"><table class="trd-tab"><thead><tr><th>Day</th>${cols.map(r=> `<th>${esc(r.n)}${r.u ? ` <small>${esc(r.u)}</small>` : ''}</th>`).join('')}</tr></thead><tbody>${rows.map(x=> `<tr><td>${esc(dwk(x.date))}</td>${x.cells.map((c, i)=> `<td class="${c.out ? 'trd-o' : ''}">${c.v == null ? '–' : esc(fmt(c.v))}${c.delta != null ? `<small>${c.delta >= 0 ? '+' : '−'}${esc(fmt(Math.abs(c.delta)))}</small>` : ''}${c.out ? `<small>${c.out === 'lo' ? 'below ' + esc(fmt(cols[i].lo)) : 'above ' + esc(fmt(cols[i].hi))}</small>` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function csv(tasks, t){
    const cols = list(t), rows = history(tasks, t, 999), q = s=> /[",\n]/.test(String(s)) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s);
    const head = ['Date', 'Task'].concat(...cols.map(r=> r.up ? [r.n + (r.u ? ' (' + r.u + ')' : ''), r.n + ' change'] : [r.n + (r.u ? ' (' + r.u + ')' : '')]));
    return [head.map(q).join(',')].concat(rows.map(x=> [x.date, x.t.name].concat(...x.cells.map((c, i)=> cols[i].up ? [c.v == null ? '' : c.v, c.delta == null ? '' : c.delta] : [c.v == null ? '' : c.v])).map(q).join(','))).join('\n');
  }
  // for the AI report and the morning facts: the latest typed readings of every task with readings (last `days` days)
  function summary(tasks, today, days){
    const from = (()=>{ const d = new Date(today + 'T12:00:00'); d.setDate(d.getDate() - (days || 45)); return d.toISOString().slice(0, 10); })();
    const seen = new Set(), outL = [];
    (tasks || []).filter(x=> has(x) && x.date && x.date >= from && x.date <= today).sort((a, b)=> b.date.localeCompare(a.date)).forEach(x=>{
      const fk = x.seriesId || 'n:' + key(x.name); if(seen.has(fk)) return;
      const c = count(x); if(!c.filled && x.date !== today) return;   // today's open one counts even when nothing is typed yet
      seen.add(fk);
      outL.push({ task: x.name, date: x.date, done: x.status === 'done' && !x.skip, who: (x.assignees || []).slice(), filled: c.filled, total: c.total,
        list: list(x).map(r=>{ const I = info(tasks, x, r); return { n: r.n, u: r.u || '', v: I.v, prev: I.prev ? I.prev.v : null, prevDate: I.prev ? I.prev.date : null, delta: I.delta, out: I.out, range: range(r), by: r.by || '' }; }) });
    });
    return outL;
  }
  window.RD = { num, fmt, fresh, has, list, count, missing, prev, info, out, range, usual, fieldsHtml, refresh, set, cardHtml, history, historyHtml, csv, summary, rid };
  // looks shared by Tasks and the Crew app (tokens from each app)
  if(!document.getElementById('rdCss')){ const st = document.createElement('style'); st.id = 'rdCss'; st.textContent = `
.trd-box{display:flex;flex-direction:column;gap:12px;padding:12px 0 4px;border-top:1px solid var(--line,#E2E5DF);margin-top:4px}
.trd-head{display:flex;align-items:center;gap:8px}
.trd-title{font:700 12px Inter,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#5E666A)}
.trd-n{margin-left:auto;display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:11px;font:700 11px Inter,system-ui,sans-serif;background:#FFF1D6;color:#7A4E00}
.trd-n.all{background:#DFF4EF;color:#0B6E5D}
.trd-f{display:flex;flex-direction:column;gap:4px}
.trd-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.trd-l{font:700 13px Inter,system-ui,sans-serif;color:var(--ink,#16191B);margin:0}
.trd-last{font-size:12px;color:var(--muted,#5E666A);font-variant-numeric:tabular-nums;white-space:nowrap}
.trd-last b{color:var(--ink,#16191B)}
.trd-inw{display:flex;align-items:center;gap:8px;min-height:52px;box-sizing:border-box;border:2px solid var(--line,#D5D8DA);border-radius:8px;padding:0 12px;background:var(--surface,#FFFFFF);transition:border-color .15s,background .15s}
.trd-inw:focus-within{border-color:#F0A21A}
.trd-inw.warn{border-color:#C98A0C;background:rgba(240,162,26,.10)}
.trd-in{flex:1;min-width:0;border:0;outline:0;background:transparent;font:700 20px Inter,system-ui,sans-serif;color:var(--ink,#16191B);font-variant-numeric:tabular-nums;padding:0;height:48px}
.trd-inw .trd-in{border:0!important;background:transparent!important;box-shadow:none!important;padding:0!important;margin:0!important;border-radius:0!important;width:100%!important;min-height:0!important;outline:0!important}
.trd-in::placeholder{color:var(--muted,#8A9296);font-weight:500;opacity:.7}
.trd-u{font:500 14px Inter,system-ui,sans-serif;color:var(--muted,#5E666A)}
.trd-hint{font-size:12px;color:var(--muted,#5E666A);font-variant-numeric:tabular-nums;min-height:16px}
.trd-hint b{color:#0B6E5D}
.trd-w{color:#9A6200;font-weight:700}
.trd-req{margin:0;font-size:12px;color:#9A6200;font-weight:700}
.trd-req[hidden]{display:none}
.trd-card{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;width:100%;margin-top:8px;padding:8px 0 0;border-top:1px solid var(--line,#E2E5DF);font:500 12px Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums;color:var(--ink,#16191B)}
.trd-card:focus-visible{outline:2px solid #F0A21A;outline-offset:2px;border-radius:4px}
.trd-cn{color:var(--muted,#5E666A);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.trd-card b{text-align:right;font-weight:700;white-space:nowrap}
.trd-card .trd-nil{color:var(--muted,#8A9296);font-weight:500}
.trd-dl{color:#0B6E5D}
.trd-cnt{grid-column:1/-1;justify-self:start;margin-top:4px;display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:11px;font:700 11px Inter,system-ui,sans-serif;background:#FFF1D6;color:#7A4E00}
.trd-cnt.full{display:none}
.trd-card{container-type:inline-size}
@container (max-width:170px){.trd-card .trd-cn,.trd-card b{display:none}.trd-card .trd-cnt,.trd-card .trd-cnt.full{display:inline-flex;margin-top:0;white-space:nowrap}.trd-cnt.full{background:#DFF4EF;color:#0B6E5D}.trd-cnt.warn{background:#FFE3C2;color:#8A4B00}}
.trd-cs{display:none}
@container (max-width:120px){.trd-cl{display:none}.trd-cs{display:inline}}
.trd-tw{overflow-x:auto;margin:0 -4px}
.trd-tab{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums}
.trd-tab th{font:700 11px Inter,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:var(--muted,#5E666A);text-align:right;padding:8px;border-bottom:1px solid var(--line,#E2E5DF);white-space:nowrap}
.trd-tab th small{text-transform:none;letter-spacing:0;font-weight:500}
.trd-tab th:first-child,.trd-tab td:first-child{text-align:left}
.trd-tab td{padding:8px;border-bottom:1px solid var(--line,#EEF0EC);text-align:right;color:var(--ink,#16191B);white-space:nowrap}
.trd-tab td small{display:block;font-size:11px;color:var(--muted,#5E666A)}
.trd-tab td.trd-o{background:rgba(240,162,26,.12);color:#9A6200;font-weight:700}
.trd-none{margin:0;font-size:13px;color:var(--muted,#5E666A)}
body.theme-dark .trd-n,html.theme-dark .trd-n,body.theme-dark .trd-cnt{background:rgba(240,162,26,.18);color:#FFC876}
body.theme-dark .trd-n.all{background:rgba(15,138,117,.2);color:#7FE0C9}
body.theme-dark .trd-w,body.theme-dark .trd-req,body.theme-dark .trd-tab td.trd-o{color:#FFC876}
body.theme-dark .trd-hint b,body.theme-dark .trd-dl{color:#7FE0C9}
`; document.head.appendChild(st); }
})();
