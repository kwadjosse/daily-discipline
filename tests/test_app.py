"""Automated browser tests for Daily Discipline. Run: python3 tests/test_app.py (serves the app on localhost:8765)."""
import json, subprocess, sys, time, os, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'tests' / 'out'; OUT.mkdir(exist_ok=True)
URL = 'http://localhost:8765/index.html'
results = []

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + name + (f' — {detail}' if detail else ''))

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        engines = [('chromium', p.chromium)]
        try:
            b = p.webkit.launch(); b.close(); engines.append(('webkit', p.webkit))
        except Exception as e:
            print('WebKit not available here:', str(e).splitlines()[0])
        for ename, eng in engines:
            browser = eng.launch()
            for dev in ['iPhone SE', 'iPhone 13', 'iPhone 14 Pro Max']:
                d = dict(p.devices[dev]);
                if ename == 'chromium': d.pop('default_browser_type', None)
                ctx = browser.new_context(**d, timezone_id='Europe/London')
                page = ctx.new_page(); errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
                page.clock.install(time=time.mktime((2026, 12, 18, 9, 40, 0, 0, 0, 0)) if False else '2026-12-18T09:40:00Z')
                page.goto(URL)
                for v in ['today', 'train', 'nutrition', 'progress', 'schedule']:
                    page.click(f'nav button[data-v="{v}"]')
                    page.screenshot(path=str(OUT / f'{ename}-{dev.replace(" ", "")}-{v}.png'), full_page=(v == 'today' and dev == 'iPhone 13'))
                # horizontal overflow check
                ow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
                check(f'[{ename} {dev}] no horizontal overflow', ow <= 1, f'overflow {ow}px')
                check(f'[{ename} {dev}] no JS errors', not errors, '; '.join(errors[:3]))
                ctx.close()
            browser.close()

        # ---------- logic & flow tests (chromium, iPhone 13) ----------
        browser = p.chromium.launch()
        d = dict(p.devices['iPhone 13']); d.pop('default_browser_type', None)
        ctx = browser.new_context(**d, timezone_id='America/New_York')  # device TZ deliberately wrong: app must still use London
        page = ctx.new_page(); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.clock.install(time='2026-12-18T03:10:00Z')
        page.goto(URL)
        check('Rollover: 03:10 London counts as previous day', page.evaluate('DD.appToday()') == '2026-12-17')
        page.clock.set_fixed_time('2026-12-18T04:05:00Z')
        check('Rollover: 04:05 London is new day', page.evaluate('DD.appToday()') == '2026-12-18')
        page.clock.set_fixed_time('2026-12-18T23:59:00Z')
        check('Midnight: 23:59 is same day', page.evaluate('DD.appToday()') == '2026-12-18')
        page.clock.set_fixed_time('2026-12-19T00:01:00Z')
        check('Midnight: 00:01 still same app day (before rollover)', page.evaluate('DD.appToday()') == '2026-12-18')
        # BST: 2027-06-01 03:30 UTC = 04:30 BST -> new day
        page.clock.set_fixed_time('2027-06-01T03:30:00Z')
        check('BST: 03:30 UTC = 04:30 BST is new day', page.evaluate('DD.appToday()') == '2027-06-01')
        page.clock.set_fixed_time('2027-06-01T02:30:00Z')
        check('BST: 02:30 UTC = 03:30 BST is previous day', page.evaluate('DD.appToday()') == '2027-05-31')

        # dayInfo shifts and workouts
        info = page.evaluate("(()=>{const i=DD.dayInfo('2026-12-21');return {s:i.shiftKey,w:i.workoutKey,o:i.optional}})()")
        check('Monday = standard shift + Push', info == {'s': 'standard', 'w': 'push', 'o': False}, str(info))
        info = page.evaluate("(()=>{const i=DD.dayInfo('2026-12-20');return {s:i.shiftKey,w:i.workoutKey}})()")
        check('Sunday = day off + rest', info == {'s': 'off', 'w': 'rest'}, str(info))

        # Calendar plan across the October 2027 clock change (avoids Easter bank holidays)
        plan = page.evaluate("DD.buildPlan('2027-10-30', 3)")
        keys = [e['key'] for e in plan['events']]
        check('Plan: keys unique', len(keys) == len(set(keys)), f'{len(keys)} events')
        plan2 = page.evaluate("DD.buildPlan('2027-10-30', 3)")
        check('Plan: deterministic (same keys/times on regeneration)', [(e['key'], e['start'], e['end']) for e in plan['events']] == [(e['key'], e['start'], e['end']) for e in plan2['events']])
        sleep_ev = [e for e in plan['events'] if e['key'] == 'dd-2027-11-01-sleep']
        check('Plan: after-midnight sleep goes to next calendar date (local time, London TZ)', sleep_ev and sleep_ev[0]['start'] == '2027-11-02T00:30:00' and plan['timeZone'] == 'Europe/London', str(sleep_ev))
        mon_work = [e for e in plan['events'] if e['key'] == 'dd-2027-11-01-work']
        check('Plan: work 14:00–22:00 local the day after clocks change', mon_work and mon_work[0]['start'] == '2027-11-01T14:00:00' and mon_work[0]['end'] == '2027-11-01T22:00:00', str(mon_work))
        bh = page.evaluate("DD.buildPlan('2026-12-24', 2).events.filter(e=>e.cat==='work').map(e=>e.date)")
        check('Plan: no work event on Christmas Day bank holiday', bh == ['2026-12-24'], str(bh))
        check('Plan: all events end after they start', all(e['end'] > e['start'] for e in plan['events']))
        check('Plan: no sensitive fields in events', all(set(e) <= {'key', 'date', 'cat', 'title', 'start', 'end', 'reminder'} for e in plan['events']))

        # One-off override must not change the weekly pattern
        ctx.close(); ctx = browser.new_context(**d, timezone_id='Europe/London')
        page = ctx.new_page(); page.on('pageerror', lambda e: errors.append(str(e)))
        page.clock.install(time='2026-12-21T09:00:00Z'); page.clock.pause_at('2026-12-21T09:00:05Z')
        page.goto(URL)
        page.select_option('select[data-c="dayshift"]', 'weekdayOT')
        st = page.evaluate("({o:DD.state.overrides['2026-12-21'], w:DD.state.week[1], tue:DD.dayInfo('2026-12-22').shiftKey, today:DD.dayInfo('2026-12-21')})")
        check('Override: today switched to weekday overtime', st['o'] == {'shift': 'weekdayOT'}, str(st['o']))
        check('Override: weekly Monday pattern unchanged', st['w'] == 'standard' and st['tue'] == 'standard')
        check('Override: overtime day workout is optional circuit', st['today']['workoutKey'] == 'ot' and st['today']['optional'])
        check('Override: routine switched to 10am work', any(i['cat'] == 'work' and i['t'] == '10:00' for i in st['today']['items']))
        page.click('button[data-a="clearOverride"]')
        check('Override: undo restores usual day', page.evaluate("DD.state.overrides['2026-12-21']") is None)

        # Workout flow
        page.click('button[data-a="start"]')
        check('Workout: player opens', page.locator('.player-h').count() == 1)
        nsets = page.locator('.ex').first.locator('.setrow').count()
        check('Workout: first week uses 2 sets', nsets == 2, f'{nsets} sets')
        page.locator('.ex').first.locator('input[data-c="setv"]').first.fill('12'); page.locator('.ex').first.locator('input[data-c="setv"]').first.dispatch_event('change')
        page.locator('.ex').first.locator('button.tick').first.click()
        check('Workout: rest timer starts', page.locator('#restbar.show').count() == 1)
        page.clock.run_for(91_000)
        check('Workout: rest timer ends after 90s', page.locator('#restbar.show').count() == 0)
        page.locator('.ex').first.locator('button.tick').nth(1).click()
        page.reload()
        check('Workout: in-progress session survives reload', page.evaluate('DD.state.active && DD.state.active.entries[0].sets.filter(s=>s.done).length') == 2)
        page.click('nav button[data-v="train"]')
        page.select_option('select[name="rpe"]', '7')
        page.click('form[data-f="finish"] button')
        s = page.evaluate('DD.state.sessions')
        check('Workout: saved with sets and effort', len(s) == 1 and s[0]['rpe'] == 7 and s[0]['entries'][0]['sets'][0]['v'] == '12', json.dumps(s)[:200])
        page.reload()
        check('Persistence: history survives reload', page.evaluate('DD.state.sessions.length') == 1)

        # Nutrition + habits
        page.click('nav button[data-v="nutrition"]')
        for i in range(4): page.click('button[data-a="addQuick"][data-i="5"]')  # 4 tins tuna
        page.click('button[data-a="water"][data-n="500"]')
        tot = page.evaluate("DD.state.food['2026-12-21'].length")
        check('Nutrition: quick add logs entries', tot == 4)
        page.fill('form[data-f="food"] input[name="n"]', '<img src=x onerror=alert(1)>')
        page.fill('form[data-f="food"] input[name="kcal"]', '500'); page.fill('form[data-f="food"] input[name="p"]', '80')
        page.click('form[data-f="food"] button')
        check('Security: HTML in food name rendered as text, not markup', page.locator('main img').count() == 0 and '&lt;img' in page.inner_html('main'))
        page.click('nav button[data-v="today"]')
        prot = page.evaluate("(()=>{const h=DD.state.habits.find(h=>h.id==='protein');return DD.state.food['2026-12-21'].reduce((a,e)=>a+e.p,0)})()")
        check('Habits: protein total computed (4×27+80=188g)', abs(prot - 188) < 0.01, str(prot))
        check('Habits: protein auto-habit shows complete', page.locator('button.habit[data-id="protein"] .chk.on').count() == 1)
        check('Habits: workout auto-habit shows complete', page.locator('button.habit[data-id="workout"] .chk.on').count() == 1)

        # Rest day never penalised
        page.evaluate("DD.state") ; page.click('button[data-a="day"][data-n="-1"]')  # Sunday
        check('Rest day: workout habit shows N/A, not a miss', page.locator('button.habit[data-id="workout"] .chk.na').count() == 1)

        # Reschedule
        page.click('button[data-a="day"][data-n="1"]'); page.click('button[data-a="day"][data-n="1"]')  # Tuesday 22nd
        page.click('button[data-a="resched"]')
        page.fill('form[data-f="resched"] input[name="to"]', '2026-12-23')
        page.click('form[data-f="resched"] button')
        st = page.evaluate("({a:DD.dayInfo('2026-12-22').workoutKey,b:DD.dayInfo('2026-12-23').workoutKey,w:DD.state.programmes.home.week[2]})")
        check('Reschedule: moves workout to chosen day only', st == {'a': 'rest', 'b': 'pull', 'w': 'pull'}, str(st))

        # Export / wipe / import
        page.click('#settingsBtn')
        with page.expect_download() as dl: page.click('button[data-a="export"]')
        path = OUT / 'backup.json'; dl.value.save_as(str(path))
        data = json.loads(path.read_text())
        check('Backup: export contains sessions and food', len(data['sessions']) == 1 and '2026-12-21' in data['food'])
        page.on('dialog', lambda dlg: dlg.accept())
        page.click('button[data-a="wipe"]')
        check('Delete: all data wiped', page.evaluate('DD.state.sessions.length') == 0)
        page.click('#settingsBtn')
        page.set_input_files('input[data-c="import"]', str(path))
        page.wait_for_timeout(300)
        check('Restore: import brings data back', page.evaluate('DD.state.sessions.length') == 1 and page.evaluate("DD.state.food['2026-12-21'].length") == 5)
        bad = OUT / 'bad.json'; bad.write_text('{"hello":1}')
        page.set_input_files('input[data-c="import"]', str(bad)); page.wait_for_timeout(300)
        check('Restore: invalid file rejected, data kept', page.evaluate('DD.state.sessions.length') == 1)

        # Light theme renders
        page.select_option('select[data-k="theme"]', 'light'); page.click('nav button[data-v="today"]')
        page.screenshot(path=str(OUT / 'light-today.png'))
        check('No JS errors during flow tests', not errors, '; '.join(errors[:3]))
        browser.close()
finally:
    srv.terminate()

passed = sum(1 for r in results if r[1])
print(f'\n{passed}/{len(results)} checks passed')
(OUT / 'results.json').write_text(json.dumps([{'test': n, 'passed': ok, 'detail': d} for n, ok, d in results], indent=1))
sys.exit(0 if passed == len(results) else 1)
