# TASKS — محفظتي v3.0 (Vertical Slices, priority order)

Rules: one slice end-to-end (storage → logic → UI → unit test) before the next. Each task ≤ 3–5 production files (tests/tracking docs excluded). Done Gate: `[x]` only after `npx tsc --noEmit` + `npm test` green (local or CI log). Work happens on a feature branch per slice, merged via PR.

- [ ] **#0 Baseline green CI on the v3 branch** — branch `mini-code/v3` off `main`; bump version to `3.0.0` in `package.json` + `app.json`; confirm CI green (typecheck + tests + release APK artifact).
  Files: `package.json`, `app.json`. AC: first green CI run on the branch.

- [ ] **#1 i18n foundation** — `src/lib/i18n/index.tsx` provider (`t()`, locale, direction), `src/lib/i18n/ar.json`, `en.json` seeded from existing hardcoded Arabic strings, `scripts/check-i18n.js`, wire provider in `_layout.tsx`. AC: app renders in ar (default) and en after switching in Settings; CI fails on a missing key.
  Files: `src/lib/i18n/index.tsx`, `ar.json`, `en.json`, `scripts/check-i18n.js`, `src/app/_layout.tsx`, `src/app/settings.tsx`.

- [ ] **#2 Theme tokens (dark luxury banking)** — rework `src/lib/theme.ts` tokens (dark bg + gold/green accent, light counterpart); replace any hardcoded colors found in `src/components/*`/`src/app/*`. AC: light+dark automatic; one changed screen verified in dark mode; zero hardcoded colors (`grep` clean).

- [ ] **#3 Encryption migration v1→v2** — version-tagged blob migration per `SPEC.md` §4 with pre-migration encrypted backup, failure fallback, settings banner; unit tests both directions. AC: old v1 data opens after migration with identical decrypted values; failure path keeps v1 intact.
  Files: `src/lib/crypt.ts`, `src/lib/migration.ts`, `src/lib/storage.ts`, `src/lib/__tests__/migration.test.ts`, `src/app/settings.tsx`.

- [ ] **#4 Monthly budgets** — storage fields + selectors + `budgets.tsx`/`budget-form.tsx` + dashboard strip. AC: cap per category/month, ≥80% warning color, >100% alert, overspend allowed; selector math unit-tested.
  Files: `src/lib/store.tsx` (fields), `src/lib/selectors.ts`, `src/app/budgets.tsx`, `src/app/budget-form.tsx`, `src/app/index.tsx`.

- [ ] **#5 Recurring transactions** — rules storage, due/suggested logic (no mandatory dates), one-tap post from dashboard/`tx-new`, `recurring.tsx`/`recurring-form.tsx`. AC: posting creates a real transaction and stamps `lastRun`; suggestion appears when due.
  Files: `src/lib/store.tsx`, `src/lib/selectors.ts`, `src/app/recurring.tsx`, `src/app/recurring-form.tsx`, `src/app/index.tsx`.

- [ ] **#6 Debt due alerts + netting** — `expo-notifications` local reminder (1 day before + on the day), permission fallback inline badges; per-counterparty net-debt selector with mixed-currency conversion at the default rate; settle action. AC: notification scheduled for a debt with due date; net math unit-tested with mixed currencies.
  Files: `src/lib/notifications.ts`, `src/lib/selectors.ts`, `src/app/debts.tsx`, `src/app/debt-form.tsx` (+ install `expo-notifications`).

- [ ] **#7 Currency exposure indicator** — exposure selector (% hard currency, ±10% rate-impact on net worth) + dashboard card. AC: pure selector unit-tested; card matches decided conversion rules.
  Files: `src/lib/selectors.ts`, `src/app/index.tsx`, `src/lib/__tests__/exposure.test.ts`.

- [ ] **#8 Archive accounts & debts** — archive flag instead of hard delete; hidden from all lists/selectors; archive browser + restore in Settings. AC: archived account's transactions are NOT deleted and reappear on restore; hidden everywhere else.
  Files: `src/lib/store.tsx`, `src/lib/selectors.ts`, `src/app/accounts.tsx`, `src/app/debts.tsx`, `src/app/settings.tsx`.

- [ ] **#9 PDF/CSV export** — CSV writer (UTF-8 BOM) + HTML→PDF via `expo-print`, share via `expo-sharing`; buttons in `reports.tsx` for account statement and monthly report. AC: exported CSV opens in Excel with correct Arabic; PDF renders a real statement.
  Files: `src/lib/export.ts`, `src/app/reports.tsx` (+ install `expo-print`, `expo-sharing`).

- [ ] **#10 Income-vs-expense chart** — pure line-chart component over monthly selectors in `reports.tsx`. AC: chart reflects real transaction data; unit-test the aggregation selector.

- [ ] **#11 Pre-release audit + release** — run `03_PRE_RELEASE_AUDIT.md` + `04_RELEASE_GATE.md` checklists, update Data Safety (notifications permission), Arabic/RTL + dark verification of every touched screen, Maestro smoke, tag `v3.0.0`, CI signed release. AC: owner installs and smoke-tests the release APK.

Tracking docs (`docs/01-workplan.md`, `02-progress-log.md`, `04-file-map.md`) updated with every slice.
