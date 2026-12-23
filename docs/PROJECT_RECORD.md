# Daily Discipline — Project Record

Last updated: 2026-12-23 (session 2)

## Session 2 (2026-12-23): hours, overtime, leave and pay
- Added a work log: worked shifts (start, finish, break), absences with reason, personal holidays and work holidays, each with paid or unpaid hours.
- Weekday hours over the contracted amount (default 8) count as weekday overtime; weekend hours count as weekend overtime.
- Added a report for any date range (presets: week, last week, month, last month), with copy-summary and CSV export.
- Unlogged contracted weekdays up to today are assumed to be normal shifts (can be switched off).
- Logging a day updates that day's routine; the user's own one-off changes are never overwritten.
- Pay settings: hourly rate, weekday and weekend overtime multipliers, default break, contracted hours.
- Tests: tests/test_hours.py 17/17, including December totals checked against a hand calculation (133h worked, 13h overtime, £1,770 at £12/h with ×1.5 overtime). Existing suites still pass (44/44, 16/16).
- Pending from user: hourly rate, overtime rates, unpaid break length. Calendar preview is still waiting for permission approval and the Christmas/New Year shift answer.


## 1. Status at a glance

| Phase | Status |
|---|---|
| 1 Architecture | Done |
| 2 Core app (Today, Train, routines, schedule switching, habits, storage) | Built and tested automatically (Chromium) |
| 3 Nutrition and progress (food log, weight, measurements, strength, charts, export/import) | Built and tested; progress photos **not built** |
| 4 Calendar integration | Sync script written and tested against a simulated Calendar API. **Not run against your Google account.** No calendar or events created. |
| 5 Testing | Automated tests pass (see section 5). Tests that need your iPhone and Safari are still outstanding. |
| 6 Deployment | **Waiting for your approval.** Nothing has been published publicly. Private preview only. |

## 2. Architecture decisions

| Decision | Choice | Why |
|---|---|---|
| App type | Static PWA, plain HTML/CSS/JavaScript, no framework, no build step, zero runtime dependencies | Simplest secure option. Nothing to compile, no third-party packages to audit or update (dependency review = none required). Installs on the iPhone home screen. |
| Data storage | localStorage on the device, single JSON document, with JSON export/import | Your data never leaves the phone. Data size is small (years of logs ≈ a few MB). IndexedDB is planned only if photos are added. |
| Encryption | **Not implemented.** | Data is protected by your iPhone passcode and Safari's per-site isolation, not by the app. Stated honestly in the app. |
| Backups | Manual export to a .json file | Free and private. No automatic backup exists. |
| Day boundary | Day changes at 4am Europe/London (editable) | Your 12:30am bedtime stays on the same day. All dates are computed in Europe/London regardless of phone settings. |
| Calendar | Google Apps Script in your own account, Calendar advanced service, scope `calendar.app.created` only | Free. No OAuth client secret, no server, no keys in the app. That scope lets the script create its own calendar and manage events only there. It cannot see or edit your other calendars. |
| Sync model | App generates a plan → you paste it into the script → dry-run preview → apply | Meets "preview before changes". Idempotent via stable keys `dd-<date>-<item>` plus a content hash. |
| Authoritative system | The app | Edits to managed events in Google Calendar are overwritten on the next sync, inside the sync window only. Past events are never touched. |
| Hosting (proposed) | GitHub Pages (free, HTTPS) | Needs approval. On the free GitHub plan, Pages needs a **public** repository. Only the code is public, never your data. Private alternative: Cloudflare Pages (free; needs a Cloudflare account). |

## 3. Completed tasks

- Exercise library: 45 exercises, each with technique cues and easier/harder links; gym exercises included for later.
- Home programme exactly as briefed: Push, Pull and core, Legs, Full-body, overtime circuit, active recovery checklist, rest day.
- Gym, Calisthenics and Hybrid programmes (starter templates). Switching between them keeps all history.
- Workout player: sets/reps/kg inputs, rest timer that keeps running if the phone locks, elapsed time, previous performance, progression suggestions, swaps, add or remove sets, effort (1–10), notes, PR detection. The first 7 days automatically use 2 sets per exercise.
- An in-progress workout survives the app being closed.
- Routines: standard, weekday overtime, weekend overtime 6–4 and 6–6, day off. The last three are **proposed defaults for your review**. All times are editable.
- Schedule: weekly shift pattern; one-off date changes (shift, workout, custom work hours, note) that never alter the weekly pattern; workout rescheduling; early-start warning the day before weekend overtime.
- Habits: 9 defaults, 6 of them filled in automatically from your logs. Rest days and optional overtime workouts show as "not applicable", never as missed. You can add, rename or remove habits.
- Nutrition: manual entries, reusable meals, 8 budget staples with approximate macros, water, daily totals against editable targets, 7-day averages. No external database.
- Progress: weight with 7-day and weekly averages and a chart, measurements, consistency over 4 weeks, strength chart per exercise, PR table.
- Settings: name, dark/light theme, day boundary, rest length, start date, targets, export, import (validated), delete all data.
- Security: all user text HTML-escaped; strict Content-Security-Policy (scripts from own origin only, no external connections); no inline scripts; input range validation; import validation.

