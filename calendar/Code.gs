/**
 * Daily Discipline — Google Calendar sync (Google Apps Script, runs in YOUR Google account, free).
 *
 * Safety design
 *  - Least privilege: the only OAuth scope is calendar.app.created ("make secondary calendars and manage
 *    events on them"). The script cannot read or change any calendar it did not create.
 *  - It creates ONE dedicated calendar and only touches events it tagged (private extended property ddManaged=1).
 *  - Idempotent: each event has a stable key (dd-YYYY-MM-DD-itemId). Running twice creates nothing new.
 *  - previewSync() is a dry run. applySync() refuses to run until the current plan has been previewed.
 *  - The app is the source of truth: edits made to managed events in Google Calendar are overwritten on the next
 *    sync within the plan window. Events outside the window (e.g. past days) are never touched.
 *  - Descriptions contain no fitness or nutrition data.
 *
 * Use: paste the plan from the app (Schedule → Copy plan) into Plan.gs, run previewSync, read the log, then applySync.
 */

const CAL_NAME_DEFAULT = 'Daily Discipline — Fitness & Lifestyle';
const PROP_CAL_ID = 'DD_CALENDAR_ID';
const PROP_PREVIEWED = 'DD_PREVIEWED_HASH';
const DESCRIPTION = 'Managed by Daily Discipline. Changes made here are replaced on the next sync.';

function previewSync() {
  const plan = loadPlan_();
  const calId = getCalendarId_(plan, /*create=*/false);
  const changes = diff_(plan, calId ? listManaged_(calId, plan) : []);
  logChanges_(changes, calId);
  PropertiesService.getUserProperties().setProperty(PROP_PREVIEWED, planHash_(plan));
  return summary_(changes);
}

function applySync() {
  const plan = loadPlan_();
  if (PropertiesService.getUserProperties().getProperty(PROP_PREVIEWED) !== planHash_(plan)) {
    throw new Error('Run previewSync() on this exact plan first and check the log.');
  }
  const calId = getCalendarId_(plan, /*create=*/true);
  const changes = diff_(plan, listManaged_(calId, plan));
  changes.create.forEach(ev => withRetry_(() => Calendar.Events.insert(toResource_(ev), calId)));
  changes.update.forEach(u => withRetry_(() => Calendar.Events.patch(toResource_(u.ev), calId, u.id)));
  changes.remove.forEach(r => withRetry_(() => Calendar.Events.remove(calId, r.id)));
  const s = summary_(changes);
  console.log('Applied: ' + JSON.stringify(s));
  return s;
}

/** Forget the calendar link (does not delete the calendar). Revoke access at myaccount.google.com/permissions. */
function disconnect() {
  PropertiesService.getUserProperties().deleteAllProperties();
  console.log('Disconnected. To remove access fully, revoke this project at https://myaccount.google.com/permissions');
}

/** Permanently delete the dedicated calendar and every event in it. Only the app-created calendar is affected. */
function deleteManagedCalendar() {
  const id = PropertiesService.getUserProperties().getProperty(PROP_CAL_ID);
  if (!id) return console.log('No managed calendar recorded.');
  Calendar.Calendars.remove(id);
  PropertiesService.getUserProperties().deleteProperty(PROP_CAL_ID);
  console.log('Deleted the Daily Discipline calendar.');
}

// ---------------- internals ----------------
function loadPlan_() {
  if (typeof PLAN === 'undefined' || !PLAN || PLAN.schema !== 1 || !Array.isArray(PLAN.events)) {
    throw new Error('Plan.gs does not contain a valid plan. In the app: Schedule → Preview → Copy plan, then paste it after "const PLAN = ".');
  }
  const re = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/;
  const seen = {};
  PLAN.events.forEach(e => {
    if (!/^dd-\d{4}-\d{2}-\d{2}-[\w-]+$/.test(e.key) || !re.test(e.start) || !re.test(e.end) || typeof e.title !== 'string') throw new Error('Invalid event in plan: ' + JSON.stringify(e));
    if (seen[e.key]) throw new Error('Duplicate key in plan: ' + e.key);
    seen[e.key] = true;
  });
  return PLAN;
}

