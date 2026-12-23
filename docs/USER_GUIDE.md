# Daily Discipline — User Guide

## Install on iPhone
1. Open the app's web address in **Safari** (it must be Safari).
2. Tap the Share button → **Add to Home Screen** → Add.
3. Open it from the home screen icon. It runs full screen and works offline after the first open.

## Daily use
- **Today**: your date, shift, what's happening now, today's workout, nutrition, quick log (weight, steps, sleep), habits and routine.
  - Tap the shift chip to change **only today** (e.g. overtime). Tap "One-off change · undo" to revert.
  - The day changes at 4am, so late nights still count as the same day (change this in Settings).
- **Train**: start a workout, tick sets, and use the rest timer. Previous results and a progression tip appear on each exercise. Use "Technique & options" for instructions, swaps and extra sets. Finish with effort and notes.
  - Switch Home/Gym/Calisthenics/Hybrid at any time; history is kept.
  - Edit programme: change exercises, sets, rep ranges and which session falls on which weekday.
- **Nutrition**: add food manually, tap budget staples, or save your own meals for one-tap logging.
- **Progress**: weigh in a few times a week (same time of day) and watch the weekly average, not single days.
- **Schedule**: set your usual week, add one-off changes for future dates, and edit routine times.

## Hours, overtime, holidays and pay
- **Log**: Today → Hours → Log, or Schedule → *Log hours, overtime or leave*. Pick the date and type:
  - **Worked**: start, finish and unpaid break. Hours over your contracted daily hours (default 7.5) on a weekday count as weekday overtime; all weekend hours count as weekend overtime.
  - **Absence** (sick, unpaid, family, other), **Personal holiday**, **Work holiday** (bank holiday or site closed): hours, and whether paid.
- Logging a day also switches that day's routine (overtime routine, or day off for leave). Removing the entry switches it back. Your own one-off changes are never overwritten.
- **Report**: Schedule → *Hours & pay report*. Choose this week, last week, this month, last month or any dates. Shows total hours, overtime, holiday hours, absences and estimated gross pay. Copy the summary or download a CSV.
- Unlogged weekdays up to today count as normal 8h shifts, so you only need to log the exceptions. You can switch this off in the report.
- Set your hourly rate, overtime multipliers and default break in **Settings → Pay**. Pay is an estimate before tax, NI and pension. Check it against your payslip.

## Rest and recovery
Rest days and optional overtime workouts are never counted as missed. On active-recovery days, tick any 3 items to complete the day.

## Back up your data (important)
Your data is stored only on your phone. It is not encrypted by the app and is not backed up automatically.
**Settings → Export backup** once a week, and save the file to iCloud Drive or Google Drive. To restore: Settings → Import backup.

## Google Calendar (optional)
1. Go to script.google.com → New project. Name it "Daily Discipline Sync".
2. Project Settings → tick "Show appsscript.json". Replace its contents with `calendar/appsscript.json`.
3. Replace Code.gs with `calendar/Code.gs`. Add a file named Plan.gs containing `calendar/Plan.gs`.
4. In the app: Schedule → Google Calendar → choose categories → Preview → **Copy plan**. In Plan.gs, replace `null` with the copied text.
5. Run **previewSync**. Approve the permission ("create secondary calendars and manage their events"). Read the log: it lists every event that would be created.
6. If it looks right, run **applySync**.
7. Repeat steps 4–6 whenever your schedule changes. Running it again never creates duplicates.
- To stop: run `disconnect`, then remove access at myaccount.google.com/permissions. To delete the calendar entirely, run `deleteManagedCalendar`.
- Changes made to these events inside Google Calendar are replaced on the next sync. Make changes in the app instead.

## Limitations on iPhone
- No push notifications from the app; use Google Calendar reminders.
- The rest-timer sound only plays while the app is on screen. The timer stays accurate if you lock the phone.
- Safari can clear website data that hasn't been used for a while. Keep weekly backups.

## Maintenance
- Updating the app: replace the files on the host and bump `CACHE` in sw.js so phones fetch the new version.
- Running tests: `python3 tests/test_app.py` and `node tests/test_calendar_sync.js`.
