// Farm SKOV — mortality straight from the SKOV controllers (FarmOnline WebExplorer), for ProdWise (2026-12-11).
//
//   POST /?action=<name>   JSON body, always with { farm } (the farm name). Manager phones only (farm key headers).
//   connect    { farm, site, user, pass }  check the login with FarmOnline, then keep it ENCRYPTED here → status
//   status     { farm }                    → { connected, site, user (hidden), at, lastOk, lastErr, sheds }
//   disconnect { farm }                    forget the login (the saved history stays)
//   now        { farm, refresh? }          → { at, stamp, day, sheds:{ "1":{ dead, culled, deadToday, culledToday, … } } }
//   history    { farm }                    → { start, days:{ "YYYY-MM-DD":{ "1":{ d, c, td, tc, alive, st, out, day, w } } } }
//              w = water meter 1 litres for the day (last 24 h at the last read; yesterday's full day once it has turned)
//   water      { farm, from: "YYYY-MM-DD" } → { at, from, v:2, sheds:{ "1":{ "YYYY-MM-DD": litres } }, dead:{…}, culled:{…} }
//              water meter 1, birds dead and birds culled per day, from SKOV's own history (back to day 1 of the batch).
//              SKOV stamps a day's total at the midnight that ends it, so the value stamped 11 Dec 00:00 is 10 Dec's.
//              Kept here for 6 hours. Three calls a shed (24 for 8 sheds), under the 50-call limit of a worker run.
//   inventory  { farm, refresh? }          → { at, shed, names, filled, zero, groups:[{ k, t, list:[{ n, v, u, c, z }] }] }
//              What your controllers fill in (2026-12-14, the user: 'add the check'): every value SKOV has at one shed
//              (asked group by group) plus the alarm unit, sorted into topics (silos, scales, water, climate, air,
//              heating, light, alarms…). Read only. About 25 FarmOnline calls; kept an hour (refresh asks again).
//   waterhour  { farm }                    → { at, v:1, sheds:{ "1":{ "YYYY-MM-DDTHH": litres } }, light:{ "1":{ "…THH": 1|0 } } }
//              Water meter 1 litres per hour (from the meter's running total, hour by hour) and lights on/off, for
//              yesterday and today. Two calls a shed + a few tries for the light (20 for 8 sheds), kept 20 minutes.
//   heat       { farm, shed, from }        → { at, from, v:1, cat, heaters:{ "1":{ "YYYY-MM-DD": hours } }, dayNo:{…}, minOut:{…} }
//              Each heater's running total of hours at the midnight that starts each day, SKOV's day number (it
//              restarts at every placement, so the batches can be told apart) and the night's lowest outside
//              temperature, back to the batch before. One shed per ask, about 12 calls, kept 6 hours.
//   climate    { farm, from }              → { at, from, v:1, tmax:{ "1":{ day: °C } }, tmin:{…}, tair:{…}, hmax:{…} }
//              per day: max and min temperature as the birds feel it (Sensed), max house temperature, max humidity.
//              For the Daily shed card's missed days. Asked in SKOV's climate group (tried on one shed first, then the
//              production group, then none). Four calls a shed (32 for 8 sheds) + up to 3 tries, kept 6 hours.
//
// Daily shed cards (2026-12-12, mockup 9NaUuBvPcPyPZrj74E2yZy): ProdWise sends each card you Apply; the Shed card filler
// script on the PMTS and iLeader pages reads them back with its own read-only key and fills the forms (you press Save).
//   cardsave   { farm, farmCode?, defaults?, start?, cards:[card…], remove?:[id] }   manager · each card by date + shed (21 days)
//   cardlist   { farm }                            manager · → { at, farmCode, defaults, start, cards:{ "YYYY-MM-DD|3": card }, marks, keyOn }
//   cardkey    { farm, off? }                      manager · a new read-only key for the script (shown once) / off
//   cards      { farm }  header X-Card-Key         the script · → { farmCode, cards, marks } (read only)
//   cardmark   { farm, id, sys, how?, diff? }  X-Card-Key   the script · notes "filled in PMTS / iLeader" for a card
//              how (2026-12-15): 'saved' (the script saved it) · 'posted' (PMTS record already posted: never changed)
//              · 'hand' (the record already had figures someone typed: not overwritten) · 'same' (already the card's
//              figures); diff = what differs from the card, e.g. "dead 5 (card 7)"
//   cardhand   { farm, ids:[id], sys:'pmts'|'ileader'|'both', on, reset? }   manager · "Done by hand" ticks (Send skips them);
//              reset clears any tick, the script's too (the record was deleted in PMTS / iLeader: send it again)
//
// Send to the office computer (2026-12-15, boards RemoteRun + CardStandard; the user: 'activate the script in my farm
// office computer, and do the mtech and ileader after I check everything from prodwise even if I'm far away').
// The office computer's script (Shed card filler v7.7, "This is the office computer" on) asks every minute whether
// there's a run for it. Nothing connects to the office: it only ever asks out, like it does for the cards.
//   runsend    { farm, pm:[id], il:[id], mb:[id] } manager · a run: these cards into PMTS (pm) and iLeader (il), and
//              iLeader Master Batch Record items (mb: received loads, kill-sheet pickups, week end stock; 2026-12-17)
//   mbsave     { farm, batch, items:[…] }          manager · the batch record items ProdWise would put in iLeader
//   mbupd      { farm, ids:[id], on }              manager · "Update iLeader": change that record to match ProdWise
//   mblist / mbseen / mbdone                       script  · read the items; what the batch record holds; update done
//              2026-12-28 (mbv 3): with v:3 each batch has its own record, mb:<farm>:<batch>, and a run's mb ids are
//              "<batch>:<id>", so one Send does every running batch (the user: 'whatever batch is open should send both
//              batches'). Without v:3 (an older ProdWise or script) the one record mb:<farm> is used as before.
//   runstatus  { farm, batches? }                 manager · → { office, run, mbs: { batch: { seen, upd } } }
//   runstop    { farm }                           manager · stop after the shed it's on (a run not started yet just ends)
//              kept in its own key stop:<farm>; not answered in 3 minutes, or force (End now) = the run is over
//   officepoll { farm, site, st }  X-Card-Key     the script · "I'm here" (written at most every 10 minutes, or when
//              something changes: Cloudflare's free storage allows ~1,000 writes a day) → { run }
//   runupdate  { farm, run, state?, phase?, note?, ilWait?, res? }  X-Card-Key   the script · progress, one shed at a time
// Phone alerts (iLeader waiting, run done, paused, office not checking in) go in KEYS runq:<farm> for farm-notify.
//
// The login: the manager types it once in ProdWise › Settings › SKOV FarmOnline. It comes here over HTTPS, is tried
// against FarmOnline, then saved encrypted with AES-256-GCM. The key is the SKOV_SECRET secret below, which never
// leaves Cloudflare. The login is never sent back to any phone, never synced and never written to GitHub.
// Read only: this worker only ever GETs from FarmOnline; it can't change anything on the controllers.
//
// History: every hour (Cron Trigger) and whenever ProdWise asks, it reads every shed's dead and culled and saves the
// day's row. A day is SKOV's day (midnight to midnight on the controller). History starts the first day it reads.
//
// Setup in the Cloudflare dashboard (Workers & Pages → Create → Worker, name it "farm-skov", paste this file):
//   • Settings → Variables and Secrets → Add → type Secret, name SKOV_SECRET, value = the line in
//     .private/skov-secret.txt (44 characters). Never put it in the app or on GitHub.
//   • Settings → Bindings → Add → KV namespace: a new one called "farm-skov", variable SKOV          (required)
//   • Settings → Bindings → Add → KV namespace: the sync server's KEYS                              (required)
//   • Settings → Triggers → Cron Triggers → Add → 5 * * * *       (every hour, five past)
//
// Free plan: one read a farm an hour is 2 FarmOnline calls and 2 KV saves; far under the daily limits.

const ALLOWED_ORIGINS = ['https://vonrmangaron.github.io'];
const MAX_BODY = 8 * 1024;
const LIVE_EVERY_MS = 2 * 60e3;          // a phone's Refresh reads FarmOnline at most every 2 minutes
const FRESH_MS = 15 * 60e3;              // otherwise a read up to 15 minutes old is good enough
const KEEP_DAYS = 400;                   // history kept per farm
const NAMES = ['DayNumber', 'BatchName', 'BroilerGroupDeadAsHatched', 'BroilerGroupCulledAsHatched',
  'BroilerGroupDeadSinceMidnightAsHatched', 'BroilerGroupCulledSinceMidnightAsHatched',
  'BroilerGroupDeadYesterdayAsHatched', 'BroilerGroupCulledYesterdayAsHatched',
  'BroilerGroupTotalStockedAsHatched', 'BroilerGroupRemovedAsHatched', 'BirdsAliveAsHatched', 'BroilerGroupMortalityAsHatched',
  'WaterMeter24h1', 'WaterMeterYesterday1'];
// Temperature and humidity live in SKOV's climate group (FarmOnline asks for them with category=ClimateCategory)
const CLIMATE_NAMES = ['MaxSensedTemp24h', 'MinSensedTemp24h', 'MaxTemperatureSinceMidnight', 'MaxHumidity24h', 'MaxHumiditySinceMidnight'];
const CLIMATE_CATS = ['ClimateCategory', 'BroilerProdCategory', ''];
// Average temperature today (2026-12-13, the user: the shed card's Max temp takes the average temp of today). SKOV's
// exact name isn't confirmed, so these are asked separately (an unknown name can't break the main read); the first one
// SKOV answers is used and listed in now.climate.
const AVG_NAMES = ['AvgTemperatureSinceMidnight', 'AverageTemperatureSinceMidnight', 'AvgTemperatureToday', 'AverageTemperatureToday', 'AvgTemperature24h', 'AverageTemperature24h'];

