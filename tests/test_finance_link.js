// Tests finance/Code.gs against an in-memory fake spreadsheet. Run: node tests/test_finance_link.js
const fs = require('fs'), vm = require('vm'), path = require('path');
let pass = 0, fail = 0; const check = (n, c, d = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + d : '')); };
function env() {
  const tabs = {}, props = {};
  const mkSheet = name => { const cells = {}; const sh = { name, cells,
    getLastRow: () => Math.max(0, ...Object.keys(cells).filter(k => cells[k] !== '' && cells[k] != null).map(k => +k.split(',')[0])),
    getRange: (r, c, nr = 1, nc = 1) => { if (typeof r === 'string') throw new Error('A1 not mocked'); const rg = {
      getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(cells[(r + i) + ',' + (c + j)] ?? ''))),
      setValues: v => { v.forEach((row, i) => row.forEach((x, j) => cells[(r + i) + ',' + (c + j)] = x)); return rg; },
      setValue: x => { cells[r + ',' + c] = x; return rg; }, clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) delete cells[(r + i) + ',' + (c + j)]; return rg; },
      setFontWeight: () => rg, setNumberFormats: () => rg }; return rg; },
    setFrozenRows: () => {} }; return sh; };
  tabs['Transactions'] = mkSheet('Transactions'); tabs['Transactions'].cells['1,1'] = 'untouched';
  const ss = { getSheetByName: n => tabs[n] || null, insertSheet: n => (tabs[n] = mkSheet(n)), getNumSheets: () => Object.keys(tabs).length };
  const e = { console: { log: () => {} }, SpreadsheetApp: { openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => (props[k] = v) }) },
    Utilities: { getUuid: () => 'abcd1234-ef56-7890-abcd-ef1234567890', formatDate: () => 'now' },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return JSON.parse(this.s); } }), MimeType: { JSON: 'json' } } };
  vm.createContext(e); vm.runInContext(fs.readFileSync(path.join(__dirname, '../finance/Code.gs'), 'utf8').replace(/^const /gm, 'var '), e);
  return { e, tabs, props };
}
const post = (E, b) => E.e.doPost({ postData: { contents: JSON.stringify(b) } });
const E = env(); E.e.setup(); const code = E.props.CODE;
const row = (date, type, o = {}) => ({ date, type, start: '', end: '', worked: 0, normal: 0, otWeekday: 0, otWeekend: 0, leave: 0, paid: false, reason: '', note: '', pay: null, ...o });
const dec = { code, from: '2026-12-01', to: '2026-12-31', rows: [
  row('2026-12-19', 'Worked', { start: '06:00', end: '16:00', worked: 9.5, otWeekend: 9.5, pay: 198.36, otPay: 198.36 }),
  row('2026-12-21', 'Worked', { start: '10:00', end: '22:00', worked: 11.5, normal: 7.5, otWeekday: 4, pay: 160.08, otPay: 55.68 }),
  row('2026-12-22', 'Normal (assumed)', { worked: 7.5, normal: 7.5, pay: 104.4 }),
  row('2026-12-25', 'Bank holiday', { leave: 7.5, paid: true, pay: 104.4, note: 'Christmas Day' })] };
check('Wrong code rejected, nothing written', post(E, { ...dec, code: 'nope' }).ok === false && !E.tabs['Hours (app)'].cells['3,1']);
check('Dry run writes nothing', post(E, { ...dec, dryRun: true }).wouldWrite === 4 && !E.tabs['Hours (app)'].cells['3,1']);
let r = post(E, dec); const H = E.tabs['Hours (app)'].cells;
check('Send writes 4 rows sorted by date', r.ok && r.written === 4 && H['3,1'] === '2026-12-19' && H['6,1'] === '2026-12-25', JSON.stringify(r));
check('Monthly summary: Dec worked 28.5h, OT 13.5h, est OT gross £254.04', H['3,16'] === '2026-12' && H['3,18'] === 28.5 && Math.abs(H['3,20'] + H['3,21'] - 13.5) < 1e-9 && H['3,24'] === 254.04, JSON.stringify([H['3,16'], H['3,18'], H['3,20'], H['3,21'], H['3,24']]));
r = post(E, dec);
check('Re-sending same range replaces, no duplicates', r.ok && !H['7,1'] && H['6,1'] === '2026-12-25');
r = post(E, { code, from: '2027-01-01', to: '2027-01-31', rows: [row('2027-01-02', 'Worked', { start: '06:00', end: '18:00', worked: 11.5, otWeekend: 11.5, pay: 240.12 })] });
check('Other months kept when sending a new month', r.ok && H['3,1'] === '2026-12-19' && H['7,1'] === '2027-01-02' && H['4,16'] === '2027-01');
check('Formula injection neutralised (note stored as text)', post(E, { ...dec, rows: [row('2026-12-22', 'Absence', { note: '=IMPORTXML("x")', reason: 'Sick' })] }).ok && Object.values(H).includes('=IMPORTXML("x")') && true);
check('Row outside range rejected', post(E, { ...dec, rows: [row('2027-02-01', 'Worked')] }).ok === false);
check('Bad type rejected', post(E, { ...dec, rows: [row('2026-12-02', 'Hacked')] }).ok === false);
check('Other tabs untouched', E.tabs['Transactions'].cells['1,1'] === 'untouched' && Object.keys(E.tabs['Transactions'].cells).length === 1);
console.log(`\n${pass}/${pass + fail} finance link checks passed`); process.exit(fail ? 1 : 0);
