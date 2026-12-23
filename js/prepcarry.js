/* Shed prep cards carry over (2026-12-23; the user: 'whats the best way to make it move the next day automatically if the
   shed prep card is not yet done', 'can the ticked boxes not be moved on the next day'). Used by Tasks and the Crew app,
   so both always come to the same answer, in any order and on any number of devices:
     · an unfinished prep card from a past day moves to today, keeping its people, notes and first planned day (prep.plan)
     · jobs ticked on an earlier day stay on that day, on a small finished card: a day record (prep.log, id <card>-d<day>)
     · a job unticked on a day record goes back on the open card
     · a tick that arrives late (no signal) goes to the day it was made
   prep.at = the day the app put the card on. A different date means the manager moved it: that day is the new plan. */
(function(){
  const pad = n=> String(n).padStart(2, '0');
  const dayKey = d=> d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const noon = k=> new Date(k + 'T12:00:00');
  const addDays = (k, n)=>{ const d = noon(k); d.setDate(d.getDate() + n); return dayKey(d); };
  const diff = (a, b)=> Math.round((noon(b) - noon(a)) / 864e5);
  const isLog = t=> !!(t && t.prep && t.prep.log);
  const isCard = t=> !!(t && t.prep && t.prep.bundle && !t.prep.log);
  const KEEP = 28;   // days after the chicks arrive: an old card nobody finished stops following
  const RECENT = 2;  // cards finished before this was built are left as they are

  // the checklist is still the shed's current one (no lists given: yes)
  function live(t, lists, today){
    if(!Array.isArray(lists)) return true;
    const c = lists.find(x=> x && x.id === t.prep.cid); if(!c || c.archived) return false;
    if(lists.some(x=> x !== c && !x.isTpl && String(x.shed) === String(c.shed) && (x.createdAt || 0) > (c.createdAt || 0))) return false;
    return !(c.nextPlacement && addDays(c.nextPlacement, KEEP) < today);
  }

  function run(list, today, lists){
    let out = list, changed = false; const moved = [];
    const set = (o, k, v)=>{ if(JSON.stringify(o[k]) === JSON.stringify(v)) return; if(v === undefined) delete o[k]; else o[k] = v; changed = true; };
    const dayOf = (x, t)=>{ const d = x.doneAt ? new Date(x.doneAt) : null, k = d && !isNaN(d) ? dayKey(d) : (t.date && t.date < today ? t.date : today); return k > today ? today : k; };
    const by = subs=> [...new Set(subs.map(x=> x.doneBy).filter(Boolean))].join(', ');
    const lastAt = subs=> subs.map(x=> x.doneAt || '').sort().pop() || undefined;
    function seal(L){
      const n = L.subs.length;
      set(L, 'name', `Shed ${L.prep.shed} prep, ${n} job${n === 1 ? '' : 's'} done`); set(L, 'status', 'done');
      set(L, 'doneBy', by(L.subs) || undefined); set(L, 'doneAt', lastAt(L.subs)); set(L.prep, 'uids', L.subs.map(x=> x.prepUid).filter(Boolean));
    }
    function toLog(t, day, subs){
      const id = t.id + '-d' + day; let L = out.find(x=> x.id === id);
      if(!L){ L = { id, name:'', icon: t.icon, date: day, status:'done', createdAt: t.createdAt, order: t.order, assignees: (t.assignees || []).slice(),
        prep: { cid: t.prep.cid, uid: t.prep.uid, uids: [], shed: t.prep.shed, bundle: true, log: true, of: t.id, nm: t.name }, subs: [] }; out.push(L); }
      subs.forEach(x=>{ if(!L.subs.some(y=> y.id === x.id)) L.subs.push(x); });
      changed = true; seal(L);
    }
    // jobs ticked before `day` go to their own day's record
    function split(t, day){
      const past = t.subs.filter(x=> x.done && dayOf(x, t) < day); if(!past.length) return;
      const days = new Map(); past.forEach(x=>{ const k = dayOf(x, t); if(!days.has(k)) days.set(k, []); days.get(k).push(x); });
      t.subs = t.subs.filter(x=> !past.includes(x)); t.prep.uids = t.subs.map(x=> x.prepUid).filter(Boolean);
      days.forEach((subs, k)=> toLog(t, k, subs));
    }
    function carry(t){
      const first = t.prep.at !== t.date;
      if(first && !t.prep.daily) t.prep.plan = t.date;
      t.date = today; t.prep.at = today; changed = true; moved.push({ t, first });
    }

    // 1. day records: a job unticked there goes back on the shed's open card
    out.filter(isLog).forEach(L=>{
      L.subs = L.subs || [];
      const back = L.subs.filter(x=> !x.done);
      if(back.length){
        let card = out.find(t=> isCard(t) && t.status !== 'done' && t.prep.cid === L.prep.cid) || out.find(t=> isCard(t) && t.id === L.prep.of);
        if(!card){ card = { id: L.id + '-r', name: L.prep.nm || `Shed ${L.prep.shed} – Preparation`, icon: L.icon, date: today, status:'open', createdAt: L.createdAt, order: L.order, assignees: (L.assignees || []).slice(),
          prep: { cid: L.prep.cid, uid: L.prep.uid, uids: [], shed: L.prep.shed, bundle: true, daily: false }, subs: [] }; out.push(card); }
        if(card.status === 'done'){ card.status = 'open'; delete card.doneBy; delete card.doneAt; }
        card.subs = card.subs || [];
        back.forEach(x=>{ delete x.doneBy; delete x.doneAt; if(!card.subs.some(y=> y.id === x.id)) card.subs.push(x); });
        card.prep.uids = card.subs.map(x=> x.prepUid).filter(Boolean);
        L.subs = L.subs.filter(x=> x.done); changed = true;
      }
      if(!L.subs.length){ out = out.filter(t=> t !== L); changed = true; } else seal(L);
    });

    // 2. the cards
    out.slice().forEach(t=>{
      if(!t || !t.prep || isLog(t) || !t.date) return;
      if(!isCard(t) || !(t.subs || []).length){ if(t.status !== 'done' && t.date < today && live(t, lists, today)) carry(t); return; }
      const logs = out.filter(x=> isLog(x) && x.prep.cid === t.prep.cid);
      if(logs.length){ const keep = t.subs.filter(x=> !(x.done && logs.some(L=> L.subs.some(y=> y.id === x.id)))); if(keep.length !== t.subs.length && keep.length){ t.subs = keep; changed = true; } }
      const open = t.subs.filter(x=> !x.done), last = t.subs.filter(x=> x.done).map(x=> dayOf(x, t)).sort().pop();
      if(t.status !== 'done'){
        if(t.date > today || !live(t, lists, today)) return;
        if(open.length){ split(t, today); if(t.date < today) carry(t); return; }
        if(last >= today) return;   // the last tick is being saved right now
        t.status = 'done'; t.doneBy = by(t.subs) || undefined; t.doneAt = lastAt(t.subs); changed = true;
      }
      if(!last || open.length) return;
      const auto = t.prep.at === t.date;
      if(!(auto || last >= addDays(today, -RECENT)) || (!auto && t.date > last)) return;
      if(t.date !== last){ if(!auto) t.prep.plan = t.date; t.date = last; t.prep.at = last; changed = true; }
      split(t, last);
      const same = out.find(x=> x.id === t.id + '-d' + last);   // finished the same day as a record: one card
      if(same){ t.subs = same.subs.filter(x=> !t.subs.some(y=> y.id === x.id)).concat(t.subs); t.prep.uids = t.subs.map(x=> x.prepUid).filter(Boolean); out = out.filter(x=> x !== same); changed = true; }
    });
    return { tasks: out, changed, moved };
  }

  // new jobs go on the card and its ticked ones come off: those stay on a record of the day they were done
  function keepDone(tasks, t, today){
    const done = (t.subs || []).filter(x=> x.done), byDay = new Map();
    done.forEach(x=>{ const d = new Date(x.doneAt || ''), k = isNaN(d) ? today : dayKey(d); if(!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(Object.assign({}, x)); });
    byDay.forEach((subs, day)=>{ const id = t.id + '-d' + day; let L = tasks.find(x=> x.id === id);
      if(!L){ L = { id, name:'', icon: t.icon, date: day, status:'done', createdAt: t.createdAt, order: t.order, assignees: (t.assignees || []).slice(), prep: { cid: t.prep.cid, uid: t.prep.uid, uids: [], shed: t.prep.shed, bundle: true, log: true, of: t.id, nm: t.name }, subs: [] }; tasks.push(L); }
      subs.forEach(x=>{ if(!L.subs.some(y=> y.id === x.id)) L.subs.push(x); }); });
  }
  // the first planned day and how many days late, for a card the app moved; null = on time
  function late(t){
    if(!t || !t.prep || t.status === 'done' || !t.prep.plan || t.prep.at !== t.date) return null;
    const n = diff(t.prep.plan, t.date); return n > 0 ? { plan: t.prep.plan, days: n } : null;
  }
  // jobs of this card that were done on earlier days (they are on the day records)
  function earlier(tasks, t){
    if(!isCard(t) || t.status === 'done') return 0;
    return (tasks || []).reduce((n, x)=> n + (isLog(x) && x.prep.of === t.id ? (x.subs || []).length : 0), 0);
  }
  // a step by id, wherever it is now (its card may have moved it to a day record, or back)
  function findSub(tasks, tid, sid){
    const own = (tasks || []).find(t=> t.id === tid), hit = t=> t && (t.subs || []).find(x=> x.id === sid);
    if(hit(own)) return { t: own, st: hit(own) };
    const t = (tasks || []).find(x=> x.prep && x.prep.bundle && hit(x)); return t ? { t, st: hit(t) } : null;
  }
  // two devices changed one card's day: a day picked by a person wins over the automatic move
  function keepPicked(base, local, server, merged){
    const by = l=> new Map((l || []).map(t=> [t.id, t])), b = by(base), s = by(server), l = by(local);
    (merged || []).forEach(t=>{ if(!t.prep) return; const B = b.get(t.id), S = s.get(t.id), L = l.get(t.id); if(!B || !S || !L || !S.prep || !L.prep) return;
      if(L.date !== B.date && L.prep.at === L.date && S.date !== B.date && S.prep.at !== S.date){ t.date = S.date; ['at', 'plan'].forEach(k=>{ if(S.prep[k] === undefined) delete t.prep[k]; else t.prep[k] = S.prep[k]; }); } });
    return merged;
  }
  window.PrepCarry = { run, keepDone, late, earlier, findSub, keepPicked, isLog };
})();
