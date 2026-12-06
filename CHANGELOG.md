# Changelog

## 3.1.0 — 2026-12-06

### Added
- **Exchange-rate history**: every rate update now appends one point per currency/market per day to `DB.rateHistory`, and the Reports screen renders an interactive 7/30-day line chart (`src/components/RateChart.tsx`) in the dark-gold identity.
- **Frozen rate snapshots (`appliedRate`)**: every foreign-currency transaction stores the buy/sell rate and market that were in effect the moment it was recorded. All aggregations (`monthTotals`, `monthlySeries`, `budgetRows`, `categoryBreakdown`, `monthlyReport`) now use `txSypMinor()`, so historical reports never drift when the rate table is updated afterwards.
- **Encrypted receipts**: attach an invoice/receipt photo to any transaction. The image is downscaled and compressed (`expo-image-manipulator`), encrypted with the same AES-256 path as the database, and written to the app private `documentDirectory/receipts/<profile>/<txId>.enc`. Decryption happens in memory only; the file is removed together with the transaction, its account, or a full wipe.
- **Advanced search and filters**: new `transactions` screen with Arabic-aware text search (diacritics, hamza/alef/ya/ta-marbuta and Arabic-Indic digits normalized) plus filters by account, category, currency, kind and inclusive date range.
- **Monthly cash-flow comparison**: current month versus the previous one, with a percentage change per category and for totals, shown as a card in Reports.
- **CSV import wizard**: `expo-document-picker` then an RFC-4180 parser (BOM, CRLF, quoted multi-line fields, auto-detected comma/semicolon/tab), guessed column mapping (Arabic/English headers), per-row preview with explicit rejection reasons, and duplicate detection by fingerprint. Foreign-currency rows carry a frozen rate snapshot, exactly like manual entry.
- **Local notifications (offline)**: `expo-notifications` schedules reminders for debts due within 7 days and for recurring transactions whose day has arrived. Scheduling is de-duplicated by a data signature (`notificationSignature`) so startup and data changes never double-schedule; also available manually from Settings.

### Changed
- **Local-only backup folder**: `_backup_local/` (legacy APKs, old screenshots, a stale `app protected` folder) is now ignored in `.gitignore`, and the repository root matches `origin/main` exactly.
- **Signing path**: `signing/` now lives at the repository root (previously `mz/signing`); the generated `android/app/build.gradle` still resolves `../signing/keystore.properties`.

### Google Play readiness
- `app.json`: `version` bumped to **3.1.0**, `android.versionCode` set to **3**, and `blockedPermissions` now strips `READ/WRITE_EXTERNAL_STORAGE`, `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW` and **`CAMERA`** (the system photo picker is used instead) so no restricted-permission justification forms are triggered.
- **R8 enabled for release** through `expo-build-properties`: `enableMinifyInReleaseBuilds`, `enableShrinkResourcesInReleaseBuilds` and `enablePngCrunchInReleaseBuilds` — smaller, obfuscated release builds.
- CI uploads `android/app/build/outputs/mapping/release/mapping.txt` as the `mahfazati-r8-mapping` artifact for Play Console deobfuscation.
- `PRIVACY_POLICY.md` added (Arabic and English) with a store-ready statement: fully offline, AES-256 local encryption, no collection, no sharing, no sensitive permissions.

### Fixed
- **Residual state after a full wipe**: `resetAll()` now resets the profile scope to null, zeroes `profileCount`, and clears the in-memory derived keys (`resolvedKeys`, `fallbackState`) through the new `clearCryptState()` — no key material survives in memory after a wipe.
- **CSV imports missing rate snapshots**: imported foreign-currency transactions now carry `appliedRate` captured at import time, so they behave exactly like manually entered transactions in historical reports.
- **Duplicate notification scheduling**: the app-level effect is keyed on a stable data signature and replaces (never stacks) pending work, so a startup sync and a data-change sync can no longer overlap.

