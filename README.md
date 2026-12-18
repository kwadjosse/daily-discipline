# Daily Discipline

Personal fitness and lifestyle PWA. Plain HTML/CSS/JS, no build step, no dependencies. Data stays on the device.

- App: `index.html`, `styles.css`, `data.js` (defaults), `app.js` (logic), `sw.js` (offline), `manifest.webmanifest`
- Calendar sync (Google Apps Script): `calendar/`
- Docs: `docs/USER_GUIDE.md`, `docs/PROJECT_RECORD.md`
- Tests: `python3 tests/test_app.py` (Playwright), `node tests/test_calendar_sync.js`

Never commit backups (`*.json` exports), photos or personal data. See `.gitignore`.
