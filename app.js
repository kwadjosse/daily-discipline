/* Daily Discipline — application logic. Plain JavaScript, no dependencies.
   Data lives in this browser's localStorage on the device. Back it up with Settings → Export. */
'use strict';

const TZ = 'Europe/London';
const KEY = 'dailyDiscipline.v1';

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const num = (v, min = 0, max = 1e6) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null; };
const round = (n, d = 0) => { const k = 10 ** d; return Math.round((n || 0) * k) / k; };
const isTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + 'T12:00:00Z'));

// ---------- dates (always Europe/London) ----------
function londonNow(d = new Date()) {
  const p = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).forEach(x => (p[x.type] = x.value));
  return { date: `${p.year}-${p.month}-${p.day}`, h: +p.hour, m: +p.minute };
}
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = iso => new Date(iso + 'T12:00:00Z').getUTCDay();
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
// Minutes within the "app day" (a day runs from rollover hour to rollover hour next day).
const dayMins = t => { const x = mins(t); return x < S.settings.rollover * 60 ? x + 1440 : x; };
function appToday(d = new Date()) { const n = londonNow(d); return n.h < S.settings.rollover ? addDays(n.date, -1) : n.date; }
function nowDayMins(d = new Date()) { const n = londonNow(d); const x = n.h * 60 + n.m; return x < S.settings.rollover * 60 ? x + 1440 : x; }
const fmtDate = (iso, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
function fmtTime(t) { const [h, m] = t.split(':').map(Number); const ap = h < 12 ? 'am' : 'pm'; const hh = h % 12 || 12; return `${hh}${m ? ':' + String(m).padStart(2, '0') : ''}${ap}`; }
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
const fmtDur = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };

// ---------- state ----------
let S;
const UI = { view: 'today', date: null, routineEdit: 'standard', progEdit: null, showPlan: false, toast: null };

function deepMerge(base, add) {
  if (Array.isArray(base)) return Array.isArray(add) ? add : base;
  if (base && typeof base === 'object') {
    const out = { ...base };
    if (add && typeof add === 'object' && !Array.isArray(add)) for (const k of Object.keys(add)) out[k] = k in base ? deepMerge(base[k], add[k]) : add[k];
    return out;
  }
  return add === undefined ? base : add;
}
function load() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { raw = null; }
  S = deepMerge(DEFAULT_STATE(), raw || {});
  if (!S.settings.startDate) { S.settings.startDate = appToday(); save(); }
  if (!S.migrations.payDefaults2) { // older installs had 8h / no break defaults; move untouched values to the 7.5h + 30 min standard
    if (S.pay.contracted === 8 && S.pay.breakMins === 0) { S.pay.contracted = 7.5; S.pay.breakMins = 30; S.pay.leaveHours = 7.5; }
    S.migrations.payDefaults2 = true; save();
  }
}
let saveFailed = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; }
  catch (e) { saveFailed = true; toast('Could not save — storage may be full. Export a backup now.'); }
}

// ---------- lookups ----------
const ex = id => S.customExercises[id] || EXERCISES[id] || { n: id, u: 'reps', cue: '' };
const allExercises = () => ({ ...EXERCISES, ...S.customExercises });
const prog = () => S.programmes[S.settings.programme] || S.programmes.home;
function template(key) {
  if (key === 'rest') return { name: 'Rest day', rest: true, items: [] };
  if (key === 'recovery') return { name: 'Active recovery', recovery: true, items: [] };
  return prog().templates[key] || S.programmes.home.templates[key] || null;
}

const bankHol = date => S.pay.bankHols !== false && BANK_HOLIDAYS[date] && dow(date) >= 1 && dow(date) <= 5 ? BANK_HOLIDAYS[date] : null;
function dayInfo(date) {
  const o = { ...(S.overrides[date] || {}) };
  if (!o.shift && !S.worklog[date] && bankHol(date) && (S.week[dow(date)] === 'standard')) o.shift = 'holiday';
  const shiftKey = o.shift || S.week[dow(date)] || 'off';
  const shift = SHIFTS[shiftKey] || SHIFTS.off;
  const routine = S.routines[shift.routine] || S.routines.off;
  let items = routine.items.map(i => ({ ...i }));
  if (o.workStart || o.workEnd) items = items.map(i => i.cat === 'work' ? { ...i, t: o.workStart || i.t, end: o.workEnd || i.end } : i);
  items.sort((a, b) => dayMins(a.t) - dayMins(b.t));
  let wk, optional = false;
  if (o.workout) wk = o.workout;
  else if (shift.ot) { wk = 'ot'; optional = true; }
  else wk = prog().week[dow(date)] || 'rest';
  if (o.workout === 'ot') optional = true;
  return { date, shiftKey, shift, routineKey: shift.routine, items, workoutKey: wk, workout: template(wk) || template('rest'), optional, override: S.overrides[date] || null };
}

const sessionsOn = date => S.sessions.filter(s => s.date === date);
function workoutDone(date) {
  if (date < S.settings.startDate) return null; // before you started — not counted
  const info = dayInfo(date);
  if (info.workout.rest) return null; // not applicable — rest is never penalised
  if (info.workout.recovery) { const r = S.recovery[date] || {}; return Object.values(r).filter(Boolean).length >= 3; }
  if (sessionsOn(date).length) return true;
  if (info.optional) return null;   // optional overtime workout: not counted against you
  return false;
}
const foodTotals = date => (S.food[date] || []).reduce((t, e) => ({ kcal: t.kcal + (+e.kcal || 0), p: t.p + (+e.p || 0), c: t.c + (+e.c || 0), f: t.f + (+e.f || 0) }), { kcal: 0, p: 0, c: 0, f: 0 });

function habitStatus(h, date) {
  const T = S.settings.targets;
  if (!h.auto) return !!(S.habitLog[date] || {})[h.id];
  const tot = foodTotals(date);
  switch (h.auto) {
    case 'workout': return workoutDone(date);
    case 'protein': return tot.p >= T.p;
    case 'kcal': return (S.food[date] || []).length ? tot.kcal <= T.kcal : false;
    case 'water': return (S.water[date] || 0) >= T.water;
    case 'steps': return (S.steps[date] || 0) >= T.steps;
    case 'sleep': return S.sleep[date] != null ? S.sleep[date] >= T.sleep : false;
  }
  return false;
}

// ---------- workout logic ----------
function lastPerformance(exId, beforeTs = Infinity) {
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const s = S.sessions[i];
    if (s.end >= beforeTs) continue;
    const e = s.entries.find(e => e.ex === exId);
    if (e && e.sets.some(x => x.done)) return { date: s.date, sets: e.sets.filter(x => x.done), lo: e.lo, hi: e.hi };
  }
  return null;
}
function suggestion(exId, lo, hi) {
  const last = lastPerformance(exId);
  const e = ex(exId);
  if (!last) return 'First time logged — pick a level where the last reps feel hard but clean.';
  const vals = last.sets.map(s => +s.v || 0);
  if (vals.length && vals.every(v => v >= hi)) {
    const harder = e.hard ? ex(e.hard).n : null;
    return e.load ? `Hit the top of the range last time — add a little backpack weight, or aim for ${hi + 1}–${hi + 2}.` : harder ? `Top of range reached — try ${harder}, or add 1–2 ${e.u === 'sec' ? 'seconds' : 'reps'}.` : `Top of range reached — add 1–2 ${e.u === 'sec' ? 'seconds' : 'reps'} or slow the tempo.`;
  }
  if (vals.some(v => v < lo)) return e.easy ? `Below range last time — repeat this level or use ${ex(e.easy).n}.` : 'Below range last time — repeat this level, rest a little longer.';
  return `Within range — try to beat last time by 1 ${e.u === 'sec' ? 'second' : 'rep'} on one set.`;
}
const fmtSets = sets => sets.map(s => `${s.v}${s.kg ? '@' + s.kg + 'kg' : ''}`).join(', ');
function inFirstWeek(date) { return daysBetween(S.settings.startDate, date) < 7 && daysBetween(S.settings.startDate, date) >= 0; }

function startWorkout(key, date) {
  const t = template(key);
  if (!t || t.rest || t.recovery) return;
  const firstWeek = inFirstWeek(date);
  S.active = {
    id: uid(), date, key, name: t.name, start: Date.now(), restEnd: null, circuit: !!t.circuit,
    entries: t.items.map(it => ({ ex: it.ex, lo: it.lo, hi: it.hi, sets: Array.from({ length: firstWeek ? Math.min(2, it.sets) : it.sets }, () => ({ v: '', kg: '', done: false })) })),
  };
  save(); UI.view = 'train'; render();
}
function bestSet(sets) { return sets.reduce((b, s) => { const score = (+s.v || 0) * (1 + (+s.kg || 0) / 30); return score > b.score ? { score, s } : b; }, { score: 0, s: null }).s; }
function personalRecords() {
  const pr = {};
  for (const s of S.sessions) for (const e of s.entries) for (const x of e.sets) {
    if (!x.done) continue;
    const v = +x.v || 0, kg = +x.kg || 0;
    const cur = pr[e.ex];
    if (!cur || kg > cur.kg || (kg === cur.kg && v > cur.v)) pr[e.ex] = { v, kg, date: s.date };
  }
  return pr;
}
function finishWorkout(rpe, notes) {
  const a = S.active; if (!a) return;
  const before = personalRecords();
  const session = { ...a, end: Date.now(), rpe: num(rpe, 1, 10), notes: String(notes || '').slice(0, 1000) };
  delete session.restEnd;
  session.entries = session.entries.filter(e => e.sets.some(s => s.done));
  if (!session.entries.length) { toast('No sets ticked — nothing saved.'); return; }
  S.sessions.push(session); S.active = null; save();
  const after = personalRecords();
  const newPrs = Object.keys(after).filter(k => !before[k] || after[k].kg > before[k].kg || (after[k].kg === before[k].kg && after[k].v > before[k].v)).filter(k => before[k]);
  toast(newPrs.length ? `Workout saved. New PR: ${newPrs.map(k => ex(k).n).join(', ')}` : 'Workout saved. Good work.');
  render();
}