const enc = new TextEncoder(), dec = new TextDecoder();
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const slug = s => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
const unb64 = s => { const bin = atob(String(s || '')), o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; };
async function getJson(kv, k) { const v = await kv.get(k); try { return v ? JSON.parse(v) : null; } catch (e) { return null; } }
const putJson = (kv, k, v) => kv.put(k, JSON.stringify(v));
const loginKey = farm => `login:${farm}`, nowKey = farm => `now:${farm}`, histKey = farm => `hist:${farm}`, waterKey = farm => `water:${farm}`;
const WATER_KEEP_MS = 6 * 3600e3;
const HIST_BACK = 300;                   // water and heater hours can be asked this many days back (2026-12-24: ProdWise compares three batches)
const invKey = farm => `inv:${farm}`, whKey = farm => `wh:${farm}`, heatKey = (farm, shed) => `heat:${farm}:${shed}`;
const climateKey = farm => `climate:${farm}`, cardsKey = farm => `cards:${farm}`, cardKeyKey = farm => `cardkey:${farm}`;
const CARD_KEEP_DAYS = 21, CARD_MAX_BODY = 96 * 1024;
// A whole batch record (30 loads, 40 pickups, population, donors) is over 8 KB (2026-12-28: batch 2702 was refused, 9.5 KB)
const BIG_BODY = ['cardsave', 'mbsave', 'mbseen'];
const runKey = farm => `run:${farm}`, officeKey = farm => `office:${farm}`, mbKey = farm => `mb:${farm}`;
const RUN_LIVE = ['queued', 'waiting', 'running', 'paused'];
// 2026-12-17 (Cloudflare: 50% of the free 1,000 writes a day used): "I'm here" at most once an hour; "someone is
// using PMTS" only matters (and is only written) while a run is waiting for the office
const OFFICE_WRITE_MS = 60 * 60e3;

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Farm-Device, X-Farm-Key, X-Card-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
async function sha256(s) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// Same rules as the sync server, but stricter: the farm must have passwords on, and only a signed-in
// manager phone may use this. → 'manager' | 'worker' | null (refused) | 'nopw'
async function phoneRole(request, env, farm) {
  if (!env.KEYS) return null;
  const rec = await getJson(env.KEYS, `farm:${farm}`);
  if (!rec) return 'nopw';
  const id = request.headers.get('X-Farm-Device'), key = request.headers.get('X-Farm-Key');
  if (!id || !key) return null;
  const dev = await getJson(env.KEYS, `dev:${farm}:${id}`);
  if (!dev || dev.keyHash !== await sha256(key) || (dev.role === 'manager' && dev.gen !== rec.mgrGen)) return null;
  return dev.role;
}

// ---------- the login, encrypted (AES-256-GCM, the farm name bound in, a new random IV every save) ----------
let aesKey = null;
async function secretKey(env) {
  if (aesKey) return aesKey;
  const raw = unb64(env.SKOV_SECRET || '');
  if (raw.length !== 32) throw new Error('SKOV_SECRET is missing or not 32 bytes');
  aesKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return aesKey;
}
async function seal(env, farm, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(farm) }, await secretKey(env), enc.encode(JSON.stringify(obj))));
  return { iv: b64(iv), ct: b64(ct) };
}
async function unseal(env, farm, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(farm) }, await secretKey(env), unb64(box.ct));
  return JSON.parse(dec.decode(pt));
}
const hideUser = u => { u = String(u || ''); return u.length <= 2 ? '••' : u.slice(0, 2) + '•'.repeat(Math.min(6, u.length - 2)); };