## 4. Outstanding tasks

1. **Approval:** choose a hosting option and approve publishing (section 7).
2. **iPhone tests** (section 6).
3. **Approval:** run the Calendar script preview in your Google account, review it, then approve the first apply.
4. Confirm your weight, commute times, and the weekend-overtime and day-off routines.
5. Progress photos (IndexedDB, device-only, excluded from backups by default).
6. Optional: one-tap calendar sync (Apps Script web app endpoint), replacing copy/paste. Deferred because it needs a deployed endpoint and more auth handling.
7. Optional: encrypted backup file (passphrase, Web Crypto AES-GCM).

## 5. Testing evidence (actually performed, 2026-12-18)

Environment: headless Chromium (Playwright) with iPhone SE, iPhone 13 and iPhone 14 Pro Max emulation. **WebKit/Safari could not be installed in this environment (download blocked), so Safari itself is untested.**

`tests/test_app.py`: **44/44 passed**
- No horizontal overflow and no JavaScript errors at the three iPhone sizes, on all five tabs.
- Day boundary: 03:10 → previous day; 04:05 → new day; 23:59 and 00:01 behave correctly; BST and GMT both correct. The phone's timezone was deliberately set to New York to prove the app uses London time.
- Calendar plan across the 28 March 2027 clock change: unique and deterministic keys; after-midnight events land on the right date; no sensitive fields.
- One-off overtime change: the routine switches to 10am work, the workout becomes optional, the weekly pattern is unchanged, and undo works.
- Workout: first-week 2 sets; rest timer starts and ends after 90s; session survives reload; saves with effort; history persists.
- Nutrition totals; auto habits; rest day shown as N/A; rescheduling only changes the two days involved.
- Export → delete all → import restores everything; an invalid backup is rejected without data loss.
- An HTML/script injection attempt in a food name is rendered as plain text.

`tests/test_calendar_sync.js`: **16/16 passed** (simulated Google Calendar, not your real account)
- Refuses to apply before preview, and again whenever the plan changes.
- First sync creates 1 calendar and 4 events; a second identical sync makes 0 changes.
- An overtime change updates the existing event in place; a removed workout is deleted.
- Unrelated events, and managed events outside the window, are untouched. Duplicates self-heal.
- Edits made in Google are overwritten; a deleted calendar is recreated safely.
- Invalid or duplicate plans are rejected; descriptions contain no fitness data.

Not yet verified: the real Google Apps Script runtime with the `calendar.app.created` scope. Google's documentation lists this scope for creating secondary calendars; this script has not yet been run against a real account.

## 6. Tests requiring your iPhone

- [ ] Add to Home Screen; opens full-screen with the icon
- [ ] Works in aeroplane mode after first open (offline)
- [ ] Data still there after closing the app and restarting the phone
- [ ] Rest timer correct after locking the phone for 60s mid-rest
- [ ] Export backup saves to Files; import restores it
- [ ] Inputs don't zoom the page; buttons are comfortable to tap
- [ ] Light theme readable outdoors

## 7. Required approvals

| # | Approval | Status |
|---|---|---|
| A1 | Hosting choice: GitHub Pages (code in a new **public** repo, no personal data) vs Cloudflare Pages (private repo; needs a free Cloudflare account you create) | Pending |
| A2 | Publish the app at the chosen URL | Pending |
| A3 | Run the calendar preview in your Google account, then apply the first sync | Pending (shows preview first) |
| A4 | Review the proposed weekend-overtime and day-off routines | Pending |

## 8. Security findings

- No secrets anywhere in the code. Calendar authorisation lives only in your own Google account.
- Local data is not encrypted at rest by the app (iOS device encryption applies when the phone is locked with a passcode).
- iOS Safari may delete site data for websites unused for about 7 days. Home-screen web apps are generally treated differently, but this is not guaranteed. **Mitigation: weekly export.** The app also requests persistent storage and shows whether it was granted.
- No notifications or background sync (iOS limits these for web apps). Reminders come from Google Calendar instead.
- `style-src 'unsafe-inline'` is allowed for progress-bar widths. This is low risk because scripts are restricted to the app's own origin.

## 9. Known bugs / limitations

- Fixed this session: the consistency score counted days before your start date.
- The rest-timer beep only plays while the app is on screen (iOS restriction).
- Rescheduling uses a basic date prompt (functional, not pretty).
- Each calendar sync needs a manual copy and paste.

## 10. Deployment details

None yet. Private preview (only you can open it): https://claude.ai/artifact/1r1viQV34ByGNgBMoLL8cY. In that preview, pop-up confirmations, backup download, offline mode and Add to Home Screen are blocked by the preview frame, and data may not persist. It is for looking at the app, not for daily use.