// ---------- hours, overtime, leave & pay ----------
const LOG_TYPES = { work: 'Worked (incl. overtime)', absence: 'Absence', personal: 'Personal holiday', workhol: 'Work holiday (bank holiday / site closed)' };
const ABS_REASONS = ['Sick', 'Unpaid leave', 'Family / emergency', 'Other'];
const isContractDay = date => { const k = (S.overrides[date] || {}).shift || S.week[dow(date)]; const wd = dow(date) >= 1 && dow(date) <= 5; return wd && (S.week[dow(date)] === 'standard' || k === 'standard' || k === 'weekdayOT'); };
const spanHours = (a, b) => { let m = mins(b) - mins(a); if (m <= 0) m += 1440; return m / 60; };
function defaultShiftTimes(date) { const w = dayInfo(date).items.find(i => i.cat === 'work'); return w ? { start: w.t, end: w.end } : { start: dow(date) % 6 === 0 ? '06:00' : '10:00', end: dow(date) % 6 === 0 ? '16:00' : '22:00' }; }
function entryCalc(date, e) {
  const P = S.pay, weekend = dow(date) === 0 || dow(date) === 6, contr = isContractDay(date) ? +P.contracted || 0 : 0;
  const z = { worked: 0, normal: 0, otWeekday: 0, otWeekend: 0, leave: 0, paidLeave: 0, absence: 0 };
  if (!e) return z;
  if (e.type === 'work') {
    const tot = Math.max(0, spanHours(e.start, e.end) - (+(e.breakMins ?? P.breakMins) || 0) / 60), normal = Math.min(tot, contr), ot = tot - normal;
    return { ...z, worked: tot, normal, otWeekday: weekend ? 0 : ot, otWeekend: weekend ? ot : 0 };
  }
  const h = e.hours != null ? +e.hours : contr;
  return { ...z, leave: e.type === 'absence' ? 0 : h, absence: e.type === 'absence' ? 1 : 0, paidLeave: e.paid ? h : 0 };
}
const payOf = c => { const r = +S.pay.rate; return r ? c.normal * r + c.otWeekday * r * S.pay.wdOT + c.otWeekend * r * S.pay.weOT + c.paidLeave * r : null; };
function financeRows(from, to) {
  const R = reportRange(from, to, S.pay.assumeNormal !== false), r = +S.pay.rate || 0;
  const TYPE = { work: 'Worked', absence: 'Absence', personal: 'Personal holiday', workhol: 'Work holiday' };
  return R.rows.map(x => ({ date: x.date, type: x.auto ? 'Normal (assumed)' : x.bh ? 'Bank holiday' : TYPE[x.e.type],
    start: x.auto || x.bh ? '' : x.e.start || '', end: x.auto || x.bh ? '' : x.e.end || '',
    worked: round(x.c.worked, 2), normal: round(x.c.normal, 2), otWeekday: round(x.c.otWeekday, 2), otWeekend: round(x.c.otWeekend, 2), leave: round(x.c.leave, 2),
    paid: !!x.e.paid, reason: x.e.reason || '', note: x.bh ? x.e.note : (x.e.note || ''),
    pay: x.pay == null ? null : round(x.pay, 2), otPay: r ? round(x.c.otWeekday * r * S.pay.wdOT + x.c.otWeekend * r * S.pay.weOT, 2) : null }));
}
const isLinkUrl = u => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec$/.test(u || '');
async function sendToFinance(from, to) {
  const F = S.finance || {};
  if (!isLinkUrl(F.url) || !F.code) return toast('Add the finance sheet link and pairing code in Settings first.');
  if (!navigator.onLine) return toast('You are offline. Try again when connected.');
  const rows = financeRows(from, to);
  try {
    const res = await fetch(F.url, { method: 'POST', body: JSON.stringify({ code: F.code, from, to, rows }) });
    const out = await res.json();
    if (!out.ok) return toast(`Not sent: ${out.error || 'unknown error'}`);
    S.finance.lastSent = { at: new Date().toISOString(), from, to, n: out.written }; save();
    toast(`Sent ${out.written} day(s) to your finance sheet.`); rerender();
  } catch (e) { toast('Could not reach the finance sheet link. Check the link and try again.'); }
}
function reportRange(from, to, assumeNormal = true) {
  const rows = [], today = appToday(), T = { worked: 0, normal: 0, otWeekday: 0, otWeekend: 0, leave: 0, paidLeave: 0, absence: 0, days: 0, pay: 0 };
  for (let d = from; d <= to; d = addDays(d, 1)) {
    let e = S.worklog[d], auto = false;
    let bh = false;
    if (!e && bankHol(d) && S.week[dow(d)] === 'standard') { e = { type: 'workhol', hours: +S.pay.contracted, paid: true, note: bankHol(d), auto: true }; bh = true; }
    else if (!e && assumeNormal && d <= today && isContractDay(d)) { e = { type: 'work', start: '00:00', end: '00:00', auto: true }; auto = true; }
    if (!e) continue;
    const c = auto ? { worked: +S.pay.contracted, normal: +S.pay.contracted, otWeekday: 0, otWeekend: 0, leave: 0, paidLeave: 0, absence: 0 } : bh ? { worked: 0, normal: 0, otWeekday: 0, otWeekend: 0, leave: +S.pay.contracted, paidLeave: +S.pay.contracted, absence: 0 } : entryCalc(d, e);
    const pay = payOf(c);
    rows.push({ date: d, e, auto, bh, c, pay });
    for (const k of ['worked', 'normal', 'otWeekday', 'otWeekend', 'leave', 'paidLeave', 'absence']) T[k] += c[k];
    if (c.worked > 0) T.days++;
    T.pay += pay || 0;
  }
  return { rows, T };
}
function syncLogOverride(date, e) {
  const o = S.overrides[date] || {};
  if (o.shift && !o.fromLog) return; // the user's own one-off change wins
  if (!e) { if (o.fromLog) delete S.overrides[date]; return; }
  let shift;
  if (e.type !== 'work') shift = 'holiday';
  else if (dow(date) === 0 || dow(date) === 6) shift = mins(e.end) > mins('17:00') ? 'weekendOTlong' : 'weekendOT';
  else shift = mins(e.start) < mins('14:00') ? 'weekdayOT' : 'standard';
  S.overrides[date] = e.type === 'work' ? { shift, workStart: e.start, workEnd: e.end, fromLog: true } : { shift, fromLog: true };
}
// UK (England, Wales, NI) 2026/27 rates from gov.uk, checked 2026-12-24: 20% basic rate on the first £37,700 of taxable pay,
// 40% higher rate, employee NI 8% from £12,570 to £50,270 and 2% above. Estimate only: real payroll uses your tax code and pay period.
const TAX = { basicBand: 37700, higherTop: 125140, basic: 0.2, higher: 0.4, niPT: 12570, niUEL: 50270, niMain: 0.08, niUpper: 0.02 };
function periodFactor(from, to) {
  const endOfMonth = d => { const [y, m] = d.split('-').map(Number); return addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1); };
  if (from.slice(8) === '01' && to === endOfMonth(to)) { const months = (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + (+to.slice(5, 7) - +from.slice(5, 7)) + 1; return 12 / months; }
  return 365 / (daysBetween(from, to) + 1);
}
function takeHome(gross, from, to) {
  const P = S.pay, f = periodFactor(from, to), pension = gross * (+P.pensionPct || 0) / 100;
  const annual = Math.max(0, (gross - pension) * f), allowance = P.taxAllowance == null ? 12570 : +P.taxAllowance;
  const taxable = Math.max(0, annual - allowance);
  const taxA = Math.min(taxable, TAX.basicBand) * TAX.basic + Math.max(0, Math.min(taxable, TAX.higherTop) - TAX.basicBand) * TAX.higher;
  const niA = Math.max(0, Math.min(annual, TAX.niUEL) - TAX.niPT) * TAX.niMain + Math.max(0, annual - TAX.niUEL) * TAX.niUpper;
  const tax = taxA / f, ni = niA / f, other = (+P.otherMonthly || 0) * 12 / f;
  return { gross, pension, tax, ni, other, net: gross - pension - tax - ni - other };
}
function holidayYear(ref = appToday()) {
  const [m, d] = (S.pay.holidayYearStart || '04-01').split('-'), y = +ref.slice(0, 4);
  let start = `${y}-${m}-${d}`; if (start > ref) start = `${y - 1}-${m}-${d}`;
  const end = addDays(`${+start.slice(0, 4) + 1}-${m}-${d}`, -1);
  return [start, end];
}
function holidayBalance(ref = appToday()) {
  const [ys, ye] = holidayYear(ref), full = +S.pay.holidayDays || 0, js = S.pay.jobStart;
  const from = js && js > ys ? js : ys, yearDays = daysBetween(ys, ye) + 1;
  const entitlement = js && js > ys ? Math.round(full * (daysBetween(from, ye) + 1) / yearDays * 2) / 2 : full;
  const perDay = +S.pay.contracted || 7.5; let taken = 0, booked = 0, bank = 0;
  for (let d = from; d <= ye; d = addDays(d, 1)) {
    const e = S.worklog[d];
    let days = 0;
    if (e && (e.type === 'personal' || e.type === 'workhol') && e.paid) days = (+e.hours || 0) / perDay;
    else if (!e && bankHol(d) && S.week[dow(d)] === 'standard') { days = 1; bank++; }
    if (d <= ref) taken += days; else booked += days;
  }
  return { ys, ye, entitlement, taken: round(taken, 1), booked: round(booked, 1), left: round(entitlement - taken - booked, 1), bank, prorata: !!(js && js > ys) };
}
const fmtH = h => `${round(h, 2)}h`;
const fmtMoney = v => v == null ? '—' : '£' + v.toFixed(2);

// ---------- calendar plan (consumed by calendar/Code.gs) ----------
const CAL_CAT = { work: 'work', workout: 'workout', meal: 'meals', wake: 'sleep', sleep: 'sleep', projects: 'projects', mobility: 'routine', routine: 'routine', free: 'routine' };
function localDT(date, t) { return `${mins(t) < S.settings.rollover * 60 ? addDays(date, 1) : date}T${t}:00`; }
function buildPlan(start = appToday(), days = S.cal.days) {
  const events = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i), info = dayInfo(d);
    info.items.forEach((it, idx) => {
      const cat = CAL_CAT[it.cat] || 'routine';
      if (!S.cal.cats[cat]) return;
      let title = it.a;
      if (it.cat === 'workout') {
        if (info.workout.rest) return;
        title = info.workout.recovery ? 'Active recovery' : `Workout — ${info.workout.name}${info.optional ? ' (optional)' : ''}`;
      }
      let endT = it.end;
      if (!endT) {
        const next = info.items[idx + 1];
        const dur = it.cat === 'sleep' || it.cat === 'wake' ? 15 : Math.min(next ? dayMins(next.t) - dayMins(it.t) : 30, 90);
        const e = dayMins(it.t) + Math.max(dur, 10);
        endT = `${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`;
      }
      let startDT = localDT(d, it.t), endDT = localDT(d, endT);
      if (endDT <= startDT) endDT = `${addDays(endDT.slice(0, 10), 1)}${endDT.slice(10)}`;
      events.push({ key: `dd-${d}-${it.id}`, date: d, cat, title, start: startDT, end: endDT, reminder: S.cal.remind[cat] ? 10 : null });
    });
  }
  return { app: 'Daily Discipline', schema: 1, generated: new Date().toISOString(), timeZone: TZ, calendarName: 'Daily Discipline — Fitness & Lifestyle', windowStart: start, windowEnd: addDays(start, days - 1), events };
}