// Only FarmOnline's own sites (never any other address — this worker must not be used to reach anything else)
function cleanSite(s) {
  let u; try { u = new URL(/^https?:\/\//i.test(String(s || '').trim()) ? String(s).trim() : 'https://' + String(s || '').trim()); } catch (e) { return null; }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.farmonline\.net$/i.test(u.hostname) || u.port) return null;
  return 'https://' + u.hostname.toLowerCase();
}

// ---------- FarmOnline ----------
async function skovGet(site, login, path) {
  const res = await fetch(site + '/WA/1/' + path, { headers: { 'Authorization': 'Basic ' + b64(enc.encode(login.user + ':' + login.pass)), 'Accept': 'application/json' }, cf: { cacheTtl: 0 } });
  if (res.status === 401 || res.status === 403) { const e = new Error('FarmOnline said the username or password is wrong'); e.auth = true; throw e; }
  if (!res.ok) throw new Error('FarmOnline answered ' + res.status);
  return res.json();
}
// "Shed 3" → "3". The sheds are the farm's houses named Shed <n> (anything else, like an alarm unit, is left out).
function shedsFrom(locations) {
  const out = {};
  const walk = list => (list || []).forEach(l => {
    const m = /\bshed\s*0*(\d{1,2})\b/i.exec(l && l.Name || '');
    if (m && (!l.Type || l.Type === 'House')) out[l.Id] = m[1];
    if (l && l.Children) walk(l.Children);
  });
  walk(locations);
  return out;
}
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const r1 = v => num(v) != null ? Math.round(num(v) * 10) / 10 : null;
// The controller's own date and time: "2026-12-11T17:08:01+08:00" → "2026-12-11"
const stampDay = s => /^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? String(s).slice(0, 10) : new Date().toISOString().slice(0, 10);
const prevDay = k => { const d = new Date(k + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

async function readFarm(env, farm) {
  const rec = await getJson(env.SKOV, loginKey(farm));
  if (!rec) { const e = new Error('Not connected to SKOV'); e.notConnected = true; throw e; }
  let login;
  try { login = await unseal(env, farm, rec.box); } catch (e) { throw new Error('The saved login could not be opened (SKOV_SECRET changed?). Connect again.'); }
  try {
    const [locs, vals, cvA, cvB] = await Promise.all([skovGet(rec.site, login, 'locations'), skovGet(rec.site, login, 'keyvalues?Name=' + NAMES.join('+')),
      skovGet(rec.site, login, 'keyvalues?Name=' + CLIMATE_NAMES.join('+') + '&category=ClimateCategory').catch(() => []),
      skovGet(rec.site, login, 'keyvalues?Name=' + CLIMATE_NAMES.join('+')).catch(() => [])]);
    const avgNames = rec.avgName ? [rec.avgName] : AVG_NAMES;   // once the name is known, only that one is asked
    const avgA = await Promise.all(avgNames.map(n => skovGet(rec.site, login, 'keyvalues?Name=' + n + '&category=ClimateCategory').catch(() => []))),
      avgB = await Promise.all(avgNames.map(n => skovGet(rec.site, login, 'keyvalues?Name=' + n).catch(() => [])));
    const avgVals = [...avgA, ...avgB].flatMap(x => Array.isArray(x) ? x : []);
    const got = new Set();
    const ids = shedsFrom(locs), sheds = {};
    let stamp = '';
    for (const v of [...(vals || []), ...(Array.isArray(cvB) ? cvB : []), ...(Array.isArray(cvA) ? cvA : []), ...avgVals]) {
      const id = ids[v && v.Location]; if (!id) continue;
      const k = v.Keyinfo && v.Keyinfo.Name; if (!k) continue;
      const s = sheds[id] = sheds[id] || {};
      const raw = v.RawValue != null ? v.RawValue : v.Value;
      if (CLIMATE_NAMES.includes(k) || avgNames.includes(k)) { if (num(raw) == null) continue; got.add(k); }
      if (v.TimeStamp && v.TimeStamp > stamp) stamp = v.TimeStamp;
      if (k === 'BatchName') s.batch = clip(v.Value, 40);
      else if (k === 'DayNumber') s.day = num(raw);
      else if (k === 'BroilerGroupDeadAsHatched') s.dead = num(raw);
      else if (k === 'BroilerGroupCulledAsHatched') s.culled = num(raw);
      else if (k === 'BroilerGroupDeadSinceMidnightAsHatched') s.deadToday = num(raw);
      else if (k === 'BroilerGroupCulledSinceMidnightAsHatched') s.culledToday = num(raw);
      else if (k === 'BroilerGroupDeadYesterdayAsHatched') s.deadYday = num(raw);
      else if (k === 'BroilerGroupCulledYesterdayAsHatched') s.culledYday = num(raw);
      else if (k === 'BroilerGroupTotalStockedAsHatched') s.stocked = num(raw);
      else if (k === 'BroilerGroupRemovedAsHatched') s.out = num(raw);
      else if (k === 'BirdsAliveAsHatched') s.alive = num(raw);
      else if (k === 'WaterMeter24h1') s.water24 = num(raw) != null ? Math.round(num(raw) * 10) / 10 : null;
      else if (k === 'WaterMeterYesterday1') s.waterY = num(raw) != null ? Math.round(num(raw) * 10) / 10 : null;
      else if (k === 'BroilerGroupMortalityAsHatched') s.skovPct = num(raw) != null ? Math.round(num(raw) * 100) / 100 : null;
      else if (k === 'MaxSensedTemp24h') s.tMax = r1(raw);
      else if (k === 'MinSensedTemp24h') s.tMin = r1(raw);
      else if (k === 'MaxTemperatureSinceMidnight') s.tAir = r1(raw);
      else if (k === 'MaxHumidity24h') s.hMax = r1(raw);
      else if (k === 'MaxHumiditySinceMidnight') s.hMaxT = r1(raw);
      else if (avgNames.includes(k)) { const r = avgNames.indexOf(k); if (s.tAvgR == null || r < s.tAvgR) { s.tAvg = r1(raw); s.tAvgR = r; s.tAvgN = k; } }
    }
    let probe = null;
    const hit = Object.values(sheds).find(x => x.tAvgN);
    if (hit && rec.avgName !== hit.tAvgN) { rec.avgName = clip(hit.tAvgN, 60); probe = rec.avgProbe || { at: Date.now(), found: [] }; }
    for (const s of Object.values(sheds)) { delete s.tAvgR; delete s.tAvgN; }
    // None of the names answered: look through one shed's climate values for an average temperature, at most every
    // 6 hours, and remember the name SKOV uses (shown in ProdWise › Settings › SKOV so the manager can check it)
    if (!Object.values(sheds).some(x => x.tAvg != null) && (!rec.avgProbe || Date.now() - rec.avgProbe.at > 6 * 3600e3)) {
      const loc = Object.keys(ids)[0], found = [];
      if (loc) for (const c of ['ClimateCategory', '']) {
        const list = await skovGet(rec.site, login, 'keyvalues?Location=' + loc + (c ? '&category=' + c : '')).catch(() => []);
        for (const v of Array.isArray(list) ? list : []) {
          const k = v && v.Keyinfo && v.Keyinfo.Name, raw = v && (v.RawValue != null ? v.RawValue : v.Value);
          if (k && /temp/i.test(k) && /(avg|average|mean)/i.test(k) && num(raw) != null && !found.some(f => f.name === k)) found.push({ name: clip(k, 60), v: r1(raw) });
        }
      }
      const best = found.find(f => /midnight|today/i.test(f.name)) || found.find(f => !/24h|yesterday|perday|week/i.test(f.name)) || found[0] || null;
      probe = { at: Date.now(), shed: loc ? ids[loc] : null, found: found.slice(0, 12) };
      if (best && loc && sheds[ids[loc]]) sheds[ids[loc]].tAvg = best.v;
      rec.avgProbe = probe; if (best) rec.avgName = best.name;
    }
    for (const s of Object.values(sheds)) if (s.hMax == null && s.hMaxT != null) s.hMax = s.hMaxT;   // no 24 h max: today's max
    const now = { at: Date.now(), stamp, day: stampDay(stamp), sheds, climate: [...got].sort() };
    await Promise.all([putJson(env.SKOV, nowKey(farm), now), saveDay(env, farm, now)]);
    if (probe || !rec.lastOk || rec.lastErr || Date.now() - rec.lastOk > 3 * 3600e3) await putJson(env.SKOV, loginKey(farm), { ...rec, lastOk: now.at, lastErr: '' });
    return now;
  } catch (e) {
    await putJson(env.SKOV, loginKey(farm), { ...rec, lastErr: clip(e.message, 200), errAt: Date.now() });
    throw e;
  }
}
// The day's row: today so far (since midnight), and yesterday's final numbers once the day has turned.
// Where SKOV doesn't give the day's count, it's the batch total now minus the total at the end of the day before.
async function saveDay(env, farm, now) {
  const h = (await getJson(env.SKOV, histKey(farm))) || { start: now.day, days: {} };
  // at most once an hour (2026-12-17, free-plan writes); a new day is always written (it closes yesterday's row)
  if (h.days[now.day] && h.at && now.at - h.at < 55 * 60e3) return;
  const y = prevDay(now.day), prev = h.days[y] || null, row = {};
  for (const [id, s] of Object.entries(now.sheds)) {
    const before = prev && prev[id];
    const diff = (tot, key) => before && tot != null && before[key] != null && tot >= before[key] ? tot - before[key] : null;
    row[id] = {
      d: s.deadToday != null ? s.deadToday : diff(s.dead, 'td'), c: s.culledToday != null ? s.culledToday : diff(s.culled, 'tc'),
      td: s.dead, tc: s.culled, alive: s.alive, st: s.stocked, out: s.out, day: s.day, w: s.water24,
    };
    if (prev && prev[id] && s.deadYday != null && s.culledYday != null) { prev[id].d = s.deadYday; prev[id].c = s.culledYday; prev[id].fin = 1; }
    if (prev && prev[id] && s.waterY != null) prev[id].w = s.waterY;   // yesterday's water, midnight to midnight
  }
  h.days[now.day] = row;
  if (now.day < h.start) h.start = now.day;
  const keys = Object.keys(h.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete h.days[k];
  h.at = now.at;
  await putJson(env.SKOV, histKey(farm), h);
}

// Water meter 1 per day for every shed, from SKOV's history (one call per shed)
async function waterHistory(env, farm, from) {
  const today = new Date().toISOString().slice(0, 10);
  const min = new Date(Date.now() - HIST_BACK * 864e5).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) || from > today) from = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  if (from < min) from = min;
  const cached = await getJson(env.SKOV, waterKey(farm));
  if (cached && cached.v === 2 && cached.from <= from && Date.now() - cached.at < WATER_KEEP_MS) return cached;
  const rec = await getJson(env.SKOV, loginKey(farm));
  if (!rec) { const e = new Error('Not connected to SKOV'); e.notConnected = true; throw e; }
  let login;
  try { login = await unseal(env, farm, rec.box); } catch (e) { throw new Error('The saved login could not be opened (SKOV_SECRET changed?). Connect again.'); }
  const ids = shedsFrom(await skovGet(rec.site, login, 'locations'));
  const end = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  const n = Math.min(HIST_BACK + 5, Math.round((Date.parse(end) - Date.parse(from)) / 864e5) + 2);
  const out = { at: Date.now(), from, v: 2, sheds: {}, dead: {}, culled: {} };
  const series = async (loc, name) => {
    const j = await skovGet(rec.site, login, `keyvalues?Name=${name}&category=BroilerProdCategory&Location=${loc}&HistoryStart=${from}T00:00:00&HistoryEnd=${end}T00:00:00&HistorySamples=${n}`);
    const k = (j || []).find(x => x && x.Values && x.TimeStamps) || {}, days = {};
    (k.Values || []).forEach((v, i) => { const ts = String((k.TimeStamps || [])[i] || ''), val = num(v); if (/^\d{4}-\d{2}-\d{2}/.test(ts) && val != null) days[prevDay(ts.slice(0, 10))] = Math.round(val * 10) / 10; });
    return days;
  };
  await Promise.all(Object.entries(ids).map(async ([loc, id]) => {
    const [w, d, c] = await Promise.all([series(loc, 'WaterMeterPerDay1'), series(loc, 'BroilerGroupDeadPerDayAsHatched').catch(() => ({})), series(loc, 'BroilerGroupCulledPerDayAsHatched').catch(() => ({}))]);
    out.sheds[id] = w; out.dead[id] = d; out.culled[id] = c;
  }));
  await putJson(env.SKOV, waterKey(farm), out);
  return out;
}

// Max/min experienced temperature, max house temperature and max humidity per day (for missed days)
async function climateHistory(env, farm, from) {
  const today = new Date().toISOString().slice(0, 10);
  const min = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) || from > today) from = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10);
  if (from < min) from = min;
  const cached = await getJson(env.SKOV, climateKey(farm));
  if (cached && cached.v === 2 && cached.from <= from && Date.now() - cached.at < WATER_KEEP_MS) return cached;
  const rec = await getJson(env.SKOV, loginKey(farm));
  if (!rec) { const e = new Error('Not connected to SKOV'); e.notConnected = true; throw e; }
  let login;
  try { login = await unseal(env, farm, rec.box); } catch (e) { throw new Error('The saved login could not be opened (SKOV_SECRET changed?). Connect again.'); }
  const ids = shedsFrom(await skovGet(rec.site, login, 'locations'));
  const end = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  const n = Math.min(200, Math.round((Date.parse(end) - Date.parse(from)) / 864e5) + 2);
  const out = { at: Date.now(), from, v: 2, cat: '', tmax: {}, tmin: {}, tair: {}, hmax: {} };
  let cat = 'ClimateCategory';
  const series = async (loc, name) => {
    const j = await skovGet(rec.site, login, `keyvalues?Name=${name}${cat ? '&category=' + cat : ''}&Location=${loc}&HistoryStart=${from}T00:00:00&HistoryEnd=${end}T00:00:00&HistorySamples=${n}`);
    const k = (j || []).find(x => x && x.Values && x.TimeStamps) || {}, days = {};
    (k.Values || []).forEach((v, i) => { const ts = String((k.TimeStamps || [])[i] || ''), val = num(v); if (/^\d{4}-\d{2}-\d{2}/.test(ts) && val != null) days[prevDay(ts.slice(0, 10))] = Math.round(val * 10) / 10; });
    return days;
  };
  const first = Object.keys(ids)[0];
  if (first) for (const c of CLIMATE_CATS) { cat = c; const t = await series(first, 'MaxSensedTempPerDay').catch(() => ({})); if (Object.keys(t).length) break; }
  out.cat = cat;
  await Promise.all(Object.entries(ids).map(async ([loc, id]) => {
    const [a, b2, c, d] = await Promise.all(['MaxSensedTempPerDay', 'MinSensedTempPerDay', 'MaxTemperaturePerDay', 'MaxHumidityPerDay'].map(nm => series(loc, nm).catch(() => ({}))));
    out.tmax[id] = a; out.tmin[id] = b2; out.tair[id] = c; out.hmax[id] = d;
  }));
  await putJson(env.SKOV, climateKey(farm), out);
  return out;
}

