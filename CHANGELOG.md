# Changelog

## [3.4.0] — 2026-12-08

Security hardening release (priority P0): higher KDF cost, a `.mfz` passphrase that is separate from the app PIN, an instant privacy cover, a tamper-resistant attempt counter, an explicit export guard for unencrypted files, a hardened rates engine, and a documentation-coherence gate in CI.

### Security
- **`.mfz` passphrase is now separate from the app unlock PIN**: exporting a backup asks for a strong passphrase (≥ 8 characters with letters and digits, symbols recommended) with a live strength verdict. Reusing the app PIN is still possible but is an explicit opt-in that carries a visible warning (`backup2.passUsePinWarn`); the resulting file records which kind was used (non-secret `passphraseKind`).
- **KDF cost raised with full backward compatibility**: new backups derive the key with `PBKDF2-HMAC-SHA256` at **150 000** iterations and new PIN records at **100 000** iterations. New `.mfz` headers carry `formatVersion: 2` and `kdfIterations` next to the existing `rounds` field, so files written by `v3.2.x`/`v3.3.0` (12 000) and older PIN records (4 000) still open exactly as before; a PIN record is transparently re-hashed at the new cost on the next successful unlock.
- **Instant privacy cover** (`src/components/PrivacyOverlay.tsx`): as soon as `AppState` leaves `active`, an opaque logo screen covers the whole app — including the lock screen — so balances never show up in the recent-apps thumbnail on MIUI/HyperOS skins. Idle auto-lock is unchanged and still driven by `decideAppStateEvent`.
- **PIN attempts counter moved to SecureStore** with an escalating lockout: 5 wrong attempts → 30 s, then 2 min, then 10 min (capped). The legacy counter is migrated once; nothing about the counter is written to plain AsyncStorage any more. The PIN is wiped from React state in the same tick a verification succeeds.
- **Export guard**: with `hideAmounts` on, a PDF/CSV export requires PIN or biometric proof, and the warning states plainly that the file is unencrypted. A `sweepTempExports()` pass deletes leftover exports from the cache right after a share finishes.
- **Rates engine hardening**: 2 MB response cap, `Content-Type` validation, an anomalous-jump guard (35 % versus the previous price) that rejects suspicious quotes instead of storing them, and `fetchRatesSafe()` which reports `sourceUnavailable` and keeps the last valid prices instead of showing zeros.
- **Device compatibility (fallback) mode is now opt-in**: the local derived-key path that some Xiaomi devices need is never entered silently; it is enabled from settings behind an explicit security warning, and already-enrolled devices keep working untouched.
- **`UndoSnackbar` moved inside `LockGate`** so the last-action bar can never float over a locked app.
- `android.permission.MANAGE_EXTERNAL_STORAGE` added to `blockedPermissions` (it was already never granted; now the manifest merger refuses it explicitly).

### Added
- `scripts/verify-docs-sync.cjs` + `npm run check:docs`: fails the build when `app.json`, `package.json`, `README.md`, `SECURITY.md`, `PRIVACY_POLICY.md` and `CHANGELOG.md` disagree on the version, `versionCode`, KDF iterations, network scopes, the movement cap, or when the official site page `docs/index.html` is missing.
- **Optional update check switch** in settings (`update.autoTitle`): the daily silent GitHub Releases read can be turned off without disabling the manual check button.
- Official GitHub Pages site moved to `docs/index.html` (the temporary `docs/Github page/` folder is gone), with the developer credit linking to the author's Facebook profile.

### Changed
- `expo.version` → **3.4.0**, `android.versionCode` → **7** (package.json bumped to match).
- `ci.yml`: `npm install` → `npm ci` everywhere, `npm run check:docs` added to the check job, the Play Store AAB step is skipped (with a warning) when `secrets.ANDROID_KEYSTORE_BASE64` is absent instead of silently producing a debug-signed bundle, and a post-build package audit asserts `debuggable=false`, `allowBackup=false`, no `MANAGE_EXTERNAL_STORAGE` and 16 KB page alignment of the native libraries.
- 42 new translation keys (802/802 ar/en), all written as UTF-8 without BOM.

### Notes
- The `.mfz` passphrase cannot be recovered: no server, no key escrow, no developer-side restore. A lost passphrase means a lost backup.
- The 150 000 / 100 000 iteration cost is felt only when exporting or unlocking a PIN record; the KDF result is cached for the session, so normal app navigation is unaffected.

## [3.3.0] — 2026-12-08