### Tests and CI
- New suites: `applied-rate`, `rate-history`, `tx-filter`, `monthly-compare`, `csv-import`, `notifications`, `receipts` and `final-polish`.
- Totals: **23 suites / 221 tests passing**, `tsc --noEmit` clean, i18n catalogs at **531/531 keys** per language, `expo prebuild --clean` warning-free.
- Verified in the generated manifest: blocked permissions carry the `tools:node` remove marker, `FLAG_SECURE` is injected into `MainActivity`, and `minifyEnabled` / `shrinkResources` resolve to true.

## 3.0.0 — 2026-11-25

### Added
- **Multi-profile users**: independent profiles, each with its own biometric lock and its own data. Legacy single-user data is migrated automatically into the first profile.
- **Monthly budgets**: per-category spending budgets with on-home budget rows and overspend tracking.
- **Recurring transactions**: repeating income/expense templates with due tracking from the new Recurring screen.
- **Debt netting (مقاصة الديون)**: offset what you owe against what you are owed across accounts, shown as netting pairs.
- **Currency exposure indicator**: home-screen breakdown of wealth concentration per currency.
- **PDF / CSV export**: reports and data export to PDF and CSV files for sharing or archiving.
- **Archiving**: archive accounts/goals without deleting them.
- **Full Arabic & English support with RTL/LTR**: complete UI localization of both languages, including currency labels (ل.س / SYP), default account names, month/day names, charts, and language switching with correct RTL/LTR layout direction.
- **Premium dark banking identity**: new dark theme as the default, with gold accents across all screens.
- Welcome/onboarding and profile-picker screens; global `RootErrorBoundary` showing a clear message instead of a blank screen.

### Fixed
- **Data loss on cold boot (critical)**: `aesjs.utils.utf8` corrupted 4-byte UTF-8 characters (emoji in default category names), so encrypted data failed to decrypt and the app surfaced an empty database. Replaced with correct UTF-8/UTF-16 handling in `src/lib/crypt.ts`; `loadDB` now also falls back to daily backups + the rescue box instead of showing an empty DB.
- **Splash-screen hang**: guaranteed `setReady(true)` via a bootstrap try/finally, a persistent RTL reload flag in the i18n provider, and unified `bootTarget` routing — the app now always reaches the profile picker or onboarding.
- **Black screen after onboarding**: the home screen no longer redirects to itself on every `ready` change; redirect loops between `onboarding.tsx` and `index.tsx` are gone.
- **English UI not fully localized**: currency amounts, default account names, report month/day names, chart legends and biometric prompts now follow the chosen language.

### Tests & CI
- New integration tests: cold boot → `ready === true` → navigation target; onboarding → home → profile switch → force close → reopen with data surviving; empty and filled home-screen renders via react-native-web.
- CI check for i18n keys (`npm run check:i18n`): Arabic and English catalogs at 438/438 matching keys.

## 2.0.0 — 2026-11-24

### Security
- Strengthened local key derivation: new fallback seeds now use 10,000 PBKDF2 rounds (previously 1,000). The rounds count is stored alongside the seed, so existing encrypted data remains fully readable.
- Documented that `pbkdf2Hex`/`hmacSha256Hex` are a custom PRF built on expo-crypto's UTF-8 digest (kept stable on purpose; changing them would break decryption of old data).

### CI & Quality
- New GitHub Actions workflow: TypeScript typecheck + Jest unit tests on every push/PR, debug APK artifact via `expo prebuild` + Gradle, unsigned release APK on `v*` tags.
- 23 unit tests for `src/lib/money.ts` (digit normalization, minor-unit math, currency conversion) and `src/lib/crypt.ts` (hex utils, HMAC/PBKDF2 consistency, tamper detection, legacy-seed compatibility).

### Docs
- `docs/ai-system/`: the 10 engineering-constitution prompt files adapted from the original Kotlin/Compose edition to this project's Expo/TypeScript stack, with a reader guide.
- README: CI badge.
