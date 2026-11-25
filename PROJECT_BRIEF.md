# PROJECT BRIEF — محفظتي (Mahfazati) v3.0

> Approved by the owner 2026-11-24 (Echo Back Gate — session of 2026-11-24).
> This file is the source of truth for project scope. Never re-interview in later sessions.

## Project Inputs

| Field | Value |
|---|---|
| App Name | محفظتي (Mahfazati) |
| Package / Bundle ID | `com.qusaykhadour.mahfazati` (as in `app.json` — verify at build) |
| Stack | Expo SDK 58, React Native 0.88, React 19.3, Expo Router, TypeScript (strict) |
| Version target | **3.0.0** (`package.json` + `app.json`) |
| Locales | Arabic (default, RTL) + English (LTR, switchable from Settings) |
| Complexity Tier | Production/Complex |
| Backend / APIs | Offline-only local data; read-only public rates source (sp-today) with manual fallback |
| User Auth Required? | No |
| In-App Purchases? | No |
| Target Audience Includes Children? | No |
| High-Sensitivity Data? | Yes — all balances/transactions encrypted (AES-256-CTR + HMAC-SHA256), keys in `expo-secure-store` |

## Core Idea

Offline-first personal finance app for the Syrian market: multi-currency accounts and
debts in 5 currencies (SYP base, black-market rate default, official rate secondary —
per `docs/03-decisions.md`), encrypted local storage, Arabic-first RTL UI.

## Approved v3.0 Scope (priority order)

1. **Smart Monthly Budgets** — per-category monthly spending cap with a visual progress/alert bar; overspend allowed with warning.
2. **Recurring Transactions** — monthly scheduling of fixed expenses/income. Honors the owner's standing decision (`docs/05-ideas-backlog.md`): no mandatory fixed dates; one-tap suggestion from history must remain available.
3. **Debt Due-Date Alerts + Shared-Debt Netting** — local notification before the due date; automatic net debt calculation across two parties with mixed currencies (converted at the default black-market rate).
4. **Currency Exposure Indicator** — share of wealth in hard currency vs SYP, and the effect of a rate change on net worth.
5. **PDF / CSV Statement Export** — per-account statement or monthly report, shareable via the system share sheet.
6. **Archive/Freeze finished accounts & debts + richer charts** — hide old records without deleting (today's delete wipes the account's transactions — must be fixed by archive); monthly income-vs-expense line chart.

## Cross-Cutting (also approved)

- **Encryption migration (v1 → v2):** transparent automatic migration of `mahfazati.enc.v1` blobs to `mahfazati.enc.v2` (stronger PBKDF2 rounds), with an encrypted backup taken before migration and old blobs kept until re-encryption succeeds. Unit tests both directions (forward + rollback/round-trip).
- **Visual identity:** dark luxury banking look — dark background + gold/green accent, light + dark automatic; tokens in `src/lib/theme.ts` only (zero hardcoded colors).
- **i18n:** string catalogs `src/lib/i18n/` (`ar.json` + `en.json`), CI check for missing keys, `Intl` for dates/numbers/currencies, logical (start/end) layout properties for RTL/LTR.

## Out of Scope (v3.0)

- Any server, accounts, or sync (offline-first stays).
- Receipt photo attachments (needs a new native build — deferred).
- Full-text search/filter of the ledger (deferred).
- SDK upgrade beyond Expo 58 / RN 0.88 (versions locked for this phase).

## Exit Criteria for v3.0

`npx tsc --noEmit` + `npm test` green locally and in CI; release APK built by CI installable and smoke-tested by the owner; all six features verified against `TASKS.md` acceptance criteria; Data Safety checklist in `SPEC.md` still accurate.
