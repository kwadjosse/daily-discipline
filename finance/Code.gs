/**
 * Daily Discipline — Finance link (Google Apps Script, runs in YOUR Google account, free).
 *
 * Receives hours, overtime and leave from the Daily Discipline app ("Send to finance sheet") and writes them
 * ONLY to the tab named in TAB of the sheet in SHEET_ID. It never edits any other tab, formula or transaction.
 *
 * Security
 *  - Only scope: spreadsheets. The web app link accepts data only with the pairing code (stored in Script Properties).
 *  - Requests are validated (dates, numbers, lengths, row limit) and text is written as plain text, never formulas.
 *  - dryRun: true checks a request without writing anything.
 *  - rotateCode() issues a new pairing code and invalidates the old one. Remove the deployment to switch the link off.
 */

const SHEET_ID = 'PASTE_YOUR_SHEET_ID';
const TAB = 'Hours (app)';
const HEAD = ['Date', 'Type', 'Start', 'Finish', 'Worked h', 'Normal h', 'OT weekday h', 'OT weekend h', 'Holiday h', 'Paid', 'Reason', 'Note', 'Est. gross £', 'Est. overtime £'];
const SUM_HEAD = ['Month', 'Days worked', 'Worked h', 'Normal h', 'OT weekday h', 'OT weekend h', 'Holiday h', 'Est. gross £', 'Est. overtime gross £'];
const TYPES = ['Worked', 'Normal (assumed)', 'Bank holiday', 'Absence', 'Personal holiday', 'Work holiday'];

/** Run once: creates the pairing code and the tab. The code appears in the execution log. */
function setup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('CODE')) p.setProperty('CODE', newCode_());
  ensureTab_();
  console.log('Pairing code: ' + p.getProperty('CODE'));
}
function rotateCode() { PropertiesService.getScriptProperties().setProperty('CODE', newCode_()); setup(); }

function doGet() { return json_({ ok: true, app: 'daily-discipline-finance-link' }); }

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const code = PropertiesService.getScriptProperties().getProperty('CODE');
    if (!code || typeof body.code !== 'string' || !sameText_(body.code, code)) return json_({ ok: false, error: 'Pairing code not recognised' });
    const rows = validate_(body);
    if (body.dryRun) return json_({ ok: true, dryRun: true, wouldWrite: rows.length });
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try { return json_({ ok: true, written: write_(body.from, body.to, rows) }); } finally { lock.releaseLock(); }
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err).slice(0, 200) });
  }
}

// ---------------- internals ----------------
const D = /^\d{4}-\d{2}-\d{2}$/, T = /^([01]\d|2[0-3]):[0-5]\d$/;
function validate_(b) {
  if (!D.test(b.from) || !D.test(b.to) || b.from > b.to) throw new Error('Bad date range');
  if (!Array.isArray(b.rows) || b.rows.length > 400) throw new Error('Bad rows');
  const n = (v, max) => { const x = Number(v); if (!isFinite(x) || x < 0 || x > max) throw new Error('Bad number'); return Math.round(x * 100) / 100; };
  const s = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max);
  return b.rows.map(r => {
    if (!D.test(r.date) || r.date < b.from || r.date > b.to) throw new Error('Row outside range');
    if (TYPES.indexOf(r.type) < 0) throw new Error('Bad type');
    if ((r.start && !T.test(r.start)) || (r.end && !T.test(r.end))) throw new Error('Bad time');
    return [r.date, r.type, r.start || '', r.end || '', n(r.worked, 24), n(r.normal, 24), n(r.otWeekday, 24), n(r.otWeekend, 24),
      n(r.leave, 24), r.paid ? 'Yes' : '', s(r.reason, 40), s(r.note, 80), r.pay == null || r.pay === '' ? '' : n(r.pay, 5000), r.otPay == null || r.otPay === '' ? '' : n(r.otPay, 5000)];
  });
}

function write_(from, to, rows) {
  const sh = ensureTab_();
  const last = sh.getLastRow();
  const old = last >= 3 ? sh.getRange(3, 1, last - 2, HEAD.length).getDisplayValues() : [];
  const keep = old.filter(r => r[0] && (r[0] < from || r[0] > to)).map(r => r.map((v, i) => (i >= 4 && i <= 8) || i >= 12 ? (v === '' ? '' : Number(String(v).replace(/[£,]/g, ''))) : v));
  const all = keep.concat(rows).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  if (last >= 3) sh.getRange(3, 1, last - 2, HEAD.length + 1 + SUM_HEAD.length).clearContent();
  if (all.length) {
    const rng = sh.getRange(3, 1, all.length, HEAD.length);
    rng.setNumberFormats(all.map(() => HEAD.map((h, i) => i <= 3 || (i >= 9 && i <= 11) ? '@' : i >= 12 ? '£#,##0.00' : '0.00')));
    rng.setValues(all);
  }
  // Monthly summary to the right (values, recalculated on every send)
  const by = {};
  all.forEach(r => {
    const m = String(r[0]).slice(0, 7), x = by[m] || (by[m] = [m, 0, 0, 0, 0, 0, 0, 0, 0]);
    if (Number(r[4]) > 0) x[1]++;
    for (let i = 0; i < 5; i++) x[2 + i] += Number(r[4 + i]) || 0;
    x[7] += Number(r[12]) || 0;
  });
  const sum = Object.keys(by).sort().map(k => by[k]);
  sum.forEach(x => {
    x[8] = Math.round(all.filter(r => String(r[0]).slice(0, 7) === x[0]).reduce((t, r) => t + (Number(r[13]) || 0), 0) * 100) / 100;
    x[7] = Math.round(x[7] * 100) / 100;
  });
  const c0 = HEAD.length + 2;
  sh.getRange(2, c0, 1, SUM_HEAD.length).setValues([SUM_HEAD]).setFontWeight('bold');
  if (sum.length) sh.getRange(3, c0, sum.length, SUM_HEAD.length).setValues(sum).setNumberFormats(sum.map(() => SUM_HEAD.map((h, i) => i === 0 ? '@' : i === 1 ? '0' : i >= 7 ? '£#,##0.00' : '0.00')));
  sh.getRange(1, c0).setValue('Updated ' + Utilities.formatDate(new Date(), 'Europe/London', 'd MMM yyyy HH:mm') + ' from the Daily Discipline app');
  return rows.length;
}

function ensureTab_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(TAB);
  if (!sh) {
    sh = ss.insertSheet(TAB, ss.getNumSheets());
    sh.getRange(1, 1).setValue('Written by the Daily Discipline app. Do not edit here: each send replaces the dates it covers. All £ figures are ESTIMATES (gross, before tax, NI and pension).');
    sh.getRange(2, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(2);
  }
  return sh;
}

/** Read-only: logs the formulas in the first rows of the income table, to plan the overtime income line. */
function inspectIncome() {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Income & Bills');
  const r = sh.getRange('A10:M14'), f = r.getFormulas(), v = r.getDisplayValues();
  f.forEach((row, i) => console.log('Row ' + (10 + i) + ': ' + JSON.stringify(row.map((x, j) => x || v[i][j]))));
  const dv = sh.getRange('D11').getDataValidation();
  console.log('Frequency options: ' + (dv ? JSON.stringify(dv.getCriteriaValues()) : 'none'));
}

function newCode_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 20); }
function sameText_(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