function getCalendarId_(plan, create) {
  const props = PropertiesService.getUserProperties();
  let id = props.getProperty(PROP_CAL_ID);
  if (id) {
    try { Calendar.Calendars.get(id); return id; }
    catch (e) { if (!/not ?found|404/i.test(String(e))) throw e; props.deleteProperty(PROP_CAL_ID); id = null; } // calendar was deleted by the user
  }
  if (!create) return null;
  const cal = Calendar.Calendars.insert({ summary: plan.calendarName || CAL_NAME_DEFAULT, timeZone: 'Europe/London', description: DESCRIPTION });
  props.setProperty(PROP_CAL_ID, cal.id);
  return cal.id;
}

function listManaged_(calId, plan) {
  const out = []; let pageToken;
  const timeMin = new Date(plan.windowStart + 'T00:00:00Z'); timeMin.setUTCDate(timeMin.getUTCDate() - 1);
  const timeMax = new Date(plan.windowEnd + 'T00:00:00Z'); timeMax.setUTCDate(timeMax.getUTCDate() + 3);
  do {
    const res = Calendar.Events.list(calId, { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString(), privateExtendedProperty: 'ddManaged=1', singleEvents: true, showDeleted: false, maxResults: 2500, pageToken });
    (res.items || []).forEach(it => out.push(it));
    pageToken = res.nextPageToken;
  } while (pageToken);
  return out;
}

function diff_(plan, existing) {
  const byKey = {}, dupes = [];
  existing.forEach(it => {
    const p = (it.extendedProperties && it.extendedProperties.private) || {};
    if (!p.ddKey) return;
    if (byKey[p.ddKey]) dupes.push({ id: it.id, key: p.ddKey, title: it.summary }); else byKey[p.ddKey] = it; // self-heal duplicates
  });
  const create = [], update = [], keep = [], wanted = {};
  plan.events.forEach(ev => {
    wanted[ev.key] = true;
    const cur = byKey[ev.key];
    if (!cur) create.push(ev);
    else if ((cur.extendedProperties.private.ddHash || '') !== eventHash_(ev)) update.push({ id: cur.id, ev });
    else keep.push(ev.key);
  });
  const remove = dupes.slice();
  Object.keys(byKey).forEach(k => {
    const date = k.slice(3, 13);
    if (!wanted[k] && date >= plan.windowStart && date <= plan.windowEnd) remove.push({ id: byKey[k].id, key: k, title: byKey[k].summary });
  });
  return { create, update, remove, keep };
}

function toResource_(ev) {
  return {
    summary: ev.title,
    description: DESCRIPTION,
    start: { dateTime: ev.start, timeZone: 'Europe/London' },
    end: { dateTime: ev.end, timeZone: 'Europe/London' },
    transparency: ev.cat === 'work' ? 'opaque' : 'transparent',
    reminders: { useDefault: false, overrides: ev.reminder ? [{ method: 'popup', minutes: Number(ev.reminder) }] : [] },
    extendedProperties: { private: { ddManaged: '1', ddKey: ev.key, ddHash: eventHash_(ev) } },
  };
}

function eventHash_(ev) { return hash_([ev.title, ev.start, ev.end, ev.reminder || 0, ev.cat].join('|')); }
function planHash_(plan) { return hash_(JSON.stringify(plan.events) + plan.windowStart + plan.windowEnd); }
function hash_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)).slice(0, 22); }
function summary_(c) { return { create: c.create.length, update: c.update.length, remove: c.remove.length, unchanged: c.keep.length }; }
function logChanges_(c, calId) {
  console.log((calId ? 'Existing calendar found.' : 'Calendar "' + CAL_NAME_DEFAULT + '" will be created.') + ' Summary: ' + JSON.stringify(summary_(c)));
  c.create.forEach(e => console.log('+ ' + e.start.replace('T', ' ').slice(0, 16) + '  ' + e.title));
  c.update.forEach(u => console.log('~ ' + u.ev.start.replace('T', ' ').slice(0, 16) + '  ' + u.ev.title));
  c.remove.forEach(r => console.log('- ' + r.key + '  ' + (r.title || '')));
}
function withRetry_(fn) {
  for (let i = 0; i < 4; i++) {
    try { return fn(); }
    catch (e) { if (!/rate|quota|backend|503|500|429/i.test(String(e)) || i === 3) throw e; Utilities.sleep(500 * Math.pow(2, i)); }
  }
}
