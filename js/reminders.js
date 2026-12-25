/* Daily reminders for the crew (2026-12-25, mock-up AbMeSwh9pSLVoGy5kikyUo). Not tasks: no tick, never past due.
   Shared by Tasks (the Reminders button in Routine) and the Crew app (the morning pop-up and its orange icon at the top).
   settings.reminderTime 'HH:MM' = when the pop-up comes, 07:00 until changed.
   Saved in the farm's Tasks file as settings.reminders = { <id>: { n, t, on, show, from, to, btn, own, mine } }, an object so
   two devices changing different reminders both keep their change. Never saved yet = the two starting reminders.
     n order · t words · on · show 'walk' | 'day' · from bird age · to bird age, or null until the batch ends
     btn '' | 'report' · own: the manager can take it · mine: the day (YYYY-MM-DD) the manager is doing it */
(function(){
  const DEF = {
    pan: { n: 1, t: 'Shake the first feeder pan in every shed to start the feed line', on: true, show: 'walk', from: 0, to: null, btn: '', own: true, mine: '' },
    breakdown: { n: 2, t: 'Report any breakdown you see', on: true, show: 'walk', from: 0, to: null, btn: 'report', own: false, mine: '' }
  };
  // the starting reminders in the crew's language, as long as the manager hasn't changed the words
  const TR = {
    pan: { es: 'Sacude el primer plato del comedero en cada galpón para arrancar la línea de alimento', tl: 'Alugin ang unang feeder pan sa bawat shed para umandar ang feed line', id: 'Goyangkan pan pakan pertama di setiap kandang agar jalur pakan menyala' },
    breakdown: { es: 'Reporta cualquier avería que veas', tl: 'I-report ang anumang sirang makita mo', id: 'Laporkan kerusakan apa pun yang kamu lihat' }
  };
  const day = k=>{ const [y, m, d] = String(k).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const map = s=> s && s.reminders && typeof s.reminders === 'object' && !Array.isArray(s.reminders) ? s.reminders : DEF;
  function list(settings){
    const m = map(settings);
    return Object.keys(m).filter(id=> m[id] && m[id].t).map(id=> Object.assign({ id }, m[id])).sort((a, b)=> (a.n || 0) - (b.n || 0) || a.id.localeCompare(b.id));
  }
  // Bird ages on the farm today, one for each batch with birds. The last clean-out day has none: they were caught the evening before.
  function ages(batches, today){
    return (batches || []).filter(b=>{ if(!b || !b.start || b.start > today) return false;
      const ends = (b.sheds || []).map(s=> s.closed || s.cleanout || '').filter(Boolean).sort(), end = ends.pop() || b.end; return !!end && end > today; }).map(b=> day(today) - day(b.start));
  }
  const inAge = (r, a)=> a.some(x=> x >= (Number(r.from) || 0) && (r.to == null || r.to === '' || x <= Number(r.to)));
  function forToday(settings, batches, today){ const a = ages(batches, today); return list(settings).filter(r=> r.on !== false && inAge(r, a)); }
  function text(r, lang){ return DEF[r.id] && DEF[r.id].t === r.t && TR[r.id][lang] || r.t; }
  const svg = d=> `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = { warn: svg('<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>'), pan: svg('<path d="M12 3v7M5 10h14M4 14h16l-2 6H6zM8 10l-2 4M16 10l2 4"/>'), bell: svg('<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20h4"/>'),
    cam: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'), who: svg('<circle cx="12" cy="8" r="4"/><path d="M5 20c1-4 4-5 7-5s6 1 7 5"/>'), pen: svg('<path d="M4 20l1-5L16 4l4 4L9 19z"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'), fold: svg('<path d="M6 15l6-6 6 6"/>') };
  IC.alarm = svg('<circle cx="12" cy="13" r="7"/><path d="M12 9v4l3 2M5 4L3 6M19 4l2 2"/>'); IC.x = svg('<path d="M6 6l12 12M18 6L6 18"/>');
  const time = s=> s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.reminderTime || '') ? s.reminderTime : '07:00';
  const icon = r=> r.btn === 'report' ? IC.warn : r.id === 'pan' ? IC.pan : IC.bell;
  window.PWReminders = { DEF, map, list, ages, inAge, forToday, text, time, IC, icon };
})();
