"""Tests for hours, overtime, leave and pay report. Run: python3 tests/test_hours.py"""
import subprocess, sys, time, pathlib, json
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'http://localhost:8767/index.html'
res = []
def check(n, c, d=''):
    res.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n + (f' — {d}' if d else ''))

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767', '-d', str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); dev = dict(p.devices['iPhone 13']); dev.pop('default_browser_type', None)
        ctx = b.new_context(**dev, timezone_id='Europe/London'); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.clock.install(time='2026-12-23T09:40:00Z'); pg.goto(URL)

        def log(date, typ, **f):
            pg.click('nav button[data-v="schedule"]')
            pg.fill('input[data-c="logDate"]', date); pg.dispatch_event('input[data-c="logDate"]', 'change')
            pg.select_option('form[data-f="worklog"] select[name="type"]', typ)
            for k, v in f.items():
                sel = f'form[data-f="worklog"] [name="{k}"]'
                if isinstance(v, bool): (pg.check if v else pg.uncheck)(sel)
                elif k == 'reason': pg.select_option(sel, v)
                else: pg.fill(sel, str(v))
            pg.click('form[data-f="worklog"] button.primary')

        # Settings: pay
        pg.click('#settingsBtn')
        pg.fill('input[data-k="rate"]', '12'); pg.dispatch_event('input[data-k="rate"]', 'change')
        pg.select_option('select[data-k="wdOT"]', '1.5'); pg.select_option('select[data-k="weOT"]', '1.5')
        check('New defaults: 7.5h day, 30 min break', pg.evaluate('[DD.state.pay.contracted, DD.state.pay.breakMins]') == [7.5, 30])
        pg.fill('input[data-k="contracted"]', '8'); pg.dispatch_event('input[data-k="contracted"]', 'change')
        pg.fill('input[data-k="jobStart"]', '2026-11-30'); pg.dispatch_event('input[data-k="jobStart"]', 'change')
        check('Pay settings saved', pg.evaluate('DD.state.pay.rate') == 12 and pg.evaluate('DD.state.pay.wdOT') == 1.5)

        log('2026-12-21', 'work', start='10:00', end='22:00', breakMins=30)       # Mon weekday overtime
        log('2026-12-19', 'work', start='06:00', end='16:00', breakMins=30)       # Sat weekend overtime
        log('2026-12-22', 'personal', hours=8, paid=True)                         # Tue personal holiday
        log('2026-12-18', 'absence', hours=8, paid=False, reason='Sick')          # Fri sick
        wl = pg.evaluate('DD.state.worklog')
        check('Four entries logged', len(wl) == 4, json.dumps(wl)[:200])
        check('Weekday overtime split 8h normal + 3.5h OT', pg.evaluate("(()=>{const r=DD.reportRange('2026-12-21','2026-12-21');return [r.T.normal,r.T.otWeekday,r.T.worked]})()") == [8, 3.5, 11.5])
        check('Weekend shift all overtime (9.5h)', pg.evaluate("DD.reportRange('2026-12-19','2026-12-19').T.otWeekend") == 9.5)
        ov = pg.evaluate("[DD.dayInfo('2026-12-21').shiftKey, DD.dayInfo('2026-12-19').shiftKey, DD.dayInfo('2026-12-22').shiftKey, DD.dayInfo('2026-12-18').shiftKey]")
        check('Routine adapts: OT, weekend OT, holiday, holiday', ov == ['weekdayOT', 'weekendOT', 'holiday', 'holiday'], str(ov))
        check('Weekly pattern untouched', pg.evaluate('DD.state.week[1]') == 'standard')

        # December report (1–31, unlogged weekdays up to today assumed normal)
        pg.click('button[data-a="repPreset"][data-k="month"]')
        T = pg.evaluate("DD.reportRange('2026-12-01','2026-12-31').T")
        exp = {'worked': 133, 'normal': 120, 'otWeekday': 3.5, 'otWeekend': 9.5, 'leave': 24, 'paidLeave': 24, 'absence': 1, 'days': 16, 'pay': 1962}
        check('December totals match hand calculation', all(abs(T[k] - v) < 1e-9 for k, v in exp.items()), json.dumps(T))
        shown = pg.inner_text('#hours + .card')
        check('Report shows 133h, 13h overtime, £1962.00 (incl. 2 paid bank holidays)', '133h' in shown and '13h' in shown and '£1962.00' in shown)
        check('Future weekdays not assumed', pg.evaluate("DD.reportRange('2026-12-24','2026-12-31').T.worked") == 0)
        pg.uncheck('input[data-c="assumeNormal"]')
        check('Turning off assumption counts only logged days', pg.evaluate("DD.state.pay.assumeNormal") is False and '21h' in pg.inner_text('#hours + .card'))
        pg.check('input[data-c="assumeNormal"]')

        check('Christmas Day is a day off in the routine', pg.evaluate("DD.dayInfo('2026-12-25').shiftKey") == 'holiday')
        H = pg.evaluate('DD.holidayBalance()')
        check('Holiday allowance: 10 days pro rata, 1 taken, 5 bank holidays to come, 4 left', [H['entitlement'], H['taken'], H['booked'], H['left']] == [10, 1, 5, 4], json.dumps(H))
        # Own one-off change is not overwritten; removing a log clears only log-made changes
        pg.evaluate("DD.state.overrides['2026-12-28']={shift:'off',note:'mine'}")
        log('2026-12-28', 'work', start='10:00', end='22:00', breakMins=0)
        check("User's own one-off change kept", pg.evaluate("DD.state.overrides['2026-12-28'].note") == 'mine')
        pg.click('button[data-a="logPick"][data-d="2026-12-21"]'); pg.click('button[data-a="logDel"]')
        check('Removing log restores usual day', pg.evaluate("DD.dayInfo('2026-12-21').shiftKey") == 'standard' and '2026-12-21' not in pg.evaluate('DD.state.worklog'))

        # Today quick log
        pg.click('nav button[data-v="today"]'); pg.click('button[data-a="logOpen"]')
        pg.click('form[data-f="worklog"] button.primary')
        check('Quick log from Today uses planned shift times', pg.evaluate("DD.state.worklog['2026-12-23']") == {'type': 'work', 'note': '', 'start': '14:00', 'end': '22:00', 'breakMins': 30})

        # Validation and persistence
        log('2026-12-24', 'work', start='10:00', end='10:30', breakMins=60)
        check('Break longer than shift rejected', '2026-12-24' not in pg.evaluate('DD.state.worklog'))
        pg.reload()
        check('Entries persist after reload', len(pg.evaluate('DD.state.worklog')) == 5)
        pg.click('nav button[data-v="schedule"]')
        with pg.expect_download() as dl: pg.click('button[data-a="repCsv"]')
        csv = open(dl.value.path()).read().splitlines()
        n=pg.evaluate("DD.reportRange('2026-12-01','2026-12-31').rows.length"); check('CSV export has header + one row per day', csv[0].startswith('Date,') and len(csv) == 1 + n, f'{len(csv)} lines vs {n} rows')
        # Take-home estimate (2026/27 rates)
        N = pg.evaluate("DD.takeHome(2000,'2026-12-01','2026-12-31')")
        check('Take-home: £2,000 month → tax £190.50, NI £76.20, net £1,733.30', abs(N['tax']-190.5)<0.01 and abs(N['ni']-76.2)<0.01 and abs(N['net']-1733.3)<0.01, json.dumps(N))
        pg.evaluate("DD.state.pay.pensionPct=5; DD.state.pay.otherMonthly=100")
        N = pg.evaluate("DD.takeHome(2000,'2026-12-01','2026-12-31')")
        check('Take-home with 5% pension and £100 other deduction', abs(N['pension']-100)<0.01 and abs(N['tax']-170.5)<0.01 and abs(N['ni']-68.2)<0.01 and abs(N['net']-1561.3)<0.01, json.dumps(N))
        pg.evaluate("DD.state.pay.pensionPct=0; DD.state.pay.otherMonthly=0")
        N = pg.evaluate("DD.takeHome(500,'2026-12-21','2026-12-27')")
        check('Weekly range uses weekly-equivalent thresholds', abs(N['ni']-(500-12570*7/365)*0.08)<0.01, json.dumps(N))
        pg.evaluate("DD.state.pay.pensionPct=0; DD.state.pay.otherMonthly=0")
        pg.click('nav button[data-v="schedule"]'); pg.click('button[data-a="repPreset"][data-k="month"]')
        check('Report shows take-home line', 'Take-home (estimate)' in pg.inner_text('#hours + .card'))
        # Finance link: payload content and send flow (Google endpoint mocked)
        fr = pg.evaluate("DD.financeRows('2026-12-19','2026-12-19')")[0]
        check('Finance row: weekend shift, 9.5h OT, OT pay = 9.5×12×1.5', fr['type'] == 'Worked' and fr['otWeekend'] == 9.5 and fr['otPay'] == 171 and fr['pay'] == 171, json.dumps(fr))
        got = {}
        def handle(route):
            got['body'] = json.loads(route.request.post_data); got['ct'] = route.request.headers.get('content-type', '')
            route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'written': len(got['body']['rows'])}), headers={'Access-Control-Allow-Origin': '*'})
        pg.route('https://script.google.com/**', handle)
        pg.click('#settingsBtn')
        url = 'https://script.google.com/macros/s/AKfycbTESTtestTESTtestTEST123/exec'
        pg.fill('input[data-c="finance"][data-k="url"]', 'https://evil.example/exec'); pg.dispatch_event('input[data-c="finance"][data-k="url"]', 'change')
        check('Finance link: non-Apps-Script URL refused', not (pg.evaluate('DD.state.finance') or {}).get('url'))
        pg.fill('input[data-c="finance"][data-k="url"]', url); pg.dispatch_event('input[data-c="finance"][data-k="url"]', 'change')
        pg.fill('input[data-c="finance"][data-k="code"]', 'abcd1234ef567890abcd'); pg.dispatch_event('input[data-c="finance"][data-k="code"]', 'change')
        pg.click('nav button[data-v="schedule"]'); pg.click('button[data-a="repPreset"][data-k="month"]'); pg.click('button[data-a="repSend"]')
        pg.wait_for_timeout(500)
        sent = got.get('body') or {}
        check('Send posts the month with pairing code, no preflight content type', sent.get('code') == 'abcd1234ef567890abcd' and sent.get('from') == '2026-12-01' and sent.get('to') == '2026-12-31' and 'text/plain' in got.get('ct', ''), got.get('ct', ''))
        check('Payload holds only hours/pay fields (no food, weight or workout data)', all(set(r) <= {'date','type','start','end','worked','normal','otWeekday','otWeekend','leave','paid','reason','note','pay','otPay'} for r in sent.get('rows', [])) and 'food' not in json.dumps(sent))
        check('Last-sent shown after success', pg.evaluate('DD.state.finance.lastSent.n') == len(sent.get('rows', [])))
        pg.screenshot(path=str(ROOT / 'tests' / 'out' / 'hours.png'), full_page=True)
        check('No JS errors', not errs, '; '.join(errs[:2]))
        b.close()
finally:
    srv.terminate()
print(f'\n{sum(res)}/{len(res)} hours checks passed'); sys.exit(0 if all(res) else 1)
