// ProdWise AI — the morning greeting and "✨ Ask the farm", on Cloudflare Workers AI (free daily allowance).
//
//   POST /ai/<farm-slug>   { mode: 'ross' | 'greet' | 'ask', part, name, facts, context, ... }
//   'ross'  → Plumo, the farm's AI (Ross until 2026-10-29, Cluck until 2026-10-31), writes the morning report:
//             part 'main'  → JSON {overview, plan:[{fact,title,why}], crew, warnings:[...], weather}
//             part 'sheds' → JSON {sheds:{"1":"note",…}}
//   'greet' → a plain 2–3 sentence summary (older app versions)
//                          → { text, src, left }  or, when the manager asks for a change, { actions: [...], text, left }
//
// Changes (2026-10-25): the AI never changes anything itself. It turns "Shed 1 mortality 2156" or "move Shed 5's
// pickup to Monday" into proposed actions; the app checks them, shows a confirm card and applies them only after
// the manager taps Confirm, through the app's own save code.
//
// Setup in the Cloudflare dashboard (Workers & Pages → Create → Worker, name it "prodwise-ai", paste this file):
//   • Settings → Bindings → Add → Workers AI, variable name AI            (required)
//   • Settings → Bindings → Add → KV namespace: the sync server's KEYS    (optional: only the manager may ask)
//   • Settings → Bindings → Add → KV namespace: a new one, variable USAGE (optional: daily limit per farm)
//
// CLAUDE FOR THE MORNING REPORT (2026-12-13, optional — paid, prepaid credit):
//   • Settings → Variables and Secrets → Add → type Secret, name ANTHROPIC_API_KEY, value = your key from
//     platform.claude.com (Console → API Keys). Never put the key in the app or in a chat.
//   • The USAGE KV binding above is REQUIRED for Claude (it holds the month's spend and today's saved report).
//     Without it the worker never calls Claude.
//   • Optional plain-text variables: CLAUDE_MONTH_BUDGET (US$, default 3), CLAUDE_EFFORT (low | medium, default low).
//   Once a day per farm the app sends the whole farm report; Claude writes the morning report (overview, plan, crew,
//   warnings, weather and a note per shed) in ONE request, saved for the day — a second device or a reopen gets the
//   saved copy at no cost. The model steps down as the month's spend grows, to stretch the credit:
//     Opus 5.5 until 60 % of the month budget → Sonnet 5.5 until 90 % → Haiku 5.5 until 100 % → the free AI below.
//   Any Claude problem (credit used up, key wrong, busy) falls back to the free AI the same morning.
//   "Ask the farm" and the old greeting always use the free AI, so they never spend the credit.
//
// Free plan: 10,000 neurons a day for the whole account. When they're used up Workers AI refuses until
// 00:00 UTC — there is never a bill. The app then shows the plain facts instead.
// The app sends only a short summary of today's numbers, never the farm file. Nothing is stored here
// except a per-farm question count (USAGE) that expires after two days.