### Added
- **Split transactions**: a `🧩` toggle in the transaction form distributes one amount across 2–20 categories/parts with a live “remaining to allocate” counter and a match indicator computed with `BigInt` minor units (never floats). Saving is blocked while the parts don’t sum to the total, and category reports (`categoryBreakdown`, budgets) attribute each part to its own category without double counting. Splits survive the storage sanitizer and backup round-trips.
- **1-tap quick templates**: an encrypted per-space templates engine (`src/lib/templates.ts`, `mahfazati.enc.v2` payloads, max 100) plus a horizontal `QuickTemplatesBar` on Home — one tap records the transaction for today with a frozen rate snapshot, long-press deletes. Hidden amounts stay masked.
- **5-second undo snackbar**: a global floating bar with a gold progress bar and an **Undo** button, shown after deleting a transaction, account or debt. The restore uses a full in-memory DB snapshot, so cascades (receipts, transfer legs) come back too; a second delete finalises the previous one. RTL-aware, keyboard-aware, safe-area aware, hidden while the app is locked, and reduced-motion friendly.
- **Smart debt reminders**: each debt can carry a due date/time and a **100% local** notification (`expo-notifications`, absolute `date` trigger on a dedicated `debts` channel — no FCM, no push service, no background worker). The permission is requested only when the first reminder is enabled; reminders are cancelled automatically on full payment, archival or deletion, and an orphan sweep cleans anything left behind. The debt card shows an upcoming/today/overdue chip.
- **Account archiving & merging**: archived accounts leave the active lists but stay in historical reports behind a collapsible “Archived accounts (n)” section. `mergeAccounts` is atomic and loss-free: it retargets every transaction (`accountId` and `toAccountId`), collapses source↔target transfers into their net movement, merges opening balances with `BigInt` (clamped to the amount cap), drops the source, and records an encrypted audit entry in `mahfazati.audit.v1`. Currencies must match; the input DB is never mutated.
- **CI hardening**: `actions/setup-java` now uses `cache: 'gradle'`, and every `./gradlew` invocation runs through a retry wrapper (2 retries, 15 s apart) so a transient `plugins.gradle.org` hiccup no longer fails the build.

### Changed
- `expo.version` → **3.3.0**, `android.versionCode` → **6** (package.json bumped to match).
- `PRIVACY_POLICY.md` and `SECURITY.md` document local-only reminders explicitly (no FCM/cloud, permission on first use only, cancellation paths).
- 34 new translation keys (760/760 ar/en).

### Notes
- Debts due *today after 09:00* are intentionally not auto-scheduled on screen focus (it would re-fire on every visit); the manual reminder button schedules one a minute ahead.
- Merging accounts does not remap `recurring` rules that pointed at the source account (out of scope for this release).

## [3.2.1-post] — 2026-12-08

### Added
- **Unified RTL layer**: `src/lib/rtl.ts` now derives `direction`, `textAlign` and `writingDirection` from the chosen app language only (never from the phone language or launch count). `useDir()` exposes the same shape plus `writingDirection`; `Header`/`BackBar` place the title block at the far right and the settings gear at the far left in Arabic (mirrored in English). `I18nManager.forceRTL` remains removed.
- **`KeyboardAwareScrollView`**: a shared scroll container that listens to `keyboardDidShow`/`keyboardDidHide`, adds a dynamic bottom padding (keyboard height + 32px) and scrolls to the end ~120ms after the keyboard opens. Used by settings, onboarding and spaces.
- **Smart entry**: with exactly one space the spaces screen runs a visible 3-second countdown and enters automatically, with a stop button; two or more spaces never auto-enter. The delete button now reads “Delete” in English (`spaces.delete`) and the last space can never be deleted.
- **Device-lock-first gate**: when the device biometric/credential lock is enabled and more than one user exists, unlocking the device is required *before* the user list is shown, so user names are never revealed on a locked device. The chosen user then unlocks with their own PIN/biometric.
- **Optional folder setup in onboarding**: a one-tap card enables the external `Mahfazati` folder via `StorageAccessFramework`.
- **Silent PDF receipt**: the receipt button on a saved transaction saves `Mahfazati-Receipt-<date>.pdf` into the `Mahfazati` folder silently and confirms with an alert; a secondary button still offers the explicit share sheet.
- **Safe update checker** (`src/lib/updater.ts`): reads the public GitHub Releases API, compares versions, shows release notes and opens the release page or Google Play with `Linking.openURL`. It never downloads or installs an APK, and it writes an encrypted pre-update snapshot before opening the link. Auto-check runs at most once per 24h and fails silently offline.
- **Multi-year analytics**: a “Year by year” card in reports (income/expense/net per year, delta vs the previous year, top 3 categories) backed by a pure `src/lib/analytics.ts`.
- **Integrity check**: `runIntegrityCheck(db)` recomputes every account balance from transactions and reports mismatches without ever mutating or deleting data; surfaced in settings as a single status line.
- **Cursor pagination**: the transactions screen renders 50 items at a time with “Load more” (`tx.loadMore`) and a “showing N of M” counter, instead of materialising the whole history.
- **100k stress benchmark**: `src/__tests__/stress-100k.test.ts` generates 100,000 transactions across 10 years and asserts yearly sums, top categories, 50-item paging over the full set (no duplicates/skips), integrity detection and account-balance speed (~36 ms for 5 accounts). Whole suite runs in ~8–10 s.

