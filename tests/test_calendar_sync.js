// Tests calendar/Code.gs against an in-memory fake of the Calendar advanced service. Run: node tests/test_calendar_sync.js
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), path = require('path');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const check = (n, c, d = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + d : '')); };

function makeEnv(plan) {
  const cals = {}; let seq = 0; const props = {}; const calls = { insert: 0, patch: 0, remove: 0 };
  const env = {
    console: { log: () => {} },
    PLAN: plan,
    Utilities: { computeDigest: (_a, s) => [...crypto.createHash('sha256').update(s).digest()], base64EncodeWebSafe: b => Buffer.from(b).toString('base64url'), DigestAlgorithm: {}, Charset: {}, sleep: () => {} },
    PropertiesService: { getUserProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => (props[k] = v), deleteProperty: k => delete props[k], deleteAllProperties: () => Object.keys(props).forEach(k => delete props[k]) }) },
    Calendar: {
      Calendars: {
        insert: c => { const id = 'cal' + ++seq; cals[id] = { ...c, events: {} }; return { id }; },
        get: id => { if (!cals[id]) throw new Error('Not Found'); return cals[id]; },
        remove: id => { delete cals[id]; },
      },
      Events: {
        insert: (r, cid) => { calls.insert++; const id = 'ev' + ++seq; cals[cid].events[id] = { ...r, id }; return { id }; },
        patch: (r, cid, id) => { calls.patch++; Object.assign(cals[cid].events[id], r); },
        remove: (cid, id) => { calls.remove++; delete cals[cid].events[id]; },
        list: (cid, q) => ({ items: Object.values(cals[cid].events).filter(e => e.extendedProperties?.private?.ddManaged === '1') }),
      },
    },
  };
  vm.createContext(env);
  vm.runInContext(fs.readFileSync(path.join(root, 'calendar/Code.gs'), 'utf8').replace(/^const /gm, 'var '), env);
  return { env, cals, calls, props };
}
const ev = (d, id, t, s, e, rem = null, cat = 'routine') => ({ key: `dd-${d}-${id}`, date: d, cat, title: t, start: `${d}T${s}:00`, end: `${d}T${e}:00`, reminder: rem });
const basePlan = () => ({ schema: 1, timeZone: 'Europe/London', calendarName: 'Daily Discipline — Fitness & Lifestyle', windowStart: '2026-12-21', windowEnd: '2026-12-22', events: [
  ev('2026-12-21', 'work', 'Work', '14:00', '22:00', 10, 'work'), ev('2026-12-21', 'train', 'Workout — Push', '09:30', '10:30', 10, 'workout'),
  ev('2026-12-22', 'work', 'Work', '14:00', '22:00', 10, 'work'), ev('2026-12-22', 'train', 'Workout — Pull and core', '09:30', '10:30', 10, 'workout')] });

const t = makeEnv(basePlan());
let threw = false; try { t.env.applySync(); } catch (e) { threw = /previewSync/.test(e.message); }
check('applySync refuses to run before preview', threw);
const pv = t.env.previewSync();
check('preview with no calendar creates nothing', Object.keys(t.cals).length === 0 && pv.create === 4, JSON.stringify(pv));
let s = t.env.applySync();
const calId = t.props.DD_CALENDAR_ID, events = () => Object.values(t.cals[calId].events);
check('first sync creates dedicated calendar + 4 events', Object.keys(t.cals).length === 1 && events().length === 4 && s.create === 4);
check('calendar named correctly, Europe/London', t.cals[calId].summary === 'Daily Discipline — Fitness & Lifestyle' && t.cals[calId].timeZone === 'Europe/London');
t.env.previewSync(); s = t.env.applySync();
check('second identical sync is a no-op (idempotent)', s.create === 0 && s.update === 0 && s.remove === 0 && events().length === 4, JSON.stringify(s));

// Schedule change: Monday becomes overtime, Tuesday workout removed
const p2 = basePlan(); p2.events[0] = ev('2026-12-21', 'work', 'Work (overtime)', '10:00', '22:00', 10, 'work'); p2.events.splice(3, 1);
t.env.PLAN = p2;
threw = false; try { t.env.applySync(); } catch (e) { threw = true; }
check('changed plan must be previewed again', threw);
t.env.previewSync(); s = t.env.applySync();
check('overtime change updates in place, removed workout deleted', s.update === 1 && s.remove === 1 && s.create === 0 && events().length === 3, JSON.stringify(s));
check('updated event has new time and stays one event', events().filter(e => e.extendedProperties.private.ddKey === 'dd-2026-12-21-work').length === 1 && events().find(e => e.extendedProperties.private.ddKey === 'dd-2026-12-21-work').start.dateTime === '2026-12-21T10:00:00');

// Unrelated event in the calendar (no ddManaged tag) must be untouched
t.cals[calId].events.mine = { id: 'mine', summary: 'Dentist' };
// A managed event outside the window must be untouched
t.cals[calId].events.old = { id: 'old', summary: 'Old', extendedProperties: { private: { ddManaged: '1', ddKey: 'dd-2026-12-01-work', ddHash: 'x' } } };
// A duplicate (e.g. from a double-tap or restored backup) must self-heal
const dupSrc = events().find(e => e.extendedProperties?.private?.ddKey === 'dd-2026-12-22-work');
t.cals[calId].events.dup = { ...JSON.parse(JSON.stringify(dupSrc)), id: 'dup' };
t.env.previewSync(); s = t.env.applySync();
check('unrelated event untouched', !!t.cals[calId].events.mine);
check('managed event outside window untouched', !!t.cals[calId].events.old);
check('duplicate managed event removed', !t.cals[calId].events.dup && events().filter(e => e.extendedProperties?.private?.ddKey === 'dd-2026-12-22-work').length === 1, JSON.stringify(s));

// User edits a managed event in Google Calendar -> app is authoritative
const w = events().find(e => e.extendedProperties?.private?.ddKey === 'dd-2026-12-21-train'); w.summary = 'Edited in Google'; w.extendedProperties.private.ddHash = 'edited';
t.env.previewSync(); s = t.env.applySync();
check('edit in Google is overwritten by app on next sync', events().find(e => e.extendedProperties?.private?.ddKey === 'dd-2026-12-21-train').summary === 'Workout — Push');

// Calendar deleted by user -> recreated, not crash
delete t.cals[calId];
t.env.previewSync(); s = t.env.applySync();
check('deleted calendar is recreated safely', s.create === 3 && t.props.DD_CALENDAR_ID !== calId);

// Invalid plans rejected
const bad = makeEnv({ schema: 1, windowStart: '2026-12-21', windowEnd: '2026-12-21', events: [ev('2026-12-21', 'a', 'A', '09:00', '10:00'), ev('2026-12-21', 'a', 'A', '09:00', '10:00')] });
threw = false; try { bad.env.previewSync(); } catch (e) { threw = /Duplicate/.test(e.message); } check('plan with duplicate keys rejected', threw);
const bad2 = makeEnv(null); threw = false; try { bad2.env.previewSync(); } catch (e) { threw = /Plan.gs/.test(e.message); } check('empty Plan.gs gives clear error', threw);
const res = Object.values(makeEnv(basePlan()).env.toResource_(basePlan().events[0]).extendedProperties.private);
check('event description contains no fitness data', makeEnv(basePlan()).env.toResource_(basePlan().events[1]).description.indexOf('Push') === -1);

console.log(`\n${pass}/${pass + fail} calendar checks passed`);
process.exit(fail ? 1 : 0);
