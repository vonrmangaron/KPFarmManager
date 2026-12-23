// ── Report a problem: one form for the crew and the manager (2026-12-23, approved mockup Aq4xFqeMDGX6ti6BAQtf75) ──
// The user: 'when using a phone to do a report takes a lot of step … make it faster in reporting and upload photos fast'
// and 'a visual representation of the shed and crew can just click on it where exactly it is'.
// Report opens the camera; then tap the shed on the farm, the problem, the spot in the shed, Send. Each photo is made
// small and sent as soon as it is taken, not when Send is tapped. The app that opens it does the saving (opts.onSave,
// opts.onPhoto): the Crew app, and Tasks (also for ProdWise's bottom bar). Shared like readings.js.
// report.spot = { k, i, s, d, x, y }: what and where on the shed drawing; its words also start the report's note.
(function(){
  const esc = s=> String(s == null ? '' : s).replace(/[&<>"']/g, c=> ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const MAX_PHOTOS = 3;
  // rt: what a new one becomes for the manager (a task today, or a repair job)
  const TYPES = [['feedSpill','Feed Spill','task'],['waterLeak','Water Leak'],['feederLine','Feeder Line'],['fan','Fan'],['heater','Heater'],['coolPads','Cool Pads'],['door','Door'],['popDoor','Pop Door'],['perch','Perch'],['shadeSail','Shade Sail'],['domeHut','Dome Hut'],['fence','Fence or Gate'],['lighting','Lights'],['dirty','Dirty or Rubbish','task']]
    .map(([id, name, rt])=> ({ id, name, k: id, rt: rt || 'repair' }));
  // which part of the shed drawing a problem is on (by the type's id, so it still works after a rename)
  const PART = { feedSpill:'feed', feederLine:'feed', waterLeak:'water', fan:'fan', heater:'heat', coolPads:'pad', door:'door', popDoor:'pop', shadeSail:'range', domeHut:'range', fence:'range' };
  const COL = { feed:'#C8402F', water:'#2F6BD8', fan:'#6E55D3', heat:'#C2410C', pad:'#1F7F98', door:'#8A5300', pop:'#8A5300', range:'#0F7F6B' };

  // ---------- words ----------
  const T = {
    en: { title:'Report a problem', where:'Where is it?', what:"What's wrong?", more:'Anything to add?', shed:'Shed {n}', allSheds:'All sheds', elsewhere:'Somewhere else', front:'Front', rear:'Rear', frontRoad:'Front road', rearRoad:'Rear road', control:'Control',
      silos:'Silos {n}', silosTo:'Silos {a} to {b}', office:'Office', tanks:'Water tanks', gen:'Generator', gas:'Gas tanks', other:'Other',
      note:'Add a note (optional)', noteOther:'What is it?', noteWhere:'Where is it?', name:'Your name', from:'From {n}', change:'Change', urgent:'Urgent', send:'Send', sendNoSpot:'Send without a spot', sending:'Sending…', needName:'Type your name', needNote:'Say what it is', needWhere:'Say where it is',
      photo:'Take a photo', another:'Another photo', gallery:'Photo library', addPhoto:'Add a photo', skip:'Skip, no photo', photos:'Photos', remove:'Remove this photo', badPhoto:"This phone couldn't read that photo. Take it again.", close:'Close', chPlace:'Change the place', chType:'Change the problem', tapMap:'Tap the exact spot in or around the shed',
      drop:'Throw this report away?', keep:'Keep it', throwAway:'Throw away', sent:'Sent', sentNote:'The manager can see it now.', sentPhoto:'The manager can see it now, with your photo.', sentWait:"No signal. It sends by itself when there is one.", photoWait:'The photo sends by itself when there is signal.', failed:"Couldn't save it. Try again.", again:'Another problem', againAt:'Another problem, {w}', done:'Done',
      tap:{ feed:'Tap the feeder line', water:'Tap the water line', fan:'Tap the fan', heat:'Tap the heater', pad:'Tap the cool pads', door:'Tap the door', pop:'Tap the pop door', range:'Tap the side of the range', any:'Tap the spot' },
      d:{ f:'front', m:'middle', r:'rear' }, side:{ L:'Left', R:'Right' }, h:{ l:'left', c:'centre', r:'right' },
      sp:{ feed:'Feeder line {i}, {d}', water:'Water line {i}, {d}', tf:'Tunnel fan {i}', stf:'Stepless front', str:'Stepless rear', sf:'Side fan front {i}', sr:'Side fan rear {i}', heat:'Heater {i}', pad:'{s} cool pads', rdoor:'Rear door', cdoor:'Control room door', pop:'{s} pop doors, {d}', range:'{s} range, {d}', ctl:'Control room', in:'Inside, {d} {h}' },
      ty:{ feedSpill:'Feed spill', waterLeak:'Water leak', feederLine:'Feeder line', fan:'Fan', heater:'Heater', coolPads:'Cool pads', door:'Door', popDoor:'Pop door', perch:'Perch', shadeSail:'Shade sail', domeHut:'Dome hut', fence:'Fence or gate', lighting:'Lights', dirty:'Dirty or rubbish' } },
    es: { title:'Reportar un problema', where:'¿Dónde está?', what:'¿Qué pasa?', more:'¿Algo más?', shed:'Galpón {n}', allSheds:'Todos los galpones', elsewhere:'Otro lugar', front:'Frente', rear:'Fondo', frontRoad:'Camino del frente', rearRoad:'Camino del fondo', control:'Control',
      silos:'Silos {n}', silosTo:'Silos {a} a {b}', office:'Oficina', tanks:'Tanques agua', gen:'Generador', gas:'Tanques gas', other:'Otro',
      note:'Agrega una nota (opcional)', noteOther:'¿Qué es?', noteWhere:'¿Dónde está?', name:'Tu nombre', from:'De {n}', change:'Cambiar', urgent:'Urgente', send:'Enviar', sendNoSpot:'Enviar sin el lugar', sending:'Enviando…', needName:'Escribe tu nombre', needNote:'Di qué es', needWhere:'Di dónde está',
      photo:'Tomar foto', another:'Otra foto', gallery:'Galería de fotos', addPhoto:'Agrega una foto', skip:'Saltar, sin foto', photos:'Fotos', remove:'Quitar esta foto', badPhoto:'No se pudo leer esa foto. Tómala otra vez.', close:'Cerrar', chPlace:'Cambiar el lugar', chType:'Cambiar el problema', tapMap:'Toca el lugar exacto en el galpón o alrededor',
      drop:'¿Borrar este reporte?', keep:'Seguir', throwAway:'Borrar', sent:'Enviado', sentNote:'El encargado ya lo puede ver.', sentPhoto:'El encargado ya lo puede ver, con tu foto.', sentWait:'Sin señal. Se envía solo cuando haya.', photoWait:'La foto se envía sola cuando haya señal.', failed:'No se pudo guardar. Intenta otra vez.', again:'Otro problema', againAt:'Otro problema, {w}', done:'Listo',
      tap:{ feed:'Toca la línea de comederos', water:'Toca la línea de agua', fan:'Toca el ventilador', heat:'Toca el calentador', pad:'Toca los paneles', door:'Toca la puerta', pop:'Toca la trampilla', range:'Toca el lado del campo', any:'Toca el lugar' },
      d:{ f:'frente', m:'medio', r:'fondo' }, side:{ L:'izquierda', R:'derecha' }, h:{ l:'izquierda', c:'centro', r:'derecha' },
      sp:{ feed:'Línea de comederos {i}, {d}', water:'Línea de agua {i}, {d}', tf:'Ventilador de túnel {i}', stf:'Stepless del frente', str:'Stepless del fondo', sf:'Ventilador lateral del frente {i}', sr:'Ventilador lateral del fondo {i}', heat:'Calentador {i}', pad:'Paneles de la {s}', rdoor:'Puerta del fondo', cdoor:'Puerta del cuarto de control', pop:'Trampillas de la {s}, {d}', range:'Campo de la {s}, {d}', ctl:'Cuarto de control', in:'Adentro, {d} {h}' },
      ty:{ feedSpill:'Alimento derramado', waterLeak:'Fuga de agua', feederLine:'Línea de comederos', fan:'Ventilador', heater:'Calentador', coolPads:'Paneles de enfriamiento', door:'Puerta', popDoor:'Trampilla', perch:'Percha', shadeSail:'Malla de sombra', domeHut:'Refugio domo', fence:'Cerca o portón', lighting:'Luces', dirty:'Sucio o basura' } },
    tl: { title:'Mag-report ng problema', where:'Saan ito?', what:'Ano ang problema?', more:'May idadagdag ka?', shed:'Shed {n}', allSheds:'Lahat ng shed', elsewhere:'Ibang lugar', front:'Harap', rear:'Likod', frontRoad:'Daan sa harap', rearRoad:'Daan sa likod', control:'Control',
      silos:'Silo {n}', silosTo:'Silo {a} hanggang {b}', office:'Opisina', tanks:'Tangke ng tubig', gen:'Generator', gas:'Tangke ng gas', other:'Iba pa',
      note:'Magdagdag ng note (opsyonal)', noteOther:'Ano ito?', noteWhere:'Saan ito?', name:'Pangalan mo', from:'Mula kay {n}', change:'Palitan', urgent:'Apurahan', send:'Ipadala', sendNoSpot:'Ipadala nang walang puwesto', sending:'Ipinapadala…', needName:'I-type ang pangalan mo', needNote:'Sabihin kung ano', needWhere:'Sabihin kung saan',
      photo:'Kumuha ng litrato', another:'Isa pang litrato', gallery:'Photo library', addPhoto:'Magdagdag ng litrato', skip:'Laktawan, walang litrato', photos:'Mga litrato', remove:'Alisin ang litratong ito', badPhoto:'Hindi mabasa ang litrato. Kumuha ulit.', close:'Isara', chPlace:'Palitan ang lugar', chType:'Palitan ang problema', tapMap:'I-tap ang eksaktong puwesto sa loob o paligid ng shed',
      drop:'Itapon ang report na ito?', keep:'Ituloy', throwAway:'Itapon', sent:'Naipadala', sentNote:'Makikita na ito ng manager.', sentPhoto:'Makikita na ito ng manager, kasama ang litrato mo.', sentWait:'Walang signal. Kusa itong ipapadala kapag mayroon na.', photoWait:'Kusang ipapadala ang litrato kapag may signal.', failed:'Hindi na-save. Subukan ulit.', again:'Isa pang problema', againAt:'Isa pang problema, {w}', done:'Tapos',
      tap:{ feed:'I-tap ang feeder line', water:'I-tap ang linya ng tubig', fan:'I-tap ang bentilador', heat:'I-tap ang heater', pad:'I-tap ang cool pads', door:'I-tap ang pinto', pop:'I-tap ang pop door', range:'I-tap ang gilid ng range', any:'I-tap ang puwesto' },
      d:{ f:'harap', m:'gitna', r:'likod' }, side:{ L:'kaliwa', R:'kanan' }, h:{ l:'kaliwa', c:'gitna', r:'kanan' },
      sp:{ feed:'Feeder line {i}, {d}', water:'Linya ng tubig {i}, {d}', tf:'Tunnel fan {i}', stf:'Stepless sa harap', str:'Stepless sa likod', sf:'Side fan sa harap {i}', sr:'Side fan sa likod {i}', heat:'Heater {i}', pad:'Cool pads sa {s}', rdoor:'Pinto sa likod', cdoor:'Pinto ng control room', pop:'Pop door sa {s}, {d}', range:'Range sa {s}, {d}', ctl:'Control room', in:'Sa loob, {d} {h}' },
      ty:{ feedSpill:'Natapong pakain', waterLeak:'Tagas ng tubig', feederLine:'Feeder line', fan:'Bentilador', heater:'Heater', coolPads:'Cool pads', door:'Pinto', popDoor:'Pop door', perch:'Perch (dapuan)', shadeSail:'Shade sail', domeHut:'Dome hut', fence:'Bakod o gate', lighting:'Ilaw', dirty:'Marumi o basura' } },
    id: { title:'Lapor masalah', where:'Di mana?', what:'Apa masalahnya?', more:'Ada tambahan?', shed:'Kandang {n}', allSheds:'Semua kandang', elsewhere:'Tempat lain', front:'Depan', rear:'Belakang', frontRoad:'Jalan depan', rearRoad:'Jalan belakang', control:'Kontrol',
      silos:'Silo {n}', silosTo:'Silo {a} sampai {b}', office:'Kantor', tanks:'Tangki air', gen:'Genset', gas:'Tangki gas', other:'Lainnya',
      note:'Tambah catatan (opsional)', noteOther:'Apa itu?', noteWhere:'Di mana?', name:'Nama Anda', from:'Dari {n}', change:'Ganti', urgent:'Mendesak', send:'Kirim', sendNoSpot:'Kirim tanpa titik', sending:'Mengirim…', needName:'Ketik nama Anda', needNote:'Tulis apa itu', needWhere:'Tulis di mana',
      photo:'Ambil foto', another:'Foto lain', gallery:'Galeri foto', addPhoto:'Tambah foto', skip:'Lewati, tanpa foto', photos:'Foto', remove:'Hapus foto ini', badPhoto:'Foto tidak bisa dibaca. Ambil lagi.', close:'Tutup', chPlace:'Ganti tempat', chType:'Ganti masalah', tapMap:'Ketuk titik persis di dalam atau sekitar kandang',
      drop:'Buang laporan ini?', keep:'Lanjutkan', throwAway:'Buang', sent:'Terkirim', sentNote:'Manajer sudah bisa melihatnya.', sentPhoto:'Manajer sudah bisa melihatnya, dengan foto Anda.', sentWait:'Tidak ada sinyal. Terkirim sendiri saat ada sinyal.', photoWait:'Foto terkirim sendiri saat ada sinyal.', failed:'Tidak tersimpan. Coba lagi.', again:'Masalah lain', againAt:'Masalah lain, {w}', done:'Selesai',
      tap:{ feed:'Ketuk jalur pakan', water:'Ketuk jalur air', fan:'Ketuk kipas', heat:'Ketuk pemanas', pad:'Ketuk cool pad', door:'Ketuk pintu', pop:'Ketuk pop door', range:'Ketuk sisi area luar', any:'Ketuk titiknya' },
      d:{ f:'depan', m:'tengah', r:'belakang' }, side:{ L:'kiri', R:'kanan' }, h:{ l:'kiri', c:'tengah', r:'kanan' },
      sp:{ feed:'Jalur pakan {i}, {d}', water:'Jalur air {i}, {d}', tf:'Kipas tunnel {i}', stf:'Stepless depan', str:'Stepless belakang', sf:'Kipas samping depan {i}', sr:'Kipas samping belakang {i}', heat:'Pemanas {i}', pad:'Cool pad {s}', rdoor:'Pintu belakang', cdoor:'Pintu ruang kontrol', pop:'Pop door {s}, {d}', range:'Area luar {s}, {d}', ctl:'Ruang kontrol', in:'Di dalam, {d} {h}' },
      ty:{ feedSpill:'Pakan tumpah', waterLeak:'Air bocor', feederLine:'Jalur pakan', fan:'Kipas', heater:'Pemanas', coolPads:'Cool pad', door:'Pintu', popDoor:'Pop door', perch:'Tenggeran', shadeSail:'Jaring peneduh', domeHut:'Pondok kubah', fence:'Pagar atau gerbang', lighting:'Lampu', dirty:'Kotor atau sampah' } }
  };
  const L = lang=> T[lang] || T.en;
  const fill = (s, o)=> String(s).replace(/\{(\w+)\}/g, (m, k)=> o[k] == null ? '' : o[k]);
  function typeLabel(p, lang){ return (p && p.k && L(lang).ty[p.k]) || (p && p.name) || ''; }
  function spotText(sp, lang){ if(!sp || !sp.k) return ''; const w = L(lang), f = w.sp[sp.k]; if(!f) return '';
    const s = fill(f, { i: sp.i, d: w.d[sp.d], s: w.side[sp.s], h: w.h[sp.h] }); return s.charAt(0).toUpperCase() + s.slice(1); }
  // place = { shed:'3' } or { loc:key }. Saved in English; shown in the worker's language.
  function placeText(p, lang){ if(!p) return ''; const w = L(lang); if(p.shed) return fill(w.shed, { n: p.shed });
    const m = /^silos(\d)$/.exec(p.loc); if(m){ const a = m[1] * 3 - 2; return fill(w.silosTo, { a, b: a + 2 }); }
    return w[p.loc] || p.loc; }
  const savedPlace = p=> p.shed ? '' : p.loc === 'elsewhere' ? 'Around the farm' : p.loc === 'gen' ? 'Generator shed' : placeText(p, 'en');

  // ---------- the shed drawing (358 × 506; from the shed's own fan panel) ----------
  // Sheds in a pair mirror each other: drawn as the panel shows it (control room on the right), flipped for even sheds.
  function layout(part, flip){
    const m = x=> flip ? 358 - x : x, o = (k, sp, x, y, w, h, t)=> ({ k, sp, x: m(x), y, w, h, t });
    // 4 feeder and 6 water lines (the user, 2026-12-23), each feeder line between two water lines
    const line = (k, xs)=> xs.map((x, i)=> ({ k, i: i + 1, x }));
    const fan = (sp, x, y, t)=> o('fan', sp, x, y, x === 52 || x === 306 ? 32 : 27, 25, t), heat = (n, x, y, w)=> o('heat', { k:'heat', i:'H' + n }, x, y, w, 25, 'H' + n);
    const S = v=> flip ? (v === 'L' ? 'R' : 'L') : v;
    return { m, part, F: line('feed', [103, 145, 213, 255]), W: line('water', [82, 124, 166, 192, 234, 276]), O: [
      fan({ k:'stf' }, 98, 36, 'ST'), fan({ k:'sf', i:1 }, 224, 36, 'F1'), fan({ k:'sf', i:2 }, 52, 134, 'F2'), fan({ k:'sr', i:1 }, 52, 250, 'R1'), fan({ k:'str' }, 166, 450, 'ST'),
      ...[1,2,3,4,5].map(i=> fan({ k:'tf', i:'TF' + i }, 306, 289 + (i - 1) * 31, 'TF' + i)), fan({ k:'tf', i:'TF6' }, 212, 450, 'TF6'),
      ...[7,8,9].map((n, i)=> fan({ k:'tf', i:'TF' + n }, 138 - i * 28, 450, 'TF' + n)), ...[10,11,12,13].map((n, i)=> fan({ k:'tf', i:'TF' + n }, 52, 413 - i * 31, 'TF' + n)),
      heat(1, 272, 36, 27), ...[2,3,4,5,6].map((n, i)=> heat(n, 306, 134 + i * 31, 32)),
      o('pad', { k:'pad', s: S('L') }, 54, 86, 28, 60, ''), o('pad', { k:'pad', s: S('R') }, 304, 86, 28, 60, ''),
      o('door', { k:'rdoor' }, 189, 431, 20, 12, ''), o('door', { k:'cdoor' }, 258, 470, 28, 10, '')] };
  }
  const isEven = shed=> Number(shed) % 2 === 0;
  function spotAt(part, x, y, flip){
    const Y = layout(part, flip), d = y < 180 ? 'f' : y < 305 ? 'm' : 'r', s = x < 179 ? 'L' : 'R', yy = Math.max(60, Math.min(425, y));
    const at = (sp, X, YY)=> Object.assign({}, sp, { x: Math.round(X), y: Math.round(YY) });
    if(part === 'feed' || part === 'water'){ const b = (part === 'feed' ? Y.F : Y.W).reduce((p, o)=> Math.abs(o.x - x) < Math.abs(p.x - x) ? o : p); return at({ k: part, i: b.i, d }, b.x, Math.max(66, Math.min(420, y))); }
    if(part === 'pop') return at({ k:'pop', s, d }, s === 'L' ? 70 : 288, yy);
    if(part === 'range') return at({ k:'range', s, d }, s === 'L' ? 18 : 340, yy);
    if(part){ const b = Y.O.filter(o=> o.k === part).reduce((p, o)=> Math.hypot(o.x - x, o.y - y) < Math.hypot(p.x - x, p.y - y) ? o : p); return at(b.sp, b.x, b.y); }
    if(y > 430 && Math.abs(x - Y.m(258)) < 32) return at({ k:'ctl' }, x, y);
    if(x < 38 || x > 320) return at({ k:'range', s, d }, x, y);
    return at({ k:'in', d, h: x < 142 ? 'l' : x > 216 ? 'r' : 'c' }, x, y);
  }
  const PIN = (x, y)=> `<g transform="translate(${x - 18} ${y - 43})" pointer-events="none"><path d="M18 43C8 30 3 24 3 16a15 15 0 0 1 30 0c0 8-5 14-15 27z" fill="#16191B" stroke="#fff" stroke-width="2"/><circle cx="18" cy="16" r="6" fill="#F0A21A"/></g>`;
  const FT = 'font-family="Inter, sans-serif" font-weight="700" text-anchor="middle"';
  function shedSvg(shed, part, sp, o){
    o = o || {}; const lang = o.lang, w = L(lang), flip = isEven(shed), Y = layout(part, flip), dark = !!o.dark, tap = !!o.tap;
    const c = dark ? { range:'#1D3A2C', ink:'#CFE6D2', floor:'#2B2A2A', wall:'#8794AE', tx:'#E8EDF7' } : { range:'#C5DBB2', ink:'#2F4A22', floor:'#F6ECD9', wall:'#6D767B', tx:'#16191B' };
    const op = k=> !part || part === k ? 1 : .2, R = (cx, cy, wd, h, a)=> `<rect x="${cx - wd / 2}" y="${cy - h / 2}" width="${wd}" height="${h}" ${a}/>`;
    const tri = [84, 126, 168, 210, 252, 294, 336, 378, 414];
    let g = `<rect width="358" height="506" rx="12" fill="${c.range}"/>`;
    g += tri.map(y=> `<path d="M31 ${y - 13}V${y + 13}L5 ${y + 3}zM327 ${y - 13}V${y + 13}L353 ${y + 3}z" fill="${COL.range}" opacity="${op('range')}"/>`).join('');
    g += R(179, 243, 215, 371, `fill="${c.floor}" stroke="${c.wall}" stroke-width="3"`) + R(Y.m(258), 451, 58, 41, `fill="${c.floor}" stroke="${c.wall}" stroke-width="3"`) + `<text x="${Y.m(258)}" y="455" font-size="12" fill="${c.tx}" ${FT}>${esc(w.control)}</text>`;
    g += tri.map(y=> [70, 288].map(x=> R(x, y, 7, 22, `rx="2" fill="${COL.pop}" opacity="${op('pop')}"`)).join('')).join('');
    const lines = a=> a.map(l=> { const on = sp && sp.k === l.k && sp.i === l.i;
      return R(l.x, 243, on ? 10 : 5, 354, `rx="2.5" fill="${COL[l.k]}" opacity="${op(l.k)}"`) + (part === l.k ? `<g${tap ? ` class="rf-hit" tabindex="0" role="button" data-rf-at="${l.x},243"` : ''}><title>${esc(spotText({ k:l.k, i:l.i, d:'m' }, lang).replace(/,[^,]*$/, ''))}</title>${R(l.x, 78, 24, 26, `rx="12" fill="${COL[l.k]}"`)}<text x="${l.x}" y="83" font-size="14" fill="#fff" ${FT}>${l.i}</text></g>` : ''); }).join('');
    g += part === 'feed' ? lines(Y.W) + lines(Y.F) : lines(Y.F) + lines(Y.W);
    g += Y.O.map(b=> { const on = sp && sp.k === b.sp.k && sp.i === b.sp.i && sp.s === b.sp.s, want = part === b.k;
      return `<g opacity="${op(b.k)}"${tap && want ? ` class="rf-hit" tabindex="0" role="button" data-rf-at="${b.x},${b.y}"` : ''}><title>${esc(spotText(b.sp, lang))}</title>${R(b.x, b.y, b.w, b.h, `rx="5" fill="${on ? '#F0A21A' : COL[b.k]}"`)}${b.t && (want || !part) ? `<text x="${b.x}" y="${b.y + 4}" font-size="12" fill="${on ? '#16191B' : '#fff'}" ${FT}>${b.t}</text>` : ''}</g>`; }).join('');
    g += `<text x="179" y="17" font-size="13" fill="${c.ink}" ${FT}>${esc(w.front)}</text><text x="179" y="497" font-size="13" fill="${c.ink}" ${FT}>${esc(w.rear)}</text>`;
    // fans and heaters light up themselves; a pin would cover their label
    if(sp && sp.x != null && !(/^(tf|stf|str|sf|sr|heat)$/.test(sp.k) && part)) g += PIN(sp.x, sp.y);
    return `<svg class="rf-map" viewBox="0 0 358 506" ${tap ? `data-rf-shed aria-label="${esc(w.tapMap)}"` : `role="img" aria-label="${esc(placeText({ shed }, lang) + (sp ? ', ' + spotText(sp, lang) : ''))}"`}>${g}</svg>`;
  }
  // for the report's own page: the shed with its pin
  function mapHtml(report, o){ const sp = report && report.spot; if(!sp || sp.x == null || !report.shed) return '';
    const part = /^(tf|stf|str|sf|sr)$/.test(sp.k) ? 'fan' : /door$/.test(sp.k) ? 'door' : sp.k === 'in' || sp.k === 'ctl' ? null : sp.k;
    return shedSvg(report.shed, part, sp, o); }

  // ---------- the farm from above ----------
  function farmSvg(lang){
    const w = L(lang), cx = [0,1,2,3,4,5,6,7].map(i=> 24 + 44.3 * i), g = [];
    g.push('<rect width="358" height="548" rx="12" fill="#A9C48F"/><rect y="8" width="358" height="28" fill="#CF9468"/><rect y="376" width="358" height="30" fill="#CF9468"/><path d="M0 406h358v130a12 12 0 0 1-12 12H12a12 12 0 0 1-12-12z" fill="#DCC49A"/>');
    const hit = (p, x, y, wd, h, inner)=> `<g class="rf-hit" tabindex="0" role="button" data-rf-place="${esc(JSON.stringify(p))}" aria-label="${esc(placeText(p, lang))}"><title>${esc(placeText(p, lang))}</title>${inner}<rect class="rf-ring" x="${x}" y="${y}" width="${wd}" height="${h}" rx="6" fill="#000" fill-opacity="0"/></g>`;
    cx.forEach((x, i)=> { if(i < 7) (i % 2 === 0 ? [190,238,286,334] : [150,202,254,306,346]).forEach(y=> g.push(`<rect x="${(x + 18.6).toFixed(1)}" y="${y}" width="7" height="10" rx="3" fill="#169A82"/>`)); });
    cx.forEach((x, i)=> { const p = `M${(x - 17).toFixed(1)} 104h34v52h-3v212h-28V156h-3z`;
      g.push(hit({ shed: String(i + 1) }, (x - 22).toFixed(1), 100, 44, 276, `<path d="${p}" fill="#EEF2F3" stroke="#7A8288" stroke-width="1.5"/><path d="M${x.toFixed(1)} 104v264" stroke="#C3CBCF" stroke-width="1.5"/><rect x="${(i % 2 === 0 ? x + 4 : x - 14).toFixed(1)}" y="358" width="10" height="16" fill="#5F6F62"/><text x="${x.toFixed(1)}" y="247" font-family="Sora, sans-serif" font-weight="700" font-size="22" text-anchor="middle" fill="#16191B">${i + 1}</text>`)); });
    for(let k = 0; k < 4; k++){ const m = (cx[2 * k] + cx[2 * k + 1]) / 2, a = k * 3 + 1;
      g.push(hit({ loc:'silos' + (k + 1) }, (m - 42).toFixed(1), 42, 84, 57, [-1,0,1].map(j=> `<circle cx="${(m + j * 17).toFixed(1)}" cy="64" r="8" fill="#F7F9F9" stroke="#6D767B" stroke-width="2"/><circle cx="${(m + j * 17).toFixed(1)}" cy="64" r="2.5" fill="#6D767B"/>`).join('') + `<text x="${m.toFixed(1)}" y="92" font-size="12" fill="#16191B" ${FT}>${a}-${a + 2}</text>`)); }
    const lab = (x, t)=> `<text x="${x}" y="496" font-size="11.5" fill="#16191B" ${FT}>${esc(t)}</text>`;
    g.push(hit({ loc:'office' }, 2, 418, 84, 88, '<path d="M20 440h46v30H20z" fill="#5F7566"/><path d="M20 455h46" stroke="#8FA396" stroke-width="2"/>' + lab(43, w.office)));
    g.push(hit({ loc:'tanks' }, 88, 418, 90, 88, '<circle cx="117" cy="452" r="17" fill="#E9EEF0" stroke="#6D767B" stroke-width="2"/><circle cx="150" cy="462" r="17" fill="#E9EEF0" stroke="#6D767B" stroke-width="2"/>' + lab(133, w.tanks)));
    g.push(hit({ loc:'gen' }, 181, 418, 86, 88, '<path d="M201 438h24v22h-24zM222 450h26v24h-26z" fill="#5F7566"/>' + lab(224, w.gen)));
    g.push(hit({ loc:'gas' }, 270, 418, 86, 88, '<rect x="288" y="440" width="54" height="36" rx="3" fill="#C9CFCB"/>' + [292,304,316,328].map(x=> `<rect x="${x}" y="444" width="9" height="28" rx="4.5" fill="#fff" stroke="#6D767B" stroke-width="1.5"/>`).join('') + lab(313, w.gas)));
    g.push(`<text x="179" y="27" font-size="13" fill="#16191B" pointer-events="none" ${FT}>${esc(w.frontRoad)}</text><text x="179" y="396" font-size="13" fill="#16191B" pointer-events="none" ${FT}>${esc(w.rearRoad)}</text>`);
    return `<svg class="rf-map" viewBox="0 0 358 548" role="group" aria-label="${esc(w.where)}">${g.join('')}</svg>`;
  }

  // for the report's own page when there is no spot in a shed: the farm from above with a pin on the place
  function farmHtml(report){
    if(!report || !drawnFarm(report.shed)) return '';
    const loc = String(report.location || ''), sl = /^Silos (\d+)/.exec(loc), at = report.shed ? [24 + 44.3 * (report.shed - 1), 222]
      : sl ? [24 + 44.3 * (Math.floor((sl[1] - 1) / 3) * 2 + .5), 62] : ({ [T.en.office]: [43, 452], [T.en.tanks]: [133, 456], 'Generator shed': [224, 452], [T.en.gas]: [315, 456] })[loc];
    if(!at || !(at[0] < 358)) return '';
    return farmSvg('en').replace(/ (tabindex|role|data-rf-place|aria-label|class)="[^"]*"/g, '').replace('<svg', `<svg class="rf-map" role="img" aria-label="${esc((report.shed ? 'Shed ' + report.shed : loc) + ' on the farm')}"`).replace('</svg>', PIN(at[0], at[1]) + '</svg>');
  }
  const drawnFarm = shed=> !shed || (+shed >= 1 && +shed <= 8);

  // ---------- photos: a JPEG of about 150–300 KB (the photo server takes JPEG only, at most 800 KB) ----------
  function shrink(file){
    return new Promise((resolve, reject)=>{
      const img = new Image(), src = URL.createObjectURL(file);
      img.onload = async ()=>{
        URL.revokeObjectURL(src);
        const enc = (side, q)=> new Promise(res=>{ const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob(b=> res(b), 'image/jpeg', q); });
        try{ let b = await enc(1280, 0.72); if(b && b.size > 600 * 1024) b = await enc(1024, 0.6); if(b && b.size > 780 * 1024) b = await enc(800, 0.5); b ? resolve(b) : reject(new Error('shrink failed')); }catch(e){ reject(e); }
      };
      img.onerror = ()=>{ URL.revokeObjectURL(src); reject(new Error('read failed')); };
      img.src = src;
    });
  }

  // ---------- the form ----------
  const ic = (p, s)=> `<svg width="${s || 24}" height="${s || 24}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = { x:'<path d="M6 6l12 12M18 6L6 18"/>', cam:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', pic:'<path d="M4 5h16v14H4z"/><path d="M4 16l5-5 4 4 3-3 4 4"/>', pen:'<path d="M5 19h3L18.5 8.5l-3-3L5 16z"/>', ok:'<path d="M5 12.5l4.5 4.5L19 7.5"/>' };
  let opts = null, s = null, root = null, lastFocus = null;
  const newId = ()=> 'rpt-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2, 10));
  const blank = keep=> ({ id: newId(), n: 0, w: keep || null, t: null, sp: null, note: '', u: false, r: null, day: '0', date: '', who: '', photos: [], skip: false, bad: false, ask: false, busy: false, err: '', sent: null, editName: false });
  const lang = ()=> opts.lang || 'en', isMgr = ()=> opts.who === 'manager';
  const typeOf = ()=> (opts.types || TYPES).find(p=> p.name === s.t) || null;
  const partOf = ()=> { const p = typeOf(); return p ? PART[p.id] || PART[p.k] || null : null; };
  const route = ()=> s.r || (opts.routeFor && s.t ? opts.routeFor(s.t) : (typeOf() || {}).rt) || 'repair';
  // the farm drawing is of an 8-shed farm; another size gets plain shed buttons
  const drawFarm = ()=> !opts.sheds || !opts.sheds.length || opts.sheds.every(n=> +n >= 1 && +n <= 8);
  function missing(){ const w = L(lang()), note = s.note.trim(), pics = s.photos.length;
    if(!s.w || !s.t) return w.where;
    if(s.t === 'Other' && !note && !pics) return w.needNote;
    if(s.w.loc === 'elsewhere' && !note && !pics) return w.needWhere;
    if(!String(opts.name || '').trim()) return w.needName; return ''; }

  function css(){
    if(document.getElementById('rfCss')) return; const st = document.createElement('style'); st.id = 'rfCss';
    st.textContent = `#rfRoot{--bg:#F4F5F2;--card:#fff;--ink:#16191B;--mut:#586066;--line:#E2E5DF;--line2:#B4BBB3;--link:#8A5300;position:fixed;inset:0;z-index:20000;display:flex;justify-content:center;align-items:stretch;background:rgba(14,21,36,.5);color:var(--ink);font:500 16px/22px Inter,sans-serif;text-align:left;letter-spacing:0}
#rfRoot.dark{--bg:#0E1524;--card:#172135;--ink:#E8EDF7;--mut:#A3AFC7;--line:#26344F;--line2:#4A5B7C;--link:#FFC56B}
#rfRoot *{box-sizing:border-box}
#rfRoot [hidden]{display:none!important}
#rfRoot .rf-win{width:100%;height:100%;background:var(--bg);display:flex;flex-direction:column;overflow:hidden;position:relative}
#rfRoot button{font:700 16px/22px Inter,sans-serif;color:var(--ink);background:var(--card);border:1px solid var(--line2);border-radius:8px;min-height:48px;min-width:0;padding:0 12px;margin:0;cursor:pointer;text-transform:none;letter-spacing:0;box-shadow:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
#rfRoot button:active{transform:scale(.98)}
#rfRoot button:focus-visible,#rfRoot .rf-hit:focus-visible{outline:3px solid #F0A21A;outline-offset:2px}
#rfRoot .rf-hit{cursor:pointer;-webkit-tap-highlight-color:transparent}
#rfRoot .rf-hit:focus{outline:none}#rfRoot .rf-hit:focus-visible .rf-ring{stroke:#16191B;stroke-width:3}
#rfRoot .rf-hit:active .rf-ring{fill:#F0A21A;fill-opacity:.45}
#rfRoot .rf-head{flex:none;display:flex;align-items:center;gap:4px;padding:0 8px;min-height:56px;padding-top:env(safe-area-inset-top,0px);background:var(--card);border-bottom:1px solid var(--line)}
#rfRoot .rf-head h1{margin:0;flex:1;min-width:0;font:700 18px/24px Sora,sans-serif;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rfRoot .rf-ib{width:48px;height:48px;padding:0;border:0;background:none;display:flex;align-items:center;justify-content:center;flex:none}
#rfRoot .rf-hp{width:44px;height:44px;min-height:44px;padding:0;margin-right:4px;border-radius:8px;overflow:hidden;position:relative;flex:none;display:flex;align-items:center;justify-content:center}
#rfRoot .rf-hp img,#rfRoot .rf-ph img{width:100%;height:100%;object-fit:cover;display:block}
#rfRoot .rf-hp b{position:absolute;right:2px;bottom:2px;min-width:16px;height:16px;border-radius:8px;background:#16191B;color:#fff;font:700 12px/16px Inter,sans-serif;text-align:center}
#rfRoot .rf-body{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:16px;display:flex;flex-direction:column;gap:12px}
#rfRoot .rf-body>*{flex:none}
#rfRoot h2{margin:0;font:700 20px/28px Sora,sans-serif;color:var(--ink)}
#rfRoot .rf-map{display:block;width:100%;height:auto;border-radius:12px;user-select:none;-webkit-user-select:none}
#rfRoot .rf-map[data-rf-shed]{cursor:pointer}
#rfRoot .rf-row{display:flex;gap:8px}#rfRoot .rf-row>button{flex:1}
#rfRoot .rf-chip{display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;font-size:15px;line-height:20px}
#rfRoot .rf-chip svg{color:var(--link);flex:none}
#rfRoot .rf-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#rfRoot .rf-grid button{min-height:56px;padding:4px 8px}
#rfRoot .rf-grid [data-rf-type="Other"]:nth-child(odd){grid-column:1/-1}
#rfRoot .rf-g4{grid-template-columns:repeat(4,minmax(0,1fr))}#rfRoot .rf-g3{grid-template-columns:repeat(3,minmax(0,1fr))}
#rfRoot .rf-g3 button{min-height:48px;font-size:15px}
#rfRoot button.on{background:#F0A21A;border-color:#F0A21A;color:#16191B}
#rfRoot input,#rfRoot select{width:100%;height:48px;border-radius:8px;border:1px solid var(--line2);background:var(--card);color:var(--ink);padding:0 12px;margin:0;font:500 16px/22px Inter,sans-serif;min-width:0;box-shadow:none}
#rfRoot input::placeholder{color:var(--mut);opacity:1}
#rfRoot input:focus,#rfRoot select:focus{outline:3px solid #F0A21A;outline-offset:0}
#rfRoot .rf-big{min-height:88px;border-radius:12px;display:flex;align-items:center;justify-content:center;gap:12px;font-size:18px;line-height:24px}#rfRoot .rf-skip{min-height:56px;background:none}
#rfRoot .rf-photos{display:flex;gap:8px;flex-wrap:wrap}
#rfRoot .rf-ph{width:80px;height:80px;border-radius:8px;overflow:hidden;position:relative;background:var(--line)}
#rfRoot .rf-ph button{position:absolute;top:0;right:0;width:40px;height:40px;min-height:40px;padding:0;border:0;background:none;display:flex;align-items:center;justify-content:center;color:#fff}
#rfRoot .rf-ph button span{width:26px;height:26px;border-radius:13px;background:rgba(22,25,27,.85);display:flex;align-items:center;justify-content:center}
#rfRoot .rf-add{width:104px;height:80px;border-style:dashed;border-width:2px;background:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:13px;line-height:16px;padding:0 4px}
#rfRoot .rf-lbl{font:700 15px/22px Inter,sans-serif}#rfRoot .rf-mut{font:500 14px/20px Inter,sans-serif;color:var(--mut)}
#rfRoot .rf-from{display:flex;align-items:center;gap:4px}#rfRoot .rf-from button{border:0;background:none;color:var(--link);font-size:14px;padding:0 8px}
#rfRoot .rf-bad{color:#C93A27;font-weight:700}#rfRoot.dark .rf-bad{color:#FF9B8A}
#rfRoot .rf-foot{flex:none;display:flex;gap:8px;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));background:var(--card);border-top:1px solid var(--line)}
#rfRoot .rf-foot button{min-height:56px;border-radius:12px;padding:0 16px}
#rfRoot .rf-send{flex:1;background:#F0A21A!important;border-color:#F0A21A!important;color:#16191B!important}
#rfRoot .rf-send[disabled],#rfRoot .rf-send.wait{background:var(--line)!important;border-color:var(--line)!important;color:var(--ink)!important;cursor:default}
#rfRoot .rf-urg.on{background:#C93A27;border-color:#C93A27;color:#fff}
#rfRoot .rf-done{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:16px;overflow-y:auto}
#rfRoot .rf-done i{width:88px;height:88px;border-radius:44px;background:#0F8A75;color:#fff;display:flex;align-items:center;justify-content:center;flex:none}
#rfRoot .rf-done h1{margin:0;font:700 28px/36px Sora,sans-serif;color:var(--ink)}#rfRoot .rf-done b{font:700 17px/24px Inter,sans-serif}
#rfRoot .rf-end{flex:none;display:flex;flex-direction:column;gap:12px;padding:0 16px calc(16px + env(safe-area-inset-bottom,0px))}#rfRoot .rf-end button{min-height:56px;border-radius:12px}
@media (min-width:600px){#rfRoot{align-items:center}#rfRoot .rf-win{width:440px;height:min(900px,94vh);border-radius:16px}}`;
    document.head.appendChild(st);
  }
  function chip(txt, act, tip){ return `<button type="button" class="rf-chip" data-rf="${act}" title="${esc(tip)}" aria-label="${esc(tip + ': ' + txt)}"><span>${esc(txt)}</span>${ic(I.pen, 18)}</button>`; }
  function photosHtml(){ const w = L(lang()); return `<div class="rf-photos">${s.photos.map(p=> `<div class="rf-ph">${p.url ? `<img alt="" src="${p.url}">` : ''}<button type="button" data-rf-rm="${p.id}" aria-label="${esc(w.remove)}" title="${esc(w.remove)}"><span>${ic(I.x, 16)}</span></button></div>`).join('')}${s.photos.length < MAX_PHOTOS ? `<button type="button" class="rf-add" data-rf="cam" title="${esc(s.photos.length ? w.another : w.photo)}">${ic(I.cam)}${esc(s.photos.length ? w.another : w.photo)}</button><button type="button" class="rf-add" data-rf="gal" title="${esc(w.gallery)}">${ic(I.pic)}${esc(w.gallery)}</button>` : ''}</div>`; }
  function headPicHtml(){ const w = L(lang()), p = s.photos[0]; if(photoStep()) return ''; return `<button type="button" class="rf-hp" data-rf="${s.photos.length < MAX_PHOTOS ? 'cam' : 'none'}" aria-label="${esc(p ? w.another : w.photo)}" title="${esc(p ? w.another : w.photo)}">${p ? (p.url ? `<img alt="" src="${p.url}">` : '') + (s.photos.length > 1 ? `<b>${s.photos.length}</b>` : '') : ic(I.cam)}</button>`; }
  function photosOnly(){ const a = root.querySelector('.rf-photos'), b = root.querySelector('.rf-hp'); if(a) a.outerHTML = photosHtml(); if(b) b.outerHTML = headPicHtml(); }
  // First step: the camera opens by itself; closed without a photo, choose again: camera, photo library or no photo
  const photoStep = ()=> !s.photos.length && !s.skip;
  function photoStepHtml(){ const w = L(lang()), b = (a, i, t, c)=> `<button type="button" class="rf-big${c || ''}" data-rf="${a}" title="${esc(t)}">${i ? ic(i, 28) : ''}<span>${esc(t)}</span></button>`;
    return `<h2>${esc(w.addPhoto)}</h2>${s.bad ? `<div class="rf-bad" role="alert">${esc(w.badPhoto)}</div>` : ''}${b('cam', I.cam, w.photo, ' on')}${b('gal', I.pic, w.gallery)}${b('skip', '', w.skip, ' rf-skip')}`; }
  function bodyHtml(){
    if(photoStep()) return photoStepHtml();
    const w = L(lang()), pl = s.w && placeText(s.w, lang()), pt = typeOf(), ty = s.t === 'Other' ? w.other : typeLabel(pt, lang());
    let h = s.w ? `<div class="rf-row">${chip(pl, 'chW', w.chPlace)}${s.t ? chip(ty, 'chT', w.chType) : ''}</div>` : '';
    if(s.bad) h += `<div class="rf-bad" role="alert">${esc(w.badPhoto)}</div>`;
    if(!s.w){
      const b = (p, cls)=> `<button type="button" data-rf-place="${esc(JSON.stringify(p))}" title="${esc(placeText(p, lang()))}"${cls || ''}>${esc(placeText(p, lang()))}</button>`;
      h += `<h2>${esc(w.where)}</h2>`;
      if(opts.near && opts.near.length) h += `<div class="rf-row">${opts.near.map(n=> b({ shed: String(n) }, ' class="on"')).join('')}</div>`;
      h += drawFarm() ? farmSvg(lang()) : `<div class="rf-grid">${opts.sheds.map(n=> b({ shed: String(n) })).join('')}${['office','tanks','gen','gas'].map(k=> b({ loc: k })).join('')}</div>`;
      return h + `<div class="rf-row">${b({ loc:'allSheds' })}${b({ loc:'elsewhere' })}</div>`;
    }
    if(!s.t) return h + `<h2>${esc(w.what)}</h2><div class="rf-grid">${(opts.types || TYPES).map(p=> `<button type="button" data-rf-type="${esc(p.name)}" title="${esc(typeLabel(p, lang()))}">${esc(typeLabel(p, lang()))}</button>`).join('')}<button type="button" data-rf-type="Other" title="${esc(w.other)}">${esc(w.other)}</button></div>`;
    const part = partOf();
    if(s.w.shed) h += `<h2 aria-live="polite">${esc(s.sp ? spotText(s.sp, lang()) : w.tap[part || 'any'])}</h2>${shedSvg(s.w.shed, part, s.sp, { lang: lang(), dark: opts.dark, tap: true })}`;
    else h += `<h2>${esc(w.more)}</h2>`;
    const ph = s.t === 'Other' ? w.noteOther : s.w.loc === 'elsewhere' ? w.noteWhere : w.note;
    h += `<input type="text" data-rf-in="note" maxlength="200" autocomplete="off" aria-label="${esc(ph)}" placeholder="${esc(ph)}" value="${esc(s.note)}">`;
    h += photosHtml();
    if(isMgr()){
      const r = route(), B = (k, t, tip)=> `<button type="button" data-rf-route="${k}" class="${r === k ? 'on' : ''}" aria-pressed="${r === k}" title="${tip}">${t}</button>`;
      h += `<span class="rf-lbl">What happens next</span><div class="rf-grid rf-g3">${B('task', 'Task', 'A one-off job on a day, with the photo')}${B('repair', 'Repair', 'A repair job on the Maintenance board')}${B('log', 'Just log', 'Kept as a record, nothing to do')}</div>`;
      if(r === 'task') h += `<div class="rf-row"><select data-rf-in="day" aria-label="Which day" title="Which day the task goes on">${[['0','Today'],['1','Tomorrow'],['pick','Pick a day'],['backlog','Backlog']].map(([v, t])=> `<option value="${v}"${s.day === v ? ' selected' : ''}>${t}</option>`).join('')}</select>${s.day === 'pick' ? `<input type="date" data-rf-in="date" aria-label="Task day" title="Task day" value="${esc(s.date)}">` : ''}</div>`;
      if(r !== 'log') h += `<input type="text" data-rf-in="who" list="rfPeople" maxlength="40" autocomplete="off" aria-label="Who does it" placeholder="Who does it (optional)" value="${esc(s.who)}"><datalist id="rfPeople">${(opts.people || []).map(n=> `<option value="${esc(n)}"></option>`).join('')}</datalist>`;
      else h += '<span class="rf-mut">Kept as a record, nothing to do.</span>';
    }
    const nm = String(opts.name || '').trim();
    h += nm && !s.editName ? `<div class="rf-from"><span class="rf-mut">${esc(fill(w.from, { n: nm }))}</span><button type="button" data-rf="name" title="${esc(w.change)}">${esc(w.change)}</button></div>`
      : `<input type="text" data-rf-in="name" maxlength="40" autocomplete="name" aria-label="${esc(w.name)}" placeholder="${esc(w.name)}" value="${esc(opts.name || '')}">`;
    return h;
  }
  function footHtml(){
    const w = L(lang());
    if(s.ask) return `<span class="rf-lbl" style="flex:1;align-self:center">${esc(w.drop)}</span><button type="button" data-rf="drop" class="rf-urg on" title="${esc(w.throwAway)}">${esc(w.throwAway)}</button><button type="button" data-rf="keep" title="${esc(w.keep)}">${esc(w.keep)}</button>`;
    if(!s.w || !s.t) return '';
    const miss = missing(), txt = s.busy ? w.sending : miss || (s.w.shed && !s.sp ? w.sendNoSpot : w.send);
    return `<button type="button" class="rf-urg${s.u ? ' on' : ''}" data-rf="urg" aria-pressed="${s.u}" title="${esc(w.urgent)}">${esc(w.urgent)}</button><button type="button" class="rf-send${miss ? ' wait' : ''}" data-rf="send" title="${esc(txt)}"${s.busy ? ' disabled' : ''}>${esc(txt)}</button>`;
  }
  function summary(lg){ const pt = typeOf(), ty = s.t === 'Other' ? (s.note.trim() || L(lg).other) : typeLabel(pt, lg), sp = s.sp && spotText(s.sp, lg);
    return placeText(s.w, lg) + ', ' + ty + (sp ? ': ' + sp.charAt(0).toLowerCase() + sp.slice(1) : ''); }
  function render(o){
    if(!root) return; const w = L(lang()), win = root.querySelector('.rf-win'), old = root.querySelector('.rf-body'), top = o && o.keep && old ? old.scrollTop : 0;
    root.classList.toggle('dark', !!opts.dark);
    if(s.sent){ const at = s.w ? fill(w.againAt, { w: placeText(s.w, lang()) }) : w.again;
      win.innerHTML = `<div class="rf-done"><i>${ic(I.ok, 48)}</i><h1 tabindex="-1">${esc(w.sent)}</h1><b>${esc(summary(lang()))}</b><span class="rf-mut" data-rf-sentnote>${esc(s.sent.note)}</span></div><div class="rf-end"><button type="button" data-rf="again" title="${esc(at)}">${esc(at)}</button><button type="button" class="rf-send" data-rf="close" title="${esc(w.done)}">${esc(w.done)}</button></div>`;
      win.querySelector('h1').focus(); return; }
    const foot = footHtml();
    win.innerHTML = `<div class="rf-head"><button type="button" class="rf-ib" data-rf="x" aria-label="${esc(w.close)}" title="${esc(w.close)}">${ic(I.x)}</button><h1>${esc(w.title)}</h1>${headPicHtml()}</div><div class="rf-body">${bodyHtml()}${s.err ? `<div class="rf-bad" role="alert">${esc(s.err)}</div>` : ''}</div>${foot ? `<div class="rf-foot">${foot}</div>` : ''}`;
    root.querySelector('.rf-body').scrollTop = top;
  }
  const footOnly = ()=>{ const f = root && root.querySelector('.rf-foot'); if(f) f.innerHTML = footHtml(); };
  function addFiles(files){
    s.bad = false; s.skip = true; const up = opts.onPhoto;
    [...(files || [])].slice(0, MAX_PHOTOS - s.photos.length).forEach(file=>{
      const mine = s; s.n++; const p = { id: s.n === 1 ? s.id : s.id + '-' + s.n, url: '', sent: false }; s.photos.push(p);   // a photo's address is never used twice
      p.job = shrink(file).then(blob=>{ p.url = p.gone ? '' : URL.createObjectURL(blob); if(s === mine && root) photosOnly();
        p.up = p.gone ? null : Promise.resolve(up && up(p.id, blob)).then(ok=>{ p.sent = !!ok; }, ()=>{}); },
        ()=>{ mine.photos = mine.photos.filter(x=> x !== p); mine.bad = true; if(!mine.photos.length && !mine.t) mine.skip = false; if(s === mine && root) render({ keep: true }); });
    });
    render({ keep: true });
  }
  function dropPhoto(p, o){ const od = (o || opts).onDrop; p.gone = true; if(p.url) URL.revokeObjectURL(p.url); Promise.resolve(p.job).then(()=> p.up).then(()=>{ if(od) od(p.id); }); }
  // opened straight from the tap: phones only open the camera during one
  function camera(sel){ const i = root.querySelector(sel || '#rfCam'); i.value = ''; i.click(); }
  const touch = ()=> { try{ return window.matchMedia('(pointer:coarse)').matches; }catch(e){ return false; } };
  async function send(){
    if(s.busy) return;
    if(missing()){ const i = root.querySelector(String(opts.name || '').trim() ? '[data-rf-in="note"]' : '[data-rf-in="name"]'); if(i){ i.scrollIntoView({ block:'center' }); i.focus(); } return; }   // go to the box that is still empty
    const mine = s; s.busy = true; s.err = ''; footOnly();
    await Promise.all(s.photos.map(p=> p.job));   // a photo just taken: a moment to make it small
    if(s !== mine) return;
    if(missing()){ s.busy = false; render({ keep: true }); return; }
    const note = s.note.trim().replace(/\s+/g, ' '), sp = s.w.shed ? s.sp : null, other = s.t === 'Other';
    const d = { id: s.id, shed: s.w.shed || '', location: savedPlace(s.w), problemType: other ? (note ? 'Other — ' + note.slice(0, 60) : 'Other') : s.t,
      notes: [sp ? spotText(sp, 'en') : '', other && note.length <= 60 ? '' : note].filter(Boolean).join('. '), spot: sp, urgent: s.u, createdBy: String(opts.name).trim(), photoIds: s.photos.map(p=> p.id),
      route: isMgr() ? route() : null, day: s.day, date: s.date, who: s.who.trim() };
    let res = null; try{ res = await opts.onSave(d); }catch(e){ console.warn('Report not saved', e); }
    if(s !== mine) return; s.busy = false; const w = L(lang());
    if(!res || res.ok === false){ s.err = (res && res.error) || w.failed; render({ keep: true }); const b = root.querySelector('.rf-bad'); if(b) b.scrollIntoView({ block:'nearest' }); return; }
    s.sent = { note: res.note || (navigator.onLine ? (s.photos.length ? w.sentPhoto : w.sentNote) : w.sentWait) };
    render();
    // the photo still on its way after a while: say it sends by itself
    if(s.photos.length && navigator.onLine) setTimeout(()=>{ if(s === mine && root && s.photos.some(p=> !p.sent)){ const n = root.querySelector('[data-rf-sentnote]'); if(n) n.textContent = s.sent.note + ' ' + w.photoWait; } }, 4000);
  }
  function close(){
    if(!root) return; document.removeEventListener('keydown', onKey, true); root.remove(); root = null;
    if(s && s.sent) s.photos.forEach(p=> p.url && URL.revokeObjectURL(p.url)); document.documentElement.style.overflow = s0; opts = null; s = null;
    try{ if(lastFocus) lastFocus.focus({ preventScroll: true }); }catch(e){}
  }
  let s0 = '';
  function throwAway(){ const ps = s.photos, o = opts; close(); ps.forEach(p=> dropPhoto(p, o)); }
  function onKey(e){ if(e.key === 'Escape' && root){ e.stopPropagation(); e.preventDefault(); act('x'); }
    else if((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('rf-hit')){ e.preventDefault(); pick(e.target); }
    else if(e.key === 'Tab' && root){ const a = [...root.querySelectorAll('button:not([disabled]),input:not([hidden]),select,.rf-hit')].filter(x=> x.getClientRects().length); if(!a.length) return; const f = a[0], l = a[a.length - 1];
      if(!root.contains(document.activeElement)){ e.preventDefault(); f.focus(); } else if(e.shiftKey && document.activeElement === f){ e.preventDefault(); l.focus(); } else if(!e.shiftKey && document.activeElement === l){ e.preventDefault(); f.focus(); } } }
  function pick(el){
    if(el.dataset.rfPlace){ s.w = JSON.parse(el.dataset.rfPlace); s.sp = null; render(); }
    else if(el.dataset.rfAt){ const [x, y] = el.dataset.rfAt.split(',').map(Number); s.sp = spotAt(partOf(), x, y, isEven(s.w.shed)); render({ keep: true }); } }
  function act(a){
    if(a === 'x'){ if(s.sent || (!s.photos.length && !s.t && !s.note)){ close(); return; } s.ask = !s.ask; const f = root.querySelector('.rf-foot'); if(f) footOnly(); else render({ keep: true }); if(s.ask){ const k = root.querySelector('[data-rf="keep"]'); if(k) k.focus(); } }
    else if(a === 'keep'){ s.ask = false; render({ keep: true }); }
    else if(a === 'drop') throwAway();
    else if(a === 'close') close();
    else if(a === 'chW'){ s.w = null; s.sp = null; render(); }
    else if(a === 'chT'){ s.t = null; s.sp = null; s.r = null; render(); }
    else if(a === 'cam') camera(); else if(a === 'gal') camera('#rfGal');
    else if(a === 'skip'){ s.skip = true; render(); }
    else if(a === 'urg'){ s.u = !s.u; footOnly(); }
    else if(a === 'name'){ s.editName = true; render({ keep: true }); const i = root.querySelector('[data-rf-in="name"]'); i.focus(); i.select(); }
    else if(a === 'send') send();
    else if(a === 'again'){ s = blank(s.w); render(); if(touch()) camera(); }
  }
  function onClick(e){
    e.stopPropagation(); if(!s) return;
    const el = e.target.closest('[data-rf],[data-rf-type],[data-rf-rm],[data-rf-route],[data-rf-place]');
    if(el){ if(el.disabled) return; const d = el.dataset;
      if(d.rf) act(d.rf); else if(d.rfType){ s.t = d.rfType; s.sp = null; s.r = null; render(); }
      else if(d.rfRoute){ s.r = d.rfRoute; render({ keep: true }); } else if(d.rfPlace) pick(el);
      else if(d.rfRm){ const p = s.photos.find(x=> x.id === d.rfRm); if(p){ s.photos = s.photos.filter(x=> x !== p); dropPhoto(p); render({ keep: true }); } }
      return; }
    const map = e.target.closest('[data-rf-shed]');
    if(map){ const r = map.getBoundingClientRect(), k = 358 / r.width; s.sp = spotAt(partOf(), (e.clientX - r.left) * k, (e.clientY - r.top) * k, isEven(s.w.shed)); render({ keep: true }); return; }
    if(e.target === root && window.innerWidth >= 600) act('x');
  }
  function onInput(e){ e.stopPropagation(); const k = e.target.dataset.rfIn; if(!k) return; const v = e.target.value;
    if(k === 'name') opts.name = v; else s[k] = v;
    if(k === 'day') render({ keep: true }); else footOnly(); }
  function open(o){
    if(root) return; css(); opts = Object.assign({}, o); s = blank(); lastFocus = document.activeElement;
    root = document.createElement('div'); root.id = 'rfRoot'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', L(lang()).title);
    root.innerHTML = '<div class="rf-win"></div><input type="file" id="rfCam" accept="image/*" capture="environment" hidden aria-hidden="true" tabindex="-1"><input type="file" id="rfGal" accept="image/*" multiple hidden aria-hidden="true" tabindex="-1">';
    root.addEventListener('click', onClick); root.addEventListener('input', onInput);
    root.addEventListener('change', e=>{ e.stopPropagation(); if(e.target.type === 'file' && e.target.files.length) addFiles(e.target.files); });
    ['touchstart','touchmove','pointerdown','wheel'].forEach(t=> root.addEventListener(t, e=> e.stopPropagation(), { passive: true }));   // no pull-to-refresh or page swipes behind it
    document.addEventListener('keydown', onKey, true); s0 = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
    document.body.appendChild(root); render();
    if(touch() && opts.camera !== false) camera(); else { const b = root.querySelector('.rf-ib'); if(b) b.focus(); }
  }
  // settings that arrive after it opened (ProdWise: Tasks was still loading)
  function update(o){ if(!root || !s || s.sent) return; const nm = opts.name; Object.assign(opts, o); if(nm) opts.name = nm; if(!s.t) render({ keep: true }); }
  window.PWReport = { TYPES, open, close, update, isOpen: ()=> !!root, shrink, spotAt, spotText, typeLabel, placeText, savedPlace, mapHtml, farmHtml, PART, langs: Object.keys(T), words: T };
})();