### Changed
- Repository hygiene: the temporary `docs/planning/` set (brief, map, spec, state, tasks) was removed; the durable decisions now live only in this changelog and `docs/03-decisions.md`.
- Default account labels (“Cash” / “Cash USD”) follow the app language until the user renames them; the accounts totals read “Total in SYP” / “Total in USD”.

### Notes
- **No SQLite**: the app deliberately stores one encrypted JSON database per space in AsyncStorage. There is no SQL, so `journal_mode=WAL`, composite indexes and `PRAGMA integrity_check` do not apply; the equivalent guarantees are integer minor units (no floating drift), the pure pagination helper, the balance-recomputation integrity check and the 100k benchmark above. Introducing SQLite would be a storage migration and is not part of this release.
- The ABI check in CI uses `grep -q` (single-bracket glob comparisons compare literally in some shells).

## [3.2.1] — 2026-12-08

### Added
- **Tablet & large-screen support**: the app is no longer locked to portrait — `expo.orientation` is now `default`, so landscape and tablet layouts are allowed. A new config plugin `plugins/withTabletFeatures.js` (registered in `app.json`) declares the hardware the app may use but does not require — `android.hardware.fingerprint`, `android.hardware.biometrics`, `android.hardware.camera`, `android.hardware.telephony` and `android.hardware.camera.autofocus` — as `android:required="false"` in the generated `AndroidManifest.xml`, so Google Play no longer filters out devices without them. The plugin is idempotent: an existing entry is never duplicated, only normalized to `required="false"`.
- **Forbidden-permission guard**: the same plugin asserts that `android.permission.MANAGE_EXTERNAL_STORAGE` never appears in the manifest (ignoring `tools:node="remove"` entries) and fails `expo prebuild` with an explicit error instead of silently shipping broad file access. It never adds a storage permission.
- **Keyboard handling**: `android.softwareKeyboardLayoutMode: "resize"` plus keyboard-aware modals (`KeyboardAwareView`-style wrapper with `KeyboardAvoidingView`, `keyboardShouldPersistTaps="handled"` and `automaticallyAdjustKeyboardInsets`) so the keyboard never covers the field being typed in.
- **CI guard step**: after `Expo prebuild` in the `apk` job, `Verify generated Android config` fails the run when `arm64-v8a` is missing from `reactNativeArchitectures`/`abiFilters`, when `MANAGE_EXTERNAL_STORAGE` appears in the generated manifest, or when `android.hardware.fingerprint` is declared without `android:required="false"`.

### Changed
- **Versioning**: `expo.version` is now **3.2.1** and `android.versionCode` **5** (was 3.2.0 / 4). Icon background `#0B1914`, `blockedPermissions`, `expo-build-properties`, `scheme` and package `com.mahfazati.app` are unchanged.
- **UI/UX polish**: the home rate card is compact (only priced currencies, collapsible converter); the profile picker became a start-up **user gate** — one user skips it, more than one asks who is entering and requires that user's PIN/biometric; `profiles.tsx` manages the **spaces of the current user only** (delete disabled on the last space, logout returns to the gate); the first user is the **admin** and admins get a "device users" card in Settings; Settings restores inside a keyboard-aware modal, rates become a collapsible accordion, the CSV export saves quietly into the Mahfazati folder, and the full-wipe button is clearly red with a scope note; RTL is driven by an explicit root `direction` with bidi isolation (`\u2066…\u2069`) for numbers so mixed Arabic/Latin strings no longer scramble.
- **Docs**: `README.md` (Arabic + English), `CHANGELOG.md` and `PROJECT_HANDOVER.md` now describe v3.2.0 and v3.2.1 together.

### Notes
- Test-suite counts and check results for this release are recorded in `docs/02-progress-log.md`; no Android build was run locally (every build is produced by GitHub Actions).

## [3.2.0] — 2026-12-07