// ---------- UI primitives ----------
function toast(msg) { UI.toast = msg; const el = $('#toast'); if (el) { el.textContent = msg; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); } }
const bar = (v, max, label) => { const pc = max ? Math.min(100, (v / max) * 100) : 0; return `<div class="bar"><div class="bar-top"><span>${label}</span><span>${round(v)} / ${round(max)}</span></div><div class="track"><div class="fill${v > max && label === 'Calories' ? ' over' : ''}" style="width:${pc}%"></div></div></div>`; };
const chk = on => `<span class="chk ${on === true ? 'on' : on === null ? 'na' : ''}">${on === true ? '✓' : on === null ? '–' : ''}</span>`;
const opt = (v, label, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(label)}</option>`;
const DAYS = [1, 2, 3, 4, 5, 6, 0], DNAME = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function lineChart(pts, { h = 140, unit = '' } = {}) {
  if (pts.length < 2) return `<p class="muted small">Add at least two entries to see a chart.</p>`;
  const W = 320, pad = 26, ys = pts.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const x = i => pad + (i * (W - pad - 8)) / (pts.length - 1), y = v => 8 + (h - 30) * (1 - (v - lo) / span);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="chart"><text x="2" y="14" class="ax">${round(hi, 1)}${unit}</text><text x="2" y="${h - 20}" class="ax">${round(lo, 1)}${unit}</text><polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>${pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="2.5" fill="var(--accent)"/>`).join('')}<text x="${pad}" y="${h - 4}" class="ax">${esc(fmtDate(pts[0].x, { day: 'numeric', month: 'short' }))}</text><text x="${W - 8}" y="${h - 4}" class="ax" text-anchor="end">${esc(fmtDate(pts[pts.length - 1].x, { day: 'numeric', month: 'short' }))}</text></svg>`;
}

// ---------- views ----------
function dateNav() {
  const d = UI.date, today = appToday();
  return `<div class="datenav"><button class="icon" data-a="day" data-n="-1" aria-label="Previous day">‹</button><div><div class="h-date">${esc(fmtDate(d))}</div><div class="muted small">${d === today ? 'Today' : d < today ? `${daysBetween(d, today)} day(s) ago` : `In ${daysBetween(today, d)} day(s)`}</div></div><button class="icon" data-a="day" data-n="1" aria-label="Next day">›</button></div>`;
}

function viewToday() {
  const d = UI.date, info = dayInfo(d), today = appToday(), T = S.settings.targets, tot = foodTotals(d);
  const tomorrow = dayInfo(addDays(d, 1));
  const nowM = d === today ? nowDayMins() : null;
  let cur = null, next = null;
  if (nowM != null) info.items.forEach(i => { if (dayMins(i.t) <= nowM) cur = i; else if (!next) next = i; });
  const work = info.items.find(i => i.cat === 'work');
  const done = sessionsOn(d);
  const w = info.workout;
  let wcard;
  if (w.rest) wcard = `<p>Rest day. Recovery is part of the programme — nothing to make up.</p>`;
  else if (w.recovery) {
    const r = S.recovery[d] || {};
    wcard = `<p class="muted small">Tick any 3 to count the day. Easy effort only.</p>${RECOVERY.map(it => `<label class="row check"><input type="checkbox" data-c="recovery" data-id="${it.id}"${r[it.id] ? ' checked' : ''}> ${esc(it.n)}</label>`).join('')}`;
  } else if (done.length) wcard = `<p>✓ Completed ${done.map(s => `${esc(s.name)} (${Math.round((s.end - s.start) / 60000)} min)`).join(', ')}</p>`;
  else wcard = `<p class="muted">${w.items.length} exercises · ${inFirstWeek(d) ? '2 sets each (first week)' : '45–60 min'}${info.optional ? ' · optional on overtime days' : ''}</p>
      <div class="btnrow">${S.active ? `<button class="btn primary" data-a="go" data-v="train">Resume workout</button>` : `<button class="btn primary" data-a="start" data-k="${esc(info.workoutKey)}">Start workout</button>`}<button class="btn" data-a="resched">Move to another day</button></div>
      ${UI.resched ? `<form data-f="resched" class="grid2"><label>Move to<input type="date" name="to" value="${addDays(d, 1)}" required></label><button class="btn primary" style="align-self:end">Move</button></form>` : ''}`;

  return `${dateNav()}
  <div class="chips"><label class="chip-select">${esc(info.shift.n)}<select data-c="dayshift" aria-label="Shift for this day">${Object.entries(SHIFTS).map(([k, s]) => opt(k, s.n, info.shiftKey)).join('')}</select></label>${work ? `<span class="chip">Work ${fmtTime(work.t)}–${fmtTime(work.end)}</span>` : ''}${info.override ? `<button class="chip warn" data-a="clearOverride" data-d="${d}">One-off change · undo</button>` : ''}</div>
  ${tomorrow.shiftKey.startsWith('weekendOT') && !info.shiftKey.startsWith('weekendOT') ? `<div class="banner">Early start tomorrow (${fmtTime(tomorrow.items.find(i => i.cat === 'wake')?.t || '05:00')}). Aim to be asleep by about ${fmtTime(info.shift.ot ? '22:00' : '21:30')}.</div>` : ''}
  ${bankHol(d) && !S.worklog[d] ? `<div class="banner">${esc(bankHol(d))}: bank holiday, counted as a paid day off. Working it? Log your hours.</div>` : ''}
  <div class="card slim"><div class="row between"><div><b>Hours</b><div class="muted small">${S.worklog[d] ? esc(logSummary(d)) : bankHol(d) ? 'Bank holiday (paid)' : isContractDay(d) ? 'Normal shift assumed — log overtime or leave' : 'Nothing logged'}</div></div><button class="btn sm" data-a="logOpen">${S.worklog[d] ? 'Edit' : 'Log'}</button></div>${UI.logOpen ? viewLogForm(d) : ''}</div>
  ${nowM != null ? `<div class="card now"><div class="muted small">Now</div><div class="big">${cur ? esc(cur.a) : 'Before your day starts'}</div>${next ? `<div class="muted">Next: ${esc(next.a)} at ${fmtTime(next.t)}</div>` : ''}</div>` : ''}
  <div class="card"><div class="card-h"><h2>${esc(w.name)}</h2>${info.optional ? '<span class="tag">Optional</span>' : ''}</div>${wcard}</div>
  <div class="card"><div class="card-h"><h2>Nutrition</h2><button class="link" data-a="go" data-v="nutrition">Log food ›</button></div>
    ${bar(tot.kcal, T.kcal, 'Calories')}${bar(tot.p, T.p, 'Protein (g)')}${bar(S.water[d] || 0, T.water, 'Water (ml)')}
    <div class="btnrow"><button class="btn sm" data-a="water" data-n="250">+250 ml</button><button class="btn sm" data-a="water" data-n="500">+500 ml</button><button class="btn sm ghost" data-a="water" data-n="-250">−250</button></div></div>
  <div class="card"><h2>Quick log</h2><div class="grid3">
    <label>Weight (kg)<input inputmode="decimal" data-c="weight" value="${esc((S.weights.find(x => x.date === d) || {}).kg ?? '')}" placeholder="—"></label>
    <label>Steps<input inputmode="numeric" data-c="steps" value="${esc(S.steps[d] ?? '')}" placeholder="—"></label>
    <label>Sleep (h)<input inputmode="decimal" data-c="sleep" value="${esc(S.sleep[d] ?? '')}" placeholder="—"></label></div></div>
  <div class="card"><h2>Habits</h2>${S.habits.map(h => { const st = habitStatus(h, d); return `<button class="row habit" data-a="habit" data-id="${esc(h.id)}"${h.auto ? ' data-auto="1"' : ''}>${chk(st)}<span>${esc(h.n)}</span>${h.auto ? '<span class="muted small">auto</span>' : ''}</button>`; }).join('')}
    <p class="muted small">Auto habits fill in from your logs. “–” means not applicable today (rest or optional) and never counts against you.</p></div>
  <div class="card"><h2>Routine</h2>${info.items.map(i => `<div class="tl${cur && cur.id === i.id ? ' cur' : ''}"><span class="t">${fmtTime(i.t)}${i.end ? '–' + fmtTime(i.end) : ''}</span><span>${esc(i.cat === 'workout' ? (w.rest ? 'Rest / free time' : i.a) : i.a)}</span></div>`).join('')}
    <button class="link" data-a="go" data-v="schedule">Edit routines ›</button></div>`;
}

function viewTrain() {
  if (S.active) return viewPlayer();
  const info = dayInfo(UI.date), P = prog(), prs = personalRecords();
  const hist = S.sessions.slice(-15).reverse();
  return `<h1>Train</h1>
  <div class="card"><div class="card-h"><h2>Today: ${esc(info.workout.name)}</h2></div>
    ${info.workout.rest || info.workout.recovery ? `<p class="muted">${info.workout.rest ? 'Rest day.' : 'Active recovery — tick items on the Today screen.'} You can still start any session below.</p>` : `<button class="btn primary wide" data-a="start" data-k="${esc(info.workoutKey)}">Start ${esc(info.workout.name)}</button>`}</div>
  <div class="card"><div class="card-h"><h2>Programme</h2><select data-c="programme" aria-label="Training mode">${Object.entries(S.programmes).map(([k, p]) => opt(k, p.name, S.settings.programme)).join('')}</select></div>
    <p class="muted small">Switching mode keeps all your history. Gym programme is a starter template — edit it when you join.</p>
    ${Object.entries(P.templates).map(([k, t]) => `<div class="row between"><div><b>${esc(t.name)}</b><div class="muted small">${t.items.map(i => esc(ex(i.ex).n)).join(' · ')}</div></div><button class="btn sm" data-a="start" data-k="${esc(k)}">Start</button></div>`).join('')}
    <button class="btn wide" data-a="editProg">Edit programme</button></div>
  ${UI.progEdit ? viewProgEditor() : ''}
  <div class="card"><h2>History</h2>${hist.length ? hist.map(s => `<details><summary><b>${esc(s.name)}</b> <span class="muted small">${esc(fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short' }))} · ${Math.round((s.end - s.start) / 60000)} min${s.rpe ? ' · effort ' + s.rpe + '/10' : ''}</span></summary>${s.entries.map(e => `<div class="small">${esc(ex(e.ex).n)}: ${esc(fmtSets(e.sets.filter(x => x.done)))}</div>`).join('')}${s.notes ? `<div class="small muted">${esc(s.notes)}</div>` : ''}<button class="link danger" data-a="delSession" data-id="${esc(s.id)}">Delete session</button></details>`).join('') : '<p class="muted">No workouts yet.</p>'}</div>
  <div class="card"><h2>Personal records</h2>${Object.keys(prs).length ? Object.entries(prs).map(([k, v]) => `<div class="row between small"><span>${esc(ex(k).n)}</span><span>${v.v}${ex(k).u === 'sec' ? 's' : ''}${v.kg ? ' @ ' + v.kg + 'kg' : ''}</span></div>`).join('') : '<p class="muted">Records appear after your first sessions.</p>'}</div>
  <div class="card"><h2>Exercise guide</h2>${Object.entries(allExercises()).filter(([, e]) => S.settings.programme === 'home' || S.settings.programme === 'calisthenics' ? !e.gym : true).map(([k, e]) => `<details><summary>${esc(e.n)}</summary><p class="small">${esc(e.cue)}</p>${e.easy ? `<p class="small muted">Easier: ${esc(ex(e.easy).n)}</p>` : ''}${e.hard ? `<p class="small muted">Harder: ${esc(ex(e.hard).n)}</p>` : ''}</details>`).join('')}</div>`;
}

function viewProgEditor() {
  const P = prog(), k = UI.progEdit, t = P.templates[k];
  const exOpts = sel => Object.entries(allExercises()).map(([id, e]) => opt(id, e.n, sel)).join('');
  return `<div class="card edit"><div class="card-h"><h2>Edit: ${esc(P.name)}</h2><button class="link" data-a="closeProg">Done</button></div>
  <label>Session<select data-c="progEditKey">${Object.entries(P.templates).map(([kk, tt]) => opt(kk, tt.name, k)).join('')}</select></label>
  ${t ? `<label>Name<input data-c="tplName" value="${esc(t.name)}" maxlength="40"></label>
  ${t.items.map((it, i) => `<div class="eitem"><select data-c="tplEx" data-i="${i}">${exOpts(it.ex)}</select><div class="grid3"><label>Sets<input inputmode="numeric" data-c="tplNum" data-f="sets" data-i="${i}" value="${it.sets}"></label><label>Min<input inputmode="numeric" data-c="tplNum" data-f="lo" data-i="${i}" value="${it.lo}"></label><label>Max<input inputmode="numeric" data-c="tplNum" data-f="hi" data-i="${i}" value="${it.hi}"></label></div><div class="btnrow"><button class="btn sm ghost" data-a="tplMove" data-i="${i}" data-n="-1">↑</button><button class="btn sm ghost" data-a="tplMove" data-i="${i}" data-n="1">↓</button><button class="btn sm ghost danger" data-a="tplDel" data-i="${i}">Remove</button></div></div>`).join('')}
  <button class="btn wide" data-a="tplAdd">+ Add exercise</button>` : ''}
  <h3>Weekly training plan</h3>${DAYS.map(dd => `<label class="row between">${DNAME[dd]}<select data-c="progWeek" data-d="${dd}">${opt('rest', 'Rest', P.week[dd])}${opt('recovery', 'Active recovery', P.week[dd])}${Object.entries(P.templates).filter(([kk]) => kk !== 'ot').map(([kk, tt]) => opt(kk, tt.name, P.week[dd])).join('')}</select></label>`).join('')}
  <h3>Custom exercise</h3><form data-f="customEx" class="grid2"><input name="n" placeholder="Name" maxlength="40" required><select name="u">${opt('reps', 'Reps')}${opt('sec', 'Seconds')}</select><input name="cue" placeholder="Technique notes (optional)" maxlength="300" class="span2"><button class="btn span2">Add to library</button></form></div>`;
}

function viewPlayer() {
  const a = S.active, el = (Date.now() - a.start) / 1000;
  return `<div class="player-h"><div><div class="muted small">${esc(fmtDate(a.date, { weekday: 'short', day: 'numeric', month: 'short' }))}${a.circuit ? ' · circuit: one set of each, then repeat' : ''}</div><h1>${esc(a.name)}</h1></div><div class="elapsed" id="elapsed">${fmtDur(el)}</div></div>
  <p class="muted small">5-minute warm-up first. Rest ${S.settings.restSec}s between sets (longer if needed). Stop 1–2 reps before failure most sets.</p>
  ${a.entries.map((e, i) => { const E = ex(e.ex), last = lastPerformance(e.ex), subs = [...new Set([...(E.subs || []), E.easy, E.hard].filter(Boolean))];
    return `<div class="card ex"><div class="card-h"><h2>${esc(E.n)}</h2><span class="tag">${e.sets.length} × ${e.lo === e.hi ? e.lo : e.lo + '–' + e.hi}${E.u === 'sec' ? 's' : ''}${E.each ? ' each' : ''}</span></div>
    <details><summary class="small">Technique & options</summary><p class="small">${esc(E.cue)}</p>${subs.length ? `<label class="small">Swap for<select data-c="swap" data-i="${i}"><option value="">—</option>${subs.map(s => opt(s, ex(s).n)).join('')}</select></label>` : ''}<div class="btnrow"><button class="btn sm ghost" data-a="addSet" data-i="${i}">+ set</button><button class="btn sm ghost" data-a="rmSet" data-i="${i}">− set</button></div></details>
    <div class="small muted">${last ? `Last (${esc(fmtDate(last.date, { day: 'numeric', month: 'short' }))}): ${esc(fmtSets(last.sets))}` : 'No previous record'}</div>
    <div class="small hint">${esc(suggestion(e.ex, e.lo, e.hi))}</div>
    ${e.sets.map((s, j) => `<div class="setrow${s.done ? ' done' : ''}"><span class="sn">${j + 1}</span><input inputmode="numeric" placeholder="${E.u === 'sec' ? 'sec' : 'reps'}" data-c="setv" data-i="${i}" data-j="${j}" value="${esc(s.v)}" aria-label="${E.u === 'sec' ? 'Seconds' : 'Reps'} set ${j + 1}">${E.load ? `<input inputmode="decimal" placeholder="kg" data-c="setkg" data-i="${i}" data-j="${j}" value="${esc(s.kg)}" aria-label="Weight kg">` : '<span></span>'}<button class="tick" data-a="tick" data-i="${i}" data-j="${j}" aria-label="Complete set">${s.done ? '✓' : ''}</button></div>`).join('')}</div>`; }).join('')}
  <div class="card"><h2>Finish</h2><form data-f="finish"><label>Perceived effort (1–10)<select name="rpe">${opt('', '—')}${[...Array(10)].map((_, k) => opt(k + 1, k + 1)).join('')}</select></label><label>Notes<textarea name="notes" maxlength="1000" rows="2"></textarea></label><button class="btn primary wide">Save workout</button></form><button class="btn ghost wide danger" data-a="cancelWorkout">Discard workout</button></div>
  <div class="restbar${a.restEnd && a.restEnd > Date.now() ? ' show' : ''}" id="restbar"><span>Rest <b id="restleft">${a.restEnd ? fmtDur((a.restEnd - Date.now()) / 1000) : ''}</b></span><button class="btn sm" data-a="rest" data-n="15">+15s</button><button class="btn sm" data-a="restSkip">Skip</button></div>`;
}

function viewNutrition() {
  const d = UI.date, T = S.settings.targets, tot = foodTotals(d), list = S.food[d] || [];
  const week = [...Array(7)].map((_, i) => addDays(d, -i)).filter(x => (S.food[x] || []).length);
  const avg = k => week.length ? week.reduce((s, x) => s + foodTotals(x)[k], 0) / week.length : 0;
  return `${dateNav()}
  <div class="card">${bar(tot.kcal, T.kcal, 'Calories')}${bar(tot.p, T.p, 'Protein (g)')}${bar(tot.c, T.c, 'Carbs (g)')}${bar(tot.f, T.f, 'Fat (g)')}${bar(S.water[d] || 0, T.water, 'Water (ml)')}
  <div class="btnrow"><button class="btn sm" data-a="water" data-n="250">+250 ml</button><button class="btn sm" data-a="water" data-n="500">+500 ml</button><button class="btn sm ghost" data-a="water" data-n="-250">−250</button></div></div>
  <div class="card"><h2>Add food</h2><form data-f="food" class="grid2"><input name="n" placeholder="Food or meal" maxlength="60" required class="span2"><label>kcal<input name="kcal" inputmode="decimal" required></label><label>Protein g<input name="p" inputmode="decimal"></label><label>Carbs g<input name="c" inputmode="decimal"></label><label>Fat g<input name="f" inputmode="decimal"></label><label class="row check span2"><input type="checkbox" name="saveMeal"> Also save as a reusable meal</label><button class="btn primary span2">Add</button></form></div>
  ${S.meals.length ? `<div class="card"><h2>My meals</h2>${S.meals.map((m, i) => `<div class="row between"><button class="link left" data-a="addMeal" data-i="${i}">+ ${esc(m.n)} <span class="muted small">${round(m.kcal)} kcal · ${round(m.p)}g P</span></button><button class="link danger" data-a="delMeal" data-i="${i}" aria-label="Delete saved meal">✕</button></div>`).join('')}</div>` : ''}
  <div class="card"><h2>Quick add — budget staples</h2><p class="muted small">Approximate values; check your packaging and edit after adding if needed.</p>${QUICK_FOODS.map((m, i) => `<button class="row link left" data-a="addQuick" data-i="${i}">+ ${esc(m.n)} <span class="muted small">${m.kcal} kcal · ${m.p}g P</span></button>`).join('')}</div>
  <div class="card"><h2>Logged (${list.length})</h2>${list.length ? list.map(e => `<div class="row between"><div>${esc(e.n)}<div class="muted small">${round(e.kcal)} kcal · P ${round(e.p, 1)} · C ${round(e.c, 1)} · F ${round(e.f, 1)}</div></div><button class="link danger" data-a="delFood" data-id="${esc(e.id)}" aria-label="Remove">✕</button></div>`).join('') : '<p class="muted">Nothing logged for this day.</p>'}</div>
  <div class="card"><h2>7-day average</h2><p class="muted small">Over ${week.length} logged day(s).</p><div class="grid2 small"><div>Calories: <b>${round(avg('kcal'))}</b></div><div>Protein: <b>${round(avg('p'))}g</b></div><div>Carbs: <b>${round(avg('c'))}g</b></div><div>Fat: <b>${round(avg('f'))}g</b></div></div></div>`;
}

function weeklyAverages() {
  const by = {};
  for (const w of S.weights) { const d = new Date(w.date + 'T12:00:00Z'); const monday = addDays(w.date, -((d.getUTCDay() + 6) % 7)); (by[monday] = by[monday] || []).push(w.kg); }
  return Object.entries(by).sort().map(([k, v]) => ({ x: k, y: v.reduce((a, b) => a + b, 0) / v.length, n: v.length }));
}
function viewProgress() {
  const ws = [...S.weights].sort((a, b) => a.date.localeCompare(b.date));
  const wa = weeklyAverages(), today = appToday();
  const last7 = ws.filter(w => daysBetween(w.date, today) < 7);
  const avg7 = last7.length ? last7.reduce((s, w) => s + w.kg, 0) / last7.length : null;
  let planned = 0, completed = 0;
  for (let i = 0; i < 28; i++) { const st = workoutDone(addDays(today, -i)); if (st !== null) { planned++; if (st) completed++; } }
  const prs = personalRecords();
  const exWithHistory = [...new Set(S.sessions.flatMap(s => s.entries.map(e => e.ex)))];
  const selEx = UI.strengthEx && exWithHistory.includes(UI.strengthEx) ? UI.strengthEx : exWithHistory[0];
  const strengthPts = selEx ? S.sessions.filter(s => s.entries.some(e => e.ex === selEx)).map(s => { const e = s.entries.find(e => e.ex === selEx); const b = bestSet(e.sets.filter(x => x.done)); return { x: s.date, y: b ? +b.v : 0 }; }) : [];
  const m = S.measures[S.measures.length - 1];
  return `<h1>Progress</h1>
  <div class="card"><h2>Body weight</h2><form data-f="weight" class="grid2"><input type="date" name="date" value="${today}" max="${today}"><input name="kg" inputmode="decimal" placeholder="kg" required><button class="btn primary span2">Save weight</button></form>
    <div class="stats"><div><span class="muted small">Latest</span><b>${ws.length ? ws[ws.length - 1].kg + ' kg' : '—'}</b></div><div><span class="muted small">7-day avg</span><b>${avg7 ? round(avg7, 1) + ' kg' : '—'}</b></div><div><span class="muted small">Change since first</span><b>${ws.length > 1 ? (ws[ws.length - 1].kg - ws[0].kg > 0 ? '+' : '') + round(ws[ws.length - 1].kg - ws[0].kg, 1) + ' kg' : '—'}</b></div></div>
    ${lineChart(ws.slice(-60).map(w => ({ x: w.date, y: w.kg })), { unit: '' })}
    <h3>Weekly averages</h3>${wa.length ? wa.slice(-8).reverse().map(w => `<div class="row between small"><span>Week of ${esc(fmtDate(w.x, { day: 'numeric', month: 'short' }))}</span><span>${round(w.y, 1)} kg <span class="muted">(${w.n} weigh-ins)</span></span></div>`).join('') : '<p class="muted small">Weigh in a few times a week, same time of day, for a reliable average.</p>'}
    ${ws.length ? `<details><summary class="small">Edit entries</summary>${ws.slice(-20).reverse().map(w => `<div class="row between small"><span>${esc(w.date)} — ${w.kg} kg</span><button class="link danger" data-a="delWeight" data-d="${esc(w.date)}">✕</button></div>`).join('')}</details>` : ''}</div>
  <div class="card"><h2>Consistency (last 4 weeks)</h2><div class="big">${completed} / ${planned}</div><p class="muted small">Scheduled sessions completed. Rest days and optional overtime workouts are excluded.</p></div>
  <div class="card"><h2>Strength</h2>${selEx ? `<select data-c="strengthEx">${exWithHistory.map(k => opt(k, ex(k).n, selEx)).join('')}</select>${lineChart(strengthPts, { unit: '' })}<p class="muted small">Best set per session (${ex(selEx).u === 'sec' ? 'seconds' : 'reps'}).</p>` : '<p class="muted">Complete a workout to see strength trends.</p>'}
    ${Object.keys(prs).length ? `<h3>Records</h3>${Object.entries(prs).map(([k, v]) => `<div class="row between small"><span>${esc(ex(k).n)}</span><span>${v.v}${ex(k).u === 'sec' ? 's' : ''}${v.kg ? ' @ ' + v.kg + 'kg' : ''}</span></div>`).join('')}` : ''}</div>
  <div class="card"><h2>Measurements (cm)</h2><form data-f="measure" class="grid2"><input type="date" name="date" value="${today}" max="${today}" class="span2">${['waist', 'chest', 'arm', 'thigh', 'hips'].map(k => `<label>${k[0].toUpperCase() + k.slice(1)}<input name="${k}" inputmode="decimal" placeholder="${m && m[k] ? m[k] : ''}"></label>`).join('')}<button class="btn primary span2">Save measurements</button></form>
    ${S.measures.slice(-5).reverse().map(x => `<div class="small row between"><span>${esc(x.date)}</span><span>${['waist', 'chest', 'arm', 'thigh', 'hips'].filter(k => x[k]).map(k => `${k} ${x[k]}`).join(' · ')}</span></div>`).join('')}</div>
  <div class="card"><h2>Progress photos</h2><p class="muted small">Not built yet. Planned to store photos only on this device and keep them out of backups unless you choose to include them. For now, keep them in a hidden album in Photos.</p></div>`;
}

function viewLogForm(d) {
  const e = S.worklog[d] || {}, t = e.type || 'work', dt = defaultShiftTimes(d);
  return `<form data-f="worklog" class="grid2 logform"><input type="hidden" name="date" value="${d}">
    <label class="span2">Type<select name="type" data-c="logType">${Object.entries(LOG_TYPES).map(([k, v]) => opt(k, v, UI.logType || t)).join('')}</select></label>
    ${(UI.logType || t) === 'work' ? `<label>Start<input type="time" name="start" value="${esc(e.start || dt.start)}" required></label><label>Finish<input type="time" name="end" value="${esc(e.end || dt.end)}" required></label>
    <label class="span2">Unpaid break (minutes)<input inputmode="numeric" name="breakMins" value="${esc(e.breakMins ?? S.pay.breakMins)}"></label>`
    : `<label>Hours<input inputmode="decimal" name="hours" value="${esc(e.hours ?? (isContractDay(d) ? S.pay.contracted : 0))}"></label><label class="check" style="align-self:end"><input type="checkbox" name="paid"${(e.paid ?? (UI.logType || t) !== 'absence') ? ' checked' : ''}> Paid</label>
    ${(UI.logType || t) === 'absence' ? `<label class="span2">Reason<select name="reason">${ABS_REASONS.map(r => opt(r, r, e.reason)).join('')}</select></label>` : ''}`}
    <input name="note" placeholder="Note (optional)" maxlength="80" class="span2" value="${esc(e.note || '')}">
    <button class="btn primary${S.worklog[d] ? '' : ' span2'}">${S.worklog[d] ? 'Update' : 'Save'}</button>${S.worklog[d] ? `<button type="button" class="btn ghost danger" data-a="logDel" data-d="${d}">Remove</button>` : ''}</form>`;
}
function logSummary(d) {
  const e = S.worklog[d]; if (!e) return '';
  const c = entryCalc(d, e);
  if (e.type === 'work') return `${fmtTime(e.start)}–${fmtTime(e.end)} · ${fmtH(c.worked)}${c.otWeekday + c.otWeekend ? ` (${fmtH(c.otWeekday + c.otWeekend)} overtime)` : ''}`;
  return `${LOG_TYPES[e.type].split(' (')[0]}${e.reason ? ' — ' + e.reason : ''} · ${fmtH(e.hours ?? 0)} ${e.paid ? 'paid' : 'unpaid'}`;
}
function presetRange(k) {
  const t = appToday(), [y, m] = t.split('-').map(Number), pad = n => String(n).padStart(2, '0');
  const monthStart = (yy, mm) => `${yy}-${pad(mm)}-01`, monthEnd = (yy, mm) => addDays(mm === 12 ? `${yy + 1}-01-01` : `${yy}-${pad(mm + 1)}-01`, -1);
  if (k === 'month') return [monthStart(y, m), monthEnd(y, m)];
  if (k === 'lastmonth') { const yy = m === 1 ? y - 1 : y, mm = m === 1 ? 12 : m - 1; return [monthStart(yy, mm), monthEnd(yy, mm)]; }
  if (k === 'week') { const mon = addDays(t, -((dow(t) + 6) % 7)); return [mon, addDays(mon, 6)]; }
  if (k === 'lastweek') { const mon = addDays(t, -((dow(t) + 6) % 7) - 7); return [mon, addDays(mon, 6)]; }
  return [UI.repFrom, UI.repTo];
}
function reportText(from, to, R) {
  const T = R.T;
  return `Hours & pay ${from} to ${to}\nDays worked: ${T.days}\nTotal worked: ${fmtH(T.worked)}\nNormal: ${fmtH(T.normal)}\nOvertime weekday: ${fmtH(T.otWeekday)}\nOvertime weekend: ${fmtH(T.otWeekend)}\nHoliday hours: ${fmtH(T.leave)} (paid ${fmtH(T.paidLeave)})\nAbsences: ${T.absence}\nEstimated gross pay: ${S.pay.rate ? fmtMoney(T.pay) : 'set your hourly rate'}\nEstimated take-home: ${S.pay.rate ? fmtMoney(takeHome(T.pay, from, to).net) : '—'}\n\n` +
    R.rows.map(r => `${r.date}  ${r.auto ? 'Normal shift (assumed)' : r.bh ? 'Bank holiday — ' + r.e.note + ' (paid)' : logSummary(r.date)}${r.pay != null ? '  ' + fmtMoney(r.pay) : ''}`).join('\n');
}
function viewHours() {
  if (!UI.repFrom) [UI.repFrom, UI.repTo] = presetRange('month');
  const R = reportRange(UI.repFrom, UI.repTo, S.pay.assumeNormal !== false), T = R.T, logged = Object.keys(S.worklog).sort().reverse().slice(0, 8);
  return `<div class="card" id="hours"><h2>Log hours, overtime or leave</h2><label>Date<input type="date" data-c="logDate" value="${UI.logDate || UI.date}"></label>${viewLogForm(UI.logDate || UI.date)}
    ${logged.length ? `<h3>Recently logged</h3>${logged.map(d => `<button class="row between link left" data-a="logPick" data-d="${d}"><span>${esc(fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><span class="muted small">${esc(logSummary(d))}</span></button>`).join('')}` : ''}</div>
  <div class="card"><h2>Hours & pay report</h2>
    <div class="btnrow">${[['week', 'This week'], ['lastweek', 'Last week'], ['month', 'This month'], ['lastmonth', 'Last month']].map(([k, l]) => `<button class="btn sm${UI.repPreset === k ? ' primary' : ''}" data-a="repPreset" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="grid2" style="margin-top:8px"><label>From<input type="date" data-c="repFrom" value="${UI.repFrom}"></label><label>To<input type="date" data-c="repTo" value="${UI.repTo}"></label></div>
    <div class="stats"><div><span class="muted small">Total worked</span><b>${fmtH(T.worked)}</b></div><div><span class="muted small">Overtime</span><b>${fmtH(T.otWeekday + T.otWeekend)}</b></div><div><span class="muted small">Est. take-home</span><b>${S.pay.rate ? fmtMoney(takeHome(T.pay, UI.repFrom, UI.repTo).net) : '—'}</b></div></div>
    ${S.pay.rate ? (() => { const N = takeHome(T.pay, UI.repFrom, UI.repTo); return `<div class="small"><div class="row between"><span>Gross pay</span><b>${fmtMoney(N.gross)}</b></div>${N.pension ? `<div class="row between"><span>Pension (${S.pay.pensionPct}%)</span><b>−${fmtMoney(N.pension)}</b></div>` : ''}<div class="row between"><span>Income tax</span><b>−${fmtMoney(N.tax)}</b></div><div class="row between"><span>National Insurance</span><b>−${fmtMoney(N.ni)}</b></div>${N.other ? `<div class="row between"><span>Other deductions</span><b>−${fmtMoney(N.other)}</b></div>` : ''}<div class="row between"><span><b>Take-home (estimate)</b></span><b>${fmtMoney(N.net)}</b></div></div>`; })() : ''}
    <div class="small"><div class="row between"><span>Days worked</span><b>${T.days}</b></div><div class="row between"><span>Normal hours</span><b>${fmtH(T.normal)}</b></div><div class="row between"><span>Overtime — weekdays${S.pay.wdOT != 1 ? ' (×' + S.pay.wdOT + ')' : ''}</span><b>${fmtH(T.otWeekday)}</b></div><div class="row between"><span>Overtime — weekends${S.pay.weOT != 1 ? ' (×' + S.pay.weOT + ')' : ''}</span><b>${fmtH(T.otWeekend)}</b></div><div class="row between"><span>Holiday hours (paid)</span><b>${fmtH(T.leave)} (${fmtH(T.paidLeave)})</b></div><div class="row between"><span>Absences</span><b>${T.absence}</b></div></div>
    ${(() => { const H = holidayBalance(); return `<h3>Holiday allowance ${esc(fmtDate(H.ys, { month: 'short', year: 'numeric' }))}–${esc(fmtDate(H.ye, { month: 'short', year: 'numeric' }))}</h3><div class="small"><div class="row between"><span>Entitlement${H.prorata ? ' (pro rata from your start date)' : ''}</span><b>${H.entitlement} days</b></div><div class="row between"><span>Taken</span><b>${H.taken}</b></div><div class="row between"><span>Booked or bank holidays still to come</span><b>${H.booked}</b></div><div class="row between"><span>Left to book</span><b>${H.left} days</b></div></div><p class="muted small">Bank holidays count towards the ${S.pay.holidayDays} days.${S.pay.jobStart ? '' : ' Add your job start date in Settings → Pay for a first-year pro rata figure.'} Estimate; HR's figure is the one that counts.</p>`; })()}
    ${S.pay.rate ? '' : `<p class="small banner">Add your hourly rate in Settings → Pay to see pay.</p>`}
    <label class="check small" style="margin-top:8px"><input type="checkbox" data-c="assumeNormal"${S.pay.assumeNormal !== false ? ' checked' : ''}> Count unlogged weekdays (up to today) as normal ${fmtH(S.pay.contracted)} shifts</label>
    <details><summary class="small">Day by day (${R.rows.length})</summary>${R.rows.map(r => `<div class="row between small"><span>${esc(fmtDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><span class="muted">${r.auto ? 'Normal shift (assumed)' : r.bh ? esc('Bank holiday (paid)') : esc(logSummary(r.date))}${r.pay != null ? ' · ' + fmtMoney(r.pay) : ''}</span></div>`).join('') || '<p class="muted small">Nothing in this period.</p>'}</details>
    <div class="btnrow"><button class="btn sm" data-a="repCopy">Copy summary</button><button class="btn sm" data-a="repCsv">Download CSV</button>${S.finance && S.finance.url ? `<button class="btn sm primary" data-a="repSend">Send to finance sheet</button>` : ''}</div>
    ${S.finance && S.finance.lastSent ? `<p class="muted small">Last sent ${esc(new Date(S.finance.lastSent.at).toLocaleString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}: ${esc(S.finance.lastSent.from)} to ${esc(S.finance.lastSent.to)}.</p>` : ''}
    <p class="muted small">Estimates only. Take-home uses 2026/27 tax and NI rates and your Pay settings; your real payslip depends on your tax code, pay period and any deductions not entered here. No student loan is included.</p></div>`;
}

function viewSchedule() {
  const rk = UI.routineEdit, R = S.routines[rk];
  const ovs = Object.entries(S.overrides).filter(([d]) => d >= addDays(appToday(), -7)).sort();
  const plan = UI.showPlan ? buildPlan() : null;
  return `<h1>Schedule</h1>
  ${viewHours()}
  <div class="card"><h2>Weekly pattern</h2><p class="muted small">Your usual week. One-off changes go below and don’t alter this.</p>
    ${DAYS.map(dd => `<div class="row between"><b class="dn">${DNAME[dd]}</b><select data-c="weekShift" data-d="${dd}">${Object.entries(SHIFTS).filter(([k]) => k !== 'holiday').map(([k, s]) => opt(k, s.n, S.week[dd])).join('')}</select></div>`).join('')}
    <p class="muted small">Training per weekday is set in Train → Edit programme.</p></div>
  <div class="card"><h2>One-off changes</h2><form data-f="override" class="grid2"><label class="span2">Date<input type="date" name="date" value="${UI.date}" required></label>
    <label>Shift<select name="shift">${opt('', 'Usual')}${Object.entries(SHIFTS).map(([k, s]) => opt(k, s.n)).join('')}</select></label>
    <label>Workout<select name="workout">${opt('', 'Usual')}${opt('rest', 'Rest')}${opt('recovery', 'Active recovery')}${Object.entries(prog().templates).map(([k, t]) => opt(k, t.name)).join('')}</select></label>
    <label>Work start<input type="time" name="workStart"></label><label>Work end<input type="time" name="workEnd"></label>
    <input name="note" placeholder="Note (optional)" maxlength="80" class="span2"><button class="btn primary span2">Save change for this date</button></form>
    ${ovs.length ? ovs.map(([d, o]) => `<div class="row between small"><span><b>${esc(fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }))}</b> ${o.shift ? esc(SHIFTS[o.shift]?.n) : ''}${o.workout ? ' · ' + esc(template(o.workout)?.name || o.workout) : ''}${o.workStart ? ` · ${esc(o.workStart)}–${esc(o.workEnd || '')}` : ''}${o.note ? ' · ' + esc(o.note) : ''}</span><button class="link danger" data-a="clearOverride" data-d="${esc(d)}">✕</button></div>`).join('') : '<p class="muted small">No one-off changes.</p>'}</div>
  <div class="card"><h2>Routines</h2><select data-c="routineEdit">${Object.entries(S.routines).map(([k, r]) => opt(k, r.name, rk)).join('')}</select>
    ${R.items.slice().sort((a, b) => dayMins(a.t) - dayMins(b.t)).map(i => `<div class="ritem"><input type="time" data-c="rTime" data-id="${esc(i.id)}" value="${esc(i.t)}" aria-label="Start time"><input data-c="rLabel" data-id="${esc(i.id)}" value="${esc(i.a)}" maxlength="60" aria-label="Activity"><button class="link danger" data-a="rDel" data-id="${esc(i.id)}" aria-label="Remove">✕</button>${i.end ? `<label class="small span-all">Ends <input type="time" data-c="rEnd" data-id="${esc(i.id)}" value="${esc(i.end)}"></label>` : ''}</div>`).join('')}
    <form data-f="rAdd" class="ritem"><input type="time" name="t" required><input name="a" placeholder="New activity" maxlength="60" required><button class="btn sm">Add</button></form>
    <button class="link" data-a="rReset">Reset this routine to default</button></div>
  <div class="card"><h2>Google Calendar</h2><p class="muted small">Nothing is sent to Google from this app. Generate a plan, review it, then run the sync script in your own Google account (see the setup guide). Event titles are generic; no fitness or nutrition data is included.</p>
    <h3>Include</h3>${Object.keys(S.cal.cats).map(c => `<div class="row between"><label class="check"><input type="checkbox" data-c="calCat" data-k="${c}"${S.cal.cats[c] ? ' checked' : ''}> ${c[0].toUpperCase() + c.slice(1)}</label><label class="check small muted"><input type="checkbox" data-c="calRemind" data-k="${c}"${S.cal.remind[c] ? ' checked' : ''}> 10-min reminder</label></div>`).join('')}
    <label class="row between">Days ahead<select data-c="calDays">${[7, 14, 21, 28].map(n => opt(n, n, S.cal.days)).join('')}</select></label>
    <button class="btn wide" data-a="plan">${UI.showPlan ? 'Hide preview' : 'Preview calendar plan'}</button>
    ${plan ? `<p class="small"><b>${plan.events.length}</b> events, ${esc(plan.windowStart)} to ${esc(plan.windowEnd)}.</p><div class="planlist">${plan.events.slice(0, 80).map(e => `<div class="small"><span class="muted">${esc(e.start.slice(5, 10))} ${esc(e.start.slice(11, 16))}–${esc(e.end.slice(11, 16))}</span> ${esc(e.title)}${e.reminder ? ' 🔔' : ''}</div>`).join('')}${plan.events.length > 80 ? '<div class="small muted">…</div>' : ''}</div><button class="btn primary wide" data-a="copyPlan">Copy plan for sync script</button>` : ''}</div>`;
}

function viewSettings() {
  const s = S.settings, T = s.targets;
  return `<h1>Settings</h1>
  <div class="card"><h2>General</h2>
    <label>App name<input data-c="set" data-k="appName" value="${esc(s.appName)}" maxlength="30"></label>
    <label class="row between">Theme<select data-c="set" data-k="theme">${opt('dark', 'Dark', s.theme)}${opt('light', 'Light', s.theme)}</select></label>
    <label class="row between">New day starts at<select data-c="set" data-k="rollover">${[0, 2, 3, 4, 5].map(h => opt(h, `${h || 12}${h ? 'am' : 'am (midnight)'}`, s.rollover)).join('')}</select></label>
    <label class="row between">Rest timer (seconds)<input inputmode="numeric" data-c="set" data-k="restSec" value="${s.restSec}" class="narrow"></label>
    <label class="row between">Training start date (first week = 2 sets)<input type="date" data-c="set" data-k="startDate" value="${esc(s.startDate)}"></label>
    <label class="check"><input type="checkbox" data-c="setSound"${s.sound ? ' checked' : ''}> Beep when rest ends (only while the app is open)</label></div>
  <div class="card"><h2>Daily targets</h2><p class="muted small">Provisional estimates, not clinical requirements. Review after two weeks of real weight and food data.</p><div class="grid2">
    ${[['kcal', 'Calories'], ['p', 'Protein g'], ['c', 'Carbs g'], ['f', 'Fat g'], ['water', 'Water ml'], ['steps', 'Steps'], ['sleep', 'Sleep hours']].map(([k, l]) => `<label>${l}<input inputmode="decimal" data-c="target" data-k="${k}" value="${T[k]}"></label>`).join('')}</div></div>
  <div class="card"><h2>Pay</h2><p class="muted small">Used only for the hours report. Stays on this device.</p><div class="grid2">
    <label>Hourly rate (£)<input inputmode="decimal" data-c="pay" data-k="rate" value="${esc(S.pay.rate ?? '')}" placeholder="e.g. 12.50"></label>
    <label>Contracted hours/day<input inputmode="decimal" data-c="pay" data-k="contracted" value="${esc(S.pay.contracted)}"></label>
    <label>Weekday overtime rate<select data-c="pay" data-k="wdOT">${[1, 1.25, 1.33, 1.5, 2].map(x => opt(x, x === 1 ? 'Same as normal' : '×' + x, S.pay.wdOT)).join('')}</select></label>
    <label>Weekend overtime rate<select data-c="pay" data-k="weOT">${[1, 1.25, 1.33, 1.5, 2].map(x => opt(x, x === 1 ? 'Same as normal' : '×' + x, S.pay.weOT)).join('')}</select></label>
    <label class="span2">Default unpaid break when you log a shift (minutes)<input inputmode="numeric" data-c="pay" data-k="breakMins" value="${esc(S.pay.breakMins)}"></label>
    <label>Tax-free allowance (£/year)<input inputmode="numeric" data-c="pay" data-k="taxAllowance" value="${esc(S.pay.taxAllowance ?? 12570)}"></label>
    <label>Pension (% of pay)<input inputmode="decimal" data-c="pay" data-k="pensionPct" value="${esc(S.pay.pensionPct ?? 0)}"></label>
    <label class="span2">Other deductions from pay per month (£)<input inputmode="decimal" data-c="pay" data-k="otherMonthly" value="${esc(S.pay.otherMonthly ?? 0)}" placeholder="e.g. court or loan deductions"></label>
    <label>Holiday days per year<input inputmode="numeric" data-c="pay" data-k="holidayDays" value="${esc(S.pay.holidayDays)}"></label>
    <label>Job start date<input type="date" data-c="payDate" data-k="jobStart" value="${esc(S.pay.jobStart || '')}"></label>
    <label class="check span2"><input type="checkbox" data-c="bankHols"${S.pay.bankHols !== false ? ' checked' : ''}> Treat England &amp; Wales bank holidays as paid days off</label></div></div>
  <div class="card"><h2>Finance sheet link</h2><p class="muted small">Optional. Lets "Send to finance sheet" add your hours and estimated pay to your own Google Sheet, through a link you set up in your Google account. Only the selected period's hours are sent.</p>
    <label>Link (ends in /exec)<input data-c="finance" data-k="url" value="${esc((S.finance || {}).url || '')}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>
    <label>Pairing code<input data-c="finance" data-k="code" value="${esc((S.finance || {}).code || '')}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    ${(S.finance || {}).url ? `<button class="btn sm ghost danger" data-a="finUnlink">Remove link</button>` : ''}</div>
  <div class="card"><h2>Habits</h2>${S.habits.map((h, i) => `<div class="row between"><input data-c="habitName" data-i="${i}" value="${esc(h.n)}" maxlength="50"><button class="link danger" data-a="habitDel" data-i="${i}" aria-label="Remove habit">✕</button></div>`).join('')}
    <form data-f="habitAdd" class="row"><input name="n" placeholder="New habit" maxlength="50" required><button class="btn sm">Add</button></form></div>
  <div class="card"><h2>Your data</h2>
    <p class="small">Stored only in this browser on this device (localStorage). It is <b>not encrypted</b> by the app and <b>not backed up automatically</b>. Clearing Safari website data, or not opening the app for a long period, can erase it. Export a backup regularly and keep it somewhere private (e.g. iCloud Drive or Google Drive).</p>
    <p class="small muted" id="persist">Persistent storage: checking…</p>
    <button class="btn wide" data-a="export">Export backup (.json)</button>
    <label class="btn wide filebtn">Import backup<input type="file" accept="application/json,.json" data-c="import" hidden></label>
    <button class="btn wide ghost danger" data-a="wipe">Delete all data on this device</button></div>
  <div class="card"><h2>About</h2><p class="small muted">Daily Discipline v1.0 · Works offline once installed. Notifications and background sync are not available in this version (see the user guide for why).</p></div>`;
}

// ---------- render ----------
const VIEWS = { today: viewToday, train: viewTrain, nutrition: viewNutrition, progress: viewProgress, schedule: viewSchedule, settings: viewSettings };
function render() {
  document.documentElement.dataset.theme = S.settings.theme;
  $('#appname').textContent = S.settings.appName;
  document.title = S.settings.appName;
  const main = $('#main');
  const y = window.scrollY;
  main.innerHTML = VIEWS[UI.view]();
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.v === UI.view ? 'page' : 'false'));
  if (UI.view === 'settings') checkPersist();
  window.scrollTo(0, UI.keepScroll ? y : 0); UI.keepScroll = false;
}
const rerender = () => { UI.keepScroll = true; render(); };
async function checkPersist() {
  const el = $('#persist'); if (!el) return;
  try { if (navigator.storage?.persisted) { const p = await navigator.storage.persisted(); el.textContent = `Persistent storage: ${p ? 'granted' : 'not granted (browser may clear data under pressure)'}`; } else el.textContent = 'Persistent storage: not supported by this browser.'; } catch { el.textContent = 'Persistent storage: unknown.'; }
}

// ---------- events ----------
function setOverride(date, patch) {
  const cur = { ...(S.overrides[date] || {}), ...patch };
  Object.keys(cur).forEach(k => { if (cur[k] === '' || cur[k] == null) delete cur[k]; });
  if (Object.keys(cur).length) S.overrides[date] = cur; else delete S.overrides[date];
}
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.csv') ? 'text/csv' : 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function validateImport(o) {
  if (!o || typeof o !== 'object' || o.version !== 1 || !o.settings || !Array.isArray(o.sessions)) throw new Error('Not a Daily Discipline backup');
  const merged = deepMerge(DEFAULT_STATE(), o);
  if (!Array.isArray(merged.weights) || !Array.isArray(merged.habits)) throw new Error('Backup is damaged');
  merged.weights = merged.weights.filter(w => isDate(w.date) && Number.isFinite(+w.kg)).map(w => ({ date: w.date, kg: +w.kg }));
  merged.worklog = Object.fromEntries(Object.entries(merged.worklog || {}).filter(([d, e]) => isDate(d) && e && LOG_TYPES[e.type] && (e.type !== 'work' || (isTime(e.start) && isTime(e.end)))));
  for (const rt of Object.values(merged.routines)) rt.items = (rt.items || []).filter(i => isTime(i.t) && typeof i.a === 'string');
  return merged;
}
function beep() { if (!S.settings.sound) return; try { const c = new (window.AudioContext || window.webkitAudioContext)(); const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(c.destination); o.start(); setTimeout(() => { o.stop(); c.close(); }, 350); } catch { /* audio unavailable */ } }

const ACTIONS = {
  go: b => { UI.view = b.dataset.v; render(); },
  day: b => { UI.date = addDays(UI.date, +b.dataset.n); render(); },
  start: b => { if (S.active && !confirm('A workout is already in progress. Discard it and start a new one?')) return; S.active = null; startWorkout(b.dataset.k, UI.date); },
  resched: () => { UI.resched = !UI.resched; rerender(); },
  clearOverride: b => { delete S.overrides[b.dataset.d]; save(); rerender(); },
  water: b => { const d = UI.date; S.water[d] = Math.max(0, (S.water[d] || 0) + +b.dataset.n); save(); rerender(); },
  habit: b => { if (b.dataset.auto) return toast('This one fills in automatically from your logs.'); const d = UI.date; S.habitLog[d] = S.habitLog[d] || {}; S.habitLog[d][b.dataset.id] = !S.habitLog[d][b.dataset.id]; save(); rerender(); },
  tick: b => {
    const a = S.active, s = a.entries[b.dataset.i].sets[b.dataset.j];
    if (!s.done && s.v === '') { const e = a.entries[b.dataset.i]; s.v = String(e.hi); }
    s.done = !s.done;
    if (s.done) a.restEnd = Date.now() + S.settings.restSec * 1000;
    save(); rerender();
  },
  addSet: b => { S.active.entries[b.dataset.i].sets.push({ v: '', kg: '', done: false }); save(); rerender(); },
  rmSet: b => { const sets = S.active.entries[b.dataset.i].sets; if (sets.length > 1) sets.pop(); save(); rerender(); },
  rest: b => { const a = S.active; a.restEnd = Math.max(a.restEnd || Date.now(), Date.now()) + +b.dataset.n * 1000; save(); tick(); },
  restSkip: () => { S.active.restEnd = null; save(); tick(); },
  cancelWorkout: () => { if (confirm('Discard this workout? Ticked sets will be lost.')) { S.active = null; save(); render(); } },
  delSession: b => { if (confirm('Delete this workout from history?')) { S.sessions = S.sessions.filter(s => s.id !== b.dataset.id); save(); rerender(); } },
  editProg: () => { UI.progEdit = Object.keys(prog().templates)[0]; rerender(); },
  closeProg: () => { UI.progEdit = null; rerender(); },
  tplMove: b => { const it = prog().templates[UI.progEdit].items, i = +b.dataset.i, j = i + +b.dataset.n; if (j < 0 || j >= it.length) return; [it[i], it[j]] = [it[j], it[i]]; save(); rerender(); },
  tplDel: b => { prog().templates[UI.progEdit].items.splice(+b.dataset.i, 1); save(); rerender(); },
  tplAdd: () => { prog().templates[UI.progEdit].items.push({ ex: 'pushup', sets: 3, lo: 8, hi: 12 }); save(); rerender(); },
  addQuick: b => { addFood({ ...QUICK_FOODS[b.dataset.i] }); },
  addMeal: b => { addFood({ ...S.meals[b.dataset.i] }); },
  delMeal: b => { if (confirm('Remove this saved meal?')) { S.meals.splice(+b.dataset.i, 1); save(); rerender(); } },
  delFood: b => { const d = UI.date; S.food[d] = (S.food[d] || []).filter(e => e.id !== b.dataset.id); save(); rerender(); },
  delWeight: b => { S.weights = S.weights.filter(w => w.date !== b.dataset.d); save(); rerender(); },
  rDel: b => { const R = S.routines[UI.routineEdit]; R.items = R.items.filter(i => i.id !== b.dataset.id); save(); rerender(); },
  rReset: () => { if (confirm('Reset this routine to its default times?')) { S.routines[UI.routineEdit] = JSON.parse(JSON.stringify(ROUTINES[UI.routineEdit])); save(); rerender(); } },
  logOpen: () => { UI.logOpen = !UI.logOpen; UI.logType = null; rerender(); },
  logPick: b => { UI.logDate = b.dataset.d; UI.logType = null; rerender(); },
  logDel: b => { const d = b.dataset.d; delete S.worklog[d]; syncLogOverride(d, null); UI.logType = null; save(); toast('Entry removed.'); rerender(); },
  repPreset: b => { UI.repPreset = b.dataset.k; [UI.repFrom, UI.repTo] = presetRange(b.dataset.k); rerender(); },
  finUnlink: () => { if (confirm('Remove the finance sheet link from this device?')) { S.finance = {}; save(); rerender(); } },
  repSend: () => sendToFinance(UI.repFrom, UI.repTo),
  repCopy: async () => { const R = reportRange(UI.repFrom, UI.repTo, S.pay.assumeNormal !== false), txt = reportText(UI.repFrom, UI.repTo, R); try { await navigator.clipboard.writeText(txt); toast('Summary copied.'); } catch { toast('Copy not available here.'); } },
  repCsv: () => { const R = reportRange(UI.repFrom, UI.repTo, S.pay.assumeNormal !== false), q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Date', 'Type', 'Start', 'Finish', 'Worked h', 'Normal h', 'OT weekday h', 'OT weekend h', 'Leave h', 'Paid', 'Reason', 'Note', 'Est. pay £'].join(',')].concat(R.rows.map(r => [r.date, r.auto ? 'Normal (assumed)' : r.bh ? 'Bank holiday' : LOG_TYPES[r.e.type], r.auto ? '' : r.e.start || '', r.auto ? '' : r.e.end || '', round(r.c.worked, 2), round(r.c.normal, 2), round(r.c.otWeekday, 2), round(r.c.otWeekend, 2), round(r.c.leave, 2), r.e.paid ? 'yes' : '', r.e.reason || '', r.e.note || '', r.pay != null ? r.pay.toFixed(2) : ''].map(q).join(',')));
    download(`hours-${UI.repFrom}-to-${UI.repTo}.csv`, lines.join('\n')); },
  plan: () => { UI.showPlan = !UI.showPlan; rerender(); },
  copyPlan: async () => { const txt = JSON.stringify(buildPlan()); try { await navigator.clipboard.writeText(txt); toast('Plan copied. Paste it into Plan.gs in the sync script.'); } catch { download('daily-discipline-calendar-plan.json', txt); toast('Clipboard unavailable — plan downloaded instead.'); } },
  habitDel: b => { S.habits.splice(+b.dataset.i, 1); save(); rerender(); },
  export: () => { download(`daily-discipline-backup-${appToday()}.json`, JSON.stringify({ ...S, exportedAt: new Date().toISOString() }, null, 1)); toast('Backup downloaded. Store it somewhere private.'); },
  wipe: () => { if (confirm('Delete ALL Daily Discipline data on this device? This cannot be undone unless you have a backup.') && confirm('Are you sure?')) { localStorage.removeItem(KEY); load(); UI.date = appToday(); UI.view = 'today'; render(); toast('All data deleted.'); } },
};
function addFood(e) { const d = UI.date; (S.food[d] = S.food[d] || []).push({ id: uid(), n: String(e.n).slice(0, 60), kcal: +e.kcal || 0, p: +e.p || 0, c: +e.c || 0, f: +e.f || 0 }); save(); toast(`Added ${e.n}`); rerender(); }

const CHANGES = {
  dayshift: el => { const d = UI.date; setOverride(d, { shift: el.value === (S.week[dow(d)]) ? '' : el.value }); save(); toast('Changed for this day only.'); rerender(); },
  recovery: el => { const d = UI.date; S.recovery[d] = S.recovery[d] || {}; S.recovery[d][el.dataset.id] = el.checked; save(); rerender(); },
  weight: el => { const d = UI.date, v = num(el.value, 30, 300); S.weights = S.weights.filter(w => w.date !== d); if (v) S.weights.push({ date: d, kg: round(v, 1) }); else if (el.value) toast('Weight must be 30–300 kg.'); save(); },
  steps: el => { const v = num(el.value, 0, 100000); if (v == null) delete S.steps[UI.date]; else S.steps[UI.date] = Math.round(v); save(); rerender(); },
  sleep: el => { const v = num(el.value, 0, 24); if (v == null) delete S.sleep[UI.date]; else S.sleep[UI.date] = round(v, 1); save(); rerender(); },
  setv: el => { S.active.entries[el.dataset.i].sets[el.dataset.j].v = String(num(el.value, 0, 9999) ?? ''); save(); },
  setkg: el => { S.active.entries[el.dataset.i].sets[el.dataset.j].kg = String(num(el.value, 0, 500) ?? ''); save(); },
  swap: el => { if (!el.value) return; const e = S.active.entries[el.dataset.i]; e.ex = el.value; save(); rerender(); },
  programme: el => { S.settings.programme = el.value; UI.progEdit = null; save(); rerender(); },
  progEditKey: el => { UI.progEdit = el.value; rerender(); },
  tplName: el => { prog().templates[UI.progEdit].name = el.value.slice(0, 40) || 'Session'; save(); },
  tplEx: el => { prog().templates[UI.progEdit].items[el.dataset.i].ex = el.value; save(); },
  tplNum: el => { const it = prog().templates[UI.progEdit].items[el.dataset.i]; const v = num(el.value, el.dataset.f === 'sets' ? 1 : 0, el.dataset.f === 'sets' ? 10 : 600); if (v != null) it[el.dataset.f] = Math.round(v); if (it.hi < it.lo) it.hi = it.lo; save(); },
  progWeek: el => { prog().week[el.dataset.d] = el.value; save(); },
  strengthEx: el => { UI.strengthEx = el.value; rerender(); },
  weekShift: el => { S.week[el.dataset.d] = el.value; save(); toast('Weekly pattern updated.'); },
  routineEdit: el => { UI.routineEdit = el.value; rerender(); },
  rTime: el => { if (!isTime(el.value)) return; S.routines[UI.routineEdit].items.find(i => i.id === el.dataset.id).t = el.value; save(); rerender(); },
  rEnd: el => { if (!isTime(el.value)) return; S.routines[UI.routineEdit].items.find(i => i.id === el.dataset.id).end = el.value; save(); },
  rLabel: el => { const v = el.value.trim().slice(0, 60); if (v) { S.routines[UI.routineEdit].items.find(i => i.id === el.dataset.id).a = v; save(); } },
  logType: el => { UI.logType = el.value; rerender(); },
  logDate: el => { if (isDate(el.value)) { UI.logDate = el.value; UI.logType = null; rerender(); } },
  repFrom: el => { if (isDate(el.value)) { UI.repFrom = el.value; UI.repPreset = null; if (UI.repTo < UI.repFrom) UI.repTo = UI.repFrom; rerender(); } },
  repTo: el => { if (isDate(el.value)) { UI.repTo = el.value; UI.repPreset = null; if (UI.repTo < UI.repFrom) UI.repFrom = UI.repTo; rerender(); } },
  assumeNormal: el => { S.pay.assumeNormal = el.checked; save(); rerender(); },
  pay: el => { const k = el.dataset.k; if (k === 'rate' && el.value.trim() === '') { S.pay.rate = null; save(); return; } const v = num(el.value, 0, k === 'breakMins' ? 240 : k === 'holidayDays' ? 60 : k === 'pensionPct' ? 50 : k === 'taxAllowance' ? 100000 : 5000); if (v == null) return toast('Please enter a number.'); S.pay[k] = v; save(); },
  finance: el => { const k = el.dataset.k, v = el.value.trim(); S.finance = S.finance || {};
    if (k === 'url' && v && !isLinkUrl(v)) return toast('That doesn\'t look like an Apps Script /exec link.');
    if (k === 'code' && v && !/^[a-f0-9]{20}$/i.test(v)) return toast('Pairing code should be 20 letters and numbers.');
    S.finance[k] = v; save(); rerender(); },
  payDate: el => { S.pay[el.dataset.k] = isDate(el.value) ? el.value : null; save(); },
  bankHols: el => { S.pay.bankHols = el.checked; save(); rerender(); },
  calCat: el => { S.cal.cats[el.dataset.k] = el.checked; save(); rerender(); },
  calRemind: el => { S.cal.remind[el.dataset.k] = el.checked; save(); rerender(); },
  calDays: el => { S.cal.days = +el.value; save(); rerender(); },
  set: el => {
    const k = el.dataset.k; let v = el.value;
    if (k === 'rollover' || k === 'restSec') { v = num(v, 0, k === 'rollover' ? 5 : 600); if (v == null) return; }
    if (k === 'startDate' && !isDate(v)) return;
    if (k === 'appName') v = v.trim().slice(0, 30) || 'Daily Discipline';
    S.settings[k] = v; save(); if (k === 'theme' || k === 'appName') rerender();
  },
  setSound: el => { S.settings.sound = el.checked; save(); },
  target: el => { const v = num(el.value, 0, 100000); if (v != null) { S.settings.targets[el.dataset.k] = v; save(); } },
  habitName: el => { const v = el.value.trim().slice(0, 50); if (v) { S.habits[el.dataset.i].n = v; save(); } },
  import: async el => {
    const f = el.files[0]; if (!f) return;
    if (f.size > 20e6) return toast('File too large to be a backup.');
    try {
      const data = validateImport(JSON.parse(await f.text()));
      if (!confirm(`Replace the data on this device with this backup (${data.sessions.length} workouts, ${data.weights.length} weigh-ins)?`)) return;
      S = data; save(); UI.date = appToday(); render(); toast('Backup restored.');
    } catch (e) { toast(`Import failed: ${e.message}`); }
  },
};

const FORMS = {
  food: (fd, form) => {
    const e = { n: fd.get('n').trim(), kcal: num(fd.get('kcal'), 0, 10000), p: num(fd.get('p'), 0, 1000) || 0, c: num(fd.get('c'), 0, 1000) || 0, f: num(fd.get('f'), 0, 1000) || 0 };
    if (!e.n || e.kcal == null) return toast('Name and calories are required.');
    if (fd.get('saveMeal')) S.meals.push({ ...e });
    addFood(e); form.reset();
  },
  weight: fd => { const d = fd.get('date'), v = num(fd.get('kg'), 30, 300); if (!isDate(d) || !v) return toast('Enter a weight between 30 and 300 kg.'); S.weights = S.weights.filter(w => w.date !== d); S.weights.push({ date: d, kg: round(v, 1) }); save(); toast('Weight saved.'); rerender(); },
  measure: fd => { const d = fd.get('date'); if (!isDate(d)) return; const m = { date: d }; ['waist', 'chest', 'arm', 'thigh', 'hips'].forEach(k => { const v = num(fd.get(k), 10, 300); if (v) m[k] = round(v, 1); }); if (Object.keys(m).length < 2) return toast('Enter at least one measurement.'); S.measures = S.measures.filter(x => x.date !== d); S.measures.push(m); S.measures.sort((a, b) => a.date.localeCompare(b.date)); save(); toast('Measurements saved.'); rerender(); },
  finish: fd => finishWorkout(fd.get('rpe'), fd.get('notes')),
  override: fd => {
    const d = fd.get('date'); if (!isDate(d)) return toast('Pick a date.');
    const ws = fd.get('workStart'), we = fd.get('workEnd');
    if ((ws && !isTime(ws)) || (we && !isTime(we))) return toast('Invalid time.');
    S.overrides[d] = {}; setOverride(d, { shift: fd.get('shift'), workout: fd.get('workout'), workStart: ws, workEnd: we, note: fd.get('note').trim().slice(0, 80) });
    save(); toast(S.overrides[d] ? 'Saved for that date only.' : 'No changes — date uses the usual pattern.'); rerender();
  },
  resched: fd => {
    const to = fd.get('to'), info = dayInfo(UI.date);
    if (!isDate(to) || to === UI.date) return toast('Pick a different date.');
    setOverride(to, { workout: info.workoutKey }); setOverride(UI.date, { workout: 'rest' }); UI.resched = false;
    save(); toast(`Moved to ${fmtDate(to, { weekday: 'short', day: 'numeric', month: 'short' })}. Only these two days changed.`); rerender();
  },
  worklog: fd => {
    const d = fd.get('date'), type = fd.get('type'); if (!isDate(d) || !LOG_TYPES[type]) return;
    const e = { type, note: (fd.get('note') || '').trim().slice(0, 80) };
    if (type === 'work') {
      e.start = fd.get('start'); e.end = fd.get('end'); if (!isTime(e.start) || !isTime(e.end)) return toast('Enter start and finish times.');
      e.breakMins = num(fd.get('breakMins'), 0, 240) ?? 0;
      if (spanHours(e.start, e.end) * 60 - e.breakMins <= 0) return toast('Break is longer than the shift.');
    } else {
      e.hours = num(fd.get('hours'), 0, 24) ?? 0; e.paid = !!fd.get('paid');
      if (type === 'absence') e.reason = ABS_REASONS.includes(fd.get('reason')) ? fd.get('reason') : 'Other';
    }
    S.worklog[d] = e; syncLogOverride(d, e); UI.logOpen = false; UI.logType = null; save();
    toast(`Saved: ${logSummary(d)}`); rerender();
  },
  rAdd: fd => { const t = fd.get('t'), a = fd.get('a').trim().slice(0, 60); if (!isTime(t) || !a) return; S.routines[UI.routineEdit].items.push({ id: uid(), t, a, cat: 'routine' }); save(); rerender(); },
  customEx: fd => { const n = fd.get('n').trim().slice(0, 40); if (!n) return; const id = 'c_' + uid(); S.customExercises[id] = { n, u: fd.get('u') === 'sec' ? 'sec' : 'reps', cue: fd.get('cue').trim().slice(0, 300), load: true }; save(); toast(`Added ${n}.`); rerender(); },
  habitAdd: fd => { const n = fd.get('n').trim().slice(0, 50); if (n) { S.habits.push({ id: uid(), n }); save(); rerender(); } },
};

// ---------- timers ----------
let lastRestShown = false;
function tick() {
  const a = S.active;
  const el = $('#elapsed'); if (el && a) el.textContent = fmtDur((Date.now() - a.start) / 1000);
  const rb = $('#restbar');
  if (rb && a) {
    const left = a.restEnd ? (a.restEnd - Date.now()) / 1000 : 0;
    if (left > 0) { rb.classList.add('show'); $('#restleft').textContent = fmtDur(left); lastRestShown = true; }
    else { rb.classList.remove('show'); if (lastRestShown && a.restEnd) { beep(); a.restEnd = null; save(); } lastRestShown = false; }
  }
}
let lastDay = null;
function minuteCheck() {
  const t = appToday();
  if (lastDay && t !== lastDay && UI.date === lastDay) { UI.date = t; if (!S.active) render(); }
  lastDay = t;
}

// ---------- boot ----------
function boot() {
  load();
  UI.date = appToday(); lastDay = UI.date;
  document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && ACTIONS[b.dataset.a]) { e.preventDefault(); ACTIONS[b.dataset.a](b); } });
  document.addEventListener('change', e => { const el = e.target.closest('[data-c]'); if (el && CHANGES[el.dataset.c]) CHANGES[el.dataset.c](el); });
  document.addEventListener('submit', e => { const f = e.target.closest('[data-f]'); if (f && FORMS[f.dataset.f]) { e.preventDefault(); FORMS[f.dataset.f](new FormData(f), f); } });
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => { UI.view = b.dataset.v; if (b.dataset.v === 'today') UI.date = appToday(); render(); }));
  $('#settingsBtn').addEventListener('click', () => { UI.view = 'settings'; render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { minuteCheck(); tick(); } });
  setInterval(tick, 1000); setInterval(minuteCheck, 30000);
  render();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
window.DD = { takeHome, financeRows, appToday, dayInfo, buildPlan, addDays, londonNow, reportRange, holidayBalance, get state() { return S; } }; // exposed for testing
document.addEventListener('DOMContentLoaded', boot);