const ALLOWED_ORIGINS = ['https://vonrmangaron.github.io'];
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'];   // first one that works
const DAILY_LIMIT = 40;          // questions + greetings per farm per day (only with USAGE bound)
const MAX_BODY = 200 * 1024;     // the morning report carries the whole farm report (~50 KB)
const CLAUDE_MODELS = [          // US$ per million tokens (input, output); thinking counts as output
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', inP: 4, outP: 20, upTo: 0.6, fallback: true },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', inP: 2, outP: 10, upTo: 0.9, fallback: true },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', inP: 0.1, outP: 0.5, upTo: 1.0, fallback: false },
];

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Farm-Device, X-Farm-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
function reply(status, body, cors) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
async function sha256(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// Same rules as the sync server: 'manager' | 'worker' | 'open', or null when refused.
async function phoneRole(request, env, farmSlug) {
  if (!env.KEYS) return 'open';
  const parts = farmSlug.split('-');
  let farm = null, rec = null;
  for (let i = 1; i <= Math.min(parts.length, 6) && !rec; i++) {
    farm = parts.slice(0, i).join('-');
    const v = await env.KEYS.get(`farm:${farm}`);
    rec = v ? JSON.parse(v) : null;
  }
  if (!rec) return 'open';
  const id = request.headers.get('X-Farm-Device'), key = request.headers.get('X-Farm-Key');
  if (id && key) {
    const v = await env.KEYS.get(`dev:${farm}:${id}`);
    const dev = v ? JSON.parse(v) : null;
    if (!dev || dev.keyHash !== await sha256(key) || (dev.role === 'manager' && dev.gen !== rec.mgrGen)) return null;
    return dev.role;
  }
  return rec.locked ? null : 'open';
}

const clip = (s, n) => String(s || '').slice(0, n);
const RULES = `You are the farm assistant inside ProdWise, an app for a broiler (meat chicken) farm.
Use ONLY the FARM DATA given. Never invent numbers, dates, sheds or names. If the data doesn't answer the question, say so plainly.
Write in plain Australian English for a busy farm manager. Units: kg, t (tonnes), birds, days. Dates like "Wed 28 Oct".`;

function buildMessages(b) {
  const name = clip(b.name, 40).trim();
  if (b.mode === 'greet') {
    return [
      { role: 'system', content: `${RULES}
Write the summary for the top of today's Daily report for ${name || 'the farm manager'}: 2–3 sentences, 40–70 words, from TODAY'S FACTS only.
Tone: calm, professional, factual — like a farm supervisor's handover note. Most important first (red, then amber), then one line on how things stand overall.
No greeting, no list, no heading, no emoji, no exclamation marks, no sign-off.` },
      { role: 'user', content: `TODAY'S FACTS (red = act today, amber = keep an eye on, blue = for info, green = fine):\n${clip(b.facts, 4000)}` },
    ];
  }
  if (b.mode === 'ross') {
    const who = name || 'the manager';
    if (b.part === 'sheds') {
      return [
        { role: 'system', content: `You are Plumo, the farm assistant inside ProdWise. ${RULES}
Write one short note per shed for this morning's report: how it is doing and the one thing that matters for it next. Under 16 words each, plain words, no shed number at the start.
Reply with ONLY one JSON object: {"sheds":{"1":"…","2":"…"}} — one key per shed in SHEDS.` },
        { role: 'user', content: `SHEDS:\n${clip(b.context, 6000)}` },
      ];
    }
    return [
      { role: 'system', content: `You are Plumo, the farm assistant inside ProdWise. ${RULES}
Write this morning's report for ${who}. Reply with ONLY one JSON object, nothing before or after:
{"overview":"3–4 sentences. Start with 'Morning ${name || ''}.' then how the day looks, what to do first and why, and how the batch stands overall.",
 "plan":[{"fact":"F3","title":"short instruction, e.g. Book a feed load for Sheds 5–6","why":"one sentence with the useful number or reason"}],
 "crew":"one sentence on the crew's workload today (who is overloaded, unassigned jobs, a suggested move) or empty",
 "warnings":["one sentence each — risks building up, from TRENDS and FACTS"],
 "weather":"1–2 sentences of farm advice for the coming days from WEATHER (heat, cold, rain, wind, on pickup or clean-out days) or empty"}
plan: the 3–5 most important things to do today, most urgent first, each pointing at one FACT id it comes from. warnings: 0–4, only real ones.
Calm, practical, like a good farm supervisor. No emoji, no exclamation marks.` },
      { role: 'user', content: `TODAY: ${clip(b.today, 40)}\n\n${clip(b.context, 16000)}` },
    ];
  }
  const hist = Array.isArray(b.history) ? b.history.slice(-6).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: clip(m.content, 1200) })) : [];
  return [
    { role: 'system', content: `${RULES}
Lead with the answer in one short sentence. Keep it short.
FORMAT: whenever you list 3 or more things (tasks, sheds, dates, jobs), put them in a bullet list — one per line, each line starting with "- " — and give each bullet its useful detail (shed, who it's for, day, number), e.g. "- Weigh Sheds 6 and 7 · Miguel". Group bullets under a short line ending in ":" when it helps (e.g. "Morning:" / "Afternoon:" or "Shed 5:" / "Shed 6:"). Use **bold** only for shed numbers or the key number. No headings, no tables.
On the last line write "From:" and the names of the FARM DATA sections you used, e.g. "From: Silos · Feed loads".

CHANGES: if the manager asks you to change, set, update, move, add or tick something, do NOT answer in sentences.
Reply with ONLY one JSON object, nothing before or after it:
{"say":"one short sentence","actions":[ ... ]}
Allowed actions (use as many as the manager asked for, one per shed or task):
{"type":"set_mortality","shed":1,"total":2156}   total dead birds so far in that shed (a whole number)
{"type":"move_pickup","shed":5,"from":null,"to":"2026-10-26"}   a planned pickup; "from" = its current date if the manager names it, otherwise null for the next one
{"type":"set_cleanout","shed":5,"to":"2026-10-29"}   the shed's clean-out date (its last pickup)
{"type":"add_task","name":"Check drinkers","date":"2026-10-26","who":["Miguel"]}   date null = backlog, who [] = anyone
{"type":"tick_task","name":"Order shavings","date":null}   mark a task done; date only if the manager gives one
Dates are YYYY-MM-DD — use the CALENDAR to turn "Monday", "tomorrow" or "Oct 26" into a date. Shed numbers are whole numbers.
If the change isn't one of these, answer in a sentence that you can't make that change and where to do it in the app.

CALENDAR: ${clip(b.calendar, 900)}

FARM DATA (today: ${clip(b.today, 40)}):
${clip(b.context, 24000)}

TODAY'S FACTS:
${clip(b.facts, 4000)}` },
    ...hist,
    { role: 'user', content: clip(b.question, 600) },
  ];
}