// ---------- Water by the hour + lights (2026-12-14, approved board SkovWaterHeat) ----------
const hourKey = ts => /^\d{4}-\d{2}-\d{2}T\d{2}/.test(String(ts || '')) ? String(ts).slice(0, 13) : null;
async function openLogin(env, farm) {
  const rec = await getJson(env.SKOV, loginKey(farm));
  if (!rec) { const e = new Error('Not connected to SKOV'); e.notConnected = true; throw e; }
  try { return { rec, login: await unseal(env, farm, rec.box) }; } catch (e) { throw new Error('The saved login could not be opened (SKOV_SECRET changed?). Connect again.'); }
}
// SKOV keeps a value only when it changes (a water meter that doesn't move at night, a heater that's off): so each
// hour (or midnight) takes the last value SKOV has at or before it, in the controller's own time (2026-12-14 fix).
const offOf = ts => { const m = /([+-])(\d{2}):?(\d{2})$/.exec(String(ts || '')); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) * 60e3 : 0; };
function onGrid(k, from, stepMs, endMs, carry) {
  const P = (k && k.Values ? k.Values.map((v, i) => ({ t: Date.parse((k.TimeStamps || [])[i]), ts: (k.TimeStamps || [])[i], v })) : []).filter(p => Number.isFinite(p.t) && p.v != null && p.v !== '').sort((a, b) => a.t - b.t);
  if (!P.length) return { at: {}, n: 0, first: null, last: null };
  const off = offOf(P[0].ts), start = Date.parse(from + 'T00:00:00Z') - off, stop = carry ? endMs : Math.min(P[P.length - 1].t, endMs), at = {};
  let j = -1;
  for (let b = start; b <= stop; b += stepMs) { while (j + 1 < P.length && P[j + 1].t <= b) j++; if (j >= 0) at[new Date(b + off).toISOString().slice(0, stepMs < 864e5 ? 13 : 10)] = P[j].v; }
  return { at, n: P.length, first: String(P[0].ts).slice(0, 10), last: String(P[P.length - 1].ts).slice(0, 10) };
}
const isOn = v => { const x = String(v).trim().toLowerCase(); return num(v) != null ? num(v) > 0 : /^(on|true|yes)$/.test(x); };
async function waterHours(env, farm) {
  const cached = await getJson(env.SKOV, whKey(farm));
  if (cached && cached.v === 2 && Date.now() - cached.at < 20 * 60e3) return cached;
  const { rec, login } = await openLogin(env, farm);
  const ids = shedsFrom(await skovGet(rec.site, login, 'locations'));
  const now = await getJson(env.SKOV, nowKey(farm));
  const day = now && now.day || new Date().toISOString().slice(0, 10);
  const from = prevDay(day), end = (() => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
  const q = (loc, name, cat) => skovGet(rec.site, login, `keyvalues?Name=${name}${cat ? '&category=' + cat : ''}&Location=${loc}&HistoryStart=${from}T00:00:00&HistoryEnd=${end}T00:00:00&HistorySamples=97`)
    .then(j => (j || []).find(x => x && x.Values && x.TimeStamps && x.Values.some(v => v != null && v !== '')) || null).catch(() => null);
  // the light: find which group SKOV keeps it in, on the first shed (a value from the day before also counts: it carries on)
  const first = Object.keys(ids)[0];
  let lcat = null;
  if (first) for (const c of ['', 'ClimateCategory', 'BroilerProdCategory']) { if (await q(first, 'LightOnOff', c)) { lcat = c; break; } }
  const out = { at: Date.now(), v: 2, day, sheds: {}, light: {}, lightFound: lcat != null };
  await Promise.all(Object.entries(ids).map(async ([loc, id]) => {
    const [w, l] = await Promise.all([q(loc, 'WaterMeter1', 'BroilerProdCategory').then(k => k || q(loc, 'WaterMeter1', '')), lcat != null ? q(loc, 'LightOnOff', lcat) : null]);
    const g = onGrid(w, from, 3600e3, Date.now()), keys = Object.keys(g.at).sort(), hours = {};
    // the hour from each boundary to the next; the hour still running (no boundary after it yet) isn't counted
    for (let i = 0; i + 1 < keys.length; i++) { const a = num(g.at[keys[i]]), b = num(g.at[keys[i + 1]]); if (a == null || b == null) continue; const d = b - a; if (d >= 0 && d < 100000) hours[keys[i]] = Math.round(d); }
    out.sheds[id] = hours;
    const lg = onGrid(l, from, 3600e3, Date.now(), true), lh = {};   // a light stays as it was switched until now
    for (const [k, v] of Object.entries(lg.at)) lh[k] = isOn(v) ? 1 : 0;
    out.light[id] = lh;
  }));
  await putJson(env.SKOV, whKey(farm), out);
  return out;
}

// ---------- Heater hours, back to the batch before ----------
async function heatHistory(env, farm, shed, from) {
  shed = String(shed || '').replace(/\D/g, '');
  if (!shed) throw new Error('No shed');
  const today = new Date().toISOString().slice(0, 10), min = new Date(Date.now() - HIST_BACK * 864e5).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) || from > today) from = new Date(Date.now() - 160 * 864e5).toISOString().slice(0, 10);
  if (from < min) from = min;
  const cached = await getJson(env.SKOV, heatKey(farm, shed));
  if (cached && cached.v === 2 && cached.from <= from && Date.now() - cached.at < WATER_KEEP_MS) return cached;
  const { rec, login } = await openLogin(env, farm);
  const ids = shedsFrom(await skovGet(rec.site, login, 'locations'));
  const loc = Object.keys(ids).find(k => ids[k] === shed);
  if (!loc) throw new Error('Shed ' + shed + ' is not in FarmOnline');
  const end = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  const n = Math.min(HIST_BACK + 5, Math.round((Date.parse(end) - Date.parse(from)) / 864e5) + 2);
  const seen = {};   // how far back SKOV's history goes, per value (shown when the batch before can't be found)
  const series = async (name, cat) => {
    const j = await skovGet(rec.site, login, `keyvalues?Name=${name}${cat ? '&category=' + cat : ''}&Location=${loc}&HistoryStart=${from}T00:00:00&HistoryEnd=${end}T00:00:00&HistorySamples=${Math.min(2 * HIST_BACK + 10, n * 2)}`);
    const k = (j || []).find(x => x && x.Values && x.TimeStamps) || null, g = onGrid(k, from, 864e5, Date.now(), true), days = {};
    for (const [d, v] of Object.entries(g.at)) { const val = num(v); if (val != null) days[d] = Math.round(val * 100) / 100; }
    if (g.n) seen[name] = { n: g.n, first: g.first, last: g.last };
    return days;
  };
  const out = { at: Date.now(), from, v: 2, shed, cat: '', heaters: {}, dayNo: {}, minOut: {}, seen };
  let cat = null;
  for (const c of ['ClimateCategory', '', 'BroilerProdCategory']) { const t = await series('HouseHeatingHeaterTotal1', c).catch(() => ({})); if (Object.keys(t).length) { cat = c; out.heaters['1'] = t; break; } }
  if (cat == null) return out;
  out.cat = cat;
  const more = await Promise.all([2, 3, 4, 5, 6, 7, 8].map(i => series('HouseHeatingHeaterTotal' + i, cat).catch(() => ({}))));
  more.forEach((t, i) => { if (Object.keys(t).length) out.heaters[String(i + 2)] = t; });
  const [dn, mo] = await Promise.all([series('DayNumber', 'BroilerProdCategory').then(t => Object.keys(t).length ? t : series('DayNumber', '')).catch(() => ({})),
    series('MinOutsideTempPerDay', 'ClimateCategory').then(t => Object.keys(t).length ? t : series('MinOutsideTempPerDay', '')).catch(() => ({}))]);
  out.dayNo = dn;
  for (const [k, v] of Object.entries(mo)) out.minOut[prevDay(k)] = v;   // stamped at the midnight that ends the day (carried to the next one)
  await putJson(env.SKOV, heatKey(farm, shed), out);
  return out;
}

