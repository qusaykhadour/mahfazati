# Mahfazati v4.6.10 — Architecture Overview

> Release `v4.6.10` · `versionCode 43` · 2027-01-02. Local checks do not replace a signed, verified cloud build or physical-device testing.

## Runtime and navigation

- Expo SDK 58, React Native 0.88.1, TypeScript, Hermes, and Expo Router.
- Phone navigation exposes five tabs; responsive layouts provide a navigation rail and master-detail presentation on wider screens.
- Arabic and English direction and text layout derive from the app locale. The app does not force the device's global RTL setting.
- `src/theme/design-tokens.ts` defines the **Ink & Jade** palette: ink-hero `#083327` through jade `#126B50`, dark canvas `#0D1715`, and light canvas `#F4F7F5` with a light ambient `#F7FAF8` → `#EFF6F2`; the old `royal*`/`gold*` key names remain compatibility aliases.
- Android launch resources start in the OS appearance. Once the app knows the active appearance, the native window, the first safe lock or retry layout, and the router use the same canvas. Launch and lock share `WalletMark`. Tabs disable the Stack animation and translate opaque content; Settings slides from the bottom unless motion is reduced.
- Typography ships local font files only (`src/theme/local-fonts.ts` → `assets/fonts/`): Plex 400/500/600/700, Inter for tabular figures, Mono 500 for recovery. No font provider and no network request.
- Icons are the approved Lucide vectors drawn at 24×24 with a 1.75 stroke in `src/components/AppIcon.tsx`; the legacy emoji map is kept only as a compatibility bridge.

## Data and security boundaries

- Offline-first personal finance data stays on the device. There is no account service, sync backend, analytics, or financial-data upload. Hidden amounts render literally as `•••••` before any numeric text or counter mounts; the real amount is absent from text, animated props and accessibility labels.
- The live UI ledger follows `store.tsx` → `storage.ts`: the default remains an encrypted payload in AsyncStorage, serialized as a complete ledger on save. AES-256-CTR and HMAC-SHA256 protect that payload. M3 adds a **feature-flagged** row-level SQLite live ledger (`src/db/live-ledger.ts`) that is used per space only after a verified, resumable and idempotent migration with full financial parity (ids, BigInt balances per account/currency, splits, transfer/payment links, settings). The flag lives in `mahfazati.ledger.source.v1` (default `async`); the AsyncStorage ledger payload is never modified and rollback is a flag flip. Web stays on the existing adapter.
- Standard `expo-sqlite` with WAL supplies initialization/schema, repositories, migrations and the key-envelope core. The row-level live ledger reuses the same field-level encryption, row MACs, WAL and repositories; schema 0040's global ids are isolated physically per space with a stored prefix that is stripped on read. SQLCipher is not used, and the frozen `src/db/sqlite-crypto.ts` is consumed unchanged.
- Key material is protected by Android Keystore-backed storage. PIN and optional biometrics remain separate; backup and recovery paths retain their existing formats.
- Frozen crypto modules remain unchanged in `v4.6.10` (zero diff): `src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, and `src/db/sqlite-crypto.ts`.

## Search and exchange rates

- Local day and month keys drive filters, reports and recurring entries. Calendar-only dates are preserved. Missing quotes are not zero: conversions use the selected market, and totals distinguish partial from unavailable results.
- Pending debt and recurring reminders reflect the privacy setting. Automatic debt sync checks the deadline again after permission handling and before scheduling, so an expired reminder is not recreated.
- Arabic search normalization is local and only affects matching; stored user text is not rewritten.
- Automatic exchange-rate refresh uses a durable shared 30-minute attempt lock, written before a request. Lock-storage failure blocks the automatic request; a network failure preserves the last valid rates.
- For USD/EUR, `sp-today.com` pairs in `[50, 1000)` are accepted directly and pairs in `[5000, 100000)` are converted to new SYP at 100:1 before anomaly detection and persistence. Legacy TRY requires corroboration from an old-scale USD/EUR response. Mixed sides and ambiguous quotes are rejected; saved manual and historical rates are never rescaled.

## Data lifecycle and responsive UX

- Space deletion settles the active space and database state atomically, avoiding a transient first-run screen when another space remains.
- Forms and settings adapt to tablets with keyboard-aware layouts, touch targets, and inline accordion sections.
- The live web preview uses `src/lib/web-ledger.ts` to store AES-GCM ciphertext via AsyncStorage and a non-exportable key in IndexedDB. Test runners bypass the browser adapter. Clearing site data can remove both.
- `src/lib/update-checker.ts` checks stable releases. An explicit user action opens the official release in an external browser. There is no package installer.

## Presentation layer

- 22 screens and 52 modal/sheet surfaces share one window stack: `src/lib/modal-layers.ts` gives confirmation and scrim ownership to the top window only, closes the child before its parent, restores focus, traps `Tab` on web and honours reduced motion.
- The motion system adds `motion` tokens, sliding navigation capsule, 18 ms stagger, tabular balance counter, haptic map, interactive sheets, swipe actions and grip-based account reordering. M4 unifies the hero Ink Card as one solid surface with a soft peripheral emerald glow, keeps shared-value access out of render, and separates numbers from the Arabic currency symbol with `U+00A0` plus per-part bidi isolation. Reduce Motion is read live through `MotionProvider`; the platform constraints stay SAF-only files and optional hardware (`android:required="false"`). Tabs use equal slots measured inside the bar, ignore active-tab taps and normalize `/savings` to `/accounts`. `ScreenTransition` moves content by 6 dp over 140 ms without restarting stagger on tab focus. `BalanceSummaryCard` presents independent account and savings totals. `ChartReveal` clips the line and area for 520 ms, bypasses clipping on reduced motion, and unmounts on hide. The silky spring-cascade upgrade completes the motion physics: radial splash exit, hero lift plus an accordion cascade for items 1..5, spring settings sections and a 190 ms unfold with chevron rotation, shared-axis X tabs and vertical-depth settings, tactile press `0.97`, every `withTiming` curve using `Easing.out(Easing.cubic)`, and live Reduce Motion respected. `v4.6.4` verifies those curves and the `finished === true` pan-dismiss guard, gates cold-start motion on `useMotionReady`, cancels animations on unmount, adds explicit 20 s timeouts and timer cleanup to the heavy live-ledger/undo suites, runs `lint` and `check:headers` in CI, ties `SplashIntro` to Reduce Motion with the jade hero gradient, and adds a documented backup GTS Root R4 pin while keeping the three strict intermediate pins. The retained visual identity includes: the line-art `WalletMark` splash mark and `EmptyStateArt` illustrations for transactions, debts, savings and reports through the optional `art` prop of `Empty`, backed by additive `motion.art` tokens; the current local run covered 2,235 tests across 151 suites; 2,235 passed, 0 failed, and none were skipped.
- Decorative SVG stays out of the accessibility tree on both targets: `accessible={Platform.OS === 'web' ? undefined : false}` plus `aria-hidden` on web, because `react-native-svg` spreads remaining props onto the DOM `<svg>`.
- Money math never leaves integer units: wealth aggregation is `BigInt` end to end (half-away-from-zero rounding), and displayed shares use the largest-remainder method (`src/lib/whole-percentages.ts`) so they total exactly 100%.
- The static site (`docs/index.html`) and the interactive preview (`docs/demo.html`) use bundled styles, scripts and fonts — no external resource, cookie or analytics.
