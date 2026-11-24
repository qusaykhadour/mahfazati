# SPEC — محفظتي v3.0

> Derived from `PROJECT_BRIEF.md` (approved 2026-11-24). No code in this file; exact behavior contract for implementation.

## 1. Route Map (Expo Router, `src/app/`)

Existing routes stay. New/changed:

| Route | Purpose |
|---|---|
| `src/app/index.tsx` | Dashboard — adds: budgets summary strip, currency-exposure card, debt-due alerts banner |
| `src/app/budgets.tsx` | NEW — list of category budgets for current month, progress bars, add/edit |
| `src/app/budget-form.tsx` | NEW — pick category, cap amount (minor units), month |
| `src/app/recurring.tsx` | NEW — list of recurring rules (expense/income, amount, currency, cadence) |
| `src/app/recurring-form.tsx` | NEW — create/edit rule |
| `src/app/tx-new.tsx` | CHANGED — "from recurring rule" one-tap suggestion; archive-aware category list |
| `src/app/debts.tsx` / `debt-form.tsx` | CHANGED — optional due date (+ notification toggle), archive action, per-person view |
| `src/app/reports.tsx` | CHANGED — income-vs-expense line chart, exposure breakdown, export buttons (PDF/CSV) |
| `src/app/accounts.tsx` / `account-form.tsx` | CHANGED — archive/freeze instead of hard delete |
| `src/app/settings.tsx` | CHANGED — language switch (ar/en), notification permissions, archive browser, crypto-migration status |
| `src/app/_layout.tsx` | CHANGED — i18n provider, locale+direction effect, notification init |

`_layout.tsx` navigators: keep current stack/tabs; new screens are stack pushes.

## 2. Storage Schema (AsyncStorage keys + encrypted fields)

Encrypted (via `mahfazati.enc.v2:<iv>:<mac>:<cipher>` after migration):

| Key | Content |
|---|---|
| `mahfazati.state.v1` | Existing root state (accounts, transactions, debts, rates, settings) — unchanged core, plus new fields below |
| New in root state | `budgets: {id, category, capMinor, currency, month: 'YYYY-MM'}[]`; `recurring: {id, kind:'expense'|'income', name, amountMinor, currency, dayOfMonth?:number|null, lastRun?:ISO|null}[]`; `archived: {accounts:[id], debts:[id]}[]` flags on entities; `lang: 'ar'|'en'` |

Plain keys (non-sensitive):

| Key | Content |
|---|---|
| `mahfazati.migration.v2` | Migration status (`pending`/`done`/`failed`) |
| `mahfazati.archived.v1` | Archived entity snapshot index (ids + dates) |

Rules: all amounts integer minor units; no floats; deleted-before → replaced by archive flag; migration keeps the v1 blob until re-encryption succeeds (per approved decision).

## 3. Feature Behavior (acceptance-level)

1. **Budgets** — per category per month; bar turns warning at ≥80% and alert at >100%; overspend permitted with a warning, never blocked. Category spend derives from existing selectors over transactions.
2. **Recurring** — a rule surfaces as a one-tap suggestion on the dashboard/new-transaction when due (by `dayOfMonth` if set, else "suggested from history"); posting creates a real transaction and stamps `lastRun`. No mandatory dates (owner decision stands).
3. **Debts** — optional due date; local notification via `expo-notifications` fired 1 day before (and on the day); netting: for the same counterparty, sums each direction per currency, converts to SYP at the default (black-market) rate, shows the signed net; a "settle" action records offsetting transactions.
4. **Currency exposure** — card showing % of net worth in non-SYP currencies and a simulated "if rate moves ±10%" impact on net worth (pure selector, unit-tested).
5. **Export** — CSV (UTF-8 BOM for Excel/Arabic) and PDF via `expo-print` (HTML template) → share via `expo-sharing`; per-account statement and monthly report.
6. **Archive + charts** — archived accounts/debts hidden everywhere except a settings archive browser with restore; charts: monthly income-vs-expense line chart (pure-data component over selectors).

## 4. Crypto Migration Contract

- Detect version tag in stored blob (`mahfazati.enc.v1`); before migration, write an encrypted backup (existing `src/lib/backups.ts`); re-encrypt with v2 (stronger PBKDF2 rounds) in a single try/catch; only on success delete the v1 blob; on failure app continues in v1 read/write with a settings banner.
- Unit tests: v1 blob → v2 decrypt round-trip; failure path leaves v1 intact; both `crypt.ts` key derivations covered.

## 5. i18n / RTL

- `src/lib/i18n/index.tsx` provider + `ar.json`/`en.json` catalogs; `t(key)` helper; missing-key lint script in CI (`scripts/check-i18n.js`); direction set from locale; all layouts use logical props (start/end); numbers/dates/currencies via `Intl` with explicit locale.

## 6. Error / Edge States

- Rates fetch failure → existing manual-entry fallback (unchanged).
- Notification permission denied → debts screen shows inline due badges instead.
- Migration failure → app stays usable in v1, banner in Settings, nothing deleted.
- Export failure (no share target) → file saved to cache with its path shown.
- Empty states for budgets/recurring/archive (skeleton or message, no layout shift).

## 7. Play Data Safety Checklist (update at release)

| Question | Answer |
|---|---|
| Data collected | None |
| Data shared with third parties | None |
| Encryption in transit | Rates fetch is HTTPS read-only; no user data leaves device |
| Data deletion request | User deletes data in-app (local only) |
| Sensitive permissions | Post notifications (`expo-notifications`) — justified: local debt due-date reminders only; no other new permissions |
| Target accounts/children | No accounts; not child-directed |

## 8. New Dependencies (require owner approval + `npx expo install`)

`expo-notifications`, `expo-print`, `expo-sharing` — all first-party Expo modules (SDK-resolved versions). No third-party PDF/chart libraries; charts remain pure `react-native` primitives (existing `PieChart.tsx` pattern).