// ── Claude: the morning report in one request ──
const REPORT_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['overview', 'plan', 'crew', 'warnings', 'weather', 'sheds'],
  properties: {
    overview: { type: 'string' },
    plan: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['fact', 'title', 'why'],
      properties: { fact: { type: 'string' }, title: { type: 'string' }, why: { type: 'string' } } } },
    crew: { type: 'string' },
    warnings: { type: 'array', items: { type: 'string' } },
    weather: { type: 'string' },
    sheds: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['shed', 'note'],
      properties: { shed: { type: 'string' }, note: { type: 'string' } } } },
  },
};
// v2 (2026-12-13): the morning report is six cards; the app works out every number and list, Claude writes short lines
const SHED_LINE = { type: 'object', additionalProperties: false, required: ['shed', 'why'], properties: { shed: { type: 'string' }, why: { type: 'string' } } };
const REPORT_SCHEMA_V2 = {
  type: 'object', additionalProperties: false,
  required: ['farm', 'tasks', 'changes', 'litter', 'sheds', 'weather'],
  properties: {
    farm: { type: 'string' },
    tasks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['task', 'tag'], properties: { task: { type: 'string' }, tag: { type: 'string' } } } },
    changes: { type: 'array', items: SHED_LINE },
    litter: { type: 'array', items: SHED_LINE },
    sheds: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['shed', 'note'], properties: { shed: { type: 'string' }, note: { type: 'string' } } } },
    weather: { type: 'string' },
  },
};
function claudePromptV2(b) {
  const name = clip(b.name, 40).trim();
  const system = `You are Plumo, the farm assistant inside ProdWise. ${RULES}
The morning report is six small cards. The app already shows every number, list and table; you write ONLY short lines that say what matters and why. Keep every line short: a farm manager reads this on a phone in the shed.
You get the app's FACTS AND APP NOTES (including the SUDDEN CHANGES and LITTER RISK the app found) and the full FARM REPORT. Connect things across them: weather on pickup days, open repairs, humidity and density against litter, chick source against growth, feed running short.
- farm: 2 sentences, max 45 words: how the whole farm stands and the one thing to get on with today. No greeting.
- tasks: for today's tasks that need a reason or a warning, {task: the task name exactly as in CREW TODAY, tag: 2–4 words, e.g. "before Thu heat"}. Leave out tasks with nothing to add. Max 4.
- changes: one per shed in SUDDEN CHANGES only (never add others): {shed: "5", why: one sentence, max 20 words, on what could cause it or what to check}. Empty if none.
- litter: one per shed flagged in LITTER RISK only: {shed, why: one sentence, max 25 words, what could be wetting the litter, from the numbers}. The manager judges the litter; never say it is wet or dry.
- sheds: one per shed with birds: {shed, note: max 12 words, the one thing that matters next for that shed}.
- weather: 1 sentence, max 30 words, farm advice for the coming days (heat, rain, wind on pickup or clean-out days), or "".
Only use numbers that are in the FACTS or the FARM REPORT. Check the report's "How fresh the data is" before calling anything today's. Calm and practical. No emoji, no exclamation marks.`;
  const user = `TODAY: ${clip(b.today, 40)}\n\nFACTS AND APP NOTES:\n${clip(b.context, 24000)}\n\nFARM REPORT (Markdown):\n${clip(b.report, 150000)}`;
  return { system, user };
}
function claudePrompt(b) {
  const name = clip(b.name, 40).trim();
  const system = `You are Plumo, the farm assistant inside ProdWise. ${RULES}
You get two things: the app's FACTS for today (each with an id like F3) and the full FARM REPORT (every shed, SKOV water and climate, weighings, pickups, silos and feed loads, tasks, repairs, weather, history).
Read the whole FARM REPORT. Your value is connecting things across it: weather on pickup days, open repairs that matter for the coming days, a shed whose water, mortality or weight moved, feed that runs short before a booked load, chick source (DOC, parent flock age) against growth.
Write this morning's report for ${name || 'the manager'}:
- overview: 3–5 sentences. Start with "Morning ${name || ''}." then what matters most today and this week, what to do first and why, and how the batch stands overall.
- plan: the 3–5 most important things to do today, most urgent first. Each "fact" MUST be the id of one FACT marked JOB (e.g. "F3"); title = a short plain instruction naming the same sheds as that fact; why = one sentence with the useful number or reason, using the FARM REPORT.
- crew: one sentence on the crew's workload today, or "".
- warnings: 0–4 real risks building up (from the FARM REPORT), one sentence each, with the numbers.
- weather: 1–2 sentences of farm advice for the coming days (heat, rain, wind on pickup or clean-out days), or "".
- sheds: one note per shed that has birds, under 20 words: how it is doing and the one thing that matters for it next. shed = the shed number as text, e.g. "5".
Only use numbers that are in the FACTS or the FARM REPORT. Check the report's "How fresh the data is" before calling anything today's. Calm and practical, like a good farm supervisor. No emoji, no exclamation marks.`;
  const user = `TODAY: ${clip(b.today, 40)}\n\nFACTS AND APP NOTES:\n${clip(b.context, 20000)}\n\nFARM REPORT (Markdown):\n${clip(b.report, 150000)}`;
  return { system, user };
}
async function claudeSpend(env, month) { return Number(await env.USAGE.get(`spend:${month}`)) || 0; }
function claudePick(spent, budget) { return CLAUDE_MODELS.find(m => spent < budget * m.upTo) || null; }
async function claudeCall(env, model, b, withFormat, noFallback) {
  const v2 = Number(b.v) === 2;
  const { system, user } = v2 ? claudePromptV2(b) : claudePrompt(b);
  const body = { model: model.id, max_tokens: 12000, system, messages: [{ role: 'user', content: user }],
    output_config: { effort: env.CLAUDE_EFFORT === 'medium' ? 'medium' : 'low' } };
  if (withFormat) body.output_config.format = { type: 'json_schema', schema: v2 ? REPORT_SCHEMA_V2 : REPORT_SCHEMA };
  const headers = { 'Content-Type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21' };
  if (model.fallback && !noFallback) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch (e) {}
  return { status: r.status, j: j || {} };
}
// → { main, sheds, label } or null (then the free AI writes the report)
async function claudeReport(env, farm, b) {
  if (!env.ANTHROPIC_API_KEY || !env.USAGE || !String(b.report || '').trim()) return null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.today || '')) ? b.today : new Date().toISOString().slice(0, 10);
  const ck = `claude:${farm}:${day}`, lk = `claudelock:${farm}:${day}`;
  const saved = await env.USAGE.get(ck);
  if (saved) { try { return JSON.parse(saved); } catch (e) {} }
  // another device is writing today's report right now: wait for it rather than pay twice
  if (await env.USAGE.get(lk)) {
    for (let i = 0; i < 12; i++) { await new Promise(r => setTimeout(r, 5000)); const v = await env.USAGE.get(ck); if (v) { try { return JSON.parse(v); } catch (e) {} } }
    return null;
  }
  await env.USAGE.put(lk, '1', { expirationTtl: 180 });
  try {
    const month = day.slice(0, 7), budget = Math.max(0, Number(env.CLAUDE_MONTH_BUDGET) || 3);
    const model = claudePick(await claudeSpend(env, month), budget);
    if (!model) return null;   // this month's budget is used: the free AI writes it
    let r = await claudeCall(env, model, b, true);
    // a 400 about the answer format: ask again without it and read the JSON from the text
    if (r.status === 400 && /fallback|beta/i.test(JSON.stringify(r.j.error || ''))) r = await claudeCall(env, model, b, true, true);
    if (r.status === 400 && /output_config|format|schema/i.test(JSON.stringify(r.j.error || ''))) r = await claudeCall(env, model, b, false, true);
    if (r.status !== 200 || r.j.stop_reason === 'refusal') {   // kept for a day so the app's note can say why
      await env.USAGE.put(`claudeerr:${farm}`, JSON.stringify({ at: Date.now(), status: r.status, stop: r.j.stop_reason || '', error: String((r.j.error && (r.j.error.type + ': ' + r.j.error.message)) || '').slice(0, 300) }), { expirationTtl: 86400 });
      return null;
    }
    const u = r.j.usage || {}, cost = ((u.input_tokens || 0) * model.inP + (u.output_tokens || 0) * model.outP) / 1e6;
    await env.USAGE.put(`spend:${month}`, String(+((await claudeSpend(env, month)) + cost).toFixed(4)), { expirationTtl: 3600 * 24 * 70 });
    const text = (r.j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    const a = text.indexOf('{'), z = text.lastIndexOf('}');
    let out = null; try { out = JSON.parse(text.slice(a, z + 1)); } catch (e) { return null; }
    if (!out || !(out.farm || out.overview || (out.plan && out.plan.length))) return null;
    const sheds = {}; (Array.isArray(out.sheds) ? out.sheds : []).forEach(x => { if (x && x.shed != null && x.note) sheds[String(x.shed).replace(/\D/g, '')] = String(x.note).slice(0, 240); });
    const lines = (a, k) => (Array.isArray(a) ? a : []).filter(x => x && x[k]).slice(0, 12).map(x => ({ shed: String(x.shed || '').replace(/\D/g, ''), [k]: String(x[k]).slice(0, 300) }));
    const main = out.farm != null
      ? { farm: String(out.farm || ''), tasks: (Array.isArray(out.tasks) ? out.tasks : []).filter(x => x && x.task && x.tag).slice(0, 6).map(x => ({ task: String(x.task).slice(0, 120), tag: String(x.tag).slice(0, 40) })),
          changes: lines(out.changes, 'why'), litter: lines(out.litter, 'why'), weather: String(out.weather || '') }
      : { overview: String(out.overview || ''), plan: Array.isArray(out.plan) ? out.plan.slice(0, 6) : [], crew: String(out.crew || ''),
          warnings: Array.isArray(out.warnings) ? out.warnings.slice(0, 4).map(String) : [], weather: String(out.weather || '') };
    const res = { main, sheds, label: (r.j.model && CLAUDE_MODELS.find(m => m.id === r.j.model) || model).label, cost: +cost.toFixed(4) };
    await env.USAGE.put(ck, JSON.stringify(res), { expirationTtl: 172800 });
    return res;
  } catch (e) { return null; }
  finally { try { await env.USAGE.delete(lk); } catch (e) {} }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!ALLOWED_ORIGINS.includes(origin)) return reply(403, { error: 'Not allowed' }, cors);
    const m = new URL(request.url).pathname.match(/^\/ai\/([a-z0-9-]{1,60})$/);
    if (!m || request.method !== 'POST') return reply(404, { error: 'Not found' }, cors);
    const farm = m[1];
    if (!env.AI) return reply(503, { error: 'Workers AI is not bound to this worker (variable name AI).', setup: true }, cors);

    // Manager only. 403 (not 401) so the app never signs the phone out because of the AI.
    const role = await phoneRole(request, env, farm);
    if (role !== 'manager' && role !== 'open') return reply(403, { error: 'Only the manager can use Ask.', refused: true }, cors);

    const raw = await request.text();
    if (raw.length > MAX_BODY) return reply(413, { error: 'Too much data' }, cors);
    let b; try { b = JSON.parse(raw); } catch (e) { return reply(400, { error: 'Bad request' }, cors); }
    if (b.mode !== 'greet' && !(b.mode === 'ross' && String(b.context || '').trim()) && !(b.mode === 'ask' && String(b.question || '').trim())) return reply(400, { error: 'Nothing to answer' }, cors);

    // The morning report: Claude when it's set up (one request a day, saved), else the free AI below
    if (b.mode === 'ross' && b.part === 'main' && b.report) {
      const c = await claudeReport(env, farm, b);
      if (c) return reply(200, { text: JSON.stringify(c.main), sheds: { sheds: c.sheds }, engine: 'claude', model: c.label, left: null }, cors);
      if (env.ANTHROPIC_API_KEY && env.USAGE) { const e = await env.USAGE.get(`claudeerr:${farm}`); if (e) b._claudeErr = e; }
    }

    // Daily limit per farm (optional)
    const day = new Date().toISOString().slice(0, 10), ck = `n:${farm}:${day}`;
    let used = 0;
    if (env.USAGE) { used = Number(await env.USAGE.get(ck)) || 0; if (used >= DAILY_LIMIT) return reply(429, { error: 'Daily limit reached', limit: true, left: 0 }, cors); }

    const messages = buildMessages(b);
    let text = '', lastErr = null;
    for (const model of MODELS) {
      try {
        const out = await env.AI.run(model, { messages, max_tokens: b.mode === 'greet' ? 220 : b.mode === 'ross' ? (b.part === 'sheds' ? 500 : 1100) : 420, temperature: 0.3 });
        // Workers AI hands back JSON answers as an object, not text (2026-10-25: showed as "[object Object]")
        const r = out && (out.response != null ? out.response : out.result && out.result.response);
        text = (r && typeof r === 'object' ? JSON.stringify(r) : String(r || '')).trim();
        if (text) break;
      } catch (e) { lastErr = e; if (/neuron|quota|limit|4006|capacity/i.test(String(e && e.message))) break; }
    }
    if (!text) {
      const msg = String(lastErr && lastErr.message || '');
      if (/neuron|quota|limit|4006/i.test(msg)) return reply(429, { error: 'The free AI allowance is used up for today', limit: true, left: 0 }, cors);
      return reply(502, { error: 'The AI did not answer', detail: msg.slice(0, 200) }, cors);
    }
    if (env.USAGE) { used++; await env.USAGE.put(ck, String(used), { expirationTtl: 172800 }); }

    // A change request: pass the proposed actions on (the app checks every one before showing them)
    if (b.mode === 'ask') {
      const a = text.indexOf('{'), z = text.lastIndexOf('}');
      if (a >= 0 && z > a) {
        try {
          const j = JSON.parse(text.slice(a, z + 1));
          const OK = ['set_mortality', 'move_pickup', 'set_cleanout', 'add_task', 'tick_task'];
          const actions = (Array.isArray(j.actions) ? j.actions : []).filter(x => x && OK.includes(x.type)).slice(0, 12);
          if (actions.length) return reply(200, { actions, text: String(j.say || '').slice(0, 300), left: env.USAGE ? Math.max(0, DAILY_LIMIT - used) : null }, cors);
        } catch (e) { /* not JSON — treat as a normal answer */ }
      }
    }
    // "From: …" goes in its own field so the app can show it small
    let src = '';
    const fm = text.match(/\n\s*\**From:\**\s*(.+)\s*$/i);
    if (fm) { src = fm[1].trim().replace(/\*+/g, ''); text = text.slice(0, fm.index).trim(); }
    let claudeErr = ''; try { if (b._claudeErr) { const e = JSON.parse(b._claudeErr); claudeErr = e.error || ('status ' + e.status); } } catch (e) {}
    return reply(200, { text, src, left: env.USAGE ? Math.max(0, DAILY_LIMIT - used) : null, claudeErr }, cors);
  },
};
