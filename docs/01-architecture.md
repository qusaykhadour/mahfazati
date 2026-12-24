# Mahfazati v4.6.2 — Architecture Overview

> Release candidate `v4.6.2` · `versionCode 35` · 2026-12-24. Publication requires owner approval.

## Runtime and navigation

- Expo SDK 58, React Native 0.88.1, TypeScript, Hermes, and Expo Router.
- Phone navigation exposes five tabs; responsive layouts provide a navigation rail and master-detail presentation on wider screens.
- Arabic and English direction and text layout derive from the app locale. The app does not force the device's global RTL setting.
- `src/theme/design-tokens.ts` defines Modern Ink & Jade (`#F7FAF8` to `#EFF6F2`) and Deep Obsidian & Emerald Glow. Tinted controls and cards share semantic foregrounds tested over their composited backgrounds.
- Typography ships local font files only (`src/theme/local-fonts.ts` → `assets/fonts/`): Plex 400/500/600/700, Inter for tabular figures, Mono 500 for recovery. No font provider and no network request.
- Icons are the approved Lucide vectors drawn at 24×24 with a 1.75 stroke in `src/components/AppIcon.tsx`; the legacy emoji map is kept only as a compatibility bridge.

## Data and security boundaries

- Offline-first personal finance data stays on the device. There is no account service, sync backend, analytics, or financial-data upload. Hidden amounts render literally as `•••••` before any numeric text or counter mounts; the real amount is absent from text, animated props and accessibility labels.
- The live UI ledger follows `store.tsx` → `storage.ts`: the default remains an encrypted payload in AsyncStorage, serialized as a complete ledger on save. AES-256-CTR and HMAC-SHA256 protect that payload. `v4.6.0` M3 adds a **feature-flagged** row-level SQLite live ledger (`src/db/live-ledger.ts`) that is used per space only after a verified, resumable and idempotent migration with full financial parity (ids, BigInt balances per account/currency, splits, transfer/payment links, settings). The flag lives in `mahfazati.ledger.source.v1` (default `async`); the AsyncStorage ledger payload is never modified and rollback is a flag flip. Web stays on the existing adapter.
- Standard `expo-sqlite` with WAL supplies initialization/schema, repositories, migrations and the key-envelope core. The row-level live ledger reuses the same field-level encryption, row MACs, WAL and repositories; schema 0040's global ids are isolated physically per space with a stored prefix that is stripped on read. SQLCipher is not used, and the frozen `src/db/sqlite-crypto.ts` is consumed unchanged.
- Key material is protected by Android Keystore-backed storage. PIN and optional biometrics remain separate; backup and recovery paths retain their existing formats.
- Frozen crypto modules remain unchanged in `v4.6.2` (zero diff): `src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, and `src/db/sqlite-crypto.ts`.

## Search and exchange rates

- Arabic search normalization is local and only affects matching; stored user text is not rewritten.
- Automatic exchange-rate refresh uses a durable shared 30-minute attempt lock, written before a request. Lock-storage failure blocks the automatic request; a network failure preserves the last valid rates.
- New Syrian pound rates are accepted below `1000`; old-scale values at or above that threshold are rejected without automatic rescaling.

## Data lifecycle and responsive UX

- Space deletion settles the active space and database state atomically, avoiding a transient first-run screen when another space remains.
- Forms and settings adapt to tablets with keyboard-aware layouts, touch targets, and inline accordion sections.
- The live web preview uses `src/lib/web-ledger.ts` to store AES-GCM ciphertext via AsyncStorage and a non-exportable key in IndexedDB. Test runners bypass the browser adapter. Clearing site data can remove both.
- `src/lib/update-checker.ts` checks stable releases. An explicit user action opens the official release in an external browser. There is no package installer.

## Presentation layer

- 22 screens and 52 modal/sheet surfaces share one window stack: `src/lib/modal-layers.ts` gives confirmation and scrim ownership to the top window only, closes the child before its parent, restores focus, traps `Tab` on web and honours reduced motion.
- `v4.6.0` adds the motion system (`motion` tokens, sliding navigation capsule, 35 ms stagger, tabular balance counter, haptic map, interactive sheets, swipe actions and grip-based account reordering). `v4.6.0` M4 unifies the hero Ink Card as one solid surface with a soft peripheral emerald glow, keeps shared-value access out of render, and separates numbers from the Arabic currency symbol with `U+00A0` plus per-part bidi isolation. Reduce Motion is read live through `MotionProvider`; the platform constraints stay SAF-only files and optional hardware (`android:required="false"`). `v4.6.1` adds the transition hotfix: the root `Stack` uses `animation: 'fade'` with `animationTypeForReplace: 'push'`, active-tab taps are ignored and `/savings` normalizes to `/accounts`, `ScreenTransition` restarts the reveal session on every focus with `useLayoutEffect` (Strict Mode safe), and `KeyboardAwareModal` separates a 200 ms backdrop fade from the spring-driven sheet. `v4.6.2` completes the silky spring-cascade physics: radial splash exit, hero lift plus an accordion cascade for items 1..5, spring settings sections and a 190 ms unfold with chevron rotation, shared-axis X tabs and vertical-depth settings, tactile press `0.97`, every `withTiming` curve using `Easing.out(Easing.cubic)`, and live Reduce Motion respected.
- Decorative SVG stays out of the accessibility tree on both targets: `accessible={Platform.OS === 'web' ? undefined : false}` plus `aria-hidden` on web, because `react-native-svg` spreads remaining props onto the DOM `<svg>`.
- Money math never leaves integer units: wealth aggregation is `BigInt` end to end (half-away-from-zero rounding), and displayed shares use the largest-remainder method (`src/lib/whole-percentages.ts`) so they total exactly 100%.
- The static site (`docs/index.html`) and the interactive preview (`docs/demo.html`) use bundled styles, scripts and fonts — no external resource, cookie or analytics.