### Added
- **Dark-gold identity**: a new 1024×1024 icon (emerald `#0B1914 → #0F2A22` gradient, metallic gold shield holding a wallet) with every variant — `icon.png`, `adaptive-icon.png`, `android-icon-foreground/background/monochrome.png` and `splash-icon.png`. `src/components/Logo.tsx` was redrawn from the same artwork (and later made fully transparent, gold shield + wallet only), and the PDF exporter embeds the same SVG logo. `expo.android.adaptiveIcon.backgroundColor` is now `#0B1914`.
- **Users → spaces hierarchy**: a user owns several fully isolated spaces, each keeping its own encrypted keys (`mahfazati.profile.<id>.*`). A lazy, idempotent `ensureUserLayer()` migration maps existing profiles to a default user; CRUD exists for both users and spaces (deleting a space wipes all seven of its keys), and switching is immediate (`switchProfile` + `router.replace('/')`) with a biometric gate on user switching. `onboarding.tsx` asks for the user name and the first space name, and the home badge shows "user · space".
- **Dual lock (PIN + biometric)**: a 4–6 digit PIN is hashed with PBKDF2-HMAC-SHA256 (4,000 rounds, random 16-byte salt) and only the record is stored in SecureStore (`mahfazati.pin.v1`, with a read-back check for Xiaomi devices); 5 wrong attempts trigger a 30-second lockout. The biometric button is optional and is no longer auto-triggered when a PIN exists. Every previous loop protection is preserved (single auto attempt per process, render-storm watchdog, persistent-unlock window, overlay lock layer). The app lock can now be enabled with a PIN even on a device without enrolled biometrics.
- **`.mfz` encrypted backups**: one self-contained JSON container (`format: "mfz1"`) with a readable header (`version`, `kdf`, `rounds: 12000`, `salt`, `iv`, `mac`, `profileId`, `profileName`, `exportedAt`) and an encrypted payload — AES-256-CTR + HMAC-SHA256, constant-time MAC check before decryption, key = `PBKDF2-HMAC-SHA256(pin, salt, 12000, 32)`. It restores on another phone and after a PIN change, and its honest limit (a short PIN is offline-guessable) is documented in `SECURITY.md`.
- **Mahfazati folder (SAF)**: the user grants a dedicated folder once through Android StorageAccessFramework; only the tree URI is stored (`mahfazati.folder.uri.v1`). All access is `content://`, listing/saving/reading never throw, revoked grants are detected, file names are sanitized (`..`, separators and hidden names rejected) and the extension is forced to `.mfz`/`.pdf`. **No `MANAGE_EXTERNAL_STORAGE`** and no storage permission; the encrypted app database never goes there.
- **User-wide `.mfz` bundle**: since this release a backup is one file per **user**, not per space — the encrypted payload is `{ kind: "mahfazati-user", version: 1, user, exportedAt, spaces: [{ id, name, db }] }`. Restoring rebuilds every space (each database sanitized through the import validator, re-encrypted with the device key, colliding ids remapped, a damaged space skipped without failing the rest), takes a safety copy first and never downgrades lock/hideAmounts. Legacy single-space `.mfz` and old `.json` files still restore through a compatibility path. Backups are written **silently** into the internal Mahfazati folder and, when granted, the SAF folder; the share sheet opens only when you tap Share.
- **Rate card & converter on Home**: every active currency against the SYP with a fresh/stale badge (24h window), last-update time and source, the official rate as a secondary line, a manual refresh button, a single silent once-a-day refresh that fails quietly offline, and an instant converter with exactly one rounding that respects "hide amounts"; the converter can record its result as a transaction.
- **Professional PDF receipts and statements**: A4 dark-gold design with the embedded logo and full RTL/LTR support — `singleTxHtml` (receipt/payment/transfer with both sides and the applied rate), `monthlyStatementHtml` (summary + month table capped at 200 rows), `debtPersonHtml` (per-person debts and payments, totals at today's rate with a rate date/source footer) and `multiTxHtml` (hard cap of 300 transactions with a `truncated` flag and a historical-rate total). The `pdf-guard` confirmation prevents real amounts from being exported while "hide amounts" is on.
- **Multi-select export**: long-press in the transactions screen to enter selection mode, select all, see a counter (capped at 300) and export the selection as one document.

### Changed
- **Settings restructured**: backups and restore merged into one `.mfz`-only section (silent save, separate explicit share, PIN prompt without requiring the app lock), categories collapsed into an accordion with a summary count, security section shows "enabled (PIN / biometric)" and lets you set/change/remove the PIN before enabling the lock, and the footer reads the version from `Constants`.
- **Privacy and security documentation**: `PRIVACY_POLICY.md` and `SECURITY.md` were rewritten (Arabic + English) for the dual lock, the `.mfz` format and its limits, the SAF-only folder, optional rate fetching and PDF exports; the approved v3.2.0 decisions moved into `docs/03-decisions.md` and the frozen roadmap file was deleted.
- **Versioning**: `expo.version` `3.2.0`, `android.versionCode` `4`.

### Tests and CI
- `npx tsc --noEmit` clean, `npm run check:i18n` at **668/668** keys per language, `npm test` at **31 suites / 369 tests passing** (new suites for `pin-crypto`, `mahfazati-folder`, rate conversions and PDF templates). No Android build was run locally — the `v3.2.0` tag produced the signed bundle (versionCode 4) on GitHub Actions.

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