// ---------- Daily shed cards ----------
const cleanCode = s => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
const CARD_FIELDS = /^[a-zA-Z][a-zA-Z0-9]{0,23}$/;
function cleanCard(c) {
  if (!c || !/^\d{4}-\d{2}-\d{2}$/.test(String(c.date || '')) || !/^\d{1,2}$/.test(String(c.shed || ''))) return null;
  const values = {};
  for (const [k, v] of Object.entries(c.values || {}).slice(0, 80)) if (CARD_FIELDS.test(k) && v != null && v !== '') values[k] = clip(v, 120);
  return { date: c.date, shed: String(Number(c.shed)), batch: clip(c.batch, 20), entity: clip(c.entity, 40), age: num(c.age), values, at: num(c.at) || Date.now(), by: clip(c.by, 60) };
}
const cardCut = () => new Date(Date.now() - CARD_KEEP_DAYS * 864e5).toISOString().slice(0, 10);
function trimCards(rec) {
  const cut = cardCut();
  for (const id of Object.keys(rec.cards)) if (id.slice(0, 10) < cut) { delete rec.cards[id]; delete rec.marks[id]; }
  for (const id of Object.keys(rec.marks)) if (!rec.cards[id]) delete rec.marks[id];
  for (const id of Object.keys(rec.clr || {})) if (id.slice(0, 10) < cut) delete rec.clr[id];
}
// THE OFFICE'S TICKS ARE KEPT ON THEIR OWN (2026-12-27): omarks:<farm>, written only by the script; cards:<farm> only by
// ProdWise. In one record, a tick from the office saved an older copy over the cards applied during a run, and they were gone.
// rec.clr[id] = { pmts, ileader, chg }: when ProdWise cleared a tick, or the card's figures changed; older ticks don't count.
// A shed filled from the figures before a change (the run read the cards earlier) has to be filled again.
const omKey = farm => `omarks:${farm}`;
async function loadCards(env, farm) {
  const [a, om] = await Promise.all([getJson(env.SKOV, cardsKey(farm)), getJson(env.SKOV, omKey(farm))]);
  const rec = a || { cards: {}, marks: {} };
  rec.marks = rec.marks || {}; rec.clr = rec.clr || {};
  for (const [id, o] of Object.entries(om || {})) {
    if (!rec.cards[id]) continue;
    const c = rec.clr[id] || {};
    for (const sy of ['pmts', 'ileader']) {
      const m = rec.marks[id] || {};
      if (!o[sy] || o[sy] <= (c[sy] || 0) || o[sy] < (m[sy] || 0)) continue;
      if (c.chg && o[sy + 'From'] && o[sy + 'From'] < c.chg) { rec.marks[id] = { ...m, [sy + 'Redo']: 1 }; continue; }
      rec.marks[id] = { ...m, [sy]: o[sy], [sy + 'How']: o[sy + 'How'], [sy + 'Diff']: o[sy + 'Diff'] || '' };
      delete rec.marks[id][sy + 'Redo'];
    }
  }
  return rec;
}
// ---------- iLeader Master Batch Record items (2026-12-17) ----------
// feed: a received load (Delivery) or a silo's Sunday reading (Week End Stock); pick: a pickup with the kill sheet's weight
const MB_TYPES = ['Delivery', 'Week End Stock'], MB_FT = ['STARTER CC', 'GROWER', 'FINISHER', 'WITHDRAWAL'];
const ints = (a, max) => [...new Set((Array.isArray(a) ? a : []).map(Number).filter(n => Number.isInteger(n) && n > 0 && n <= max))].sort((x, y) => x - y).slice(0, 16);
function cleanMb(x) {
  if (!x || !/^[LPSHD][A-Za-z0-9_-]{1,40}$/.test(String(x.id || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(x.date || ''))) return null;
  if (x.k === 'pop' || x.k === 'don') {   // 2026-12-28: a placed shed (Shed Population) / one donor of it (Shed Donor)
    const shed = Number(x.shed), birds = Number(x.birds), g = Number(x.g), wk = Number(x.wk), docket = clip(String(x.docket || '').trim(), 20), flock = clip(String(x.flock || '').trim(), 20);
    if (!(Number.isInteger(shed) && shed > 0 && shed < 100 && birds > 0)) return null;
    if (x.k === 'pop') return docket ? { id: x.id, k: 'pop', date: x.date, shed, docket, birds: Math.round(birds) } : null;
    return flock && g > 0 && g < 100 && wk > 0 && wk < 100 ? { id: x.id, k: 'don', date: x.date, shed, flock, birds: Math.round(birds), g: Math.round(g * 10) / 10, wk: Math.round(wk) } : null;
  }
  if (x.k === 'pick') {
    const shed = Number(x.shed), birds = Number(x.birds), kg = Number(x.kg);
    if (!(shed > 0 && shed < 100 && birds > 0 && kg > 0)) return null;
    return { id: x.id, k: 'pick', date: x.date, shed, birds: Math.round(birds), kg: Math.round(kg), age: Number.isFinite(Number(x.age)) ? Math.round(Number(x.age)) : null };
  }
  const kg = Number(x.kg), sheds = ints(x.sheds, 99), silos = ints(x.silos, 999);
  if (!MB_TYPES.includes(x.type) || !MB_FT.includes(x.ft) || !(kg > 0) || !sheds.length || !silos.length) return null;
  return { id: x.id, k: 'feed', type: x.type, date: x.date, docket: clip(String(x.docket || '').replace(/\s/g, ''), 20), ft: x.ft, kg: Math.round(kg), sheds, silos };
}
// pop / don: only read when a run has some, so what was read before is kept (null = never read)
function cleanSeen(b, old) {
  const keep = k => old && old.batch === clip(b.batch, 20) && old[k] || null;
  const pop = Array.isArray(b.pop) ? b.pop.slice(0, 100).map(x => ({ k: num(x.k), shed: num(x.shed), docket: clip(x.docket, 20), date: clip(x.date, 10), birds: num(x.birds) })) : keep('pop');
  const don = Array.isArray(b.don) ? b.don.slice(0, 200).map(x => ({ k: num(x.k), shed: num(x.shed), flock: clip(x.flock, 40), birds: num(x.birds), g: num(x.g), wk: num(x.wk) })) : keep('don');
  const f = (Array.isArray(b.feed) ? b.feed : []).slice(0, 400).map(x => ({ k: num(x.k), type: clip(x.type, 30), sheds: ints(x.sheds, 99), silos: ints(x.silos, 999), docket: clip(x.docket, 20), date: clip(x.date, 10), ft: clip(x.ft, 20), kg: num(x.kg) }));
  const p = (Array.isArray(b.pick) ? b.pick : []).slice(0, 400).map(x => ({ k: num(x.k), shed: num(x.shed), date: clip(x.date, 10), birds: num(x.birds), kg: num(x.kg), age: num(x.age) }));
  return { batch: clip(b.batch, 20), feed: f, pick: p, pop, don, signed: !!b.signed };
}
async function cardRole(request, env, farm) {
  const key = request.headers.get('X-Card-Key') || '';
  const rec = await getJson(env.SKOV, cardKeyKey(farm));
  return !!(key && rec && rec.hash && rec.hash === await sha256(key));
}

// ---------- Send to the office computer ----------
const runActive = r => !!r && RUN_LIVE.includes(r.state) && Date.now() - (r.upd || r.at) < 12 * 3600e3;
// STOP IS KEPT ON ITS OWN (2026-12-27, the user: "I cant stop it"). The office saves its progress into the run record, and
// KV may hand it a copy up to a minute old: a Stop written into that record was saved over and lost. So Stop has its own
// key, stop:<farm> = { run, at, force }, that only ProdWise writes, and every read of the run goes through loadRun.
// "End now" (force), a run that isn't filling a shed, or a Stop not answered in 3 minutes: the run is over.
const stopKey = farm => `stop:${farm}`, STOP_WAIT_MS = 3 * 60e3;
// EACH RUN HAS ITS OWN RECORD (2026-12-27): run:<farm>:<id>, and cur:<farm> = { id, at } says which one is going. Only Send
// writes cur. With one record for all, an office still finishing a shed saved its old run over the one just sent.
// (run:<farm> is the old single record: still read until the next Send.)
const curKey = farm => `cur:${farm}`, RUN_KEEP_S = 30 * 86400;
async function loadRun(env, farm, id) {
  const [cur, s] = await Promise.all([getJson(env.SKOV, curKey(farm)), getJson(env.SKOV, stopKey(farm))]);
  const want = id || (cur && cur.id);
  let key = want ? `${runKey(farm)}:${want}` : runKey(farm), r = await getJson(env.SKOV, key);
  if (!r && (id || !cur)) { key = runKey(farm); r = await getJson(env.SKOV, key); }
  if (!r || (id && r.id !== id)) return null;
  Object.defineProperty(r, '_key', { value: key });   // not saved, not sent
  if (r.state === 'done' || r.state === 'stopped') return r;
  if (cur && cur.id !== r.id && cur.at > r.at) { r.stopReq = true; r.state = 'stopped'; r.stoppedBy = 'prodwise'; r.endAt = cur.at; return r; }   // a newer one was sent
  if (!s || s.run !== r.id) return r;
  r.stopReq = true;
  if (s.force || r.state !== 'running' || Date.now() - s.at > STOP_WAIT_MS) { r.state = 'stopped'; r.stoppedBy = 'prodwise'; r.endAt = s.at; }
  return r;
}
const saveRun = (env, farm, r, key) => env.SKOV.put(key || r._key, JSON.stringify(r), { expirationTtl: RUN_KEEP_S });
async function runAlert(env, farm, title, body) {
  const q = (await getJson(env.KEYS, `runq:${farm}`)) || [];
  q.push({ at: Date.now(), title: clip(title, 80), body: clip(body, 240) });
  await putJson(env.KEYS, `runq:${farm}`, q.slice(-10));
}
const sysName = s => s === 'ileader' ? 'iLeader' : 'PMTS';
function runSummary(r) {
  const part = s => { const ids = s === 'pmts' ? r.pm : r.il, res = (r.res || {})[s] || {}; if (!ids.length) return ''; const ok = ids.filter(id => res[id] && res[id].ok).length, bad = ids.filter(id => res[id] && !res[id].ok);
    return `${sysName(s)} ${ok} of ${ids.length} saved${bad.length ? ` (${bad.map(id => 'Shed ' + id.split('|')[1] + ': ' + res[id].why).join('; ')})` : ''}`; };
  const mb = r.mb || [], mres = (r.res || {}).mbr || {};
  const mbPart = mb.length ? `iLeader batch record ${mb.filter(id => mres[id] && mres[id].ok).length} of ${mb.length} saved${mb.some(id => mres[id] && !mres[id].ok) ? ` (${mb.filter(id => mres[id] && !mres[id].ok).map(id => mres[id].why).join('; ')})` : ''}` : '';
  return [part('pmts'), part('ileader'), mbPart].filter(Boolean).join(' · ');
}
// One batch's record. The first time, what the old one-batch record held for it is taken over.
const mbBatch = b => { const x = clip(b, 20); return /^[A-Za-z0-9_-]{1,20}$/.test(x) ? x : ''; };
const mbKeyOf = (farm, batch) => batch ? `${mbKey(farm)}:${batch}` : mbKey(farm);
async function loadMb(env, farm, batch) {
  const none = { items: {}, upd: {}, seen: null }, rec = await getJson(env.SKOV, mbKeyOf(farm, batch));
  if (rec || !batch) return rec || none;
  const old = await getJson(env.SKOV, mbKey(farm));
  return old && String(old.batch) === batch ? old : none;
}
// "2703:H1" → ['2703', 'H1'];  "H1" → ['', 'H1']
const mbSplit = id => { const s = String(id), i = s.indexOf(':'); return i < 0 ? ['', s] : [mbBatch(s.slice(0, i)), s.slice(i + 1)]; };
// the script's side
async function runScript(action, env, farm, b) {
  const now = Date.now();
  if (action === 'officepoll') {
    const site = b.site === 'ileader' ? 'ileader' : 'pmts', st = b.st && typeof b.st === 'object' ? b.st : {};
    const r = await loadRun(env, farm), live = runActive(r);
    const o = (await getJson(env.SKOV, officeKey(farm))) || {};
    const prev = o[site] || {}, next = { state: clip(st.state, 20), busy: live ? !!st.busy : !!prev.busy, ver: clip(st.ver, 10), il: clip(st.il, 20) };
    const changed = ['state', 'busy', 'ver', 'il'].some(k => (prev[k] || '') !== (next[k] || ''));
    if (changed || !prev.seen || now - prev.seen > OFFICE_WRITE_MS) { o[site] = { ...next, seen: now }; await putJson(env.SKOV, officeKey(farm), o); }
    // a run stopped in the last 20 minutes is still told to the script, with stopReq, so a tab still filling it stops
    const told = live || (r && r.state === 'stopped' && now - (r.endAt || 0) < 20 * 60e3);
    return { s: 200, b: { run: told ? { ...r, stopReq: live ? r.stopReq : true } : null } };
  }
  if (action === 'mblist' || action === 'mbseen' || action === 'mbdone') {
    const bt = b.v >= 3 ? mbBatch(b.batch) : '', rec = await loadMb(env, farm, bt);
    if (action === 'mblist') return { s: 200, b: { batch: rec.batch || '', items: Object.values(rec.items || {}), upd: rec.upd || {}, seen: rec.seen || null } };
    if (action === 'mbseen') {
      const seen = cleanSeen(b, rec.seen), old = rec.seen ? JSON.stringify({ ...rec.seen, at: 0 }) : '';
      if (old === JSON.stringify({ ...seen, at: 0 })) return { s: 200, b: { ok: true, same: true } };   // free-plan writes
      rec.seen = { ...seen, at: now }; await putJson(env.SKOV, mbKeyOf(farm, bt), rec); return { s: 200, b: { ok: true } };
    }
    const id = String(b.id || '');
    if (rec.upd && rec.upd[id]) { delete rec.upd[id]; await putJson(env.SKOV, mbKeyOf(farm, bt), rec); }
    return { s: 200, b: { ok: true } };
  }
  // runupdate
  const r = await loadRun(env, farm, String(b.run || '-'));
  if (!r) return { s: 400, b: { error: 'No such run', stop: true } };
  const over = r.state === 'stopped';   // ended: a shed saved after that still counts, but the run never starts again
  if (over) { if (!b.res) return { s: 200, b: { ok: true, stop: true } }; b = { run: b.run, res: b.res }; }
  const was = r.state, wasWait = !!r.ilWait;
  if (b.res && typeof b.res === 'object') {
    const sys = b.res.sys === 'ileader' ? 'ileader' : b.res.sys === 'mbr' ? 'mbr' : 'pmts', id = String(b.res.id || '');
    if ((sys === 'pmts' ? r.pm : sys === 'mbr' ? (r.mb || []) : r.il).includes(id)) { r.res = r.res || { pmts: {}, ileader: {} }; r.res[sys] = r.res[sys] || {}; r.res[sys][id] = { ok: !!b.res.ok, why: clip(b.res.why, 160), at: now }; }
  }
  if (b.phase === 'pmts' || b.phase === 'ileader' || b.phase === 'mbr') r.phase = b.phase;
  if (typeof b.ilWait === 'boolean') r.ilWait = b.ilWait;
  if (b.note != null) r.note = clip(b.note, 200);
  // Stop was tapped in ProdWise and the office then paused or waited: the run is over (2026-12-16: it showed "Stopping…" forever)
  if (r.stopReq && (b.state === 'paused' || b.state === 'waiting' || b.state === 'queued')) { b.state = 'stopped'; if (!b.by) b.by = 'prodwise'; }
  if (b.state && ['waiting', 'running', 'paused', 'done', 'stopped', 'queued'].includes(b.state)) { if (b.state === 'running' && was !== 'running') r.readAt = now; r.state = b.state; if (b.state === 'running' && !r.startedAt) r.startedAt = now; if (b.state === 'done' || b.state === 'stopped') r.endAt = now; }
  if (b.by) r.stoppedBy = clip(b.by, 40);
  r.upd = now;
  await saveRun(env, farm, r);
  if (r.ilWait && !wasWait) await runAlert(env, farm, 'iLeader is waiting for Sophos', `${runSummary(r) || 'PMTS done'}. iLeader can't be reached, so ${r.il.length ? `${r.il.length} shed${r.il.length === 1 ? ' is' : 's are'}` : 'the batch record is'} waiting. Sign Sophos in (AnyDesk) and it carries on by itself.`);
  if (r.state !== was && r.state === 'done') await runAlert(env, farm, 'Shed cards sent', runSummary(r) + '.');
  if (r.state !== was && r.state === 'waiting' && was === 'running') await runAlert(env, farm, 'Shed cards: waiting at the office', `${r.note || 'It is waiting.'} ${runSummary(r)}`.trim());
  if (r.state !== was && r.state === 'paused') await runAlert(env, farm, 'Shed cards: the office computer needs you', `${r.note || 'It paused.'} ${runSummary(r)}`.trim());
  if (r.state !== was && r.state === 'stopped' && r.stoppedBy === 'office') await runAlert(env, farm, 'Shed cards stopped at the office', `Someone pressed Stop on the office computer. ${runSummary(r)}`.trim());
  return { s: 200, b: { ok: true, stop: over || !!r.stopReq } };
}
// the hourly check: a run nobody picked up
async function runWatch(env) {
  let cursor;
  do {
    const page = await env.SKOV.list({ prefix: 'cur:', cursor });
    for (const k of page.keys) {
      try {
        const farm = k.name.slice(4), r = await loadRun(env, farm);
        if (!r || !['queued', 'waiting'].includes(r.state) || r.alertedOff || Date.now() - r.at < 30 * 60e3) continue;
        // the office records "I'm here" once an hour; a waiting run's own updates also show it's alive
        const o = (await getJson(env.SKOV, officeKey(farm))) || {}, seen = Math.max((o.pmts || {}).seen || 0, (o.ileader || {}).seen || 0, r.state === 'waiting' ? (r.upd || 0) : 0);
        if (Date.now() - seen < 75 * 60e3) continue;
        r.alertedOff = Date.now(); await saveRun(env, farm, r);
        await runAlert(env, farm, "Office computer hasn't checked in", 'Your shed cards are waiting. The office computer may be asleep, or the PMTS tab is closed. Open it (AnyDesk) and they go.');
      } catch (e) {}
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
}

// ---------- What SKOV has (inventory) ----------
const INV_GROUPS = [
  ['alarm', 'Alarms', /alarm|alert|fail|fault|error|warn/i],
  ['silo', 'Silos, feed and weighing', /silo|feed|auger|hopper|pan\b/i],
  ['weight', 'Bird scales and weights', /weight|scale|gain|uniform|cv\b/i],
  ['water', 'Water', /water|drink|nipple|flow/i],
  ['heat', 'Heating, gas and energy', /heater|heating|gas|energy|power|kwh|fuel|boiler|radiant/i],
  ['air', 'CO₂, ammonia and air quality', /co2|nh3|ammon|oxygen|dust|airq/i],
  ['vent', 'Ventilation, fans and pressure', /vent|fan|inlet|tunnel|cool|pad|airflow|curtain|chimney|pressure|speed/i],
  ['hum', 'Humidity', /humid|\brh\b/i],
  ['temp', 'Temperature', /temp|sensed/i],
  ['light', 'Lighting', /light|lux|dim|dark|dawn|dusk/i],
  ['birds', 'Birds and mortality', /bird|dead|cull|mortal|stock|alive|hatch|removed|day|batch|age/i],
  ['other', 'Other', /./]];
const catName = c => typeof c === 'string' ? c : c && (c.Name || c.Id) || '';
async function inventory(env, farm) {
  const rec = await getJson(env.SKOV, loginKey(farm));
  if (!rec) { const e = new Error('Not connected to SKOV'); e.notConnected = true; throw e; }
  let login;
  try { login = await unseal(env, farm, rec.box); } catch (e) { throw new Error('The saved login could not be opened (SKOV_SECRET changed?). Connect again.'); }
  const [locs, infos] = await Promise.all([skovGet(rec.site, login, 'locations'), skovGet(rec.site, login, 'keyinfos').catch(() => [])]);
  const ids = shedsFrom(locs), shedLocs = Object.keys(ids).sort((a, b) => ids[a] - ids[b]), loc = shedLocs[0];
  if (!loc) throw new Error('No sheds found in FarmOnline');
  const others = [];   // the alarm unit and anything else that isn't a shed
  (function walk(list) { (list || []).forEach(l => { if (l && l.Id && !ids[l.Id] && !(l.Children && l.Children.length)) others.push({ id: l.Id, name: clip(l.Name, 40) }); if (l && l.Children) walk(l.Children); }); })(locs);
  const info = {}, cats = new Set();
  (Array.isArray(infos) ? infos : []).forEach(x => { const n = x && (x.Name || x.name); if (!n) return; const c = catName(x.Category || x.CategoryName || x.category); if (c) cats.add(c);
    info[n] = { u: clip(x.Unit || x.UnitName || x.unit || '', 12), c }; });
  const catList = ['', ...[...cats].slice(0, 24)];
  if (cats.size === 0) catList.push('ClimateCategory', 'BroilerProdCategory');
  const reads = catList.map(c => skovGet(rec.site, login, 'keyvalues?Location=' + loc + (c ? '&category=' + encodeURIComponent(c) : '')).then(r => ({ c, r })).catch(() => ({ c, r: [] })));
  others.slice(0, 2).forEach(o => reads.push(skovGet(rec.site, login, 'keyvalues?Location=' + o.id).then(r => ({ c: '', r, where: o.name })).catch(() => ({ c: '', r: [], where: o.name }))));
  const seen = new Map();
  for (const { c, r, where } of await Promise.all(reads)) for (const v of Array.isArray(r) ? r : []) {
    const k = v && v.Keyinfo && v.Keyinfo.Name; if (!k) continue;
    const key = (where || '') + '|' + k; if (seen.has(key)) continue;
    const raw = v.Value != null && v.Value !== '' ? v.Value : v.RawValue;
    if (raw == null || String(raw).trim() === '') continue;
    const z = num(raw) === 0 || /^(off|false|0(\.0+)?)$/i.test(String(raw).trim());
    seen.set(key, { n: clip(k, 70), v: clip(String(raw), 32), u: (info[k] && info[k].u) || clip(v.Keyinfo.Unit || '', 12), c: clip(c || (info[k] && info[k].c) || catName(v.Keyinfo.Category), 30), z, w: where || '' });
  }
  const groups = INV_GROUPS.map(([k, t]) => ({ k, t, list: [] }));
  for (const x of seen.values()) { const g = INV_GROUPS.findIndex(([, , re]) => re.test(x.n)); groups[g < 0 ? groups.length - 1 : g].list.push(x); }
  groups.forEach(g => { g.list.sort((a, b) => (a.z - b.z) || a.n.localeCompare(b.n)); g.list = g.list.slice(0, 200); });
  const all = [...seen.values()];
  const out = { at: Date.now(), shed: ids[loc], others: others.slice(0, 2).map(o => o.name), names: Object.keys(info).length || null, cats: catList.filter(Boolean),
    filled: all.filter(x => !x.z).length, zero: all.filter(x => x.z).length, groups: groups.filter(g => g.list.length) };
  await putJson(env.SKOV, invKey(farm), out);
  return out;
}
async function status(env, farm) {
  const rec = await getJson(env.SKOV, loginKey(farm));
  if (!rec) return { connected: false };
  const now = await getJson(env.SKOV, nowKey(farm));
  return { connected: true, site: rec.site, user: rec.userHint, at: rec.at, by: rec.by || '', lastOk: rec.lastOk || null, lastErr: rec.lastErr || '', errAt: rec.errAt || null,
    sheds: now ? Object.keys(now.sheds).sort((a, b) => a - b) : [], readAt: now ? now.at : null, climate: now && now.climate || [],
    avgName: rec.avgName || ([...(now && now.climate || [])].find(n => AVG_NAMES.includes(n)) || ''), avgFound: rec.avgProbe ? rec.avgProbe.found : null,
    avgNow: now ? Object.fromEntries(Object.entries(now.sheds).filter(([, x]) => x && x.tAvg != null).map(([id, x]) => [id, x.tAvg])) : {} };
}

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || '';
  if (!env.SKOV || !env.SKOV_SECRET || !env.KEYS) return { s: 501, b: { error: 'The SKOV worker is not set up yet (SKOV storage, KEYS or SKOV_SECRET missing)', setup: true } };
  const text = await request.text();
  if (text.length > (BIG_BODY.includes(action) ? CARD_MAX_BODY : MAX_BODY)) return { s: 413, b: { error: 'Too big' } };
  let b = {}; try { b = text ? JSON.parse(text) : {}; } catch (e) { return { s: 400, b: { error: 'Bad JSON' } }; }
  const farm = slug(b.farm);
  if (!farm) return { s: 400, b: { error: 'No farm' } };
  // The Shed card filler script: its own read-only key, no phone sign-in
  if (action === 'officepoll' || action === 'runupdate' || action === 'mblist' || action === 'mbseen' || action === 'mbdone') {
    if (!(await cardRole(request, env, farm))) return { s: 401, b: { error: 'The ProdWise key is wrong or was turned off. Make a new one in ProdWise › Settings › Shed card filler.', badKey: true } };
    return await runScript(action, env, farm, b);
  }
  if (action === 'cards' || action === 'cardmark') {
    if (!(await cardRole(request, env, farm))) return { s: 401, b: { error: 'The ProdWise key is wrong or was turned off. Make a new one in ProdWise › Settings › Shed card filler.', badKey: true } };
    const rec = await loadCards(env, farm);
    if (action === 'cards') { trimCards(rec); return { s: 200, b: { at: rec.at || null, farmCode: rec.farmCode || '', cards: rec.cards, marks: rec.marks } }; }
    const id = String(b.id || ''), sys = b.sys === 'ileader' ? 'ileader' : b.sys === 'pmts' ? 'pmts' : '';
    if (!sys || !/^\d{4}-\d{2}-\d{2}\|\d{1,3}$/.test(id)) return { s: 400, b: { error: 'No such card' } };
    const how = ['saved', 'posted', 'hand', 'same'].includes(b.how) ? b.how : 'saved';
    const run = await loadRun(env, farm), from = run && run.readAt && run.phase === sys && Date.now() - run.readAt < 12 * 3600e3 ? run.readAt : 0;
    const om = (await getJson(env.SKOV, omKey(farm))) || {}, cut = cardCut();
    for (const k of Object.keys(om)) if (k.slice(0, 10) < cut) delete om[k];
    om[id] = { ...(om[id] || {}), [sys]: Date.now(), [sys + 'How']: how, [sys + 'Diff']: clip(b.diff, 160), [sys + 'From']: from };
    await putJson(env.SKOV, omKey(farm), om);
    const m = { ...(rec.marks[id] || {}), [sys]: om[id][sys], [sys + 'How']: how, [sys + 'Diff']: om[id][sys + 'Diff'] }; delete m[sys + 'Redo'];
    return { s: 200, b: { ok: true, marks: m } };
  }
  const role = await phoneRole(request, env, farm);
  if (role === 'nopw') return { s: 403, b: { error: 'Turn on the farm passwords first (Settings › Security).', needPw: true } };
  if (!role) return { s: 401, b: { error: 'Sign in to this farm with the manager password first.', needKey: true } };
  if (role !== 'manager') return { s: 403, b: { error: 'Managers only' } };

  if (action === 'status') return { s: 200, b: await status(env, farm) };
  if (action === 'connect') {
    const site = cleanSite(b.site), user = clip(String(b.user || '').trim(), 120), pass = clip(String(b.pass || ''), 200);
    if (!site) return { s: 400, b: { error: 'Use your FarmOnline address, like https://yourfarm.connect.farmonline.net' } };
    if (!user || !pass) return { s: 400, b: { error: 'Type the FarmOnline username and password' } };
    try { await skovGet(site, { user, pass }, 'locations'); }
    catch (e) { return { s: e.auth ? 403 : 502, b: { error: e.auth ? 'FarmOnline said the username or password is wrong' : 'Could not reach FarmOnline (' + clip(e.message, 80) + ')' } }; }
    const box = await seal(env, farm, { user, pass });
    await putJson(env.SKOV, loginKey(farm), { site, box, userHint: hideUser(user), at: Date.now(), by: clip(b.name, 60), lastOk: null, lastErr: '' });
    try { await readFarm(env, farm); } catch (e) {}
    return { s: 200, b: { ok: true, ...(await status(env, farm)) } };
  }
  if (action === 'disconnect') { await env.SKOV.delete(loginKey(farm)); await env.SKOV.delete(nowKey(farm)); await env.SKOV.delete(waterKey(farm)); await env.SKOV.delete(climateKey(farm)); await env.SKOV.delete(invKey(farm)); await env.SKOV.delete(whKey(farm)); return { s: 200, b: { ok: true, connected: false } }; }
  if (action === 'now') {
    const last = await getJson(env.SKOV, nowKey(farm));
    const age = last ? Date.now() - last.at : Infinity;
    if (age > FRESH_MS || (b.refresh && age > LIVE_EVERY_MS)) {
      try { return { s: 200, b: await readFarm(env, farm) }; }
      catch (e) { if (e.notConnected) return { s: 200, b: { connected: false } }; if (last) return { s: 200, b: { ...last, stale: true, error: clip(e.message, 200) } }; return { s: 502, b: { error: clip(e.message, 200) } }; }
    }
    return { s: 200, b: last };
  }
  if (action === 'water') {
    try { return { s: 200, b: await waterHistory(env, farm, b.from) }; }
    catch (e) { return e.notConnected ? { s: 200, b: { connected: false } } : { s: 502, b: { error: clip(e.message, 200) } }; }
  }
  if (action === 'history') return { s: 200, b: (await getJson(env.SKOV, histKey(farm))) || { start: null, days: {} } };
  if (action === 'inventory') {
    const last = await getJson(env.SKOV, invKey(farm));
    if (last && !b.refresh && Date.now() - last.at < 3600e3) return { s: 200, b: last };
    try { return { s: 200, b: await inventory(env, farm) }; }
    catch (e) { if (e.notConnected) return { s: 200, b: { connected: false } }; if (last) return { s: 200, b: { ...last, stale: true, error: clip(e.message, 200) } }; return { s: 502, b: { error: clip(e.message, 200) } }; }
  }
  if (action === 'waterhour') {
    try { return { s: 200, b: await waterHours(env, farm) }; }
    catch (e) { return e.notConnected ? { s: 200, b: { connected: false } } : { s: 502, b: { error: clip(e.message, 200) } }; }
  }
  if (action === 'heat') {
    try { return { s: 200, b: await heatHistory(env, farm, b.shed, b.from) }; }
    catch (e) { return e.notConnected ? { s: 200, b: { connected: false } } : { s: 502, b: { error: clip(e.message, 200) } }; }
  }
  if (action === 'climate') {
    try { return { s: 200, b: await climateHistory(env, farm, b.from) }; }
    catch (e) { return e.notConnected ? { s: 200, b: { connected: false } } : { s: 502, b: { error: clip(e.message, 200) } }; }
  }
  if (action === 'cardsave') {
    const rec = await loadCards(env, farm);
    let n = 0;
    for (const c of (Array.isArray(b.cards) ? b.cards : []).slice(0, 200)) {
      const x = cleanCard(c); if (!x) continue;
      const id = x.date + '|' + x.shed;
      const old = rec.cards[id];
      // a changed card has to be filled again; where it was already in PMTS / iLeader, the script may overwrite
      // that record this time (redo) instead of leaving it as 'already had figures' (2026-12-17)
      if (old && JSON.stringify(old.values) !== JSON.stringify(x.values)) {
        const m = rec.marks[id] || {}, redo = {};
        ['pmts', 'ileader'].forEach(sy => { if (m[sy] || m[sy + 'Redo']) redo[sy + 'Redo'] = 1; });
        if (Object.keys(redo).length) rec.marks[id] = redo; else delete rec.marks[id];
        const t = Date.now(); rec.clr[id] = { pmts: t, ileader: t, chg: t };
      }
      rec.cards[id] = x; n++;
    }
    for (const id of (Array.isArray(b.remove) ? b.remove : []).slice(0, 200)) { delete rec.cards[String(id)]; delete rec.marks[String(id)]; const t = Date.now(); rec.clr[String(id)] = { pmts: t, ileader: t }; }
    if (b.farmCode != null) rec.farmCode = cleanCode(b.farmCode);
    if (b.defaults && typeof b.defaults === 'object') { const d = {}; for (const [k, v] of Object.entries(b.defaults).slice(0, 40)) if (CARD_FIELDS.test(k) && v != null) d[k] = clip(v, 60); rec.defaults = d; }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.start || '')) && (!rec.start || b.start < rec.start)) rec.start = b.start;
    rec.at = Date.now(); trimCards(rec);
    await putJson(env.SKOV, cardsKey(farm), rec);
    return { s: 200, b: { ok: true, saved: n, farmCode: rec.farmCode || '', marks: rec.marks } };
  }
  if (action === 'cardlist') {
    const rec = await loadCards(env, farm);
    const k = await getJson(env.SKOV, cardKeyKey(farm));
    trimCards(rec);
    return { s: 200, b: { at: rec.at || null, farmCode: rec.farmCode || '', defaults: rec.defaults || null, start: rec.start || null, cards: rec.cards, marks: rec.marks, keyOn: !!(k && k.hash), keyAt: k ? k.at : null } };
  }
  if (action === 'cardhand') {
    const rec = await loadCards(env, farm);
    const syss = b.sys === 'both' ? ['pmts', 'ileader'] : b.sys === 'ileader' ? ['ileader'] : ['pmts'];
    let n = 0;
    for (const id of (Array.isArray(b.ids) ? b.ids : []).slice(0, 200).map(String)) {
      if (!rec.cards[id]) continue;
      const m = rec.marks[id] = rec.marks[id] || {};
      for (const sy of syss) {
        if (b.on) { m[sy] = Date.now(); m[sy + 'How'] = 'manual'; m[sy + 'Diff'] = ''; delete m[sy + 'Redo']; }
        else if (m[sy + 'How'] === 'manual' || b.reset) { delete m[sy]; delete m[sy + 'How']; delete m[sy + 'Diff']; rec.clr[id] = { ...(rec.clr[id] || {}), [sy]: Date.now() }; if (b.reset) m[sy + 'Redo'] = 1; }   // reset: the record was deleted (or is wrong) there, send it again
      }
      n++;
    }
    await putJson(env.SKOV, cardsKey(farm), rec);
    return { s: 200, b: { ok: true, n, marks: rec.marks } };
  }
  if (action === 'runstatus') {
    const r = await loadRun(env, farm), mb = await getJson(env.SKOV, mbKey(farm)), mbs = {};
    for (const k of [...new Set((Array.isArray(b.batches) ? b.batches : []).map(mbBatch).filter(Boolean))].slice(0, 4)) { const m = await loadMb(env, farm, k); mbs[k] = { seen: m.seen || null, upd: m.upd || {} }; }
    return { s: 200, b: { office: (await getJson(env.SKOV, officeKey(farm))) || null, run: r || null, now: Date.now(), mbv: 3, mbs, mb: mb ? { batch: mb.batch || '', seen: mb.seen || null, upd: mb.upd || {}, at: mb.at || null } : null } };
  }
  if (action === 'mbsave') {
    const bt = b.v >= 3 ? mbBatch(b.batch) : '', rec = await loadMb(env, farm, bt);
    const items = {};
    for (const x of (Array.isArray(b.items) ? b.items : []).slice(0, 300)) { const c = cleanMb(x); if (c) items[c.id] = c; }
    rec.items = items; rec.batch = clip(b.batch, 20); rec.at = Date.now();
    for (const id of Object.keys(rec.upd || {})) if (!items[id]) delete rec.upd[id];
    if (rec.seen && rec.seen.batch && rec.seen.batch !== rec.batch) rec.seen = null;   // a new batch: a new batch record
    await putJson(env.SKOV, mbKeyOf(farm, bt), rec);
    return { s: 200, b: { ok: true, n: Object.keys(items).length } };
  }
  if (action === 'mbupd') {
    const bt = b.v >= 3 ? mbBatch(b.batch) : '', rec = await loadMb(env, farm, bt);
    rec.upd = rec.upd || {};
    for (const id of (Array.isArray(b.ids) ? b.ids : []).slice(0, 300).map(String)) { if (!rec.items[id]) continue; if (b.on) rec.upd[id] = Date.now(); else delete rec.upd[id]; }
    await putJson(env.SKOV, mbKeyOf(farm, bt), rec);
    return { s: 200, b: { ok: true, upd: rec.upd } };
  }
  if (action === 'runsend') {
    const cur = await loadRun(env, farm);
    if (runActive(cur)) return { s: 409, b: { error: 'A run is already going. Stop it first, or wait for it to finish.', run: cur } };
    const rec = await loadCards(env, farm);
    const ok = id => !!rec.cards[id], pick = a => [...new Set((Array.isArray(a) ? a : []).map(String))].filter(ok).slice(0, 120)
      .sort((x, y) => (x.slice(0, 10) < y.slice(0, 10) ? -1 : x.slice(0, 10) > y.slice(0, 10) ? 1 : 0) || Number(x.split('|')[1]) - Number(y.split('|')[1]));
    const pm = pick(b.pm), il = pick(b.il);
    const want = [...new Set((Array.isArray(b.mb) ? b.mb : []).map(String))].slice(0, 400), recs = {};
    for (const k of [...new Set(want.map(id => mbSplit(id)[0]))].slice(0, 4)) recs[k] = (await loadMb(env, farm, k)).items || {};
    const mb = want.filter(id => { const [k, x] = mbSplit(id); return !!(recs[k] && recs[k][x]); }).slice(0, 200);
    if (!pm.length && !il.length && !mb.length) return { s: 400, b: { error: 'Nothing to send: apply the cards first.' } };
    const r = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), upd: Date.now(), by: clip(b.name, 40), pm, il, mb, state: 'queued', phase: pm.length ? 'pmts' : il.length ? 'ileader' : 'mbr', res: { pmts: {}, ileader: {}, mbr: {} }, ilWait: false, stopReq: false, note: '' };
    await saveRun(env, farm, r, `${runKey(farm)}:${r.id}`);
    await putJson(env.SKOV, curKey(farm), { id: r.id, at: r.at });
    return { s: 200, b: { ok: true, run: r } };
  }
  if (action === 'runstop') {
    const r = await loadRun(env, farm);
    if (!runActive(r)) return { s: 200, b: { ok: true, run: r || null } };
    const had = await getJson(env.SKOV, stopKey(farm)), same = had && had.run === r.id;
    if (!same || (b.force && !had.force)) await putJson(env.SKOV, stopKey(farm), { run: r.id, at: same ? had.at : Date.now(), force: !!b.force });
    r.stopReq = true;
    // force (2026-12-16): "End now" in ProdWise, when the office hasn't answered a Stop (it showed "Stopping…" forever)
    if (r.state === 'queued' || r.state === 'waiting' || r.state === 'paused' || b.force) { r.state = 'stopped'; r.endAt = Date.now(); r.stoppedBy = 'prodwise'; }
    // the run record itself is left to the office: loadRun puts the two together
    return { s: 200, b: { ok: true, run: r } };
  }
  if (action === 'cardkey') {
    if (b.off) { await env.SKOV.delete(cardKeyKey(farm)); return { s: 200, b: { ok: true, keyOn: false } }; }
    const raw = crypto.getRandomValues(new Uint8Array(24));
    const key = b64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await putJson(env.SKOV, cardKeyKey(farm), { hash: await sha256(key), at: Date.now(), by: clip(b.name, 60) });
    return { s: 200, b: { ok: true, key, keyOn: true } };
  }
  return { s: 400, b: { error: 'Unknown action' } };
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request.headers.get('Origin') || '');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return new Response('Farm SKOV worker', { status: 200, headers: cors });
    let r;
    try { r = await handle(request, env, ctx); } catch (e) { r = { s: 500, b: { error: 'Server error: ' + clip(e.message, 120) } }; }
    return new Response(JSON.stringify(r.b), { status: r.s, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  },
  // Every hour: read every connected farm, so the history fills in even when nobody opens ProdWise
  async scheduled(event, env, ctx) {
    if (!env.SKOV || !env.SKOV_SECRET) return;
    let cursor;
    do {
      const page = await env.SKOV.list({ prefix: 'login:', cursor });
      for (const k of page.keys) { try { await readFarm(env, k.name.slice(6)); } catch (e) {} }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
    if (env.KEYS) { try { await runWatch(env); } catch (e) {} }
  },
};
